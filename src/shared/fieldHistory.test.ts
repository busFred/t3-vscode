import assert from "node:assert/strict";
import test from "node:test";
import { noteEdit, stepHistory, type History, type Shot } from "./fieldHistory.js";

const at = (text: string, start = text.length, end = start): Shot => ({ text, start, end });
/** Makes every edit after the one before it, and ends with the texts that undo gives. */
const undone = (history: History | undefined) => { const texts: string[] = []; for (let next = stepHistory(history, history!.text, false); next; next = stepHistory(next.history, next.shot.text, false)) texts.push(next.shot.text); return texts; };
const typed = (words: string, from = at(""), history?: History) => { let shot = from; for (const letter of words) { const next = at(shot.text.slice(0, shot.start) + letter + shot.text.slice(shot.end), shot.start + 1); history = noteEdit(history, shot, next, "insertText"); shot = next; } return history!; };

test("Letters in a row are one step, a new word begins the next", () => {
  assert.deepEqual(undone(typed("one two  three")), ["one two  ", "one ", ""]);
  const moved = typed("b", at("one", 0), typed("one")); assert.deepEqual([moved.text, undone(moved)], ["bone", ["one", ""]], "a click elsewhere ends the row");
  let erased = typed("word"); for (const text of ["wor", "wo"]) erased = noteEdit(erased, at(erased.text), at(text), "deleteContentBackward"); assert.deepEqual(undone(erased), ["word", ""]);
  const dragged = noteEdit(noteEdit(typed("ab"), at("ab", 0, 1), at("b", 0), "deleteByDrag"), at("b", 1), at("ba", 1, 2), "insertFromDrop"); assert.deepEqual(undone(dragged), ["b", "ab", ""]);
});

test("Undo and redo put the caret back where it was, also between equal letters", () => {
  const history = typed("a", at("aaaa", 0)), back = stepHistory(history, "aaaaa", false)!; assert.deepEqual(back.shot, at("aaaa", 0)); assert.deepEqual(stepHistory(back.history, "aaaa", true)!.shot, at("aaaaa", 1));
  const bold = noteEdit(undefined, at("one two", 4, 7), at("one **two**", 6, 9)); assert.deepEqual(stepHistory(bold, bold.text, false)!.shot, at("one two", 4, 7)); assert.deepEqual(stepHistory(stepHistory(bold, bold.text, false)!.history, "one two", true)!.shot, at("one **two**", 6, 9));
});

test("An edit after an undo drops what could be redone; one that changes nothing does not", () => {
  const history = typed("one two"), back = stepHistory(history, "one two", false)!.history;
  assert.equal(noteEdit(back, at("one ", 0, 3), at("one ", 3), "insertFromPaste"), back); assert.equal(stepHistory(back, "one ", true)!.shot.text, "one two");
  const next = typed("x", at("one "), back); assert.equal(stepHistory(next, next.text, true), null); assert.deepEqual(undone(next), ["one ", ""]);
});

test("A text from elsewhere begins a new history, and none is undone into it", () => {
  const history = typed("mine"); assert.equal(stepHistory(history, "theirs", false), null);
  assert.deepEqual(undone(typed("!", at("theirs"), history)), ["theirs"]);
});

test("A history is bounded in steps and characters, and keeps its last step", () => {
  let history: History | undefined, shot = at(""); for (let i = 0; i < 400; i++) { const next = at(`${shot.text}line\n`); history = noteEdit(history, shot, next, "insertFromPaste"); shot = next; }
  assert.deepEqual([history!.steps.length, history!.done], [150, 150]);
  const large = "x".repeat(600_000); history = noteEdit(history, shot, at(large), "insertFromPaste"); history = noteEdit(history, at(large), at("y".repeat(600_000)), "insertFromPaste");
  assert.deepEqual([history.steps.length, undone(history)[0]], [1, large]);
});

test("A step takes the pictures of its answer along, and undo and redo move them back and forth", () => {
  const both = { named: ["a"], text: at("oak") }, pasted = noteEdit(typed("oak"), both.text, both.text, "", { keys: both.named, joins: true });
  const back = stepHistory(pasted, "oak", false)!; assert.deepEqual([back.shot.text, back.pictures], ["oak", { keys: ["a"], joins: false }], "a pasted picture leaves without a change of the text");
  assert.deepEqual(stepHistory(back.history, "oak", true)!.pictures, { keys: ["a"], joins: true }); assert.equal(stepHistory(back.history, "oak", false)!.shot.text, "");
  const emptied = noteEdit(pasted, at("oak", 0, 3), at(""), "deleteContentBackward", { keys: ["a"], joins: false }), more = typed("x", at(""), emptied);
  const first = stepHistory(more, "x", false)!; assert.deepEqual([first.shot.text, first.pictures], ["", undefined], "what was typed since is a step of its own");
  assert.deepEqual(stepHistory(first.history, "", false)!.pictures, { keys: ["a"], joins: true });
});
