import test from "node:test";
import assert from "node:assert/strict";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2ShellSnapshot, type OrchestrationV2ShellStreamItem } from "@t3tools/contracts/orchestrationV2";
import { v2Project, v2ThreadShell, v2ShellSnapshot } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { MultiEnvironmentClient } from "./multiEnvironmentClient.js";
import type { RemoteEnvironmentRecord } from "./environmentCatalog.js";
import type { T3Client } from "./t3Client.js";

type Call = readonly [string, ...unknown[]];
const project = (id: string, extra: object = {}) => ({ ...v2Project, id: ProjectId.make(id), title: id, ...extra });
const thread = (id: string, projectId: string, extra: object = {}) => ({ ...v2ThreadShell, id: ThreadId.make(id), projectId: ProjectId.make(projectId), title: id, ...extra });
const shell = (projects: OrchestrationV2ShellSnapshot["projects"], threads: OrchestrationV2ShellSnapshot["threads"], snapshotSequence = 0, archivedThreads: OrchestrationV2ShellSnapshot["archivedThreads"] = []): OrchestrationV2ShellSnapshot =>
  ({ ...v2ShellSnapshot, snapshotSequence, projects, threads, archivedThreads });
const record = (id: string, extra: Partial<RemoteEnvironmentRecord> = {}): RemoteEnvironmentRecord => ({
  environmentId: id, label: `Env ${id}`, httpBaseUrl: `https://${id}.example.ts.net/`, wsBaseUrl: `wss://${id}.example.ts.net/`,
  accessToken: `tok-${id}`, expiresAt: null, scopes: [], enabled: true, addedAt: "2026-01-01T00:00:00.000Z", ...extra,
});
async function until(predicate: () => boolean, message = "condition"): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!predicate()) { if (Date.now() > deadline) throw new Error(`Timed out waiting for ${message}`); await new Promise((resolve) => setTimeout(resolve, 2)); }
}

/** A client double: records calls, serves a configurable shell, and lets tests drive the stream and the close callback. */
class FakeClient {
  connected = false;
  onClose: (() => void) | null = null;
  onConfig: unknown = null;
  config: unknown;
  worktreeSettingsCapabilities = undefined;
  calls: Call[] = [];
  shell: OrchestrationV2ShellSnapshot;
  shellHandler: ((item: OrchestrationV2ShellStreamItem) => void) | null = null;
  connectError: unknown = null;
  searchResult: { matches: unknown[] } = { matches: [] };
  searchError: Error | null = null;
  disconnects = 0; unsubscribes = 0; connects = 0;
  readonly name: string;
  constructor(shellValue: OrchestrationV2ShellSnapshot, name = "client") { this.shell = shellValue; this.name = name; this.config = { name }; }
  private log(...call: Call) { this.calls.push(call); }
  async connect(server: unknown, token: string) {
    this.connects += 1; this.log("connect", server, token);
    if (this.connectError) throw this.connectError;
    this.connected = true;
  }
  async disconnect() { this.disconnects += 1; this.connected = false; }
  async snapshotShell() { this.log("snapshotShell"); return this.shell; }
  async subscribeShell(handler: (item: OrchestrationV2ShellStreamItem) => void) {
    this.shellHandler = handler; return async () => { this.unsubscribes += 1; this.shellHandler = null; };
  }
  async subscribeThread(...args: unknown[]) { this.log("subscribeThread", ...args); return async () => {}; }
  async subscribePromptSuggestion(...args: unknown[]) { this.log("subscribePromptSuggestion", ...args); return async () => {}; }
  async pullRequestRequest(...args: unknown[]) { this.log("pullRequestRequest", ...args); return { data: { from: this.name } }; }
  async createGuestShare(id: string) { this.log("createGuestShare", id); return { url: `https://${this.name}/guest#credential` }; }
  async getThreadProjection(id: string) { this.log("getThreadProjection", id); return { from: this.name }; }
  async dispatch(input: unknown) { this.log("dispatch", input); }
  async updateSettings(patch: unknown) { this.log("updateSettings", patch); }
  async listPeerLinks() { this.log("listPeerLinks"); return { links: [] }; }
  async mintPeerPairingCode(access: unknown) { this.log("mintPeerPairingCode", access); return "host-only-code"; }
  async linkPeer(input: unknown) { this.log("linkPeer", input); }
  async unlinkPeer(input: unknown) { this.log("unlinkPeer", input); }
  async answerLinkRequest(input: unknown) { this.log("answerLinkRequest", input); }
  async answerSecretRequest(input: unknown) { this.log("answerSecretRequest", input); }
  async getHistory(id: string, cursor: string) { this.log("getHistory", id, cursor); return { from: this.name }; }
  async getTurnItem(id: string, itemId: string) { this.log("getTurnItem", id, itemId); return { from: this.name }; }
  async getTurnDiff(...args: unknown[]) { this.log("getTurnDiff", ...args); return { from: this.name }; }
  async subscribeWorktreeSetup(...args: unknown[]) { this.log("subscribeWorktreeSetup", ...args); return async () => {}; }
  async cancelWorktreeSetup(id: string) { this.log("cancelWorktreeSetup", id); }
  async mcpAppToolInfo(input: unknown) { this.log("mcpApps.toolInfo", input); return { callable: true, readOnly: true }; }
  async mcpAppCallTool(input: unknown) { this.log("mcpApps.callTool", input); return { content: [] }; }
  async mcpAppReadResource(input: unknown) { this.log("mcpApps.readResource", input); return { contents: [] }; }
  async mcpAppUpdateModelContext(input: unknown) { this.log("mcpApps.updateModelContext", input); }
  async createAssetUrl(resource: unknown) { this.log("createAssetUrl", resource); return { url: `http://${this.name}/asset`, expiresAt: 1 }; }
  async uploadAttachment(input: unknown, bytes: Uint8Array) { this.log("uploadAttachment", input, bytes); return { id: `${this.name}-attachment` }; }
  async deleteAttachment(id: string) { this.log("deleteAttachment", id); }
  async searchThreadStream(...args: unknown[]) { this.log("searchThreadStream", ...args); return async () => { this.log("stopThreadSearch"); }; }
  async searchThreads(query: string) { this.log("searchThreads", query); if (this.searchError) throw this.searchError; return this.searchResult; }
  emit(item: OrchestrationV2ShellStreamItem) { this.shellHandler!(item); }
  close() { this.connected = false; this.onClose?.(); }
  callsNamed(name: string) { return this.calls.filter(([n]) => n === name); }
}

