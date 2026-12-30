import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommandId, ThreadId, ProjectId, TurnItemId, EventId, RuntimeRequestId, NodeId, ProviderSessionId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId, ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { type OrchestrationV2ThreadStreamItem, type OrchestrationV2TurnItem, type OrchestrationV2ProjectedTurnItem, type OrchestrationV2RuntimeRequest } from "@t3tools/contracts/orchestrationV2";
import { v2Now, v2Project, v2ThreadShell, v2Projection } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { HostState, type HostTransport } from "./hostState.js";
import { FakeTransport, provider, server, credentials, harness, publishText, viewsHarness } from "./testing/fakeTransport.js";
import type { HostStateSnapshot } from "../shared/bridge.js";

function waitFor(host: HostState, predicate: (state: HostStateSnapshot) => boolean) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error("State transition timed out")); }, 3000);
    let off = () => {};
    off = host.onDidChangeState((state) => { if (predicate(state)) { clearTimeout(timer); queueMicrotask(() => off()); resolve(); } });
  });
}
function message(id: string, text: string, ordinal = 0): OrchestrationV2TurnItem {
  return { id: TurnItemId.make(id), threadId: v2ThreadShell.id, type: "assistant_message", messageId: "message" as Extract<OrchestrationV2TurnItem, { type: "assistant_message" }>["messageId"], text, streaming: false, title: null, status: "completed", ordinal, runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, startedAt: v2Now, completedAt: v2Now, updatedAt: v2Now };
}

test("Missing server retries preserve credentials and recover after the server is started externally", async (t) => {
  const client = new FakeTransport();
  let running = false;
  let credentialReads = 0;
  let credentialWrites = 0;
  let pairingAttempts = 0;
  const host = new HostState({
    home: "/tmp/fake-t3-test",
    credentials: {
      get: async () => { credentialReads += 1; return credentials.get(); },
      save: async () => { credentialWrites += 1; },
      clear: async () => { credentialWrites += 1; },
    },
    discover: async () => running ? { ok: true, server } : { ok: false, reason: "Start the isolated server first." },
    pair: async () => { pairingAttempts += 1; throw new Error("Pairing requires a running server."); },
  }, client);
  t.after(() => host.dispose());
  await host.start();
  await host.reconnect();
  await host.pairNow();
  assert.equal(host.snapshot().phase, "no-server");
  assert.equal(host.snapshot().notice, "Start the isolated server first.");
  assert.equal(credentialReads, 0);
  assert.equal(pairingAttempts, 0);
  assert.equal(client.connections, 0);

  running = true;
  await host.reconnect();
  assert.equal(host.snapshot().phase, "ready");
  assert.equal(host.snapshot().notice, undefined);
  assert.equal(client.connections, 1);
  assert.equal(credentialReads, 1);
  assert.equal(credentialWrites, 0);
  assert.equal(pairingAttempts, 0);
  assert.ok(host.snapshot().threads.length > 0);
});

test("New Thread focuses the created thread and uses the server's ACP model catalog", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const id = await host.newThread();
  assert.equal(host.snapshot().activeThreadId, id);
  const created = client.commands.find((command) => command.type === "thread.create");
  assert.equal(created?.modelSelection.instanceId, "kimi");
  await host.sendMessage("hello", id);
  assert.equal(client.commands.findLast((command) => command.type === "message.dispatch")?.threadId, id);
});
test("A queued send keeps its explicit thread target when another view changes selection", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const old = host.snapshot().activeThreadId!;
  await host.newThread(); await host.sendMessage("for the original conversation", old);
  assert.equal(client.commands.findLast((command) => command.type === "message.dispatch")?.threadId, old);
});
test("New threads default to the open workspace and hide other projects", async (t) => {
  const { host, client } = await harness({ workspaceRoot: () => "/tmp/another-workspace" }); t.after(() => host.dispose());
  assert.equal(host.snapshot().activeThreadId, undefined);
  assert.deepEqual(host.snapshot().projects, []);
  await host.newThread();
  assert.equal(host.snapshot().projects.length, 1);
  assert.equal(client.shell.projects.length, 2);
  assert.equal(client.commands.find((command) => command.type === "thread.create")?.projectId, "workspace-project");
});
test("The first message without a project uses Scratch and preserves draft model and modes", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [], threads: [] };
  client.config = { scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch", providers: [
    { ...provider, instanceId: ProviderInstanceId.make("codex"), driver: ProviderDriverKind.make("codex"), models: [{ slug: "default", name: "Default", isCustom: false, capabilities: null }] },
    { ...provider, supportedRuntimeModes: ["approval-required", "full-access"], models: [
      ...provider.models, { slug: "custom-kimi", name: "Custom Kimi", isCustom: true, capabilities: null },
    ] },
  ] };
  const { host } = await harness({ pickProject: async () => { throw new Error("Scratch must not prompt for a folder."); } }, client);
  t.after(() => host.dispose());
  assert.equal(host.snapshot().activeThreadId, undefined);
  assert.equal(host.snapshot().draft.supportsNoProject, true);
  assert.equal(host.snapshot().draft.modelSelection?.instanceId, "codex");
  const selection = { instanceId: "kimi", model: "custom-kimi" };
  await host.setModel(undefined, selection);
  assert.equal(host.snapshot().draft.runtimeMode, "approval-required");
  await host.setModes(undefined, { runtimeMode: "full-access", interactionMode: "plan" });
  assert.equal(client.commands.length, 0);
  assert.equal(client.shell.projects.length, 0);
  await host.sendMessage("hello without a project");
  // T3's launch creates the conversation in its own Scratch folder and sends the message in the same step.
  const launched = client.localLaunches[0]!.input;
  assert.equal(launched.projectId, "scratch-project");
  assert.deepEqual(launched.modelSelection, selection);
  assert.equal(launched.runtimeMode, "full-access");
  assert.equal(launched.interactionMode, "plan");
  assert.deepEqual(launched.workspaceStrategy, { type: "root" });
  assert.equal(launched.initialMessage?.text, "hello without a project");
  assert.equal(client.commands.filter((command) => command.type === "thread.create" || command.type === "message.dispatch").length, 0);
  assert.equal(host.snapshot().activeThreadId, "local-launch-1");
  assert.equal(client.scratchCalls, 1);
  assert.equal(client.projectCreates, 0);
});
test("An open workspace cannot create a conversation in Scratch", async (t) => {
  const client = new FakeTransport();
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ workspaceRoot: () => "/tmp/open-workspace", pickProject: async (_, supportsNoProject) => {
    assert.equal(supportsNoProject, false); return { noProject: true };
  } }, client);
  t.after(() => host.dispose());
  const draft = host.snapshot().draft;
  await assert.rejects(host.chooseProject(), /requires a project/);
  assert.deepEqual(host.snapshot().draft, draft);
  assert.equal(client.scratchCalls, 0);
  assert.equal(client.commands.length, 0);
});
test("An empty window starts No project chats with their first message, each in its own folder, as T3 does", async (t) => {
  const client = new FakeTransport();
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => ({ noProject: true }) }, client);
  t.after(() => host.dispose());
  await host.chooseProject();
  // No empty placeholder: the server's launch creates the conversation, its folder and the first message together.
  assert.equal(await host.startNewChat(), undefined);
  assert.equal(host.snapshot().activeThreadId, undefined);
  await host.sendMessage("First No project message");
  const first = host.snapshot().activeThreadId!;
  assert.deepEqual(client.localLaunches.map(({ text, worktreePath }) => ({ text, worktreePath })), [{ text: "First No project message", worktreePath: "/tmp/fake-t3-test/scratch/launched-1" }]);
  assert.equal(host.snapshot().threads.find((thread) => thread.id === first)?.worktreePath, "/tmp/fake-t3-test/scratch/launched-1");
  // Later messages go to that conversation as usual.
  await host.sendMessage("Follow-up", first);
  assert.ok(client.commands.some((command) => command.type === "message.dispatch" && command.threadId === first));
  // A new chat from a No project chat is No project too, and reuses the server's Scratch project.
  assert.equal(await host.startNewChat(), undefined);
  await host.sendMessage("Second No project chat");
  assert.equal(client.localLaunches.length, 2); assert.notEqual(host.snapshot().activeThreadId, first);
  assert.equal(client.projectCreates, 0);
  assert.equal(host.snapshot().projects.filter((project) => project.title === "No project").length, 1);
  assert.equal(client.commands.filter((command) => command.type === "thread.create").length, 0);
});

