import test from "node:test";
import assert from "node:assert/strict";
import { isFolded, largePage, neverCame, openQuestion, openQuestionPage, openWhenItComes, questionToReopen, turnQuestion, untilNextChoice } from "./questionPlaces.js";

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
test("A later choice ends what is still on its way, and one that failed leaves nothing", () => {
  assert.equal(openQuestion("f", ["here"], false), "here");
  openQuestionPage({ threadId: "f", requestId: "here" }); const wanted = untilNextChoice(); turnQuestion("f", ["here"], "here", false);
  assert.deepEqual([openQuestion("f", ["here"], true), largePage(), wanted()], [undefined, null, false], "My message, after Enlarge");
  openQuestionPage({ threadId: "f", requestId: "later" }); turnQuestion("f", ["here"], "here", true); assert.deepEqual([openQuestion("f", ["here", "later"], true), largePage()], ["here", null]);
  openWhenItComes("lost"); neverCame("lost"); assert.equal(openQuestion("g", ["lost"], true), undefined);
  openQuestionPage({ threadId: "g", requestId: "shown" }); assert.equal(openQuestion("g", ["shown"], true), "shown"); assert.notEqual(largePage(), null, "its own opening keeps it large");
});
test("As one line it opens only for the user, and is folded and not waiting", () => {
  assert.equal(openQuestion("h", ["one", "two"], undefined, true), undefined, "without waiting for the draft"); assert.deepEqual(["one", "two"].map((id) => isFolded("h", id)), [true, true]);
  assert.equal(openQuestion("h", ["one", "two"], false), undefined, "it keeps its place when the setting changes"); turnQuestion("h", ["one", "two"], "two", true); assert.equal(openQuestion("h", ["one", "two"], false, true), "two");
  openWhenItComes("three"); assert.equal(openQuestion("h", ["one", "two", "three"], true, true), "three", "asked for");
});
