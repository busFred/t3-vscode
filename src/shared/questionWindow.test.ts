import assert from "node:assert/strict";
import test from "node:test";
import { dragBox, fitAnswerShare, fitBox, parseQuestionWindow, standardBox, windowArea } from "./questionWindow.js";

test("The question window stays whole in its tab, large enough, and the edge across stays when one is dragged", () => {
  const area = windowArea(1000, 700), box = standardBox(area); assert.deepEqual(box, { x: 16, y: 16, width: 968, height: 668 });
  assert.deepEqual(dragBox(box, "nw", 100, 5000, area), { x: 116, y: 364, width: 868, height: 320 }); assert.deepEqual(dragBox(box, "e", 9_999, 0, area), { ...box, width: 976 });
  assert.deepEqual(dragBox({ x: 100, y: 100, width: 500, height: 400 }, "move", -9_999, 9_999, area), { x: 8, y: 292, width: 500, height: 400 });
  assert.deepEqual(fitBox({ x: 900, y: 900, width: 1_152, height: 768 }, windowArea(400, 300)), { x: 8, y: 8, width: 384, height: 284 }, "A smaller tab makes it smaller");
  assert.deepEqual([fitAnswerShare(0.01, 1_000, "row"), fitAnswerShare(0.99, 1_000, "row"), fitAnswerShare(0.4, 1_000, "row")], [0.2, 0.8, 0.4]);
});
test("Only a whole saved window is taken", () => {
  const saved = { box: { x: 1, y: 2, width: 3, height: 4 }, row: 0.3, column: null }; assert.deepEqual(parseQuestionWindow(saved), saved); assert.deepEqual(parseQuestionWindow({ ...saved, maximized: true }), { ...saved, maximized: true }); assert.deepEqual(parseQuestionWindow({ box: null, row: null, column: null }), { box: null, row: null, column: null });
  for (const bad of [undefined, null, 1, {}, { ...saved, row: "x" }, { ...saved, box: { x: 1 } }, { ...saved, box: { ...saved.box, x: Number.NaN } }]) assert.equal(parseQuestionWindow(bad), undefined);
});
