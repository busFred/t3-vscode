import test from "node:test";
import assert from "node:assert/strict";
import { openQuestion, openWhenItComes, questionToReopen, turnQuestion } from "./questionPlaces.js";

test("A question opens by itself only over an empty message box, and stays as the user left it", () => {
  assert.equal(openQuestion("a", ["one"], undefined), undefined, "not before the draft is known");
  assert.equal(openQuestion("a", ["one"], true), undefined); assert.equal(openQuestion("a", ["one"], false), undefined, "sending the message does not open it");
  turnQuestion("a", ["one"], "one", true); assert.equal(openQuestion("a", ["one"], true), "one");
  assert.equal(openQuestion("b", ["one"], false), "one", "each chat has its own");
});
test("An open question is not replaced by one that comes before it; the next opens once it is gone", () => {
  assert.equal(openQuestion("c", ["old"], false), "old"); assert.equal(openQuestion("c", ["new", "old"], false), "old");
  assert.equal(openQuestion("c", ["new"], false), "new");
  turnQuestion("c", ["new", "third"], "third", true); assert.equal(openQuestion("c", ["new", "third"], false), "third");
  turnQuestion("c", ["new", "third"], "third", false); assert.equal(openQuestion("c", ["new", "third"], false), undefined);
});
test("One the user asked to answer after all opens also over a draft", () => {
  openWhenItComes("back"); assert.equal(openQuestion("d", ["back"], true), "back");
});
test("Back from the message comes the one that was open last", () => {
  assert.equal(openQuestion("e", ["one", "two"], true), undefined); assert.equal(questionToReopen("e", ["one", "two"]), "one", "none was open yet");
  turnQuestion("e", ["one", "two"], "one", true); turnQuestion("e", ["one", "two"], "two", true); turnQuestion("e", ["one", "two"], "two", false);
  assert.equal(questionToReopen("e", ["one", "two"]), "two"); assert.equal(questionToReopen("e", ["one"]), "one", "the last one is gone");
});
