import test from "node:test";
import assert from "node:assert/strict";
import { BridgeHandler, WebviewRegistry } from "./bridge.js";
import { SIDEBAR_VIEW_ID } from "./hostState.js";
import { viewsHarness, publishText } from "./testing/fakeTransport.js";
import { FakeWebview } from "./testing/fakeWebview.js";
import { Events, type HostStateSnapshot } from "../shared/bridge.js";

test("New chat tab action uses its originating view and preserves existing selections", async (t) => {
  const { host } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(), sources: string[] = [];
  const bridge = new BridgeHandler(host, registry, undefined, undefined, undefined, { newChatTab: async source => {
    sources.push(source); const id = `new-${sources.length}`;
    host.registerView(id, source, false);
    const threadId = await host.newThread(undefined, id);
    await host.composerState(threadId, true, false, id);
  } });
  const first = new FakeWebview(), other = new FakeWebview();
  host.registerView("first-editor"); host.registerView("other-editor");
  await host.selectThread("first", "first-editor"); await host.selectThread("second", "other-editor");
  for (const [id, view] of [["first-editor", first], ["other-editor", other]] as const) { registry.add(id, view.webview); bridge.attach(view.webview, id); }
  registry.focus("other-editor");
  await first.request("newChatTab", { viewId: "other-editor" });
  await first.request("newChatTab");
  assert.deepEqual(sources, ["first-editor", "first-editor"]);
  assert.equal(host.snapshot("first-editor").activeThreadId, "first");
  assert.equal(host.snapshot("other-editor").activeThreadId, "second");
  assert.notEqual(host.snapshot("new-1").activeThreadId, host.snapshot("new-2").activeThreadId);
  const untouched = host.snapshot("new-1").activeThreadId!;
  await host.removeView("new-1");
  assert.equal(host.snapshot().threads.some(thread => thread.id === untouched), false);
  await host.removeView("first-editor");
  await assert.rejects(first.request("newChatTab"), /closed/);
});

test("Search preview and preference bridge validates input and cannot borrow another view's search", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(), bridge = new BridgeHandler(host, registry), first = new FakeWebview(), other = new FakeWebview();
  host.registerView("other"); await host.selectThread("second", "other");
  for (const [id, view] of [[SIDEBAR_VIEW_ID, first], ["other", other]] as const) { registry.add(id, view.webview); bridge.attach(view.webview, id); }
  await assert.rejects(first.request("setSearchPreferences", { contextLines: 20 }), /Invalid/);
  await assert.rejects(first.request("sessionSearchPreviews", { threadId: "first", query: "rate", matchIds: Array(51).fill("x") }), /Invalid/);
  publishText(client, "first", "rate", 1);
  await first.request("searchSession", { threadId: "first", query: "rate", caseSensitive: false, wholeWord: false, scope: "all" });
  for (let n = 0; n < 100 && host.snapshot().sessionSearch?.scanning; n++) await new Promise(resolve => setTimeout(resolve, 5));
  const matchId = host.snapshot().sessionSearch!.matches[0]!.id;
  await assert.rejects(other.request("sessionSearchPreviews", { threadId: "first", query: "rate", matchIds: [matchId], viewId: SIDEBAR_VIEW_ID }), /again/);
  await first.request("setSearchPreferences", { layout: "side", contextLines: 0 });
  assert.equal(host.snapshot().searchPreferences?.contextLines, 0);
  assert.equal(host.snapshot().searchPreferences?.layout, "side");
});

test("Editor handoff and account usage actions retain their originating view despite a different focused tab", async (t) => {
  const { host } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(); const received: unknown[] = [];
  const bridge = new BridgeHandler(host, registry, undefined, undefined, undefined, {
    openInTab: (id, transfer) => { received.push({ id, transfer }); host.registerView("copied", id); },
    showUsage: (id, key) => { received.push({ id, key }); },
  });
  const sidebar = new FakeWebview(); const other = new FakeWebview();
  host.registerView("other"); await host.selectThread("third", "other");
  for (const [id, view] of [[SIDEBAR_VIEW_ID, sidebar], ["other", other]] as const) { registry.add(id, view.webview); bridge.attach(view.webview, id); }
  registry.focus("other");
  await sidebar.request("showUsage", { accountKey: "personal" });
  await sidebar.request("openInTab", { draftKey: "first", draft: { text: "Unsent message", contexts: [] } });
  assert.deepEqual(received, [{ id: SIDEBAR_VIEW_ID, key: "personal" }, { id: SIDEBAR_VIEW_ID, transfer: { draftKey: "first", draft: { text: "Unsent message", contexts: [] } } }]);
  assert.equal(host.snapshot("copied").activeThreadId, "first");
  assert.equal(host.snapshot("other").activeThreadId, "third");
  await assert.rejects(sidebar.request("openInTab", { draftKey: "third", draft: { text: "Stale session", contexts: [] } }), /changed/);
});

