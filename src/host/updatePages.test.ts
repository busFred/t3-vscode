import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { SessionUpdateRow, SessionUpdatesEvent } from "@t3tools/contracts/sessionUpdates";
import { parseUpdateLinkHref } from "@t3tools/shared/updateLinks";
import { viewsHarness } from "./testing/fakeTransport.js";
import { SIDEBAR_VIEW_ID } from "./hostState.js";

const row = (id: string, revision: number, mark: SessionUpdateRow["mark"] = "new", isSettled = false) => ({ id, name: `Page ${id}`, mark, isSettled, updatedAt: "2026-12-28T10:00:00.000Z", revision }) as unknown as SessionUpdateRow;
const LINK = parseUpdateLinkHref("t3-update://v1/audit/first/p1")!;
const later = () => new Promise((resolve) => setTimeout(resolve, 10));
/** A server that keeps pages, as far as this client sees it. */
async function fixture(t: TestContext, { has = true, on = true } = {}) {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const calls: unknown[][] = []; let tell: ((event: SessionUpdatesEvent) => void) | null = null;
  client.sessionUpdates = ((environmentId?: string) => ({
    subscribe: async (handler: (event: SessionUpdatesEvent) => void) => { calls.push(["subscribe", environmentId]); tell = handler; return async () => { calls.push(["stop"]); tell = null; }; },
    open: async (...args: unknown[]) => { calls.push(["open", ...args]); return { ...row("p1", 5, null), title: "The page", mark: args[2] === undefined ? "new" : "changed", marksSince: 0, sections: [] }; },
    setSettled: async (...args: unknown[]) => { calls.push(["setSettled", ...args]); },
  })) as never;
  const configure = (has: boolean, on: boolean) => { client.config = { ...client.config, environment: { environmentId: "audit", label: "Audit", serverVersion: "1", capabilities: has ? { sessionUpdates: true } : {} }, settings: { figuresAndUpdatesEnabled: on } } as never; client.onConfig?.(client.config as never); };
  configure(has, on); await later();
  return { host, client, calls, configure, tell: (event: unknown) => tell!(event as SessionUpdatesEvent) };
}

test("The pages of a session are in the list, and an update of one session replaces only its own", async (t) => {
  const { host, tell, calls } = await fixture(t); assert.deepEqual(calls, [["subscribe", undefined]]);
  tell({ type: "snapshot", sessions: [{ threadId: "first", pages: [row("p1", 1)] }, { threadId: "second", pages: [row("p2", 1, null)] }] });
  assert.deepEqual(Object.keys(host.snapshot(SIDEBAR_VIEW_ID).updates!), ["first", "second"]);
  tell({ type: "session", threadId: "first", pages: [row("p1", 2, "changed"), row("p3", 1)] }); tell({ type: "session", threadId: "second", pages: [] });
  assert.deepEqual(Object.entries(host.snapshot(SIDEBAR_VIEW_ID).updates!).map(([id, rows]) => [id, rows.map((page) => page.id)]), [["first", ["p1", "p3"]]]);
  host.registerView("tab"); assert.equal(host.snapshot("tab").updates, undefined, "A chat has no use for them");
});

test("A page is read by its tab, keeps its marks while the reader is on it, and says why it cannot be read", async (t) => {
  const { host, tell, calls, configure, client } = await fixture(t); host.registerUpdateView("page", LINK); const view = () => host.snapshot("page").updatePage!;
  assert.equal(view().status, "loading"); assert.equal(host.snapshot("page").figures, true); assert.equal(host.snapshot().updatePage, undefined);
  tell({ type: "snapshot", sessions: [{ threadId: "first", pages: [row("p1", 5)] }] }); assert.deepEqual([view().status, view().seen, view().row?.revision, host.updatePageName("page")], ["ready", false, 5, "Page p1"]);
  await host.readUpdatePage("page"); assert.equal(view().seen, true); await host.readUpdatePage("page"); host.leaveUpdatePage("page"); assert.equal(view().seen, false); await host.readUpdatePage("page");
  assert.deepEqual(calls.filter(([name]) => name === "open"), [["open", "first", "p1", undefined], ["open", "first", "p1", 5], ["open", "first", "p1", undefined]], "New sections of a first reading are not marked again by a later change");
  await host.settleUpdatePage("page", true); assert.deepEqual(calls.at(-1), ["setSettled", "first", "p1", true]);
  tell({ type: "session", threadId: "first", pages: [] }); assert.equal(view().status, "gone");
  configure(true, false); assert.equal(view().status, "off"); const asked = calls.length; await assert.rejects(host.readUpdatePage("page"), /switched off/); await assert.rejects(host.settleUpdatePage("page", true), /switched off/); assert.equal(calls.slice(asked).filter(([name]) => name !== "stop").length, 0, "A machine with the setting off is not asked"); configure(false, true); assert.equal(view().status, "old");
  client.connected = false; assert.equal(view().status, "away");
  host.registerUpdateView("elsewhere", parseUpdateLinkHref("t3-update://v1/another-machine/first/p1")!); assert.equal(host.snapshot("elsewhere").updatePage!.status, "unknown");
  await host.removeView("page"); await assert.rejects(host.readUpdatePage("page"), /not open/);
});

test("A new connection follows the pages again", async (t) => {
  const { host, tell, calls } = await fixture(t); tell({ type: "snapshot", sessions: [{ threadId: "first", pages: [row("p1", 1)] }] });
  await host.reconnect(); await later(); assert.deepEqual(calls.map(([name]) => name), ["subscribe", "stop", "subscribe"]);
  tell({ type: "session", threadId: "first", pages: [row("p1", 2, "changed")] }); assert.equal(host.snapshot(SIDEBAR_VIEW_ID).updates!.first![0]!.revision, 2);
});

test("Without the setting or on an older server nothing is asked, and the pages go when it is turned off", async (t) => {
  for (const options of [{ has: false }, { on: false }]) { const { host, calls } = await fixture(t, options); assert.deepEqual(calls, []); assert.deepEqual(host.snapshot(SIDEBAR_VIEW_ID).updates, {}); }
  const { host, tell, calls, configure } = await fixture(t); tell({ type: "snapshot", sessions: [{ threadId: "first", pages: [row("p1", 1)] }] });
  configure(true, false); await later(); assert.deepEqual(calls.map(([name]) => name), ["subscribe", "stop"]); assert.deepEqual(host.snapshot(SIDEBAR_VIEW_ID).updates, {});
  configure(true, true); await later(); assert.deepEqual(calls.map(([name]) => name), ["subscribe", "stop", "subscribe"]);
});
