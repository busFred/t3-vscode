import assert from "node:assert/strict";
import test from "node:test";
import { closeKeptOpen, readKeptOpen, turnKeptOpen, type KeptOpen } from "./keptOpen.js";

const DAY = 86_400_000, listed = (...ids: string[]) => new Set(ids);

test("What the user opened and closed comes back after a restart; a closed session leaves no entry", () => {
  let kept: KeptOpen = turnKeptOpen({}, "a", "", true, listed("a", "b"), DAY); kept = turnKeptOpen(kept, "a", "section:Testing", false, listed("a", "b"), DAY); kept = turnKeptOpen(kept, "b", "", true, listed("a", "b"), DAY);
  kept = readKeptOpen(JSON.parse(JSON.stringify(kept))); assert.deepEqual(kept, { a: { seen: 1, rows: { "": true, "section:Testing": false } }, b: { seen: 1, rows: { "": true } } });
  kept = turnKeptOpen(kept, "b", "", false, listed("a", "b"), DAY); assert.deepEqual(Object.keys(kept), ["a"]);
  assert.deepEqual(readKeptOpen({ a: { seen: 1, rows: { "": "yes" } }, b: 3, c: { seen: 2, rows: { "": true } } }), { c: { seen: 2, rows: { "": true } } }); assert.deepEqual(readKeptOpen(null), {});
});

test("A session that is gone leaves after sixty days, one that is still there does not, and there is a limit", () => {
  const start = turnKeptOpen(turnKeptOpen({}, "stays", "", true, listed("stays", "gone"), 0), "gone", "", true, listed("stays", "gone"), 0);
  assert.deepEqual(Object.keys(turnKeptOpen(start, "new", "", true, listed("stays", "new"), 60 * DAY)), ["stays", "gone", "new"]);
  assert.deepEqual(Object.keys(turnKeptOpen(start, "new", "", true, listed("stays", "new"), 61 * DAY)), ["stays", "new"]);
  let many: KeptOpen = {}; for (let index = 0; index < 320; index++) many = turnKeptOpen(many, `s${index}`, "", true, listed(), DAY);
  assert.deepEqual([Object.keys(many).length, "s19" in many, "s20" in many], [300, false, true]);
});

test("One session keeps the sixty rows turned last, and whether it is open itself", () => {
  let kept = turnKeptOpen({}, "a", "", true, listed("a"), DAY); for (let index = 0; index < 80; index++) kept = turnKeptOpen(kept, "a", `row${index}`, true, listed("a"), DAY);
  const rows = kept.a!.rows; assert.deepEqual([Object.keys(rows).length, rows[""], "row19" in rows, "row20" in rows, "row79" in rows], [61, true, false, true, true]);
});

test("Collapse all closes the listed sessions and keeps the groups inside as they were", () => {
  const kept: KeptOpen = { a: { seen: 1, rows: { "": true, "section:Testing": false } }, b: { seen: 1, rows: { "": true } }, away: { seen: 1, rows: { "": true } } };
  assert.deepEqual(closeKeptOpen(kept, listed("a", "b")), { a: { seen: 1, rows: { "section:Testing": false } }, away: { seen: 1, rows: { "": true } } });
});
