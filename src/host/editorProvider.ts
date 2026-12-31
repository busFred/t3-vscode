import * as vscode from "vscode";
import * as nativeUi from "./nativeUi.js";
import { createHash } from "node:crypto";
import { BridgeHandler, WebviewRegistry } from "./bridge.js";
import { HostState, SIDEBAR_VIEW_ID } from "./hostState.js";
import { Events, type ChatPosition, type ChatTab, type HostStateSnapshot } from "../shared/bridge.js";
import type { FileReference } from "../shared/composerContext.js";
import type { DraftTransfer } from "../shared/viewDraft.js";
import type { ScheduledTaskEditorRequest } from "../shared/scheduledTasks.js";
import type { QuestionPlace } from "../shared/questionWindow.js";
import { parseUpdateLinkHref, updateLinkHref, type UpdateLink } from "@t3tools/shared/updateLinks";
import { answerWords } from "../shared/heldAnswers.js";
import { usageAccounts } from "../shared/usage.js";

export interface ChosenChat { readonly id: string; readonly threadId: string | undefined }

/**
 * Sidebar WebviewViewProvider + editor-tab WebviewPanel host. Same HTML, same
 * bundle, same BridgeHandler — only the container differs (architecture doc §5).
 * Sessions manages navigation. Editor tabs and the optional secondary view share the chat UI.
 */
export class T3WebviewProvider implements vscode.WebviewViewProvider, vscode.CustomReadonlyEditorProvider, vscode.WebviewPanelSerializer {
  private chat: { view: vscode.WebviewView; id: string; binding: vscode.Disposable } | undefined;
  private readonly chatReady = new Set<() => void>();
  private tabs: ChatTab[] = [];
  private readonly positions = new Map<string, ChatPosition>();
  private openingEmpty = false;
  private restorePending = false;
  private restoreTarget: ChatTab | undefined;
  private activeTab: ChatTab | undefined;
  private workspaceScope: string | undefined;
  private get useChatView(): boolean {
    return vscode.workspace.getConfiguration("t3-vscode").get("chatLocation") === "secondarySideBar";
  }

  resolveChatView(view: vscode.WebviewView): void {
    const id = `chat_${crypto.randomUUID()}`;
    this.restorePending = !!this.selectionStorage?.get("sidebarChats");
    const empty = this.openingEmpty || this.restorePending;
    this.host.registerView(id, empty ? undefined : SIDEBAR_VIEW_ID);
    if (!empty) this.tabs = [this.tab(id)];
    view.webview.options = this.webviewOptions();
    this.bindChat(view, id, false);
    const sync = () => {
      if (this.chat?.view !== view) return;
      this.host.setViewVisible(this.chat.id, view.visible);
      this.registry.setVisible(this.chat.id, view.visible);
    };
    view.onDidChangeVisibility(sync);
    view.onDidDispose(() => {
      if (this.chat?.view !== view) return;
      const active = this.chat.id;
      this.chat.binding.dispose();
      this.chat = undefined;
      this.registry.remove(active);
      for (const tab of new Set([active, ...this.tabs.map(t => t.id)])) {
        this.positions.delete(tab);
        void this.host.removeView(tab).catch(error => nativeUi.showErrorMessage(String(error)));
      }
      this.tabs = []; this.activeTab = undefined; this.restoreTarget = undefined;
    });
    view.webview.html = this.htmlFor(view.webview, "panel", true);
    this.updateChatTitles(this.host.snapshot());
    for (const ready of this.chatReady) ready();
  }

  private tab(id: string): ChatTab {
    const threadId = this.host.selectedThreadId(id);
    return threadId ? { id, threadId } : { id };
  }
  private bindChat(view: vscode.WebviewView, id: string, ready: boolean): void {
    this.activeTab = this.tabs.find(tab => tab.id === id);
    this.restoreTarget = undefined;
    this.chat = { view, id, binding: this.bridge.attach(view.webview, id, true) };
    this.registry.add(id, view.webview);
    const position = this.positions.get(id);
    this.registry.present(view.webview, { id, tabs: this.tabs, ...(position ? { position } : {}) });
    this.host.setViewVisible(id, view.visible);
    this.registry.setVisible(id, view.visible);
    if (ready) {
      this.registry.postState(id, key => this.host.snapshot(key));
      this.registry.markReady(id);
    }
  }

