/** Deterministic typed transport for host, bridge and browser regression verification; no real server calls. */
import { OrchestrationV2Command, type OrchestrationV2TurnItem, type OrchestrationV2ShellStreamItem, type OrchestrationV2ThreadStreamItem, type OrchestrationV2ArchivedShellSnapshot } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ThreadId, ProjectId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { type ServerProvider } from "@t3tools/contracts/server";
import * as Schema from "effect/Schema";
import * as DateTime from "effect/DateTime";
import { v2Now, v2Project, v2ThreadShell, v2Projection, v2ShellSnapshot } from "../../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { HostState, type HostTransport, type HostStateOptions } from "../hostState.js";
import type { DiscoveredServer } from "../serverDiscovery.js";

export const provider: ServerProvider = { instanceId: ProviderInstanceId.make("kimi"), driver: "acp" as ServerProvider["driver"], displayName: "Kimi", enabled: true, installed: true, version: null, status: "ready", auth: { status: "authenticated" }, checkedAt: "2026-10-06T00:00:00Z", models: [{ slug: "kimi-for-coding", name: "Kimi", isCustom: false, capabilities: null }], slashCommands: [], skills: [] };
export const server = { origin: "http://audit.invalid", descriptor: { environmentId: "audit", label: "Audit" } } as DiscoveredServer;
export const credentials = { get: async () => ({ origin: server.origin, environmentId: server.descriptor.environmentId, accessToken: "fake", expiresAt: Date.now() + 100_000, scopes: [] }), save: async () => {}, clear: async () => {} };
/** The real connection refuses a field that is present but undefined, so the fake one does too. */
const wire = <S extends Schema.Top>(schema: S) => Schema.encodeUnknownSync(Schema.toCodecJson(schema) as unknown as Schema.Encoder<unknown>);
const commandOnWire = wire(OrchestrationV2Command);
type LaunchInput = { projectId: string; title: string; modelSelection: unknown; runtimeMode?: string; interactionMode?: string; initialMessage?: { text: string }; workspaceStrategy: { type: string } };
export class FakeTransport implements HostTransport {
  /** Side chats the test marks as waiting on delegated tasks, which T3 Code leaves active when their parent is archived. */
  readonly waitingOnDelegatedTasks = new Set<string>();
  pullRequestRequest: HostTransport["pullRequestRequest"] = async () => { throw new Error("No pull request fixture."); };
  listPeerLinks?: NonNullable<HostTransport["listPeerLinks"]>;
  mintPeerPairingCodeOn?: NonNullable<HostTransport["mintPeerPairingCodeOn"]>;
  linkPeer?: NonNullable<HostTransport["linkPeer"]>;
  unlinkPeer?: NonNullable<HostTransport["unlinkPeer"]>;
  remoteStatuses?: NonNullable<HostTransport["remoteStatuses"]>;
  configForThread?: NonNullable<HostTransport["configForThread"]>;
  threadEnvironment?: NonNullable<HostTransport["threadEnvironment"]>;
  ownsThread?: NonNullable<HostTransport["ownsThread"]>;
  sessionUpdates?: NonNullable<HostTransport["sessionUpdates"]>;
  configForEnvironment?: NonNullable<HostTransport["configForEnvironment"]>;
  sessionDrafts?: NonNullable<HostTransport["sessionDrafts"]>;
  guestShareRequests: string[] = [];
  createGuestShare: HostTransport["createGuestShare"] = async (id) => {
    this.guestShareRequests.push(id);
    const { ThreadGuestShare } = await import("@t3tools/contracts/guestShare");
    const share = Schema.decodeUnknownSync(ThreadGuestShare)({ id: "guest-share", host: "guest.invalid", createdAt: "2026-11-01T00:00:00Z", expiresAt: "2099-11-02T00:00:00Z", guestName: null, messages: [] });
    return { url: "https://guest.invalid/guest#credential", share };
  };
  uploads: Array<Parameters<HostTransport["uploadAttachment"]>[0]> = [];
  deletedAttachments: string[] = [];
  async uploadAttachment(input: Parameters<HostTransport["uploadAttachment"]>[0]) { this.uploads.push(input); return { ...input, type: input.type ?? "image", id: `pending-${this.uploads.length}` } as Awaited<ReturnType<HostTransport["uploadAttachment"]>>; }
  async deleteAttachment(id: string) { this.deletedAttachments.push(id); }
  mcpAppRequests: Array<{ method: string; input: unknown }> = [];
  mcpAppToolInfo: HostTransport["mcpAppToolInfo"] = async (input) => { this.mcpAppRequests.push({ method: "mcpApps.toolInfo", input }); return { callable: true, readOnly: true, tool: { name: "fixture" } }; };
  mcpAppCallTool: HostTransport["mcpAppCallTool"] = async (input) => { this.mcpAppRequests.push({ method: "mcpApps.callTool", input }); return { content: [{ type: "text", text: "fixture" }] }; };
  mcpAppReadResource: HostTransport["mcpAppReadResource"] = async (input) => { this.mcpAppRequests.push({ method: "mcpApps.readResource", input }); return { contents: [{ text: "fixture" }] }; };
  mcpAppUpdateModelContext: HostTransport["mcpAppUpdateModelContext"] = async (input) => { this.mcpAppRequests.push({ method: "mcpApps.updateModelContext", input }); };
  assetRequests: Array<Parameters<HostTransport["createAssetUrl"]>[0]> = [];
  async createAssetUrl(resource: Parameters<HostTransport["createAssetUrl"]>[0]) { this.assetRequests.push(resource); return { url: "http://127.0.0.1:1/assets/fixture", expiresAt: Date.now() + 60_000 }; }
  forceStops: unknown[] = [];
  forceStopThread: HostTransport["forceStopThread"] = async (input) => { this.forceStops.push(input); return { outcome: "killed", sharedWithThreadIds: [] }; };
  connected = false;
  config: NonNullable<HostTransport["config"]> = { providers: [provider] };
  onClose: HostTransport["onClose"] = null;
  onConfig: HostTransport["onConfig"] = null;
  connections = 0; shellStarts = 0; threadStarts = 0; threadStops = 0;
  shell = structuredCloneShell();
  archive: OrchestrationV2ArchivedShellSnapshot = { ...v2ShellSnapshot, threads: [] };
  /** Archive snapshot requests; T3 no longer streams archive changes. */
  archiveFetches = 0;
  shellHandler: ((item: OrchestrationV2ShellStreamItem) => void) | null = null;
  threadHandlers = new Map<string, (item: OrchestrationV2ThreadStreamItem) => void>();
  private readonly snapshots = new Map<string, Extract<OrchestrationV2ThreadStreamItem, { kind: "snapshot" }>>();
  commands: OrchestrationV2Command[] = [];
  projectCreates = 0;
  scratchCalls = 0;
  searchMatches: Awaited<ReturnType<HostTransport["searchThreads"]>> = { matches: [] };
  pathEntries: Awaited<ReturnType<HostTransport["searchPaths"]>> = { entries: [], truncated: false };
  searches: string[] = [];
  pathSearches: Array<{ cwd: string; query: string }> = [];
  providerRefreshes: Array<{ instanceId: string | undefined; cwd: string | undefined }> = [];
  diffRequests: Array<{ id: string; from: number; to: number }> = [];
  savedDiffRequests: Parameters<HostTransport["getSavedTurnDiff"]>[0][] = [];
  diffFileRequests: Parameters<HostTransport["getDiffFileContents"]>[0][] = [];
  scheduledTasks: Awaited<ReturnType<HostTransport["listScheduledTasks"]>>["tasks"] = [];
  scheduledHandler: ((tasks: typeof this.scheduledTasks) => void) | null = null;
  taskSaves: unknown[] = [];
  taskRuns: string[] = [];
  listScheduledTasks: HostTransport["listScheduledTasks"] = async () => ({ tasks: this.scheduledTasks });
  subscribeScheduledTasks: HostTransport["subscribeScheduledTasks"] = async (handler) => {
    this.scheduledHandler = handler; handler(this.scheduledTasks); return async () => { this.scheduledHandler = null; };
  };
  upsertScheduledTask: HostTransport["upsertScheduledTask"] = async (input) => {
    const { ScheduledTask, ScheduledTaskUpsertInput } = await import("@t3tools/contracts/scheduledTask");
    const payload = Schema.decodeUnknownSync(ScheduledTaskUpsertInput)(input); wire(ScheduledTaskUpsertInput)(payload);
    const previous = this.scheduledTasks.find((task) => task.id === payload.id);
    if (payload.requireExisting && !previous) throw new Error("Task deleted.");
    this.taskSaves.push(payload);
    const task = Schema.decodeUnknownSync(ScheduledTask)({ ...previous, ...payload,
      createdBy: payload.createdBy ?? "user", creationSource: payload.creationSource ?? "web",
      threadId: payload.threadId ?? (payload.unbindThread === true ? null : previous?.threadId ?? null), createdAt: previous?.createdAt ?? new Date().toISOString(), updatedAt: new Date().toISOString(),
      nextRunAt: null, lastRunAt: previous?.lastRunAt ?? null, lastRunStatus: previous?.lastRunStatus ?? "never", runCount: previous?.runCount ?? 0, lastRunError: null });
    this.scheduledTasks = [...this.scheduledTasks.filter((entry) => entry.id !== task.id), task]; this.scheduledHandler?.(this.scheduledTasks);
    return { task };
  };
  setScheduledTaskEnabled: HostTransport["setScheduledTaskEnabled"] = async (id, enabled) => {
    const previous = this.scheduledTasks.find((task) => task.id === id); if (!previous) throw new Error("Task deleted.");
    const task = { ...previous, enabled }; this.scheduledTasks = this.scheduledTasks.map((entry) => entry.id === id ? task : entry); this.scheduledHandler?.(this.scheduledTasks); return { task };
  };
  rotateWebhookToken: HostTransport["rotateWebhookToken"] = async (id) => { const task = this.scheduledTasks.find((entry) => entry.id === id); if (!task) throw new Error("Task deleted."); return { task }; };
  listWebhookDeliveries: HostTransport["listWebhookDeliveries"] = async () => ({ deliveries: [] });
  getWebhookDelivery: HostTransport["getWebhookDelivery"] = async () => { throw new Error("Delivery not found."); };
  runScheduledTask: HostTransport["runScheduledTask"] = async (id) => {
    const previous = this.scheduledTasks.find((task) => task.id === id); if (!previous) throw new Error("Task deleted.");
    this.taskRuns.push(id); const task = { ...previous, lastRunStatus: "running" as const };
    this.scheduledTasks = this.scheduledTasks.map((entry) => entry.id === id ? task : entry); this.scheduledHandler?.(this.scheduledTasks); return { task };
  };
  threadSearches: Array<Parameters<HostTransport["searchThreadStream"]>> = [];
  threadSearchStops = 0;
  searchThreadStream: HostTransport["searchThreadStream"] = async (...args) => {
    this.threadSearches.push(args);
    return async () => { this.threadSearchStops += 1; };
  };
  async searchThreads(query: string) { this.searches.push(query); return this.searchMatches; }
  async searchPaths(cwd: string, query: string) { this.pathSearches.push({ cwd, query }); return this.pathEntries; }
  async refreshProviders(instanceId?: string, cwd?: string) { this.providerRefreshes.push({ instanceId, cwd }); return { providers: this.config.providers }; }
  async getTurnDiff(id: string, from: number, to: number) { this.diffRequests.push({ id, from, to }); return { threadId: ThreadId.make(id), fromTurnCount: from, toTurnCount: to, diff: "" }; }
  captureTurnBaseline: HostTransport["captureTurnBaseline"] = async () => {};
  findTurnBaseline: HostTransport["findTurnBaseline"] = async () => "refs/t3/test/baseline";
  getSavedTurnDiff: HostTransport["getSavedTurnDiff"] = async (input) => { this.savedDiffRequests.push(input); return ""; };
  getDiffFileContents: HostTransport["getDiffFileContents"] = async (input) => { this.diffFileRequests.push(input); return { oldContents: "before\n", newContents: "after\n" }; };
  async connect() { this.connected = true; this.connections += 1; }
  async disconnect() { this.connected = false; }
  async snapshotShell() { return this.shell; }
  async snapshotArchive() { this.archiveFetches += 1; return this.archive; }
  async subscribeShell(handler: (item: OrchestrationV2ShellStreamItem) => void) { this.shellStarts += 1; this.shellHandler = handler; return async () => { this.shellHandler = null; }; }
  threadTextDeltas: Array<boolean | undefined> = [];
  /** Each thread stream's failure callback, to simulate a stream that fails after it opened. */
  threadFailures: Array<(() => void) | undefined> = [];
  async subscribeThread(id: string, handler: (item: OrchestrationV2ThreadStreamItem) => void, options: { readonly textDeltas?: boolean; readonly onFailure?: () => void } = {}) {
    this.threadStarts += 1; this.threadTextDeltas.push(options.textDeltas); this.threadFailures.push(options.onFailure);
    // Like the server, retain published history when the last client leaves.
    const receive = (item: OrchestrationV2ThreadStreamItem) => {
      if (item.kind === "snapshot" && this.threadHandlers.get(id) === receive) this.snapshots.set(id, item);
      handler(item);
    };
    this.threadHandlers.set(id, receive);
    const thread = this.shell.threads.find((thread) => thread.id === id);
    receive(this.snapshots.get(id) ?? { kind: "snapshot", snapshotSequence: 0, projection: { ...v2Projection, thread: { ...v2Projection.thread, ...(thread ?? {}), lastVisitedAt: thread?.lastVisitedAt ?? null, pinnedAt: thread?.pinnedAt ?? null, id: ThreadId.make(id),
      modelSelection: thread?.modelSelection ?? v2Projection.thread.modelSelection, runtimeMode: thread?.runtimeMode ?? v2Projection.thread.runtimeMode,
      interactionMode: thread?.interactionMode ?? v2Projection.thread.interactionMode } } });
    return async () => { this.threadStops += 1; if (this.threadHandlers.get(id) === receive) this.threadHandlers.delete(id); };
  }
  linkAnswers: Array<unknown> = [];
  async answerLinkRequest(input: unknown) { this.linkAnswers.push(input); }
  secretAnswers: Array<unknown> = [];
  secretAnswerError: Error | null = null;
  async answerSecretRequest(input: unknown) { if (this.secretAnswerError) throw this.secretAnswerError; this.secretAnswers.push(input); }
  /** Make the next dispatch reject once, so a caller can exercise a failed send. */
  failNextDispatch: string | null = null;
  /** Predicted next prompts, delivered like the server's own subscription. */
  readonly promptSuggestionHandlers = new Map<string, Parameters<NonNullable<HostTransport["subscribePromptSuggestion"]>>[1]>();
  /** Suggestion subscriptions opened and not yet stopped. */
  promptSuggestionsOpen = 0;
  subscribePromptSuggestion: NonNullable<HostTransport["subscribePromptSuggestion"]> = async (id, handler) => {
    this.promptSuggestionHandlers.set(id, handler); this.promptSuggestionsOpen += 1;
    let stopped = false;
    return async () => { if (stopped) return; stopped = true; this.promptSuggestionsOpen -= 1; if (this.promptSuggestionHandlers.get(id) === handler) this.promptSuggestionHandlers.delete(id); };
  };
  async dispatch(raw: unknown) {
    if (this.failNextDispatch !== null) { const reason = this.failNextDispatch; this.failNextDispatch = null; throw new Error(reason); }
    const command = Schema.decodeUnknownSync(OrchestrationV2Command)(raw); commandOnWire(command); this.commands.push(command);
    if (command.type === "thread.tag.set" || command.type === "thread.pin.reorder") {
      this.shell = { ...this.shell, threads: this.shell.threads.map(thread => thread.id !== command.threadId ? thread : command.type === "thread.pin.reorder"
        ? { ...thread, pinOrderKey: command.orderKey }
        : { ...thread, tags: command.tagged ? [...new Set([...thread.tags ?? [], command.tag])] : (thread.tags ?? []).filter(tag => tag !== command.tag) }) };
    }
    const queueCommand = command.type === "queued-run.cancel" || command.type === "queued-run.edit" || command.type === "queued-run.reorder" || command.type === "queued-message.promote-to-steer" || command.type === "queue.resume";
    if (queueCommand) {
      const snapshot = this.snapshots.get(command.threadId);
      if (snapshot) {
        let projection = snapshot.projection;
        if (command.type === "queued-run.edit") { const run = projection.runs.find((run) => run.id === command.runId); projection = { ...projection, messages: projection.messages.map((message) => message.id === run?.userMessageId ? { ...message, text: command.text } : message) }; }
        if (command.type === "queued-run.cancel" || command.type === "queued-message.promote-to-steer") { const id = command.type === "queued-run.cancel" ? command.runId : command.queuedRunId; projection = { ...projection, runs: projection.runs.map((run) => run.id === id ? { ...run, status: "cancelled" } : run) }; }
        if (command.type === "queue.resume") projection = { ...projection, runs: projection.runs.map((run) => ({ ...run, queueHeld: false })) };
        if (command.type === "queued-run.reorder") {
          const queue = projection.runs.filter((run) => run.status === "queued").sort((a, b) => (a.queuePosition ?? a.ordinal) - (b.queuePosition ?? b.ordinal));
          const entry = queue.find((run) => run.id === command.runId)!; const order = queue.filter((run) => run.id !== command.runId);
          const at = command.beforeRunId === null ? order.length : order.findIndex((run) => run.id === command.beforeRunId); order.splice(at, 0, entry);
          projection = { ...projection, runs: projection.runs.map((run) => run.status === "queued" ? { ...run, queuePosition: order.findIndex((entry) => entry.id === run.id) + 1 } : run) };
        }
        this.threadHandlers.get(command.threadId)?.({ ...snapshot, snapshotSequence: snapshot.snapshotSequence + 1, projection });
      }
    }
    if (command.type === "thread.create") this.shell = { ...this.shell, threads: [...this.shell.threads, { ...v2ThreadShell, id: command.threadId, projectId: command.projectId, title: command.title, modelSelection: command.modelSelection, runtimeMode: command.runtimeMode, interactionMode: command.interactionMode, itemCount: 0, branch: command.branch, worktreePath: command.worktreePath }] };
    if (command.type === "thread.model-selection.set") {
      this.shell = { ...this.shell, snapshotSequence: this.shell.snapshotSequence + 1, threads: this.shell.threads.map((thread) => thread.id === command.threadId ? { ...thread, modelSelection: command.modelSelection } : thread) };
      this.shellHandler?.({ kind: "snapshot", snapshot: this.shell });
    }
    if (command.type === "thread.archive") {
      // As T3 Code 0.1.11: archiving cascades to the thread's side chats (stopping any run), except one
      // still waiting on delegated tasks, which stays active.
      const moving = new Set([command.threadId, ...this.shell.threads.filter((thread) => thread.lineage.sideChat === true
        && thread.lineage.parentThreadId === command.threadId && !this.waitingOnDelegatedTasks.has(thread.id)).map((thread) => thread.id)]);
      const moved = this.shell.threads.filter((thread) => moving.has(thread.id));
      this.shell = { ...this.shell, threads: this.shell.threads.filter((thread) => !moving.has(thread.id)) };
      this.archive = { ...this.archive, threads: [...this.archive.threads, ...moved.map((thread) => ({ ...thread, archivedAt: v2Now }))] };
    }
    if (command.type === "thread.unarchive") {
      // Unarchive restores the side chats the parent's archive took.
      const moving = new Set([command.threadId, ...this.archive.threads.filter((thread) => thread.lineage.sideChat === true
        && thread.lineage.parentThreadId === command.threadId).map((thread) => thread.id)]);
      const moved = this.archive.threads.filter((thread) => moving.has(thread.id));
      this.archive = { ...this.archive, threads: this.archive.threads.filter((thread) => !moving.has(thread.id)) };
      this.shell = { ...this.shell, threads: [...this.shell.threads, ...moved.map((thread) => ({ ...thread, archivedAt: null }))] };
    }
    if (command.type === "thread.delete") {
      this.shell = { ...this.shell, threads: this.shell.threads.filter((thread) => thread.id !== command.threadId) };
      this.archive = { ...this.archive, threads: this.archive.threads.filter((thread) => thread.id !== command.threadId) };
      this.snapshots.delete(command.threadId);
    }
    if (command.type === "thread.metadata.update" || command.type === "thread.pin" || command.type === "thread.unpin") {
      const update = (thread: typeof v2ThreadShell) => thread.id !== command.threadId ? thread : {
        ...thread, ...(command.type === "thread.metadata.update" ? { title: command.title ?? thread.title,
          ...(command.worktreePath !== undefined ? { worktreePath: command.worktreePath } : {}), ...(command.branch !== undefined ? { branch: command.branch } : {}) } : { pinnedAt: command.type === "thread.pin" ? v2Now : null }),
      };
      this.shell = { ...this.shell, threads: this.shell.threads.map(update) };
      this.archive = { ...this.archive, threads: this.archive.threads.map(update) };
    }
    if (command.type === "thread.settle" || command.type === "thread.unsettle") {
      this.shell = { ...this.shell, threads: this.shell.threads.map((thread) => thread.id !== command.threadId ? thread : { ...thread,
        settledOverride: command.type === "thread.settle" ? "settled" as const : "active" as const, settledAt: command.type === "thread.settle" ? v2Now : null }) };
    }
    if (command.type === "thread.snooze" || command.type === "thread.unsnooze" || command.type === "thread.auto-settle.set" || command.type === "thread.visit" || command.type === "thread.mark-unread") {
      const at = DateTime.makeUnsafe(Date.now());
      this.shell = { ...this.shell, threads: this.shell.threads.map((thread) => thread.id !== command.threadId ? thread : { ...thread,
        ...(command.type === "thread.snooze" ? { snoozedUntil: DateTime.makeUnsafe(command.snoozedUntil), snoozedAt: at } : {}),
        ...(command.type === "thread.unsnooze" ? { snoozedUntil: null, snoozedAt: null } : {}),
        ...(command.type === "thread.auto-settle.set" ? { autoSettleDisabledAt: command.enabled ? null : at } : {}),
        ...(command.type === "thread.visit" ? { lastVisitedAt: DateTime.makeUnsafe(command.visitedAt) } : {}),
        // Like T3, mark unread rewinds the watermark to just before the latest completion.
        ...(command.type === "thread.mark-unread" ? { lastVisitedAt: thread.latestRunCompletedAt ? DateTime.makeUnsafe(DateTime.toEpochMillis(thread.latestRunCompletedAt) - 1) : null } : {}) }), snapshotSequence: this.shell.snapshotSequence + 1 };
      this.shellHandler?.({ kind: "snapshot", snapshot: this.shell });
    }
    if (command.type === "thread.fork") {
      const source = [...this.shell.threads, ...this.archive.threads].find((thread) => thread.id === command.sourceThreadId)!;
      const child = { ...source, id: command.targetThreadId, title: command.sideChat ? command.title ?? "Side chat" : `Fork of ${source.title}`, archivedAt: null,
        ...(command.sideChat ? { latestUserMessageAt: null, activeRunId: null, status: "idle" as const } : {}),
        forkedFrom: command.sourcePoint.type === "run" ? { type: "run" as const, threadId: source.id, runId: command.sourcePoint.runId } : null,
        lineage: { rootThreadId: source.lineage.rootThreadId, parentThreadId: source.id, relationshipToParent: "fork" as const, ...(command.sideChat ? { sideChat: true } : {}) } };
      this.shell = { ...this.shell, threads: [...this.shell.threads, child] };
      const projection = this.snapshots.get(source.id)?.projection;
      if (projection) this.snapshots.set(child.id, { kind: "snapshot", snapshotSequence: 0, projection: { ...projection,
        thread: { ...projection.thread, id: child.id, title: child.title, lineage: child.lineage, forkedFrom: child.forkedFrom },
        turnItems: [], visibleTurnItems: projection.visibleTurnItems.map((row) => ({ ...row, visibility: "inherited" as const })) } });
    }
  }
  /** As T3's launch: a No project conversation gets its own folder under No project, and its first message is sent with it. */
  localLaunches: Array<{ projectId: string; title: string; text?: string; worktreePath: string | null; input: LaunchInput }> = [];
  launchThread: NonNullable<HostTransport["launchThread"]> = async (raw) => {
    const input = raw as LaunchInput;
    const threadId = ThreadId.make(`local-launch-${this.localLaunches.length + 1}`);
    const project = this.shell.projects.find((item) => item.id === input.projectId);
    const scratch = this.config.scratchWorkspaceRoot && project?.workspaceRoot === this.config.scratchWorkspaceRoot;
    const worktreePath = scratch && input.workspaceStrategy.type === "root" ? `${this.config.scratchWorkspaceRoot}/launched-${this.localLaunches.length + 1}` : null;
    this.localLaunches.push({ projectId: input.projectId, title: input.title, ...(input.initialMessage ? { text: input.initialMessage.text } : {}), worktreePath, input });
    this.shell = { ...this.shell, snapshotSequence: this.shell.snapshotSequence + 1, threads: [...this.shell.threads, { ...v2ThreadShell, id: threadId, projectId: ProjectId.make(input.projectId), title: input.title, modelSelection: input.modelSelection as never, worktreePath }] };
    this.shellHandler?.({ kind: "snapshot", snapshot: this.shell });
    return { threadId, projection: null, resumed: false } as unknown as Awaited<ReturnType<NonNullable<HostTransport["launchThread"]>>>;
  };
  async createProject(workspaceRoot: string, title: string) {
    this.projectCreates += 1;
    const id = ProjectId.make("workspace-project");
    this.shell = { ...this.shell, projects: [...this.shell.projects, { ...v2Project, id, workspaceRoot, title }] }; return id;
  }
  async ensureScratchProject() {
    this.scratchCalls += 1;
    const workspaceRoot = this.config.scratchWorkspaceRoot;
    if (!workspaceRoot) throw new Error("Threads without a project are not available on this environment.");
    const existing = this.shell.projects.find((project) => project.workspaceRoot === workspaceRoot);
    if (existing) return existing.id;
    const id = ProjectId.make("scratch-project");
    this.shell = { ...this.shell, projects: [...this.shell.projects, { ...v2Project, id, workspaceRoot, title: "No project" }] };
    return id;
  }
  getHistory: HostTransport["getHistory"] = async () => ({ snapshotSequence: 0, items: [], nextCursor: null, hasMoreHistory: false });
  /** Make a thread's projection fetchable without subscribing it, as the server would. */
  seedProjection(id: string, projection: Parameters<typeof Object.assign>[0]): void {
    this.snapshots.set(id, { kind: "snapshot", snapshotSequence: 1, projection } as Extract<OrchestrationV2ThreadStreamItem, { kind: "snapshot" }>);
  }
  getThreadProjection: HostTransport["getThreadProjection"] = async (id) => {
    const snapshot = this.snapshots.get(id); if (snapshot?.kind !== "snapshot") throw new Error("Projection not found."); return snapshot.projection;
  };
  getTurnItem: HostTransport["getTurnItem"] = async () => ({ item: null });
}
function structuredCloneShell() { return { ...v2ShellSnapshot, projects: [...v2ShellSnapshot.projects], threads: [...v2ShellSnapshot.threads], archivedThreads: [] }; }
export async function harness(options: Pick<HostStateOptions, "rendersTranscript" | "taskOrigins" | "saveTaskOrigin" | "workspaceRoot" | "workspaceRoots" | "pickProject" | "draftStore" | "answerStore" | "appearance" | "messageNavigation" | "sendShortcut" | "taskDefaultSpeed" | "favoriteModels" | "saveFavoriteModels" | "forkFeaturesEnabled" | "modelPreferences" | "saveModelPreferences" | "searchPreferences" | "saveSearchPreferences" | "archiveRefreshDelayMs"> = {}, client = new FakeTransport()) {
  const host = new HostState({ home: "/tmp/fake-t3-test", credentials, discover: async () => ({ ok: true, server }), reconnectDelayMs: 0, ...options }, client);
  await host.start(); return { host, client };
}
export async function viewsHarness(options: Pick<HostStateOptions, "taskOrigins" | "saveTaskOrigin" | "draftStore" | "answerStore" | "appearance" | "messageNavigation" | "sendShortcut" | "favoriteModels" | "saveFavoriteModels" | "forkFeaturesEnabled" | "modelPreferences" | "saveModelPreferences" | "searchPreferences" | "saveSearchPreferences" | "rendersTranscript"> = {}) {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects: [
    { ...v2Project, workspaceRoot: "/tmp/t3-vscode", title: "t3-vscode" },
    { ...v2Project, id: ProjectId.make("outside"), workspaceRoot: "/tmp/outside", title: "Outside workspace" },
  ], threads: [
    ...["first", "second", "third"].map((id) => ({ ...v2ThreadShell, id: ThreadId.make(id), title: `${id} conversation`,
      modelSelection: { instanceId: provider.instanceId, model: provider.models[0]!.slug } })),
    { ...v2ThreadShell, id: ThreadId.make("outside-thread"), projectId: ProjectId.make("outside"), title: "Outside conversation" },
  ] };
  return harness({ workspaceRoots: () => ["/tmp/t3-vscode"], ...options }, client);
}
export function publishText(client: FakeTransport, id: string, text: string, sequence = 1,
  overrides: Partial<Extract<OrchestrationV2TurnItem, { type: "assistant_message" }>> = {},
  projectionFields: Partial<Extract<OrchestrationV2ThreadStreamItem, { kind: "snapshot" }>["projection"]> = {}) {
  const item: OrchestrationV2TurnItem = { id: TurnItemId.make(`text-${id}`), threadId: ThreadId.make(id), type: "assistant_message",
    messageId: "message" as Extract<OrchestrationV2TurnItem, { type: "assistant_message" }>["messageId"], text, streaming: false,
    title: null, status: "completed", ordinal: 0, runId: null, nodeId: null, providerThreadId: null, providerTurnId: null,
    nativeItemRef: null, parentItemId: null, startedAt: v2Now, completedAt: v2Now, updatedAt: v2Now, ...overrides };
  client.threadHandlers.get(id)!({ kind: "snapshot", snapshotSequence: sequence,
    projection: { ...v2Projection, thread: { ...v2Projection.thread, id: ThreadId.make(id) }, turnItems: [item],
      visibleTurnItems: [{ item, position: 0, sourceItemId: item.id, sourceThreadId: item.threadId, visibility: "local" }], ...projectionFields } });
}

export function seedSideChatParent(client: FakeTransport, id = "first"): void {
  client.config = { ...client.config, environment: { ...client.config.environment, capabilities: { repositoryIdentity: false, sideChats: true } } as NonNullable<typeof client.config.environment> };
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
    threads: client.shell.threads.map(thread => thread.id === id ? { ...thread, latestUserMessageAt: v2Now } : thread) };
  client.shellHandler?.({ kind: "snapshot", snapshot: client.shell });
}
