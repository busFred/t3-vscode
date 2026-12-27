import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId, NodeId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type OrchestrationV2Subagent, type OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { viewsHarness, publishText } from "./testing/fakeTransport.js";
import { SIDEBAR_VIEW_ID } from "./hostState.js";
import { v2Now, v2Projection } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import * as DateTime from "effect/DateTime";

test("Subagent lineage remains scoped and native children are read-only while app-owned children can receive messages", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("editor");
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry, lineage: { ...entry.lineage, parentThreadId: ThreadId.make("first"), relationshipToParent: "subagent" as const }, creationSource: "provider" as const, activityRunStatus: "running" as const } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  await host.selectThread("second", "editor");
  const child = host.snapshot("editor").threads.find((entry) => entry.id === "second")!;
  assert.equal(child.parentThreadId, "first"); assert.equal(child.providerNativeSubagent, true); assert.equal(child.activityRunStatus, "running");
  const sidebarId = host.snapshot().activeThreadId;
  await assert.rejects(host.sendMessage("Cannot send to native child", "second", "editor"), /controlled by its provider/);
  await host.selectThread("first", "editor"); assert.equal(host.snapshot().activeThreadId, sidebarId);
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry, creationSource: "mcp" as const } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  await host.selectThread("second", "editor"); await host.sendMessage("App-owned follow-up", "second", "editor");
  assert.ok(client.commands.some((command) => command.type === "message.dispatch" && command.threadId === "second"));
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry, lineage: { ...entry.lineage, parentThreadId: ThreadId.make("outside-thread") } } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  assert.equal(host.snapshot("editor").threads.find((entry) => entry.id === "second")!.parentThreadId, null);
});

test("A parent thread reads as waiting on subagents while its delegated child is still running, and stops once the child settles", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry, lineage: { ...entry.lineage, parentThreadId: ThreadId.make("first"), relationshipToParent: "subagent" as const }, creationSource: "provider" as const, activityRunStatus: "running" as const } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  const parent = host.snapshot().threads.find((entry) => entry.id === "first")!;
  assert.equal(parent.waitingOnSubagents, true, "an idle parent must still read as working while its delegated child runs");
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry, activityRunStatus: null, status: "completed" as const } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  const settledParent = host.snapshot().threads.find((entry) => entry.id === "first")!;
  assert.equal(settledParent.waitingOnSubagents, undefined, "once the child settles the parent must stop reading as working");
});

test("A parent reads as waiting when the server's background roster holds completion, even though its own run and its child thread have both settled", async (t) => {
  // #13625-style scenario: the delegated child's own thread record settles after its first run,
  // so the descendant-scan fallback finds nothing, but the server's pendingBackgroundTasks roster
  // still names a subagent task — that roster is the primary signal.
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "first" ? { ...entry, status: "completed" as const, activityRunStatus: null, pendingBackgroundTasks: [{ taskId: "task-1", kind: "subagent" as const, childThreadId: ThreadId.make("second"), description: "Investigate flaky test" }] } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  const parent = host.snapshot().threads.find((entry) => entry.id === "first")!;
  assert.deepEqual(parent.backgroundWork, { subagents: 1, monitors: 0, tasks: 0, commands: 0, holdsCompletion: true, startedAt: null,
    // The roster itself travels with the counts, so the chat can name what it is waiting on.
    items: [{ kind: "subagent", label: "Investigate flaky test", threadId: "second" }] });
  assert.equal(parent.waitingOnSubagents, undefined, "the descendant-scan fallback found nothing; the roster is a separate signal");
});

test("A command left running in the background roster does not hold the thread's completion", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "first" ? { ...entry, status: "completed" as const, activityRunStatus: null, pendingBackgroundTasks: [{ taskId: "task-1", kind: "command" as const, description: "dev server" }] } : entry) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  const parent = host.snapshot().threads.find((entry) => entry.id === "first")!;
  assert.equal(parent.backgroundWork?.holdsCompletion, false, "a long-lived command the agent left running must not hold the thread as waiting");
});