interface Rig { multi: MultiEnvironmentClient; primary: FakeClient; remotes: FakeClient[]; queue: FakeClient[]; items: OrchestrationV2ShellStreamItem[]; statusChanges: number; revoked: string[] }
async function rig(options: { primaryShell?: OrchestrationV2ShellSnapshot; reconnectDelayMs?: number; subscribe?: boolean; credentialValid?: boolean | null } = {}): Promise<Rig> {
  const primary = new FakeClient(options.primaryShell ?? shell([project("local-project")], [thread("local-thread", "local-project")], 7), "primary");
  const queue: FakeClient[] = [], remotes: FakeClient[] = [];
  const multi = new MultiEnvironmentClient(primary as unknown as T3Client, {
    makeClient: () => { const next = queue.shift(); if (!next) throw new Error("No remote client queued"); remotes.push(next); return next as never; },
    reconnectDelayMs: options.reconnectDelayMs ?? 5,
    // By default the remote T3 server confirms a rejected credential is no longer signed in.
    checkCredential: async () => options.credentialValid === undefined ? false : options.credentialValid,
  });
  const state: Rig = { multi, primary, remotes, queue, items: [], statusChanges: 0, revoked: [] };
  multi.onRemoteStatus = () => { state.statusChanges += 1; };
  multi.onRemoteRevoked = (revokedRecord) => { state.revoked.push(revokedRecord.environmentId); };
  if (options.subscribe !== false) { await multi.snapshotShell(); await multi.subscribeShell((item) => state.items.push(item)); }
  return state;
}
/** Pairs a remote whose shell is `remoteShell` and waits until it is connected. */
async function pair(r: Rig, id: string, remoteShell: OrchestrationV2ShellSnapshot, extra: Partial<RemoteEnvironmentRecord> = {}): Promise<FakeClient> {
  const fake = new FakeClient(remoteShell, id); r.queue.push(fake);
  await r.multi.setRemoteEnvironments([...r.multi.remoteStatuses().map((s) => record(s.environmentId, { label: s.label, enabled: s.enabled, expiresAt: s.expiresAt, ...(s.ignoredStatus ? { ignoredStatus: s.ignoredStatus } : {}) })), record(id, extra)]);
  await until(() => r.multi.remoteStatuses().find((s) => s.environmentId === id)?.state === "connected", `${id} connected`);
  return fake;
}
const ids = (items: ReadonlyArray<{ id: string }>) => items.map((item) => item.id);
const lastSnapshot = (items: OrchestrationV2ShellStreamItem[]) => { const item = items.findLast((entry) => entry.kind === "snapshot"); assert.ok(item && item.kind === "snapshot"); return item.snapshot; };

test("With no remotes the snapshot and stream items are the primary's, unchanged", async () => {
  const r = await rig({ subscribe: false });
  assert.deepEqual(await r.multi.snapshotShell(), r.primary.shell);
  const received: OrchestrationV2ShellStreamItem[] = [];
  await r.multi.subscribeShell((item) => received.push(item));
  const snapshot: OrchestrationV2ShellStreamItem = { kind: "snapshot", snapshot: shell([project("local-project")], [thread("local-thread", "local-project"), thread("second", "local-project")], 9) };
  const event: OrchestrationV2ShellStreamItem = { kind: "thread.updated", sequence: 10, location: "active", thread: thread("third", "local-project") } as never;
  const synchronized: OrchestrationV2ShellStreamItem = { kind: "synchronized" } as never;
  r.primary.emit(snapshot); r.primary.emit(event); r.primary.emit(synchronized);
  assert.equal(received[0], snapshot);
  assert.equal(received[1], event);
  assert.equal(received[2], synchronized);
  assert.equal(r.multi.threadEnvironment("local-thread"), undefined);
  assert.equal(r.multi.configForThread("local-thread"), r.primary.config);
});

test("Merged shell lists primary first, appends remote records, and keeps local on id collisions", async () => {
  const r = await rig({ primaryShell: shell([project("p-local")], [thread("t-local", "p-local")], 7, [thread("t-archived-local", "p-local", { archivedAt: "2026-01-01T00:00:00.000Z" })]) });
  await pair(r, "a", shell([project("p-a"), project("p-local", { title: "remote impostor" })],
    [thread("t-a", "p-a"), thread("t-local", "p-a", { title: "remote impostor" })], 3, [thread("t-a-archived", "p-a")]));
  await pair(r, "b", shell([project("p-b")], [thread("t-b", "p-b")], 4));
  const merged = await r.multi.snapshotShell();
  assert.deepEqual(ids(merged.projects), ["p-local", "p-a", "p-b"]);
  assert.deepEqual(ids(merged.threads), ["t-local", "t-a", "t-b"]);
  assert.equal(merged.threads[0]!.title, "t-local");
  assert.equal(merged.projects[0]!.title, "p-local");
  assert.deepEqual(ids(merged.archivedThreads), ["t-archived-local", "t-a-archived"]);
  assert.equal(merged.snapshotSequence, 7);
  // Collisions keep local routing too.
  assert.equal(r.multi.threadEnvironment("t-local"), undefined);
  assert.equal(r.multi.projectEnvironment("p-local"), undefined);
  assert.deepEqual(r.multi.threadEnvironment("t-a"), { environmentId: "a", label: "Env a" });
  assert.deepEqual(r.multi.projectEnvironment("p-b"), { environmentId: "b", label: "Env b" });
  assert.deepEqual(r.multi.threadEnvironment("t-a-archived"), { environmentId: "a", label: "Env a" });
});

test("A remote shell event emits a merged snapshot carrying the primary's snapshotSequence", async () => {
  const r = await rig();
  const remote = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 100));
  r.items.length = 0;
  remote.emit({ kind: "thread.updated", sequence: 101, location: "active", thread: thread("t-a2", "p-a") } as never);
  assert.equal(r.items.length, 1);
  const snapshot = lastSnapshot(r.items);
  assert.equal(snapshot.snapshotSequence, 7);
  assert.deepEqual(ids(snapshot.threads), ["local-thread", "t-a", "t-a2"]);
  // Synchronized markers from a remote are not forwarded.
  remote.emit({ kind: "synchronized" } as never);
  assert.equal(r.items.length, 1);
});

