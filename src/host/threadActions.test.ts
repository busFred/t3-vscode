import test from "node:test";
import assert from "node:assert/strict";
import { ProviderSessionId, ProviderThreadId, RunId } from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { BridgeHandler, WebviewRegistry } from "./bridge.js";
import { FakeWebview } from "./testing/fakeWebview.js";
import { FakeTransport, harness, viewsHarness, publishText } from "./testing/fakeTransport.js";

test("Deleting a conversation releases its subscriptions while unrelated tabs remain selected", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("same-thread"); host.registerView("other-thread");
  await host.selectThread("first", "same-thread"); await host.selectThread("second", "other-thread");
  await host.threadAction("first", "delete");
  assert.equal(host.snapshot().activeThreadId, "second"); assert.equal(host.snapshot("same-thread").activeThreadId, undefined);
  assert.equal(host.snapshot("other-thread").activeThreadId, "second");
  assert.equal(client.threadHandlers.has("first"), false); assert.equal(client.threadHandlers.has("second"), true);
  assert.equal(host.snapshot().threads.some((thread) => thread.id === "first"), false);
  await assert.rejects(host.threadAction("outside-thread", "delete"), /current workspace/);
  assert.deepEqual(client.commands.map((command) => command.type), ["thread.delete"]);
});

test("Native thread prompts can be cancelled and cannot act after the originating tab closes", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("tab"); await host.selectThread("second", "tab");
  const registry = new WebviewRegistry(); const view = new FakeWebview(); registry.add("tab", view.webview);
  let confirmed = false; let prompts = 0; let rename: string | undefined;
  let confirm = async (title: string) => { prompts += 1; assert.equal(title, "first conversation"); return confirmed; };
  const bridge = new BridgeHandler(host, registry, async () => {}, { rename: async () => rename, confirmDelete: (title) => confirm(title) });
  bridge.attach(view.webview, "tab");
  await view.request("threadAction", { threadId: "first", action: "delete" });
  await view.request("threadAction", { threadId: "first", action: "rename" });
  assert.equal(client.commands.length, 0); assert.equal(host.snapshot("tab").activeThreadId, "second");
  await assert.rejects(view.request("threadAction", { threadId: "outside-thread", action: "delete" }), /current workspace/);
  assert.equal(prompts, 1);
  rename = "Renamed from context menu";
  await view.request("threadAction", { threadId: "first", action: "rename" });
  assert.equal(host.snapshot().threads.find((thread) => thread.id === "first")?.title, rename);
  assert.equal(host.snapshot("tab").activeThreadId, "second");
  let opened!: () => void; let accept!: (value: boolean) => void;
  const promptOpened = new Promise<void>((resolve) => { opened = resolve; });
  confirm = async () => { opened(); return new Promise<boolean>((resolve) => { accept = resolve; }); };
  const pending = view.request("threadAction", { threadId: "first", action: "delete" });
  await promptOpened; await host.removeView("tab"); accept(true);
  await assert.rejects(pending, /tab has been closed/);
  assert.deepEqual(client.commands.map((command) => command.type), ["thread.metadata.update"]);
});

test("Archive, restore, pin, rename and confirmed delete operate on the context target without switching conversations", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const bridge = new BridgeHandler(host, new WebviewRegistry(), async () => {}, { rename: async () => "Changed title", confirmDelete: async () => true });
  for (const action of ["pin", "unpin", "rename", "archive", "unarchive", "archive"]) {
    await bridge.performThreadAction("second", action);
    assert.equal(host.snapshot().activeThreadId, "first");
    assert.equal(host.snapshot().threads.find((thread) => thread.id === "second")?.archived, action === "archive");
  }
  await bridge.performThreadAction("second", "delete");
  assert.equal(host.snapshot().threads.some((thread) => thread.id === "second"), false);
  assert.equal(client.archive.threads.length, 0);
  assert.equal(host.snapshot().activeThreadId, "first");
});

