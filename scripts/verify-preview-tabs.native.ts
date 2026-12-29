/** Invoked by VS Code's extension-test runner in disposable storage, with no server/provider. */
import * as vscode from "vscode";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { HostState } from "../src/host/hostState.js";
import { credentials, FakeTransport, server, viewsHarness } from "../src/host/testing/fakeTransport.js";
import { SessionUpdateId } from "@t3tools/contracts/sessionUpdates";
import { updateLinkHref } from "@t3tools/shared/updateLinks";
import { scheduledTaskFixture } from "../src/host/testing/scheduledTaskFixture.js";
import { T3WebviewProvider } from "../src/host/editorProvider.js";
import { BridgeHandler, WebviewRegistry } from "../src/host/bridge.js";

async function verifyColdRestore() {
  const machine = { environmentId: "remote", label: "Other machine" };
  const client = Object.assign(new FakeTransport(), {
    threadEnvironment: (id?: string) => id === "late" ? machine : undefined,
  });
  const local = client.shell.threads[0]!;
  const host = new HostState({ home: process.env.T3_CODE_HOME!, credentials, discover: async () => ({ ok: true, server }) }, client);
  const mounted: Array<string | undefined> = [];
  const registry = new class extends WebviewRegistry {
    override add(id: string, webview: vscode.Webview, acceptsChatFocus?: boolean) {
      mounted.push(host.snapshot(id).activeThreadId);
      super.add(id, webview, acceptsChatFocus);
    }
  }();
  const provider = new T3WebviewProvider(vscode.Uri.file(process.env.T3_PREVIEW_REPO!), registry, new BridgeHandler(host, registry), host);
  const off = host.onDidChangeState(() => provider.updateTitles());
  const panel = () => vscode.window.createWebviewPanel("t3Panel", "Restored tab", vscode.ViewColumn.Active, { enableScripts: true });
  const saved = panel(), closed = panel(), missing = panel(), remote = panel();
  try {
    await provider.deserializeWebviewPanel(saved, { panelThreadId: local.id });
    await provider.deserializeWebviewPanel(closed, { panelThreadId: "closed" });
    closed.dispose();
    assert.deepEqual(mounted, [], "Cold panels must not start a blank composer before the host connects");
    assert.match(saved.webview.html, /Restoring conversation/);
    await host.start();
    await host.selectThread(local.id); // Drain selections enqueued by the ready notification.
    assert.equal(saved.title, local.title);
    assert.deepEqual(mounted, [local.id]);
    await provider.deserializeWebviewPanel(missing, { panelThreadId: "missing" });
    await provider.deserializeWebviewPanel(remote, { panelThreadId: "late" });
    assert.deepEqual(mounted, [local.id], "Local readiness cannot turn missing or remote sessions into new drafts");
    assert.match(missing.webview.html, /unavailable/i);
    client.remoteStatuses = () => [{ ...machine, enabled: true, state: "connected", httpBaseUrl: "https://remote.invalid", expiresAt: null }];
    client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: [
      local, { ...local, id: ThreadId.make("late"), title: "Remote chat" }, { ...local, id: ThreadId.make("closed") },
    ] };
    client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
    host.refreshAppearance();
    host.refreshAppearance();
    await host.selectThread(local.id);
    assert.deepEqual(mounted, [local.id, "late"], "A late remote session mounts exactly once and a closed tab stays closed");
    assert.equal(remote.title, "Remote chat");
    assert.equal(host.snapshot().activeThreadId, local.id);
    assert(!client.threadHandlers.has("closed"));
    const closing = panel();
    const pending = provider.deserializeWebviewPanel(closing, { panelThreadId: local.id });
    closing.dispose();
    await pending;
    assert.deepEqual(mounted, [local.id, "late"], "Closing during selection must prevent the mount");
  } finally {
    saved.dispose(); missing.dispose(); remote.dispose();
    off(); await host.dispose();
  }
}

