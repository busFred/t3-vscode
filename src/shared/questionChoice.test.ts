import assert from "node:assert/strict";
import test from "node:test";
import { answerToSend, readableAnswer, shownAnswer, isOptionPicked, pickOption, typeWords } from "./questionChoice.js";

const options = [{ label: "Left side", value: "left" }, { label: "Right side", value: "right" }], one = { id: "q", options }, many = { ...one, multiSelect: true };

test("Picking an option keeps the text, typing keeps the option, and a second click takes only the option back", () => {
  const typed = typeWords(one, undefined, "1) yes 2) no"), picked = pickOption(one, typed, "left"), more = typeWords(one, picked, "1) yes 2) no, but later");
  assert.deepEqual(more, { customAnswer: "1) yes 2) no, but later", selectedOptionValues: ["left"] }); assert.equal(isOptionPicked(one, more, "left"), true);
  assert.deepEqual(pickOption(one, more, "right"), { customAnswer: more.customAnswer, selectedOptionValues: ["right"] }); assert.deepEqual(pickOption(one, more, "left"), { customAnswer: more.customAnswer });
  assert.deepEqual(typeWords(one, more, ""), { customAnswer: "", selectedOptionValues: ["left"] });
  assert.deepEqual(pickOption(many, pickOption(many, typed, "left"), "right"), { customAnswer: typed.customAnswer, selectedOptionValues: ["left", "right"] });
});

test("Both are sent, the option first; alone each is what it was before", () => {
  const both = { selectedOptionValues: ["left"], customAnswer: " but later " };
  assert.equal(answerToSend(one, both), "left\n\nbut later"); assert.deepEqual(answerToSend(many, both), ["left", "but later"]);
  assert.equal(answerToSend(one, { selectedOptionValues: ["left"], customAnswer: "  " }), "left"); assert.equal(answerToSend(one, { customAnswer: "mine" }), "mine"); assert.equal(answerToSend(one, {}), null); assert.deepEqual(answerToSend(many, {}), []);
  assert.equal(answerToSend({ id: "q", options: [{ label: "Yes" }] }, { selectedOptionValues: ["Yes"], customAnswer: "please" }), "Yes\n\nplease");
});

test("Where only an exact option is taken no words go along; a required number of options still counts; a prefilled text alone adds nothing", () => {
  assert.equal(answerToSend({ ...one, allowCustomAnswer: false }, { selectedOptionValues: ["left"], customAnswer: "x" }), "left");
  const two = { ...many, required: true, minSelections: 2 }; assert.equal(answerToSend(two, { selectedOptionValues: ["left"], customAnswer: "x" }), null); assert.deepEqual(answerToSend(two, { selectedOptionValues: ["left", "right"], customAnswer: "x" }), ["left", "right", "x"]);
  const filled = { ...one, initialAnswer: "As it is" }; assert.equal(answerToSend(filled, { selectedOptionValues: ["left"], customAnswer: "As it is" }), "left"); assert.equal(answerToSend(filled, { selectedOptionValues: ["left"], customAnswer: "As it was" }), "left\n\nAs it was"); assert.equal(answerToSend(filled, { customAnswer: "As it is" }), "As it is");
});

test("An answer with words shows the option by its label", () => {
  assert.equal(readableAnswer(options, "left\n\nbut later"), "Left side\n\nbut later"); assert.equal(readableAnswer(options, "right"), "Right side");
  assert.equal(readableAnswer(options, "left, I think"), "left, I think"); assert.equal(readableAnswer([], "own"), "own");
});

test("For a server that takes option and words as one text the option goes out by its label", () => {
  const draft = { selectedOptionValues: ["left"], customAnswer: "for buttons" };
  assert.equal(answerToSend(one, draft, true), "Left side\n\nfor buttons"); assert.equal(answerToSend(one, draft), "left\n\nfor buttons");
  assert.deepEqual(answerToSend(many, draft, true), ["left", "for buttons"]); assert.equal(answerToSend(one, { selectedOptionValues: ["left"] }, true), "left");
});

test("Where a label is another option's value the history shows the answer as it was sent", () => {
  const mixed = [{ label: "Blue", value: "Red" }, { label: "Red", value: "r" }];
  assert.equal(readableAnswer(mixed, "Red"), "Red"); assert.equal(readableAnswer(mixed, "Red\n\nplease"), "Red\n\nplease"); assert.equal(readableAnswer(mixed, "r\n\nplease"), "Red\n\nplease"); assert.equal(readableAnswer(mixed, "Blue"), "Blue");
  assert.equal(shownAnswer(options, ["left", "own words"]), "Left side, own words"); assert.equal(shownAnswer(options, { answers: ["left"] }), "Left side"); assert.equal(shownAnswer(mixed, ["Red", "r"]), "Red, Red");
});
