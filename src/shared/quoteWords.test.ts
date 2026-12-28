import test from "node:test";
import assert from "node:assert/strict";
import { formattedCommentWords, shortQuote } from "./quoteWords.js";

test("Only one plain line is edited in a quote's label; all else is shown without its marks", () => {
  for (const plain of ["is this so?", "see src/a.ts, 3 * 4", "a | b"]) assert.equal(formattedCommentWords(plain), null, plain);
  for (const [comment, words] of [["**no**, not `this`", "no, not this"], ["one\ntwo", "one two"], ["- a\n- b", "a b"], ["see ![the plan](t3-context://v1/image/image_1_a)", "see the plan"], ["| a | b |\n| --- | --- |\n| 1 | x<br>y |", "a b 1 x y"]] as const) assert.equal(formattedCommentWords(comment), words);
  assert.equal(shortQuote("It costs nothing, so you can send it again whenever"), "It costs nothing, so you can send it…"); assert.equal(shortQuote(" short\n one "), "short one");
});