  private updateChatTitles(state: HostStateSnapshot): void {
    if (state.phase !== "ready") return;
    this.workspaceScope = state.environment?.environmentId;
    if (!this.chat) return;
    if (this.restorePending) {
      this.restorePending = false;
      const saved = this.selectionStorage?.get<{ scope: string; active: number; threads: string[] }>("sidebarChats");
      if (saved && saved.scope === this.workspaceScope && Array.isArray(saved.threads)) {
        this.tabs = saved.threads.filter(id => typeof id === "string" && id).map(threadId => {
          const id = `chat_${crypto.randomUUID()}`;
          this.host.restoreParkedChat(id, threadId);
          return { id, threadId };
        });
        this.restoreTarget = this.tabs[saved.active] ?? this.tabs[0];
        this.registry.updateTabs(this.chat.view.webview, this.tabs);
        this.registry.postWhenReady(this.chat.id, Events.chatTabs, this.tabs);
      }
    }
    // A restored remote or archived conversation may not be in the initial shell.
    const target = this.restoreTarget;
    if (target && state.threads.some(thread => thread.id === target.threadId)) {
      this.restoreTarget = undefined;
      void this.enqueue(async () => {
        if (this.chat && !this.activeTab && this.tabs.includes(target)) await this.activateChat(target.id);
      }).catch(error => nativeUi.showErrorMessage(String(error)));
    }
    // Only the active thread can change through History or the first send on a paired machine.
    const active = this.activeTab;
    if (active && active.threadId !== this.host.selectedThreadId(active.id)) {
      const next = this.tab(active.id);
      this.tabs = this.tabs.map(tab => tab === active ? next : tab);
      this.activeTab = next;
      this.tabsChanged();
      void this.host.syncSidebarSelection(active.id).catch(error => nativeUi.showErrorMessage(String(error)));
    }
  }
  private tabsChanged(send = true): void {
    if (!this.chat) return;
    if (send) {
      this.registry.updateTabs(this.chat.view.webview, this.tabs);
      this.registry.postWhenReady(this.chat.id, Events.chatTabs, this.tabs);
    }
    const saved = this.tabs.filter(tab => tab.threadId);
    const active = this.activeTab ? saved.indexOf(this.activeTab) : -1;
    void this.selectionStorage?.update("sidebarChats", saved.length ? { scope: this.workspaceScope, active, threads: saved.map(t => t.threadId) } : undefined);
    void vscode.commands.executeCommand("setContext", "t3-vscode.hasSidebarChats", this.tabs.length > 0);
  }

  private async showChat(empty = false): Promise<string> {
    if (this.chat) this.chat.view.show(false);
    else {
      this.openingEmpty = empty;
      try {
        await vscode.commands.executeCommand("setContext", "t3-vscode.hasSidebarChats", true);
        await vscode.commands.executeCommand("t3.chat.focus");
        // VS Code may finish the focus command before resolving a cold webview.
        if (!this.chat) await new Promise<void>((resolve) => {
          const done = () => { clearTimeout(timer); this.chatReady.delete(done); resolve(); };
          const timer = setTimeout(done, 5000);
          this.chatReady.add(done);
        });
      } finally { this.openingEmpty = false; }
    }
    if (!this.chat) throw new Error("Open T3 Chat in the Secondary Side Bar and try again.");
    this.registry.focus(this.chat.id);
    return this.chat.id;
  }

  /** Rebind the one sidebar renderer. Its previous owner keeps its draft lease and machine choices. */
  private async activateChat(id: string, remove?: string): Promise<void> {
    const chat = this.chat;
    if (!chat || chat.id === id) return;
    const old = chat.id, keepOld = old !== remove && !!this.activeTab;
    const panel = this.panels.get(id);
    const next = this.tabs.find(t => t.id === id);
    if (next?.threadId && !this.host.viewTitle(id).activeThreadId) throw new Error("This conversation is currently unavailable. Reconnect its machine and try again.");
    let selectionStarted = false;
    try {
      if (next) await this.host.setChatParked(id, false);
      if (panel) this.positions.set(id, await this.registry.prepareChat(id));
      if (this.activeTab) this.positions.set(old, await this.registry.prepareChat(old));
      selectionStarted = true;
      await this.host.syncSidebarSelection(id);
      if (keepOld) await this.host.setChatParked(old, true);
      if (chat !== this.chat || (panel && this.panels.get(id) !== panel)) throw new Error("The conversation closed.");
    } catch (error) {
      this.registry.resumeChat(old);
      if (panel) this.registry.resumeChat(id);
      try {
        if (chat === this.chat && selectionStarted) {
          this.host.setViewVisible(old, chat.view.visible);
          if (keepOld) await this.host.setChatParked(old, false);
          if (chat === this.chat) await this.host.syncSidebarSelection(old);
        }
      } finally {
        if (chat === this.chat && next) await this.host.setChatParked(id, true);
      }
      throw error;
    }
    const ready = this.registry.isReady(old);
    chat.binding.dispose();
    this.registry.remove(old);
    this.host.setViewVisible(old, false);
    if (panel) {
      this.panels.delete(id);
      this.editorUris.delete(id);
      this.registry.remove(id);
      panel.dispose();
    }
    if (remove) this.tabs = this.tabs.filter(t => t.id !== remove);
    if (!next && !remove) this.tabs = [...this.tabs, this.tab(id)];
    this.bindChat(chat.view, id, ready);
    this.registry.focus(id);
    this.tabsChanged(false);
    if (!keepOld && old !== remove) {
      await this.host.removeView(old);
    }
  }
  async chatTab(source: string, params: Record<string, unknown>): Promise<void> {
    return this.enqueue(async () => {
      if (params.action === "sidebar") return this.movePanel(source);
      const tab = this.tabs.find(t => t.id === params.id);
      if (source !== this.chat?.id || !tab) throw new Error("This chat tab has closed.");
      const index = this.tabs.indexOf(tab), id = tab.id;
      if (params.action === "select") return this.activateChat(id);
      if (params.action === "reorder") {
        const target = this.tabs.findIndex(t => t.id === params.target);
        if (target < 0 || target === index) return;
        const tabs = this.tabs.slice();
        tabs.splice(index, 1); tabs.splice(target, 0, tab);
        this.tabs = tabs; this.tabsChanged();
        return;
      }
      const move = params.action === "editor";
      if (!move && params.action !== "close") throw new Error("Unknown chat tab action.");
      if (move && tab.threadId && !this.host.viewTitle(id).activeThreadId) throw new Error("This conversation is unavailable.");
      if (id === source) {
        const others = [...this.tabs.slice(index + 1), ...this.tabs.slice(0, index).reverse()];
        const next = others.find(t => !t.threadId || this.host.viewTitle(t.id).activeThreadId);
        const target = next?.id ?? `chat_${crypto.randomUUID()}`;
        if (!next) this.host.registerView(target);
        try { await this.activateChat(target, id); }
        catch (error) { if (!next) await this.host.removeView(target); throw error; }
      } else {
        if (move) await this.host.setChatParked(id, false);
        this.tabs = this.tabs.filter(t => t.id !== id);
        this.tabsChanged();
      }
      if (move) this.mountPanel(id, vscode.window.tabGroups.activeTabGroup.viewColumn);
      else {
        this.positions.delete(id);
        await this.host.removeView(id);
        if (tab.threadId && !this.tabs.some(t => t.threadId === tab.threadId)
          && ![...this.panels.keys()].some(other => this.host.selectedThreadId(other) === tab.threadId))
          await this.host.discardUnusedSideChat(tab.threadId);
      }
    });
  }