test("A paired machine's config change reaches the same listener as the local server's", async () => {
  const r = await rig();
  const seen: unknown[] = [];
  r.multi.onConfig = (config) => { seen.push(config); };
  const remote = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 100));
  const forward = remote.onConfig as (config: unknown) => void;
  forward({ name: "a" });
  assert.deepEqual(seen, [{ name: "a" }]);
  await r.multi.setRemoteEnvironments([]);
  assert.equal(remote.onConfig, null, "removing the machine detaches its listener");
  forward({ name: "a" });
  assert.equal(seen.length, 1, "a late event from a removed machine no longer redraws");
});

test("A machine's reported name replaces the paired one; a rename goes to that machine only when its server takes names", async () => {
  const r = await rig();
  const labels: Array<[string, string]> = [];
  r.multi.onRemoteLabel = (id, label) => { labels.push([id, label]); };
  const remote = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 100));
  await assert.rejects(r.multi.renameEnvironment("a", "Studio"), /Update T3 Code/);
  remote.config = { environment: { label: "Studio", capabilities: { environmentName: true } } };
  (remote.onConfig as (config: unknown) => void)(remote.config);
  assert.deepEqual(labels, [["a", "Studio"]]);
  assert.equal(r.multi.remoteStatuses()[0]?.label, "Studio");
  assert.equal(r.multi.threadEnvironment("t-a")?.label, "Studio");
  await r.multi.renameEnvironment("a", "  Lab  ");
  assert.deepEqual(remote.callsNamed("updateSettings"), [["updateSettings", { environmentName: "Lab" }]]);
  assert.equal(r.primary.callsNamed("updateSettings").length, 0);
});

test("Only a pairing granted settings:write is offered a rename; operate alone is not enough", async () => {
  const r = await rig();
  const names = { environment: { label: "B", capabilities: { environmentName: true } } };
  // Each pairing is checked right after it is added: `pair` re-adds earlier machines without their scopes.
  (await pair(r, "a", shell([], [], 1), { scopes: ["orchestration:read", "orchestration:operate", "settings:write"] })).config = names;
  assert.equal(r.multi.settingsWritable("a"), true);
  (await pair(r, "operate", shell([], [], 1), { scopes: ["orchestration:read", "orchestration:operate"] })).config = names;
  assert.equal(r.multi.settingsWritable("operate"), false);
  const restricted = await pair(r, "b", shell([], [], 1), { scopes: ["orchestration:read"] });
  restricted.config = names;
  assert.equal(r.multi.settingsWritable("b"), false);
  await assert.rejects(r.multi.renameEnvironment("b", "Lab"), /cannot change its settings/);
  assert.equal(restricted.callsNamed("updateSettings").length, 0);
});

test("With remote shells present a primary snapshot is re-emitted merged", async () => {
  const r = await rig();
  await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  r.items.length = 0;
  r.primary.emit({ kind: "snapshot", snapshot: shell([project("local-project")], [thread("local-thread", "local-project"), thread("local-2", "local-project")], 8) });
  const snapshot = lastSnapshot(r.items);
  assert.deepEqual(ids(snapshot.threads), ["local-thread", "local-2", "t-a"]);
  assert.equal(snapshot.snapshotSequence, 8);
});

test("Thread-scoped calls follow the owning environment", async () => {
  const r = await rig();
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const b = await pair(r, "b", shell([project("p-b")], [thread("t-b", "p-b")], 1));
  await r.multi.snapshotShell();
  await r.multi.dispatch({ type: "message.dispatch", threadId: "t-a" });
  await r.multi.dispatch({ type: "thread.fork", sourceThreadId: "t-b", targetThreadId: "new-fork" });
  await r.multi.dispatch({ type: "message.dispatch", threadId: "local-thread" });
  assert.deepEqual(a.callsNamed("dispatch").map(([, c]) => (c as { threadId: string }).threadId), ["t-a"]);
  assert.deepEqual(b.callsNamed("dispatch").map(([, c]) => (c as { sourceThreadId: string }).sourceThreadId), ["t-b"]);
  assert.equal(r.primary.callsNamed("dispatch").length, 1);

  await r.multi.subscribeThread("t-a", () => {});
  assert.equal(a.callsNamed("subscribeThread").length, 1);
  assert.equal(r.primary.callsNamed("subscribeThread").length, 0);
  await r.multi.subscribeThread("local-thread", () => {});
  assert.equal(r.primary.callsNamed("subscribeThread").length, 1);

  await r.multi.subscribePromptSuggestion("t-b", () => {});
  assert.equal(b.callsNamed("subscribePromptSuggestion").length, 1);

  assert.deepEqual(await r.multi.getThreadProjection("t-b"), { from: "b" });
  assert.deepEqual(await r.multi.getThreadProjection("local-thread"), { from: "primary" });
  assert.deepEqual(await r.multi.createGuestShare("t-a"), { url: "https://a/guest#credential" });
  assert.deepEqual(await r.multi.createGuestShare("local-thread"), { url: "https://primary/guest#credential" });
  assert.equal(b.callsNamed("createGuestShare").length, 0);
  await r.multi.getHistory("t-a", "cursor"); await r.multi.getTurnItem("t-a", "item"); await r.multi.getTurnDiff("t-a", 1, 2);
  await r.multi.answerSecretRequest({ threadId: "t-b", requestId: "r" });
  await r.multi.answerLinkRequest({ threadId: "t-b", turnItemId: "link", answer: { type: "decline" } });
  await r.multi.cancelWorktreeSetup("t-a");
  assert.deepEqual([a.callsNamed("getHistory").length, a.callsNamed("getTurnItem").length, a.callsNamed("getTurnDiff").length, a.callsNamed("cancelWorktreeSetup").length], [1, 1, 1, 1]);
  assert.equal(b.callsNamed("answerSecretRequest").length, 1);
  assert.equal(b.callsNamed("answerLinkRequest").length, 1);
  assert.equal(r.primary.callsNamed("getHistory").length, 0);
});

