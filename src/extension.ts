import "./shared/sourceText.js";
import { T3WebviewProvider } from "./host/editorProvider.js";
import { resolveDateFormat, resolveTimeFormat, timeFormatOptions } from "./shared/timeFormat.js";
/**
 * Activation: build the host state machine, register the sidebar webview view
 * and the pop-out editor tab command, and bridge everything together. All T3
 * connection/state lives in the extension host (see host/hostState.ts).
 */

import { createHash } from "node:crypto";
import { hostname } from "node:os";
import { ComposerDraftStore } from "./host/composerDraftStore.js";
import { basename, resolve } from "node:path";
import * as vscode from "vscode";
import * as nativeUi from "./host/nativeUi.js";
import { resolveSnoozePresets } from "@t3tools/client-runtime/state/thread-settled";
import { BridgeHandler, WebviewRegistry } from "./host/bridge.js";
import { HostState, SIDEBAR_VIEW_ID } from "./host/hostState.js";
import { appUsesHome, resolveT3Home } from "./host/serverDiscovery.js";
import { MACHINES_APP_LINK, startT3 } from "./host/serverStart.js";
import { SecretCredentialStore } from "./host/sessionStore.js";
import { T3Client } from "./host/t3Client.js";
import { coalescedRun } from "./host/coalescedRun.js";
import { recordKey, renewDpopToken, revokeRemoteSession } from "./host/environmentAuth.js";
import { MultiEnvironmentClient } from "./host/multiEnvironmentClient.js";
import { EnvironmentCatalog } from "./host/environmentCatalog.js";
import { createSharedMachineList, machinesManagedInT3Code } from "./host/sharedMachineList.js";
import { PdfWords, attachedPdfReference, pdfReference, shownWords } from "./host/pdfReference.js";
import { AttachedPdfs, attachedPdfAt } from "./host/attachedPdf.js";
import { readPdfPages } from "./host/pdfPages.js";
import { registerEnvironmentCommands } from "./host/environmentCommands.js";
import { getWorkspaceContext } from "./host/workspaceContext.js";
import { Events, type TableAction, type ProjectSelection, type ProjectSummary } from "./shared/bridge.js";
import { resolveMessageNavigation } from "./shared/messageNavigation.js";
import { FONT_SIZE_KEYS, resolveAppearance, type AppearanceSettings } from "./shared/appearance.js";
import { editorReference, fileReference } from "./host/editorReference.js";
import { registerNativeDiff } from "./host/nativeDiff.js";
import { PICK_USAGE_PROVIDER, TOGGLE_USAGE_CHOICES } from "./shared/usageHover.js";
import { readRefreshSettings, UsageStatusBar } from "./host/usageStatusBar.js";
import { MachineStatusBar } from "./host/machineStatusBar.js";
import { InputNotificationTracker } from "./host/inputNotifications.js";
import { TaskOriginStore } from "./host/taskOrigins.js";
import { ModelPreferenceStore } from "./host/modelPreferenceStore.js";
import { createWorkspaceCommands } from "./host/workspaceCommands.js";
import { sessionsTabName } from "./shared/projectGroups.js";