test("A launched No project chat is followed from the shell stream, without re-reading the session list", async (t) => {
  const client = new FakeTransport();
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => ({ noProject: true }) }, client);
  t.after(() => host.dispose());
  await host.chooseProject();
  assert.equal(await host.startNewChat(), undefined);
  // The server answers the launch before its shell stream lists the new conversation.
  const launch = client.launchThread;
  let announce!: () => void;
  const launched = new Promise<void>((resolve) => {
    client.launchThread = async (input) => {
      const handler = client.shellHandler, before = client.shell;
      client.shellHandler = null;
      const result = await launch(input);
      const listed = client.shell;
      client.shell = before; client.shellHandler = handler;
      announce = () => { client.shell = listed; handler?.({ kind: "snapshot", snapshot: listed }); };
      resolve();
      return result;
    };
  });
  let reads = 0;
  const read = client.snapshotShell.bind(client);
  client.snapshotShell = async () => { reads += 1; return read(); };
  const sent = host.sendMessage("First No project message");
  await launched;
  const readsAtLaunch = reads;
  // Without attachments the rest of the send is promise work, all done before this check-phase callback.
  await new Promise((resolve) => setImmediate(resolve));
  announce();
  await sent;
  assert.equal(reads, readsAtLaunch);
  assert.equal(host.snapshot().activeThreadId, "local-launch-1");
});

test("A dropped connection or closing the host stops waiting for a launched chat to be listed", async (t) => {
  const client = new FakeTransport();
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => ({ noProject: true }) }, client);
  t.after(() => host.dispose());
  await host.chooseProject();
  // The server accepts each launch, but its shell stream never lists the new conversation.
  const launch = client.launchThread;
  let markLaunched = () => {};
  let launched = new Promise<void>((resolve) => { markLaunched = resolve; });
  let dropOnLaunch = false;
  client.launchThread = async (input) => {
    const handler = client.shellHandler, before = client.shell;
    client.shellHandler = null;
    const result = await launch(input);
    client.shell = before; client.shellHandler = handler;
    if (dropOnLaunch) { dropOnLaunch = false; client.connected = false; client.onClose?.(); }
    markLaunched();
    return result;
  };
  // Without attachments the rest of a send is promise work, all done before a check-phase callback.
  const settled = (promise: Promise<unknown>) => Promise.race([promise.then(() => true), new Promise<false>((resolve) => setImmediate(() => resolve(false)))]);
  assert.equal(await host.startNewChat(), undefined);
  const first = host.sendMessage("Sent just before the drop");
  await launched;
  assert.equal(await settled(first), false, "the send waits for the stream to list the chat");
  const ready = waitFor(host, (state) => state.phase === "ready" && client.connections === 2);
  client.connected = false; client.onClose?.();
  assert.equal(await settled(first), true, "a drop ends the wait so recovery can start");
  await ready;
  // A drop between the launch's answer and the start of the wait does not wait on the dead connection either.
  launched = new Promise<void>((resolve) => { markLaunched = resolve; });
  dropOnLaunch = true;
  const recovered = waitFor(host, (state) => state.phase === "ready" && client.connections === 3);
  assert.equal(await host.startNewChat(), undefined);
  const dropped = host.sendMessage("Sent as the connection drops");
  await launched;
  assert.equal(await settled(dropped), true, "a drop before the wait starts skips it");
  await recovered;
  launched = new Promise<void>((resolve) => { markLaunched = resolve; });
  assert.equal(await host.startNewChat(), undefined);
  const second = host.sendMessage("Sent while the window closes");
  await launched;
  assert.equal(await settled(second), false);
  await host.dispose();
  assert.equal(await settled(second), true, "closing the host ends the wait");
});

test("Closing the host as a launch answers skips waiting for the chat to be listed", async (t) => {
  const client = new FakeTransport();
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => ({ noProject: true }) }, client);
  t.after(() => host.dispose());
  await host.chooseProject();
  const launch = client.launchThread;
  let closed: Promise<void> | undefined;
  client.launchThread = async (input) => {
    const handler = client.shellHandler, before = client.shell;
    client.shellHandler = null;
    const result = await launch(input);
    client.shell = before; client.shellHandler = handler;
    closed = host.dispose();
    return result;
  };
  assert.equal(await host.startNewChat(), undefined);
  const sent = host.sendMessage("Sent as the window closes");
  // Without attachments the rest of a send is promise work, all done before a check-phase callback.
  const settled = await Promise.race([sent.then(() => true), new Promise<false>((resolve) => setImmediate(() => resolve(false)))]);
  assert.equal(settled, true);
  await closed;
});

