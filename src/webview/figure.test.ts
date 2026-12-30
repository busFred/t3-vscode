import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "./figure.js";

const PLOT = "Time to open. Lower is better.\n\nFiles | Full | Parts\n100 | 1.0 (0.9-1.1) | 0.9\n3,000 | 4.5 (4.2-4.7) | ~1.2\n\nKind: lines\nAxis: Time (seconds)\nFull: reads every file";

test("A figure is read, and one that cannot be drawn says why", () => {
  const figure = read(PLOT); assert.ok(typeof figure !== "string" && figure.kind === "lines");
  assert.equal(figure.caption, "Time to open. Lower is better."); assert.deepEqual(figure.series.map(({ name, meaning }) => [name, meaning]), [["Full", "reads every file"], ["Parts", ""]]);
  for (const broken of [PLOT.replace("Axis: Time (seconds)\n", ""), "Only words."]) { const reason = read(broken); assert.ok(typeof reason === "string" && reason.length > 0); }
});

test("Numbers in a file are not read, and the figure says so instead of being drawn", () => {
  const reason = read("Share after one hour.\n\nFile: /tmp/grid.csv\nKind: map\nAxis: Share (no unit)\nRows: Row, 1 to 0\nColumns: Column");
  assert.ok(typeof reason === "string"); assert.match(reason, /in a file/);
});
