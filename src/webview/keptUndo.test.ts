import assert from "node:assert/strict";
import test from "node:test";
import { noteStep, stepBetween } from "./keptUndo.js";

test("A history follows typing, undo and redo, and begins anew after a change from elsewhere", () => {
  assert.deepEqual(stepBetween("abba", "aba"), { at: 2, out: "b", into: "" }); assert.deepEqual(stepBetween("one two", "one **two**"), { at: 4, out: "two", into: "**two**" });
  let history = noteStep(undefined, "", "a", "insertText"); history = noteStep(history, "a", "ab", "insertText"); history = noteStep(history, "ab", "a", "historyUndo");
  assert.deepEqual([history.text, history.steps.length, history.done], ["a", 2, 1]);
  history = noteStep(history, "a", "ab", "historyRedo"); assert.equal(history.done, 2);
  history = noteStep(noteStep(history, "ab", "a", "historyUndo"), "a", "ax", "insertText"); assert.deepEqual(history.steps.map(({ into }) => into), ["a", "x"], "typing after an undo drops what could be redone");
  history = noteStep(history, "ax", "", "historyUndo"); assert.deepEqual([history.steps.length, history.done], [2, 0], "two at once"); history = noteStep(history, "", "ax", "historyRedo"); assert.equal(history.done, 2);
  history = noteStep(history, "theirs", "theirs!", "insertText"); assert.deepEqual([history.steps, history.done], [[{ at: 6, out: "", into: "!" }], 1]);
  history = noteStep(history, "theirs!", "something", "historyUndo"); assert.deepEqual([history.text, history.steps.length], ["something", 0]);
  let long = noteStep(undefined, "", "0", "insertText"); for (let i = 1; i < 400; i++) long = noteStep(long, long.text, `${long.text}${i % 10}`, "insertText");
  assert.deepEqual([long.steps.length, long.done], [150, 150]);
});