let hostState: HostState | null = null;
let environments: MultiEnvironmentClient | null = null;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const config = vscode.workspace.getConfiguration("t3-vscode");
  let forkFeaturesEnabled = config.get<boolean>("forkFeatures.enabled", false);
  let addLinkedMachines = config.get<boolean>("forkFeatures.addLinkedMachines", true);
  const home = resolveT3Home(config.get<string>("t3Home"));
  const serverStartupHint = context.extensionMode === vscode.ExtensionMode.Development
    && resolve(home) === `/tmp/t3-vscode-dev-${basename(context.extensionUri.fsPath)}`
    ? "This F5 session uses an isolated development server. In the original VS Code window, run Terminal → Run Task → T3 VSCode: start isolated server. Leave its terminal running, then retry the connection."
    : undefined;

  // Paired remote machines are shared by every profile through SecretStorage.
  const catalog = new EnvironmentCatalog(context.secrets, resolve(context.globalStorageUri.fsPath, "environment-locks"));
  const output = vscode.window.createOutputChannel("T3 VSCode", { log: true });
  context.subscriptions.push(output);
  const client = environments = new MultiEnvironmentClient(new T3Client(output), { log: output,
    renewToken: async (record) => {
      const key = await recordKey(record);
      if (!key) throw new Error("This pairing's sign-in key is unavailable. Pair the machine again.");
      return catalog.updateToken(record, await renewDpopToken(record, key));
    },
  });
  let windowFocused = vscode.window.state.focused;
  const sharedMachines = createSharedMachineList({ catalog, client, focused: () => windowFocused,
    enabled: () => forkFeaturesEnabled,
    addLinkedMachines: () => addLinkedMachines,
    revoke: record => revokeRemoteSession(record, message => output.warn(message)),
  });
  // Kept over restarts, so the Machines button does not show for a moment before the server has answered.
  const MANAGED = "t3-vscode.machinesInT3Code";
  let machinesInT3Code = context.globalState.get<boolean>(MANAGED, false);
  const showManaged = () => vscode.commands.executeCommand("setContext", MANAGED, machinesInT3Code);
  void showManaged();
  const updateManaged = () => {
    // Off, a server cannot say; what it said last still counts.
    const next = machinesManagedInT3Code(forkFeaturesEnabled, addLinkedMachines, client.config) || (machinesInT3Code && !client.connected && forkFeaturesEnabled && addLinkedMachines);
    if (next === machinesInT3Code) return;
    machinesInT3Code = next;
    void context.globalState.update(MANAGED, next);
    void showManaged();
  };
  const environmentControls = registerEnvironmentCommands({ catalog, client, localEnvironmentId: () => hostState?.snapshot().environment?.environmentId,
    linkedMachines: sharedMachines.linkedMachines, managedInT3Code: () => machinesInT3Code, signIn: sharedMachines.signIn });
  const modelPreferences = new ModelPreferenceStore(context.globalState);
  const taskOrigins = new TaskOriginStore(context.globalState);
  let workspaces: ReturnType<typeof createWorkspaceCommands> | undefined;
  // A link opens the app on the computer showing this window, so only a local window may use it.
  const openApp = appUsesHome(home) && !vscode.env.remoteName && vscode.env.uiKind === vscode.UIKind.Desktop
    ? (link: string) => vscode.env.openExternal(vscode.Uri.parse(link)) : null;
  hostState = new HostState({ log: output, deviceKey: () => catalog.deviceKey(),
    startServer: () => startT3({ home, openApp }),
    // Also there for a window without a folder.
    answerStore: { saved: () => context.workspaceState.get("questionAnswers", []), save: (all) => { context.workspaceState.update("questionAnswers", all).then(undefined, () => output.warn("Half-finished answers could not be saved.")); } },
    // The host name as well: some builds of VS Code have the same id everywhere.
    computerId: createHash("sha256").update(`${vscode.env.machineId}\0${hostname()}`).digest("hex").slice(0, 16),
    draftStore: new ComposerDraftStore(resolve((context.storageUri ?? context.globalStorageUri).fsPath, "composer-drafts", createHash("sha256").update(home).digest("hex").slice(0, 24))), home, serverStartupHint, credentials: new SecretCredentialStore(context.secrets, output),
    // The Sessions sidebar renders no transcript, so it is not built or pushed for that view.
    rendersTranscript: (viewId: string) => viewId !== SIDEBAR_VIEW_ID,
    worktreeRefreshMinutes: () => readRefreshSettings().worktreeIntervalMinutes,
    worktreeStorageRoot: resolve(context.globalStorageUri.fsPath, "worktrees"),
    restoreStorageRoot: resolve(context.globalStorageUri.fsPath, "restore"),
    assertTrustedWorkspace: async () => {
      if (!vscode.workspace.isTrusted) throw new Error("Trust this workspace using Manage Workspace Trust before running worktree setup or actions.");
    },
    taskOrigins: () => taskOrigins.read(), saveTaskOrigin: (origin) => taskOrigins.save(origin),
    workspaceRoots: () => getWorkspaceContext().roots, pickProject: pickConversationProject,
    dateFormat: () => resolveDateFormat(vscode.workspace.getConfiguration("t3-vscode").get("dateFormat")),
    timeFormat: () => resolveTimeFormat(vscode.workspace.getConfiguration("t3-vscode").get("timeFormat")), appearance: readAppearance, messageNavigation: () => resolveMessageNavigation(vscode.workspace.getConfiguration("t3-vscode").get("messageNavigation")),
    sendShortcut: () => vscode.workspace.getConfiguration("t3-vscode").get("sendShortcut"),
    describePictures: () => vscode.workspace.getConfiguration("t3-vscode").get("describeNewPictures"),
    cutTakes: () => { const settings = vscode.workspace.getConfiguration("t3-vscode"), on = (name: string) => settings.get(name) !== false; return { named: on("cutTakesPictures") && on("cutTakesNamedPictures"), unnamed: on("cutTakesPictures") && on("cutTakesUnnamedPictures") }; },
    questionOpensAs: () => vscode.workspace.getConfiguration("t3-vscode").get("questionOpensAs"),
    resizePictures: () => vscode.workspace.getConfiguration("t3-vscode").get("resizeImageAttachments"),
    justifiedText: () => vscode.workspace.getConfiguration("t3-vscode").get("justifiedText"),
    broadcastMode: () => vscode.workspace.getConfiguration("t3-vscode").get("broadcastMode"),
    taskDefaultSpeed: () => vscode.workspace.getConfiguration("t3-vscode").get("scheduledTasks.defaultSpeed"),
    usagePanelAccounts: () => vscode.workspace.getConfiguration("t3-vscode").get("usage.panelAccounts"),
    saveUsagePanelAccounts: (value) => {
      // Write where the effective value lives, or a workspace value would hide the choice.
      const config = vscode.workspace.getConfiguration("t3-vscode");
      return config.update("usage.panelAccounts", value, config.inspect("usage.panelAccounts")?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global);
    },
    forkFeaturesEnabled: () => forkFeaturesEnabled, openWorkspaceId: () => workspaces?.openId(),
    chatColumns: () => context.globalState.get("chatColumns"), saveChatColumns: (choice) => context.globalState.update("chatColumns", choice),
    questionWindow: () => context.globalState.get("questionWindow"), saveQuestionWindow: (value) => context.globalState.update("questionWindow", value),
    modelPreferences: () => modelPreferences.read(),
    searchPreferences: context.workspaceState.get("sessionSearchPreferences", {}),
    saveSearchPreferences: (preferences) => context.workspaceState.update("sessionSearchPreferences", preferences),
    saveModelPreferences: (preferences) => modelPreferences.save(preferences) }, client);

  const host = hostState;
  workspaces = createWorkspaceCommands(host, context.globalStorageUri);
  let machinesPicker: Promise<() => Promise<void>> | undefined;
  const showMachines = async () => {
    machinesPicker ??= import("./host/machinesPicker.js").then(({ createMachinesPicker }) =>
      createMachinesPicker(host, environmentControls, context.extensionUri),
    ).catch(cause => { machinesPicker = undefined; throw cause; });
    await (await machinesPicker)();
  };
  const registry = new WebviewRegistry();
  const showSettings = () => vscode.commands.executeCommand("workbench.action.openSettings", `@ext:${context.extension.id}`);
  let provider: T3WebviewProvider;
  const meters = new UsageStatusBar(() => hostState!.snapshot(registry.focusedViewId), async (instanceId) => { await hostState?.refreshUsage(instanceId); }, () => hostState?.busy ?? false, context.globalState);
  const machineBar = new MachineStatusBar({
    state: () => host.snapshot(), managed: () => machinesInT3Code, storage: context.globalState,
    check: () => client.checkRemotes(),
    open: async () => {
      if (!machinesInT3Code) { await showMachines(); return; }
      // The app where there is one, else its Machines page in the browser.
      if (openApp && await client.hasDesktopApp()) { await openApp(MACHINES_APP_LINK); return; }
      await vscode.env.openExternal(vscode.Uri.parse(host.machinesPageUrl()));
    },
    setIgnored: (environmentId, ignored) => catalog.setIgnored(environmentId, ignored ? "reconnecting" : null),
    signIn: (environmentId) => environmentControls.signInAgain(environmentId),
  });
  const attachedPdfs = new AttachedPdfs(resolve((context.storageUri ?? context.globalStorageUri).fsPath, "attached-pdfs"));
  // By then VS Code has restored the tabs, whose copies stay.
  const cleaning = setTimeout(() => { attachedPdfs.clean(vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs.flatMap(({ input }) => input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ? [input.uri.fsPath] : []))).catch(() => undefined); }, 60_000);
  context.subscriptions.push({ dispose: () => clearTimeout(cleaning) });
  const bridge = new BridgeHandler(hostState, registry, showSettings, undefined, registerNativeDiff(context), {
    attachedPdfs,
    openSessionTab: (threadId, preview, sourceViewId) => provider.openSession(threadId, preview, sourceViewId),
    keepTab: (id) => provider.keepTab(id),
    chatTab: (id, params) => provider.chatTab(id, params),
    closeChatTab: (id) => provider.closeChatTab(id),
    closeTaskTab: (id) => provider.closeTaskTab(id),
    openInTab: (id, draft) => provider.createPanel(id, draft), openQuestionWindow: (id, question) => provider.openQuestionWindow(id, question), openUpdatePage: (link) => provider.openUpdatePage(link),
    newChatTab: (id, project) => provider.newChat(id, project), workspaceAction: (action, id) => workspaces!.act(action, id),
    newWorktreeChat: (id, projectId, choice) => provider.createNewPanel(id, projectId, choice),
    editScheduledTask: (request, preview) => provider.editScheduledTask(request, preview),
    showUsage: (id, key) => provider.showUsage(key, id), configureUsage: () => meters.configure(),
  });
  provider = new T3WebviewProvider(context.extensionUri, registry, bridge, hostState, context.workspaceState);
  const notifications = new InputNotificationTracker();
  let machinesStatus: string | undefined, sessionsTab: string | undefined;
  let keepsWorkspaces = false, keepsDrafts = false;
  let machinePeerScope: string | undefined;
  let initialViewReady = false;
  let startupComplete = false;
  let peerRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleMachinePeers = () => {
    if (!initialViewReady || !startupComplete || !machinePeerScope || peerRefreshTimer) return;
    // Give the renderer time to paint the initial state before asking T3 to probe peers.
    peerRefreshTimer = setTimeout(() => {
      peerRefreshTimer = undefined;
      if (machinePeerScope) void hostState?.refreshPeerLinksIfStale().catch(() => undefined);
    }, 200);
  };
  const unready = registry.onDidReadyView(() => {
    if (!initialViewReady) { initialViewReady = true; scheduleMachinePeers(); }
  });
  const unlisten = hostState.onDidChangeState((state) => {
    bridge.pushState();
    updateManaged();
    provider.updateTitles(state);
    if (sessionsTab !== sessionsTabName(state)) {
      sessionsTab = sessionsTabName(state);
      void vscode.commands.executeCommand("setContext", "t3-vscode.projectsTab", sessionsTab === "Projects");
    }
    if (keepsWorkspaces !== !!state.fork?.workspaces) {
      keepsWorkspaces = !!state.fork?.workspaces;
      void vscode.commands.executeCommand("setContext", "t3-vscode.keepsWorkspaces", keepsWorkspaces);
    }
    if (keepsDrafts !== hostState!.offersDrafts) {
      keepsDrafts = hostState!.offersDrafts;
      void vscode.commands.executeCommand("setContext", "t3-vscode.keepsDrafts", keepsDrafts);
    }
    const status = state.environments?.indicator;
    if (machinesStatus !== status) {
      machinesStatus = status;
      void vscode.commands.executeCommand("setContext", "t3-vscode.machinesStatus", status);
    }
    const peerScope = state.phase === "ready" && !state.peerLinks?.denial ? state.peerLinks?.environmentId : undefined;
    if (peerScope !== machinePeerScope) {
      machinePeerScope = peerScope;
      scheduleMachinePeers();
    }
    meters.update(); machineBar.update(state);
    for (const thread of notifications.update(state)) {
      void nativeUi.showInformationMessage(`T3 VSCode: "${thread.title || "Untitled session"}" needs ${thread.pendingRuntimeRequest?.kind === "user_input" ? "your input" : "your approval"}.`, "Open session").then(async (choice) => {
        if (choice !== "Open session" || !hostState?.snapshot().threads.some((item) => item.id === thread.id)) return;
        try { await provider.openSession(thread.id); }
        catch (cause) { await nativeUi.showErrorMessage(String(cause)); }
      });
    }
  });
  const unfocus = registry.onDidFocusView(() => meters.update());
  hostState.setWindowFocused(vscode.window.state.focused);
  /** The PDF whose tab is active, in whichever viewer. */
  const openPdf = () => { const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input; return input instanceof vscode.TabInputCustom && input.uri.scheme === "file" && /\.pdf$/i.test(input.uri.path) ? input.uri : null; };
  const pdfWords = new PdfWords(vscode.env.clipboard, () => vscode.commands.executeCommand("editor.action.clipboardCopyAction"));
  const noteOpenPdf = (anew = false) => { pdfWords.noteOpen(openPdf()?.toString() ?? null, anew).catch(() => undefined); };
  noteOpenPdf();
  const changeTable = (action: TableAction) => () => registry.postWhenReady(registry.focusedViewId, Events.changeTable, action);
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider("t3.session", provider, { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false }),
    vscode.window.registerWebviewPanelSerializer("t3Panel", provider),
    meters, machineBar, { dispose: unlisten }, { dispose: unfocus },
    { dispose: () => { unready(); clearTimeout(peerRefreshTimer); } },
    vscode.window.registerWebviewViewProvider("t3.chat", {
      resolveWebviewView: view => provider.resolveChatView(view),
    }, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerWebviewViewProvider("t3.webview", provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand("t3-vscode.moveToSecondarySidebar", (resource, target) => provider.moveToSecondarySidebar(resource, target)),
    vscode.commands.registerCommand("t3-vscode.openInTab", () => provider.createNewPanel()),
    vscode.commands.registerCommand("t3-vscode.openExistingChatInTab", (viewId?: string) => provider.createPanel(viewId ?? registry.focusedViewId)),
    vscode.commands.registerCommand("t3-vscode.pair", () => hostState?.pairNow()),
    vscode.commands.registerCommand("t3-vscode.reconnect", () => { client.reconnectRemotes(); return hostState?.reconnect(); }),
    vscode.commands.registerCommand("t3-vscode.newThread", () => provider.newChat()),
    vscode.commands.registerCommand("t3-vscode.showThreads", () => provider.showThreads()),
    vscode.commands.registerCommand("t3-vscode.showProjects", () => provider.showThreads()),
    vscode.commands.registerCommand("t3-vscode.collapseSessions", () => provider.collapseSessions()),
    vscode.commands.registerCommand("t3-vscode.openWorkspace", async () => {
      if (!forkFeaturesEnabled) { await nativeUi.showInformationMessage("Workspaces need Fork Features. Turn them on in the settings of T3 VSCode."); return; }
      try { await workspaces!.pick(); }
      catch (cause) { await nativeUi.showErrorMessage(cause instanceof Error ? cause.message : String(cause)); }
    }),
    workspaces,
    vscode.commands.registerCommand("t3-vscode.showMachines", showMachines),
    vscode.commands.registerCommand("t3-vscode.showMachines.ok", showMachines),
    vscode.commands.registerCommand("t3-vscode.showMachines.warn", showMachines),
    vscode.commands.registerCommand("t3-vscode.showMachines.error", showMachines),
    vscode.commands.registerCommand("t3-vscode.showUsage", (accountKey?: string) => provider.showUsage(accountKey)),
    // Refreshes every provider's figures now, rather than waiting for the interval or a connect.
    vscode.commands.registerCommand("t3-vscode.refreshUsage", async () => {
      if (!hostState) { await nativeUi.showInformationMessage("T3 VSCode is not connected yet."); return; }
      try { await hostState.refreshUsage(); }
      catch (cause) { await nativeUi.showWarningMessage(`Could not refresh usage: ${cause instanceof Error ? cause.message : String(cause)}`); }
    }),
    vscode.commands.registerCommand(TOGGLE_USAGE_CHOICES, () => meters.toggleChoices()),
    vscode.commands.registerCommand(PICK_USAGE_PROVIDER, (driver?: unknown, account?: unknown) => meters.pickProvider(driver, account)),
    vscode.commands.registerCommand("t3-vscode.configureUsage", () => meters.configure()),
    vscode.commands.registerCommand("t3-vscode.openWebUi", async () => {
      try { await vscode.env.openExternal(vscode.Uri.parse(hostState!.webUiUrl(SIDEBAR_VIEW_ID))); }
      catch (cause) { await nativeUi.showInformationMessage(String(cause)); }
    }),
    vscode.commands.registerCommand("t3-vscode.fontSettings", showSettings),
    vscode.commands.registerCommand("t3-vscode.settings", showSettings),
    vscode.window.tabGroups.onDidChangeTabs(() => noteOpenPdf()), vscode.window.tabGroups.onDidChangeTabGroups(() => noteOpenPdf()),
    // One name for both: "Add to Chat" with fork features on. From the Explorer it brings files and folders, from the editor what is selected.
    vscode.commands.registerCommand("t3-vscode.addToChat", async (_uri?: vscode.Uri, all?: ReadonlyArray<vscode.Uri>) => {
      const picked = Array.isArray(all) ? all as ReadonlyArray<vscode.Uri> : [];
      if (!picked.length) { await vscode.commands.executeCommand("t3-vscode.insertReference"); return; }
      try { for (const one of picked) await provider.insertReference(fileReference(one, vscode.workspace.getWorkspaceFolder(one)?.uri.fsPath)); }
      catch (cause) { await nativeUi.showErrorMessage(String(cause)); }
    }),
    vscode.commands.registerCommand("t3-vscode.insertReference", async () => {
      const pdf = openPdf();
      if (pdf) {
        const chosen = provider.chosenChat();
        try {
          const folder = vscode.workspace.getWorkspaceFolder(pdf)?.uri.fsPath, { words, byHand, unchanged } = await pdfWords.read(pdf.toString());
          const attached = attachedPdfAt(pdf.fsPath, attachedPdfs.folder), reference = attached ? attachedPdfReference(attached, words) : await pdfReference({ pdf: pdf.fsPath, words, workspaceRoot: folder, uriOf: (path) => vscode.Uri.file(path).toString() });
          const pages = reference.text && !reference.range ? await readPdfPages({ pdf: pdf.fsPath, words }) : [];
          await provider.insertReference(pages.length === 1 ? { ...reference, pages: pages[0]! } : reference, chosen);
          if (pages.length > 1) void nativeUi.showInformationMessage("These words stand on several pages, so no page was added. Mark more words to add it.");
          if (byHand) await nativeUi.showInformationMessage(`Added the words you copied: “${shownWords(words)}”`);
          if (!words) await nativeUi.showInformationMessage(`The whole PDF was added. To add words of it, mark them, press Ctrl+C and then Alt+K.${unchanged ? " If you did that, the clipboard already had the same words: mark one word more or less." : ""}`);
        } catch (cause) { await nativeUi.showErrorMessage(cause instanceof Error ? cause.message : String(cause)); }
        return;
      }
      const editor = vscode.window.activeTextEditor;
      if (!editor) { await nativeUi.showInformationMessage("Select text in a file to reference it in T3 VSCode."); return; }
      try { await provider.insertReference(editorReference(editor, vscode.workspace.getWorkspaceFolder(editor.document.uri)?.uri.fsPath, forkFeaturesEnabled)); }
      catch (cause) { await nativeUi.showErrorMessage(String(cause)); }
    }),
    // Read state follows what the person can see: an unfocused window reads nothing.
    vscode.window.onDidChangeWindowState((state) => hostState?.setWindowFocused(state.focused)),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void hostState?.workspaceChanged().catch((cause) => nativeUi.showErrorMessage(String(cause)));
    }),
    // T3 0.1.17 effort shortcuts; the manifest scopes their keys to a focused T3 chat.
    { dispose: registry.onDidChangeKeyboardFocus((focused) => { void vscode.commands.executeCommand("setContext", "t3-vscode.chatFocused", focused); }) },
    vscode.commands.registerCommand("t3-vscode.increaseEffort", () => registry.postWhenReady(registry.focusedViewId, Events.stepEffort, 1)),
    vscode.commands.registerCommand("t3-vscode.decreaseEffort", () => registry.postWhenReady(registry.focusedViewId, Events.stepEffort, -1)),
    // The same as in the arrow beside Send.
    vscode.commands.registerCommand("t3-vscode.saveDraft", () => registry.postWhenReady(registry.focusedViewId, Events.keepMessage, "save")),
    vscode.commands.registerCommand("t3-vscode.sendAtTime", () => registry.postWhenReady(registry.focusedViewId, Events.keepMessage, "time")),
    // Rows of the right-click menu on a numbered list in the message box.
    vscode.commands.registerCommand("t3-vscode.table.addRowAbove", changeTable("addRowAbove")),
    vscode.commands.registerCommand("t3-vscode.table.addRowBelow", changeTable("addRowBelow")),
    vscode.commands.registerCommand("t3-vscode.table.addColumnLeft", changeTable("addColumnLeft")),
    vscode.commands.registerCommand("t3-vscode.table.addColumnRight", changeTable("addColumnRight")),
    vscode.commands.registerCommand("t3-vscode.table.removeRow", changeTable("removeRow")),
    vscode.commands.registerCommand("t3-vscode.table.removeColumn", changeTable("removeColumn")),
    vscode.commands.registerCommand("t3-vscode.table.removeTable", changeTable("removeTable")),
    vscode.commands.registerCommand("t3-vscode.continueList", () => registry.postWhenReady(registry.focusedViewId, Events.listNumber, "continue")),
    vscode.commands.registerCommand("t3-vscode.restartList", () => registry.postWhenReady(registry.focusedViewId, Events.listNumber, "restart")),
    vscode.commands.registerCommand("t3-vscode.numberList", () => registry.postWhenReady(registry.focusedViewId, Events.listNumber, "ask")),
    vscode.commands.registerCommand("t3-vscode.toggleBroadcastMode", async () => {
      // Write where the effective value lives, or a workspace value would hide the change.
      const config = vscode.workspace.getConfiguration("t3-vscode"), inspected = config.inspect<boolean>("broadcastMode");
      await config.update("broadcastMode", !config.get<boolean>("broadcastMode", false), inspected?.workspaceValue !== undefined ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand("t3-vscode.threadActions", async () => {
      const state = hostState?.snapshot();
      const thread = state?.threads.find((item) => item.id === state.activeThreadId);
      if (!thread || !hostState) return;
      const snoozable = thread.canSnooze !== undefined && !thread.archived && !thread.settled;
      const choice = await nativeUi.showQuickPick([
        { label: thread.pinned ? "$(pinned) Unpin thread" : "$(pin) Pin thread", action: thread.pinned ? "unpin" : "pin" },
        ...(!thread.archived ? [{ label: thread.settled ? "$(debug-restart) Unsettle thread" : "$(check) Settle thread", action: thread.settled ? "unsettle" : "settle" }] : []),
        ...(snoozable && thread.snoozedUntil ? [{ label: "$(bell) Wake thread", action: "unsnooze" }] : snoozable && thread.canSnooze ? [{ label: "$(clock) Snooze…", action: "snooze-menu" }] : []),
        ...(thread.section?.name ? [{ label: "$(remove) Remove from section", action: "leave-section" }] : []),
        { label: "$(edit) Rename thread", action: "rename" },
        ...(thread.canRegenerateTitle ? [{ label: thread.titleRegenerating ? "$(sparkle) Stop regenerating title" : "$(sparkle) Regenerate title", action: thread.titleRegenerating ? "stop-title-regeneration" : "regenerate-title" }] : []),
        ...(!thread.providerNativeSubagent && !thread.activeRunId ? [{ label: "$(copy) Duplicate thread", action: "duplicate" }] : []),
        ...(!thread.archived && !thread.sideChatBlock ? [{ label: "$(comment-discussion) Start side chat", action: "start-side-chat" }] : []),
        ...(thread.canTurnIntoSession ? [{ label: "$(git-branch) Turn into a session", action: "turn-into-session" }] : []),
        ...(thread.canMarkUnread ? [{ label: "$(mail) Mark unread", action: "mark-unread" }] : []),
        ...(thread.autoSettle !== undefined ? [{ label: thread.autoSettle ? "$(watch) Turn auto-settle off" : "$(watch) Turn auto-settle on", action: thread.autoSettle ? "auto-settle-off" : "auto-settle-on" }] : []),
        // A Quick Pick cannot disable an item: a blocked one says why and only repeats that when picked.
        ...(thread.canMoveToMachine && (thread.moveToMachineBlock || !thread.activeRunId) ? [{ label: "$(arrow-swap) Continue on another machine…", action: "move-to-machine", ...(thread.moveToMachineBlock ? { description: thread.moveToMachineBlock, blocked: thread.moveToMachineBlock } : {}) }] : []),
        ...(thread.folderMove ? [{ label: thread.folderMove.to === "worktree" ? "$(repo-forked) Move to a new worktree…" : "$(folder) Move back to the project folder", action: thread.folderMove.to === "worktree" ? "move-to-worktree" : "move-to-project", ...(thread.folderMove.blocked ? { description: thread.folderMove.blocked, blocked: thread.folderMove.blocked } : {}) }] : []),
        { label: "$(link) Copy link", action: "copy-link" },
        { label: "$(clippy) Copy other…", action: "copy-menu" },
        { label: thread.archived ? "$(archive) Restore thread" : "$(archive) Archive thread", action: thread.archived ? "unarchive" : "archive" },
        { label: "$(trash) Delete thread", action: "delete" },
      ], { title: thread.title, placeHolder: "Thread actions" });
      if (!choice) return;
      if ("blocked" in choice && choice.blocked) { await nativeUi.showInformationMessage(choice.blocked); return; }
      if (choice.action === "snooze-menu") {
        const clock = timeFormatOptions(resolveTimeFormat(vscode.workspace.getConfiguration("t3-vscode").get("timeFormat")));
        const time = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", ...clock });
        const preset = await nativeUi.showQuickPick([...resolveSnoozePresets(new Date()).map((item) => ({ label: item.label, description: time(item.snoozedUntil), until: item.snoozedUntil as string | undefined })), { label: "Custom…", description: "", until: undefined }], { title: `Snooze ${thread.title}` });
        if (preset) await bridge.performThreadAction(thread.id, "snooze", preset.until);
        return;
      }
      if (choice.action === "copy-link") {
        try { await vscode.env.clipboard.writeText(hostState.threadLink(thread.id)); }
        catch (cause) { await nativeUi.showErrorMessage(cause instanceof Error ? cause.message : String(cause)); }
        return;
      }
      if (choice.action === "copy-menu") {
        const path = thread.worktreePath ?? state?.projects.find((project) => project.id === thread.projectId)?.workspaceRoot;
        const item = await nativeUi.showQuickPick([...(path ? [{ label: "Path", value: path }] : []), ...(thread.branch ? [{ label: "Branch", value: thread.branch }] : []), { label: "Thread ID", value: thread.id }].map((entry) => ({ ...entry, description: entry.value })), { title: `Copy other from ${thread.title}` });
        if (item) await vscode.env.clipboard.writeText(item.value);
        return;
      }
      await bridge.performThreadAction(thread.id, choice.action);
    }),
    vscode.window.onDidChangeWindowState(event => {
      if (windowFocused === event.focused) return;
      windowFocused = event.focused; void sharedMachines.refresh();
      if (event.focused) { scheduleMachinePeers(); noteOpenPdf(true); }
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("t3-vscode.forkFeatures")) {
        const settings = vscode.workspace.getConfiguration("t3-vscode");
        forkFeaturesEnabled = settings.get<boolean>("forkFeatures.enabled", false);
        addLinkedMachines = settings.get<boolean>("forkFeatures.addLinkedMachines", true);
        updateManaged();
        void sharedMachines.refresh();
      }
      if (event.affectsConfiguration("t3-vscode.forkFeatures.enabled") || event.affectsConfiguration("t3-vscode.dateFormat") || event.affectsConfiguration("t3-vscode.timeFormat") || event.affectsConfiguration("t3-vscode.messageNavigation") || event.affectsConfiguration("t3-vscode.sendShortcut") || event.affectsConfiguration("t3-vscode.broadcastMode") || event.affectsConfiguration("t3-vscode.resizeImageAttachments") || event.affectsConfiguration("t3-vscode.justifiedText") || event.affectsConfiguration("t3-vscode.describeNewPictures") || event.affectsConfiguration("t3-vscode.questionOpensAs") || event.affectsConfiguration("t3-vscode.cutTakesPictures") || event.affectsConfiguration("t3-vscode.cutTakesNamedPictures") || event.affectsConfiguration("t3-vscode.cutTakesUnnamedPictures") || event.affectsConfiguration("t3-vscode.scheduledTasks.defaultSpeed") || event.affectsConfiguration("t3-vscode.usage.panelAccounts") || FONT_SIZE_KEYS.some((key) => event.affectsConfiguration(`t3-vscode.${key}`))) hostState?.refreshAppearance();
      if (event.affectsConfiguration("t3-vscode.usage") || event.affectsConfiguration("t3-vscode.refresh") || event.affectsConfiguration("t3-vscode.broadcastMode")) meters.update();
      if (event.affectsConfiguration("t3-vscode.refresh.defaultIntervalMinutes") || event.affectsConfiguration("t3-vscode.refresh.worktreeIntervalMinutes")) hostState?.refreshIntervalsChanged();
      if (event.affectsConfiguration("t3-vscode.t3Home")) {
        void vscode.window
          .showInformationMessage("T3 home setting changed. Reload the window to apply it.", "Reload")
          .then((choice) => {
            if (choice === "Reload") {
              void vscode.commands.executeCommand("workbench.action.reloadWindow");
            }
          });
      }
    }),
  );

  // One sync at a time: a removal arriving mid-read gets a fresh pass, so an older read never reconnects a removed machine.
  const syncEnvironments = coalescedRun(async () => { await client.setRemoteEnvironments(await catalog.list()); });
  client.onRemoteStatus = () => { environmentControls.clearRecoveredIgnores(); hostState?.remoteEnvironmentsChanged(); };
  let lastLinkState = "";
  const watchLinks = hostState.onDidChangeState(state => {
    if (!forkFeaturesEnabled) { lastLinkState = ""; return; }
    const config = client.config;
    const signature = JSON.stringify([client.connected, config?.environment.environmentId, config?.environment.serverVersion,
      config?.environment.capabilities.linkClientPairing, config?.settings.linkedEnvironmentsEnabled, state.peerLinks?.denial,
      state.peerLinks?.links.map(link => [link.environmentId, link.access])]);
    if (signature !== lastLinkState) { lastLinkState = signature; void sharedMachines.refresh(); }
  });
  context.subscriptions.push(catalog.onDidChange(() => { void syncEnvironments(); void sharedMachines.refresh(); }),
    { dispose: () => { watchLinks(); sharedMachines.dispose(); } }, ...environmentControls.disposables);
  void syncEnvironments();
  await hostState.start();
  startupComplete = true;
  scheduleMachinePeers();
}