export async function run() {
  await verifyColdRestore();
  const { host, client } = await viewsHarness();
  const registry = new WebviewRegistry();
  let provider: T3WebviewProvider;
  const bridge = new BridgeHandler(host, registry, async () => {}, undefined, undefined, {
    openSessionTab: (id, preview) => provider.openSession(id, preview),
    keepTab: id => provider.keepTab(id),
    editScheduledTask: (request, preview) => provider.editScheduledTask(request, preview),
    closeTaskTab: id => provider.closeTaskTab(id),
    openUpdatePage: link => provider.openUpdatePage(link),
  });
  provider = new T3WebviewProvider(vscode.Uri.file(process.env.T3_PREVIEW_REPO!), registry, bridge, host);
  const registration = vscode.window.registerCustomEditorProvider("t3.session", provider, { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false });
  const off = host.onDidChangeState(() => { bridge.pushState(); provider.updateTitles(); });
  const tabs = () => vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof vscode.TabInputCustom);
  const tick = () => new Promise(resolve => setTimeout(resolve, 400));
  try {
    await vscode.workspace.getConfiguration("workbench.editor").update("enablePreview", true, vscode.ConfigurationTarget.Global);
    const first = await provider.openSession("first", true); await tick();
    assert.equal(tabs().length, 1); assert.equal(tabs()[0]!.isPreview, true, "Single click opens native preview");
    const second = await provider.openSession("second", true); await tick();
    assert.equal(tabs().length, 1); assert.equal(tabs()[0]!.label, "second conversation", "Next preview replaces previous");
    await provider.openSession("second", false); await tick();
    assert.equal(tabs().length, 1); assert.equal(tabs()[0]!.isPreview, false, "Double click promotes same tab");
    const third = await provider.openSession("third", true); await tick();
    assert.equal(tabs().length, 2);
    await provider.keepTab(third); await tick();
    assert.equal(tabs().find(tab => tab.label === "third conversation")!.isPreview, false, "Editing promotes preview");
    await host.selectThread("first", third); provider.updateTitles(); await tick();
    const switched = tabs().find(tab => tab.label === "first conversation")!;
    const switchedUri = (switched.input as vscode.TabInputCustom).uri;
    await vscode.window.tabGroups.close(switched);
    await vscode.commands.executeCommand("vscode.openWith", switchedUri, "t3.session", { preview: false }); await tick();
    assert.ok(tabs().some(tab => tab.label === "first conversation"), "Restored tab keeps History selection");
    await provider.openSession("third", true); await tick();
    assert.ok(tabs().some(tab => tab.label === "third conversation"), "History change must not leave URI pointing to wrong session");
    assert.equal(host.snapshot(second).activeThreadId, "second", "Independent pinned tab unchanged");
    const fresh = await provider.createNewPanel(second); await tick();
    const freshId = host.snapshot(fresh).activeThreadId;
    assert.ok(freshId && freshId !== "second", "New editor starts a distinct conversation after inheriting defaults");
    assert.equal(host.snapshot(second).activeThreadId, "second", "Creating a chat must preserve the originating editor binding");
    const freshTab = tabs().find(tab => tab.label === "New thread")
      ?? vscode.window.tabGroups.all.flatMap(group => group.tabs).find(tab => tab.label === "New thread");
    assert.ok(freshTab, "New chat opens in a native editor tab");
    await vscode.window.tabGroups.close(freshTab); await tick();
    assert(!host.snapshot().threads.some(thread => thread.id === freshId), "Closing an untouched new editor cleans up its conversation");
    // Inherit a linked checkout exactly as the new-chat action does, without a real provider.
    client.shell = { ...client.shell, threads: client.shell.threads.map(thread => thread.id === 'second'
      ? { ...thread, worktreePath: '/tmp/t3-vscode-linked-fixture', branch: 'fixture-worktree' } : thread) };
    client.shellHandler!({ kind: 'snapshot', snapshot: client.shell });
    const worktreeView = await provider.createNewPanel(second); await tick();
    const worktreeId = host.snapshot(worktreeView).activeThreadId!;
    assert.equal(host.snapshot(worktreeView).threads.find(thread => thread.id === worktreeId)?.worktreePath, '/tmp/t3-vscode-linked-fixture');
    const worktreeTab = vscode.window.tabGroups.all.flatMap(group => group.tabs).find(tab => tab.label === 'New thread')!;
    await vscode.window.tabGroups.close(worktreeTab); await tick();
    assert(!host.snapshot().threads.some(thread => thread.id === worktreeId), "Closing an untouched worktree editor cleans up its conversation");
    assert(host.snapshot().threads.some(thread => thread.id === 'second'), "The source conversation is retained");
    const projectId = host.snapshot().projects[0]!.id;
    client.scheduledTasks = [scheduledTaskFixture({ projectId, id: "task-one", title: "Task one" }), scheduledTaskFixture({ projectId, id: "task-two", title: "Task two" })];
    assert.equal(host.snapshot().scheduledTasks?.tasks.length ?? 0, 0, "Restore fixture is ready before initial task data");
    await provider.editScheduledTask({ taskId: "task-one", projectId }, true); await tick();
    assert.equal(tabs().find(tab => tab.label === "Task one")!.isPreview, true);
    await provider.editScheduledTask({ taskId: "task-two", projectId }, true); await tick();
    assert.ok(!tabs().some(tab => tab.label === "Task one"));
    await provider.editScheduledTask({ taskId: "task-two", projectId }, false); await tick();
    assert.equal(tabs().find(tab => tab.label === "Task two")!.isPreview, false);
    await provider.openSession("second", true); await tick();
    assert.equal(tabs().filter(tab => tab.label === "second conversation").length, 1);
    const revivedPanel = vscode.window.createWebviewPanel("t3Panel", "T3 VSCode", vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    await provider.deserializeWebviewPanel(revivedPanel, { panelThreadId: "third" }); await tick();
    assert.equal(revivedPanel.title, "third conversation");
    const blankPanel = vscode.window.createWebviewPanel("t3Panel", "T3 VSCode", vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
    await provider.deserializeWebviewPanel(blankPanel, undefined); await tick();
    assert.equal(blankPanel.title, "New conversation");
    // An update page has a tab of its own: opened again it is shown, after a restart it is back, and it is no chat's tab.
    const environmentId = server.descriptor.environmentId, page = (id: string, name: string) => ({ id: SessionUpdateId.make(id), name, mark: null, isSettled: false, updatedAt: "2026-10-06T12:00:00.000Z", revision: 1 });
    client.sessionUpdates = () => ({ open: async () => { throw new Error("Not read here"); }, setSettled: async () => {},
      subscribe: async handler => { handler({ type: "snapshot", sessions: [{ threadId: ThreadId.make("second"), pages: [page("speed", "Speed"), page("plan", "Plan")] }] }); return async () => {}; } });
    client.config = { ...client.config, environment: { ...client.config.environment, capabilities: { ...client.config.environment?.capabilities, sessionUpdates: true } }, settings: { ...client.config.settings, figuresAndUpdatesEnabled: true } } as typeof client.config;
    client.onConfig!(client.config as never); await tick();
    const pageTabs = () => vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => ["Speed", "Plan", "Update"].includes(tab.label)).map(tab => `${tab.label}${tab.isActive ? "*" : ""}`);
    const shows = async (wanted: string[], what: string) => { for (let i = 0; i < 40 && String(pageTabs()) !== String(wanted); i++) await tick(); assert.deepEqual(pageTabs(), wanted, what); };
    const speed = host.updatePageLink("second", "speed")!; assert.equal(speed.environmentId, environmentId);
    await provider.openUpdatePage(speed); await shows(["Speed*"], "A page has a tab");
    await provider.openUpdatePage(host.updatePageLink("second", "plan")!); await shows(["Speed", "Plan*"], "Another page has another");
    await provider.openUpdatePage(speed); await shows(["Speed*", "Plan"], "Opened again it is shown");
    const pagePanel = () => vscode.window.createWebviewPanel("t3Panel", "T3 VSCode", vscode.ViewColumn.Active, { enableScripts: true });
    await provider.deserializeWebviewPanel(pagePanel(), { updatePage: updateLinkHref(speed) }); await tick(); await shows(["Speed*", "Plan"], "A page that is open is not restored twice");
    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap(group => group.tabs).find(tab => tab.label === "Speed")!); await shows(["Plan*"], "Closed");
    await provider.deserializeWebviewPanel(pagePanel(), { updatePage: updateLinkHref(speed) }); await shows(["Plan", "Speed*"], "Restored with its name");
    await writeFile(process.env.T3_PREVIEW_RESULT!, "Update page tabs and native cold panel restore, session/task preview, promotion, History identity, tab reuse and untouched root/worktree chat cleanup checks passed.\n");
  } finally { await vscode.commands.executeCommand("workbench.action.closeAllEditors"); off(); registration.dispose(); await host.dispose(); }
}