test("thread.create is routed by projectId, and local projects stay local", async () => {
  const r = await rig();
  const a = await pair(r, "a", shell([project("p-a")], [], 1));
  await r.multi.snapshotShell();
  await r.multi.dispatch({ type: "thread.create", threadId: "brand-new", projectId: "p-a" });
  assert.equal(a.callsNamed("dispatch").length, 1);
  await r.multi.dispatch({ type: "thread.create", threadId: "brand-new-local", projectId: "local-project" });
  assert.equal(a.callsNamed("dispatch").length, 1);
  assert.equal(r.primary.callsNamed("dispatch").length, 1);
  // A command naming a local thread is never redirected by a remote project id.
  await r.multi.dispatch({ type: "message.dispatch", threadId: "local-thread", projectId: "p-a" });
  assert.equal(a.callsNamed("dispatch").length, 1);
  assert.equal(r.primary.callsNamed("dispatch").length, 2);
});

test("Assets and attachments route to the owning environment", async () => {
  const r = await rig();
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  await r.multi.snapshotShell();
  const resource = { type: "attachment", attachmentId: "x" } as never;
  assert.equal((await r.multi.createAssetUrl(resource, "t-a")).url, "http://a/asset");
  assert.equal((await r.multi.createAssetUrl(resource, "local-thread")).url, "http://primary/asset");
  assert.equal((await r.multi.createAssetUrl(resource)).url, "http://primary/asset");
  assert.equal((await r.multi.createAssetUrl({ type: "turn-item", threadId: "t-a" } as never)).url, "http://a/asset");

  const bytes = new Uint8Array([1, 2, 3]);
  const input = { name: "f.txt", mimeType: "text/plain", sizeBytes: 3, type: "file" } as never;
  assert.deepEqual(await r.multi.uploadAttachment(input, bytes, "a"), { id: "a-attachment" });
  assert.deepEqual(await r.multi.uploadAttachment(input, bytes), { id: "primary-attachment" });
  await r.multi.deleteAttachment("att-1", "a");
  await r.multi.deleteAttachment("att-2");
  assert.deepEqual(a.callsNamed("deleteAttachment"), [["deleteAttachment", "att-1"]]);
  assert.deepEqual(r.primary.callsNamed("deleteAttachment"), [["deleteAttachment", "att-2"]]);
  assert.equal(a.callsNamed("uploadAttachment").length, 1);
  await assert.rejects(async () => r.multi.uploadAttachment(input, bytes, "unknown"), /no longer paired/);
});

test("A disconnected remote reports itself by label, keeps its sessions listed, and refreshes after reconnecting", async () => {
  const r = await rig({ reconnectDelayMs: 20 });
  const first = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1), { label: "Studio Mac" });
  await r.multi.snapshotShell();
  const second = new FakeClient(shell([project("p-a")], [thread("t-a", "p-a"), thread("t-a-new", "p-a")], 2), "a2");
  r.queue.push(second);
  first.close();
  await until(() => r.multi.remoteStatuses()[0]?.state === "error", "error state");
  assert.equal(r.multi.remoteStatuses()[0]!.error, "Connection lost.");
  // Sessions stay listed but commands fail clearly.
  assert.deepEqual(ids((await r.multi.snapshotShell()).threads), ["local-thread", "t-a"]);
  assert.deepEqual(r.multi.threadEnvironment("t-a"), { environmentId: "a", label: "Studio Mac" });
  await assert.rejects(async () => r.multi.dispatch({ type: "message.dispatch", threadId: "t-a" }), /^Error: Studio Mac is disconnected\./);
  await assert.rejects(async () => r.multi.subscribeThread("t-a", () => {}), /Studio Mac is disconnected/);
  await assert.rejects(async () => r.multi.getThreadProjection("t-a"), /Studio Mac is disconnected/);
  await assert.rejects(async () => r.multi.uploadAttachment({} as never, new Uint8Array(), "a"), /Studio Mac is disconnected/);
  assert.equal(r.multi.configForThread("t-a"), null);
  // Reconnect replaces the retained shell with the fresh one.
  await until(() => r.multi.remoteStatuses()[0]?.state === "connected", "reconnect");
  assert.equal(r.multi.remoteStatuses()[0]!.error, undefined);
  assert.deepEqual(ids(lastSnapshot(r.items).threads), ["local-thread", "t-a", "t-a-new"]);
  await r.multi.dispatch({ type: "message.dispatch", threadId: "t-a" });
  assert.equal(second.callsNamed("dispatch").length, 1);
});

test("A closed remote retries with exponential backoff", async () => {
  const r = await rig({ reconnectDelayMs: 25 });
  const first = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const failing = [new FakeClient(first.shell, "f1"), new FakeClient(first.shell, "f2")];
  failing.forEach((fake) => { fake.connectError = new Error("offline"); });
  const recovered = new FakeClient(first.shell, "ok");
  r.queue.push(...failing, recovered);
  const closedAt = Date.now();
  first.close();
  await until(() => failing[0]!.connects === 1, "first retry");
  const firstDelay = Date.now() - closedAt;
  await until(() => failing[1]!.connects === 1, "second retry");
  const secondDelay = Date.now() - closedAt;
  assert.ok(firstDelay >= 20, `first retry waited ${firstDelay}ms`);
  assert.ok(secondDelay - firstDelay >= 40, `second retry waited only ${secondDelay - firstDelay}ms after the first (expected ~50)`);
  assert.equal(r.multi.remoteStatuses()[0]!.error, "offline");
  await until(() => recovered.connects === 1 && r.multi.remoteStatuses()[0]!.state === "connected", "recovery");
  assert.equal(r.multi.remoteStatuses()[0]!.error, undefined);
});

