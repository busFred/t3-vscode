import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { keepCursor } from "./keepCursor.js";

function page(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const frames: Array<() => void> = [], window = new EventTarget(), document = Object.assign(new EventTarget(), { hidden: false, focused: true, hasFocus: () => document.focused }), input = { isConnected: true, asked: 0, focus: () => { input.asked++; document.focused = true; } };
  const before = { window: globalThis.window, document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame };
  Object.assign(globalThis, { window, document, requestAnimationFrame: (run: () => void) => frames.push(run) }); t.after(() => Object.assign(globalThis, before));
  const draw = () => { for (const run of frames.splice(0)) run(); };
  const lose = () => { document.focused = false; window.dispatchEvent(new Event("blur")); draw(); return document.focused; };
  return { window, document, input, draw, lose, start: () => keepCursor(input as unknown as HTMLTextAreaElement) };
}

test("The cursor comes back after the one loss of a late reveal, and the next loss is the user's", (t) => {
  const { start, draw, lose, input } = page(t); start(); draw(); t.mock.timers.tick(900);
  assert.equal(lose(), true); assert.equal(input.asked, 1); assert.equal(lose(), false, "someone clicked elsewhere"); assert.equal(input.asked, 1);
});

test("It asks again until the box has the focus, in a tab that only now shows", (t) => {
  const { start, draw, input, document, window } = page(t); document.hidden = true; document.focused = false; const own = input.focus; input.focus = () => { input.asked++; };
  start(); t.mock.timers.tick(60_000); document.hidden = false; document.dispatchEvent(new Event("visibilitychange")); draw(); window.dispatchEvent(new Event("blur")); draw(); assert.deepEqual([input.asked, document.focused], [2, false]);
  input.focus = own; window.dispatchEvent(new Event("focus")); draw(); assert.deepEqual([input.asked, document.focused], [3, true]);
});

test("A key, a click, another tab, another chat or a second ends it, so it takes no focus later", (t) => {
  const ends: Array<(at: ReturnType<typeof page>, end: () => void) => void> = [({ window }) => window.dispatchEvent(new Event("keydown")), ({ window }) => window.dispatchEvent(new Event("pointerdown")),
    ({ document }) => { document.hidden = true; document.dispatchEvent(new Event("visibilitychange")); document.hidden = false; }, (_, end) => end(), () => t.mock.timers.tick(1000), ({ input }) => { input.isConnected = false; }];
  const at = page(t);
  for (const finish of ends) { at.document.focused = true; at.input.isConnected = true; at.input.asked = 0; const end = at.start(); at.draw(); finish(at, end); assert.equal(at.lose(), false, String(finish)); assert.equal(at.input.asked, 0); at.draw(); }
});
