import test from "node:test";
import assert from "node:assert/strict";
import { answerKeySubmits, composerKeyIntent, composerRequiresModifier, composerShortcutHints, resolveSendShortcut, sendQueuedNowKeys, type ComposerKeyContext, type ComposerKeyEvent, type SendShortcut } from "./sendShortcut.js";

const key = (modifiers: Partial<ComposerKeyEvent> = {}): ComposerKeyEvent => ({ key: "Enter", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...modifiers });
const context = (overrides: Partial<ComposerKeyContext> = {}): ComposerKeyContext => ({ isMac: false, sendShortcut: "enter", prompt: "text", running: false, isNewChat: true, hasQueued: false, composerEmpty: false, ...overrides });
const intent = (sendShortcut: SendShortcut, prompt: string, modifiers: Partial<ComposerKeyEvent> = {}, isMac = false) => composerKeyIntent(key(modifiers), context({ isMac, sendShortcut, prompt }));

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
    assert.equal(composerKeyIntent({ ...key(), key: "Tab" }, context({ sendShortcut: mode })), null);
  }
});

test("Alt+Enter sends and closes only where the chat has a tab, whatever the send key is", () => {
  for (const sendShortcut of ["enter", "mod-enter-multiline", "mod-enter"] as const) for (const running of [false, true]) for (const isNewChat of [false, true]) {
    const on = context({ sendShortcut, prompt: "two\nlines", running, isNewChat, hasTab: true });
    assert.equal(composerKeyIntent(key({ altKey: true }), on), "close");
    for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) assert.equal(composerKeyIntent(key({ altKey: true, ...modifiers }), on), null);
    assert.equal(composerKeyIntent(key(), on), composerKeyIntent(key(), { ...on, hasTab: false }));
  }
});

test("Hints follow the mode, the prompt and whether the running turn can steer", () => {
  const hints = (sendShortcut: SendShortcut, prompt: string, running: boolean, canSteer = true, isMac = false) => composerShortcutHints({ isMac, sendShortcut, prompt, running, canSteer, isNewChat: true });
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

test("In an idle session the opposite shortcut sends and opens the next session; a new chat or a running turn keeps it as before", () => {
  const opposite = (overrides: Partial<ComposerKeyContext>, modifiers: Partial<ComposerKeyEvent>) => composerKeyIntent(key(modifiers), context(overrides));
  assert.equal(opposite({ isNewChat: false }, { ctrlKey: true }), "next");
  assert.equal(opposite({ isNewChat: false, isMac: true }, { metaKey: true }), "next");
  assert.equal(opposite({ isNewChat: false, running: true }, { ctrlKey: true }), "alternate");
  assert.equal(opposite({ isNewChat: true }, { ctrlKey: true }), "alternate");
  // When sending needs Ctrl/Cmd, send-and-next moves to Ctrl/Cmd+Shift+Enter with steering.
  assert.equal(opposite({ isNewChat: false, sendShortcut: "mod-enter" }, { ctrlKey: true }), "send");
  assert.equal(opposite({ isNewChat: false, sendShortcut: "mod-enter" }, { ctrlKey: true, shiftKey: true }), "next");
  assert.equal(opposite({ isNewChat: false, sendShortcut: "mod-enter-multiline", prompt: "a\nb" }, { ctrlKey: true, shiftKey: true }), "next");
  assert.equal(opposite({ isNewChat: false, sendShortcut: "mod-enter-multiline", prompt: "one" }, { ctrlKey: true }), "next");
  assert.equal(composerShortcutHints({ isMac: false, sendShortcut: "enter", prompt: "", running: false, canSteer: false, isNewChat: false }).title, "Enter to send · Shift+Enter for a new line · Ctrl+Enter to send and open the next session");
  assert.equal(composerShortcutHints({ isMac: true, sendShortcut: "mod-enter", prompt: "", running: false, canSteer: false, isNewChat: false }).title, "Cmd+Enter to send · Enter for a new line · Cmd+Shift+Enter to send and open the next session");
});

test("Ctrl+Enter and Ctrl/Cmd+Shift+Enter send the first queued message now as T3 Code binds them", () => {
  const queued = (overrides: Partial<ComposerKeyContext>, modifiers: Partial<ComposerKeyEvent>) => composerKeyIntent(key(modifiers), context({ hasQueued: true, running: true, ...overrides }));
  // Ctrl+Enter: on macOS always (Cmd is the send modifier); elsewhere only with nothing typed.
  assert.equal(queued({ isMac: true, composerEmpty: false }, { ctrlKey: true }), "sendQueuedNow");
  assert.equal(queued({ composerEmpty: true }, { ctrlKey: true }), "sendQueuedNow");
  assert.equal(queued({ composerEmpty: false }, { ctrlKey: true }), "alternate");
  assert.equal(queued({ composerEmpty: true, hasQueued: false }, { ctrlKey: true }), "alternate");
  assert.equal(queued({ composerEmpty: true, sendShortcut: "mod-enter" }, { ctrlKey: true }), "sendQueuedNow");
  assert.equal(queued({ composerEmpty: false, sendShortcut: "mod-enter" }, { ctrlKey: true }), "send");
  assert.equal(queued({ isMac: true, composerEmpty: true }, { metaKey: true }), "alternate");
  // Ctrl/Cmd+Shift+Enter works while typing, unless sending needs the modifier; then only when empty.
  assert.equal(queued({ composerEmpty: false }, { ctrlKey: true, shiftKey: true }), "sendQueuedNow");
  assert.equal(queued({ isMac: true, composerEmpty: false }, { metaKey: true, shiftKey: true }), "sendQueuedNow");
  assert.equal(queued({ composerEmpty: false, hasQueued: false }, { ctrlKey: true, shiftKey: true }), null);
  assert.equal(queued({ composerEmpty: false, sendShortcut: "mod-enter" }, { ctrlKey: true, shiftKey: true }), "alternate");
  assert.equal(queued({ composerEmpty: true, sendShortcut: "mod-enter" }, { ctrlKey: true, shiftKey: true }), "sendQueuedNow");
  assert.deepEqual(sendQueuedNowKeys(false), ["Ctrl", "↵"]);
  assert.deepEqual(sendQueuedNowKeys(true), ["⌃", "↵"]);
});