test("Disabling or removing a remote clears its sessions and disconnects it", async () => {
  const r = await rig();
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const b = await pair(r, "b", shell([project("p-b")], [thread("t-b", "p-b")], 1));
  assert.deepEqual(ids((await r.multi.snapshotShell()).threads), ["local-thread", "t-a", "t-b"]);

  await r.multi.setRemoteEnvironments([record("a", { enabled: false }), record("b")]);
  assert.deepEqual(ids(lastSnapshot(r.items).threads), ["local-thread", "t-b"]);
  assert.equal(a.disconnects, 1); assert.equal(a.unsubscribes, 1);
  assert.equal(r.multi.remoteStatuses().find((s) => s.environmentId === "a")!.state, "disabled");
  assert.equal(r.multi.threadEnvironment("t-a"), undefined);

  await r.multi.setRemoteEnvironments([record("a", { enabled: false })]);
  assert.deepEqual(ids(lastSnapshot(r.items).threads), ["local-thread"]);
  assert.equal(b.disconnects, 1);
  assert.deepEqual(r.multi.remoteStatuses().map((s) => s.environmentId), ["a"]);
  // Zero connected remote shells: the merged result collapses to the primary's records.
  assert.deepEqual(ids((await r.multi.snapshotShell()).projects), ["local-project"]);
});

test("Re-enabling a disabled remote reconnects it", async () => {
  const r = await rig();
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  await r.multi.setRemoteEnvironments([record("a", { enabled: false })]);
  const again = new FakeClient(a.shell, "a-again"); r.queue.push(again);
  await r.multi.setRemoteEnvironments([record("a")]);
  await until(() => r.multi.remoteStatuses()[0]!.state === "connected", "reconnect");
  assert.equal(again.connects, 1);
  assert.ok(ids(lastSnapshot(r.items).threads).includes("t-a"));
});

const DAY = 24 * 60 * 60 * 1000;
test("An auth failure on an unexpired pairing means revoked: state expired, shell cleared, onRemoteRevoked fires, no retry", async () => {
  const r = await rig({ reconnectDelayMs: 5 });
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1), { expiresAt: Date.now() + 10 * DAY });
  const rejected = new FakeClient(a.shell, "rejected");
  rejected.connectError = Object.assign(new Error("unauthorized"), { status: 401 });
  const never = new FakeClient(a.shell, "never"); r.queue.push(rejected, never);
  a.close();
  await until(() => rejected.connects === 1 && r.revoked.length === 1, "revocation");
  assert.deepEqual(r.revoked, ["a"]);
  const status = r.multi.remoteStatuses()[0]!;
  assert.equal(status.state, "expired");
  assert.match(status.error!, /revoked/);
  assert.deepEqual(ids((await r.multi.snapshotShell()).threads), ["local-thread"]);
  assert.equal(r.multi.threadEnvironment("t-a"), undefined);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(never.connects, 0);
  assert.equal(r.revoked.length, 1);
});

test("An auth failure the T3 server does not confirm (e.g. a proxy's 401) keeps retrying and never revokes", async () => {
  for (const credentialValid of [null, true] as const) {
    const r = await rig({ reconnectDelayMs: 5, credentialValid });
    const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1), { expiresAt: Date.now() + 10 * DAY });
    const rejected = new FakeClient(a.shell, "rejected");
    rejected.connectError = Object.assign(new Error("unauthorized"), { status: 401 });
    const retry = new FakeClient(a.shell, "retry"); r.queue.push(rejected, retry);
    a.close();
    await until(() => retry.connects === 1 && r.multi.remoteStatuses()[0]!.state === "connected", "retry after unconfirmed 401");
    assert.deepEqual(r.revoked, []);
    await r.multi.dispose();
  }
});

test("A credential with no recorded expiry that is rejected counts as revoked", async () => {
  const r = await rig();
  const fake = new FakeClient(shell([], [], 1), "x"); fake.connectError = Object.assign(new Error("unauthorized"), { status: 401 }); r.queue.push(fake);
  await r.multi.setRemoteEnvironments([record("x", { expiresAt: null })]);
  await until(() => r.revoked.length === 1, "revocation");
  assert.equal(r.multi.remoteStatuses()[0]!.state, "expired");
  assert.equal(r.multi.remoteStatuses()[0]!.expiresAt, null);
});

test("An auth failure after the pairing's expiry is an expiry: state expired, no onRemoteRevoked, no retry", async () => {
  const r = await rig({ reconnectDelayMs: 5 });
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1), { expiresAt: Date.now() - DAY });
  const rejected = new FakeClient(a.shell, "rejected");
  rejected.connectError = Object.assign(new Error("unauthorized"), { status: 401 });
  const never = new FakeClient(a.shell, "never"); r.queue.push(rejected, never);
  const before = r.statusChanges;
  a.close();
  await until(() => rejected.connects === 1 && r.multi.remoteStatuses()[0]!.state === "expired", "expired");
  const status = r.multi.remoteStatuses()[0]!;
  assert.match(status.error!, /This pairing expired/);
  assert.ok(r.statusChanges > before);
  assert.deepEqual(ids((await r.multi.snapshotShell()).threads), ["local-thread"]);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(never.connects, 0);
  assert.deepEqual(r.revoked, []);
});

test("The expiry grace window is 60 s: failing within it is an expiry, failing just outside it is a revocation", async () => {
  for (const [offset, expectRevoked] of [[30_000, false], [120_000, true]] as const) {
    const r = await rig();
    const fake = new FakeClient(shell([], [], 1), "x"); fake.connectError = { _tag: "EnvironmentAuthInvalidError" }; r.queue.push(fake);
    await r.multi.setRemoteEnvironments([record("x", { expiresAt: Date.now() + offset })]);
    await until(() => r.multi.remoteStatuses()[0]!.state === "expired", "expired state");
    assert.equal(r.revoked.length, expectRevoked ? 1 : 0, `offset ${offset}`);
    await r.multi.dispose();
  }
});

test("Authentication failure is also recognised from reason and error tag", async () => {
  for (const cause of [{ reason: "authentication" }, { _tag: "EnvironmentAuthInvalidError" }]) {
    const r = await rig();
    const fake = new FakeClient(shell([], [], 1), "x"); fake.connectError = cause; r.queue.push(fake);
    await r.multi.setRemoteEnvironments([record("x")]);
    await until(() => r.revoked.length === 1, "revocation");
    assert.equal(r.multi.remoteStatuses()[0]!.state, "expired");
    await r.multi.dispose();
  }
});