function workspaceFixture() {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [
    { ...v2Project, workspaceRoot: "/tmp/t3-vscode" },
    { ...v2Project, id: ProjectId.make("other-project"), title: "t3-vscode", workspaceRoot: "/tmp/t3-vscode-other" },
    { ...v2Project, id: ProjectId.make("nested-project"), workspaceRoot: "/tmp/t3-vscode/nested" },
    { ...v2Project, id: ProjectId.make("scratch-project"), workspaceRoot: "/tmp/fake-t3-test/scratch", title: "No project" },
  ], threads: [
    { ...v2ThreadShell, worktreePath: "/tmp/t3-worktrees/feature" },
    { ...v2ThreadShell, id: ThreadId.make("other-thread"), projectId: ProjectId.make("other-project") },
    { ...v2ThreadShell, id: ThreadId.make("nested-thread"), projectId: ProjectId.make("nested-project") },
    { ...v2ThreadShell, id: ThreadId.make("scratch-thread"), projectId: ProjectId.make("scratch-project") },
  ] };
  return client;
}
test("Workspace lists match project paths, including their worktrees, without leaking unrelated active or archived threads", async (t) => {
  const client = workspaceFixture();
  client.archive = { ...client.archive, threads: client.shell.threads.map((thread) => ({ ...thread, id: ThreadId.make(`archived-${thread.id}`), archivedAt: v2Now })) };
  const { host } = await harness({ workspaceRoots: () => ["/tmp/t3-vscode/"] }, client); t.after(() => host.dispose());
  assert.deepEqual(host.snapshot().projects.map((project) => project.id), [v2Project.id]);
  assert.equal(host.snapshot().activeThreadId, v2ThreadShell.id);
  assert.equal(host.workspaceForThread(v2ThreadShell.id), "/tmp/t3-worktrees/feature");
  await host.loadArchive();
  assert.deepEqual(host.snapshot().threads.map((thread) => thread.id), [v2ThreadShell.id, `archived-${v2ThreadShell.id}`]);
  assert.equal(client.shell.projects.length, 4);
});
test("Unrelated thread and project actions are rejected before any server mutation", async (t) => {
  const { host, client } = await harness({ workspaceRoots: () => ["/tmp/t3-vscode"] }, workspaceFixture()); t.after(() => host.dispose());
  await assert.rejects(host.selectThread("other-thread"), /current workspace/);
  await assert.rejects(host.sendMessage("wrong project", "other-thread"), /current workspace/);
  await assert.rejects(host.threadAction("other-thread", "archive"), /current workspace/);
  await assert.rejects(host.setModel("other-thread", { instanceId: "kimi", model: "kimi-for-coding" }), /current workspace/);
  await assert.rejects(host.newThread("other-project"), /current workspace/);
  await assert.rejects(host.chooseProject("other-project"), /current workspace/);
  assert.throws(() => host.workspaceForThread("other-thread"), /current workspace/);
  assert.equal(client.commands.length, 0);
  assert.equal(client.projectCreates, 0);
  assert.equal(host.snapshot().activeThreadId, v2ThreadShell.id);
});
test("Workspace project pickers receive only opened folders and cannot select an outside folder", async (t) => {
  const { host, client } = await harness({ workspaceRoots: () => ["/tmp/t3-vscode"], pickProject: async (projects, supportsNoProject, roots) => {
    assert.deepEqual(projects.map((project) => project.id), [v2Project.id]);
    assert.equal(supportsNoProject, false);
    assert.deepEqual(roots, ["/tmp/t3-vscode"]);
    return { workspaceRoot: "/tmp/outside" };
  } }, workspaceFixture()); t.after(() => host.dispose());
  await assert.rejects(host.chooseProject(), /current VS Code workspace/);
  assert.equal(host.snapshot().draft.workspaceRoot, "/tmp/t3-vscode");
  assert.equal(client.commands.length, 0);
});
test("Workspace changes immediately hide the old transcript and reconcile selection and subscriptions", async (t) => {
  let roots = ["/tmp/t3-vscode"];
  const { host, client } = await harness({ workspaceRoots: () => roots }, workspaceFixture()); t.after(() => host.dispose());
  const handler = client.threadHandlers.get(v2ThreadShell.id)!;
  const text = message("old-workspace", "private to the old workspace");
  handler({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, turnItems: [text], visibleTurnItems: [projected(text, 0)] } });
  assert.equal(host.snapshot().transcript.length, 1);
  roots = ["/tmp/t3-vscode-other"];
  assert.equal(host.snapshot().activeThreadId, undefined);
  assert.deepEqual(host.snapshot().transcript, []);
  await host.workspaceChanged();
  assert.equal(host.snapshot().activeThreadId, "other-thread");
  assert.equal(host.snapshot().draft.projectId, "other-project");
  assert.equal(client.threadStops, 1);
  roots = [];
  await host.workspaceChanged();
  assert.equal(host.snapshot().projects.length, 4);
  assert.equal(host.snapshot().activeThreadId, "other-thread");
});
test("Multi-root workspaces expose only projects belonging to their opened folders", async (t) => {
  const { host } = await harness({ workspaceRoots: () => ["/tmp/t3-vscode", "/tmp/t3-vscode-other"] }, workspaceFixture()); t.after(() => host.dispose());
  assert.deepEqual(host.snapshot().threads.map((thread) => thread.id), [v2ThreadShell.id, "other-thread"]);
  assert.deepEqual(host.snapshot().projects.map((project) => project.id), [v2Project.id, "other-project"]);
  await host.chooseProject("other-project");
  const id = await host.newThread();
  assert.equal(host.snapshot().threads.find((thread) => thread.id === id)?.projectId, "other-project");
});
test("Workspace matching resolves symlinks to avoid duplicate projects for the same folder", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "t3-vscode-scope-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const real = join(directory, "project"); const linked = join(directory, "linked");
  await mkdir(real); await symlink(real, linked);
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [{ ...v2Project, workspaceRoot: real }] };
  const { host } = await harness({ workspaceRoots: () => [linked] }, client); t.after(() => host.dispose());
  assert.equal(host.snapshot().projects[0]?.id, v2Project.id);
  await host.newThread();
  assert.equal(client.projectCreates, 0);
  assert.equal(client.commands.find((command) => command.type === "thread.create")?.projectId, v2Project.id);
});
test("Servers without Scratch prompt for a folder and create the project before the first send", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [], threads: [] };
  let picks = 0;
  const { host } = await harness({ pickProject: async (projects, supportsNoProject) => {
    picks += 1; assert.deepEqual(projects, []); assert.equal(supportsNoProject, false);
    return { workspaceRoot: "/tmp/chosen-folder" };
  } }, client);
  t.after(() => host.dispose());
  await host.sendMessage("hello from a folder");
  assert.equal(picks, 1);
  assert.equal(client.scratchCalls, 0);
  assert.equal(client.projectCreates, 1);
  assert.equal(host.snapshot().projects[0]?.workspaceRoot, "/tmp/chosen-folder");
  const created = client.commands.find((command) => command.type === "thread.create");
  assert.equal(created?.projectId, "workspace-project");
  assert.equal(client.commands.findLast((command) => command.type === "message.dispatch")?.threadId, created?.threadId);
});
test("Cancelling project selection leaves an empty conversation ready without creating server state", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [], threads: [] };
  const { host } = await harness({ pickProject: async () => null }, client);
  t.after(() => host.dispose());
  await assert.rejects(host.sendMessage("retain this draft"), /Choose a project or open a folder/);
  assert.equal(host.snapshot().phase, "ready");
  assert.equal(host.snapshot().activeThreadId, undefined);
  assert.equal(client.commands.length, 0);
  assert.equal(client.projectCreates, 0);
  assert.equal(client.scratchCalls, 0);
});
test("Cancelling the optional project picker preserves a projectless draft", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [], threads: [] };
  client.config = { ...client.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => null }, client); t.after(() => host.dispose());
  const draft = host.snapshot().draft;
  await host.chooseProject();
  assert.deepEqual(host.snapshot().draft, draft);
  await host.sendMessage("continue without a project");
  assert.equal(client.scratchCalls, 1);
  assert.equal(client.projectCreates, 0);
});
test("A selected existing project is reused without filtering other projects or touching Scratch", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, threads: [], projects: [...client.shell.projects, { ...v2Project, id: ProjectId.make("other-project"), title: "Other", workspaceRoot: "/tmp/other" }] };
  const { host } = await harness({}, client); t.after(() => host.dispose());
  await host.chooseProject("other-project");
  await host.sendMessage("use the selected project");
  assert.equal(client.commands.find((command) => command.type === "thread.create")?.projectId, "other-project");
  assert.equal(host.snapshot().projects.length, 2);
  assert.equal(client.projectCreates, 0);
  assert.equal(client.scratchCalls, 0);
});
test("Invalid draft modes and unavailable models do not mutate the draft or dispatch commands", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [], threads: [] };
  client.config = { providers: [{ ...provider, supportedRuntimeModes: ["approval-required", "full-access"] }] };
  const { host } = await harness({}, client); t.after(() => host.dispose());
  const draft = host.snapshot().draft;
  await assert.rejects(host.setModes(undefined, { runtimeMode: "auto", interactionMode: "plan" }), /does not support/);
  await assert.rejects(host.setModes(undefined, { runtimeMode: "full-access", interactionMode: "invented" }));
  await assert.rejects(host.setModel(undefined, { instanceId: "missing", model: "missing" }), /unavailable/);
  assert.deepEqual(host.snapshot().draft, draft);
  assert.equal(client.commands.length, 0);
});
test("An empty model catalog fails before creating Scratch, a project, or a thread", async (t) => {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [], threads: [] };
  client.config = { providers: [], scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch" };
  const { host } = await harness({ pickProject: async () => { throw new Error("No models must not prompt for a folder."); } }, client);
  t.after(() => host.dispose());
  assert.equal(host.snapshot().draft.modelSelection, null);
  await assert.rejects(host.sendMessage("no models yet"), /No available provider models/);
  assert.equal(client.commands.length, 0);
  assert.equal(client.projectCreates, 0);
  assert.equal(client.scratchCalls, 0);
});
test("Views reuse session summaries across text deltas and invalidate them for projection, shell and workspace changes", async (t) => {
  let roots: string[] = [];
  const { host, client } = await harness({ workspaceRoots: () => [...roots] });
  t.after(() => host.dispose());
  const id = v2ThreadShell.id;
  host.registerView("tab", "sidebar");
  const initial = host.snapshot().threads;
  publishText(client, id, "A", 1, { status: "running", streaming: true, completedAt: null });
  const streaming = host.snapshot("tab").threads;
  assert.notEqual(streaming, initial);
  const lists: HostStateSnapshot["threads"][] = [];
  for (const view of ["tab", "sidebar"]) host.onDidChangeState(state => lists.push(state.threads), view);
  client.threadHandlers.get(id)!({ kind: "text-delta", target: "turn-item", sequence: 2, offset: 1, chunk: "B", id: TurnItemId.make(`text-${id}`), occurredAt: v2Now });
  host.refreshAppearance();
  assert.equal(lists.length, 4);
  assert.ok(lists.every(list => list === streaming));
  const item = host.snapshot().transcript[0]?.item;
  assert.ok(item?.type === "assistant_message" && item.text === "AB");
  client.shellHandler!({ kind: "thread.updated", location: "active", sequence: 1, thread: { ...v2ThreadShell, title: "Renamed" } });
  assert.equal(host.snapshot("tab").threads[0]?.title, "Renamed");
  roots = ["/tmp/another-workspace"];
  assert.equal(host.snapshot().threads.length, 0);
  roots = [];
  assert.equal(host.snapshot().threads[0]?.title, "Renamed");
});