  private async movePanel(id: string): Promise<void> {
    if (!this.panels.has(id) || !this.isChatTab(id)) throw new Error("Choose a T3 conversation tab.");
    await this.showChat(true);
    if (!this.panels.has(id)) throw new Error("The conversation closed.");
    await this.activateChat(id);
  }

  async moveToSecondarySidebar(resource?: vscode.Uri, context?: { editorIndex?: number }): Promise<void> {
    const custom = resource && [...this.editorUris].find(([, uri]) => uri.toString() === resource.toString())?.[0];
    if (custom) return this.enqueue(() => this.movePanel(custom));
    // VS Code exposes no panel handle on TabInputWebview. Only accept a unique title in the clicked column.
    const candidates = vscode.window.tabGroups.all.flatMap(group => {
      const tab = context?.editorIndex === undefined ? group.activeTab : group.tabs[context.editorIndex];
      if (!(tab?.input instanceof vscode.TabInputWebview) || !tab.input.viewType.endsWith("t3Panel")) return [];
      return [...this.panels].filter(([id, panel]) => !this.editorUris.has(id) && panel.viewColumn === group.viewColumn && panel.title === tab.label && panel.active === (group.isActive && tab.isActive));
    });
    const id = candidates.length === 1 ? candidates[0]![0] : undefined;
    if (!id) throw new Error("Right-click the conversation header and choose Move to Secondary Sidebar.");
    await this.enqueue(() => this.movePanel(id));
  }

  /** `project` starts it in that one; null in none. */
  async newChat(sourceViewId?: string, project?: string | null): Promise<string> {
    if ((sourceViewId && this.panels.has(sourceViewId)) || (!this.useChatView && (!sourceViewId || sourceViewId !== this.chat?.id))) return this.createNewPanel(sourceViewId, project);
    return this.enqueue(async () => {
      const source = await this.showChat(true);
      return this.createNewPanel(source, project, undefined, true);
    });
  }