test("remoteStatuses reports expiresAt and any ignoredStatus from the record", async () => {
  const r = await rig();
  await pair(r, "a", shell([], [], 1), { expiresAt: 12345, ignoredStatus: "expiring" });
  await pair(r, "b", shell([], [], 1));
  const [a, b] = r.multi.remoteStatuses();
  assert.equal(a!.environmentId, "a");
  assert.equal(a!.expiresAt, 12345);
  assert.equal(a!.ignoredStatus, "expiring");
  assert.equal(b!.expiresAt, null);
  assert.equal("ignoredStatus" in b!, false);
});

test("reconnectRemote reconnects only the named enabled remote", async () => {
  const r = await rig({ reconnectDelayMs: 5 });
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const b = await pair(r, "b", shell([project("p-b")], [thread("t-b", "p-b")], 1));
  const a2 = new FakeClient(a.shell, "a2"), b2 = new FakeClient(b.shell, "b2"); r.queue.push(a2, b2);
  r.multi.reconnectRemote("a");
  await until(() => a2.connects === 1 && r.multi.remoteStatuses().find((s) => s.environmentId === "a")!.state === "connected", "a reconnected");
  assert.ok(a.disconnects >= 1);
  assert.equal(b2.connects, 0);
  assert.equal(b.disconnects, 0);
  assert.equal(r.multi.remoteStatuses().find((s) => s.environmentId === "b")!.state, "connected");
});

test("reconnectRemote ignores unknown and disabled remotes", async () => {
  const r = await rig();
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  r.multi.reconnectRemote("missing");
  await r.multi.setRemoteEnvironments([record("a", { enabled: false })]);
  const spare = new FakeClient(a.shell, "spare"); r.queue.push(spare);
  r.multi.reconnectRemote("a");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(spare.connects, 0);
  assert.equal(r.multi.remoteStatuses()[0]!.state, "disabled");
});

test("reconnectRemote retries an expired remote", async () => {
  const r = await rig();
  const bad = new FakeClient(shell([], [], 1), "bad"); bad.connectError = Object.assign(new Error("unauthorized"), { status: 401 }); r.queue.push(bad);
  await r.multi.setRemoteEnvironments([record("x", { expiresAt: Date.now() - DAY })]);
  await until(() => r.multi.remoteStatuses()[0]!.state === "expired", "expired");
  const good = new FakeClient(shell([project("p-x")], [thread("t-x", "p-x")], 1), "good"); r.queue.push(good);
  r.multi.reconnectRemote("x");
  await until(() => r.multi.remoteStatuses()[0]!.state === "connected", "reconnected");
  assert.equal(good.connects, 1);
});

test("An outage keeps its beginning over every try and ends when the machine is back", async () => {
  const r = await rig({ reconnectDelayMs: 1 });
  const first = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 3));
  const status = () => r.multi.remoteStatuses()[0]!;
  assert.equal(status().awaySince, undefined);
  const broken = new FakeClient(shell([], [], 0), "broken"), back = new FakeClient(shell([project("p-a")], [], 4), "back");
  broken.connectError = new Error("No route to host");
  r.queue.push(broken);
  first.close();
  await until(() => status().awaySince !== undefined, "outage noted");
  const since = status().awaySince;
  await until(() => broken.connects === 1 && status().state === "error", "first try failed");
  assert.equal(status().awaySince, since);
  r.queue.push(back);
  await until(() => status().state === "connected", "machine back");
  assert.equal(status().awaySince, undefined);
  await r.multi.dispose();
});

test("A check asks connected machines and reconnects the one that gives no answer", async () => {
  const r = await rig();
  const good = await pair(r, "good", shell([], [], 3)), bad = await pair(r, "bad", shell([project("p-b")], [thread("t-b", "p-b")], 3));
  bad.snapshotShell = async () => { throw new Error("socket closed"); };
  r.queue.push(new FakeClient(shell([project("p-b")], [thread("t-b", "p-b")], 4), "bad again"));
  // Closing the old connection takes a moment, in which the machine must not count as answering.
  const disconnect = bad.disconnect.bind(bad);
  bad.disconnect = async () => { await new Promise((resolve) => setTimeout(resolve, 60)); await disconnect(); };
  assert.deepEqual(await r.multi.checkRemotes(), [], "It answers after the reconnect");
  assert.equal(r.remotes.length, 3);
  assert.equal(good.connects, 1);
  assert.equal(good.disconnects, 0);
  assert.equal(bad.disconnects, 1);
  await r.multi.dispose();
});

test("A check names the machines that still give no answer, also while the old connection hangs", async () => {
  const r = await rig({ reconnectDelayMs: 60_000 });
  const bad = await pair(r, "bad", shell([], [], 3)), stuck = await pair(r, "stuck", shell([], [], 3));
  for (const machine of [bad, stuck]) machine.snapshotShell = async () => { throw new Error("socket closed"); };
  stuck.disconnect = () => new Promise(() => {});
  const again = new FakeClient(shell([], [], 0), "bad again");
  again.connectError = new Error("No route to host");
  r.queue.push(again);
  assert.deepEqual([...await r.multi.checkRemotes(500)].sort(), ["bad", "stuck"]);
  stuck.disconnect = async () => {};
  await r.multi.dispose();
});

test("A reconnect by hand during a check does not pass for an answer", async () => {
  const r = await rig({ reconnectDelayMs: 60_000 });
  const bad = await pair(r, "bad", shell([], [], 3));
  let fail = () => {};
  bad.snapshotShell = () => new Promise((_resolve, reject) => { fail = () => reject(new Error("socket closed")); });
  bad.disconnect = () => new Promise((resolve) => setTimeout(resolve, 150));
  const again = new FakeClient(shell([], [], 0), "bad again");
  again.connectError = new Error("No route to host");
  r.queue.push(again);
  const check = r.multi.checkRemotes(2000);
  r.multi.reconnectRemote("bad"); fail();
  assert.deepEqual(await check, ["bad"]);
  await r.multi.dispose();
});

