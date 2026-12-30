/** Where a line may end after a box, and what shows there. */
export type BreakAfter = "none" | "space" | "hyphen" | "dash";

/** A stretch of a paragraph that no line break can fall inside. */
export interface TextBox {
  readonly text: string;
  readonly width: number;
  /** Letters that may move a little closer or apart; 0 for code and pictures. */
  readonly letters: number;
  /** The space before the next box; 0 when none. */
  readonly space: number;
  /** Whether that space takes letter and word spacing, which code does not. */
  readonly spaceMoves: boolean;
  readonly breakAfter: BreakAfter;
  /** What a hyphen after this box adds to the line. */
  readonly hyphen: number;
  /** Inline code: its padding on one side, which each of its lines repeats. */
  readonly codePadding: number;
  /** The next box is in the same inline code. */
  readonly codeContinues: boolean;
}

export interface FittedLine {
  /** The line holds the boxes from `start` up to, not including, `end`. */
  readonly start: number;
  readonly end: number;
  readonly letterSpacing: number;
  readonly wordSpacing: number;
  /** What stays free at the end of a line that cannot be filled well. */
  readonly short: number;
}

export interface LinePlan {
  /** Tells the boxes apart, for finding the lines that a longer paragraph shares. */
  readonly key: string;
  /** Where each line ends in `key`. */
  readonly keyEnds: readonly number[];
  readonly lines: readonly FittedLine[];
}

const LETTER_CHANGE = 0.02;
// Letter spacing widens a space too, so this stays below the limit of twice its width.
const SPACE_GROWTH = 0.95;
const SPACE_SHRINK = 0.2;
const MAX_DIVIDED_LINES = 2;

const DIVISION_COST = 2_500;
const NEXT_DIVISION_COST = 6_000;
const CODE_GAP_COST = 50_000;
const SHORT_LINE_COST = 2_000_000;
// High enough that a line is rather loose than its neighbor much shorter.
const SHORTNESS_COST = 2;
const LONE_LAST_WORD_COST = 3_000;
// Below a lone last word: the last line moves closer together rather than leave one behind.
const LAST_LINE_SHRINK_COST = 1_000;

const endsDivided = (box: TextBox) => box.breakAfter === "hyphen" || box.breakAfter === "dash";

interface Sums {
  readonly boxes: readonly TextBox[];
  readonly width: Float64Array;
  readonly letterWidth: Float64Array;
  readonly letters: Float64Array;
  readonly space: Float64Array;
  readonly movingSpace: Float64Array;
  readonly movingSpaces: Float64Array;
}

function sumBoxes(boxes: readonly TextBox[]): Sums {
  const sums = () => new Float64Array(boxes.length + 1);
  const result = {
    boxes,
    width: sums(),
    letterWidth: sums(),
    letters: sums(),
    space: sums(),
    movingSpace: sums(),
    movingSpaces: sums(),
  };
  for (const [index, box] of boxes.entries()) {
    const next = index + 1;
    const moves = box.spaceMoves && box.space > 0;
    result.width[next] = result.width[index]! + box.width;
    result.letterWidth[next] = result.letterWidth[index]! + (box.letters > 0 ? box.width : 0);
    result.letters[next] = result.letters[index]! + box.letters;
    result.space[next] = result.space[index]! + box.space;
    result.movingSpace[next] = result.movingSpace[index]! + (moves ? box.space : 0);
    result.movingSpaces[next] = result.movingSpaces[index]! + (moves ? 1 : 0);
  }
  return result;
}

interface Fit {
  /** What the letters take of the difference to the column's width. */
  readonly letterPart: number;
  readonly rest: number;
  /** How much each space grows, as a share of its width; negative shrinks it. */
  readonly growth: number;
  readonly startsInCode: boolean;
  readonly room: number;
}

/** What it takes to fill the column with the boxes from `start` to `end`. */
function fitLine(sums: Sums, start: number, end: number, column: number): Fit {
  const { boxes } = sums;
  const last = boxes[end - 1]!;
  const startsInCode = start > 0 && boxes[start - 1]!.codeContinues;
  let width = sums.width[end]! - sums.width[start]!;
  if (last.breakAfter === "hyphen" && end < boxes.length) width += last.hyphen;
  if (startsInCode) width += 2 * boxes[start]!.codePadding;
  if (end < boxes.length && last.codeContinues) width += last.codePadding;
  // The space after the last box hangs outside the line.
  const spaces = sums.space[end - 1]! - sums.space[start]!;
  const room = column - width - spaces;
  const limit = LETTER_CHANGE * (sums.letterWidth[end]! - sums.letterWidth[start]!);
  const letterPart = Math.max(-limit, Math.min(limit, room));
  const rest = room - letterPart;
  const flexible = rest > 0 ? spaces : sums.movingSpace[end - 1]! - sums.movingSpace[start]!;
  const growth =
    flexible > 0 ? rest / flexible : Math.abs(rest) < 0.5 ? 0 : rest > 0 ? Infinity : -Infinity;
  return { letterPart, rest, growth, startsInCode, room };
}

const staysShort = (fit: Fit) => fit.growth > SPACE_GROWTH || (fit.startsInCode && fit.room > 0);