  private sidebar: vscode.WebviewView | undefined;
  private readonly editorUris = new Map<string, vscode.Uri>();
  private readonly taskRequests = new Map<string, ScheduledTaskEditorRequest>();
  /** Tabs that show one question alone, in a window of its own. None of them counts as its chat's tab. */
  private readonly questions = new Map<string, QuestionPlace>();
  /** Tabs that show an update page, by its address. */
  private readonly updatePages = new Map<string, string>();
  private isChatTab(id: string): boolean { return !this.taskRequests.has(id) && !this.questions.has(id) && !this.updatePages.has(id); }
  private readonly restoredSelections: Record<string, string>;
  private readonly selectionStorage: vscode.Memento | undefined;
  private editorQueue: Promise<unknown> = Promise.resolve();
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.editorQueue.then(work); this.editorQueue = result.catch(() => {}); return result;
  }
  openCustomDocument(uri: vscode.Uri): vscode.CustomDocument { return { uri, dispose() {} }; }
  async resolveCustomEditor(document: vscode.CustomDocument, panel: vscode.WebviewPanel, token: vscode.CancellationToken): Promise<void> {
    const request = JSON.parse(document.uri.query) as { threadId?: string; task?: ScheduledTaskEditorRequest };
    const initial = this.host.snapshot();
    if (initial.phase === "error" || initial.phase === "no-server") throw new Error(initial.notice ?? "Connect T3 Code before reopening this tab.");
    // Restored tabs may resolve before the connection has finished.
    if (this.host.snapshot().phase !== "ready") await new Promise<void>((resolve, reject) => {
      const off = this.host.onDidChangeState((state) => { if (state.phase === "ready") { off(); cancel.dispose(); resolve(); } else if (state.phase === "error" || state.phase === "no-server") { off(); cancel.dispose(); reject(new Error(state.notice ?? "T3 Code connection failed.")); } });
      const cancel = token.onCancellationRequested(() => { off(); cancel.dispose(); reject(new Error("Editor opening cancelled.")); });
      if (token.isCancellationRequested) { off(); cancel.dispose(); reject(new Error("Editor opening cancelled.")); }
    });
    // Ready precedes the initial scheduled-task fetch. Serialize a refresh behind
    // startup before validating a restored task URI against the task list.
    if (request.task?.taskId) {
      await this.host.refreshScheduledTasks();
      const error = this.host.snapshot().scheduledTasks?.error; if (error) throw new Error(error);
    }
    const id = `panel_${crypto.randomUUID()}`;
    this.host.registerView(id, SIDEBAR_VIEW_ID, false);
    try {
      if (request.threadId) await this.host.selectThread(this.restoredSelections[document.uri.toString()] ?? request.threadId, id);
      else if (request.task) this.taskRequests.set(id, this.host.scheduledTaskEditorRequest({ ...request.task }));
      else throw new Error("Invalid T3 editor resource.");
      if (token.isCancellationRequested) throw new Error("Editor opening cancelled.");
      this.editorUris.set(id, document.uri);
      this.mountPanel(id, panel.viewColumn ?? vscode.ViewColumn.Active, undefined, panel);
      if (request.task) this.registry.postWhenReady(id, Events.editScheduledTask, request.task);
    } catch (error) { this.taskRequests.delete(id); this.editorUris.delete(id); await this.host.removeView(id); throw error; }
  }
  async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
    // After a restart the question waits in its chat again.
    if ((state as { ownQuestion?: unknown } | undefined)?.ownQuestion === true) { panel.dispose(); return; }
    const link = parseUpdateLinkHref(String((state as { updatePage?: unknown } | undefined)?.updatePage));
    if (link) { if (this.updateTab(link)) panel.dispose(); else this.mountUpdatePage(link, panel); return; }
    const threadId = typeof (state as { panelThreadId?: unknown } | undefined)?.panelThreadId === "string"
      ? (state as { panelThreadId: string }).panelThreadId
      : undefined;
    const id = `panel_${crypto.randomUUID()}`;
    // Only the saved panel state can select a conversation during restore.
    this.host.registerView(id, undefined, false);
    if (!threadId) {
      this.mountPanel(id, panel.viewColumn ?? vscode.ViewColumn.Active, undefined, panel);
      return;
    }
    // A ready composer without a selection would clear panelThreadId and claim a new-chat draft.
    // The local host can be ready before a paired machine or the archive has supplied this thread.
    let closed = false;
    let selecting: Promise<void> | undefined;
    const showStatus = (connecting: boolean) => {
      const message = connecting ? "Restoring conversation…" :
        "This conversation is currently unavailable. It will open here when it appears in Sessions. Check the workspace or run “Reconnect to T3 Server” from the Command Palette.";
      const html = `<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'"></head><body><p>${message}</p></body></html>`;
      if (panel.webview.html !== html) panel.webview.html = html;
    };
    const off = this.host.onDidChangeState((snapshot) => {
      if (selecting) return;
      if (snapshot.phase !== "ready" || !snapshot.threads.some(thread => thread.id === threadId)) {
        showStatus(snapshot.phase === "discovering" || snapshot.phase === "connecting" || snapshot.phase === "pairing");
        return;
      }
      // The listener runs synchronously on registration. Only finish it after selection settles.
      selecting = this.host.selectThread(threadId, id).then(() => {
        if (closed) return;
        const selected = this.host.snapshot(id);
        if (selected.phase !== "ready" || selected.activeThreadId !== threadId) {
          selecting = undefined;
          showStatus(false);
          return;
        }
        off();
        disposed.dispose();
        this.mountPanel(id, panel.viewColumn ?? vscode.ViewColumn.Active, undefined, panel);
      }, () => {
        selecting = undefined;
        if (!closed) showStatus(false);
      });
    });
    const disposed = panel.onDidDispose(() => {
      closed = true;
      off();
      void this.host.removeView(id).catch(cause => nativeUi.showErrorMessage(String(cause)));
    });
    await selecting;
  }
  async keepTab(id: string): Promise<void> {
    const uri = this.editorUris.get(id), panel = this.panels.get(id);
    if (uri && panel && vscode.window.tabGroups.all.some(group => group.tabs.some(tab => tab.isPreview && tab.input instanceof vscode.TabInputCustom && tab.input.uri.toString() === uri.toString()))) await vscode.commands.executeCommand("vscode.openWith", uri, "t3.session", { preview: false, preserveFocus: true, viewColumn: panel.viewColumn });
  }
  /** Only the tab that asked: the side bar is none, and another tab of the same session stays. */
  closeChatTab(id: string): void { if (!this.taskRequests.has(id)) this.panels.get(id)?.dispose(); }
  closeTaskTab(id: string): void { if (this.taskRequests.has(id)) this.panels.get(id)?.dispose(); }
  private async openResource(request: { threadId?: string; task?: ScheduledTaskEditorRequest }, preview: boolean, column = vscode.ViewColumn.Active): Promise<string> {
    if (request.task) for (const [id, task] of this.taskRequests) {
      if (task.projectId !== request.task.projectId || task.taskId !== request.task.taskId || task.originThreadId !== request.task.originThreadId) continue;
      if (!preview) await this.keepTab(id);
      this.panels.get(id)?.reveal(this.panels.get(id)?.viewColumn, preview); return id;
    }
    // A tab can change its session through History. Use a document identity per
    // tab, and reuse by its current session/task above instead of an obsolete URI.
    const identity = request.threadId ?? "task-editor";
    const uri = vscode.Uri.from({ scheme: "t3-session", authority: createHash("sha256").update(this.host.snapshot().home).digest("hex").slice(0, 16), path: `/${encodeURIComponent(identity)}/${crypto.randomUUID()}`, query: JSON.stringify(request) });
    await vscode.commands.executeCommand("vscode.openWith", uri, "t3.session", { preview, preserveFocus: preview, viewColumn: column });
    return [...this.editorUris].find(([, value]) => value.toString() === uri.toString())?.[0] ?? "";
  }
  private readonly panels = new Map<string, vscode.WebviewPanel>();
  private readonly extensionUri: vscode.Uri;
  private readonly registry: WebviewRegistry;
  private readonly bridge: BridgeHandler;
  private readonly host: HostState;

  constructor(extensionUri: vscode.Uri, registry: WebviewRegistry, bridge: BridgeHandler, host: HostState, selectionStorage?: vscode.Memento) {
    this.extensionUri = extensionUri;
    this.registry = registry;
    this.bridge = bridge;
    this.host = host;
    this.selectionStorage = selectionStorage;
    if (selectionStorage?.get("sidebarChats")) void vscode.commands.executeCommand("setContext", "t3-vscode.hasSidebarChats", true);
    this.restoredSelections = selectionStorage?.get<Record<string, string>>("editorSessionSelections", {}) ?? {};
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.sidebar = webviewView;
    const id = SIDEBAR_VIEW_ID;
    webviewView.webview.options = this.webviewOptions();
    this.registry.add(id, webviewView.webview, false);
    this.bridge.attach(webviewView.webview, id);
    webviewView.webview.html = this.htmlFor(webviewView.webview, "sidebar");
    // Hidden views skip state pushes and catch up when shown again.
    this.registry.setVisible(id, webviewView.visible);
    webviewView.onDidChangeVisibility(() => { if (this.sidebar === webviewView) this.registry.setVisible(id, webviewView.visible); });
    webviewView.onDidDispose(() => { if (this.sidebar === webviewView) { this.registry.remove(id); this.sidebar = undefined; } });
    this.updateTitles();
  }

  updateTitles(state?: HostStateSnapshot): void {
    if (state) this.updateChatTitles(state);
    if (this.sidebar) this.sidebar.title = "T3 VSCode";
    // Answered or closed, here or elsewhere. A window that nobody looks at gets no state, so the page cannot tell.
    for (const [id, { threadId, requestId }] of this.questions) if (this.host.isQuestionOpen(threadId, requestId) === false) void this.closeQuestionWindow(id);
    for (const [id, panel] of this.panels) { const state = this.host.viewTitle(id, this.taskRequests.get(id)?.taskId);
      const resource = this.editorUris.get(id)?.toString();
      if (resource && !this.taskRequests.has(id) && state.activeThreadId && this.restoredSelections[resource] !== state.activeThreadId) {
        delete this.restoredSelections[resource];
        this.restoredSelections[resource] = state.activeThreadId;
        // Retain recent closed tabs for Reopen Closed Editor without unbounded storage.
        const entries = Object.keys(this.restoredSelections);
        for (const stale of entries.slice(0, Math.max(0, entries.length - 500))) if (![...this.editorUris.values()].some(uri => uri.toString() === stale)) delete this.restoredSelections[stale];
        void this.selectionStorage?.update("editorSessionSelections", this.restoredSelections);
      }
      // Broadcast mode masks the tab title too; every state push (including the setting's) recomputes it.
      panel.title = nativeUi.mask(this.updatePages.has(id) ? this.host.updatePageName(id) ?? "Update" : this.taskRequests.has(id) ? state.taskTitle || "New task" : `${this.questions.has(id) ? "Question · " : ""}${state.threadTitle?.trim() || "New conversation"}`); }
  }

  async editScheduledTask(request: ScheduledTaskEditorRequest, preview = false): Promise<void> {
    await this.enqueue(() => this.openResource({ task: request }, preview));
  }
  async showThreads(): Promise<void> {
    await vscode.commands.executeCommand("t3.webview.focus");
    this.registry.postWhenReady(SIDEBAR_VIEW_ID, Events.showNavigation, undefined);
  }
  async collapseSessions(): Promise<void> {
    await vscode.commands.executeCommand("t3.webview.focus");
    this.registry.postWhenReady(SIDEBAR_VIEW_ID, Events.collapseSessions, undefined);
  }
  async showUsage(accountKey?: string, sourceViewId = this.registry.focusedViewId): Promise<void> {
    const state = this.host.snapshot(sourceViewId);
    const instanceId = state.threads.find((thread) => thread.id === state.activeThreadId)?.modelSelection.instanceId ?? state.draft.modelSelection?.instanceId;
    const key = accountKey ?? usageAccounts(state).find((account) => account.instanceIds.includes(instanceId ?? ""))?.key;
    await vscode.commands.executeCommand("t3.webview.focus");
    this.registry.postWhenReady(SIDEBAR_VIEW_ID, Events.showUsage, key);
  }
  async createNewPanel(sourceViewId?: string, project?: string | null, choice?: unknown, sidebar = false): Promise<string> {
    const projectId = project ?? undefined;
    // Capture the invoking group before project selection or server I/O can move focus.
    const column = (sourceViewId ? this.panels.get(sourceViewId)?.viewColumn : undefined) ?? vscode.window.tabGroups.activeTabGroup.viewColumn;
    const id = `panel_${crypto.randomUUID()}`;
    // Inherit project/model choices, but never the source chat's attachment ownership.
    this.host.registerView(id, sourceViewId ?? this.registry.focusedViewId, false);
    try {
      this.host.beginNewChat(id, projectId, project === null);
      if (choice !== undefined) await this.host.configureWorktree(choice, projectId, id);
      // A chat bound for another machine, or a No project chat, has no thread until its first message launches one.
      if (!this.host.draftStartsWithFirstMessage(id)) {
        const threadId = await this.host.startNewChat(projectId, id);
        if (threadId) await this.host.composerState(threadId, true, false, id);
      }
      if (sidebar) await this.activateChat(id); else this.mountPanel(id, column);
      return id;
    } catch (cause) {
      await this.host.removeView(id);
      throw cause;
    }
  }
  async openSession(threadId: string, preview = false, sourceViewId?: string): Promise<string> {
    return this.enqueue(async () => {
      // The source tab may have closed meanwhile (a side chat appears up to seconds after /side); fall back to the sidebar's view.
      let state: ReturnType<typeof this.host.snapshot>;
      try { state = this.host.snapshot(sourceViewId); } catch { state = this.host.snapshot(SIDEBAR_VIEW_ID); }
      const thread = state.threads.find(entry => entry.id === threadId);
      const parentId = thread?.relationshipToParent === "side-chat" ? thread.parentThreadId : null;
      await this.host.selectThread(threadId, SIDEBAR_VIEW_ID);
      const existing = await this.revealSession(threadId, preview, sourceViewId);
      if (existing) return existing;
      if ((this.useChatView && !parentId) || this.tabs.some(tab => tab.threadId === threadId)) {
        await this.showChat(true);
        const open = this.activeTab?.threadId === threadId ? this.activeTab : this.tabs.find(tab => tab.threadId === threadId);
        if (open) { await this.activateChat(open.id); return open.id; }
        const id = `chat_${crypto.randomUUID()}`;
        this.host.registerView(id, this.chat!.id, false);
        try {
          await this.host.selectThread(threadId, id);
          await this.host.composerState(threadId, true, false, id);
          await this.activateChat(id);
        } catch (error) { await this.host.removeView(id); throw error; }
        return id;
      }
      if (parentId) {
        // Beside is relative to the active editor group. Activate the parent even from Sessions.
        const parentVisible = this.chat?.view.visible && this.host.viewTitle(this.chat.id).activeThreadId === parentId;
        if (!parentVisible && !await this.revealSession(parentId, false, sourceViewId)) await this.openResource({ threadId: parentId }, false);
      }
      return this.openResource({ threadId }, preview && !parentId, parentId ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active);
    });
  }
  private async revealSession(threadId: string, preview: boolean, preferredViewId?: string): Promise<string | undefined> {
    const matches = (id: string) => this.isChatTab(id) && this.host.viewTitle(id).activeThreadId === threadId;
    const id = preferredViewId && this.panels.has(preferredViewId) && matches(preferredViewId)
      ? preferredViewId : [...this.panels.keys()].find(matches);
    if (!id) return;
    const panel = this.panels.get(id)!;
    if (!preview) await this.keepTab(id);
    panel.reveal(panel.viewColumn, preview); this.registry.focus(id);
    return id;
  }
  private threadOf(id: string): string | undefined { return this.questions.get(id)?.threadId ?? this.host.viewTitle(id).activeThreadId; }
  /** The chat that a reference goes to, for one that takes a while to look up. */
  chosenChat(): ChosenChat { const id = this.registry.focusedViewId; return { id, threadId: this.threadOf(id) }; }
  /** The view of it, or another that shows the same chat by now. Without an open chat the sidebar stands for a new tab. */
  private viewOfChosen({ id, threadId }: ChosenChat): string | undefined {
    const open = id === SIDEBAR_VIEW_ID ? this.registry.focusedViewId === id : this.panels.has(id) || id === this.chat?.id || this.tabs.some((tab) => tab.id === id);
    if (open && this.threadOf(id) === threadId) return id;
    return threadId === undefined ? undefined : [...this.panels.keys(), ...this.tabs.map((tab) => tab.id)].find((other) => this.isChatTab(other) && this.threadOf(other) === threadId);
  }
  insertReference(reference: FileReference, chosen?: ChosenChat): Promise<void> {
    return this.enqueue(() => this.insertIntoChat(reference, chosen));
  }
  private async insertIntoChat(reference: FileReference, chosen?: ChosenChat): Promise<void> {
    const focusedId = chosen ? this.viewOfChosen(chosen) : this.registry.focusedViewId;
    if (focusedId === undefined) throw new Error("The chat that was to get this is no longer open, so nothing was added.");
    const tab = this.questions.has(focusedId) ? this.tabs.find(({ threadId }) => threadId === this.questions.get(focusedId)!.threadId) : this.tabs.find(({ id }) => id === focusedId && id !== this.chat?.id);
    if (tab) { await this.showChat(true); await this.activateChat(tab.id); }
    // A question's own window has no message box, so its chat gets the reference.
    let id = tab ? tab.id : this.questions.has(focusedId) ? await this.createPanel(focusedId) : this.panels.has(focusedId) ? focusedId : this.useChatView || focusedId === this.chat?.id ? await this.showChat() : await this.createPanel(SIDEBAR_VIEW_ID);
    if (id === this.chat?.id && !this.activeTab) {
      const target = this.restoreTarget ?? this.tabs[0];
      if (target) { await this.activateChat(target.id); id = target.id; }
      else {
        const next = `chat_${crypto.randomUUID()}`;
        this.host.registerView(next, SIDEBAR_VIEW_ID);
        try { await this.activateChat(next); id = next; }
        catch (error) { await this.host.removeView(next); throw error; }
      }
    }
    const threadId = this.host.snapshot(id).activeThreadId;
    if (threadId) { this.host.assertWritable(threadId); await this.host.composerState(threadId, undefined, true, id); }
    this.registry.postWhenReady(id, Events.insertReference, { draftKey: this.host.snapshot(id).activeThreadId ?? "new", reference: this.host.referenceForView(reference, id) });
    const panel = this.panels.get(id);
    if (panel) panel.reveal(panel.viewColumn);
  }

  async createPanel(sourceViewId = SIDEBAR_VIEW_ID, transfer?: DraftTransfer): Promise<string> {
    const threadId = this.host.snapshot(sourceViewId).activeThreadId;
    if (threadId) for (const [id, panel] of this.panels) if (this.isChatTab(id) && this.host.snapshot(id).activeThreadId === threadId) {
      await this.keepTab(id); panel.reveal(panel.viewColumn); this.registry.focus(id); return id;
    }
    const id = `panel_${crypto.randomUUID()}`;
    this.host.registerView(id, sourceViewId);
    this.mountPanel(id, vscode.ViewColumn.Active, transfer);
    return id;
  }

  private readonly closingQuestions = new Set<string>();
  /** A change that the extension refused is only in the page, so its words are offered before they go. */
  private async closeQuestionWindow(id: string): Promise<void> {
    if (this.closingQuestions.has(id)) return;
    this.closingQuestions.add(id);
    const { unsaved } = await this.registry.prepareChat(id).catch((): ChatPosition => ({}));
    this.closingQuestions.delete(id); this.panels.get(id)?.dispose();
    const words = answerWords((unsaved ?? []).flatMap(([, , edits]) => edits));
    if (words && await nativeUi.showWarningMessage("The question closed before your last change to the answer was saved.", "Copy text") === "Copy text") await vscode.env.clipboard.writeText(words);
  }
  /** The question of a chat alone, in a window of VS Code that can stand on another screen. The chat keeps its own tab. */
  async openQuestionWindow(sourceViewId: string, question: QuestionPlace): Promise<void> {
    for (const [id, open] of this.questions) if (open.threadId === question.threadId && open.requestId === question.requestId) { const panel = this.panels.get(id); panel?.reveal(panel.viewColumn); return; }
    const id = `panel_${crypto.randomUUID()}`;
    this.host.registerView(id, sourceViewId);
    this.questions.set(id, question);
    this.mountPanel(id, vscode.ViewColumn.Active);
    const panel = this.panels.get(id); if (!panel) return;
    // The command moves the active editor, which this one becomes a moment later.
    if (!panel.active) await new Promise<void>((resolve) => { const done = () => { clearTimeout(wait); shown.dispose(); gone.dispose(); resolve(); }, wait = setTimeout(done, 3000), shown = panel.onDidChangeViewState(() => { if (panel.active) done(); }), gone = panel.onDidDispose(done); });
    if (this.panels.get(id) === panel && panel.active) await vscode.commands.executeCommand("workbench.action.moveEditorToNewWindow");
  }

  private updateTab(link: UpdateLink): string | undefined { const href = updateLinkHref(link); return [...this.updatePages].find(([, open]) => open === href)?.[0]; }
  private mountUpdatePage(link: UpdateLink, panel?: vscode.WebviewPanel): void {
    const id = `panel_${crypto.randomUUID()}`;
    this.host.registerUpdateView(id, link); this.updatePages.set(id, updateLinkHref(link));
    this.mountPanel(id, panel?.viewColumn ?? vscode.ViewColumn.Active, undefined, panel);
  }
  /** One tab for each page; opening it again shows that one. */
  async openUpdatePage(link: UpdateLink): Promise<void> {
    const open = this.updateTab(link); if (open) { const panel = this.panels.get(open); panel?.reveal(panel.viewColumn); } else this.mountUpdatePage(link);
  }

  private mountPanel(id: string, column: vscode.ViewColumn, transfer?: DraftTransfer, existing?: vscode.WebviewPanel): void {
    const panel = existing ?? vscode.window.createWebviewPanel("t3Panel", "T3 VSCode", column, {
      ...this.webviewOptions(),
      retainContextWhenHidden: true,
    });
    panel.iconPath = { light: vscode.Uri.joinPath(this.extensionUri, "resources", "t3-tab-light.svg"), dark: vscode.Uri.joinPath(this.extensionUri, "resources", "t3-tab-dark.svg") };
    this.panels.set(id, panel);
    panel.webview.options = this.webviewOptions();
    this.registry.add(id, panel.webview, !this.taskRequests.has(id) && !this.updatePages.has(id));
    // A restored panel can finish connecting long after the user has switched tabs.
    if (!existing || this.editorUris.has(id) || panel.active) this.registry.focus(id);
    const binding = this.bridge.attach(panel.webview, id);
    const position = this.positions.get(id);
    if (position) this.registry.present(panel.webview, { id, position });
    if (transfer) this.registry.postWhenReady(id, Events.initializeDraft, transfer);
    panel.webview.html = this.htmlFor(panel.webview, this.taskRequests.has(id) ? "task" : this.updatePages.has(id) ? "update" : "panel", false, this.questions.get(id));
    // A conversation counts as read only while its tab is on screen.
    this.host.setViewVisible(id, this.isChatTab(id) && panel.visible); this.registry.setVisible(id, panel.visible);
    panel.onDidChangeViewState(({ webviewPanel }) => { if (this.panels.get(id) !== panel) return; if (webviewPanel.active) this.registry.focus(id); this.host.setViewVisible(id, this.isChatTab(id) && webviewPanel.visible); this.registry.setVisible(id, webviewPanel.visible); if (!webviewPanel.visible) this.host.leaveUpdatePage(id); });
    const initialThreadId = this.host.viewTitle(id).activeThreadId;
    panel.onDidDispose(() => {
      binding.dispose();
      if (this.panels.get(id) !== panel) return;
      this.positions.delete(id);
      const activeThreadId = this.host.viewTitle(id).activeThreadId;
      this.host.setViewVisible(id, false);
      this.registry.remove(id); this.panels.delete(id); this.editorUris.delete(id); this.taskRequests.delete(id); this.questions.delete(id); this.updatePages.delete(id);
      void this.host.removeView(id).then(async () => {
        for (const threadId of new Set([initialThreadId, activeThreadId])) {
          if (threadId && !this.tabs.some(t => t.threadId === threadId) && ![...this.panels.keys()].some(other => this.host.viewTitle(other).activeThreadId === threadId))
            await this.host.discardUnusedSideChat(threadId);
        }
      }).catch((cause) => nativeUi.showErrorMessage(String(cause)));
    });
    // It may close a question's window right away.
    this.updateTitles();
  }

  private webviewOptions(): vscode.WebviewOptions {
    return {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "dist")],
    };
  }

  private htmlFor(webview: vscode.Webview, surface: "sidebar" | "panel" | "task" | "update", secondary = false, question?: QuestionPlace): string {
    const mathCssUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "math", "katex.css"));
    const visualsUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "mermaid.js"));
    const heicUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "heic.js"));
    const highlightUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "highlight", "index.js"));
    const pseudocodeUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "pseudocode.js"));
    const figureUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "figure.js"));
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "dist", "webview.js"));
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `img-src ${webview.cspSource} data: blob: http: https:`,
      `font-src ${webview.cspSource}`,
      `media-src ${webview.cspSource} data: blob: http: https:`,
      `connect-src ${webview.cspSource}`,
      `worker-src ${webview.cspSource} blob:`,
      `frame-src http://127.0.0.1:* http://localhost:* http://[::1]:*`,
      `script-src 'nonce-${nonce}' ${webview.cspSource}`,
    ].join("; ");
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>T3 VSCode</title>
  <link rel="stylesheet" href="${mathCssUri}" />
</head>
<body data-secondary-chat="${secondary}"${question ? ` data-question="${JSON.stringify(question).replace(/[&"<>]/g, (one) => `&#${one.charCodeAt(0)};`)}"` : ""} data-surface="${surface}" data-mermaid-url="${visualsUri}" data-heic-url="${heicUri}" data-highlight-url="${highlightUri}" data-pseudocode-url="${pseudocodeUri}" data-figure-url="${figureUri}">
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