test("A check waits for a try that is already running, whether it succeeds or fails", async () => {
  for (const works of [true, false]) {
    const r = await rig({ reconnectDelayMs: 400 });
    const first = await pair(r, "a", shell([], [], 3)), retry = new FakeClient(shell([], [], 4), "retry");
    const connect = retry.connect.bind(retry);
    let go = () => {};
    const allowed = new Promise<void>((resolve) => { go = resolve; });
    if (!works) retry.connectError = new Error("No route to host");
    retry.connect = async (...args) => { await allowed; await connect(...args); };
    r.queue.push(retry);
    first.close();
    await until(() => r.remotes.length === 2 && r.multi.remoteStatuses()[0]!.state === "connecting", "the retry runs");
    const check = r.multi.checkRemotes(2000), begun = Date.now();
    go();
    assert.deepEqual(await check, works ? [] : ["a"]);
    assert.ok(Date.now() - begun < 1500, "It does not wait for its limit");
    await r.multi.dispose();
  }
});

test("A check tries a machine that is away at once, and leaves one that is turned off alone", async () => {
  const r = await rig({ reconnectDelayMs: 60_000 });
  const first = await pair(r, "a", shell([], [], 3));
  first.close();
  await until(() => r.multi.remoteStatuses()[0]!.state === "error", "away");
  r.queue.push(new FakeClient(shell([], [], 4), "back"));
  assert.deepEqual(await r.multi.checkRemotes(2000), []);
  assert.equal(r.multi.remoteStatuses()[0]!.state, "connected");
  await r.multi.setRemoteEnvironments([record("a", { enabled: false })]);
  assert.deepEqual(await r.multi.checkRemotes(2000), []);
  assert.equal(r.remotes.length, 2);
  await r.multi.dispose();
});

test("A connected machine reports the version it runs now, not the one it was paired with", async () => {
  const r = await rig();
  const fake = await pair(r, "a", shell([], [], 3), { serverVersion: "0.1.18-rev.9" });
  Object.assign(fake, { config: { environment: { serverVersion: "0.1.18-rev.11" } } });
  assert.equal(r.multi.remoteStatuses()[0]!.serverVersion, "0.1.18-rev.11");
  await r.multi.dispose();
});

test("A non-authentication connect failure is retried until it succeeds", async () => {
  const r = await rig({ reconnectDelayMs: 5 });
  const failing = new FakeClient(shell([project("p-a")], [thread("t-a", "p-a")], 1), "bad"); failing.connectError = new Error("ECONNREFUSED");
  const good = new FakeClient(failing.shell, "good"); r.queue.push(failing, good);
  await r.multi.setRemoteEnvironments([record("a")]);
  await until(() => r.multi.remoteStatuses()[0]!.state === "connected", "eventual connection");
  assert.equal(failing.connects, 1); assert.equal(good.connects, 1);
  assert.equal(r.revoked.length, 0);
});

test("searchThreads merges remote matches after local ones and tolerates a failing remote", async () => {
  const r = await rig();
  r.primary.searchResult = { matches: [{ threadId: "local-thread" }] };
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const b = await pair(r, "b", shell([project("p-b")], [thread("t-b", "p-b")], 1));
  a.searchResult = { matches: [{ threadId: "t-a" }] };
  b.searchError = new Error("search failed");
  const result = await r.multi.searchThreads("needle") as unknown as { matches: Array<{ threadId: string }> };
  assert.deepEqual(result.matches.map((m) => m.threadId), ["local-thread", "t-a"]);
  assert.deepEqual(a.callsNamed("searchThreads"), [["searchThreads", "needle"]]);
  // With no remote matches the local result passes through untouched.
  a.searchResult = { matches: [] };
  assert.equal(await r.multi.searchThreads("needle"), r.primary.searchResult);
});

test("dispose stops remotes and cancels pending retries", async () => {
  const r = await rig({ reconnectDelayMs: 10 });
  const a = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const retry = new FakeClient(a.shell, "retry"); r.queue.push(retry);
  a.close();
  await until(() => r.multi.remoteStatuses()[0]!.state === "error");
  await r.multi.dispose();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(retry.connects, 0);
  assert.deepEqual(r.multi.remoteStatuses(), []);
});

test("Conversation find streams route to the owning environment and cancel there", async () => {
  const r = await rig();
  const remote = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  await r.multi.snapshotShell();
  const handler = () => {}, onError = () => {};
  const stop = await r.multi.searchThreadStream("t-a", "needle", handler, onError);
  assert.deepEqual(remote.callsNamed("searchThreadStream"), [["searchThreadStream", "t-a", "needle", handler, onError]]);
  assert.equal(r.primary.callsNamed("searchThreadStream").length, 0);
  await stop(); assert.equal(remote.callsNamed("stopThreadSearch").length, 1);
  await r.multi.disconnect();
});

test("Every MCP app RPC follows the producing thread to its environment, including a disconnected denial", async (t) => {
  const r = await rig(); t.after(() => r.multi.disconnect());
  const remote = await pair(r, "apps-remote", shell([project("remote-project")], [thread("remote-source", "remote-project")]));
  for (const threadId of ["local-thread", "remote-source"]) {
    const input = { threadId, itemId: "app-item", name: "plot", arguments: {}, uri: "ui://chart", conversationThreadId: threadId, content: [] };
    await r.multi.mcpAppToolInfo(input); await r.multi.mcpAppCallTool(input);
    await r.multi.mcpAppReadResource(input); await r.multi.mcpAppUpdateModelContext(input);
  }
  const methods = ["mcpApps.toolInfo", "mcpApps.callTool", "mcpApps.readResource", "mcpApps.updateModelContext"];
  for (const method of methods) {
    assert.equal((r.primary.callsNamed(method)[0]?.[1] as { threadId: string }).threadId, "local-thread");
    assert.equal((remote.callsNamed(method)[0]?.[1] as { threadId: string }).threadId, "remote-source");
    assert.equal(r.primary.callsNamed(method).length, 1); assert.equal(remote.callsNamed(method).length, 1);
  }
  remote.connected = false;
  assert.throws(() => r.multi.mcpAppReadResource({ threadId: "remote-source" }), /disconnected/);
  assert.equal(r.primary.callsNamed("mcpApps.readResource").length, 1, "a disconnected remote must never fall through to the primary");
});