export async function deactivate(): Promise<void> {
  await hostState?.dispose();
  await environments?.dispose();
  hostState = null; environments = null;
}

function readAppearance(): AppearanceSettings {
  const config = vscode.workspace.getConfiguration("t3-vscode");
  return resolveAppearance({ fontSizeInterface: config.get("fontSizeInterface"), fontSizePrompt: config.get("fontSizePrompt"), fontSizeCode: config.get("fontSizeCode") });
}

async function pickConversationProject(projects: ReadonlyArray<ProjectSummary>, supportsNoProject: boolean, workspaceRoots: ReadonlyArray<string>): Promise<ProjectSelection | null> {
  if (workspaceRoots.length) {
    const choices = workspaceRoots.map((root) => {
      const project = projects.find((entry) => resolve(entry.workspaceRoot) === resolve(root));
      return { label: project?.title ?? basename(root), description: root, selection: project ? { projectId: project.id } : { workspaceRoot: root } };
    });
    if (choices.length === 1) return choices[0]!.selection;
    return (await nativeUi.showQuickPick(choices, { title: "Conversation workspace folder", matchOnDescription: true }))?.selection ?? null;
  }
  if (projects.length || supportsNoProject) {
    const choices: Array<vscode.QuickPickItem & { selection: ProjectSelection | null }> = [
      ...(supportsNoProject ? [{ label: "$(comment-discussion) No project", description: "Start without a project", selection: { noProject: true } as const }] : []),
      ...projects.map((project) => ({ label: project.title, description: project.workspaceRoot, selection: { projectId: project.id } })),
      { label: "$(folder-opened) Choose folder…", description: "Use a folder as a T3 project", selection: null },
    ];
    const choice = await nativeUi.showQuickPick(choices, { title: "Conversation project", matchOnDescription: true });
    if (!choice) return null;
    if (choice.selection) return choice.selection;
  }
  const folders = await vscode.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false,
    title: "Choose a T3 project folder", openLabel: "Use project folder" });
  return folders?.[0] ? { workspaceRoot: folders[0].fsPath } : null;
}