test("A parent's own transcript still showing a running subagent turn item is a fallback waiting signal for servers without a roster", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  await host.selectThread("first");
  const item: Extract<OrchestrationV2TurnItem, { type: "subagent" }> = { id: TurnItemId.make("subagent-1"), threadId: ThreadId.make("first"), type: "subagent", title: "Investigate flaky test",
    subagentId: NodeId.make("subagent-node-1"), origin: "app_owned", driver: "acp" as Extract<OrchestrationV2TurnItem, { type: "subagent" }>["driver"], providerInstanceId: ProviderInstanceId.make("codex"),
    childThreadId: ThreadId.make("second"), prompt: "Investigate flaky test", progress: undefined, result: null, status: "running", ordinal: 0, runId: null, nodeId: null,
    providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now };
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 1,
    projection: { ...v2Projection, thread: { ...v2Projection.thread, id: ThreadId.make("first") }, turnItems: [item],
      visibleTurnItems: [{ sourceThreadId: ThreadId.make("first"), sourceItemId: item.id, position: 0, visibility: "local", item }] } });
  const parent = host.snapshot().threads.find((entry) => entry.id === "first")!;
  assert.equal(parent.waitingOnSubagents, true, "a running subagent turn item in the thread's own transcript must read as waiting");
});

test("Remote parent task rows are discovered on expansion, update status and disappear when removed upstream", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  await host.watchSessions(["first"]);
  const remoteChild = { environmentId: EnvironmentId.make("studio"), threadId: ThreadId.make("remote-child"), label: "Studio" };
  const item: Extract<OrchestrationV2TurnItem, { type: "subagent" }> = {
    id: TurnItemId.make("remote-item"), threadId: ThreadId.make("first"), type: "subagent", title: "Investigate remotely",
    subagentId: NodeId.make("remote-task"), origin: "app_owned", driver: ProviderDriverKind.make("codex"), providerInstanceId: ProviderInstanceId.make("codex"),
    childThreadId: null, remoteChild, prompt: "Investigate", result: null, status: "running", ordinal: 0, runId: null, nodeId: null,
    providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now,
  };
  const publish = (items: ReadonlyArray<OrchestrationV2TurnItem>) => client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 1,
    projection: { ...v2Projection, thread: { ...v2Projection.thread, id: ThreadId.make("first") }, subagents: items.filter((item): item is Extract<OrchestrationV2TurnItem, { type: "subagent" }> => item.type === "subagent").map(item => ({
        ...item, id: item.subagentId, parentNodeId: NodeId.make("parent-node"), createdBy: "system", nativeTaskRef: null, model: null,
      } as OrchestrationV2Subagent)), turnItems: [item],
      visibleTurnItems: items.map(item => ({ sourceThreadId: ThreadId.make("first"), sourceItemId: item.id, position: 0, visibility: "local" as const, item })) } });
  const roster = (running: boolean) => {
    client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
      threads: client.shell.threads.map(thread => thread.id === "first" ? { ...thread,
        pendingBackgroundTasks: running ? [{ taskId: "remote-task", kind: "subagent" as const, description: "Investigate remotely" }] : [] } : thread) };
    client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  };
  roster(true);
  publish([item]);
  assert.equal(host.snapshot().threads.find(thread => thread.id === "first")!.backgroundWork?.subagents, 1);
  const rows = () => host.snapshot().threads.find(thread => thread.id === "first")!.remoteSubagents!;
  assert.equal(rows().length, 1);
  assert.equal(rows()[0]!.status, "running");
  assert.equal(rows()[0]!.environmentId, "studio");
  assert.equal(rows()[0]!.threadId, "remote-child");
  assert.equal(rows()[0]!.label, "Studio");
  publish([{ ...item, status: "completed", completedAt: v2Now }]);
  roster(false);
  assert.equal(host.snapshot().threads.find(thread => thread.id === "first")!.backgroundWork, undefined, "completed delegated work leaves the pending roster");
  assert.equal(rows()[0]!.status, "completed", "completed rows remain reachable while the projection retains them");
  publish([]);
  assert.equal(rows().length, 0);
});

test("A paired remote task reflects the owning child's live shell status without duplication", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  Object.assign(client, { threadEnvironment: (id: string) => id === "second" ? { environmentId: "studio", label: "Studio" } : undefined });
  await host.selectThread("first");
  const agent: OrchestrationV2Subagent = { id: NodeId.make("remote-task"), threadId: ThreadId.make("first"), runId: null,
    parentNodeId: NodeId.make("node"), origin: "app_owned", createdBy: "system", driver: ProviderDriverKind.make("codex"), providerInstanceId: ProviderInstanceId.make("codex"),
    providerThreadId: null, childThreadId: null, nativeTaskRef: null, remoteChild: { environmentId: EnvironmentId.make("studio"), threadId: ThreadId.make("second"), label: "Studio" },
    prompt: "Investigate", title: "Remote task", model: null, status: "running", result: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now };
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 1,
    projection: { ...v2Projection, thread: { ...v2Projection.thread, id: ThreadId.make("first") }, subagents: [agent] } });
  const { sessionTree } = await import("../shared/sessionTree.js");
  for (const status of ["running", "failed"] as const) {
    client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
      threads: client.shell.threads.map(thread => thread.id === "second" ? { ...thread, status, activityRunStatus: status === "running" ? "running" as const : null } : thread) };
    client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
    const tree = sessionTree(host.snapshot().threads);
    const children = tree.find(node => node.thread.id === "first")!.children;
    assert.equal(children.length, 1);
    assert.equal(children[0]!.thread.id, "second");
    assert.equal(children[0]!.thread.activityRunStatus, status === "running" ? "running" : null);
    assert.equal(children[0]!.thread.status, status);
    assert.equal(children[0]!.thread.subagentOutcome, status === "failed" ? "failed" : undefined);
    assert.equal(children[0]!.thread.readOnlyHint, undefined);
  }
});

