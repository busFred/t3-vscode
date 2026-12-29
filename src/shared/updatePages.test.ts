import test from "node:test";
import assert from "node:assert/strict";
import { marksSinceOf, needsReading, updatePageMarkdown, type SessionUpdateRow } from "./updatePages.js";

test("A page is read when it is not there yet, when it changed, and when the reader comes back to a marked one", () => {
  const row = (revision: number, mark: SessionUpdateRow["mark"] = null) => ({ revision, mark }) as SessionUpdateRow, view = (row: SessionUpdateRow | undefined, seen = false, status = "ready" as const) => ({ status, seen, ...(row ? { row } : {}) });
  assert.equal(needsReading(view(row(3)), null), true); assert.equal(needsReading(view(row(4)), { revision: 3 }), true); assert.equal(needsReading(view(row(3)), { revision: 3 }), false);
  assert.equal(needsReading(view(row(3, "changed")), { revision: 3 }), true); assert.equal(needsReading(view(row(3, "changed"), true), { revision: 3 }), false); assert.equal(needsReading({ status: "away", seen: false, row: row(4) }, { revision: 3 }), false);
  assert.equal(marksSinceOf({ mark: "new", marksSince: 0, revision: 4 }), 4); assert.equal(marksSinceOf({ mark: "changed", marksSince: 2, revision: 4 }), 2);
});
test("A copied page is one Markdown document", () => {
  assert.equal(updatePageMarkdown({ title: "Release", sections: [{ heading: "State", text: "Ready.\n" }, { heading: "Next", text: "Tests" }] as never }, "As of today"), "# Release\n\nAs of today\n\n## 1. State\n\nReady.\n\n## 2. Next\n\nTests\n");
});