test("Forking uses the trusted response's run and opens the child only in its originating view", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("fork-tab"); host.registerView("other-tab");
  await host.selectThread("first", "fork-tab"); await host.selectThread("third", "other-tab");
  publishText(client, "first", "Fork this completed reply", 1, { runId: RunId.make("trusted-run") });
  assert.equal(host.snapshot("fork-tab").transcript[0]?.canFork, true);
  const id = await host.forkFromResponse("first", "first", "text-first", "fork-tab");
  assert.equal(host.snapshot("fork-tab").activeThreadId, id);
  assert.equal(host.snapshot().activeThreadId, "first"); assert.equal(host.snapshot("other-tab").activeThreadId, "third");
  assert.equal(host.snapshot("fork-tab").transcript[0]?.sourceThreadId, "first");
  assert.equal(host.snapshot("fork-tab").transcript[0]?.item.type, "assistant_message");
  const fork = client.commands.find((command) => command.type === "thread.fork")!;
  assert.deepEqual(fork.sourcePoint, { type: "run", runId: "trusted-run" });
  assert.equal(fork.sourceThreadId, "first"); assert.equal(fork.targetThreadId, id);
  assert.equal(host.snapshot().threads.find((thread) => thread.id === id)?.projectId, host.snapshot().threads.find((thread) => thread.id === "first")?.projectId);
  // Inherited responses still fork from the original persisted source/run.
  const secondId = await host.forkFromResponse(id, "first", "text-first", "fork-tab");
  assert.equal(client.commands.at(-1)?.type, "thread.fork"); assert.equal(host.snapshot("fork-tab").activeThreadId, secondId);
  // T3 Code cannot move a fork to another machine, so neither choosing one nor cloning onto one is accepted.
  await assert.rejects(host.chooseMachine("studio", "fork-tab"), /stays on its machine/);
  await assert.rejects(host.startClone({ environmentId: "studio", destinationPath: "/x", protocol: "https", files: [] }, "fork-tab"), /stays on its machine/);
});

test("/fork forks from the last completed reply through the Response forks path", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("fork-tab"); await host.selectThread("first", "fork-tab");
  await assert.rejects(host.forkLatest("first", "fork-tab"), /Cannot fork from the last response/);
  assert.equal((await host.composerSuggestions("slash-command", "fork", true, "fork-tab")).some((item) => item.id === "fork"), false);
  publishText(client, "first", "Still writing", 1, { runId: RunId.make("live-run"), status: "running", streaming: true });
  await assert.rejects(host.forkLatest("first", "fork-tab"), /Cannot fork from the last response/);
  publishText(client, "first", "Done", 2, { runId: RunId.make("latest-run") });
  assert.equal((await host.composerSuggestions("slash-command", "fork", true, "fork-tab")).some((item) => item.id === "fork"), true);
  const id = await host.forkLatest("first", "fork-tab");
  assert.equal(host.snapshot("fork-tab").activeThreadId, id);
  assert.deepEqual(client.commands.find((command) => command.type === "thread.fork")?.sourcePoint, { type: "run", runId: "latest-run" });
});

test("A forged response, a streamed response, or a known incapable provider cannot fork", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  publishText(client, "first", "Legacy text");
  assert.equal(host.snapshot().transcript[0]?.canFork, false);
  await assert.rejects(host.forkFromResponse("first", "first", "text-first"), /cannot be forked/);
  publishText(client, "first", "Streaming", 2, { runId: RunId.make("run"), status: "running", streaming: true });
  assert.equal(host.snapshot().transcript[0]?.canFork, false);
  await assert.rejects(host.forkFromResponse("first", "first", "text-first"), /cannot be forked/);
  publishText(client, "first", "Complete", 3, { runId: RunId.make("run") });
  await assert.rejects(host.forkFromResponse("first", "first", "invented-item"), /cannot be forked/);
  await assert.rejects(host.forkFromResponse("outside-thread", "outside-thread", "text-first"), /current workspace/);
  const providerThreadId = ProviderThreadId.make("incapable-thread"); const sessionId = ProviderSessionId.make("incapable-session");
  // This focused transport fixture only needs the capability evidence consumed by the vendored workflow.
  const evidence = { providerThreads: [{ id: providerThreadId, providerSessionId: sessionId }], providerSessions: [{ id: sessionId,
    capabilities: { threads: { canForkThread: false, canForkFromTurn: false }, identity: { nativeThreadIds: "none" }, context: { supportsFullThreadHandoff: false } } }] } as unknown as Partial<OrchestrationV2ThreadProjection>;
  publishText(client, "first", "Incapable", 4, { runId: RunId.make("run"), providerThreadId }, evidence);
  assert.equal(host.snapshot().transcript[0]?.canFork, false);
  await assert.rejects(host.forkFromResponse("first", "first", "text-first"), /cannot be forked/);
  assert.equal(client.commands.length, 0);
});