test("Bridge replies and state pushes are scoped to each originating webview", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(); const bridge = new BridgeHandler(host, registry);
  const sidebar = new FakeWebview(); const first = new FakeWebview(); const second = new FakeWebview();
  host.registerView("tab-one"); host.registerView("tab-two");
  for (const [id, view] of [[SIDEBAR_VIEW_ID, sidebar], ["tab-one", first], ["tab-two", second]] as const) {
    registry.add(id, view.webview); bridge.attach(view.webview, id);
  }
  host.onDidChangeState(() => bridge.pushState());
  assert.equal((await first.request("getState")).activeThreadId, undefined);
  assert.equal((await first.request("selectThread", { threadId: "second" })).activeThreadId, "second");
  assert.equal((await second.request("selectThread", { threadId: "third" })).activeThreadId, "third");
  publishText(client, "second", "first tab's transcript"); publishText(client, "third", "second tab's transcript");
  await first.request("setModes", { interactionMode: "plan" });
  for (const [id, view] of [[SIDEBAR_VIEW_ID, sidebar], ["tab-one", first], ["tab-two", second]] as const) {
    const message = view.messages.findLast((raw) => (raw as { event?: string }).event === Events.stateChanged) as { data: HostStateSnapshot };
    assert.equal(message.data.activeThreadId, host.snapshot(id).activeThreadId);
    assert.deepEqual(message.data.transcript, host.snapshot(id).transcript);
    assert.equal(message.data.projects.length, 1);
    assert.equal(view.incomplete, 0);
  }
  assert.equal(host.snapshot("tab-one").draft.interactionMode, "plan");
  assert.equal(host.snapshot("tab-two").draft.interactionMode, "default");
  // A renderer cannot borrow another tab's identity by adding it to params.
  await first.request("selectThread", { threadId: "first", viewId: "tab-two" });
  assert.equal(host.snapshot("tab-two").activeThreadId, "third");
  const created = await first.request("newThread");
  assert.ok(created.activeThreadId);
  assert.equal(host.snapshot().activeThreadId, "first");
  assert.equal(host.snapshot("tab-two").activeThreadId, "third");
  await assert.rejects(second.request("selectThread", { threadId: "outside-thread" }), /current workspace/);
  registry.remove("tab-one"); await host.removeView("tab-one");
  await assert.rejects(first.request("newThread"), /tab has been closed/);
});

test("Hidden views receive no state pushes and catch up with the latest state when shown", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(); const bridge = new BridgeHandler(host, registry);
  const shown = new FakeWebview(), hidden = new FakeWebview();
  host.registerView("tab-one"); host.registerView("tab-two");
  for (const [id, view] of [["tab-one", shown], ["tab-two", hidden]] as const) { registry.add(id, view.webview); bridge.attach(view.webview, id); }
  await host.selectThread("second", "tab-one"); await host.selectThread("third", "tab-two");
  const states = (view: FakeWebview) => view.messages.filter((raw) => (raw as { event?: string }).event === Events.stateChanged) as Array<{ data: HostStateSnapshot }>;
  bridge.pushState();
  assert.equal(states(hidden).length, 1);
  registry.setVisible("tab-two", false);
  publishText(client, "third", "written while hidden");
  bridge.pushState(); bridge.pushState();
  assert.equal(states(shown).length, 3);
  assert.equal(states(hidden).length, 1);
  registry.setVisible("tab-two", true);
  assert.equal(states(hidden).length, 2);
  assert.deepEqual(states(hidden).at(-1)!.data.transcript, host.snapshot("tab-two").transcript);
  assert.equal(hidden.incomplete, 0);
  registry.setVisible("tab-two", true);
  assert.equal(states(hidden).length, 2);
});