test("Client display settings stay live while a reconnecting view shows its retained conversation", async (t) => {
  const client = new FakeTransport();
  let broadcasting = false, discoveries = 0, release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const host = new HostState({ home: "/tmp/fake-t3-test", credentials, reconnectDelayMs: 0, broadcastMode: () => broadcasting, sendShortcut: () => broadcasting ? "mod-enter" : "enter",
    discover: async () => { if (++discoveries > 1) await gate; return { ok: true, server }; } }, client);
  t.after(() => { release(); return host.dispose(); });
  await host.start();
  client.connected = false;
  client.onClose?.();
  await waitFor(host, (state) => state.reconnecting === true);
  // Turning broadcast mode on mid-reconnect must mask at once, not when recovery ends.
  broadcasting = true; host.refreshAppearance();
  const during = host.snapshot();
  assert.equal(during.reconnecting, true);
  assert.equal(during.broadcastMode, true);
  assert.equal(during.sendShortcut, "mod-enter");
  release();
});
test("Automatic recovery keeps the conversation visible through two failures, then restores the live view", async (t) => {
  const client = new FakeTransport(), logs: string[] = [];
  let discoveries = 0;
  const log = (line: string | Error) => { logs.push(String(line)); };
  const host = new HostState({ home: "/tmp/fake-t3-test", credentials, reconnectDelayMs: 0, log: { info: log, warn: log, error: log },
    discover: async () => {
      discoveries++;
      if (discoveries === 2) throw new Error("ws://localhost/?wsTicket=private-data");
      if (discoveries === 3) return { ok: false, reason: "Offline" };
      return { ok: true, server };
    } }, client);
  t.after(() => host.dispose());
  await host.start();
  publishText(client, v2ThreadShell.id, "private-data");
  const before = host.snapshot(), during: HostStateSnapshot[] = [];
  const ready = waitFor(host, state => {
    if (state.reconnecting || state.phase !== "ready") during.push(state);
    return discoveries === 4 && state.phase === "ready" && !state.reconnecting;
  });
  client.connected = false;
  client.onClose?.();
  await ready;
  await host.selectThread(v2ThreadShell.id); // Drain recovery, including the task subscription after ready.
  assert.ok(during.length >= 3);
  for (const state of during) {
    assert.equal(state.phase, "ready");
    assert.equal(state.reconnecting, true);
    assert.equal(state.activeThreadId, before.activeThreadId);
    assert.deepEqual(state.transcript, before.transcript);
    assert.deepEqual(state.threads, before.threads);
  }
  assert.deepEqual(host.snapshot().transcript, before.transcript);
  assert.ok(logs.some(line => line.includes("3/3 succeeded")));
  assert.ok(!logs.join(" ").includes("private-data"));
});