function lineCost(fit: Fit, isLast: boolean, boxCount: number, isFirst: boolean, column: number) {
  if (fit.growth < -SPACE_SHRINK - 1e-6) return Infinity;
  if (isLast) {
    if (fit.room < -0.01) return LAST_LINE_SHRINK_COST;
    return boxCount < 2 && !isFirst ? LONE_LAST_WORD_COST : 0;
  }
  if (staysShort(fit)) {
    return (
      SHORT_LINE_COST * (1 + (SHORTNESS_COST * fit.room) / column) +
      (fit.startsInCode ? CODE_GAP_COST : 0)
    );
  }
  const strain = Math.abs(fit.growth < 0 ? fit.growth / 0.3 : fit.growth / 0.6);
  return (1 + 100 * strain ** 3) ** 2;
}

/** Whether a word is too long for any line, so that no way of breaking the text can work. */
function hasTooLongWord(sums: Sums, column: number) {
  const { boxes, width } = sums;
  let start = 0;
  for (let end = 1; end <= boxes.length; end++) {
    if (end < boxes.length && boxes[end - 1]!.breakAfter === "none") continue;
    if (width[end]! - width[start]! > (column + 1) / (1 - LETTER_CHANGE)) return true;
    start = end;
  }
  return false;
}

/** The ends of the lines that together look best, from `from` on; null when nothing fits. */
function bestEnds(sums: Sums, column: number, from: number, dividedBefore: number) {
  const { boxes } = sums;
  const count = boxes.length;
  // One state for each end and the number of divided lines in a row that lead to it.
  const states = MAX_DIVIDED_LINES + 1;
  const costs = new Float64Array((count + 1) * states).fill(Infinity);
  const cameFrom = new Int32Array((count + 1) * states).fill(-1);
  costs[from * states + dividedBefore] = 0;
  for (let end = from + 1; end <= count; end++) {
    const last = boxes[end - 1]!;
    if (end < count && last.breakAfter === "none") continue;
    const divided = end < count && endsDivided(last);
    for (let start = end - 1; start >= from; start--) {
      if (sums.width[end]! - sums.width[start]! > column * 1.1 + 20) break;
      let line: number | null = null;
      for (let row = 0; row < states; row++) {
        const before = costs[start * states + row]!;
        if (before === Infinity || (divided && row === MAX_DIVIDED_LINES)) continue;
        line ??= lineCost(
          fitLine(sums, start, end, column),
          end === count,
          end - start,
          start === 0,
          column,
        );
        const cost =
          before + line + (divided ? DIVISION_COST + (row > 0 ? NEXT_DIVISION_COST : 0) : 0);
        const state = end * states + (divided ? row + 1 : 0);
        if (cost < costs[state]!) {
          costs[state] = cost;
          cameFrom[state] = start * states + row;
        }
      }
    }
  }
  let state = -1;
  for (let row = 0; row < states; row++) {
    const candidate = count * states + row;
    if (costs[candidate]! < (state < 0 ? Infinity : costs[state]!)) state = candidate;
  }
  if (state < 0) return null;
  const ends: number[] = [];
  while (Math.floor(state / states) > from) {
    ends.push(Math.floor(state / states));
    state = cameFrom[state]!;
  }
  return ends.reverse();
}

function finishLine(sums: Sums, start: number, end: number, column: number): FittedLine {
  const plain = { start, end, letterSpacing: 0, wordSpacing: 0, short: 0 };
  const fit = fitLine(sums, start, end, column);
  if (end === sums.boxes.length && fit.room >= -0.01) return plain;
  if (staysShort(fit)) return { ...plain, short: Math.max(0, fit.room) };
  const spaces = sums.movingSpaces[end - 1]! - sums.movingSpaces[start]!;
  const letters = sums.letters[end]! - sums.letters[start]! + spaces;
  return {
    ...plain,
    letterSpacing: letters > 0 ? fit.letterPart / letters : 0,
    // The browser fills a line by widening its spaces; it never narrows them.
    wordSpacing: fit.rest < 0 && spaces > 0 ? fit.rest / spaces : 0,
  };
}

const boxKey = (box: TextBox) =>
  `${box.text}\u0001${box.breakAfter[0]}${box.width.toFixed(1)}\u0002`;

export const planKey = (boxes: readonly TextBox[]) => boxes.map(boxKey).join("");

/**
 * Breaks a paragraph into lines as a whole. Lines that `shown` has in common with it, all but its
 * last one, keep their breaks: text that streams in never moves what is already read.
 */
export function planLines(
  boxes: readonly TextBox[],
  column: number,
  shown: LinePlan | null = null,
  key = planKey(boxes),
): LinePlan | null {
  if (boxes.length === 0) return null;
  const sums = sumBoxes(boxes);
  if (hasTooLongWord(sums, column)) return null;
  let kept: number[] = [];
  if (shown) {
    let common = 0;
    while (common < key.length && key[common] === shown.key[common]) common++;
    kept = shown.lines
      .slice(0, -1)
      .filter((_, index) => shown.keyEnds[index]! <= common)
      .map((line) => line.end)
      .filter((end) => end < boxes.length);
  }
  let ends: number[] | null = null;
  for (;;) {
    let divided = 0;
    for (const end of kept) divided = endsDivided(boxes[end - 1]!) ? divided + 1 : 0;
    const rest = bestEnds(sums, column, kept.at(-1) ?? 0, divided);
    if (rest) {
      ends = [...kept, ...rest];
      break;
    }
    if (kept.length === 0) return null;
    kept = kept.slice(0, -1);
  }
  const lines = ends.map((end, index) => finishLine(sums, ends[index - 1] ?? 0, end, column));
  const keyEnds: number[] = [];
  let at = 0;
  for (const line of lines) {
    for (let index = line.start; index < line.end; index++) at += boxKey(boxes[index]!).length;
    keyEnds.push(at);
  }
  return { key, keyEnds, lines };
}
