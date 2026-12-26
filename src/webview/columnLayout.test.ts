import { test as it } from "node:test";
import assert from "node:assert/strict";

import { layOutColumns, type RowBoxes, type Span } from "./columnLayout.js";

const COLUMN = 800;
const ROW = 1500;
const LINE = 23;

/** Rows of text lines, some with blocks among them that take the place of lines. */
function thread(blocksOf: (row: number) => ReadonlyArray<Span>, rowCount = 8) {
  const boxes = Array.from({ length: rowCount }, (_, row): RowBoxes => {
    const blocks = blocksOf(row);
    const lines: Span[] = [];
    for (let top = 0; top + LINE <= ROW; top += LINE)
      if (!blocks.some(([from, to]) => top < to && top + LINE > from))
        lines.push([top + 3, top + LINE - 3]);
    return { lines, blocks };
  });
  const length = rowCount * ROW;
  const all = (kind: keyof RowBoxes) =>
    boxes.flatMap((row, index) =>
      row[kind].map(([top, bottom]): Span => [index * ROW + top, index * ROW + bottom]),
    );
  return {
    length,
    lines: all("lines"),
    blocks: all("blocks"),
    layOut: (scrollTop: number, columnCount: number, wasBefore: boolean | null = null) => {
      const row = Math.min(rowCount - 1, Math.floor(scrollTop / ROW));
      const result = layOutColumns({
        rowCount,
        heightOf: () => ROW,
        anchor: { row, top: row * ROW - scrollTop },
        boxesAt: (index) => boxes[index]!,
        columnCount,
        columnHeight: COLUMN,
        stripTop: -scrollTop,
        room: length - COLUMN - scrollTop,
        wasBefore: () => wasBefore,
      });
      // What each column shows of the thread, from the list's back to the first.
      const shown = [
        {
          from: result.seams[0]!.start + scrollTop,
          to: result.listTop + COLUMN + scrollTop,
          gap: result.seams[0]!.start - result.listTop,
        },
        ...result.ends.map((end, column) => ({
          from: (result.seams[column + 1]?.start ?? result.top) + scrollTop,
          to: result.seams[column]!.stop + scrollTop,
          gap: Math.max(
            end - result.seams[column]!.stop,
            (result.seams[column + 1]?.start ?? result.top) - (end - COLUMN),
          ),
        })),
      ];
      return { result, shown };
    },
  };
}

const cuts = (spans: ReadonlyArray<Span>, y: number) =>
  spans.some(([top, bottom]) => top < y - 1 && bottom > y + 1);

it("shows every line and block once and whole, wherever the seams fall", () => {
  const { lines, blocks, layOut, length } = thread((row) =>
    row % 3 === 2
      ? []
      : [
          [230, 230 + 200 + (row % 4) * 60],
          [900, 1290],
        ],
  );
  for (const columnCount of [1, 2, 3]) {
    for (let scrollTop = columnCount * COLUMN; scrollTop < length - COLUMN; scrollTop += 17) {
      const { shown } = layOut(scrollTop, columnCount);
      for (const [column, { from, to, gap }] of shown.entries()) {
        const later = shown[column - 1];
        if (later) assert.ok(Math.abs(to - later.from) < .01);
        if (column < columnCount) assert.equal(cuts([...lines, ...blocks], from), false);
        // One block leaves a quarter of a column empty at most; two may share a column's two ends.
        if (columnCount === 1) assert.ok(gap <= COLUMN / 4 + 1);
      }
    }
  }
});

it("puts a block in the column with its larger part, and does not flip at the middle", () => {
  const { layOut } = thread(() => [[230, 630]]);
  const before = (into: number, was: boolean | null) =>
    layOut(3 * ROW + 230 + into, 1, was).result.seams[0]!.block?.before;
  assert.equal(before(100, null), false);
  assert.equal(before(300, null), true);
  assert.deepEqual([before(190, true), before(210, false)], [true, false]);
});

it("ends the way up with the first message at the top of the first column", () => {
  const { layOut } = thread(() => []);
  const { result } = layOut(0, 2);
  assert.ok(Math.abs(result.missing - 2 * COLUMN) < .01);
  assert.ok(Math.abs(result.top) < .01);
  // A chat shorter than its columns stays at its end.
  const short = thread(() => [], 1).layOut(0, 2);
  assert.equal(short.result.missing, ROW - COLUMN);
});