test("Only an exhausted automatic reconnect switches the ready view to setup", async (t) => {
  const client = new FakeTransport();
  let discoveries = 0;
  const host = new HostState({ home: "/tmp/fake-t3-test", credentials, reconnectDelayMs: 0,
    discover: async () => ++discoveries === 1 ? { ok: true, server } : { ok: false, reason: "Offline" } }, client);
  t.after(() => host.dispose());
  await host.start();
  const failed = waitFor(host, state => state.phase === "no-server");
  client.connected = false;
  client.onClose?.();
  await failed;
  assert.equal(discoveries, 4);
  assert.equal(host.snapshot().reconnecting, undefined);
});

test("Automatic reconnect recreates shell and thread subscriptions", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const ready = waitFor(host, (state) => state.phase === "ready" && client.connections === 2);
  client.connected = false; client.onClose?.(); await ready;
  assert.equal(client.shellStarts, 2); assert.ok(client.threadStops >= 1);
});
test("Regenerate title is offered only by capable servers and reports T3's in-flight marker", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  assert.equal(host.snapshot().threads[0]!.canRegenerateTitle, undefined);
  await assert.rejects(host.threadAction(v2ThreadShell.id, "regenerate-title"), /cannot regenerate titles/);
  assert.equal(client.commands.some((command) => command.type === "thread.metadata.update"), false);
  client.config = { ...client.config, environment: { capabilities: { threadTitleRegeneration: true } } as NonNullable<typeof client.config.environment> };
  assert.equal(host.snapshot().threads[0]!.canRegenerateTitle, true);
  await host.threadAction(v2ThreadShell.id, "regenerate-title");
  assert.deepEqual(client.commands.filter((command) => command.type === "thread.metadata.update").map((command) => ({ threadId: command.threadId, regenerateTitle: command.regenerateTitle, title: command.title })), [{ threadId: v2ThreadShell.id, regenerateTitle: true, title: undefined }]);
  client.shellHandler?.({ kind: "thread.updated", sequence: 1, location: "active", thread: { ...v2ThreadShell, titleRegeneration: { requestId: CommandId.make("request"), startedAt: v2Now } } });
  assert.equal(host.snapshot().threads[0]!.titleRegenerating, true);
  await host.threadAction(v2ThreadShell.id, "stop-title-regeneration");
  assert.equal(client.commands.findLast((command) => command.type === "thread.metadata.update")?.regenerateTitle, false);
  client.shellHandler?.({ kind: "thread.updated", sequence: 2, location: "active", thread: { ...v2ThreadShell, title: "Generated title", titleRegeneration: null } });
  assert.deepEqual([host.snapshot().threads[0]!.title, host.snapshot().threads[0]!.titleRegenerating], ["Generated title", undefined]);
  client.shellHandler?.({ kind: "thread.updated", sequence: 3, location: "active", thread: { ...v2ThreadShell, creationSource: "provider", lineage: { ...v2ThreadShell.lineage, relationshipToParent: "subagent" } } });
  assert.equal(host.snapshot().threads.find((thread) => thread.id === v2ThreadShell.id)?.canRegenerateTitle, undefined);
  await assert.rejects(host.threadAction(v2ThreadShell.id, "regenerate-title"), /controlled by its provider/);
});

