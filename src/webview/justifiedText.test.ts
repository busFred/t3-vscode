import assert from "node:assert/strict";
import { test } from "node:test";

import { type FittedLine, planLines, type TextBox } from "./justifiedText/fitLines.js";
import { divideWord } from "./justifiedText/wordDivision.js";

const SPACE = 4;
const LETTER = 7;
const HYPHEN = 5;

/** Words of 7 px letters; `-` marks where one may be divided. */
function boxesOf(text: string): TextBox[] {
  return text.split(" ").flatMap((word, wordIndex, words) =>
    word.split("-").map((part, index, parts): TextBox => {
      const isEnd = index === parts.length - 1;
      const hasSpace = isEnd && wordIndex < words.length - 1;
      return {
        text: part,
        width: part.length * LETTER,
        letters: part.length,
        space: hasSpace ? SPACE : 0,
        spaceMoves: true,
        breakAfter: isEnd ? (hasSpace ? "space" : "none") : "hyphen",
        hyphen: HYPHEN,
        codePadding: 0,
        codeContinues: false,
      };
    }),
  );
}

const TEXT =
  "The con-nec-tion be-tween two com-put-ers is con-sid-ered in-ter-rupt-ed af-ter fif-teen sec-onds with-out an an-swer and the ap-pli-ca-tion then asks for every-thing that hap-pened since the last mes-sage it has seen in-stead of wait-ing for events that the serv-er has al-ready stopped send-ing to it";

/** Every space and letter of a filled line, as the browser draws it. */
function drawn(boxes: readonly TextBox[], line: FittedLine, column: number) {
  const own = boxes.slice(line.start, line.end);
  const inner = own.slice(0, -1);
  const spaces = inner.filter((box) => box.space > 0).length;
  const letters = own.reduce((sum, box) => sum + box.letters, 0);
  const hyphen = own.at(-1)!.breakAfter === "hyphen" ? HYPHEN : 0;
  const width =
    own.reduce((sum, box) => sum + box.width, 0) +
    hyphen +
    spaces * (SPACE + line.wordSpacing) +
    (letters + spaces) * line.letterSpacing;
  const fill = (column - width) / spaces;
  return { width, space: SPACE + line.wordSpacing + line.letterSpacing + Math.max(0, fill) };
}

test("Lines of even length keep the limits of their spaces and letters", () => {
  const boxes = boxesOf(TEXT);
  for (const column of [180, 240, 300, 420, 640]) {
    const plan = planLines(boxes, column)!, last = plan.lines.at(-1)!;
    assert.deepEqual([last.letterSpacing, last.wordSpacing, last.short], [0, 0, 0]);
    let divided = 0;
    for (const line of plan.lines.slice(0, -1)) {
      const { width, space } = drawn(boxes, line, column);
      assert.ok(width + line.short <= column + 0.01);
      assert.ok(Math.abs(line.letterSpacing) <= 0.02 * LETTER);
      if (line.short === 0) assert.ok(space <= 2 * SPACE);
      assert.ok(space >= 0.75 * SPACE);
      divided = boxes[line.end - 1]!.breakAfter === "hyphen" ? divided + 1 : 0;
      assert.ok(divided <= 2);
    }
  }
});

test("Never more than two lines in a row end in a divided word", () => {
  const boxes = boxesOf(Array(24).fill("abcde-fghij-klmno").join(" "));
  const divided = planLines(boxes, 150)!.lines.map((line) => boxes[line.end - 1]!.breakAfter === "hyphen");
  assert.ok(divided.includes(true)); assert.ok(!divided.join().includes("true,true,true"));
});

test("Lines that are shown stay when text is added", () => {
  const boxes = boxesOf(TEXT);
  for (const column of [180, 240, 420]) {
    let shown = planLines(boxes.slice(0, 12), column)!;
    for (let count = 13; count <= boxes.length; count++) {
      const next = planLines(boxes.slice(0, count), column, shown)!, kept = shown.lines.slice(0, -1);
      assert.deepEqual(next.lines.slice(0, kept.length), kept);
      shown = next;
    }
  }
});

test("A word wider than the column leaves the text as it is", () => assert.equal(planLines(boxesOf(`short ${"x".repeat(60)} words`), 180), null));

test("The last line moves closer together rather than leave one word behind", () => {
  const boxes = boxesOf("I prepare it but publish nothing and it stays until you answer");
  const whole = boxes.reduce((sum, box) => sum + box.width + box.space, 0);
  const one = planLines(boxes, whole - 8)!;
  assert.equal(one.lines.length, 1);
  assert.ok(one.lines[0]!.letterSpacing < 0 && one.lines[0]!.letterSpacing >= -0.02 * LETTER);
  assert.ok(one.lines[0]!.wordSpacing < 0);
  assert.ok(Math.abs(drawn(boxes, one.lines[0]!, whole - 8).width - (whole - 8)) < 0.1);
  // Not closer than any other line may be, and not at all with room to spare.
  assert.equal(planLines(boxes, whole - 40)!.lines.length, 2);
  assert.equal(planLines(boxes, whole + 1)!.lines[0]!.letterSpacing, 0);
});

test("Words are divided by US English rules, and names and short words are not", () => {
  assert.deepEqual(divideWord("notwithstanding"), ["notwith", "stand", "ing"]);
  for (const word of ["useState", "HTTP", "words", "x"]) assert.deepEqual(divideWord(word), [word]);
});
