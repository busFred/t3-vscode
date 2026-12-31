import type { DateFormat, TimeFormat } from "./timeFormat.js";
import type { CutTakes } from "./pictureLabels.js";
import type { QuestionOpensAs } from "./questionWindow.js";
/** UI intents only. T3 credentials, RPCs, projections and subscriptions stay in the host. */
import type { ThreadGuestShare } from "@t3tools/contracts/guestShare";
import type { OrchestrationV2TurnItemJson, OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import type { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { UsageLimitSourceSnapshots } from "@t3tools/contracts/providerUsageLimits";
import type { OrchestrationThreadSearchMatch } from "@t3tools/contracts/threadSearch";
import type { ThreadSection } from "@t3tools/contracts/threadTags";
import type { PendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import type { AppearanceSettings } from "./appearance.js";
import type { MessageNavigationPlacement } from "./messageNavigation.js";
import type { SendShortcut } from "./sendShortcut.js";
import type { ConnectionSetup } from "./connectionSetup.js";

import type { SessionSearchState } from "./sessionSearch.js";
import type { SearchPreferences } from "./sessionSearchPresentation.js";
import type { ProviderModelPreferences } from "./modelPreferences.js";

import type { ScheduledTasksState } from "./scheduledTasks.js";

export interface ChatTab { readonly id: string; readonly threadId?: string }
export interface ChatPosition {
  readonly anchor?: { readonly key: string; readonly offset: number; readonly threadId: string };
  readonly answers?: ReadonlyArray<readonly [string, Record<string, import("@t3tools/client-runtime/state/pending-user-input").PendingUserInputDraftAnswer>]>;
  /** Edits of answers that the extension refused, with the reason: only this view has them. */
  readonly unsaved?: ReadonlyArray<readonly [id: string, error: string | null, edits: ReadonlyArray<Exclude<import("./heldAnswers.js").AnswerEdit, { type: "show" }>>]>;
}
export interface ChatPresentation {
  readonly id: string;
  readonly tabs?: ReadonlyArray<ChatTab>;
  readonly position?: ChatPosition;
}
export const Methods = {
  chatTab: "chatTab", chatPrepared: "chatPrepared",
  conversationPullRequest: "conversationPullRequest",
  refreshWorktrees: "refreshWorktrees", configureWorktree: "configureWorktree", newWorktreeChat: "newWorktreeChat", worktreeAction: "worktreeAction", sessionBranch: "sessionBranch", saveWorktreeSettings: "saveWorktreeSettings", worktreeReview: "worktreeReview",
  rotateWebhookToken: "rotateWebhookToken", listWebhookDeliveries: "listWebhookDeliveries", getWebhookDelivery: "getWebhookDelivery", refreshScheduledTasks: "refreshScheduledTasks", saveScheduledTask: "saveScheduledTask", setScheduledTaskEnabled: "setScheduledTaskEnabled", runScheduledTask: "runScheduledTask", editScheduledTask: "editScheduledTask",
  searchSession: "searchSession", cancelSessionSearch: "cancelSessionSearch", revealSessionMatch: "revealSessionMatch",
  sessionSearchPreviews: "sessionSearchPreviews", setSearchPreferences: "setSearchPreferences",
  restoreComposerDraft: "restoreComposerDraft", saveComposerDraft: "saveComposerDraft", chatAsset: "chatAsset", mcpAppRequest: "mcpAppRequest", composerState: "composerState", pickAttachments: "pickAttachments", uploadAttachment: "uploadAttachment", releaseAttachment: "releaseAttachment",
  getState: "getState", loadArchive: "loadArchive", selectThread: "selectThread", sendMessage: "sendMessage", addSideChatContext: "addSideChatContext",
  newThread: "newThread", newChatTab: "newChatTab", chooseProject: "chooseProject", chooseMachine: "chooseMachine", startClone: "startClone", cloneAction: "cloneAction", listCopyableFiles: "listCopyableFiles", startPairing: "startPairing", reconnect: "reconnect",
  setModel: "setModel", setModelOption: "setModelOption", toggleFavoriteModel: "toggleFavoriteModel", setModelVisibility: "setModelVisibility", moveModel: "moveModel", reorderModel: "reorderModel", setModes: "setModes", openSettings: "openSettings", focusView: "focusView", blurView: "blurView", interrupt: "interrupt", forceStop: "forceStop",
  respondToRequest: "respondToRequest", answerSecretRequest: "answerSecretRequest", answerLinkRequest: "answerLinkRequest", refreshPeerLinks: "refreshPeerLinks", dismissRequest: "dismissRequest", reopenQuestion: "reopenQuestion", editAnswer: "editAnswer", answerFile: "answerFile", submitAnswer: "submitAnswer", deleteAnswer: "deleteAnswer",
  loadHistory: "loadHistory", loadItemDetail: "loadItemDetail", answeredQuestion: "answeredQuestion",
  createGuestShare: "createGuestShare", threadAction: "threadAction", forkFromResponse: "forkFromResponse", forkLatest: "forkLatest", openLink: "openLink", openAttachedPdf: "openAttachedPdf", startServer: "startServer", copyText: "copyText", codeTheme: "codeTheme", saveImage: "saveImage", openImage: "openImage", openInTab: "openInTab", openSessionTab: "openSessionTab", keepTab: "keepTab", openTaskManager: "openTaskManager", closeTaskTab: "closeTaskTab", closeChatTab: "closeChatTab",
  searchThreads: "searchThreads", composerSuggestions: "composerSuggestions", mentionScope: "mentionScope", machineFileState: "machineFileState", openTurnDiff: "openTurnDiff", turnDiffSummary: "turnDiffSummary", openMergeDiff: "openMergeDiff", refreshUsage: "refreshUsage",
  queueAction: "queueAction", saveSessionDraft: "saveSessionDraft", draftAction: "draftAction", openSessionDraft: "openSessionDraft", removeOpenedDraft: "removeOpenedDraft", takeUnsent: "takeUnsent", readUnsent: "readUnsent", keepUnsent: "keepUnsent", dropUnsent: "dropUnsent", reorderPins: "reorderPins", stopSubagent: "stopSubagent", nameStop: "nameStop",
  revertConversation: "revertConversation", dismissRewindMarker: "dismissRewindMarker", restorePreview: "restorePreview", restoreFiles: "restoreFiles", openRestoreDiff: "openRestoreDiff", compareRestoredFile: "compareRestoredFile",
  openUpdatePage: "openUpdatePage", readUpdatePage: "readUpdatePage", settleUpdatePage: "settleUpdatePage",
  openWebUi: "openWebUi", threadLink: "threadLink", storePastedSecret: "storePastedSecret", childRequestDetail: "childRequestDetail", configureUsage: "configureUsage", setUsagePanelAccounts: "setUsagePanelAccounts", showUsage: "showUsage",
  watchSessions: "watchSessions",
  openProjectFolder: "openProjectFolder", workspaceAction: "workspaceAction", saveChatColumns: "saveChatColumns", saveQuestionWindow: "saveQuestionWindow", firstQuestionWindow: "firstQuestionWindow",
} as const;
export type RpcMethod = (typeof Methods)[keyof typeof Methods];
export interface RpcMessage { readonly id: string; readonly method: RpcMethod; readonly params?: unknown }
export interface RpcResult { readonly id: string; readonly result?: unknown; readonly error?: string }
/** What a right-click on a cell of a table in the message box can do. */
export type TableAction = "addRowAbove" | "addRowBelow" | "addColumnLeft" | "addColumnRight" | "removeRow" | "removeColumn" | "removeTable";
export const Events = { prepareChat: "prepareChat", resumeChat: "resumeChat", chatTabs: "chatTabs", showTaskManager: "showTaskManager", editScheduledTask: "editScheduledTask", stateChanged: "stateChanged", showNavigation: "showNavigation", collapseSessions: "collapseSessions", showUsage: "showUsage", insertReference: "insertReference", insertSideChatContext: "insertSideChatContext", discardSideChatDrafts: "discardSideChatDrafts", openInTab: "openInTab", initializeDraft: "initializeDraft", stepEffort: "stepEffort", keepMessage: "keepMessage", listNumber: "listNumber", changeTable: "changeTable", openQuestion: "openQuestion" } as const;
export type BridgeEvent = (typeof Events)[keyof typeof Events];

export interface ModelSelection {
  readonly instanceId: string;
  readonly model: string;
  readonly options?: ReadonlyArray<{ readonly id: string; readonly value: string | boolean }>;
}
export interface FavoriteModel { readonly instanceId: string; readonly model: string }
export type HostPhase = "discovering" | "no-server" | "pairing" | "connecting" | "ready" | "error";
export interface ProjectSummary { readonly id: string; readonly title: string; readonly workspaceRoot: string; /** Machine label for a project on a paired remote environment. */ readonly environmentLabel?: string; readonly environmentId?: string }
export type ProjectSelection = { readonly projectId: string } | { readonly workspaceRoot: string } | { readonly noProject: true };
/** A machine a new conversation can run on: this computer or a paired one with the same repository. */
export interface MachineChoice {
  readonly environmentId: string;
  readonly label: string;
  readonly local: boolean;
  readonly status: import("./environmentStatus.js").EnvironmentDisplayStatus;
}
/** Checkouts and branches read from a paired machine's own repository. */
export interface RemoteCheckouts {
  readonly loading: boolean;
  readonly error?: string;
  readonly items: ReadonlyArray<import("./worktrees.js").WorktreeSummary>;
  readonly branches: import("./worktrees.js").WorktreesState["branches"];
}
/** A paired machine that lacks this repository and could get a clone of it. */
export interface AddMachineTarget {
  readonly environmentId: string;
  readonly label: string;
  readonly available: boolean;
  /** Why it cannot be chosen: away, an older T3 server, or a pairing without source-control access. */
  readonly reason?: string;
  /** That machine's folder for new projects plus the repository name. */
  readonly defaultDestination: string;
}
/** This window's repository, as a clone source. */
export interface CloneSource { readonly title: string; readonly sshUrl: string | null; readonly httpsUrl: string | null; readonly protocol: "ssh" | "https" | null }
/** A clone this view started for its new chat, then the copy of the chosen ignored files. */
export interface MachineClone {
  readonly environmentId: string;
  readonly label: string;
  readonly projectId: string;
  readonly name: string;
  readonly phase: "running" | "done" | "failed" | "cancelled";
  readonly stage: string;
  readonly percent: number | null;
  readonly detail: string | null;
  readonly error: string | null;
  readonly copy?: { readonly phase: "pending" | "copying" | "done" | "failed"; readonly error?: string };
}
/** For the Machines list: which machines have this window's repository, which could get a clone, and clones in progress. */
export interface ProjectMachines {
  readonly title: string;
  /** Paired machines with this repository; this computer is implied by a local project. */
  readonly present: ReadonlyArray<string>;
  readonly targets: ReadonlyArray<AddMachineTarget>;
  readonly clones: ReadonlyArray<MachineClone>;
  readonly cloneSource?: CloneSource;
}
export interface ConversationDraft {
  readonly addTargets?: ReadonlyArray<AddMachineTarget>;
  readonly cloneSource?: CloneSource;
  readonly clone?: MachineClone;
  /** Set when a paired machine was chosen: the new conversation runs there. */
  readonly environmentId?: string;
  /** Offered only when a paired machine has this repository; the first entry is this computer. */
  readonly machines?: ReadonlyArray<MachineChoice>;
  /** The chosen machine's checkouts, for the checkout picker. */
  readonly remoteCheckouts?: RemoteCheckouts;
  readonly workspace?: import("./worktrees.js").WorktreeChoice;
  readonly projectId: string | null;
  readonly workspaceRoot: string | null;
  readonly supportsNoProject: boolean;
  readonly modelSelection: ModelSelection | null;
  readonly runtimeMode: RuntimeMode;
  readonly interactionMode: ProviderInteractionMode;
}
export interface ThreadSummary {
  readonly environmentId?: string;
  readonly readOnlyHint?: string;
  /** This parent link crosses environments and may cross projects. */
  readonly remoteDelegation?: boolean;
  readonly remoteSubagents?: ReadonlyArray<{
    readonly id: string; readonly environmentId: string; readonly threadId: string; readonly label: string;
    readonly title: string; readonly status: string; readonly startedAt: string | null;
    readonly stopSubagent?: { readonly threadId: string; readonly subagentId: string };
  }>;
  readonly tags?: OrchestrationV2ThreadShell["tags"];
  /** Fork features only: where the thread stands among the sections under a session. Without a name it owns them. */
  readonly section?: ThreadSection;
  /** Fork features only: what the thread, a side chat or a subagent of it waits for the user to do. */
  readonly request?: {
    readonly kind: "approval" | "input" | "action" | "request";
    readonly since: string | null;
    /** The agent works on beside its question. */
    readonly beside?: boolean;
  };
  readonly hiddenByTag?: boolean;
  readonly hiddenThreadTags?: ReadonlyArray<string>;
  readonly hideTaggedThreads?: boolean;
  readonly stopSubagent?: { readonly threadId: string; readonly subagentId: string };
  readonly pinOrderKey?: string | null;
  readonly createdAt?: string;
  readonly linkedPullRequest?: OrchestrationV2ThreadShell["linkedPullRequest"];
  readonly pullRequests?: OrchestrationV2ThreadShell["pullRequests"];
  /** Unresponsive Stop, scoped to the run the user saw. */
  readonly forceStopRunId?: string;
  readonly guestShare?: ThreadGuestShare | null;
  readonly pendingGuestMessageCount?: number;
  readonly guestSharingDisabledReason?: string;
  /** Machine label for a session on a paired remote environment; absent for local sessions. */
  readonly environmentLabel?: string;
  /** How a finished subagent ended, when it did not complete normally. */
  readonly subagentOutcome?: "failed" | "stopped";
  readonly canChooseWorkspace?: boolean;
  /** A No project thread its T3 0.1.17+ server can move, with its folder, to a linked machine. */
  readonly canMoveToMachine?: boolean;
  /** Why a chat in a project, which Fork Features lets move too, cannot move right now. */
  readonly moveToMachineBlock?: string;
  /** Fork Features: this side chat's server can make it a session of its own. */
  readonly canTurnIntoSession?: boolean;
  /** Fork Features: the move between the project folder and a worktree this thread's server offers. */
  readonly folderMove?: import("./forkThreadActions").ThreadFolderMove;
  readonly worktreePath?: string | null;
  readonly id: string; readonly projectId: string; readonly title: string; readonly status: string;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode; readonly interactionMode: ProviderInteractionMode;
  readonly updatedAt: string; readonly archived: boolean; readonly pinned: boolean;
  readonly lastActiveAt?: string | null;
  /** The thread's server can regenerate its title, and one is being generated now. */
  readonly canRegenerateTitle?: boolean;
  readonly titleRegenerating?: boolean;
  readonly activeRunId: string | null;
  readonly workingStartedAt?: string | null;
  readonly settled?: boolean;
  /** The thread's server records visits, so read state (and Mark unread) is shared with T3 Code. */
  readonly tracksVisits?: boolean;
  /** T3 can mark it unread: read state is tracked and the latest run has completed. */
  readonly canMarkUnread?: boolean;
  /** The latest run finished or failed after the last visit. */
  readonly unseen?: "done" | "failed";
  /** A snoozed thread woke (on time, or early because it needs someone) after the last visit. */
  readonly woke?: boolean;
  /** Hidden on the Snoozed shelf until this time. */
  readonly snoozedUntil?: string;
  /** Present when the server supports snoozing: whether this thread may be snoozed now (not while it waits on the person). */
  readonly canSnooze?: boolean;
  /** Present when the server supports a per-thread auto-settle opt-out: whether auto-settle is on for this thread. */
  readonly autoSettle?: boolean;
  readonly searchTerms?: ReadonlyArray<string>;
  readonly pendingRuntimeRequest?: { readonly id: string; readonly kind: string; readonly createdAt: string } | null;
  readonly branch?: string | null;
  readonly parentThreadId?: string | null;
  readonly relationshipToParent?: "fork" | "subagent" | "side-chat" | null;
  /** Why this thread cannot start a side chat; omitted when it can. The sentence comes from sideChatBlockMessage. */
  readonly sideChatBlock?: "side-chat" | "subagent" | "not-ready" | "unsupported" | "no-message" | "worktree";
  readonly hasUserMessage?: boolean;
  readonly sideChatAttention?: "input" | "approval";
  readonly providerNativeSubagent?: boolean;
  readonly activityRunStatus?: string | null;
  /** Running subagents reported by the thread shell. Omitted when zero. */
  readonly runningSubagentCount?: number;
  /** Set when the thread itself is idle but a visible descendant subagent is still working. */
  readonly waitingOnSubagents?: boolean;
  /** The server's post-settlement background roster (subagents/monitors/tasks that still hold completion), when the server reports one. */
  readonly backgroundWork?: {
    readonly subagents: number;
    readonly monitors: number;
    readonly tasks: number;
    readonly commands: number;
    readonly holdsCompletion: boolean;
    readonly startedAt: string | null;
    /** The roster itself, so a reader can see what is still running rather than only how much. */
    readonly items?: ReadonlyArray<{ readonly kind: string; readonly label: string; readonly awaited?: boolean; /** The helper's own conversation. */ readonly threadId?: string }>;
    /** One line for all of it, in T3 Code's words. */
    readonly title?: string;
  };
}
export type ThreadSearchMatch = OrchestrationThreadSearchMatch;
export interface ComposerSuggestion {
  readonly id: string; readonly label: string; readonly description: string;
  /** `model` is the `/model` command; `named-model` names one in the text. */
  readonly kind: "file" | "directory" | "project" | "thread" | "model" | "named-model" | "usage" | "command" | "skill" | "filter";
  readonly value: string;
  /** Absolute `file://` URL for path suggestions, so the renderer can bind one as a file reference. */
  readonly uri?: string;
  readonly threadContext?: import("@t3tools/contracts/composerContext").ThreadContextRecord;
  /** What a skill's label in the message says. */
  readonly skillName?: string;
  /** The entry is on another machine. */
  readonly machineFile?: import("./machineFiles.js").MachineFileRecord;
  /** Choosing it goes on in the menu with `value` behind the `@`; `kind` is null for a machine. */
  readonly filter?: { readonly kind: import("./mentionFilter.js").MentionKind | null; readonly local?: boolean; readonly away?: boolean };
}
export interface ConversationQueue {
  readonly activeRunId: string | null;
  readonly canSteer: boolean;
  readonly canSendNow?: boolean;
  readonly canReorder: boolean;
  readonly held: boolean;
  /** An idle session keeps these messages until then, unless something starts it first (fork 0.1.17-rev.4). */
  readonly heldUntil?: string;
  readonly entries: ReadonlyArray<QueuedEntry>;
  /** The server keeps a message back while someone edits it. */
  readonly holdsEdits?: boolean;
  /** Ways to send several as one; missing while fewer than two can go. `now` is null when the turn takes none. */
  readonly together?: { readonly choices: ReadonlyArray<QueuedSendChoice>; readonly now: "start" | "steer" | "skip-compaction" | null };
}
export type QueuedSendChoice = import("@t3tools/contracts/orchestrationV2").QueuedSendChoice;
export interface QueuedEntry {
  readonly runId: string; readonly text: string; readonly attachmentNames: ReadonlyArray<string>;
  /** Set for the answer to a question: its message, what it says without the words meant for the agent, and the card to open. */
  readonly answer?: { readonly messageId: string; readonly text: string; readonly place?: import("./answeredQuestions.js").AnsweredPlace };
  /** Who wrote it, and only from a server that sends one author's messages together. */
  readonly author?: "you" | "guest" | "agent" | "automation" | "t3code";
  /** Not sent while someone edits it, or while an earlier message is being edited. */
  readonly editHold?: "edited" | "behind"; readonly editingSince?: string;
  /** Which version this text is, from a server that holds edits back. */
  readonly writtenAt?: string;
}
/** A message that is kept on the session for later. */
export type SavedDraft = import("@t3tools/contracts/sessionDrafts").SessionDraft;
export interface ConversationTasks {
  readonly runId: string;
  readonly steps: ReadonlyArray<{ readonly text: string; readonly status: "pending" | "running" | "completed"; readonly durationMs?: number }>;
}
export type WireTurnItem = typeof OrchestrationV2TurnItemJson.Encoded;
export interface TranscriptItem {
  readonly stopSubagent?: { readonly threadId: string; readonly subagentId: string };
  readonly visibility?: "local" | "inherited" | "synthetic";
  readonly key: string;
  readonly sourceThreadId: string;
  readonly sourceItemId?: string;
  readonly item: WireTurnItem;
  readonly toolLabel: string | null;
  readonly output: string | null;
  readonly needsDetail: boolean;
  readonly canFork?: boolean;
  readonly checkpointRunStatus?: string;
  /** True on a user message when its thread supports rollback and the turn just before it has a ready checkpoint. */
  readonly canRevert?: boolean;
  /** True on a user message that an agent, a scheduled task or a guest sent. */
  readonly fromOther?: boolean;
  /** Set by the page and by search, not sent: an answered question, or the message with its answer. */
  readonly answered?: import("./answeredQuestions.js").AnsweredPlace;
  /** Set by search: the chat has no row for it, as the question shows this answer. */
  readonly merged?: true;
  readonly revertTurnCount?: number;
}
/** Kept per-thread after "Edit from here" so files can still be restored once the conversation has moved on. */
export interface RewindMarker {
  readonly checkpointId: string;
  readonly scopeId: string;
  readonly turnNumber?: number;
  readonly rewoundAt: string;
  readonly rewoundMessageCount: number;
}
export interface RestoreResultFile {
  readonly path: string;
  readonly outcome: "applied" | "conflict" | "kept-untracked";
  readonly yoursPath?: string;
}
export interface RestoreResult {
  readonly turnNumber?: number;
  readonly keptCount: number;
  readonly totalFiles: number;
  readonly files: ReadonlyArray<RestoreResultFile>;
  readonly restoredAt: string;
  readonly skippedStash: boolean;
}
export interface RestoreAttributionFile {
  readonly path: string;
  readonly agent?: { readonly additions: number; readonly deletions: number };
  readonly you?: { readonly additions: number; readonly deletions: number; readonly untracked?: boolean };
  readonly keepVerdict?: "clean" | "conflict";
}
export interface RestorePreview {
  readonly cwd: string;
  readonly branch: string;
  readonly turnNumber?: number;
  readonly checkpointAt: string;
  readonly files: ReadonlyArray<RestoreAttributionFile>;
}
export interface HostStateSnapshot {
  /** Sent only when the webview starts displaying a different chat tab. */
  readonly presentation?: ChatPresentation;
  readonly worktrees?: import("./worktrees.js").WorktreesState;
  /** Sidebar-only checkout listings, fetched from each paired machine. */
  readonly machineCheckouts?: Readonly<Record<string, RemoteCheckouts>>;
  readonly scheduledTasks?: ScheduledTasksState;
  readonly acknowledgedWorking?: { readonly messageId: string; readonly startedAt: string };
  /** The conversation in which this view went on after its last first message. */
  readonly startedThreadId?: string;
  readonly sessionSearch?: SessionSearchState;
  readonly searchPreferences?: SearchPreferences;
  readonly queue?: ConversationQueue | null;
  readonly tasks?: ConversationTasks | null;
  /** Latest sized provider usage report for the active thread (#8144); absent or null hides the composer's context meter. */
  readonly contextUsage?: import("./contextUsage.js").ContextUsageSnapshot | null;
  /** Monotonic within a host instance; prevents slow RPC responses replacing a newer push. */
  readonly revision: number;
  /** Per-session secret marking composer clipboard payloads copied from this extension; see parseComposerClipboardHtml. */
  readonly clipboardNonce?: string;
  readonly phase: HostPhase;
  readonly reconnecting?: boolean;
  readonly home: string;
  readonly workspaceRoots: ReadonlyArray<string>;
  readonly timeFormat?: TimeFormat;
  readonly dateFormat?: DateFormat;
  readonly appearance: AppearanceSettings;
  readonly messageNavigation?: MessageNavigationPlacement;
  /** The conversation's server keeps pasted API keys in files (`secrets.storePasted`, T3 0.1.17). */
  readonly pastedSecretFiles?: boolean;
  /** The machine of the conversation has LaTeX algorithms drawn (`pseudocodeEnabled` in its T3 Code settings). */
  readonly pseudocode?: boolean;
  /** That machine has figures drawn and keeps update pages (`figuresAndUpdatesEnabled` in its T3 Code settings). */
  readonly figures?: boolean;
  /** Sessions list only: the update pages of each session that has any. */
  readonly updates?: Readonly<Record<string, ReadonlyArray<import("./updatePages.js").SessionUpdateRow>>>;
  /** Only for the tab of an update page. */
  readonly updatePage?: import("./updatePages.js").UpdatePageView;
  /** `t3-vscode.broadcastMode` (beta): mask detected emails, IP addresses and keys on screen. */
  readonly broadcastMode?: boolean;
  /** `t3-vscode.resizeImageAttachments`: pictures are made at most 2000 pixels long. */
  readonly resizePictures?: boolean;
  /** `t3-vscode.justifiedText`: longer text has even edges on both sides. */
  readonly justifiedText?: boolean;
  /** `t3-vscode.describeNewPictures`: a new picture opens the window for its description. */
  readonly describePictures?: boolean;
  /** `t3-vscode.cutTakesPictures` and the two below it. Without it both. */
  readonly cutTakes?: CutTakes;
  /** `t3-vscode.questionOpensAs`. Without it a card. */
  readonly questionOpensAs?: QuestionOpensAs;
  /** When Enter sends a message (`t3-vscode.sendShortcut`). */
  readonly sendShortcut?: SendShortcut;
  /** Speed new scheduled tasks start with (`t3-vscode.scheduledTasks.defaultSpeed`). */
  readonly taskDefaultSpeed?: import("./scheduledTasks.js").TaskDefaultSpeed;
  /** How Account & Usage shows a provider with several accounts. */
  readonly usagePanelAccounts?: import("./usage.js").AccountsDisplay;
  readonly notice?: string;
  readonly connectionSetup?: ConnectionSetup;
  readonly managedPolicy?: import("@t3tools/contracts/managedPolicy").ManagedPolicySummary | undefined;
  readonly localManagedPolicy?: import("@t3tools/contracts/managedPolicy").ManagedPolicySummary;
  readonly environment?: { readonly environmentId: string; readonly label: string; readonly serverVersion?: string };
  /** Server version of the machine the active conversation runs on (local or paired remote), for features that machine's server must support. */
  readonly conversationServerVersion?: string;
  /** Set when the active session runs on a paired remote machine: checkout actions, saved-turn diffs and file restores are unavailable. */
  readonly remoteSession?: { readonly environmentId: string; readonly label: string };
  /** The sidebar's Environments section: this computer, paired machines and the collapsed status dot. */
  readonly peerLinks?: import("./peerLinks.js").PeerLinksState;
  readonly linkRequestPeers?: import("./peerLinks.js").PeerLinksState;
  readonly environments?: { readonly local?: { readonly label: string; readonly host: string; readonly serverVersion?: string; readonly canRename?: boolean }; readonly rows: ReadonlyArray<import("./environmentStatus.js").EnvironmentRow>; readonly indicator: import("./environmentStatus.js").EnvironmentIndicator };
  readonly projects: ReadonlyArray<ProjectSummary>;
  readonly threads: ReadonlyArray<ThreadSummary>;
  /** Present while fork features are on: how the window's sessions group, and its workspaces. */
  readonly fork?: import("./projectGroups.js").ForkState;
  readonly answering?: import("./heldAnswers.js").Answering;
  /** Sidebar only. */
  readonly projectMachines?: ProjectMachines;
  readonly archiveLoaded?: boolean;
  readonly archiveLoading?: boolean;
  readonly archiveError?: string;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly usageLimitSources?: UsageLimitSourceSnapshots;
  readonly favoriteModels: ReadonlyArray<FavoriteModel>;
  readonly providerModelPreferences?: ProviderModelPreferences;
  readonly draft: ConversationDraft;
  readonly activeThreadId?: string;
  /** Rewind marker and most recent restore result for the active thread, if any. */
  readonly rewindMarker?: RewindMarker | null;
  readonly restoreResult?: RestoreResult | null;
  /** Server-reported failure of the active thread's latest rollback request (#checkpoint.rollback.fail). */
  readonly rollbackFailure?: string | null;
  readonly transcript: ReadonlyArray<TranscriptItem>;
  /** The server of the active thread is too old to take an option and own words apart, so the option goes out by its label. */
  readonly answersByLabel?: true;
  readonly pending: PendingThreadRequests & {
    readonly secrets: ReadonlyArray<PendingSecretRequest>;
    /** Questions that closed without an answer (Stop cancelled them, or the provider timed them out); their typed text was never sent. */
    readonly unansweredUserInputIds?: ReadonlyArray<string>;
  };
  /**
   * Approvals waiting on a visible descendant conversation, answerable from here (T3 0.1.7) so the
   * reader does not have to open the child's own tab to unblock it.
   */
  readonly childRequests?: ReadonlyArray<ChildRequestSummary>;
  readonly history: { readonly hasMore: boolean; readonly loading: boolean; readonly error: string | null };
  readonly threadLoading: boolean;
  readonly sending: boolean;
  /** A predicted next prompt for the finished run (T3 0.1.8); absent where the server offers none. */
  readonly promptSuggestion?: { readonly runId: string; readonly text: string };
  /** The chat's messages kept for later; missing where its server keeps none. */
  readonly drafts?: ReadonlyArray<SavedDraft>;
  /** Another computer's text for this message box, or its end. */
  readonly unsent?: import("./unsentText.js").UnsentOffer;
}
/** A `request_secret` the agent is waiting on. Never carries the secret value. */
export interface PendingSecretRequest { turnItemId: string; label: string; reason: string; placeholder?: string; delivery?: "file"; createdAt: string | null }
export type SecretRequestAnswer = { readonly type: "save"; readonly secret: string } | { readonly type: "decline" };
export interface SecretRequestAnswerParams { readonly threadId: string; readonly turnItemId: string; readonly answer: SecretRequestAnswer }
export interface RequestResponse {
  readonly threadId: string; readonly requestId: string;
  readonly decision?: string;
  readonly feedback?: string;
  readonly answers?: Readonly<Record<string, unknown>>;
}
export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export function validateRpcMessage(raw: unknown): RpcMessage | null {
  if (!isObject(raw) || typeof raw.id !== "string" || typeof raw.method !== "string") return null;
  if (!Object.values(Methods).includes(raw.method as RpcMethod)) return null;
  return { id: raw.id, method: raw.method as RpcMethod, params: raw.params };
}
export function paramsObject(raw: unknown): Record<string, unknown> {
  if (!isObject(raw)) throw new Error("Invalid request parameters.");
  return raw;
}
export function stringParam(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${key}.`);
  return value;
}

export interface TurnDiffSummary {
  readonly cwd: string;
  readonly branch: string;
  readonly worktreeName?: string;
  readonly files: ReadonlyArray<{ path: string; additions: number; deletions: number }>;
  readonly merges?: ReadonlyArray<{ sourceThreadId: string; sourceTitle: string; sourceBranch: string; destinationBranch: string; appliedAt: string; files: ReadonlyArray<{ path: string; additions: number; deletions: number }> }>;
}

/** A pending request on a descendant conversation, surfaced on its ancestor. */
export interface ChildRequestSummary {
  readonly threadId: string;
  readonly title: string;
  readonly requestId: string;
  readonly kind: string;
  readonly createdAt: string | null;
}