test("Direct thread.updated shell deltas update the shared list", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  client.shellHandler?.({ kind: "thread.updated", sequence: 1, location: "active", thread: { ...v2ThreadShell, title: "Updated elsewhere" } });
  assert.equal(host.snapshot().threads[0]?.title, "Updated elsewhere");
});
test("Stream projection retains rich items and rejects duplicate or stale sequences", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const handler = client.threadHandlers.get(v2ThreadShell.id)!;
  const event = (sequence: number, text: string): OrchestrationV2ThreadStreamItem => ({ kind: "event", sequence, event: { id: EventId.make(`event-${sequence}`), type: "turn-item.updated", threadId: v2ThreadShell.id, occurredAt: v2Now, payload: message("assistant", text) } as Extract<OrchestrationV2ThreadStreamItem, { kind: "event" }>["event"] });
  handler(event(2, "new content")); handler(event(1, "stale"));
  const item = host.snapshot().transcript[0]?.item;
  assert.ok(item?.type === "assistant_message"); assert.equal(item.text, "new content");
  assert.equal(typeof item.updatedAt, "string");
});
test("Text deltas extend streaming text; a mismatch resubscribes, and after two the thread streams full events", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const id = v2ThreadShell.id;
  publishText(client, id, "Hel", 1, { status: "running", streaming: true, completedAt: null });
  const delta = (sequence: number, offset: number, chunk: string): OrchestrationV2ThreadStreamItem => ({ kind: "text-delta", sequence, target: "turn-item", id: TurnItemId.make(`text-${id}`), offset, chunk, occurredAt: v2Now });
  client.threadHandlers.get(id)!(delta(2, 3, "lo"));
  const item = host.snapshot().transcript[0]?.item;
  assert.ok(item?.type === "assistant_message"); assert.equal(item.text, "Hello");
  assert.deepEqual(client.threadTextDeltas, [true]);
  for (let round = 0; round < 2; round += 1) {
    const handler = client.threadHandlers.get(id)!;
    handler(delta(10 + round, 99, "gap"));
    handler(delta(20 + round, 3, "late")); // The replaced stream's later items are dropped.
    await host.selectThread(id);
  }
  assert.deepEqual(client.threadTextDeltas, [true, true, false]);
  assert.equal(client.threadStops, 2);
  const shown = host.snapshot().transcript[0]?.item;
  assert.ok(shown?.type === "assistant_message"); assert.equal(shown.text, "Hel");
  // The full-event replacement failing too is not kept as live: selecting the conversation opens another stream.
  client.threadFailures.at(-1)!();
  await host.selectThread(id);
  assert.equal(client.threadTextDeltas.length, 4);
});
test("A thread stream that fails after opening reopens once with full events, keeps the transcript, and reselecting retries after that", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const id = v2ThreadShell.id;
  publishText(client, id, "Shown", 1);
  client.threadFailures.at(-1)!();
  await host.selectThread(id);
  assert.deepEqual(client.threadTextDeltas, [true, false]);
  const shown = host.snapshot().transcript[0]?.item;
  assert.ok(shown?.type === "assistant_message"); assert.equal(shown.text, "Shown");
  client.threadFailures.at(-1)!();
  await host.selectThread(id);
  assert.equal(client.threadStarts, 3, "selecting the conversation again opens a new stream once the retry is used up");
  assert.equal(host.snapshot().transcript[0]?.item.type, "assistant_message");
  assert.equal(client.promptSuggestionsOpen, 1, "the replaced state's suggestion subscription is stopped");
  await host.dispose();
  assert.equal(client.promptSuggestionsOpen, 0);
});
test("Full detail requested before a same-revision snapshot still fills the trimmed row", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const id = v2ThreadShell.id;
  const trimmed = { ...message("thought", "Checking the config…"), type: "reasoning", textOmitted: true } as unknown as OrchestrationV2TurnItem;
  // A full item omits the marker; since T3 0.1.17 the schema refuses an explicit `undefined`, as JSON never carries one.
  const { textOmitted: _omitted, ...rest } = trimmed as OrchestrationV2TurnItem & { textOmitted?: true };
  const full = { ...rest, text: "Checking the config in full" } as unknown as OrchestrationV2TurnItem;
  const publish = () => client.threadHandlers.get(id)!({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, turnItems: [{ ...trimmed }], visibleTurnItems: [projected({ ...trimmed }, 0)] } });
  publish();
  let answer!: (value: { item: OrchestrationV2TurnItem }) => void;
  client.getTurnItem = (() => new Promise((resolve) => { answer = resolve; })) as never;
  const loading = host.loadItemDetail(id, id, "thought");
  publish(); // A resubscribe delivers the same revision as new objects while the request is in flight.
  answer({ item: full }); await loading;
  const row = host.snapshot().transcript[0]!;
  assert.ok(row.item.type === "reasoning"); assert.equal(row.item.text, "Checking the config in full"); assert.equal(row.needsDetail, false);
  // A stream retry that replaces the thread's state while the request is in flight does not drop the detail either.
  publish();
  const reloading = host.loadItemDetail(id, id, "thought");
  client.threadFailures.at(-1)!(); await host.selectThread(id); client.threadFailures.at(-1)!(); await host.selectThread(id); publish();
  answer({ item: full }); await reloading;
  const again = host.snapshot().transcript[0]!;
  assert.ok(again.item.type === "reasoning"); assert.equal(again.item.text, "Checking the config in full");
});
test("An answered question is read whole from its machine, and its pictures belong to it", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const id = v2ThreadShell.id, picture = { type: "image", id: "answer-file", name: "gate.png", mimeType: "image/png", sizeBytes: 9 };
  const { text: _text, ...base } = message("question", "") as OrchestrationV2TurnItem & { text: string };
  const item = { ...base, type: "user_input_request", requestId: "ask", questions: [{ id: "tree", header: "Tree", question: "Which tree?", options: [], context: [{ type: "markdown", markdown: "![plan](/tmp/plan.png)" }] }],
    questionAnswer: { requestId: "ask", answers: { tree: "Oak" }, attachmentsByQuestionId: { tree: [picture] } } } as unknown as OrchestrationV2TurnItem;
  const source = { sourceThreadId: id, itemId: "question" }, made: unknown[] = [];
  client.createAssetUrl = (async (resource: unknown) => { made.push(resource); return { url: "http://127.0.0.1/x", expiresAt: Date.now() + 60_000 }; }) as never;
  await assert.rejects(host.chatAsset(id, source, { kind: "attachment", attachmentId: "answer-file" }), /does not belong/, "unknown before it is opened");
  client.getTurnItem = (async () => ({ item })) as never;
  const whole = await host.answeredQuestion(id, source); assert.ok(whole.type === "user_input_request" && whole.questions[0]?.context?.length === 1);
  await host.chatAsset(id, source, { kind: "attachment", attachmentId: "answer-file" }); assert.equal((made[0] as { attachmentId: string }).attachmentId, "answer-file");
  await host.chatAsset(id, { sourceThreadId: id, itemId: "ask" }, { kind: "media", path: "/tmp/plan.png" }); assert.equal((made[1] as { path: string }).path, "/tmp/plan.png");
  await assert.rejects(host.chatAsset(id, source, { kind: "attachment", attachmentId: "another" }), /does not belong/);
  await assert.rejects(host.answeredQuestion(id, { sourceThreadId: "elsewhere", itemId: "question" }), /another session/);
  client.getTurnItem = (async () => ({ item: null })) as never; await assert.rejects(host.answeredQuestion(id, source), /not on its machine/);
});
test("What one session opened gives its pictures to that session only", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); host.registerView("other"); await host.selectThread("second", "other"); await host.selectThread("first"); publishText(client, "first", "Here", 1);
  const row = (await client.getThreadProjection("first")).visibleTurnItems[0]!, source = { sourceThreadId: "first", itemId: "asked" }, picture = { kind: "attachment", attachmentId: "file" } as const;
  const projection = await client.getThreadProjection("second"); client.threadHandlers.get("second")!({ kind: "snapshot", snapshotSequence: 9, projection: { ...projection, visibleTurnItems: [{ ...row, sourceItemId: "elsewhere" as never }] } });
  client.getTurnItem = (async () => ({ item: { ...row.item, id: "asked", type: "user_input_request", requestId: "ask", questions: [], questionAnswer: { requestId: "ask", answers: {}, attachmentsByQuestionId: { tree: [{ type: "image", id: "file", name: "a.png", mimeType: "image/png", sizeBytes: 1 }] } } } })) as never;
  client.createAssetUrl = (async () => ({ url: "http://127.0.0.1/x", expiresAt: Date.now() + 60_000 })) as never;
  await host.answeredQuestion("first", source); await host.chatAsset("first", source, picture); await assert.rejects(host.chatAsset("second", source, picture, "other"), /no longer available/);
  await host.answeredQuestion("second", source); await host.chatAsset("second", source, picture, "other");
});
test("A switched-away thread cannot overwrite the current view through a late callback", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const oldHandler = client.threadHandlers.get(v2ThreadShell.id)!;
  const id = await host.newThread();
  oldHandler({ kind: "snapshot", snapshotSequence: 99, projection: { ...v2Projection, turnItems: [message("late", "old conversation")] } });
  assert.equal(host.snapshot().activeThreadId, id); assert.equal(host.snapshot().transcript.length, 0);
});
test("Model selection rejects unavailable providers before sending a command", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  await assert.rejects(host.setModel(v2ThreadShell.id, { instanceId: "missing", model: "invented" }), /unavailable/);
  assert.equal(client.commands.length, 0);
});

