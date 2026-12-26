import test from "node:test";
import assert from "node:assert/strict";
import { digitShortcutQuestion, keepsTypedKeys, keyBesideAnswer, questionOptionIndex } from "./questionShortcuts.js";

const key = (value: string, modifiers: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; defaultPrevented: boolean }> = {}) => ({ key: value, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, ...modifiers });

test("Digits 1–9 pick an existing option; others, modified or handled keys do not", () => {
  assert.equal(questionOptionIndex(key("1"), 2), 0);
  assert.equal(questionOptionIndex(key("2"), 2), 1);
  assert.equal(questionOptionIndex(key("3"), 2), null);
  assert.equal(questionOptionIndex(key("9"), 12), 8);
  assert.equal(questionOptionIndex(key("0"), 12), null);
  assert.equal(questionOptionIndex(key("a"), 3), null);
  for (const modifier of ["ctrlKey", "metaKey", "altKey", "defaultPrevented"] as const) assert.equal(questionOptionIndex(key("1", { [modifier]: true }), 3), null, modifier);
});

test("Text fields and popups keep digits; option controls and the transcript do not", () => {
  const at = (matches: string | null) => ({ closest: (selector: string) => matches !== null && selector.split(",").includes(matches) ? {} : null });
  for (const editable of ["textarea", "select", '[contenteditable="true"]', '[role="textbox"]', '[role="dialog"]', '[role="listbox"]']) assert.equal(keepsTypedKeys(at(editable)), true, editable);
  assert.equal(keepsTypedKeys(at("input:not([type=radio]):not([type=checkbox]):not([type=button]):not([type=submit])")), true);
  assert.equal(keepsTypedKeys(at(null)), false);
  assert.equal(keepsTypedKeys(null), false);
  assert.equal(keepsTypedKeys({}), false);
});

test("Digits answer the question that holds focus, else the first question with options", () => {
  const questions = [{ id: "free", options: [] }, { id: "layout", options: ["a", "b"] }, { id: "theme", options: ["c"] }];
  assert.equal(digitShortcutQuestion(questions, null)?.id, "layout");
  assert.equal(digitShortcutQuestion(questions, "theme")?.id, "theme");
  assert.equal(digitShortcutQuestion(questions, "free")?.id, "layout");
  assert.equal(digitShortcutQuestion([{ id: "free", options: [] }], null), undefined);
});

test("Beside the answer field letters belong into it and digits pick, until it has text; Alt+digit picks from anywhere", () => {
  const box = { closest: () => ({}) }, beside = { closest: () => null }, press = (key: string, more: object = {}) => ({ key, code: `Digit${key}`, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, target: beside, ...more });
  assert.deepEqual(keyBesideAnswer(press("2"), 3, ""), { pick: 1 }); assert.equal(keyBesideAnswer(press("2"), 3, "1) yes"), "type"); assert.equal(keyBesideAnswer(press("7"), 3, ""), null, "past the last option"); assert.equal(keyBesideAnswer(press("7"), 0, ""), "type");
  assert.equal(keyBesideAnswer(press("2", { target: box }), 3, ""), null, "in the field it is text"); assert.deepEqual(keyBesideAnswer(press("™", { code: "Digit2", altKey: true, target: box }), 3, "1) yes"), { pick: 1 });
  assert.equal(keyBesideAnswer(press("a"), 0, ""), "type"); assert.equal(keyBesideAnswer(press("a"), 0, null), null, "no field");
  assert.equal(keyBesideAnswer(press(" "), 3, "x"), "type"); assert.equal(keyBesideAnswer(press(" "), 3, ""), null);
  for (const key of ["Enter", "ArrowDown", "Tab"]) assert.equal(keyBesideAnswer(press(key), 3, "x"), null); assert.equal(keyBesideAnswer(press("c", { ctrlKey: true }), 3, "x"), null);
});