test("A No project chat moves to a linked machine only where a T3 0.1.17 server can take its folder", async (t) => {
  const client = new FakeTransport();
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => ({ noProject: true }) }, client);
  t.after(() => host.dispose());
  await host.chooseProject(); await host.sendMessage("Start a No project chat"); const id = host.snapshot().activeThreadId!;
  // T3's launch gives a No project chat its own folder under No project; only such a chat can move. A chat
  // started before the extension launched them works in the shared folder, which this toggles between.
  let ownFolder: string | null = null;
  const environment = (serverVersion: string, peerLinks = true) => {
    client.config = { ...client.config, environment: { environmentId: "here", label: "Here", serverVersion, capabilities: { repositoryIdentity: false, peerLinks } } as unknown as NonNullable<typeof client.config.environment> };
    client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((thread) => thread.id === id ? { ...thread, worktreePath: ownFolder } : thread) };
    client.shellHandler?.({ kind: "snapshot", snapshot: client.shell });
  };
  const offered = () => host.snapshot().threads.find((thread) => thread.id === id)?.canMoveToMachine === true;
  environment("0.1.16-rev.6"); assert.equal(offered(), false, "older servers refuse a folder outside a Git checkout");
  environment("0.1.17", false); assert.equal(offered(), false, "a server without links has nowhere to move it");
  environment("0.1.17-rev.0"); assert.equal(offered(), false, "a chat working in the shared No project folder cannot move");
  ownFolder = "/tmp/fake-t3-test/scratch/notes";
  environment("0.1.17-rev.0"); assert.equal(offered(), true);
  const starts: Array<[string, string]> = [], adopted: Array<[string, string]> = [];
  let scratch: boolean | undefined;
  Object.assign(client, {
    threadHandoffOptions: async () => ({ options: [{ environmentId: "studio", label: "Studio", projectId: null, reason: null }, { environmentId: "laptop", label: "Laptop", projectId: null, reason: "Update T3 Code there" }], ...(scratch === undefined ? {} : { scratch }) }),
    threadHandoffStart: async (threadId: string, environmentId: string) => { starts.push([threadId, environmentId]); return { state: "departed", handoffId: "move", environmentId, label: "Studio", threadId: "moved-thread" }; },
    adoptThreadHandoff: async (environmentId: string, threadId: string) => { adopted.push([environmentId, threadId]); },
  });
  const notices: string[] = []; let choices: ReadonlyArray<{ environmentId: string; reason: string | null }> = [];
  const bridge = new BridgeHandler(host, new WebviewRegistry(), async () => {}, { rename: async () => undefined, confirmDelete: async () => false,
    pickMachine: async (_title, options) => { choices = options; return "studio"; }, notify: async (message) => notices.push(message) });
  // A server that answers without `scratch` predates No project moves, whatever its version says.
  await assert.rejects(bridge.performThreadAction(id, "move-to-machine"), /T3 Code 0\.1\.17 or later/);
  // A 0.1.17 answer always carries `scratch`; false shows each machine's own reason instead of an update message.
  scratch = false;
  await bridge.performThreadAction(id, "move-to-machine");
  assert.deepEqual(choices.map((choice) => choice.reason), [null, "Update T3 Code there"]);
  starts.length = 0; adopted.length = 0; notices.length = 0; choices = [];
  scratch = true;
  await bridge.performThreadAction(id, "move-to-machine");
  assert.deepEqual(choices.map((choice) => choice.reason), [null, "Update T3 Code there"]);
  assert.deepEqual(starts, [[id, "studio"]]); assert.deepEqual(adopted, [["studio", "moved-thread"]]);
  assert.match(notices[0]!, /now continues on Studio/);
  // Threads in a project are not offered here.
  const inProject = host.snapshot().threads.find((thread) => thread.projectId !== host.snapshot().threads.find((entry) => entry.id === id)?.projectId);
  assert.ok(inProject); assert.equal(inProject.canMoveToMachine, undefined);
  await assert.rejects(host.threadHandoffOptions(inProject.id), /Only No project chats/);
});

test("Settling says which repeating tasks it paused and keeps them running on request", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  await host.selectThread("first");
  const projectId = host.snapshot().threads.find((thread) => thread.id === "first")!.projectId;
  const task = (id: string, threadId: string, paused: boolean) => ({ id, title: `Check ${id}`, projectId, threadId, enabled: !paused, ...(paused ? { pausedWhileSettled: true } : {}), schedule: { type: "interval", everyMs: 60_000 }, runtimeMode: "full-access" }) as unknown as typeof client.scheduledTasks[number];
  const publish = (paused: boolean) => { client.scheduledTasks = [task("mine", "first", paused), task("other", "second", false)]; client.scheduledHandler?.(client.scheduledTasks); };
  publish(false);
  const offers: string[] = []; let answer = false; let offered = () => {};
  const bridge = new BridgeHandler(host, new WebviewRegistry(), async () => {}, { rename: async () => undefined, confirmDelete: async () => true,
    offer: async (message, action) => { offers.push(`${message} ${action}`); offered(); return answer; } });
  const settle = async () => { const asked = new Promise<void>((resolve) => { offered = resolve; }); await bridge.performThreadAction("first", "settle"); publish(true); await asked; await new Promise((resolve) => setTimeout(resolve, 20)); };
  await settle();
  assert.deepEqual(offers, ['"Check mine" is paused while its session is settled. Keep running']);
  assert.equal(client.scheduledTasks.find((entry) => entry.id === "mine")?.enabled, false);
  answer = true; publish(false); await settle();
  assert.equal(client.scheduledTasks.find((entry) => entry.id === "mine")?.enabled, true);
  assert.deepEqual(await host.pausedBySettling("second", 20), []);
});
