import "../shared/sourceText.js";
import { connectionFailure, socketClose, type ConnectionLog } from "./connectionLog.js";
import { mintPeerPairingCode } from "./peerPairingCode.js";
import { authHeaders, bearerAuth, type ConnectionAuth } from "./connectionAuth.js";
import { signInRequired, type PullRequestOperation, type PullRequestResponse } from "../shared/pullRequests.js";
import { linkRequestFailureMessage } from "@t3tools/client-runtime/link-request";
import { peerLinksDenial } from "../shared/peerLinks.js";
import { captureTurnBaseline, findTurnBaseline } from "./turnBaseline.js";
/** Transport adapter over T3's vendored contracts and Effect RPC client. */
import { randomUUID } from "node:crypto";
import { PullRequestRef } from "@t3tools/contracts/pullRequest";
import { SourceControlSignInInput, SourceControlAppAccessInput } from "@t3tools/contracts/sourceControl";
import { GuestShareCreateInput } from "@t3tools/contracts/guestShare";
import { OrchestrationV2ForceStopThreadInput, OrchestrationV2Command, OrchestrationV2ThreadLaunchInput, ORCHESTRATION_V2_WS_METHODS as V2, type OrchestrationV2ShellSnapshot, type OrchestrationV2ShellStreamItem, type OrchestrationV2ThreadStreamItem, type OrchestrationV2SearchThreadResult, type OrchestrationV2PromptSuggestion } from "@t3tools/contracts/orchestrationV2";
import { EnvironmentId, CommandId, ProjectId, ThreadId, TurnItemId, ScheduledTaskId } from "@t3tools/contracts/baseSchemas";
import { ScheduledTaskWebhookDeliveryId, ScheduledTaskUpsertInput, type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { VcsCreateWorktreeInput, VcsListRefsInput, GitPreparePullRequestThreadInput, GitRunStackedActionInput } from "@t3tools/contracts/git";
import { ServerSettingsPatch } from "@t3tools/contracts/settings";
import { type WorktreeSetupStreamEvent } from "@t3tools/contracts/worktreeSetup";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { SessionUpdateId, type SessionUpdateOpenResult, type SessionUpdatesEvent } from "@t3tools/contracts/sessionUpdates";
import { SessionDraftError, SessionDraftId, SessionDraftSaveInput, SessionUnsentSaveInput, type SessionDraft, type SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import { McpAppCallToolInput, McpAppToolInfoInput, McpAppReadResourceInput, McpAppUpdateModelContextInput } from "@t3tools/contracts/mcpApps";
import { PeerLinkCreateInput, PeerLinkRemoveInput, PeerLinkRequestAnswerInput } from "@t3tools/contracts/peerLink";
import { SecretRequestAnswerInput, SecretStorePastedInput, SecretRequestError } from "@t3tools/contracts/secretRequest";
import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import { ORCHESTRATION_PROTOCOL_HEADER, ORCHESTRATION_PROTOCOL_VERSION_TEXT } from "@t3tools/contracts/environment";
import { type ServerConfig } from "@t3tools/contracts/server";
import { type ReviewDiffFileContentsInput } from "@t3tools/contracts/review";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type AssetResource, type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { ProjectCloneStartInput, type ProjectCloneListEvent } from "@t3tools/contracts/projectClone";
import * as RemoteAuth from "@t3tools/client-runtime/authorization";
import * as Rpc from "@t3tools/client-runtime/rpc/session";
import { makeEnvironmentHttpApiGroupClient } from "@t3tools/client-runtime/rpc/http";
import { PrimaryConnectionTarget } from "@t3tools/client-runtime/connection/model";
import { applyServerConfigProjection, type ServerConfigProjection } from "@t3tools/client-runtime/state/server-config-projection";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { FetchHttpClient, type HttpClient } from "effect/http";
import * as Socket from "effect/socket/Socket";
import type { DiscoveredServer } from "./serverDiscovery.js";
import { serverVersionSupported, unsupportedServerMessage } from "../shared/serverVersion.js";
import { readCheckpointFiles, readCheckpointDiff } from "./checkpointFiles.js";

export type Subscription = () => Promise<void>;
const services = Layer.mergeAll(FetchHttpClient.layer, Socket.layerWebSocketConstructorGlobal);
type Services = Scope.Scope | HttpClient.HttpClient | Socket.WebSocketConstructor;
const threadId = Schema.decodeUnknownSync(ThreadId);
/** Shell rows without default fields and with repeated strings interned; the vendored codec expands them on decode. */
const compactShell = { compactShell: true, compactIds: true } as const;

export class T3Client {
  private readonly log: ConnectionLog | undefined;
  private readonly source: string;
  constructor(log?: ConnectionLog, source = "Local") {
    this.log = log;
    this.source = source;
  }
  private scope: Scope.Closeable | null = null;
  private session: Rpc.RpcSession | null = null;
  private server: DiscoveredServer | null = null;
  private auth: ConnectionAuth | null = null;
  private configState: Option.Option<ServerConfigProjection> = Option.none();
  private settingsSupport = { worktreesDirectory: false, cleanupRetention: false, runOnSettle: false };
  onClose: (() => void) | null = null;
  onConfig: ((config: ServerConfig) => void) | null = null;
  get connected(): boolean { return this.session !== null; }
  get config(): ServerConfig | null { return Option.getOrNull(this.configState)?.config ?? null; }
  get worktreeSettingsCapabilities() { return this.settingsSupport; }

  /** `credential` is the local server's bearer token, or a paired machine's bearer or key-bound (DPoP) auth. */
  async connect(server: DiscoveredServer, credential: string | ConnectionAuth): Promise<void> {
    await this.disconnect();
    const scope = await Effect.runPromise(Scope.make());
    this.scope = scope;
    const auth = typeof credential === "string" ? bearerAuth(credential) : credential;
    try {
      const access = await auth.current();
      const clientMetadata = { label: "VS Code", deviceType: "desktop" } as const;
      // The DPoP upgrade proof derives its HTTP scheme from the WebSocket protocol.
      const wsBaseUrl = server.origin.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
      const proof = auth.proof;
      // A key-bound ticket also needs a proof on the upgrade, which rides in the socket URL.
      const socketUrl = new URL(await this.run(auth.scheme === "DPoP" && proof
        ? RemoteAuth.resolveRemoteDpopWebSocketConnectionUrl({
          httpBaseUrl: server.origin, wsBaseUrl, accessToken: access.token, clientMetadata,
          createProof: (input) => Effect.promise(() => proof(input.method, input.url, input.accessToken)),
        })
        : RemoteAuth.resolveRemoteWebSocketConnectionUrl({ httpBaseUrl: server.origin, wsBaseUrl, bearerToken: access.token, clientMetadata })));
      socketUrl.searchParams.set("orchestrationProtocol", "2");
      const { log, source } = this;
      const session = await this.run(Effect.gen(function* () {
        const construct = yield* Socket.WebSocketConstructor;
        // Every opt-in below is a field an older server's schema strips, so it keeps sending full payloads.
        const factory = yield* Rpc.make({ usageLimitSources: true, usageLimitsCommand: true, sparseSettings: true }).pipe(
          Effect.provideService(Socket.WebSocketConstructor, (url, options) => {
            const socket = construct(url, options);
            socket.addEventListener("close", event => log?.info(`${source} WebSocket closed ${socketClose(event)}`), { once: true });
            return socket;
          }),
        );
        return yield* factory.connect({
          environmentId: server.descriptor.environmentId, label: server.descriptor.label,
          httpBaseUrl: server.origin, socketUrl: socketUrl.toString(),
          httpAuthorization: auth.scheme === "DPoP"
            ? { _tag: "Dpop", accessToken: access.token, expiresAtEpochMs: access.expiresAt ?? Date.now() }
            : { _tag: "Bearer", token: access.token },
          target: new PrimaryConnectionTarget({ environmentId: server.descriptor.environmentId,
            label: server.descriptor.label, httpBaseUrl: server.origin, wsBaseUrl }),
        });
      }));
      const config = await this.run(session.initialConfig);
      if (config.environment.environmentId !== server.descriptor.environmentId) throw new Error("T3 environment identity changed during connection.");
      if (!serverVersionSupported(config.environment.serverVersion)) throw new Error(unsupportedServerMessage(config.environment.serverVersion));
      this.session = session;
      this.server = server;
      this.auth = auth;
      this.configState = applyServerConfigProjection(Option.none(), { version: 1, type: "snapshot", config });
      // The session's own input reuses its config stream (expanded from sparse settings) instead of opening a second one.
      await this.subscribe(session.subscribeServerConfig(), (event) => {
        this.configState = applyServerConfigProjection(this.configState, event);
        if (this.config) this.onConfig?.(this.config);
      });
      // A clean close resolves instead of failing; both must report the session closed.
      const closed = (reason: string) => {
        if (this.session !== session) return;
        log?.warn(`${source} connection closed (${reason})`);
        this.session = null;
        this.onClose?.();
      };
      void this.run(session.closed).then(
        () => closed("closed"),
        (cause: unknown) => closed(connectionFailure(cause)),
      );
    } catch (cause) {
      await this.disconnect();
      throw cause;
    }
  }
  async disconnect(): Promise<void> {
    const scope = this.scope;
    this.scope = null; this.session = null; this.server = null; this.auth = null;
    this.settingsSupport = { worktreesDirectory: false, cleanupRetention: false, runOnSettle: false };
    if (scope) await Effect.runPromise(Scope.close(scope, Exit.void));
  }
  private run<A, E>(effect: Effect.Effect<A, E, Services>): Promise<A> {
    if (!this.scope) return Promise.reject(new Error("Not connected to T3."));
    return Effect.runPromise(effect.pipe(Effect.provide(services), Effect.provideService(Scope.Scope, this.scope)));
  }
  private requireSession(): Rpc.RpcSession {
    if (!this.session) throw new Error("Not connected to T3.");
    return this.session;
  }
  /** `onFailure` hears a stream that fails after it started (the returned stop is then a no-op); stopping it is not a failure. */
  private async subscribe<A, E>(stream: Stream.Stream<A, E, Services>, handler: (item: A) => void, onFailure?: () => void): Promise<Subscription> {
    const fiber = await this.run(Effect.forkScoped(Stream.runForEach(stream, (item) => Effect.sync(() => handler(item))).pipe(
      Effect.catchCause((cause) => Cause.hasInterruptsOnly(cause) || !onFailure ? Effect.failCause(cause) : Effect.sync(onFailure)))));
    return async () => { await Effect.runPromise(Fiber.interrupt(fiber)); };
  }
  async snapshotShell(): Promise<OrchestrationV2ShellSnapshot> {
    const snapshot = await this.run(Stream.runHead(this.requireSession().client[V2.subscribeShell]({ ...compactShell })
      .pipe(Stream.filter((item) => item.kind === "snapshot"))));
    if (Option.isNone(snapshot)) throw new Error("T3 returned no thread list.");
    return snapshot.value.snapshot;
  }
  subscribeShell(handler: (item: OrchestrationV2ShellStreamItem) => void): Promise<Subscription> {
    return this.subscribe(this.requireSession().client[V2.subscribeShell]({ requestCompletionMarker: true, ...compactShell }), handler);
  }
  snapshotArchive() {
    return this.run(this.requireSession().client[V2.getArchivedShellSnapshot]({ ...compactShell }));
  }
  /**
   * `textDeltas` streams growing text as `text-delta` items; a caller that sets it applies them and
   * resubscribes without it when one does not apply. Compact item bodies trim settled reasoning, subagent and checkpoint bodies,
   * which `getTurnItem` restores (`turnItemNeedsDetailFetch`).
   */
  subscribeThread(id: string, handler: (item: OrchestrationV2ThreadStreamItem) => void, options: { readonly textDeltas?: boolean; readonly onFailure?: () => void } = {}): Promise<Subscription> {
    return this.subscribe(this.requireSession().client[V2.subscribeThread]({
      threadId: threadId(id), requestCompletionMarker: true, acceptBoundedSnapshot: true, acceptCompactItemBodies: true,
      ...(options.textDeltas ? { acceptTextDeltas: true } : {}),
    }), handler, options.onFailure);
  }
  getThreadProjection(id: string) { return this.run(this.requireSession().client[V2.getThreadProjection]({ threadId: threadId(id) })); }
  /**
   * Predicted next prompt for a thread (T3 0.1.8). The server floor is 0.1.5 and no capability
   * advertises this, so an older server rejects the method; callers treat a failure as "no
   * suggestions" rather than surfacing an error.
   */
  subscribePromptSuggestion(id: string, handler: (suggestion: OrchestrationV2PromptSuggestion) => void): Promise<Subscription> {
    return this.subscribe(this.requireSession().client[V2.subscribePromptSuggestion]({ threadId: threadId(id) }), handler);
  }
  async dispatch(input: unknown): Promise<void> {
    const command = Schema.decodeUnknownSync(OrchestrationV2Command)(input);
    await this.run(this.requireSession().client[V2.dispatchCommand](command));
  }
  forceStopThread(input: unknown) {
    return this.run(this.requireSession().client[V2.forceStopThread](Schema.decodeUnknownSync(OrchestrationV2ForceStopThreadInput)(input)));
  }
  createGuestShare(id: string) {
    return this.run(this.requireSession().client[WS_METHODS.guestShareCreate](Schema.decodeUnknownSync(GuestShareCreateInput)({ threadId: id })));
  }
  /** Linked machines a thread can move to. T3 0.1.17 adds `scratch` when it moves a No project thread's folder too. */
  threadHandoffOptions(id: string) {
    return this.run(this.requireSession().client[WS_METHODS.threadHandoffOptions]({ threadId: threadId(id) }));
  }
  threadHandoffStart(id: string, environmentId: string, projectId?: string) {
    return this.run(this.requireSession().client[WS_METHODS.threadHandoffStart]({ threadId: threadId(id), environmentId: EnvironmentId.make(environmentId),
      ...(projectId === undefined ? {} : { projectId: ProjectId.make(projectId) }) }));
  }
  /** The checkout's own state only; no remote is asked. Null when the server leaves the status out. */
  async readFolderStatus(cwd: string) {
    const status = await this.run(this.requireSession().client[WS_METHODS.vcsRefreshStatus]({ cwd, localOnly: true, omitResult: false }));
    return "isRepo" in status ? status : null;
  }
  moveThreadToNewWorktree(id: string) {
    return this.run(this.requireSession().client[WS_METHODS.threadsMoveToNewWorktree]({ threadId: threadId(id) }));
  }
  moveThreadToProject(id: string, projectId: string) {
    return this.run(this.requireSession().client[WS_METHODS.threadsMoveWorkspace]({ threadId: threadId(id), target: { type: "project", projectId: ProjectId.make(projectId) } }));
  }
  /** T3 0.1.17 keeps a key pasted into the composer in an owner-only file and returns its path. */
  async storePastedSecret(id: string, value: string): Promise<string> {
    const input = Schema.decodeUnknownSync(SecretStorePastedInput)({ threadId: id, value });
    return (await this.run(this.requireSession().client[WS_METHODS.secretsStorePasted](input))).file;
  }
  /** Run on the destination: the user who moved a thread makes it theirs there. */
  async threadHandoffAdopt(id: string): Promise<void> {
    await this.run(this.requireSession().client[WS_METHODS.threadHandoffAdopt]({ threadId: threadId(id) }));
  }
  launchThread(input: unknown) {
    return this.run(this.requireSession().client[V2.launchThread](Schema.decodeUnknownSync(OrchestrationV2ThreadLaunchInput)(input)));
  }
  listRefs(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.vcsListRefs](Schema.decodeUnknownSync(VcsListRefsInput)(input)));
  }
  /** T3 places worktrees in its managed folder; a checkout at a chosen path is created locally instead. */
  createWorktree(input: unknown) {
    const decoded = Schema.decodeUnknownSync(VcsCreateWorktreeInput)(input);
    if (decoded.path !== null) return Promise.reject(new Error("T3 creates worktrees only in its managed folder."));
    return this.run(this.requireSession().client[WS_METHODS.vcsCreateWorktree]({ ...decoded, path: null }));
  }
  removeWorktree(cwd: string, path: string, force = false) {
    return this.run(this.requireSession().client[WS_METHODS.vcsRemoveWorktree]({ cwd, path, force }));
  }
  pullRequestRequest<K extends PullRequestOperation>(id: string, operation: K, input: unknown): Promise<PullRequestResponse<K>>;
  async pullRequestRequest(id: string, operation: PullRequestOperation, input: unknown): Promise<PullRequestResponse<PullRequestOperation>> {
    const client = this.requireSession().client;
    const request = <A, E>(effect: Effect.Effect<A, E, Services>) => this.run(effect.pipe(Effect.match({
      onSuccess: (data): { data: A } => ({ data }),
      onFailure: (cause) => ({ error: cause instanceof Error ? cause.message : String(cause), signInRequired: signInRequired(cause) }),
    })));
    switch (operation) {
      case "summary": return request(client[WS_METHODS.pullRequestsSummary](Schema.decodeUnknownSync(PullRequestRef)(input)));
      case "detail": return request(client[WS_METHODS.pullRequestsDetail](Schema.decodeUnknownSync(PullRequestRef)(input)));
      case "checks": return request(client[WS_METHODS.pullRequestsChecks](Schema.decodeUnknownSync(PullRequestRef)(input)));
      case "changeBreakdown": return request(client[WS_METHODS.pullRequestsChangeBreakdown](Schema.decodeUnknownSync(PullRequestRef)(input)));
      case "reviewGuide": return request(client[WS_METHODS.pullRequestsReviewGuide](Schema.decodeUnknownSync(PullRequestRef)(input)));
      case "generateReviewGuide": return request(client[WS_METHODS.pullRequestsGenerateReviewGuide](Schema.decodeUnknownSync(PullRequestRef)(input)));
      case "signInStart": return request(client[WS_METHODS.sourceControlSignInStart](Schema.decodeUnknownSync(SourceControlSignInInput)(input)));
      case "signInWait": return request(client[WS_METHODS.sourceControlSignInWait](Schema.decodeUnknownSync(SourceControlSignInInput)(input)));
      case "signInCancel": return request(client[WS_METHODS.sourceControlSignInCancel](Schema.decodeUnknownSync(SourceControlSignInInput)(input)));
      case "appAccess": return request(client[WS_METHODS.sourceControlAppAccess](Schema.decodeUnknownSync(SourceControlAppAccessInput)(input)));
    }
  }
  preparePullRequest(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.gitPreparePullRequestThread](Schema.decodeUnknownSync(GitPreparePullRequestThreadInput)(input)));
  }
  private requirePeerLinks(): void {
    this.requireSession();
    const denial = peerLinksDenial(this.config);
    if (denial) throw new Error(denial);
  }
  /** The desktop app beside the background service; without a service, the app itself is taken to be the server. */
  async hasDesktopApp(): Promise<boolean> {
    const session = this.requireSession();
    if (!this.server?.runtime.serviceManaged) return true;
    return await this.run(session.client[WS_METHODS.serverGetDesktopApp]({})) !== null;
  }
  async listPeerLinks() {
    this.requirePeerLinks();
    return this.run(this.requireSession().client[WS_METHODS.peerLinksList]({}).pipe(
      Effect.mapError(() => new Error("Could not load linked environments."))));
  }
  async listPeerLinkNames() {
    this.requirePeerLinks();
    return this.run(this.requireSession().client[WS_METHODS.peerLinksNames]({}).pipe(
      Effect.mapError(() => new Error("Could not load linked environment names."))));
  }
  async pairLinkedClient(environmentId: import("@t3tools/contracts/baseSchemas").EnvironmentId) {
    this.requirePeerLinks();
    try { return await this.run(this.requireSession().client[WS_METHODS.peerLinksPairClient]({ environmentId })); }
    catch { throw new Error("Could not pair with the linked environment."); }
  }
  /** Decode and run inside the secret boundary: even a schema defect may quote the code. */
  async linkPeer(input: unknown): Promise<void> {
    this.requirePeerLinks();
    try {
      const payload = Schema.decodeUnknownSync(PeerLinkCreateInput)(input);
      await this.run(this.requireSession().client[WS_METHODS.peerLinksLink](payload).pipe(
        Effect.catchCause(() => Effect.fail(new Error("Could not link the machine. Check its address and pairing code.")))));
    } catch { throw new Error("Could not link the machine. Check its address and pairing code."); }
  }
  /** Minted with the user's own session on the machine being linked to; only the linking (local) side gates on its link setting and policy. */
  async mintPeerPairingCode(access: import("@t3tools/contracts/auth").AuthMcpClientAccess): Promise<string> {
    this.requireSession();
    if (!this.server || !this.auth) throw new Error("That machine is disconnected.");
    return mintPeerPairingCode(this.server.origin, this.auth, access);
  }
  async unlinkPeer(input: unknown): Promise<void> {
    this.requirePeerLinks();
    let payload: PeerLinkRemoveInput;
    try { payload = Schema.decodeUnknownSync(PeerLinkRemoveInput)(input); } catch { throw new Error("Invalid linked environment."); }
    await this.run(this.requireSession().client[WS_METHODS.peerLinksUnlink](payload).pipe(
      Effect.mapError(() => new Error("Could not unlink the machine."))));
  }
  /** Never expose schema or transport errors containing the pairing code. */
  async answerLinkRequest(input: unknown): Promise<void> {
    this.requirePeerLinks();
    let payload: PeerLinkRequestAnswerInput;
    try { payload = Schema.decodeUnknownSync(PeerLinkRequestAnswerInput)(input); } catch { throw new Error("Invalid link answer."); }
    try {
      await this.run(this.requireSession().client[WS_METHODS.peerLinksAnswerRequest](payload).pipe(
        Effect.catchCause(() => Effect.fail(new Error("Could not answer the request. Try again.")))));
    } catch { throw new Error("Could not answer the request. Try again."); }
  }
  /** T3 0.1.5 removed `server.getSettings`; settings arrive with the server config stream. */
  async getSettings() {
    this.requireSession();
    const settings = this.config?.settings;
    if (!settings) throw new Error("T3 has not sent its settings yet.");
    // Every supported server (0.1.5+) has the worktree directory, retention and settle-action settings.
    this.settingsSupport = { worktreesDirectory: true, cleanupRetention: true, runOnSettle: true };
    return settings;
  }
  updateSettings(patch: unknown) {
    const decoded = Schema.decodeUnknownSync(ServerSettingsPatch)(patch);
    if (decoded.projectSettingsOverrides && this.config?.environment.capabilities.projectSettingsOverrides !== true)
      throw new Error("Update T3 Code to save shared project settings.");
    return this.run(this.requireSession().client[WS_METHODS.serverUpdateSettings]({ patch: decoded })).then((settings) => {
      // The config stream catches up later; a second save in the meantime must not read stale settings.
      this.configState = applyServerConfigProjection(this.configState, { version: 1, type: "settingsUpdated", payload: { settings } });
      if (this.config) this.onConfig?.(this.config);
      return settings;
    });
  }
  subscribeWorktreeSetup(id: string, handler: (event: WorktreeSetupStreamEvent) => void) {
    return this.subscribe(this.requireSession().client[WS_METHODS.subscribeWorktreeSetup]({ threadId: threadId(id) }), handler);
  }
  cancelWorktreeSetup(id: string) { return this.run(this.requireSession().client[WS_METHODS.worktreeSetupCancel]({ threadId: threadId(id) })); }
  async gitAction(input: unknown, onProgress: (message: string) => void) {
    const events = await this.run(Stream.runCollect(this.requireSession().client[WS_METHODS.gitRunStackedAction](Schema.decodeUnknownSync(GitRunStackedActionInput)(input)).pipe(
      Stream.tap((event) => Effect.sync(() => onProgress(JSON.stringify(event)))),
    )));
    const failed = events.find(event => event.kind === "action_failed");
    if (failed?.kind === "action_failed") throw new Error(failed.message);
    if (!events.some(event => event.kind === "action_finished")) throw new Error("Git action ended without a completion result. Refresh the checkout before retrying.");
    return events;
  }
  async ensureScratchProject(): Promise<string> {
    const result = await this.run(this.requireSession().client[WS_METHODS.projectsEnsureScratch]({}));
    return result.projectId;
  }
  /** Clone-backed project creation: returns once the project exists and the clone runs; progress arrives on `subscribeProjectClones`. */
  startProjectClone(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.projectCloneStart](Schema.decodeUnknownSync(ProjectCloneStartInput)(input)));
  }
  cancelProjectClone(projectId: string) { return this.run(this.requireSession().client[WS_METHODS.projectCloneCancel]({ projectId: Schema.decodeUnknownSync(ProjectId)(projectId) })); }
  retryProjectClone(projectId: string) { return this.run(this.requireSession().client[WS_METHODS.projectCloneRetry]({ projectId: Schema.decodeUnknownSync(ProjectId)(projectId) })); }
  subscribeProjectClones(handler: (clones: ProjectCloneListEvent) => void) {
    return this.subscribe(this.requireSession().client[WS_METHODS.subscribeProjectClones]({}), handler);
  }
  writeProjectFile(cwd: string, relativePath: string, contents: string) {
    return this.run(this.requireSession().client[WS_METHODS.projectsWriteFile]({ cwd, relativePath, contents }));
  }
  /** Not forced: the server refuses to remove a project that has gained threads. */
  async deleteProject(projectId: string): Promise<void> {
    await this.run(this.requireSession().client[WS_METHODS.projectsMutate]({
      type: "project.delete", commandId: Schema.decodeUnknownSync(CommandId)(randomUUID()), projectId: Schema.decodeUnknownSync(ProjectId)(projectId),
    }));
  }
  async createProject(workspaceRoot: string, title: string): Promise<string> {
    const id = Schema.decodeUnknownSync(ProjectId)(randomUUID());
    await this.run(this.requireSession().client[WS_METHODS.projectsMutate]({
      type: "project.create", commandId: Schema.decodeUnknownSync(CommandId)(randomUUID()),
      projectId: id, workspaceRoot, title,
    }));
    return id;
  }
  async getHistory(id: string, cursor: string) {
    const server = this.server;
    const auth = this.auth;
    if (!server || !auth) throw new Error("Not connected to T3.");
    // A DPoP proof names the request's path without its query, so the cursor need not be in it.
    const headers = await authHeaders(auth, "GET", new URL(`/api/orchestration/threads/${encodeURIComponent(id)}/history`, server.origin).toString());
    return this.run(Effect.gen(function* () {
      const client = yield* makeEnvironmentHttpApiGroupClient(server.origin, "orchestration");
      return yield* client.threadHistoryPage({
        params: { threadId: threadId(id) }, query: { cursor },
        headers: { ...headers, [ORCHESTRATION_PROTOCOL_HEADER]: ORCHESTRATION_PROTOCOL_VERSION_TEXT },
      });
    }).pipe(Effect.timeout("15 seconds")));
  }
  async getTurnItem(id: string, itemId: string) {
    return this.run(this.requireSession().client[V2.getTurnItem]({
      threadId: threadId(id), itemId: Schema.decodeUnknownSync(TurnItemId)(itemId),
    }));
  }
  /** The pages agents keep about their sessions. Only servers with the `sessionUpdates` capability know these calls. */
  sessionUpdates() {
    const client = () => this.requireSession().client, page = (id: string, pageId: string) => ({ threadId: threadId(id), id: Schema.decodeUnknownSync(SessionUpdateId)(pageId) });
    return {
      subscribe: (handler: (event: SessionUpdatesEvent) => void, onFailure: () => void): Promise<Subscription> => this.subscribe(client()[WS_METHODS.sessionUpdatesSubscribe]({}), handler, onFailure),
      /** Clears its mark. With `marksSince` of an earlier answer, what was new then stays marked. */
      open: (id: string, pageId: string, marksSince?: number): Promise<SessionUpdateOpenResult> => this.run(client()[WS_METHODS.sessionUpdatesOpen]({ ...page(id, pageId), ...(marksSince === undefined ? {} : { marksSince }) })),
      setSettled: async (id: string, pageId: string, isSettled: boolean): Promise<void> => { await this.run(client()[WS_METHODS.sessionUpdatesSetSettled]({ ...page(id, pageId), isSettled })); },
    };
  }
  /** The messages kept on a session for later. Only servers with the `sessionDrafts` capability know these calls. */
  sessionDrafts(id: string) {
    const thread = { threadId: threadId(id) }, client = () => this.requireSession().client, seen = (draftId: string, revision: number) => ({ ...thread, id: SessionDraftId.make(draftId), revision });
    return {
      subscribe: (handler: (drafts: ReadonlyArray<SessionDraft>, unsent?: SessionUnsent) => void): Promise<Subscription> => this.subscribe(client()[WS_METHODS.sessionDraftsSubscribe](thread), ({ drafts, unsent }) => handler(drafts, unsent)),
      /** "changed" when the server has another revision than the one named. Only servers with the `unsentText` capability know this and the next. */
      saveUnsent: (input: Omit<SessionUnsentSaveInput, "threadId">): Promise<SessionUnsent | "changed"> => this.run(client()[WS_METHODS.sessionDraftsSaveUnsent](Schema.decodeUnknownSync(SessionUnsentSaveInput)({ ...input, ...thread })))
        .catch((cause: unknown) => { if (Schema.is(SessionDraftError)(cause) && cause.reason === "changed") return "changed" as const; throw cause; }),
      openUnsent: () => this.run(client()[WS_METHODS.sessionDraftsOpenUnsent](thread)),
      save: (input: Omit<SessionDraftSaveInput, "threadId" | "id"> & { readonly id: string }): Promise<SessionDraft> => this.run(client()[WS_METHODS.sessionDraftsSave](Schema.decodeUnknownSync(SessionDraftSaveInput)({ ...input, ...thread }))),
      open: (draftId: string) => this.run(client()[WS_METHODS.sessionDraftsOpen]({ ...thread, id: SessionDraftId.make(draftId) })),
      setTime: (draftId: string, revision: number, sendAt: string | null): Promise<SessionDraft> => this.run(client()[WS_METHODS.sessionDraftsSetTime]({ ...seen(draftId, revision), sendAt })),
      sendNow: async (draftId: string, revision: number): Promise<void> => { await this.run(client()[WS_METHODS.sessionDraftsSendNow](seen(draftId, revision))); },
      remove: async (draftId: string, revision: number): Promise<void> => { await this.run(client()[WS_METHODS.sessionDraftsRemove](seen(draftId, revision))); },
    };
  }
  /** Callers must not log `input`: the save answer carries the secret. */
  async answerSecretRequest(input: unknown): Promise<void> {
    const session = this.requireSession();
    let payload: SecretRequestAnswerInput;
    // A schema failure would echo the secret in its message, so it is replaced.
    try { payload = Schema.decodeUnknownSync(SecretRequestAnswerInput)(input); } catch { throw new Error("Invalid secret answer."); }
    await this.run(session.client[WS_METHODS.secretsAnswerRequest](payload).pipe(Effect.mapError((error) =>
      new Error(error instanceof SecretRequestError || error instanceof EnvironmentAuthorizationError ? error.message : "Could not answer the request. Try again."))));
  }
  /** T3 0.1.5 removed `scheduledTasks.list`; the subscription's first emission is the current list. */
  async listScheduledTasks() {
    const first = await this.run(Stream.runHead(this.requireSession().client[WS_METHODS.scheduledTasksSubscribe]({})).pipe(Effect.timeout("10 seconds")));
    if (Option.isNone(first)) throw new Error("T3 returned no scheduled tasks.");
    return first.value;
  }
  subscribeScheduledTasks(handler: (tasks: ReadonlyArray<ScheduledTask>) => void, onError: (message: string) => void): Promise<Subscription> {
    const stream = this.requireSession().client[WS_METHODS.scheduledTasksSubscribe]({}).pipe(
      Stream.catch((cause) => { onError(String(cause)); return Stream.empty; }));
    return this.subscribe(stream, (result) => handler(result.tasks));
  }
  upsertScheduledTask(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.scheduledTasksUpsert](Schema.decodeUnknownSync(ScheduledTaskUpsertInput)(input)));
  }
  setScheduledTaskEnabled(id: string, enabled: boolean) {
    return this.run(this.requireSession().client[WS_METHODS.scheduledTasksSetEnabled]({ id: ScheduledTaskId.make(id), enabled }));
  }
  rotateWebhookToken(id: string) { return this.run(this.requireSession().client[WS_METHODS.scheduledTasksRotateWebhookToken]({ id: ScheduledTaskId.make(id) })); }
  listWebhookDeliveries(id: string) { return this.run(this.requireSession().client[WS_METHODS.scheduledTasksListWebhookDeliveries]({ id: ScheduledTaskId.make(id), acceptAnyOutcome: true })); }
  getWebhookDelivery(id: string, deliveryId: string) { return this.run(this.requireSession().client[WS_METHODS.scheduledTasksGetWebhookDelivery]({ id: ScheduledTaskId.make(id), deliveryId: ScheduledTaskWebhookDeliveryId.make(deliveryId), acceptAnyOutcome: true })); }
  runScheduledTask(id: string) {
    return this.run(this.requireSession().client[WS_METHODS.scheduledTasksRunNow]({ id: ScheduledTaskId.make(id) }));
  }
  searchThreadStream(id: string, query: string, handler: (result: OrchestrationV2SearchThreadResult) => void, onError: (message: string) => void, index?: number): Promise<Subscription> {
    const stream = this.requireSession().client[V2.searchThreadStream]({ threadId: threadId(id), query, agentText: "buttons", ...(index === undefined ? {} : { index }) }).pipe(
      Stream.catch((cause) => { onError(String(cause)); return Stream.empty; }));
    return this.subscribe(stream, handler);
  }
  searchThreads(query: string) {
    return this.run(this.requireSession().client[V2.searchThreads]({ query, limit: 50 }));
  }
  searchPaths(cwd: string, query: string) {
    return this.run(this.requireSession().client[WS_METHODS.projectsSearchEntries]({ cwd, query, limit: 50 }));
  }
  /** What each absolute path is on that machine; null when it is gone or cannot be read. */
  async pathMetadata(paths: ReadonlyArray<string>) {
    return (await this.run(this.requireSession().client[WS_METHODS.filesystemGetMetadata]({ paths }))).entries;
  }
  async refreshProviders(instanceId?: string, cwd?: string) {
    const payload = await this.run(this.requireSession().client[WS_METHODS.serverRefreshProviders]({
      ...(instanceId ? { instanceId: ProviderInstanceId.make(instanceId) } : {}), ...(cwd ? { cwd } : {}),
    }));
    this.configState = applyServerConfigProjection(this.configState, { version: 1, type: "providerStatuses", payload });
    if (this.config) this.onConfig?.(this.config);
    return payload;
  }
  getTurnDiff(id: string, fromTurnCount: number, toTurnCount: number) {
    return this.run(this.requireSession().client[V2.getTurnDiff]({ threadId: threadId(id), fromTurnCount, toTurnCount, ignoreWhitespace: false }));
  }
  getDiffFileContents(input: ReviewDiffFileContentsInput) {
    return readCheckpointFiles(input);
  }
  captureTurnBaseline = captureTurnBaseline;
  findTurnBaseline = findTurnBaseline;
  getSavedTurnDiff(input: Parameters<typeof readCheckpointDiff>[0]) {
    return readCheckpointDiff(input);
  }
  mcpAppCallTool(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.mcpAppsCallTool](Schema.decodeUnknownSync(McpAppCallToolInput)(input)));
  }
  mcpAppToolInfo(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.mcpAppsToolInfo](Schema.decodeUnknownSync(McpAppToolInfoInput)(input)));
  }
  mcpAppReadResource(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.mcpAppsReadResource](Schema.decodeUnknownSync(McpAppReadResourceInput)(input)));
  }
  mcpAppUpdateModelContext(input: unknown) {
    return this.run(this.requireSession().client[WS_METHODS.mcpAppsUpdateModelContext](Schema.decodeUnknownSync(McpAppUpdateModelContextInput)(input)));
  }
  async createAssetUrl(resource: AssetResource) {
    const server = this.server;
    if (!server) throw new Error("Not connected to T3.");
    const result = await this.run(this.requireSession().client[WS_METHODS.assetsCreateUrl]({ resource }));
    const url = new URL(result.relativeUrl, server.origin);
    if (url.origin !== new URL(server.origin).origin || url.username || url.password) throw new Error("T3 returned an invalid asset URL.");
    return { url: url.href, expiresAt: result.expiresAt };
  }
  async uploadAttachment(input: AttachmentCreateUploadUrlInput, bytes: Uint8Array): Promise<ChatAttachment> {
    const server = this.server; if (!server) throw new Error("Not connected to T3.");
    const capabilities = this.config?.environment.capabilities;
    if (!capabilities?.attachmentUploads) throw new Error("This T3 server does not support attachment uploads. Update T3 Code, then retry.");
    if (input.type === "file" && (!capabilities.fileAttachments || input.sizeBytes > capabilities.fileAttachments.maxUploadBytes)) throw new Error("This file exceeds the server's supported file upload limit.");
    const result = await this.run(this.requireSession().client[WS_METHODS.attachmentsCreateUploadUrl](input));
    const url = new URL(result.relativeUrl, server.origin);
    if (url.origin !== new URL(server.origin).origin || url.username || url.password) throw new Error("T3 returned an invalid upload URL.");
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": input.mimeType }, body: Buffer.from(bytes), redirect: "error", signal: AbortSignal.timeout(5 * 60_000) });
      if (!response.ok) throw new Error(`Attachment upload failed (${response.status}).`);
      return Schema.decodeUnknownSync(ChatAttachment)({ ...input, type: input.type ?? "image", id: result.attachmentId });
    } catch (cause) { await this.deleteAttachment(result.attachmentId).catch(() => undefined); throw cause; }
  }
  async deleteAttachment(attachmentId: string): Promise<void> {
    await this.run(this.requireSession().client[WS_METHODS.attachmentsDelete]({ attachmentId }));
  }
  // Retained for the standalone M0 transport diagnostic.
  sendMessage(id: string, text: string): Promise<void> {
    return this.dispatch({ type: "message.dispatch", commandId: randomUUID(), threadId: id,
      messageId: randomUUID(), text, attachments: [], createdBy: "user", creationSource: "web",
      deliveryIntent: "auto", dispatchMode: { type: "start_immediately" } });
  }
}
