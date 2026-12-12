import test from "node:test";
import assert from "node:assert/strict";
import { answerKeySubmits, composerKeyIntent, composerRequiresModifier, composerShortcutHints, resolveSendShortcut, type ComposerKeyEvent, type SendShortcut } from "./sendShortcut.js";

const key = (modifiers: Partial<ComposerKeyEvent> = {}): ComposerKeyEvent => ({ key: "Enter", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...modifiers });
const intent = (sendShortcut: SendShortcut, prompt: string, modifiers: Partial<ComposerKeyEvent> = {}, isMac = false) => composerKeyIntent(key(modifiers), { isMac, sendShortcut, prompt });

test("Unknown or missing send shortcut values fall back to Enter", () => {
  assert.equal(resolveSendShortcut(undefined), "enter");
  assert.equal(resolveSendShortcut("ctrl-enter"), "enter");
  for (const value of ["enter", "mod-enter-multiline", "mod-enter"] as const) assert.equal(resolveSendShortcut(value), value);
});

test("Ctrl/Cmd+Enter is required only in the always mode or for a multi-line multiline-mode prompt", () => {
  assert.equal(composerRequiresModifier("enter", "two\nlines"), false);
  assert.equal(composerRequiresModifier("mod-enter-multiline", "one line"), false);
  assert.equal(composerRequiresModifier("mod-enter-multiline", "two\nlines"), true);
  assert.equal(composerRequiresModifier("mod-enter-multiline", "two\r\nlines"), true);
  assert.equal(composerRequiresModifier("mod-enter", ""), true);
});

test("Enter sends, inserts a new line or takes the opposite action as T3 Code's send shortcut does", () => {
  const cases: Array<[SendShortcut, string, Partial<ComposerKeyEvent>, ReturnType<typeof composerKeyIntent>]> = [
    ["enter", "one line", {}, "send"],
    ["enter", "one line", { shiftKey: true }, "newline"],
    ["enter", "one line", { ctrlKey: true }, "alternate"],
    ["enter", "one line", { metaKey: true }, "alternate"],
    ["enter", "one line", { ctrlKey: true, shiftKey: true }, null],
    ["mod-enter-multiline", "one line", {}, "send"],
    ["mod-enter-multiline", "one line", { ctrlKey: true }, "alternate"],
    ["mod-enter-multiline", "two\nlines", {}, "newline"],
    ["mod-enter-multiline", "two\nlines", { ctrlKey: true }, "send"],
    ["mod-enter-multiline", "two\nlines", { ctrlKey: true, shiftKey: true }, "alternate"],
    ["mod-enter", "one line", {}, "newline"],
    ["mod-enter", "one line", { shiftKey: true }, "newline"],
    ["mod-enter", "one line", { metaKey: true }, "send"],
    ["mod-enter", "one line", { metaKey: true, shiftKey: true }, "alternate"],
  ];
  for (const [mode, prompt, modifiers, expected] of cases) assert.equal(intent(mode, prompt, modifiers), expected, `${mode} ${JSON.stringify(prompt)} ${JSON.stringify(modifiers)}`);
});

test("Alt+Enter and other keys are left to the reference opener and the textarea", () => {
  for (const mode of ["enter", "mod-enter-multiline", "mod-enter"] as const) {
    assert.equal(intent(mode, "text", { altKey: true }), null);
    assert.equal(intent(mode, "text", { altKey: true, ctrlKey: true }), null);
    assert.equal(composerKeyIntent({ ...key(), key: "Tab" }, { isMac: false, sendShortcut: mode, prompt: "text" }), null);
  }
});

test("Hints follow the mode, the prompt and whether the running turn can steer", () => {
  const hints = (sendShortcut: SendShortcut, prompt: string, running: boolean, canSteer = true, isMac = false) => composerShortcutHints({ isMac, sendShortcut, prompt, running, canSteer });
  assert.deepEqual(hints("enter", "", false), { primary: "Enter to send", secondary: "Shift+Enter for a new line", title: "Enter to send · Shift+Enter for a new line" });
  assert.deepEqual(hints("enter", "", true), { primary: "Enter to queue", secondary: "Ctrl+Enter to steer", title: "Enter to queue · Ctrl+Enter to steer · Shift+Enter for a new line" });
  assert.equal(hints("enter", "", true, false).title, "Enter to queue · Shift+Enter for a new line");
  assert.deepEqual(hints("mod-enter", "", false, true, true), { primary: "Cmd+Enter to send", secondary: "Enter for a new line", title: "Cmd+Enter to send · Enter for a new line" });
  assert.equal(hints("mod-enter", "", true).title, "Ctrl+Enter to queue · Ctrl+Shift+Enter to steer · Enter for a new line");
  assert.equal(hints("mod-enter-multiline", "one", false).primary, "Enter to send");
  assert.equal(hints("mod-enter-multiline", "one\ntwo", false).primary, "Ctrl+Enter to send");
});

test("A question's answer field follows the same send shortcut", () => {
  assert.equal(answerKeySubmits(key(), false, "enter", "yes"), true);
  assert.equal(answerKeySubmits(key({ shiftKey: true }), false, "enter", "yes"), false);
  assert.equal(answerKeySubmits(key(), false, "mod-enter", "yes"), false);
  assert.equal(answerKeySubmits(key({ ctrlKey: true }), false, "mod-enter", "yes"), true);
  assert.equal(answerKeySubmits(key(), false, "mod-enter-multiline", "yes\nand"), false);
  assert.equal(answerKeySubmits(key({ metaKey: true }), true, "mod-enter-multiline", "yes\nand"), true);
});
