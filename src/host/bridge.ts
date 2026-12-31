import * as Schema from "effect/Schema";
import { PeerLinkRequestAnswerInput } from "@t3tools/contracts/peerLink";
import { ResponseContextRecord, ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { parseWorktreeChoice } from "./worktrees.js";
import { runWorktreeNativeAction, type WorktreeNativePort } from "./worktreeNativeActions.js";
import type { ScheduledTaskEditorRequest } from "../shared/scheduledTasks.js";
import { parseSearchFilters } from "../shared/sessionSearch.js";
/** VS Code adapter for typed UI intents. Never exposes a generic T3 RPC tunnel. */
import type * as vscode from "vscode";
import { Events, isObject, paramsObject, stringParam, validateRpcMessage, type BridgeEvent, type ChatPosition, type ChatPresentation, type HostStateSnapshot, type RpcResult } from "../shared/bridge.js";
import { SIDEBAR_VIEW_ID, type HandoffChoice, type HostState } from "./hostState.js";
import { resolveChatFileLink } from "./fileLinks.js";
import type { TurnDiff, TurnDiffFile } from "./turnDiff.js";
import type { ReviewDiffFileContentsResult } from "@t3tools/contracts/review";
import type { QuestionPlace } from "../shared/questionWindow.js";
import { parseUpdateLinkHref, type UpdateLink } from "@t3tools/shared/updateLinks";
import { parseDraftTransfer, type DraftTransfer } from "../shared/viewDraft.js";
import { parseMachineFileRecord } from "../shared/machineFiles.js";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { homedir, tmpdir } from "node:os";
import { imageFileName, parseImageBytes } from "./imageFiles.js";
import { AttachedPdfs, type AttachedPdf } from "./attachedPdf.js";
import { attachedFileName } from "../shared/composerContext.js";
import type { ChatAssetSource } from "../shared/chatVisuals.js";
import { PROVIDER_SEND_TURN_MAX_FILE_BYTES } from "@t3tools/contracts/chatAttachment";
import { imageMimeType, isHeicImage } from "@t3tools/shared/image";
import { searchPreferencePatch } from "../shared/sessionSearchPresentation.js";
import { parseCustomSnooze } from "../shared/threadAttention.js";
import { TranscriptEncoder, type WireState } from "../shared/transcriptWire.js";

/** What a message box gives with its text. Decoded here, so all of it reaches the server only in the shape its contract accepts. */
function messageParts(params: Record<string, unknown>) {
  if (params.attachmentIds !== undefined && (!Array.isArray(params.attachmentIds) || params.attachmentIds.length > 100 || !params.attachmentIds.every((id) => typeof id === "string"))) throw new Error("Invalid message attachments.");
  const references = params.attachmentReferences;
  if (references !== undefined && (!Array.isArray(references) || references.length > 100 || !references.every((entry) => isObject(entry) && typeof entry.contextId === "string" && typeof entry.attachmentId === "string"))) throw new Error("Invalid inline attachments.");
  // Decoded here, so a reply reaches the server only in the shape its contract accepts. One per message in T3; a few allow pasted copies.
  if (params.responseRecords !== undefined && (!Array.isArray(params.responseRecords) || params.responseRecords.length > 20)) throw new Error("Invalid reply.");
  const replies = (params.responseRecords as unknown[] | undefined)?.map((record) => Schema.decodeUnknownSync(ResponseContextRecord)(record));
  if (params.threadRecords !== undefined && (!Array.isArray(params.threadRecords) || params.threadRecords.length > 20)) throw new Error("Invalid side chat reference.");
  const threadRecords = (params.threadRecords as unknown[] | undefined)?.map(record => Schema.decodeUnknownSync(ThreadContextRecord)(record));
  if (params.machineFiles !== undefined && (!Array.isArray(params.machineFiles) || params.machineFiles.length > 100)) throw new Error("Invalid files of other machines.");
  const machineFiles = (params.machineFiles as unknown[] | undefined)?.map(parseMachineFileRecord);
  return { attachmentIds: params.attachmentIds as string[] | undefined, references: references as Array<{ contextId: string; attachmentId: string }> | undefined, replies, threadRecords, machineFiles };
}
/** A time in UTC, null for none; undefined when nothing is said about it. */
function sendAtParam(params: Record<string, unknown>): string | null | undefined {
  const { sendAt } = params; if (sendAt === undefined || sendAt === null) return sendAt;
  if (typeof sendAt !== "string" || Number.isNaN(Date.parse(sendAt))) throw new Error("Invalid time.");
  return new Date(sendAt).toISOString();
}
export class WebviewRegistry {
  private readonly presentations = new WeakMap<vscode.Webview, { current: ChatPresentation; pending: boolean }>();
  private readonly preparing = new Map<string, { token: string; finish: (position: ChatPosition, error?: string) => void }>();
  private readonly webviews = new Map<string, vscode.Webview>();
  private readonly chatViews = new Set<string>();
  private readonly ready = new Set<string>();
  private readonly readyListeners = new Set<() => void>();
  private readonly pending = new Map<string, Array<{ event: BridgeEvent; data: unknown }>>();
  /** Keyed by webview, not view id: a view re-resolved under the same id gets a fresh webview and a late reply for the old one must not advance it. */
  private readonly encoders = new WeakMap<vscode.Webview, TranscriptEncoder>();
  /** Views off screen receive no state pushes; `stale` ones get the latest state when shown again. */
  private readonly hidden = new Set<string>();
  private readonly stale = new Set<string>();
  private stateSource: ((viewId: string) => HostStateSnapshot) | null = null;
  private focused = SIDEBAR_VIEW_ID;
  private readonly focusListeners = new Set<() => void>();
  get focusedViewId(): string { return this.chatViews.has(this.focused) ? this.focused : SIDEBAR_VIEW_ID; }
  /** The chat that receives chat commands; revealing a tab with preserved focus picks it without giving it the keyboard. */
  focus(id: string): void { if (this.chatViews.has(id) && this.focused !== id) { this.focused = id; this.focusListeners.forEach((listener) => listener()); } }
  /** Chat views whose document holds keyboard focus; drives the `t3-vscode.chatFocused` context. */
  private readonly keyboardFocus = new Set<string>();
  private readonly keyboardListeners = new Set<(focused: boolean) => void>();
  get chatHasKeyboardFocus(): boolean { return this.keyboardFocus.size > 0; }
  setKeyboardFocus(id: string, focused: boolean): void {
    const before = this.keyboardFocus.size > 0;
    if (focused && this.chatViews.has(id)) this.keyboardFocus.add(id); else this.keyboardFocus.delete(id);
    if (before !== this.keyboardFocus.size > 0) this.keyboardListeners.forEach((listener) => listener(!before));
  }
  onDidChangeKeyboardFocus(listener: (focused: boolean) => void): () => void { this.keyboardListeners.add(listener); return () => this.keyboardListeners.delete(listener); }
  onDidFocusView(listener: () => void): () => void { this.focusListeners.add(listener); return () => this.focusListeners.delete(listener); }
  onDidReadyView(listener: () => void): () => void { this.readyListeners.add(listener); return () => this.readyListeners.delete(listener); }
  add(id: string, webview: vscode.Webview, acceptsChatFocus = true): void { this.webviews.set(id, webview); this.hidden.delete(id); this.stale.delete(id); if (acceptsChatFocus) this.chatViews.add(id); else this.chatViews.delete(id); this.ready.delete(id); }
  isReady(id: string): boolean { return this.ready.has(id); }
  present(webview: vscode.Webview, current: ChatPresentation): void {
    this.presentations.set(webview, { current, pending: true });
  }
  updateTabs(webview: vscode.Webview, tabs: NonNullable<ChatPresentation["tabs"]>): void {
    const presentation = this.presentations.get(webview);
    if (presentation) presentation.current = { ...presentation.current, tabs };
  }
  /** Pause edits until the last draft save and file read have reached the host. */
  prepareChat(id: string): Promise<ChatPosition> {
    const webview = this.webviews.get(id);
    if (!webview || !this.ready.has(id)) return Promise.resolve({});
    const token = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const finish = (position: ChatPosition, error?: string) => {
        if (this.preparing.get(id)?.token !== token) return;
        clearTimeout(timer); this.preparing.delete(id);
        if (error) reject(new Error(error)); else resolve(position);
      };
      const timer = setTimeout(() => finish({}, "Chat did not respond. Try again when uploads finish."), 10000);
      this.preparing.set(id, { token, finish });
      void webview.postMessage({ event: Events.prepareChat, data: token }).then(
        sent => { if (!sent) finish({}, "Reveal this conversation before moving it."); },
        error => finish({}, String(error)));
    });
  }
  prepared(id: string, params: Record<string, unknown>): void {
    const pending = this.preparing.get(id);
    if (!pending || params.token !== pending.token) return;
    // This opaque renderer state only goes back to the same tab. It never becomes a host action.
    pending.finish(isObject(params.position) ? params.position : {}, typeof params.error === "string" ? params.error : undefined);
  }
  resumeChat(id: string): void { void this.webviews.get(id)?.postMessage({ event: Events.resumeChat }); }
  remove(id: string): void { this.setKeyboardFocus(id, false); this.preparing.get(id)?.finish({}, "The conversation closed."); this.webviews.delete(id); this.hidden.delete(id); this.stale.delete(id); this.chatViews.delete(id); this.ready.delete(id); this.pending.delete(id); if (this.focused === id) { this.focused = SIDEBAR_VIEW_ID; this.focusListeners.forEach((listener) => listener()); } }
  postWhenReady(id: string, event: BridgeEvent, data: unknown): void {
    if (this.ready.has(id)) { void this.webviews.get(id)?.postMessage({ event, data }); return; }
    const queue = this.pending.get(id) ?? []; queue.push({ event, data }); this.pending.set(id, queue);
  }
  discardSideChatDrafts(ids: string[]): void {
    if (ids.length) for (const id of this.webviews.keys()) this.postWhenReady(id, Events.discardSideChatDrafts, ids);
  }
  markReady(id: string): void {
    const webview = this.webviews.get(id); if (!webview) return;
    const first = !this.ready.has(id);
    this.ready.add(id);
    const queue = this.pending.get(id); this.pending.delete(id);
    for (const message of queue ?? []) void webview.postMessage(message);
    if (first) this.readyListeners.forEach(listener => listener());
  }
  setVisible(id: string, visible: boolean): void {
    if (!visible) this.setKeyboardFocus(id, false);
    if (!visible) { this.hidden.add(id); return; }
    this.hidden.delete(id);
    if (this.stale.delete(id) && this.stateSource) this.postState(id, this.stateSource);
  }
  pushStates(stateForView: (viewId: string) => HostStateSnapshot): void {
    this.stateSource = stateForView;
    for (const viewId of this.webviews.keys()) {
      if (this.hidden.has(viewId)) { this.stale.add(viewId); continue; }
      this.postState(viewId, stateForView);
    }
  }
  postState(viewId: string, stateForView: (viewId: string) => HostStateSnapshot): void {
    const webview = this.webviews.get(viewId);
    if (webview) void webview.postMessage({ event: Events.stateChanged, data: this.encodeState(webview, stateForView(viewId)) });
  }
  /** Call immediately before posting, so each webview decodes states in the order they were encoded. */
  encodeState(webview: vscode.Webview, state: HostStateSnapshot, whole = false): WireState {
    let encoder = this.encoders.get(webview);
    if (!encoder) this.encoders.set(webview, encoder = new TranscriptEncoder());
    if (whole) encoder.reset();
    const presentation = this.presentations.get(webview);
    // A push may precede script startup and be lost. Every fresh getState needs the tab identity too.
    if (!presentation || (!whole && !presentation.pending)) return encoder.encode(state);
    presentation.pending = false;
    return encoder.encode({ ...state, presentation: presentation.current });
  }
}
/** T3 0.1.17's "Continue on another machine" dialog as a native pick; a machine with a reason cannot take the chat. */
async function promptHandoffMachine(title: string, options: ReadonlyArray<HandoffChoice>, inProject = false): Promise<string | undefined> {
  const nativeUi = await import("./nativeUi.js");
  if (!options.length) { await nativeUi.showInformationMessage("This machine has no linked machines. Link one in T3 Code Settings."); return undefined; }
  const choice = await nativeUi.showQuickPick(options.map((option) => ({ label: option.label, ...(option.reason ? { detail: option.reason } : {}), option })), {
    title: `Continue "${title}" on another machine`,
    placeHolder: inProject ? "The chat moves with its conversation and its code, including commits you have not pushed and uncommitted changes. This copy becomes read-only."
      : "The chat moves with its conversation and its folder. This copy becomes read-only.",
  });
  if (!choice) return undefined;
  if (choice.option.reason !== null && !choice.option.projects?.length) { await nativeUi.showWarningMessage(choice.option.reason); return undefined; }
  return choice.option.environmentId;
}
/** Asked when the machine cannot tell by itself which project the chat belongs to there. */
async function promptHandoffProject(machine: string, projects: NonNullable<HandoffChoice["projects"]>): Promise<string | undefined> {
  const choice = await (await import("./nativeUi.js")).showQuickPick(projects.map((project) => ({ label: project.title, description: project.workspaceRoot, id: project.id })), {
    title: `Choose a project on ${machine}`, placeHolder: "The chat continues in this project there." });
  return choice?.id;
}
/** Custom snooze: a duration or a local time, resolved with T3's own snooze rules. */
async function promptSnoozeUntil(): Promise<string | undefined> {
  const nativeUi = await import("./nativeUi.js");
  const text = await nativeUi.showInputBox({ title: "Snooze until", prompt: "A duration (90m, 2h, 3d), a time (14:00) or a date and time (2026-10-25 14:00)",
    validateInput: (value) => parseCustomSnooze(value, new Date()) ? null : "Enter a future time, such as 2h, 14:00 or 2026-10-25 14:00." });
  return text === undefined ? undefined : parseCustomSnooze(text, new Date()) ?? undefined;
}