test("A view re-resolved under the same id starts whole; replies encoded for its old webview cannot advance the new one", async (t) => {
  const { host } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(), old = new FakeWebview(), current = new FakeWebview();
  registry.add(SIDEBAR_VIEW_ID, old.webview);
  assert.ok("transcript" in registry.encodeState(old.webview, host.snapshot()));
  registry.add(SIDEBAR_VIEW_ID, current.webview);
  assert.ok("transcript" in registry.encodeState(current.webview, host.snapshot()));
  assert.ok("transcriptPatch" in registry.encodeState(old.webview, host.snapshot()));
  assert.ok("transcriptPatch" in registry.encodeState(current.webview, host.snapshot()));
});

test("Thread-list bridge rejects invalid pin destinations and missing subagent identities", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(), view = new FakeWebview();
  const bridge = new BridgeHandler(host, registry);
  registry.add(SIDEBAR_VIEW_ID, view.webview); bridge.attach(view.webview, SIDEBAR_VIEW_ID);
  await assert.rejects(view.request("reorderPins", { threadId: "first", beforeThreadId: 42 }), /Invalid pinned destination/);
  await assert.rejects(view.request("stopSubagent", { threadId: "first", subagentId: " " }), /Missing/);
  assert.equal(client.commands.length, 0);
});

test("Rebinding a shared chat drops late replies and preserves its initial position across a cold getState", async t => {
  const { host } = await viewsHarness(); t.after(() => host.dispose());
  const registry = new WebviewRegistry(), web = new FakeWebview();
  const bridge = new BridgeHandler(host, registry);
  host.registerView("a", SIDEBAR_VIEW_ID); host.registerView("b"); await host.selectThread("second", "b");
  registry.add("a", web.webview);
  const old = bridge.attach(web.webview, "a", true);
  const late = web.receive({ id: "late", method: "getState" });
  old.dispose(); registry.remove("a");
  registry.add("b", web.webview); bridge.attach(web.webview, "b", true);
  const presentation = { id: "b", tabs: [{ id: "a" }, { id: "b" }], position: { anchor: { threadId: "second", key: "row", offset: -15 } } };
  registry.present(web.webview, presentation);
  bridge.pushState();
  assert.equal((await late).result, undefined);
  const current = await web.request("getState");
  assert.deepEqual(current.presentation, presentation);
  assert.equal(current.activeThreadId, "second");
  assert.equal((await web.request("focusView")).presentation, undefined, "Streaming states do not carry tab metadata");
  const stale = { id: "stale", method: "saveComposerDraft", chatId: "a", params: { draftKey: "new", draft: { text: "wrong", contexts: [] } } } as const;
  assert.match((await web.receive(stale)).error!, /no longer active/);
  assert.equal((await host.restoreComposerDraft("new", "b")).draft.text, "");
  const pending = registry.prepareChat("b");
  const request = web.messages.at(-1) as { event: string; data: string };
  assert.equal(request.event, Events.prepareChat);
  await web.request("chatPrepared", { token: request.data, position: presentation.position });
  assert.deepEqual(await pending, presentation.position);
  assert.equal(web.incomplete, 0);
});

test("Chat keyboard focus follows only real focus reports and clears on blur, hide and close", () => {
  const registry = new WebviewRegistry(); const changes: boolean[] = [];
  registry.onDidChangeKeyboardFocus((focused) => changes.push(focused));
  registry.add("chat", new FakeWebview().webview); registry.add("sessions", new FakeWebview().webview, false);
  // Choosing which chat receives commands (a preview opened with preserved focus) is not keyboard focus.
  registry.focus("chat"); assert.equal(registry.focusedViewId, "chat"); assert.equal(registry.chatHasKeyboardFocus, false);
  registry.setKeyboardFocus("sessions", true); assert.equal(registry.chatHasKeyboardFocus, false);
  registry.setKeyboardFocus("chat", true); assert.equal(registry.chatHasKeyboardFocus, true);
  registry.setKeyboardFocus("chat", false); assert.equal(registry.chatHasKeyboardFocus, false);
  registry.setKeyboardFocus("chat", true); registry.setVisible("chat", false); assert.equal(registry.chatHasKeyboardFocus, false, "a hidden chat has no focus");
  registry.setVisible("chat", true); registry.setKeyboardFocus("chat", true); registry.remove("chat");
  assert.equal(registry.chatHasKeyboardFocus, false);
  assert.deepEqual(changes, [true, false, true, false, true, false]);
});