test("Archiving keeps a thread discoverable and restorable outside the active shell", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const id = host.snapshot().activeThreadId!;
  await host.threadAction(id, "archive");
  assert.equal(client.shell.threads.length, 0);
  assert.equal(host.snapshot().threads.find((thread) => thread.id === id)?.archived, true);
  await assert.rejects(host.sendMessage("should not send", id), /Restore this thread/);
  const fetches = client.archiveFetches;
  await host.reconnect();
  assert.equal(client.archiveFetches, fetches + 1, "Reconnecting refetches the archive");
  assert.equal(host.snapshot().activeThreadId, id);
  await host.threadAction(id, "unarchive");
  assert.equal(host.snapshot().threads.find((thread) => thread.id === id)?.archived, false);
  await host.sendMessage("restored", id);
  assert.equal(client.commands.findLast((command) => command.type === "message.dispatch")?.threadId, id);
});

test("Archive-located shell deltas update the archive and reject stale deltas", async (t) => {
  const client = new FakeTransport();
  const archived = { ...v2ThreadShell, id: ThreadId.make("archived"), archivedAt: v2Now };
  client.archive = { ...client.archive, threads: [archived] };
  const { host } = await harness({}, client); t.after(() => host.dispose());
  await host.loadArchive();
  assert.equal(host.snapshot().threads.length, 2);
  client.shellHandler?.({ kind: "thread.updated", sequence: 5, location: "archive", thread: { ...archived, title: "Renamed in T3" } });
  client.shellHandler?.({ kind: "thread.updated", sequence: 4, location: "archive", thread: { ...archived, title: "Stale" } });
  assert.equal(host.snapshot().threads.find((thread) => thread.id === archived.id)?.title, "Renamed in T3");
  client.shellHandler?.({ kind: "thread.removed", sequence: 6, location: "archive", threadId: archived.id });
  assert.equal(host.snapshot().threads.length, 1);
});

test("A thread archived by another client refetches the archive, and restoring it leaves the archive", async (t) => {
  const client = new FakeTransport();
  const { host } = await harness({ archiveRefreshDelayMs: 0 }, client); t.after(() => host.dispose());
  await host.loadArchive();
  const id = v2ThreadShell.id; const fetches = client.archiveFetches;
  client.archive = { ...client.archive, threads: [{ ...v2ThreadShell, archivedAt: v2Now }] };
  // Current servers only remove the row from the active shell; the archive is re-queried.
  client.shellHandler?.({ kind: "thread.removed", sequence: 50, location: "active", threadId: id });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(client.archiveFetches, fetches + 1);
  assert.equal(host.snapshot().threads.find((thread) => thread.id === id)?.archived, true);
  client.shellHandler?.({ kind: "thread.updated", sequence: 51, location: "active", thread: v2ThreadShell });
  assert.equal(host.snapshot().threads.filter((thread) => thread.id === id).length, 1);
  assert.equal(host.snapshot().threads.find((thread) => thread.id === id)?.archived, false);
});

const projected = (item: OrchestrationV2TurnItem, position: number): OrchestrationV2ProjectedTurnItem => ({
  item, position, sourceItemId: item.id, sourceThreadId: item.threadId, visibility: "local",
});
test("An older history response preserves newer live text while the page is in flight", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const handler = client.threadHandlers.get(v2ThreadShell.id)!;
  const recent = message("recent", "streaming text", 1);
  handler({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, turnItems: [recent], visibleTurnItems: [projected(recent, 0)] }, historyCursor: "older-page", hasMoreHistory: true });
  let finish!: (page: Awaited<ReturnType<HostTransport["getHistory"]>>) => void;
  client.getHistory = async () => new Promise((resolve) => { finish = resolve; });
  const loading = host.loadHistory(v2ThreadShell.id);
  assert.equal(host.snapshot().history.loading, true);
  handler({ kind: "event", sequence: 2, event: { id: EventId.make("newer"), type: "turn-item.updated", threadId: v2ThreadShell.id, occurredAt: v2Now, payload: message("recent", "final live text", 1) } });
  finish({ snapshotSequence: 1, items: [projected(message("old", "earlier message"), 0), projected(recent, 1)], nextCursor: null, hasMoreHistory: false });
  await loading;
  assert.deepEqual(host.snapshot().transcript.map(({ item }) => item.type === "assistant_message" ? item.text : null), ["earlier message", "final live text"]);
  assert.equal(host.snapshot().history.hasMore, false);
  assert.equal(host.snapshot().history.loading, false);
});

test("Loaded history survives a reconnect and unchanged transcript rows keep their identity", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const recent = message("recent", "latest window", 1);
  client.threadHandlers.get(v2ThreadShell.id)!({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, turnItems: [recent], visibleTurnItems: [projected(recent, 0)] }, historyCursor: "older-page", hasMoreHistory: true });
  client.getHistory = async () => ({ snapshotSequence: 1, items: [projected(message("old", "earlier message"), 0)], nextCursor: "oldest-page", hasMoreHistory: true });
  await host.loadHistory(v2ThreadShell.id);
  const before = host.snapshot().transcript;
  assert.deepEqual(before.map((row) => row.sourceItemId), ["old", "recent"]);
  assert.equal(host.snapshot().transcript[0], before[0]);
  const ready = waitFor(host, (state) => state.phase === "ready" && client.connections === 2 && state.transcript.length > 0);
  client.connected = false; client.onClose?.(); await ready;
  assert.deepEqual(host.snapshot().transcript.map((row) => row.sourceItemId), ["old", "recent"]);
  assert.equal(host.snapshot().history.hasMore, true);
  let cursor: string | undefined;
  client.getHistory = async (_id, next) => { cursor = next; return { snapshotSequence: 1, items: [], nextCursor: null, hasMoreHistory: false }; };
  await host.loadHistory(v2ThreadShell.id);
  assert.equal(cursor, "oldest-page");
});