export class BridgeHandler {
  /** One private (0700, unpredictable) folder per session for images opened without a file of their own. */
  private imageFolder: Promise<string> | undefined;
  private imageCount = 0;
  private readonly attachedPdfs = new AttachedPdfs();
  private readonly hostState: HostState;
  private readonly registry: WebviewRegistry;
  private readonly showSettings: () => PromiseLike<unknown>;
  private readonly prompts: { rename: (title: string) => PromiseLike<string | undefined>; confirmDelete: (title: string) => PromiseLike<boolean>; snoozeUntil?: () => PromiseLike<string | undefined>;
    pickMachine?: (title: string, options: ReadonlyArray<HandoffChoice>, inProject?: boolean) => PromiseLike<string | undefined>; notify?: (message: string, warning?: boolean) => PromiseLike<unknown>;
    pickProject?: typeof promptHandoffProject; confirmMove?: (question: { readonly title: string; readonly detail?: string }) => PromiseLike<boolean>;
    offer?: (message: string, action: string) => PromiseLike<boolean> };
  private readonly openDiff: (diff: TurnDiff, load: (file: TurnDiffFile) => Promise<ReviewDiffFileContentsResult>, path?: string) => Promise<void>;
  private readonly viewActions: {
      chatTab?: (viewId: string, params: Record<string, unknown>) => Promise<void>;
      openSessionTab?: (threadId: string, preview: boolean, sourceViewId?: string) => PromiseLike<string | void>;
      keepTab?: (viewId: string) => PromiseLike<unknown>;
      closeTaskTab?: (viewId: string) => void;
      closeChatTab?: (viewId: string) => void;
      editScheduledTask?: (request: ScheduledTaskEditorRequest, preview?: boolean) => PromiseLike<unknown> | unknown;
      openInTab?: (viewId: string, transfer?: DraftTransfer) => PromiseLike<unknown> | unknown;
      openUpdatePage?: (link: UpdateLink) => PromiseLike<unknown>;
      openQuestionWindow?: (viewId: string, question: QuestionPlace) => PromiseLike<unknown> | unknown;
      newChatTab?: (viewId: string, project?: string | null) => PromiseLike<unknown> | unknown;
      workspaceAction?: (action: string, id?: string) => PromiseLike<unknown>; newWorktreeChat?: (viewId: string, projectId: string, choice: unknown) => PromiseLike<unknown> | unknown;
      showUsage?: (viewId: string, accountKey?: string) => PromiseLike<unknown> | unknown;
      configureUsage?: () => PromiseLike<unknown>;
    };
  constructor(hostState: HostState, registry: WebviewRegistry, showSettings: () => PromiseLike<unknown> = async () => (await import("vscode")).commands.executeCommand("workbench.action.openSettings", "@ext:hungtienhuang.t3-vscode"),
    prompts: BridgeHandler["prompts"] = {
      rename: async (title: string): Promise<string | undefined> => (await import("./nativeUi.js")).showInputBox({ title: "Rename thread", value: title, validateInput: (value) => value.trim() ? null : "Enter a title." }),
      confirmDelete: async (title: string): Promise<boolean> => (await (await import("./nativeUi.js")).showWarningMessage(`Delete "${title}"?`, { modal: true }, "Delete thread")) === "Delete thread",
      snoozeUntil: promptSnoozeUntil,
      pickMachine: promptHandoffMachine,
      pickProject: promptHandoffProject,
      confirmMove: async ({ title, detail }) => (await (await import("./nativeUi.js")).showWarningMessage(title, { modal: true, ...(detail ? { detail } : {}) }, "Move")) === "Move",
      notify: async (message: string, warning = false) => { const nativeUi = await import("./nativeUi.js"); return warning ? nativeUi.showWarningMessage(message) : nativeUi.showInformationMessage(message); },
      offer: async (message: string, action: string) => (await (await import("./nativeUi.js")).showInformationMessage(message, action)) === action,
    }, openDiff: BridgeHandler["openDiff"] = async () => { throw new Error("Native diff editor is unavailable."); },
    viewActions: BridgeHandler["viewActions"] = {}) { this.hostState = hostState; this.registry = registry; this.showSettings = showSettings; this.prompts = prompts; this.openDiff = openDiff; this.viewActions = viewActions; }
  async performThreadAction(id: string, action: string, title?: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    const thread = this.hostState.snapshot(viewId).threads.find((thread) => thread.id === id);
    if (!thread) throw new Error("This thread is not available in the current workspace.");
    if (action === "rename" && title === undefined) {
      title = await this.prompts.rename(thread.title);
      if (title === undefined) return;
    }
    if (action === "delete" && !await this.prompts.confirmDelete(thread.title)) return;
    if (action === "move-to-machine") {
      const { options, inProject } = await this.hostState.threadHandoffOptions(id);
      const environmentId = await (this.prompts.pickMachine ?? promptHandoffMachine)(thread.title, options, inProject);
      if (!environmentId) return;
      const option = options.find((entry) => entry.environmentId === environmentId), label = option?.label ?? environmentId;
      let projectId: string | undefined;
      if (option?.projects) {
        if (!option.projects.length) throw new Error(option.reason ?? `No project on ${label} can take this chat.`);
        projectId = await (this.prompts.pickProject ?? promptHandoffProject)(label, option.projects);
        if (!projectId) return;
      }
      this.hostState.assertView(viewId);
      const moved = await this.hostState.startThreadHandoff(id, environmentId, projectId)
        .catch((cause: unknown) => { throw new Error(`Could not move the thread to ${label}: ${cause instanceof Error ? cause.message : String(cause)}`); });
      if (moved.state === "failed") throw new Error(`Could not move the thread to ${label}: ${moved.lastError}`);
      // Drafts are kept per machine and do not travel; the text is still in the copy here.
      const draft = this.hostState.hasUnsentDraft(id) ? " Your unsent message stayed in the copy here." : "";
      await this.prompts.notify?.((moved.state === "departed" ? `"${thread.title}" now continues on ${moved.label}.` : `Moving "${thread.title}" to ${moved.label}…`) + draft);
      return;
    }
    if (action === "move-to-worktree" || action === "move-to-project") {
      const to = action === "move-to-worktree" ? "worktree" : "project";
      const question = await this.hostState.threadFolderMoveQuestion(id, to);
      if (question && !await this.prompts.confirmMove?.(question)) return;
      this.hostState.assertView(viewId);
      const { message, warning } = await this.hostState.moveThreadFolder(id, to)
        .catch((cause: unknown) => { throw new Error(`Could not move the thread: ${cause instanceof Error ? cause.message : String(cause)}`); });
      void this.prompts.notify?.(message, warning);
      return;
    }
    if (action === "snooze" && title === undefined) {
      title = await (this.prompts.snoozeUntil ?? promptSnoozeUntil)();
      if (title === undefined) return;
    }
    // A native prompt may stay open after its originating chat tab has closed.
    this.hostState.assertView(viewId);
    const discarded = action === "archive" || action === "delete" ? this.hostState.snapshot(viewId).threads
      .filter(entry => entry.relationshipToParent === "side-chat" && (entry.id === id || entry.parentThreadId === id)).map(entry => entry.id) : [];
    const created = action === "start-side-chat" ? await this.hostState.startSideChat(id, viewId) : await this.hostState.threadAction(id, action, title)
      .catch((cause: unknown) => { throw action === "turn-into-session" ? new Error(`Could not turn the side chat into a session: ${cause instanceof Error ? cause.message : String(cause)}`) : cause; });
    if (action === "turn-into-session") void this.prompts.notify?.(`Side chat is now a session: ${thread.title}`);
    if (action === "settle") void this.offerPausedTasks(id).catch((cause: unknown) => this.prompts.notify?.(`Could not keep the tasks running: ${cause instanceof Error ? cause.message : String(cause)}`));
    this.registry.discardSideChatDrafts(discarded.filter(entry => this.hostState.sideChatClosed(entry)));
    if ((action === "duplicate" || action === "start-side-chat") && created) {
      if (this.viewActions.openSessionTab) await this.viewActions.openSessionTab(created, false, viewId);
      else await this.hostState.selectThread(created, viewId);
    }
  }
  /** Settling pauses the session's repeating tasks; say so once, with the way to let them run on. */
  private async offerPausedTasks(threadId: string): Promise<void> {
    if (!this.prompts.offer) return;
    const paused = await this.hostState.pausedBySettling(threadId);
    if (!paused.length) return;
    const message = paused.length === 1 ? `"${paused[0]!.title}" is paused while its session is settled.` : `${paused.length} scheduled tasks are paused while their session is settled.`;
    if (!await this.prompts.offer(message, "Keep running")) return;
    for (const task of paused) await this.hostState.setScheduledTaskEnabled(task.id, task.projectId, true);
  }
  attach(webview: vscode.Webview, viewId: string, shared = false): vscode.Disposable {
    let attached = true;
    const handler = webview.onDidReceiveMessage((raw: unknown) => {
      if (shared && isObject(raw) && raw.chatId && raw.chatId !== viewId) {
        void webview.postMessage({ id: raw.id, error: "This conversation is no longer active." });
        return;
      }
      void this.handle(raw, viewId).then(async (handled) => {
        const { state, ...result } = handled;
        if (!attached) {
          // The same sidebar now belongs to another tab. Never advance its encoder with a stale reply.
          if (shared) await webview.postMessage(result);
          return;
        }
        // A (re)loaded webview starts with getState and holds no rows yet.
        await webview.postMessage(state ? { ...result, result: this.registry.encodeState(webview, state, isObject(raw) && raw.method === "getState") } : result);
        if (attached && !result.error && isObject(raw) && raw.method === "getState") this.registry.markReady(viewId);
      });
    });
    return { dispose() { attached = false; handler.dispose(); } };
  }
  private async handle(raw: unknown, viewId: string): Promise<RpcResult & { readonly state?: HostStateSnapshot }> {
    const message = validateRpcMessage(raw);
    if (!message) return { id: isObject(raw) && typeof raw.id === "string" ? raw.id : "", error: "Invalid bridge request." };
    try {
      // Identity is captured by the host, never supplied by a renderer.
      this.hostState.assertView(viewId);
      const params = message.params === undefined ? {} : paramsObject(message.params);
      const id = () => stringParam(params, "threadId"), answer = () => ({ machine: stringParam(params, "machine"), threadId: id(), requestId: stringParam(params, "requestId") });
      switch (message.method) {
        case "searchSession": {
          if (typeof params.query !== "string" || typeof params.caseSensitive !== "boolean" || typeof params.wholeWord !== "boolean" || !["all", "messages", "text"].includes(String(params.scope))) throw new Error("Invalid session search options.");
          this.hostState.searchSession(id(), { query: params.query, caseSensitive: params.caseSensitive, wholeWord: params.wholeWord, scope: params.scope as "all" | "messages" | "text", ...parseSearchFilters(params) }, viewId); break;
        }
        case "cancelSessionSearch": this.hostState.cancelSessionSearch(viewId); break;
        case "setSearchPreferences": await this.hostState.setSearchPreferences(searchPreferencePatch(params)); break;
        case "sessionSearchPreviews": {
          if (!Array.isArray(params.matchIds) || params.matchIds.length > 50 || !params.matchIds.every((value) => typeof value === "string" && value.length <= 2048)) throw new Error("Invalid search preview request.");
          return { id: message.id, result: this.hostState.sessionSearchPreviews(id(), stringParam(params, "query"), params.matchIds, viewId) };
        }
        case "revealSessionMatch": this.hostState.revealSessionMatch(stringParam(params, "matchId"), viewId); break;
        case "refreshWorktrees":
          // Another machine's checkouts are read from its own server.
          if (typeof params.projectId === "string" && this.hostState.isRemoteProject(params.projectId)) await this.hostState.refreshRemoteCheckouts(params.projectId);
          else await Promise.all([this.hostState.refreshWorktrees(params.cleanupEnvironments === true), ...(viewId === SIDEBAR_VIEW_ID ? [this.hostState.refreshSidebarRemoteCheckouts()] : [])]);
          break;
        case "configureWorktree": await this.hostState.configureWorktree(params.choice, params.projectId === undefined ? undefined : stringParam(params, "projectId"), viewId); break;
        case "newWorktreeChat": {
          if (!this.viewActions.newWorktreeChat) throw new Error("Worktree chat tabs are unavailable.");
          await this.viewActions.newWorktreeChat(viewId, stringParam(params, "projectId"), parseWorktreeChoice(params.choice)); break;
        }
        case "saveWorktreeSettings": {
          if (!this.hostState.worktrees) throw new Error("Worktree support is unavailable.");
          await this.hostState.worktrees.saveSettings(stringParam(params, "projectId"), params.settings); break;
        }
        case "worktreeReview": {
          if (!this.hostState.worktrees) throw new Error("Worktree support is unavailable.");
          if (params.baseRef !== undefined && typeof params.baseRef !== "string") throw new Error("Invalid review base.");
          return { id: message.id, result: await this.hostState.worktrees.review(stringParam(params, "projectId"), stringParam(params, "path"), params.baseRef as string | undefined) };
        }
        case "worktreeAction": {
          if (!this.hostState.worktrees) throw new Error("Worktree support is unavailable.");
          if (params.action === "continue") {
            if (typeof params.copyEdits !== "boolean") throw new Error("Choose whether to copy local edits.");
            const state = this.hostState.snapshot(viewId), thread = state.threads.find((entry) => entry.id === state.activeThreadId);
            if (!thread || thread.projectId !== stringParam(params, "projectId")) throw new Error("Choose this conversation’s project.");
            const native = this.nativeWorktreePort();
            if (await native.confirm("Continue this conversation in a new worktree?", `The conversation history stays attached. ${params.copyEdits ? "Local edits will be copied to the new checkout." : "The new checkout starts from the current branch."}`, "Continue in worktree")) await this.hostState.continueInWorktree(viewId, params.copyEdits);
          } else await runWorktreeNativeAction(this.hostState.worktrees, params, this.nativeWorktreePort(), { retry: (id) => this.hostState.retryWorktreePreparation(id) });
          break;
        }
        case "sessionBranch": {
          const threadId = stringParam(params, "threadId");
          if (params.action === "adopt") await this.hostState.adoptCheckoutBranch(threadId);
          else if (params.action === "policy") await this.hostState.setSessionBranchPolicy(threadId, params.policy ?? null);
          else if (params.action === "switch") {
            const thread = this.hostState.snapshot(viewId).threads.find((entry) => entry.id === threadId);
            if (!thread?.worktreePath || !thread.branch) throw new Error("This session does not record a branch for its checkout.");
            const detail = `Checkout: ${thread.worktreePath}\n\nThe checkout switches to ${thread.branch}. Every session using this checkout sees the switch. Uncommitted tracked changes stop the switch; commits on the current branch are kept on that branch.`;
            if (await this.nativeWorktreePort().confirm(`Switch this checkout to ${thread.branch}?`, detail, "Switch branch")) await this.hostState.switchCheckoutToSessionBranch(threadId);
          } else throw new Error("Unsupported session branch action.");
          break;
        }
        case "rotateWebhookToken": return { id: message.id, result: await this.hostState.rotateWebhookToken(stringParam(params, "taskId"), stringParam(params, "projectId")) };
        case "listWebhookDeliveries": return { id: message.id, result: await this.hostState.listWebhookDeliveries(stringParam(params, "taskId"), stringParam(params, "projectId")) };
        case "getWebhookDelivery": return { id: message.id, result: await this.hostState.getWebhookDelivery(stringParam(params, "taskId"), stringParam(params, "projectId"), stringParam(params, "deliveryId")) };
        case "refreshScheduledTasks": await this.hostState.refreshScheduledTasks(); break;
        case "saveScheduledTask": await this.hostState.saveScheduledTask(params); break;
        case "setScheduledTaskEnabled": await this.hostState.setScheduledTaskEnabled(stringParam(params, "taskId"), stringParam(params, "projectId"), params.enabled); break;
        case "runScheduledTask": await this.hostState.runScheduledTask(stringParam(params, "taskId"), stringParam(params, "projectId")); break;
        case "editScheduledTask": {
          const request = this.hostState.scheduledTaskEditorRequest(params);
          if (this.viewActions.editScheduledTask) await this.viewActions.editScheduledTask(request, params.preview === true);
          else this.registry.postWhenReady(SIDEBAR_VIEW_ID, Events.editScheduledTask, request);
          break;
        }
        case "openSessionTab": {
          const threadId = stringParam(params, "threadId");
          if (params.environmentId !== undefined) {
            const environmentId = stringParam(params, "environmentId");
            if (!this.hostState.snapshot(viewId).threads.some(thread => thread.id === threadId && thread.environmentId === environmentId))
              throw new Error("This conversation is unavailable on that machine.");
          }
          if (this.viewActions.openSessionTab) await this.viewActions.openSessionTab(threadId, params.preview === true, viewId);
          else { await this.hostState.selectThread(threadId, viewId); await this.viewActions.openInTab?.(viewId); }
          break;
        }
        case "addSideChatContext": {
          const event = this.hostState.sideChatContext(viewId, id());
          const target = await this.viewActions.openSessionTab?.(event.draftKey, false, viewId);
          if (!target) throw new Error("Could not open the main chat.");
          this.registry.postWhenReady(target, Events.insertSideChatContext, event);
          break;
        }
        case "openTaskManager": await (await import("vscode")).commands.executeCommand("t3.webview.focus"); this.registry.postWhenReady(SIDEBAR_VIEW_ID, Events.showTaskManager, undefined); break;
        case "keepTab": await this.viewActions.keepTab?.(viewId); break;
        case "closeChatTab": this.viewActions.closeChatTab?.(viewId); break;
        case "closeTaskTab": this.viewActions.closeTaskTab?.(viewId); break;
        case "chatPrepared": this.registry.prepared(viewId, params); return { id: message.id };
        case "chatTab": {
          if (!this.viewActions.chatTab) throw new Error("Chat tabs are unavailable.");
          await this.viewActions.chatTab(viewId, params);
          return { id: message.id };
        }
        case "getState": break;
        case "listCopyableFiles": return { id: message.id, result: await this.hostState.listCopyableFiles(viewId) };
        case "searchThreads": {
          if (typeof params.query !== "string") throw new Error("Invalid search query.");
          return { id: message.id, result: await this.hostState.searchThreads(params.query, viewId) };
        }
        case "composerSuggestions": {
          if (typeof params.query !== "string" || typeof params.atPromptStart !== "boolean") throw new Error("Invalid composer query.");
          return { id: message.id, result: await this.hostState.composerSuggestions(stringParam(params, "kind"), params.query, params.atPromptStart, viewId) };
        }
        case "mentionScope": return { id: message.id, result: this.hostState.mentionScope(viewId) };
        case "machineFileState": return { id: message.id, result: await this.hostState.machineFileState(parseMachineFileRecord(params.record), viewId) };
        case "restoreComposerDraft": return { id: message.id, result: await this.hostState.restoreComposerDraft(stringParam(params, "draftKey"), viewId, params.hasKeys === true) };
        case "saveComposerDraft": {
          const key = stringParam(params, "draftKey");
          const draft = parseDraftTransfer(params, key, true); if (!draft) throw new Error("Invalid draft.");
          const selection = params.selection;
          if (selection !== undefined && (!isObject(selection) || !Number.isSafeInteger(selection.start) || !Number.isSafeInteger(selection.end) || Number(selection.start) < 0 || Number(selection.end) < Number(selection.start))) throw new Error("Invalid draft cursor.");
          this.hostState.saveComposerDraft(key, draft.draft, selection as { start: number; end: number } | undefined, viewId, parseDraftTransfer({ draftKey: key, draft: params.next }, key)?.draft, { hasKeys: params.hasKeys === true, taken: typeof params.taken === "string" ? params.taken : undefined });
          return { id: message.id, result: true };
        }
        case "composerState": {
          if ((params.active !== undefined && typeof params.active !== "boolean") || (params.touched !== undefined && typeof params.touched !== "boolean")) throw new Error("Invalid composer state.");
          if (params.touched === true) await this.viewActions.keepTab?.(viewId);
          await this.hostState.composerState(id(), params.active as boolean | undefined, params.touched === true, viewId); break;
        }
        case "uploadAttachment": {
          const base64 = stringParam(params, "base64");
          if (base64.length > Math.ceil(PROVIDER_SEND_TURN_MAX_FILE_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error("Invalid attachment data or file too large.");
          const bytes = Buffer.from(base64, "base64");
          return { id: message.id, result: await this.hostState.uploadAttachment(stringParam(params, "name"), stringParam(params, "mimeType"), bytes, viewId, params.threadId === undefined ? undefined : id(), params.slotKey === undefined ? undefined : stringParam(params, "slotKey"), params.pastedText === true) };
        }
        case "pickAttachments": {
          const vscode = await import("vscode");
          const files = await vscode.window.showOpenDialog({ title: "Attach files to T3 VSCode", openLabel: "Attach", canSelectFiles: true, canSelectFolders: false, canSelectMany: true, ...(params.picture === true ? { title: "Replace picture", openLabel: "Replace", canSelectMany: false, filters: { Pictures: ["png", "jpg", "jpeg", "gif", "webp", "heic", "heif"] } } : {}) });
          const attachments = []; const errors: string[] = []; const paths: string[] = [];
          const threadId = this.hostState.snapshot(viewId).activeThreadId;
          // The composer asks for this only in Full access; the host checks that and the conversation's machine itself.
          const localPaths = params.localPathFallback === true && this.hostState.localFilePathsAllowed(viewId);
          for (const file of files ?? []) {
            try {
              if (file.scheme !== "file") throw new Error("Choose a file on this machine.");
              const info = await stat(file.fsPath);
              if (localPaths && info.isFile() && info.size > PROVIDER_SEND_TURN_MAX_FILE_BYTES) { paths.push(file.fsPath); continue; }
              if (!info.isFile() || info.size > PROVIDER_SEND_TURN_MAX_FILE_BYTES) throw new Error("Choose a file of at most 50 MB.");
              const name = basename(file.fsPath), bytes = await readFile(file.fsPath);
              // Pictures go to the page first, which can make them smaller, and come back as an upload.
              attachments.push(imageMimeType({ name, mimeType: "" }) !== null || isHeicImage({ name, mimeType: "" }) ? { name, base64: bytes.toString("base64") } : await this.hostState.uploadAttachment(name, "", bytes, viewId, threadId));
            } catch (cause) { errors.push(`${basename(file.fsPath)}: ${cause instanceof Error ? cause.message : String(cause)}`); }
          }
          // Uploads take time: a conversation, machine or permission change meanwhile withdraws the paths.
          if (paths.length && (this.hostState.snapshot(viewId).activeThreadId !== threadId || !this.hostState.localFilePathsAllowed(viewId))) {
            errors.push(...paths.map((path) => `${basename(path)}: Not added; the chat moved to another machine or left Full access.`)); paths.length = 0;
          }
          return { id: message.id, result: { attachments, errors, paths } };
        }
        case "releaseAttachment": await this.hostState.releaseAttachment(stringParam(params, "attachmentId"), viewId); break;
        case "mcpAppRequest": return { id: message.id, result: await this.hostState.mcpAppRequest(id(),
          { sourceThreadId: stringParam(params, "sourceThreadId"), itemId: stringParam(params, "itemId") },
          stringParam(params, "appMethod"), params.input, {
            confirm: async (text) => (await (await import("./nativeUi.js")).showWarningMessage(text, { modal: true }, "Allow")) === "Allow",
            confirmTool: async (text) => {
              const choice = await (await import("./nativeUi.js")).showWarningMessage(text, { modal: true, detail: "Allowing for this session covers later calls to this tool with any arguments, until the window reloads or reconnects." }, "Allow once", "Allow for this session");
              return choice === "Allow for this session" ? "session" : choice === "Allow once" ? "once" : "deny";
            },
            openLink: async (url) => { await this.openLink(url, id()); },
            saveFile: async (name, bytes) => {
              const vscode = await import("vscode");
              const destination = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(name), title: "Save MCP app file" });
              if (!destination) throw new Error("Declined by the user.");
              await vscode.workspace.fs.writeFile(destination, bytes);
            },
          }, viewId) };
        case "chatAsset": {
          const reference = paramsObject(params.reference);
          const kind = stringParam(reference, "kind");
          const assetReference = kind === "html" && typeof reference.attachmentId === "string" ? { kind, attachmentId: reference.attachmentId } as const : (kind === "html" || kind === "mcp-app") ? { kind } as const : kind === "attachment" ? { kind, attachmentId: stringParam(reference, "attachmentId") } as const : kind === "media" ? { kind, path: stringParam(reference, "path") } as const
            : kind === "tool-output-image" ? { kind, index: Number(reference.index) } as const : null;
          if (!assetReference) throw new Error("Unsupported chat asset.");
          return { id: message.id, result: await this.hostState.chatAsset(id(), { sourceThreadId: stringParam(params, "sourceThreadId"), itemId: stringParam(params, "itemId") }, assetReference, viewId) };
        }
        case "conversationPullRequest": return { id: message.id, result: await this.hostState.conversationPullRequest(id(), stringParam(params, "operation"), Number(params.number), stringParam(params, "url")) };
        case "refreshUsage": await this.hostState.refreshUsage(); break;
        case "turnDiffSummary": {
          const sourceThreadId = stringParam(params, "sourceThreadId"), itemId = stringParam(params, "itemId");
          const [diff, merges] = await Promise.all([
            this.hostState.prepareTurnDiff(id(), sourceThreadId, itemId, viewId).catch(() => null),
            this.hostState.turnDiffMerges(id(), sourceThreadId, itemId, viewId).catch(() => []),
          ]);
          if (!diff && !merges.length) throw new Error("This turn's diff is not available.");
          const summarize = (files: NonNullable<typeof diff>["files"]) => files.map((file) => ({ path: file.newPath, additions: file.additions, deletions: file.deletions }));
          return { id: message.id, result: { cwd: diff?.cwd ?? merges[0]!.cwd, branch: diff?.branch ?? "", files: diff ? summarize(diff.files) : [],
            ...(merges.length ? { merges: merges.map((merge) => ({ sourceThreadId: merge.sourceThreadId, sourceTitle: merge.sourceTitle, sourceBranch: merge.sourceBranch, destinationBranch: merge.destinationBranch, appliedAt: merge.appliedAt, files: merge.files })) } : {}) } };
        }
        case "openTurnDiff": {
          if (params.path !== undefined && typeof params.path !== "string") throw new Error("Invalid diff path.");
          const diff = await this.hostState.prepareTurnDiff(id(), stringParam(params, "sourceThreadId"), stringParam(params, "itemId"), viewId);
          await this.openDiff(diff, (file) => this.hostState.loadTurnDiffFile(diff, file, viewId), params.path as string | undefined); break;
        }
        case "openMergeDiff": {
          const threadId = id(), appliedAt = stringParam(params, "appliedAt"), path = stringParam(params, "path");
          const merge = await this.hostState.mergePatchFile(threadId, appliedAt, path);
          const diff: TurnDiff = { threadId, title: merge.sourceTitle, turnNumber: 0, displayLabel: `Merged from ${merge.sourceTitle}`, cwd: merge.cwd, baseRef: "merge-patch", headRef: "merge-patch",
            files: [{ additions: 0, deletions: 0, oldPath: path, newPath: path, changeType: "change" }] };
          await this.openDiff(diff, async () => ({ oldContents: "This merge was applied to the working tree without a saved \"before\" snapshot; showing the recorded patch instead.", newContents: merge.patchText }));
          break;
        }
        // Sent by the webview itself when its document takes focus, so it is the only report of keyboard focus.
        case "focusView": this.registry.focus(viewId); this.registry.setKeyboardFocus(viewId, true); break;
        case "blurView": this.registry.setKeyboardFocus(viewId, false); break;
        case "loadArchive": await this.hostState.loadArchive(); break;
        case "selectThread": await this.hostState.selectThread(id(), viewId); break;
        case "newThread": await this.hostState.startNewChat(params.projectId === undefined ? undefined : stringParam(params, "projectId"), viewId); break;
        case "newChatTab": {
          if (!this.viewActions.newChatTab) throw new Error("New chat tabs are unavailable in this view.");
          await this.viewActions.newChatTab(viewId, params.noProject === true ? null : params.projectId === undefined ? undefined : stringParam(params, "projectId")); return { id: message.id };
        }
        case "saveChatColumns": await this.hostState.saveChatColumns(params.choice); break;
        case "saveQuestionWindow": await this.hostState.saveQuestionWindow(params.value); break;
        case "openProjectFolder": {
          const folder = this.hostState.projectFolder(stringParam(params, "groupId"));
          const vscode = await import("vscode");
          await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(folder), { forceReuseWindow: true });
          return { id: message.id };
        }
        case "workspaceAction": {
          if (!this.viewActions.workspaceAction || !this.hostState.snapshot(viewId).fork) throw new Error("Workspaces need Fork Features.");
          await this.viewActions.workspaceAction(stringParam(params, "action"), params.id === undefined ? undefined : stringParam(params, "id"));
          break;
        }
        case "chooseProject": await this.hostState.chooseProject(params.projectId === undefined ? undefined : stringParam(params, "projectId"), viewId); break;
        case "chooseMachine": await this.hostState.chooseMachine(stringParam(params, "environmentId"), viewId); break;
        case "startClone": {
          if (params.protocol !== "ssh" && params.protocol !== "https") throw new Error("Choose SSH or HTTPS.");
          if (!Array.isArray(params.files) || !params.files.every((file) => typeof file === "string") || params.files.length > 200) throw new Error("Invalid files to copy.");
          const input = { environmentId: stringParam(params, "environmentId"), destinationPath: stringParam(params, "destinationPath"), protocol: params.protocol as "ssh" | "https", files: params.files as string[] };
          await this.hostState.startClone(input, viewId);
          break;
        }
        case "cloneAction": await this.hostState.cloneAction(stringParam(params, "action"), viewId); break;
        case "sendMessage": {
          const { attachmentIds, references, replies, threadRecords, machineFiles } = messageParts(params);
          const sideChat = await this.hostState.sendDraft(stringParam(params, "text"), params.threadId === undefined ? undefined : id(), viewId, params.mode === undefined ? "auto" : stringParam(params, "mode"), attachmentIds, references, replies, threadRecords, params.fromQuestion === true, machineFiles);
          if (sideChat && this.viewActions.openSessionTab) {
            try { await this.viewActions.openSessionTab(sideChat, false, viewId); }
            catch (cause) { void (await import("./nativeUi.js")).showErrorMessage(cause instanceof Error ? cause.message : "Could not open the side chat."); }
          }
          break;
        }
        case "saveSessionDraft": {
          const { attachmentIds, references, replies, threadRecords, machineFiles } = messageParts(params);
          await this.hostState.saveSessionDraft(id(), stringParam(params, "draftId"), sendAtParam(params) ?? null, stringParam(params, "text"), viewId, attachmentIds, references, replies, threadRecords, machineFiles); break;
        }
        case "draftAction": await this.hostState.draftAction(id(), stringParam(params, "draftId"), stringParam(params, "action"), sendAtParam(params), viewId); break;
        case "openSessionDraft": return { id: message.id, result: await this.hostState.openSessionDraft(id(), stringParam(params, "draftId"), viewId) };
        case "takeUnsent": return { id: message.id, result: await this.hostState.takeUnsent(id(), viewId, params.both === true) };
        case "readUnsent": return { id: message.id, result: this.hostState.readUnsent(id(), viewId) };
        case "keepUnsent": this.hostState.keepUnsent(id(), Number(params.revision), viewId); break;
        case "dropUnsent": this.hostState.dropUnsent(stringParam(params, "id")); break;
        case "removeOpenedDraft": {
          if (!Number.isSafeInteger(params.revision)) throw new Error("Invalid draft.");
          await this.hostState.removeOpenedDraft(id(), stringParam(params, "draftId"), params.revision as number, viewId); break;
        }
        case "stopSubagent": await this.hostState.stopSubagent(id(), stringParam(params, "subagentId"), params.name === undefined ? null : stringParam(params, "name")); break;
        case "reorderPins": {
          if (params.beforeThreadId !== null && typeof params.beforeThreadId !== "string") throw new Error("Invalid pinned destination.");
          await this.hostState.reorderPins(id(), params.beforeThreadId as string | null); break;
        }
        case "queueAction": {
          if (params.beforeRunId !== undefined && params.beforeRunId !== null && typeof params.beforeRunId !== "string") throw new Error("Invalid queue destination.");
          await this.hostState.queueAction(id(), stringParam(params, "action"), typeof params.runId === "string" ? params.runId : undefined, typeof params.text === "string" ? params.text : undefined,
            params.beforeRunId as string | null | undefined, viewId, typeof params.choice === "string" ? params.choice : undefined, typeof params.writtenAt === "string" ? params.writtenAt : undefined); break;
        }
        case "reconnect": await this.hostState.reconnect(); break;
        case "startServer": await this.hostState.startServer(); break;
        case "startPairing": await this.hostState.pairNow(); break;
        case "setModel": await this.hostState.setModel(params.threadId === undefined ? undefined : id(), params.modelSelection, viewId); break;
        case "setModelOption": await this.hostState.setModelOption(params.threadId === undefined ? undefined : id(), stringParam(params, "optionId"), params.value, viewId); break;
        case "toggleFavoriteModel": await this.hostState.toggleFavoriteModel(stringParam(params, "instanceId"), stringParam(params, "model"), viewId); break;
        case "setModelVisibility": await this.hostState.setModelVisibility(stringParam(params, "instanceId"), stringParam(params, "model"), params.visible, viewId); break;
        case "reorderModel": await this.hostState.reorderModel(stringParam(params, "instanceId"), stringParam(params, "model"), params.before, params.order, viewId); break;
        case "moveModel": await this.hostState.moveModel(stringParam(params, "instanceId"), stringParam(params, "model"), params.direction, viewId); break;
        case "setModes": await this.hostState.setModes(params.threadId === undefined ? undefined : id(), params, viewId); break;
        case "openSettings": await this.showSettings(); break;
        case "forceStop": await this.hostState.forceStop(id(), stringParam(params, "runId")); break;
        case "interrupt": await this.hostState.interrupt(id(), params.everything === true, params.name === undefined ? null : stringParam(params, "name")); break;
        case "respondToRequest": {
          if (params.decision !== undefined && typeof params.decision !== "string") throw new Error("Invalid approval decision.");
          if (params.feedback !== undefined && typeof params.feedback !== "string") throw new Error("Invalid approval feedback.");
          if (params.answers !== undefined && !isObject(params.answers)) throw new Error("Invalid answers.");
          await this.hostState.respondToRequest({ threadId: id(), requestId: stringParam(params, "requestId"),
            ...(params.decision !== undefined ? { decision: params.decision } : {}),
            ...(typeof params.feedback === "string" ? { feedback: params.feedback } : {}),
            ...(isObject(params.answers) ? { answers: params.answers } : {}) }, viewId);
          break;
        }
        case "refreshPeerLinks": await this.hostState.refreshPeerLinks(typeof params.threadId === "string" ? id() : undefined); break;
        case "answerLinkRequest": {
          let input: PeerLinkRequestAnswerInput;
          try { input = Schema.decodeUnknownSync(PeerLinkRequestAnswerInput)({ threadId: id(), turnItemId: params.turnItemId, answer: params.answer }); }
          catch { throw new Error("Invalid link answer."); }
          await this.hostState.answerLinkRequest(input);
          break;
        }
        case "answerSecretRequest": {
          // Params carry the secret: validate shape only, never echo, log or retain them.
          const answer = params.answer;
          if (!isObject(answer) || (answer.type !== "save" && answer.type !== "decline")) throw new Error("Invalid secret answer.");
          if (answer.type === "save" && (typeof answer.secret !== "string" || !answer.secret.trim())) throw new Error("Enter the secret.");
          await this.hostState.answerSecretRequest({ threadId: id(), turnItemId: stringParam(params, "turnItemId"),
            answer: answer.type === "save" ? { type: "save", secret: (answer.secret as string).trim() } : { type: "decline" } });
          break;
        }
        case "editAnswer": return { id: message.id, result: this.hostState.editAnswer(viewId, answer(), Number(params.revision), params.edit) };
        case "answerFile": return { id: message.id, result: this.hostState.answerFile(viewId, answer(), stringParam(params, "key")) };
        case "firstQuestionWindow": return { id: message.id, result: this.hostState.firstQuestionWindow(answer()) };
        case "deleteAnswer": this.hostState.deleteAnswer(viewId, answer()); break;
        case "submitAnswer": {
          const sideChat = await this.hostState.submitAnswer(viewId, answer(), Number(params.revision), params.side === undefined ? undefined : stringParam(params, "side"));
          if (sideChat) await this.viewActions.openSessionTab?.(sideChat, false, viewId);
          break;
        }
        case "reopenQuestion": await this.hostState.reopenQuestion(id(), stringParam(params, "requestId")); break;
        case "dismissRequest": await this.hostState.dismissRequest(id(), stringParam(params, "requestId")); break;
        case "loadHistory": await this.hostState.loadHistory(id()); break;
        case "loadItemDetail": await this.hostState.loadItemDetail(id(), stringParam(params, "sourceThreadId"), stringParam(params, "itemId")); break;
        case "answeredQuestion": return { id: message.id, result: await this.hostState.answeredQuestion(id(), { sourceThreadId: stringParam(params, "sourceThreadId"), itemId: stringParam(params, "itemId") }) };
        case "createGuestShare": return { id: message.id, result: await this.hostState.createGuestShare(id()) };
        case "threadAction":
          if (params.title !== undefined && typeof params.title !== "string") throw new Error("Invalid thread title.");
          await this.performThreadAction(id(), stringParam(params, "action"), typeof params.value === "string" ? params.value : typeof params.title === "string" ? params.title : undefined, viewId); break;
        case "forkFromResponse": await this.hostState.forkFromResponse(id(), stringParam(params, "sourceThreadId"), stringParam(params, "itemId"), viewId); break;
        case "forkLatest": await this.hostState.forkLatest(id(), viewId); break;
        case "revertConversation": {
          const threadId = id();
          const { text } = await this.hostState.revertConversation(threadId, stringParam(params, "sourceThreadId"), stringParam(params, "itemId"), viewId);
          // Attachments and inline references do not survive the rewind; the original text does.
          this.registry.postWhenReady(viewId, Events.initializeDraft, { draftKey: threadId, draft: { text, contexts: [] }, above: true });
          break;
        }
        case "dismissRewindMarker": await this.hostState.dismissRewindMarker(id(), viewId); break;
        case "restorePreview": return { id: message.id, result: await this.hostState.restorePreview(id(), stringParam(params, "sourceThreadId"), this.restoreLocator(params), viewId) };
        case "restoreFiles": {
          if (!Array.isArray(params.keep) || !params.keep.every((path) => typeof path === "string")) throw new Error("Invalid files to keep.");
          if (params.mode !== "keep" && params.mode !== "everything") throw new Error("Invalid restore mode.");
          return { id: message.id, result: await this.hostState.restoreFiles(id(), stringParam(params, "sourceThreadId"), this.restoreLocator(params), params.keep, params.mode, viewId) };
        }
        case "openRestoreDiff": {
          const result = await this.hostState.restoreDiffFile(id(), stringParam(params, "sourceThreadId"), this.restoreLocator(params), stringParam(params, "path"), viewId);
          const file: TurnDiffFile = { additions: 0, deletions: 0, oldPath: result.path, newPath: result.path, changeType: "change" };
          const diff: TurnDiff = { threadId: id(), title: "Restore preview", turnNumber: 0, displayLabel: `Restore preview · ${result.path}`, cwd: result.cwd, baseRef: "", headRef: "", files: [file] };
          await this.openDiff(diff, async () => ({ oldContents: result.oldContents, newContents: result.newContents }));
          break;
        }
        case "compareRestoredFile": {
          const result = await this.hostState.compareRestoredFile(id(), stringParam(params, "path"), stringParam(params, "yoursPath"), viewId);
          const file: TurnDiffFile = { additions: 0, deletions: 0, oldPath: result.path, newPath: result.path, changeType: "change" };
          const diff: TurnDiff = { threadId: id(), title: "Restore comparison", turnNumber: 0, displayLabel: `Restored vs. yours · ${result.path}`, cwd: result.cwd, baseRef: "", headRef: "", files: [file] };
          await this.openDiff(diff, async () => ({ oldContents: result.oldContents, newContents: result.newContents }));
          break;
        }
        case "openInTab": {
          if (params.ownWindow === true) {
            if (!isObject(params.question)) throw new Error("Choose a question.");
            await this.viewActions.openQuestionWindow?.(viewId, { threadId: stringParam(params.question, "threadId"), requestId: stringParam(params.question, "requestId") }); break;
          }
          const transfer = parseDraftTransfer(params, this.hostState.snapshot(viewId).activeThreadId ?? "new");
          if (this.viewActions.openInTab) {
            const opened = await this.viewActions.openInTab(viewId, transfer);
            // The renderer's own card, handed to the renderer of the tab; it never becomes a host action.
            if (isObject(params.question) && typeof opened === "string") this.registry.postWhenReady(opened, Events.openQuestion, params.question);
          }
          else await (await import("vscode")).commands.executeCommand("t3-vscode.openExistingChatInTab", viewId);
          break;
        }
        case "watchSessions": {
          const ids = Array.isArray(params.threadIds) ? params.threadIds.filter((id): id is string => typeof id === "string") : [];
          await this.hostState.watchSessions(ids, viewId); break;
        }
        case "setUsagePanelAccounts": {
          if (params.value !== "pooled" && params.value !== "perAccount") throw new Error("Invalid usage display.");
          await this.hostState.setUsagePanelAccounts(params.value); break;
        }
        case "configureUsage":
          if (this.viewActions.configureUsage) await this.viewActions.configureUsage();
          else await (await import("vscode")).commands.executeCommand("t3-vscode.configureUsage");
          break;
        case "showUsage":
          if (params.accountKey !== undefined && typeof params.accountKey !== "string") throw new Error("Invalid usage account.");
          if (this.viewActions.showUsage) await this.viewActions.showUsage(viewId, params.accountKey as string | undefined);
          else await (await import("vscode")).commands.executeCommand("t3-vscode.showUsage", params.accountKey);
          break;
        case "storePastedSecret": {
          // Never echo the value: an error that quoted it would reach logs and notifications.
          const value = typeof params.value === "string" ? params.value.trim() : "";
          if (!value || value.length > 4096) throw new Error("Paste a key of at most 4,096 characters.");
          return { id: message.id, result: await this.hostState.storePastedSecret(value, viewId) };
        }
        case "nameStop": return { id: message.id, result: await this.hostState.nameStop(id(), { everything: params.everything === true, ...(params.subagentId === undefined ? {} : { subagentId: stringParam(params, "subagentId") }) }) };
        case "threadLink": return { id: message.id, result: this.hostState.threadLink(stringParam(params, "threadId")) };
        case "childRequestDetail": return { id: message.id, result: await this.hostState.childRequestDetail(stringParam(params, "threadId"), stringParam(params, "requestId"), viewId) };
        case "openWebUi": await (await import("vscode")).env.openExternal((await import("vscode")).Uri.parse(this.hostState.webUiUrl(viewId))); break;
        case "copyText": {
          if (typeof params.text !== "string") throw new Error("Invalid text.");
          await (await import("vscode")).env.clipboard.writeText(params.text); break;
        }
        case "codeTheme": {
          if (typeof params.id !== "string") throw new Error("Invalid theme.");
          return { id: message.id, result: await (await import("./codeTheme.js")).activeCodeTheme(params.id) };
        }
        case "saveImage": {
          // The webview re-encodes the displayed image as PNG; the host only owns the file dialog and the write.
          const vscode = await import("vscode");
          const bytes = parseImageBytes(params.data);
          // A bare file name resolves to the filesystem root; start the dialog in the home folder.
          const destination = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(join(homedir(), imageFileName(params.name))), filters: { Images: ["png"] }, title: "Save image" });
          if (destination) await vscode.workspace.fs.writeFile(destination, bytes);
          break;
        }
        case "openImage": {
          const vscode = await import("vscode");
          const threadId = typeof params.threadId === "string" ? params.threadId : this.hostState.snapshot(viewId).activeThreadId ?? undefined;
          if (typeof params.path === "string") {
            // A workspace image resolves exactly as a chat file link does, so it cannot name a path a link could not.
            const link = resolveChatFileLink(params.path, this.hostState.workspaceForThread(threadId), this.hostState.isRemoteThread(threadId) ? null : undefined);
            await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(this.hostState.localPathForThread(threadId, link.path)));
            break;
          }
          // An image with no file behind it (tool output, an attachment) opens from a private temp copy.
          const bytes = parseImageBytes(params.data);
          // A fresh, unpredictable 0700 folder directly under the temp dir: a fixed shared parent could
          // be created first by another user on a shared machine.
          this.imageFolder ??= mkdtemp(join(tmpdir(), "t3-vscode-image-")).catch((cause: unknown) => { this.imageFolder = undefined; throw cause; });
          const file = join(await this.imageFolder, `${++this.imageCount}-${imageFileName(params.name)}`);
          await writeFile(file, bytes, { mode: 0o600 });
          await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(file));
          break;
        }
        case "openUpdatePage": {
          const link = params.href === undefined ? this.hostState.updatePageLink(stringParam(params, "threadId"), stringParam(params, "pageId")) : parseUpdateLinkHref(stringParam(params, "href")); if (!link) throw new Error("Invalid update page link.");
          await this.viewActions.openUpdatePage?.(link); break;
        }
        case "readUpdatePage": return { id: message.id, result: await this.hostState.readUpdatePage(viewId) };
        case "settleUpdatePage": await this.hostState.settleUpdatePage(viewId, params.isSettled === true); break;
        case "openLink": {
          const href = stringParam(params, "href"), threadId = typeof params.threadId === "string" ? params.threadId : this.hostState.snapshot(viewId).activeThreadId ?? undefined;
          const attached = attachedFileName(href); if (attached === null) { await this.openLink(href, threadId); break; }
          const found = threadId === undefined ? undefined : this.hostState.attachedPdf(threadId, attached);
          if (!found) throw new Error(`${attached} is not attached to a message of this session that is loaded.`);
          await this.openAttachedPdf(threadId!, found.source, found.attachment, viewId); break;
        }
        case "openAttachedPdf": await this.openAttachedPdf(id(), { sourceThreadId: stringParam(params, "sourceThreadId"), itemId: stringParam(params, "itemId") }, { attachmentId: stringParam(params, "attachmentId"), name: stringParam(params, "name") }, viewId); break;
      }
      return { id: message.id, state: this.hostState.snapshot(viewId) };
    } catch (cause) { return { id: message.id, error: cause instanceof Error ? cause.message : String(cause) }; }
  }
  /** A restore target is either the hovered user message, or (from a rewind marker) a checkpoint remembered directly. */
  private restoreLocator(params: Record<string, unknown>): { itemId: string } | { checkpointId: string; scopeId: string } {
    if (typeof params.itemId === "string") return { itemId: params.itemId };
    return { checkpointId: stringParam(params, "checkpointId"), scopeId: stringParam(params, "scopeId") };
  }
  private nativeWorktreePort(): WorktreeNativePort {
    return {
      confirm: async (message, detail, action) => (await (await import("./nativeUi.js")).showWarningMessage(message, { modal: true, detail }, action)) === action,
      openWindow: async (path) => { const vscode = await import("vscode"); return vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(path), { forceNewWindow: true }); },
      terminal: async (command) => { const vscode = await import("vscode"); const terminal = vscode.window.createTerminal({ name: command.title, cwd: command.cwd, shellPath: command.executable, shellArgs: command.args, env: command.env }); terminal.show(); },
      openDiff: this.openDiff,
    };
  }
  private async openAttachedPdf(id: string, source: ChatAssetSource, pdf: AttachedPdf, viewId: string): Promise<void> {
    const { url } = await this.hostState.chatAsset(id, source, { kind: "attachment", attachmentId: pdf.attachmentId }, viewId), vscode = await import("vscode");
    await this.attachedPdfs.open(pdf, url, {
      hasViewer: () => vscode.extensions.all.some(({ packageJSON }) => ((packageJSON as { contributes?: { customEditors?: ReadonlyArray<{ selector?: ReadonlyArray<{ filenamePattern?: string }> }> } }).contributes?.customEditors ?? [])
        .some(({ selector }) => selector?.some(({ filenamePattern }) => /\bpdf\b/i.test(filenamePattern ?? "")))),
      open: (path) => vscode.commands.executeCommand("vscode.open", vscode.Uri.file(path)),
      openExternal: (href) => vscode.env.openExternal(vscode.Uri.parse(href)),
    });
  }
  private async openLink(href: string, threadId?: string): Promise<void> {
    const vscode = await import("vscode");
    if (/^https?:\/\//i.test(href)) { await vscode.env.openExternal(vscode.Uri.parse(href)); return; }
    const link = resolveChatFileLink(href, this.hostState.workspaceForThread(threadId), this.hostState.isRemoteThread(threadId) ? null : undefined);
    const target = { ...link, path: this.hostState.localPathForThread(threadId, link.path) };
    const uri = vscode.Uri.file(target.path);
    // The @ menu offers directories beside files, and a directory has no document to show. A link
    // that names a position is already known to be a file, so it never pays for the extra stat.
    const stat = target.line ? undefined : await Promise.resolve(vscode.workspace.fs.stat(uri)).catch(() => undefined);
    if (stat && stat.type & vscode.FileType.Directory) { await vscode.commands.executeCommand("revealInExplorer", uri); return; }
    if (/\.vsix$/i.test(target.path)) { await vscode.commands.executeCommand("revealFileInOS", uri); return; }
    // Not a text: the editor for it opens it.
    if (/\.pdf$/i.test(target.path)) { await vscode.commands.executeCommand("vscode.open", uri); return; }
    const document = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(document, { preview: true });
    if (target.line) {
      const position = new vscode.Position(target.line - 1, (target.column ?? 1) - 1);
      const end = target.endLine ? new vscode.Position(target.endLine - 1, target.endColumn === undefined ? document.lineAt(Math.min(document.lineCount - 1, target.endLine - 1)).text.length : target.endColumn - 1) : position;
      editor.selection = new vscode.Selection(position, end); editor.revealRange(new vscode.Range(position, end));
    }
  }
  pushState(): void { this.registry.pushStates((viewId) => this.hostState.snapshot(viewId)); }
}
