import test from "node:test";
import assert from "node:assert/strict";
import { chatColumnsLayout, ONE_COLUMN, parseChatColumns } from "./chatColumns.js";

test("Columns shorten their lines before one is dropped, and a side bar keeps one", () => {
  const at = (columns: number, width: number, lineWidth: number | null = null) => { const { count, maxCount, chars } = chatColumnsLayout({ columns, lineWidth }, width, 7); return [count, maxCount, chars]; };
  assert.deepEqual(at(1, 1400), [1, 4, 104]); assert.deepEqual(at(2, 1400), [2, 4, 91]); assert.deepEqual(at(2, 1400, 60), [2, 4, 60]);
  assert.deepEqual(at(3, 760), [2, 2, 45]); assert.deepEqual(at(2, 320), [1, 1, 38]);
  const { width, stride } = chatColumnsLayout({ columns: 3, lineWidth: null }, 1500, 7); assert.ok(3 * width + 2 * (stride - width) <= 1500);
  assert.deepEqual([parseChatColumns({ columns: 2, lineWidth: null }), parseChatColumns({ columns: 9, lineWidth: null }), parseChatColumns({ columns: 1, lineWidth: 5 }), parseChatColumns(null)], [{ columns: 2, lineWidth: null }, undefined, undefined, undefined]);
  assert.equal(ONE_COLUMN.columns, 1);
});