test("Conversation PR reads, generation and source-control sign-in follow the thread environment", async () => {
  const r = await rig({ primaryShell: shell([project("local")], [thread("local-thread", "local")]) });
  const remote = await pair(r, "pr-remote", shell([project("remote-project")], [thread("remote-thread", "remote-project")]));
  try {
    for (const operation of ["summary", "detail", "checks", "changeBreakdown", "reviewGuide", "generateReviewGuide", "signInStart", "signInWait", "signInCancel", "appAccess"] as const) {
      const input = { projectId: "remote-project", host: "github.com", repository: "owner/repo", number: 12 };
      assert.deepEqual(await r.multi.pullRequestRequest("remote-thread", operation, input), { data: { from: "pr-remote" } });
      assert.deepEqual(remote.calls.at(-1), ["pullRequestRequest", "remote-thread", operation, input]);
      assert.deepEqual(await r.multi.pullRequestRequest("local-thread", operation, input), { data: { from: "primary" } });
      assert.deepEqual(r.primary.calls.at(-1), ["pullRequestRequest", "local-thread", operation, input]);
    }
    remote.connected = false;
    await assert.rejects(async () => r.multi.pullRequestRequest("remote-thread", "summary", {}), /connect/i);
  } finally { await r.multi.dispose(); }
});

test("Peer management stays local while card list and answers follow their conversation", async t => {
  const r = await rig(); t.after(() => r.multi.disconnect());
  const remote = await pair(r, "build", shell([project("build-project")], [thread("build-thread", "build-project")]));
  await r.multi.listPeerLinks();
  await r.multi.listPeerLinks("build-thread");
  await r.multi.linkPeer({ url: "https://new.example", pairingCode: "fixture", access: "read-only" });
  await r.multi.unlinkPeer({ environmentId: "new" });
  const input = { threadId: "build-thread", turnItemId: "request", answer: { type: "use-existing", environmentId: "new" } };
  await r.multi.answerLinkRequest(input);
  assert.equal(r.primary.callsNamed("listPeerLinks").length, 1);
  assert.equal(remote.callsNamed("listPeerLinks").length, 1);
  assert.equal(r.primary.callsNamed("linkPeer").length, 1);
  assert.equal(r.primary.callsNamed("unlinkPeer").length, 1);
  assert.equal(remote.callsNamed("linkPeer").length, 0);
  assert.deepEqual(remote.callsNamed("answerLinkRequest").at(-1), ["answerLinkRequest", input]);
});

test("Subagent Stop and pinned reorders dispatch to the owning environment", async () => {
  const r = await rig();
  const remote = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  await r.multi.snapshotShell();
  const stop = { type: "subagent.stop", threadId: "t-a", runId: "run", subagentId: "task" };
  const pin = { type: "thread.pin.reorder", threadId: "t-a", orderKey: "n" };
  await r.multi.dispatch(stop); await r.multi.dispatch(pin);
  assert.deepEqual(remote.callsNamed("dispatch").map(([, input]) => input), [stop, pin]);
  assert.equal(r.primary.callsNamed("dispatch").length, 0);
});


test("Minting targets only the selected connected machine, never local fallback", async t => {
  const r = await rig({ reconnectDelayMs: 60000 }); t.after(() => r.multi.disconnect());
  const remote = await pair(r, "build", shell([], []));
  assert.equal(await r.multi.mintPeerPairingCodeOn("build", "read-only"), "host-only-code");
  assert.deepEqual(remote.callsNamed("mintPeerPairingCode"), [["mintPeerPairingCode", "read-only"]]);
  remote.close();
  await assert.rejects(r.multi.mintPeerPairingCodeOn("build", "read-only"), /disconnected/);
  await assert.rejects(r.multi.mintPeerPairingCodeOn("missing", "read-only"), /no longer paired/);
  assert.equal(r.primary.callsNamed("mintPeerPairingCode").length, 0);
});

test("A status listener that throws does not stop a closed remote from reconnecting", async () => {
  const r = await rig({ reconnectDelayMs: 5 });
  const first = await pair(r, "a", shell([project("p-a")], [thread("t-a", "p-a")], 1));
  const second = new FakeClient(shell([project("p-a")], [thread("t-a", "p-a")], 2), "a2");
  r.queue.push(second);
  let threw = false;
  r.multi.onRemoteStatus = () => { if (!threw) { threw = true; throw new Error("listener failed"); } };
  first.close();
  await until(() => r.multi.remoteStatuses()[0]?.state === "connected" && r.remotes.includes(second), "reconnected after a throwing listener");
  assert.equal(threw, true);
  await r.multi.disconnect();
});

test("Thread moves and folder status go to the machine that holds the thread", async (t) => {
  const r = await rig(); t.after(() => r.multi.dispose());
  const studio = await pair(r, "studio", shell([project("studio-project")], [thread("studio-thread", "studio-project")]));
  const calls: unknown[][] = [];
  for (const [name, client] of [["primary", r.primary], ["studio", studio]] as const) Object.assign(client, {
    readFolderStatus: async (...args: unknown[]) => { calls.push([name, "status", ...args]); return null; },
    moveThreadToNewWorktree: async (...args: unknown[]) => { calls.push([name, "worktree", ...args]); },
    moveThreadToProject: async (...args: unknown[]) => { calls.push([name, "project", ...args]); },
    threadHandoffStart: async (...args: unknown[]) => { calls.push([name, "handoff", ...args]); },
  });
  await r.multi.readFolderStatus("studio-thread", "/there"); await r.multi.moveThreadToNewWorktree("studio-thread");
  await r.multi.moveThreadToProject("studio-thread", "studio-project"); await r.multi.threadHandoffStart("studio-thread", "laptop", "laptop-project");
  await r.multi.moveThreadToNewWorktree("local-thread");
  assert.deepEqual(calls, [["studio", "status", "/there"], ["studio", "worktree", "studio-thread"], ["studio", "project", "studio-thread", "studio-project"],
    ["studio", "handoff", "studio-thread", "laptop", "laptop-project"], ["primary", "worktree", "local-thread"]]);
});

test("Files of a machine are read only with a pairing that allows it", async () => {
  const r = await rig();
  await pair(r, "a", shell([], [], 1), { scopes: ["orchestration:read", "filesystem:read"] }); assert.equal(r.multi.filesReadable("a"), true);
  await pair(r, "b", shell([], [], 1), { scopes: ["orchestration:read"] }); assert.equal(r.multi.filesReadable("b"), false);
});