test("Approvals validate pending and resumable state before dispatching a response", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const handler = client.threadHandlers.get(v2ThreadShell.id)!;
  const request: OrchestrationV2RuntimeRequest = { id: RuntimeRequestId.make("approval"), nodeId: NodeId.make("node"), providerTurnId: null, nativeRequestRef: null, kind: "command", status: "pending", responseCapability: { type: "live", providerSessionId: ProviderSessionId.make("session") }, createdAt: v2Now, resolvedAt: null };
  handler({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, runtimeRequests: [request] } });
  assert.equal(host.snapshot().pending.approvals[0]?.responseCapability, "live");
  await host.respondToRequest({ threadId: v2ThreadShell.id, requestId: request.id, decision: "accept" });
  assert.equal(client.commands.findLast((command) => command.type === "runtime-request.respond")?.decision, "accept");
  handler({ kind: "snapshot", snapshotSequence: 2, projection: { ...v2Projection, runtimeRequests: [{ ...request, responseCapability: { type: "not_resumable", reason: "Provider ended" } }] } });
  await assert.rejects(host.respondToRequest({ threadId: v2ThreadShell.id, requestId: request.id, decision: "accept" }), /provider process has ended/i);
  handler({ kind: "snapshot", snapshotSequence: 3, projection: { ...v2Projection, runtimeRequests: [{ ...request, status: "resolved" }] } });
  assert.equal(host.snapshot().pending.approvals.length, 0);
  await assert.rejects(host.respondToRequest({ threadId: v2ThreadShell.id, requestId: request.id, decision: "accept" }), /no longer pending/);
});


test("Archive initialization is nonblocking, deduplicated and recoverable without message history", async (t) => {
  const client = new FakeTransport();
  let release!: () => void; let requests = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  client.snapshotArchive = async () => { requests++; await gate; throw new Error("Archive unavailable"); };
  const { host } = await harness({}, client); t.after(() => host.dispose());
  assert.equal(host.snapshot().phase, "ready"); assert.equal(host.snapshot().archiveLoading, true);
  const sameRequest = host.loadArchive(); assert.equal(requests, 1);
  const subscriptions = client.threadStarts;
  release(); await assert.rejects(sameRequest, /Archive unavailable/);
  assert.equal(host.snapshot().phase, "ready"); assert.equal(host.snapshot().archiveLoading, false);
  assert.match(host.snapshot().archiveError!, /Archive unavailable/);
  client.snapshotArchive = async () => client.archive;
  await host.loadArchive();
  assert.equal(host.snapshot().archiveLoaded, true); assert.equal(host.snapshot().archiveError, undefined);
  assert.equal(client.threadStarts, subscriptions, "Loading summaries must not load archived message projections");
});

test("A stale archive request cannot overwrite the reconnected snapshot", async (t) => {
  const client = new FakeTransport();
  let release!: (value: typeof client.archive) => void;
  client.snapshotArchive = () => new Promise(resolve => { release = resolve; });
  const { host } = await harness({}, client); t.after(() => host.dispose());
  const stale = host.loadArchive();
  client.snapshotArchive = async () => client.archive;
  await host.reconnect(); await host.loadArchive();
  release({ ...client.archive, threads: [{ ...v2ThreadShell, id: ThreadId.make("stale-archive"), archivedAt: v2Now }] });
  await stale;
  assert.equal(host.snapshot().threads.some(thread => thread.id === "stale-archive"), false);
  assert.equal(host.snapshot().archiveLoaded, true);
});
test("Algorithms are drawn as the machine of the conversation is set", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose()); const settings = client.config!.settings!;
  assert.equal(host.snapshot().pseudocode, undefined);
  client.config = { ...client.config!, settings: { ...settings, pseudocodeEnabled: true } }; assert.equal(host.snapshot().pseudocode, true);
});
test("Figures are drawn only where the machine has the setting, which an older server leaves out", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose()); const settings = client.config!.settings!, environment = client.config!.environment;
  const set = (has: boolean, on: boolean) => { client.config = { ...client.config!, environment: { ...environment, capabilities: { ...environment?.capabilities, ...(has ? { sessionUpdates: true } : {}) } }, settings: { ...settings, figuresAndUpdatesEnabled: on } } as typeof client.config; return host.snapshot().figures; };
  assert.deepEqual([set(true, true), set(true, false), set(false, true)], [true, undefined, undefined]);
});
test("Pasted keys are stored on a T3 0.1.17 server under the conversation, or one stable id for a new chat", async (t) => {
  const { host, client } = await harness(); t.after(() => host.dispose());
  const stored: Array<[string, string, string | undefined]> = [];
  const storePastedSecret = async (threadId: string, value: string, environmentId?: string) => { stored.push([threadId, value, environmentId]); return "/secrets/files/0"; };
  Object.assign(client, { storePastedSecret });
  assert.equal(host.snapshot().pastedSecretFiles, undefined);
  await assert.rejects(host.storePastedSecret("sk-value"), /Update T3 Code/);
  client.config = { ...client.config, pastedSecretFiles: true };
  assert.equal(host.snapshot().pastedSecretFiles, true);
  assert.deepEqual(await host.storePastedSecret("sk-value"), { file: "/secrets/files/0" });
  assert.equal(stored.at(-1)?.[0], host.snapshot().activeThreadId);
  host.registerView("new-chat");
  await host.storePastedSecret("one", "new-chat"); await host.storePastedSecret("two", "new-chat");
  const [first, second] = stored.slice(-2);
  assert.ok(first![0] && first![0] !== host.snapshot().activeThreadId); assert.equal(first![0], second![0]);
  assert.equal(stored.length, 3); assert.equal(stored.some(([, value]) => value === "sk-value"), true);
  // A closed tab leaves no id behind: a tab reopened under the same id starts fresh.
  await host.removeView("new-chat");
  host.registerView("new-chat");
  await host.storePastedSecret("three", "new-chat");
  assert.notEqual(stored.at(-1)![0], first![0]);
  // Once its first message makes a conversation, the next new chat gets its own id too.
  const launching = new FakeTransport();
  launching.config = { ...launching.config, scratchWorkspaceRoot: "/tmp/fake-t3-test/scratch", pastedSecretFiles: true };
  Object.assign(launching, { storePastedSecret });
  const { host: noProject } = await harness({ pickProject: async () => ({ noProject: true }) }, launching);
  t.after(() => noProject.dispose());
  await noProject.chooseProject();
  assert.equal(await noProject.startNewChat(), undefined);
  await noProject.storePastedSecret("four");
  const sentChat = stored.at(-1)![0];
  await noProject.sendMessage("first");
  assert.equal(await noProject.startNewChat(), undefined);
  await noProject.storePastedSecret("five");
  assert.notEqual(stored.at(-1)![0], sentChat);
});
