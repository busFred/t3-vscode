import test from "node:test";
import assert from "node:assert/strict";
import { draftTimeText, isAhead, quickDraftTimes, resolveDraftTime } from "./draftTime.js";

test("A typed time is one on this computer's clock, and says why it cannot be used", () => {
  const now = new Date(2026, 11, 27, 20, 30);
  assert.deepEqual(resolveDraftTime("2026-12-28 9:05", now), { sendAt: new Date(2026, 11, 28, 9, 5).toISOString() });
  assert.deepEqual(resolveDraftTime("2026-12-28T09:05", now), { sendAt: new Date(2026, 11, 28, 9, 5).toISOString() });
  assert.deepEqual(resolveDraftTime("2026-12-27 20:00", now), { problem: "past" });
  for (const text of ["tomorrow", "2026-02-30 09:00", "2026-12-28 25:00", ""]) assert.deepEqual(resolveDraftTime(text, now), { problem: "unreadable" }, text);
  const quick = quickDraftTimes(now); assert.equal(draftTimeText(quick.tonight), "2026-12-27 20:00"); assert.equal(draftTimeText(quick.tomorrow), "2026-12-28 09:00"); assert.equal(draftTimeText(quick.inOneHour), "2026-12-27 21:30");
  assert.equal(isAhead(null, now), false); assert.equal(isAhead(quick.tomorrow.toISOString(), now), true);
});