test("A child's approval is answerable from its parent, and a child's question is not", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const asChild = (entry: typeof client.shell.threads[number], request: { id: string; kind: string }) => ({ ...entry,
    lineage: { ...entry.lineage, parentThreadId: ThreadId.make("first"), relationshipToParent: "subagent" as const },
    pendingRuntimeRequest: { id: request.id, kind: request.kind, createdAt: DateTime.makeUnsafe(Date.now()) } });
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
    threads: client.shell.threads.map((entry) => entry.id === "second" ? asChild(entry, { id: "req-1", kind: "permission" }) : entry) as never };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  await host.selectThread("first");
  assert.deepEqual(host.snapshot().childRequests?.map((row) => [row.threadId, row.requestId, row.kind]), [["second", "req-1", "permission"]],
    "the parent surfaces the child's approval");

  // A question belongs to the child, which is where its answer panel lives.
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
    threads: client.shell.threads.map((entry) => entry.id === "second" ? asChild(entry, { id: "req-2", kind: "user_input" }) : entry) as never };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  assert.equal(host.snapshot().childRequests, undefined, "a child's question stays with the child");
});

test("Neither an auth refresh nor a dynamic tool call is offered as a child approval", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  for (const kind of ["auth_refresh", "dynamic_tool_call"]) {
    client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
      threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry,
        lineage: { ...entry.lineage, parentThreadId: ThreadId.make("first"), relationshipToParent: "subagent" as const },
        pendingRuntimeRequest: { id: `req-${kind}`, kind, createdAt: DateTime.makeUnsafe(Date.now()) } } : entry) as never };
    client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
    await host.selectThread("first");
    assert.equal(host.snapshot().childRequests, undefined, `${kind} is not an approval`);
  }
});

test("A sessions-only view is built without a transcript, and opens no suggestion stream", async (t) => {
  // The production wiring marks the Sessions sidebar this way (src/extension.ts): nothing under
  // SidebarView reads a transcript, so building and pushing one there is pure cost.
  const { host, client } = await viewsHarness({ rendersTranscript: (viewId) => viewId !== SIDEBAR_VIEW_ID });
  t.after(() => host.dispose());
  host.registerView("chat-tab");
  await host.selectThread("first", SIDEBAR_VIEW_ID);
  await host.selectThread("first", "chat-tab");
  publishText(client, "first", "a reply the chat tab shows");

  assert.deepEqual(host.snapshot(SIDEBAR_VIEW_ID).transcript, [], "the sidebar carries no transcript");
  assert.equal(host.snapshot(SIDEBAR_VIEW_ID).activeThreadId, "first", "but still knows its selection");
  assert.ok(host.snapshot("chat-tab").transcript.length > 0, "a chat view still gets one");
  // The suggestion stream belongs to surfaces that render a composer.
  assert.equal(client.promptSuggestionHandlers.has("first"), true, "the chat tab subscribes");
});

test("With fork features a waiting parent names all its tasks by their ids, also those that are not listed", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose());
  const work = (ids: string[]) => {
    client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((entry) => entry.id === "first" ? { ...entry, status: "completed" as const, activityRunStatus: null, pendingBackgroundTasks: ids.map((taskId) => ({ taskId, kind: "command" as const, description: "npm test" })) } : entry) };
    client.shellHandler!({ kind: "snapshot", snapshot: client.shell }); return host.snapshot().threads.find((entry) => entry.id === "first")!.backgroundWork!;
  };
  const many = Array.from({ length: 21 }, (_, at) => `task-${at}`), before = work(many), other = work([...many.slice(0, 20), "another"]);
  assert.deepEqual(other.items, before.items); assert.notEqual(other.taskKey, before.taskKey); assert.equal(work([...many].reverse()).taskKey, before.taskKey);
});
