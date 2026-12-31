import { draftFields, inPictureOrder, isPicture, liveAttachments, readableText, renumberSent, toSentMessage, type CutTakes } from "../shared/pictureLabels.js";
import "../shared/sourceText.js";
import { repositoryProjectLabels } from "../shared/projectNames.js";
import { connectionFailure, type ConnectionLog } from "./connectionLog.js";
import { AuthMcpClientAccess } from "@t3tools/contracts/auth";
import { conversationPullRequests, pullRequestHost, pullRequestOperations, type PullRequestOperation } from "../shared/pullRequests.js";
import { PEER_LINK_REFRESH_MS, peerLinksDenial, peerReachableUrls, type PeerLinksState } from "../shared/peerLinks.js";
import { peerLinkHealth } from "@t3tools/client-runtime/state/peerLinks";
import { ThreadTag, sectionTagChanges } from "@t3tools/contracts/threadTags";
import { clampManagedRuntimeMode, isManagedDriverAllowed, managedPolicyDeniedMessage, managedRuntimeModeDenial, managedCapabilityDenial } from "@t3tools/contracts/managedPolicy";
import { pendingGuestMessageCount, type ThreadGuestShare } from "@t3tools/contracts/guestShare";
import { hiddenThreadKeys } from "@t3tools/client-runtime/state/thread-tag-filter";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { planPinnedReorder, sortPinnedThreadsByOrderKey } from "@t3tools/client-runtime/state/thread-sort";
import { canStopSubagent } from "../shared/subagentStop.js";
import { clearMcpAppSessionApprovals, relayMcpAppRequest, type McpAppNativePort } from "./mcpApps.js";
import { mcpAppFromToolItem } from "@t3tools/shared/toolOutput";
import { mcpAppFileName } from "@t3tools/shared/mcpApp";
import { WorktreeCoordinator, parseWorktreeChoice, type WorktreeTransport, type WorktreeHandoff } from "./worktrees.js";
import { repositoryIdentity, repositoryRemoteKeys, worktreeChanges, applyWorktreeFiles, currentBranch } from "./worktreeGit.js";
import type { WorktreeChoice, WorktreeSummary } from "../shared/worktrees.js";
import { DEFAULT_REFRESH_INTERVAL_MINUTES, refreshIntervalMs } from "../shared/refreshSettings.js";
import { attachedFile, type AttachedFile, contextIsReferenced, formatComposerMessage, messageContextWithSideChats, messageContextWithReplies, RESPONSE_OPENING_MAX_CHARS, responseRecordsForMessage, sideChatRecordsForMessage, type FileReference } from "../shared/composerContext.js";
import { NO_PROJECT_MOVE_MINIMUM_SERVER_VERSION, RESPONSE_REPLY_MINIMUM_SERVER_VERSION, noProjectMoveSupported, responseRepliesSupported } from "../shared/serverVersion.js";
import { offersLinkedEnvironments } from "@t3tools/client-runtime/link-request";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { machineFileContextRecord, machineFileCopyName, machineFileName, machineFileNote, machineFilesForMessage, messageContextWithMachineFiles, withoutRemovedMachineFiles, type MachineFileRecord, type MachineFileState, type SentMachineFile } from "../shared/machineFiles.js";
import { FILTERED_RESULT_LIMIT, machineNamed, mentionBlock, nameMachines, parseMentionFilter, searchesKind, type MentionScope } from "../shared/mentionFilter.js";
import { parseUpdateLinkHref, updateLinkHref, type UpdateLink } from "@t3tools/shared/updateLinks";
import type { SessionUpdateOpenResult, SessionUpdateRow } from "@t3tools/contracts/sessionUpdates";
import { UpdatePages } from "./updatePages.js";
import { marksSinceOf, type UpdatePageView } from "../shared/updatePages.js";
import type { SessionDraft, SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import { isAhead } from "../shared/draftTime.js";
import { isForkComposerCommand } from "@t3tools/shared/composerTrigger";
import { reopenMessage, type KeptFile } from "../shared/messageHistory.js";
import { holdsUnsent, unsentWriter, type OtherUnsent, type SyncedUnsent, type TakenUnsent, type UnsentOffer } from "../shared/unsentText.js";
import { createUnsentSync, type UnsentSync } from "./unsentSync.js";
import { download, machineFileState, readMachineFile, type FileCalls } from "./machineFiles.js";
import type { OrchestrationMessageContext, ResponseContextRecord, ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { resolveDateFormat, resolveTimeFormat, type DateFormat, type TimeFormat } from "../shared/timeFormat.js";
import { ComposerDraftStore, type StoredComposerDraft } from "./composerDraftStore.js";
import { isAccountNameEntry } from "@t3tools/shared/everywhereAccounts";
import { AnswerRefused, HeldAnswers, type AnswerPort, type AnswerRef } from "./heldAnswers.js";
import { noteFiles, parseAnswerEdit, type Answering } from "../shared/heldAnswers.js";
import { firstRequestId } from "../shared/reopenedQuestions.js";
import { answerToSend } from "../shared/questionChoice.js";
import { seedUserInputDraftAnswers } from "@t3tools/client-runtime/state/thread-requests";
import type { ViewDraft } from "../shared/viewDraft.js";
import type { TextSelection } from "../shared/composerAttachments.js";
/** Shared T3 connection and projections, with navigation and drafts owned by each webview. */
import { createHash, randomUUID } from "node:crypto";
import { holdsKey } from "@t3tools/client-runtime/secret-request";
import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { workspaceRelativeFilePath } from "@t3tools/shared/path";
import { fileUrlOf, pathsLike } from "./fileLinks.js";
import { ScheduledTaskUpsertInput, type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { OrchestrationV2TurnItemJson, isProviderNativeSubagentThread, type OrchestrationV2ShellSnapshot, type OrchestrationV2ShellStreamItem, type OrchestrationV2ThreadProjection, type OrchestrationV2ThreadStreamItem, type OrchestrationV2TurnItem, type OrchestrationV2ThreadShell, type OrchestrationV2Checkpoint, type OrchestrationV2ArchivedShellSnapshot } from "@t3tools/contracts/orchestrationV2";
import { ModelSelection as ModelSelectionSchema } from "@t3tools/contracts/modelSelection";
import { type ChatAttachment, getProviderAttachmentLimitError, PROVIDER_SEND_TURN_MAX_FILE_BYTES } from "@t3tools/contracts/chatAttachment";
import { ProviderApprovalDecision, ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { isProviderWorkspaceSnapshotCurrent, type ServerConfig } from "@t3tools/contracts/server";
import { type AssetResource, type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { restoreAttribution, restoreDryRun, restoreExecute, execGit, nodeIo } from "./checkpointRestore.js";
import * as ShellState from "@t3tools/client-runtime/state/shell";
import { availableScratchWorkspaceRoot, getAddProjectInitialQuery, getCloneDestinationPath, getCloneDirectoryName } from "@t3tools/client-runtime/operations/projects";
import { cloneUrlForProtocol, cloneUrlProtocol, isDefaultCopiedFile, type CloneProtocol } from "../shared/cloneUrl.js";
import { execFile } from "node:child_process";
import { lstat, open as openFile } from "node:fs/promises";
import { applyOrchestrationV2ProjectionEvent, applyOrchestrationV2ThreadTextDelta, getProjectionArrayReplacementIndex } from "@t3tools/client-runtime/state/orchestration-v2-projection";
import { replaceTranscriptRows } from "../shared/transcriptWire.js";
import { derivePendingSecretRequests } from "./pendingSecrets.js";
import { unansweredUserInputIds } from "./unansweredRequests.js";
import { derivePendingThreadRequests, createQuestionHistoryProjector } from "@t3tools/client-runtime/state/thread-requests";
import { turnItemIsWorkspacePreparation } from "@t3tools/client-runtime/state/turn-item-presentation";
import { canForkProjectedAssistantItem, deriveThreadQueueWorkflowState, queuedSendChoices } from "@t3tools/client-runtime/state/thread-workflows";
import { mergeOlderHistoryIntoProjection, EMPTY_THREAD_HISTORY_META, applyHistoryPageMeta, type ThreadHistoryMeta } from "@t3tools/client-runtime/state/thread-history-merge";
import { resolveWorkEntryToolPresentation } from "@t3tools/client-runtime/work-log/presentation";
import { turnItemNeedsDetailFetch, turnItemOutputImages, turnItemOutputText } from "@t3tools/client-runtime/work-log/item-detail";
import { deriveThreadTitleSeed } from "@t3tools/client-runtime/operations";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import type { ChildRequestSummary, AddMachineTarget, MachineChoice, MachineClone, RemoteCheckouts, ThreadSummary, HostStateSnapshot, HostPhase, ModelSelection, TranscriptItem, WireTurnItem, RequestResponse, SecretRequestAnswerParams, ConversationDraft, ProjectSelection, ProjectSummary, FavoriteModel, ComposerSuggestion, ThreadSearchMatch, RewindMarker, RestoreResult, RestorePreview } from "../shared/bridge.js";
import { ATTACHMENT_ONLY_BOOTSTRAP_PROMPT, threadContextRecord } from "@t3tools/shared/composerContextReferences";
import { orchestrationV2WorktreePending } from "@t3tools/shared/orchestrationV2ThreadError";
import { parseSideChatMessage, sideChatBlockCode, sideChatBlockMessage, type SideChatBlock } from "../shared/sideChats.js";
import { threadIsWorking } from "../shared/sessionTree.js";
import { FORK_UNAVAILABLE_MESSAGE, slashSuggestions, hasMentionableModels, modelSuggestions, projectSuggestions } from "../shared/composerSuggestions.js";
import { presentPendingBackgroundWork, presentRunStop } from "@t3tools/client-runtime/state/thread-execution";
import { threadPullRequestSearchTerms } from "@t3tools/shared/threadPullRequests";
import { withSubagentWorkingState, statusIsWorking } from "../shared/sessionTree.js";
import { backgroundWorkHoldsCompletion } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { indexBy } from "./projectionIndex.js";
import { resolveUserMessagePresentation } from "@t3tools/client-runtime/user-message";
import { turnCheckpointRange, turnDiffFiles, turnDiffFileRequest, type TurnDiff, type TurnDiffFile } from "./turnDiff.js";
import { attachMergesToTurns, extractFilePatch, type MergeRecord } from "./mergeRecords.js";
import { conversationActivity, queueFor } from "./conversationActivity.js";
import { latestContextUsage } from "../shared/contextUsage.js";
import { taskEditVersion, supportedSchedule, type TaskOrigin, type ScheduledTaskEditorRequest } from "../shared/scheduledTasks.js";
import { sessionActivityAt } from "./sessionActivity.js";
import { environmentDisplayStatus, environmentIndicator, expiryLabel, grantsSettingsWrite, type EnvironmentRow } from "../shared/environmentStatus.js";
import { pairWithServer, PairingError, type PairedSession } from "./pairing.js";
import type { StoredDeviceKey } from "./deviceKey.js";
import { questionContextParts } from "../shared/questionContext.js";
import { isRemovedMachine } from "@t3tools/shared/everywhereMachines";
import { modelListChange } from "./everywhereModelLists.js";
import { localSessionAuth } from "./localSession.js";
import type { StartOutcome } from "./serverStart.js";
import { connectionSetup, discoverServer, sameOrigin, type DiscoveredServer } from "./serverDiscovery.js";
import type { ConnectionProblem, ConnectionSetup } from "../shared/connectionSetup.js";
import type { CredentialStore } from "./sessionStore.js";
import type { T3Client, Subscription } from "./t3Client.js";
import type { MultiEnvironmentClient } from "./multiEnvironmentClient.js";
import { DEFAULT_APPEARANCE, resolveAppearance, type AppearanceSettings } from "../shared/appearance.js";
import { EnvironmentId, ThreadId, type RunId } from "@t3tools/contracts/baseSchemas";
import { hostedThreadLink } from "@t3tools/shared/threadLinks";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { canSnooze, effectiveSnoozed, threadWokeAt, isThreadWokeUnseen } from "@t3tools/client-runtime/state/thread-settled";
import { unseenRun } from "../shared/threadAttention.js";
import { ThreadVisits } from "./threadVisits.js";
import { answeredPlace, answerIdOfRow } from "../shared/answeredQuestions.js";
import { answerMessageId, isAnswerMessageId } from "@t3tools/shared/agentText";
import { pdfFileName, type AttachedPdf } from "./attachedPdf.js";
import { htmlVisual, isPdf, type ChatAssetReference, type ChatAssetSource } from "../shared/chatVisuals.js";
import { resolveMessageNavigation, type MessageNavigationPlacement } from "../shared/messageNavigation.js";
import { resolveSendShortcut } from "../shared/sendShortcut.js";
import { resolveTaskDefaultSpeed } from "../shared/scheduledTasks.js";
import { resolveAccountsDisplay, type AccountsDisplay } from "../shared/usage.js";
import { classifyMarkdownImageSource } from "@t3tools/client-runtime/markdown-images";
import { attachmentMessageContext, attachmentUploadInput, uploadedAs, canInsertLocalFilePaths, type AttachmentReference, type DraftAttachment } from "../shared/composerAttachments.js";

import { SessionSearchJob, supportsThreadFindStream, type SearchRow } from "./sessionSearch.js";
import type { SessionSearchOptions } from "../shared/sessionSearch.js";
import { resolveSearchPreferences, type SearchPreferences, type SessionSearchPreview } from "../shared/sessionSearchPresentation.js";
import { forkFeatureEnabled } from "../shared/forkFeatures.js";
import { forkThreadActionEnabled, projectChatMoveRefusal, projectChatMoveWait, threadFolderMove, threadFolderMoveQuestion, type ForkThreadAction, type ThreadFolderMove } from "../shared/forkThreadActions.js";
import { forkSessionFields } from "./forkSessionList.js";
import { projectGroups, type ForkState, type WindowProjects } from "../shared/projectGroups.js";
import { parseQuestionOpensAs, parseQuestionWindow, type QuestionWindow } from "../shared/questionWindow.js";
import { parseChatColumns, type ChatColumnsChoice } from "../shared/chatColumns.js";
import { projectKeyOf, type MachineProject } from "../shared/workspaceProjects.js";
import { WorkspaceStore } from "./workspaceStore.js";
import { followClone, type CloneAttempt, type LocalCloneProgress } from "./localClone.js";
import { filterModelPreferencesPatch, mergeModelOrder } from "@t3tools/client-runtime/state/shared-settings";
import { resolveModelPreferences } from "@t3tools/shared/serverSettings";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type ServerSettings, type ServerSettingsPatch } from "@t3tools/contracts/settings";
import { defaultProviderModelPreference, getProviderModelPreference, orderedProviderModels, type ModelPickerPreferences } from "../shared/modelPreferences.js";

export type HostTransport = Pick<T3Client, "pullRequestRequest" | "listScheduledTasks" | "subscribeScheduledTasks" | "upsertScheduledTask" | "setScheduledTaskEnabled" | "runScheduledTask" | "rotateWebhookToken" | "listWebhookDeliveries" | "getWebhookDelivery" | "connected" | "onClose" | "onConfig" | "connect" | "disconnect" | "snapshotShell" | "subscribeShell" | "subscribeThread" | "getThreadProjection" | "dispatch" | "answerSecretRequest" | "createProject" | "ensureScratchProject" | "getHistory" | "getTurnItem" | "snapshotArchive" | "searchThreads" | "searchPaths" | "refreshProviders" | "captureTurnBaseline" | "findTurnBaseline" | "getSavedTurnDiff" | "getDiffFileContents" | "forceStopThread" | "answerLinkRequest" | "createGuestShare" | "searchThreadStream" | "mcpAppCallTool" | "mcpAppToolInfo" | "mcpAppReadResource" | "mcpAppUpdateModelContext"> & Partial<Pick<T3Client, "subscribePromptSuggestion" | "sessionDrafts" | "updateSettings">> & Partial<Pick<T3Client, "linkPeer" | "unlinkPeer" | "threadHandoffOptions" | "threadHandoffStart">> & Partial<Pick<MultiEnvironmentClient, "sessionUpdates" | "readFolderStatus" | "moveThreadToNewWorktree" | "moveThreadToProject">> & { adoptThreadHandoff?: (environmentId: string, threadId: string) => Promise<void> } & { storePastedSecret?: (threadId: string, value: string, environmentId?: string) => Promise<string> } & Partial<Pick<T3Client, "launchThread">> & { mintPeerPairingCodeOn?: (environmentId: string, access: import("@t3tools/contracts/auth").AuthMcpClientAccess) => Promise<string> } & { listPeerLinks?: (threadId?: string) => ReturnType<T3Client["listPeerLinks"]> } & Partial<WorktreeTransport> & { readonly config: Pick<ServerConfig, "providers" | "scratchWorkspaceRoot" | "usageLimitSources"> & Partial<Pick<ServerConfig, "environment" | "settings" | "managedPolicy" | "directEndpoints" | "pastedSecretFiles">> | null }
  // Remote environments: assets and attachments live on the server that owns the conversation.
  & { createAssetUrl(resource: AssetResource, threadId?: string): ReturnType<T3Client["createAssetUrl"]>;
    uploadAttachment(input: AttachmentCreateUploadUrlInput, bytes: Uint8Array, environmentId?: string): ReturnType<T3Client["uploadAttachment"]>;
    deleteAttachment(attachmentId: string, environmentId?: string): Promise<void> }
  & Partial<Pick<MultiEnvironmentClient, "threadEnvironment" | "ownsThread" | "projectEnvironment" | "configForThread" | "remoteStatuses" | "configForEnvironment" | "environmentCalls" | "localCalls" | "cloneAccess" | "settingsWritable" | "filesReadable">>;
/** A linked machine in the "Continue on another machine" list. */
export interface HandoffChoice {
  readonly environmentId: string; readonly label: string; readonly reason: string | null;
  /** Set when that machine needs to be told the project: those to choose from, likeliest first. */
  readonly projects?: ReadonlyArray<{ readonly id: string; readonly title: string; readonly workspaceRoot: string }>;
}
export interface HostStateOptions {
  readonly log?: ConnectionLog;
  readonly worktreeStorageRoot?: string;
  /** Where "Restore files to this point" saves kept files' pre-restore bytes, before re-applying them. */
  readonly restoreStorageRoot?: string;
  readonly assertTrustedWorkspace?: () => Promise<void>;
  /**
   * Whether a view renders a transcript. The Sessions sidebar does not — nothing under
   * `SidebarView` reads one — so building and pushing it there costs a full row mapping and the
   * largest field in the payload for nothing. Defaults to every view, so a host driven directly
   * (tests, scripts) keeps the complete snapshot.
   */
  readonly rendersTranscript?: (viewId: string) => boolean;
  readonly taskOrigins?: () => ReadonlyArray<TaskOrigin>;
  readonly saveTaskOrigin?: (origin: TaskOrigin) => PromiseLike<void>;
  readonly draftStore?: ComposerDraftStore;
  /** This computer, for the other computers of the person. It says nothing about it. */
  readonly computerId?: string;
  /** Keeps the text of half-finished answers over a reload. */
  readonly answerStore?: Pick<AnswerPort<ChatAttachment>, "saved" | "save">;
  readonly home: string;
  readonly credentials: CredentialStore;
  readonly serverStartupHint?: string | undefined;
  readonly workspaceRoot?: () => string | null;
  readonly workspaceRoots?: () => ReadonlyArray<string>;
  readonly timeFormat?: () => TimeFormat;
  readonly dateFormat?: () => DateFormat;
  readonly appearance?: () => AppearanceSettings;
  readonly messageNavigation?: () => MessageNavigationPlacement;
  readonly sendShortcut?: () => unknown;
  readonly broadcastMode?: () => unknown;
  readonly resizePictures?: () => unknown;
  readonly justifiedText?: () => unknown;
  readonly describePictures?: () => unknown;
  readonly cutTakes?: () => CutTakes;
  readonly questionOpensAs?: () => unknown;
  readonly taskDefaultSpeed?: () => unknown;
  readonly usagePanelAccounts?: () => unknown;
  readonly saveUsagePanelAccounts?: (value: AccountsDisplay) => PromiseLike<void>;
  readonly favoriteModels?: () => ReadonlyArray<FavoriteModel>;
  readonly saveFavoriteModels?: (favorites: ReadonlyArray<FavoriteModel>) => PromiseLike<void>;
  readonly forkFeaturesEnabled?: () => boolean;
  readonly chatColumns?: () => unknown;
  readonly saveChatColumns?: (choice: ChatColumnsChoice) => PromiseLike<void>;
  readonly questionWindow?: () => unknown;
  readonly saveQuestionWindow?: (value: QuestionWindow) => PromiseLike<void>;
  /** The T3 Code workspace whose file this window shows. */
  readonly openWorkspaceId?: () => string | undefined;
  readonly modelPreferences?: () => ModelPickerPreferences;
  readonly saveModelPreferences?: (preferences: ModelPickerPreferences) => PromiseLike<void>;
  readonly searchPreferences?: Partial<SearchPreferences>;
  readonly saveSearchPreferences?: (preferences: SearchPreferences) => PromiseLike<void>;
  readonly pickProject?: (projects: ReadonlyArray<ProjectSummary>, supportsNoProject: boolean, workspaceRoots: ReadonlyArray<string>) => Promise<ProjectSelection | null>;
  readonly discover?: typeof discoverServer;
  readonly pair?: typeof pairWithServer;
  /** The key this installation signs in with; absent pairs with a plain 30-day session. */
  readonly deviceKey?: () => Promise<StoredDeviceKey>;
  /** Asks the background service or the desktop app to start T3. */
  readonly startServer?: () => Promise<StartOutcome>;
  readonly startCheckMs?: number;
  readonly reconnectDelayMs?: number;
  /** Delay before refetching the archive after a thread leaves the active list. */
  readonly archiveRefreshDelayMs?: number;
  readonly worktreeRefreshMinutes?: () => number;
}
interface TranscriptCache {
  rows: HostStateSnapshot["transcript"];
  readonly positions: number[];
  readonly dirty: Set<number>;
  readonly sources: Set<string>;
  readonly inputs: unknown[];
  revision: symbol;
}
interface ThreadState {
  /** The machine that supplies this data. Another one can have a chat of the same id. */
  machine: string | undefined;
  presentation?: {
    projection: OrchestrationV2ThreadProjection;
    details: ReturnType<typeof conversationDetails>;
    transcript?: TranscriptCache;
  };
  projection: OrchestrationV2ThreadProjection | null;
  sequence: number;
  history: ThreadHistoryMeta;
  loading: boolean;
  subscription: Subscription | null;
  /** Predicted next prompt (T3 0.1.8); null where the server offers none or does not serve it. */
  promptSuggestion: { readonly runId: string; readonly text: string } | null;
  promptSuggestionSubscription: Subscription | null;
  /** Messages kept on the session for later; null until they are known. */
  drafts: ReadonlyArray<SessionDraft> | null;
  draftsSubscription: Subscription | null;
  /** What is typed on the session and not sent, by its server; undefined until that is known. */
  unsent: SessionUnsent | null | undefined;
  /** Bumped to drop a stream's late items once it is replaced by a fresh snapshot. */
  streamGeneration: number;
  /** Text deltas that did not apply; at the limit the thread streams full events instead (as T3's web client does). */
  textDeltaResyncs: number;
  /** The stream failed after its automatic retry; the next subscription pass opens a new one. */
  streamFailed: boolean;
}
const MAX_TEXT_DELTA_RESYNCS = 2;
const encodeTurnItem = Schema.encodeSync(OrchestrationV2TurnItemJson);
/** What a Stop is about: the agent's own turn, `everything` under it too, or one helper of it. */
export type StopScope = { readonly everything?: boolean; readonly subagentId?: string };
const NAMED_STOP_MS = 30_000, stopTargetKey = (id: string, { everything, subagentId }: StopScope) => JSON.stringify([id, everything === true, subagentId]);
/** The files of a message or of an answer. */
const attachmentsOf = (item: OrchestrationV2TurnItem) => item.type === "user_message" ? item.attachments : item.type === "user_input_request" ? Object.values(item.questionAnswer?.attachmentsByQuestionId ?? {}).flat() : [];
function conversationDetails(projection: OrchestrationV2ThreadProjection | null) {
  return {
    ...conversationActivity(projection),
    contextUsage: latestContextUsage(projection),
    pending: projection ? { ...derivePendingThreadRequests(projection), secrets: derivePendingSecretRequests(projection.visibleTurnItems), ...unansweredUserInputIds(projection) } : { approvals: [], userInputs: [], secrets: [] },
  };
}
const emptyConversation = conversationDetails(null);
const blankThread = (machine?: string): ThreadState => ({ machine, projection: null, sequence: -1, history: EMPTY_THREAD_HISTORY_META, loading: true, subscription: null, promptSuggestion: null, promptSuggestionSubscription: null, drafts: null, draftsSubscription: null, unsent: undefined, streamGeneration: 0, textDeltaResyncs: 0, streamFailed: false });
export const SIDEBAR_VIEW_ID = "sidebar";
interface ViewState {
  workspaceChoice?: WorktreeChoice;
  activeThreadId: string | undefined;
  draftProjectId: string | undefined;
  draftWorkspaceRoot: string | null | undefined;
  draftModelSelection: ModelSelection | undefined;
  draftRuntimeMode: RuntimeMode;
  draftInteractionMode: ProviderInteractionMode;
  sending: boolean;
  /** The conversation in which this view went on after its last first message. */
  startedThreadId?: string;
  chatActive: boolean;
  chatThreadId: string | undefined;
  /** A paired machine chosen for this view's next new conversation; undefined runs it on this computer. */
  draftEnvironmentId?: string;
}
const blankView = (): ViewState => ({ activeThreadId: undefined, draftProjectId: undefined, draftWorkspaceRoot: undefined,
  draftModelSelection: undefined, draftRuntimeMode: "auto", draftInteractionMode: "default", sending: false, chatActive: false, chatThreadId: undefined });
/** How a paired machine's server prepares a new conversation's checkout. Parallel runs, branches and pull requests stay local. */
function remoteWorkspaceStrategy(choice: WorktreeChoice) {
  if (choice.runs?.length || choice.type === "branch" || choice.type === "pr") throw new Error("On another machine, choose its root checkout, one of its worktrees or a new worktree.");
  if (choice.type === "existing") {
    if (!choice.path) throw new Error("Choose a worktree on that machine.");
    return { type: "existing_worktree" as const, worktreePath: choice.path, ...(choice.branch ? { branch: choice.branch } : {}) };
  }
  if (choice.type === "new") return { type: "worktree" as const, baseRef: choice.baseRef?.trim() || "HEAD", ...(choice.branch?.trim() ? { branch: choice.branch.trim() } : {}), ...(choice.startFromOrigin ? { startFromOrigin: true } : {}) };
  return { type: "root" as const };
}
/** As in T3 Code: larger files would arrive truncated. */
const COPYABLE_FILE_MAX_BYTES = 1024 * 1024;
/** T3's sidebar presentation needs an environment; read state never depends on which. */
const ATTENTION_ENVIRONMENT = EnvironmentId.make("attention");
const describeError = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause);
/** A stored address that no longer parses must not break the sidebar. */
const hostOf = (url: string): string => { try { return new URL(url).host; } catch { return url; } };
/** Checks for the started server, a second apart: a first start prepares its database. */
const START_CHECKS = 60;
function authFailure(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && (
    ("reason" in cause && cause.reason === "authentication") ||
    ("_tag" in cause && cause._tag === "EnvironmentAuthInvalidError") ||
    ("status" in cause && cause.status === 401));
}

export class HostState {
  readonly worktrees: WorktreeCoordinator | null;
  private readonly repositoryIdentities = new Map<string, string>();
  /** Remote URLs of the window's folders, matched against remote environments' repository identities. */
  private workspaceRemoteKeys = new Map<string, ReadonlySet<string>>();
  private readonly acceptedMessages = new Map<string, { messageId: string; startedAt: string }>();
  private readonly composerDrafts: ComposerDraftStore;
  /** Of each box that is shown, by its draft's id, and of one that goes until its text is with the server. */
  private readonly unsentSyncs = new Map<string, { readonly sync: UnsentSync; readonly threadId: string }>();
  /** Boxes beside which a pasted key waits. */
  private readonly keyedBoxes = new Set<string>();
  /** Files that came for a box, until it says that it has them. */
  private readonly takenUnsent = new Map<string, { readonly id: string; readonly viewId: string; readonly revision: number; readonly both: boolean; readonly files: NonNullable<SyncedUnsent["files"]>; /** Null once the box has it. */ readonly bytes: ReadonlyMap<string, Uint8Array> | null }>();
  private readonly held: HeldAnswers<ChatAttachment>;
  private readonly draftUploads = new Set<string>();
  private readonly sessionSearches = new Map<string, SessionSearchJob>();
  private searchPreferences: SearchPreferences;
  /** Panel display chosen in a renderer, for hosts that do not persist it in settings. */
  private usagePanelAccounts: AccountsDisplay = "pooled";
  private phase: HostPhase = "discovering";
  private recovery: { views: Map<string, HostStateSnapshot>; threads: Map<string, ThreadState> } | null = null;
  private notice: string | undefined;
  private connectionProblem: ConnectionProblem | undefined;
  private starting = false;
  private readonly setup: ConnectionSetup;
  private server: DiscoveredServer | null = null;
  /** Scopes of this computer's session with the local server; empty when unknown. */
  private localScopes: ReadonlyArray<string> = [];
  private shell: OrchestrationV2ShellSnapshot | null = null;
  private readonly parked = new Set<string>();
  private readonly views = new Map<string, ViewState>([[SIDEBAR_VIEW_ID, blankView()]]);
  private archive: OrchestrationV2ArchivedShellSnapshot | null = null;
  private archiveRefresh: ReturnType<typeof setTimeout> | null = null;
  /** A move arrived while an archive fetch was in flight; that fetch may predate it. */
  private archiveStale = false;
  private archiveLoad: Promise<void> | null = null;
  private archiveGeneration = 0;
  private archiveError: string | undefined;
  private readonly threads = new Map<string, ThreadState>();
  private shellSubscription: Subscription | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private scheduledTasks: ReadonlyArray<ScheduledTask> = [];
  private scheduledTaskError: string | undefined;
  private scheduledTasksLoading = true;
  private readonly scheduledTaskWaiters = new Set<() => void>();
  private scheduledSubscription: Subscription | null = null;
  private scheduledGeneration = 0;
  private disposed = false;
  private readonly emptyThreads = new Set<string>();
  private readonly uploads = new Map<string, { attachment: ChatAttachment; environmentId: string; owners: Set<string>; sent: boolean }>();
  private revision = 0;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private emitting: Map<string, HostStateSnapshot> | null = null;
  private readonly derived = new Map<string, { inputs: readonly unknown[]; value: unknown }>();
  private projectionRevision = 0;
  private shellChange: { workspaces?: string } | null = null;
  private wakeDeadline: { threads: readonly OrchestrationV2ThreadShell[]; at: number } | null = null;
  private readonly clipboardNonce = randomUUID();
  private readonly retainedHistory = new Map<string, { machine: string | undefined; projection: OrchestrationV2ThreadProjection; history: ThreadHistoryMeta }>();
  private readonly listeners = new Map<(state: HostStateSnapshot) => void, string>();
  private readonly encodedItems = new WeakMap<OrchestrationV2TurnItem, Omit<TranscriptItem, "key" | "sourceThreadId">>();
  private readonly transcriptRows = new WeakMap<TranscriptItem["item"], TranscriptItem>();
  private readonly projectQuestionHistory = createQuestionHistoryProjector();
  /** Read by `chatAsset`, which must find a picture in the question it belongs to, and only for the session `id` that opened it. */
  private readonly openedQuestions = new Map<string, { readonly id: string; readonly sourceThreadId: string; readonly item: Extract<OrchestrationV2TurnItem, { type: "user_input_request" }> }>();
  private readonly pathIdentities = new Map<string, string>();
  private readonly workspaceRefreshes = new Map<string, Promise<unknown>>();
  private worktreeRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private worktreePoll: ReturnType<typeof setTimeout> | null = null;
  private readonly rewindMarkers = new Map<string, RewindMarker>();
  private readonly restoreResults = new Map<string, RestoreResult>();
  /** Sessions expanded in each view's Sessions list: their transcripts carry their provider subagents' live status. */
  private readonly watchedSessions = new Map<string, ReadonlySet<string>>();
  /** The waiting message each page is editing, which its server keeps back meanwhile. `opened`: when it was last written then. */
  private readonly queueEdits = new Map<string, { readonly threadId: string; readonly runId: RunId }>();

  private readonly options: HostStateOptions;
  private readonly client: HostTransport;
  constructor(options: HostStateOptions, client: HostTransport) {
    this.options = options; this.client = client; this.composerDrafts = options.draftStore ?? new ComposerDraftStore(); this.composerDrafts.changed = (record) => this.unsentSyncs.get(record.id)?.sync.changed();
    // Reads what a reload left; without that and with the switch off it does nothing.
    this.held = new HeldAnswers<ChatAttachment>({
      upload: (file, bytes, machine) => this.client.uploadAttachment(attachmentUploadInput(file.name, file.type, bytes.byteLength), bytes, this.remoteTarget(machine)),
      release: (attachment, machine) => { void (async () => this.client.deleteAttachment(attachment.id, this.remoteTarget(machine)))().catch(() => undefined); },
      changed: () => this.scheduleEmit(), saved: () => this.options.answerStore?.saved() ?? [], save: (all) => this.options.answerStore?.save(all),
    });
    this.worktrees = options.worktreeStorageRoot ? new WorktreeCoordinator({ storageRoot: options.worktreeStorageRoot, client,
      scope: () => this.draftScope(), projects: () => this.visibleLocalProjects().map(p => ({ id: p.id, title: p.title, workspaceRoot: p.workspaceRoot, scripts: p.scripts })),
      threads: () => this.visibleThreads().filter(t => !this.remoteThread(t.id)).map(t => ({ id: t.id, projectId: t.projectId, title: t.title, status: t.status,
        modelSelection: t.modelSelection, runtimeMode: t.runtimeMode, interactionMode: t.interactionMode,
        branch: t.branch, worktreePath: t.worktreePath, activeRunId: t.activeRunId ?? (this.acceptedMessages.has(t.id) ? "pending" : null),
        updatedAt: DateTime.formatIso(t.updatedAt), archived: t.archivedAt !== null, pinned: t.pinnedAt != null, settled: t.settledOverride === "settled" })),
      windowRoots: () => this.workspaceRoots(),
      changed: () => { this.derived.delete("worktrees"); this.scheduleEmit(); },
      assertTrusted: options.assertTrustedWorkspace ?? (async () => {}) }) : null;
    this.setup = connectionSetup(options.home, options.serverStartupHint);
    this.searchPreferences = resolveSearchPreferences(options.searchPreferences);
    client.onClose = () => {
      this.stopShellThreadWaits(); this.followUpdatePages();
      if (this.recovery) return;
      void this.enqueue(() => this.recoverConnection()).catch((cause) => {
        if (!this.disposed) this.setPhase("error", describeError(cause));
      });
    };
    client.onConfig = config => {
      this.derived.delete("threadList");
      const environmentId = config.environment?.environmentId;
      if (environmentId && peerLinksDenial(config)) {
        this.peerLists.delete(environmentId); this.peerListErrors.delete(environmentId); this.peerListCheckedAt.delete(environmentId);
      }
      this.reconcileAllDrafts(); this.followUpdatePages(); this.scheduleEmit();
    };
    this.refreshIntervalsChanged();
  }
  refreshIntervalsChanged(): void {
    if (this.worktreePoll) clearTimeout(this.worktreePoll);
    this.worktreePoll = null;
    if (!this.worktrees || this.disposed) return;
    const configured = this.options.worktreeRefreshMinutes?.() ?? DEFAULT_REFRESH_INTERVAL_MINUTES;
    const interval = refreshIntervalMs(Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_REFRESH_INTERVAL_MINUTES);
    if (interval === null) return;
    this.worktreePoll = setTimeout(() => {
      this.worktreePoll = null;
      this.scheduleWorktreeRefresh();
      this.refreshIntervalsChanged();
    }, interval);
    this.worktreePoll.unref();
  }
  private scheduleWorktreeRefresh(): void {
    if (!this.worktrees || !this.client.connected || this.disposed || this.worktreeRefreshTimer) return;
    this.worktreeRefreshTimer = setTimeout(() => {
      this.worktreeRefreshTimer = null;
      if (this.client.connected && !this.disposed) void this.refreshRepositoryIdentities().then(() => this.worktrees?.refresh()).catch(() => {});
    }, 150);
  }
  onDidChangeState(listener: (state: HostStateSnapshot) => void, viewId = SIDEBAR_VIEW_ID): () => void {
    this.requireView(viewId);
    this.listeners.set(listener, viewId); listener(this.snapshot(viewId));
    return () => { this.listeners.delete(listener); };
  }
  registerView(viewId: string, sourceViewId?: string, chat = true): void {
    if (this.disposed) throw new Error("T3 extension is closed.");
    if (this.views.has(viewId)) throw new Error("This conversation view is already open.");
    // A handoff copies the selection once; subsequent changes belong to each view.
    const source = sourceViewId ? this.requireView(sourceViewId) : blankView();
    if (chat && sourceViewId) for (const upload of this.uploads.values()) if (upload.owners.has(sourceViewId)) upload.owners.add(viewId);
    const view: ViewState = { ...source, sending: false, chatActive: chat, chatThreadId: chat ? source.activeThreadId : undefined };
    // The first message was the source's own.
    delete view.startedThreadId;
    // A new chat starts on the machine its source tab chose; a tab opened on an existing conversation does not.
    if (chat) delete view.draftEnvironmentId;
    this.views.set(viewId, view); this.emit();
  }
  syncSidebarSelection(viewId: string): Promise<void> {
    return this.enqueue(async () => {
      const sidebar = this.requireView(SIDEBAR_VIEW_ID), id = this.requireView(viewId).activeThreadId;
      if (sidebar.activeThreadId === id) return;
      sidebar.activeThreadId = id;
      delete sidebar.workspaceChoice;
      await this.syncThreadSubscriptions();
      this.emit();
    });
  }
  /** Sidebar tabs own drafts and uploads even when the shared renderer is showing another tab. */
  setChatParked(viewId: string, parked: boolean): Promise<void> {
    return this.enqueue(async () => {
      this.requireView(viewId);
      if (parked === this.parked.has(viewId)) return;
      if (parked) { this.cancelSessionSearch(viewId); this.setViewVisible(viewId, false); this.parked.add(viewId); }
      else this.parked.delete(viewId);
      try { await this.syncThreadSubscriptions(); this.reconcileUnsent(); }
      catch (cause) { if (!parked) this.parked.add(viewId); throw cause; }
    });
  }
  restoreParkedChat(viewId: string, threadId: string): void {
    if (this.views.has(viewId)) throw new Error("This conversation view is already open.");
    this.views.set(viewId, { ...blankView(), activeThreadId: threadId, chatActive: true, chatThreadId: threadId });
    this.parked.add(viewId);
  }
  selectedThreadId(viewId: string): string | undefined { return this.views.get(viewId)?.activeThreadId; }
  /** A new editor inherits defaults, never the source conversation's binding guard. */
  beginNewChat(viewId: string, projectId?: string, noProject = false): void {
    const view = this.requireView(viewId);
    if (view.chatActive || view.sending) throw new Error("Create a new editor before choosing its checkout.");
    if (noProject) { delete view.draftEnvironmentId; view.activeThreadId = undefined; this.applyProjectSelection(view, { noProject: true }); }
    const machine = this.forkOn ? this.remoteProject(projectId)?.environmentId : undefined;
    if (projectId && machine) {
      const project = this.machineProjects(machine).find((entry) => entry.id === projectId);
      if (!project) throw new Error("Project not found in the current workspace.");
      delete view.workspaceChoice;
      view.draftEnvironmentId = machine; view.draftProjectId = projectId; view.draftWorkspaceRoot = project.workspaceRoot;
    }
    if (projectId && !this.remoteProject(projectId)) {
      delete view.draftEnvironmentId;
      this.applyProjectSelection(view, { projectId });
    }
    if (view.draftEnvironmentId) {
      if (!this.composerView(view).draftEnvironmentId) delete view.workspaceChoice;
      view.activeThreadId = undefined;
    }
    const draft = this.conversationDraft(view);
    view.draftProjectId = draft.projectId ?? undefined;
    view.draftWorkspaceRoot = draft.workspaceRoot;
    view.draftModelSelection = draft.modelSelection ?? undefined;
    if (draft.workspace) view.workspaceChoice = draft.workspace;
    view.activeThreadId = undefined; view.chatThreadId = undefined;
  }
  /** The Sessions list reports which sessions are expanded; their subagent rows need the parent's live status. */
  watchSessions(threadIds: ReadonlyArray<string>, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    this.requireView(viewId);
    const next = new Set(threadIds.slice(0, 50)), previous = this.watchedSessions.get(viewId);
    if (previous && previous.size === next.size && [...next].every((id) => previous.has(id))) return Promise.resolve();
    if (next.size) this.watchedSessions.set(viewId, next); else this.watchedSessions.delete(viewId);
    return this.enqueue(async () => { await this.syncThreadSubscriptions(); this.emit(); });
  }
  removeView(viewId: string): Promise<void> {
    void this.endQueueEdit(viewId).catch(() => undefined);
    this.cancelSessionSearch(viewId);
    this.pastedSecretThreads.delete(viewId);
    this.visibleViews.delete(viewId); this.updateViews.delete(viewId);
    this.watchedSessions.delete(viewId);
    if (viewId === SIDEBAR_VIEW_ID) return Promise.resolve();
    const closedThreadId = this.views.get(viewId)?.chatThreadId;
    this.views.delete(viewId); this.parked.delete(viewId); this.recovery?.views.delete(viewId);
    for (const [listener, id] of this.listeners) if (id === viewId) this.listeners.delete(listener);
    if (this.disposed) return Promise.resolve();
    return this.enqueue(async () => {
      this.reconcileUnsent(); this.composerDrafts.release(viewId);
      // Sends ahead of this closure must finish claiming uploads before abandonment deletes them.
      for (const [id, upload] of this.uploads) if (upload.owners.has(viewId)) await this.releaseAttachment(id, viewId).catch(() => undefined);
      if (closedThreadId) await this.cleanupEmptyThread(closedThreadId);
      await this.syncThreadSubscriptions(); this.emit();
    });
  }
  composerState(id: string, active: boolean | undefined, touched: boolean, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    // Record typing before asynchronous cleanup can run; even subsequently cleared text counts.
    const view = this.requireView(viewId);
    if (touched && view.activeThreadId === id) this.emptyThreads.delete(id);
    if (active === true && view.activeThreadId === id) { view.chatActive = true; view.chatThreadId = id; }
    else if (active === false && view.chatThreadId === id) { view.chatActive = false; view.chatThreadId = undefined; }
    return active === false ? this.enqueue(() => this.cleanupEmptyThread(id)) : Promise.resolve();
  }
  private async cleanupEmptyThread(id: string, untouchedTitle = "New thread"): Promise<void> {
    if (!this.emptyThreads.has(id) || !this.client.connected || [...this.views.values()].some((view) => view.chatThreadId === id)) return;
    const thread = this.findThread(id);
    if (!thread || (thread.worktreePath && thread.branch) || thread.activeRunId || thread.archivedAt || thread.deletedAt || thread.title !== untouchedTitle || thread.pinnedAt || thread.settledOverride) return;
    // Check durable server data, rather than assuming an unloaded transcript is empty.
    const projection = await this.client.getThreadProjection(id).catch(() => null);
    if (!projection || projection.messages.length || projection.runs.length || projection.visibleTurnItems.some((row) => row.item.type === "user_message" || row.item.type === "assistant_message")
      || projection.thread.title !== untouchedTitle || (projection.thread.worktreePath && projection.thread.branch) || projection.thread.archivedAt || projection.thread.deletedAt || projection.thread.pinnedAt || projection.thread.settledOverride
      || !this.emptyThreads.has(id) || [...this.views.values()].some((view) => view.chatThreadId === id)) return;
    await this.client.dispatch({ type: "thread.delete", commandId: randomUUID(), threadId: id });
    this.emptyThreads.delete(id); this.shell = await this.client.snapshotShell();
    await this.reconcileViews();
  }
  /** Throws for a closed tab without building its (possibly large) snapshot. */
  assertView(viewId: string): void { this.requireView(viewId); }
  private requireView(viewId: string): ViewState {
    const view = this.views.get(viewId);
    if (!view) throw new Error("This conversation tab has been closed.");
    return view;
  }
  private draftScope(): string { return `${this.options.home}:${this.server?.descriptor.environmentId ?? ""}`; }
  /** The paired remote environment that runs a conversation; undefined for local conversations. */
  private remoteThread(id: string | undefined) { return id && id !== "new" ? this.client.threadEnvironment?.(id) : undefined; }
  private remoteProject(id: string | undefined) { return id ? this.client.projectEnvironment?.(id) : undefined; }
  /** Attachments live on the server of the conversation that receives them; a new conversation's on the machine its view chose. */
  private attachmentEnvironment(threadId: string | undefined, viewId?: string): string | undefined {
    const view = viewId ? this.views.get(viewId) : undefined;
    const draft = (!threadId || threadId === "new") && view ? this.draftMachine(view) : undefined;
    return this.remoteThread(threadId)?.environmentId ?? draft ?? this.server?.descriptor.environmentId;
  }
  /** A paired machine's copies of visible projects: the same repository, matched by Git remote. */
  private machineProjects(environmentId: string) { return this.visibleProjects().filter((project) => this.remoteProject(project.id)?.environmentId === environmentId); }
  /** This computer, then each enabled paired machine that has this window's repository (and the draft's own machine); absent when there is no choice. */
  private machineChoices(current?: string): ReadonlyArray<MachineChoice> | undefined {
    const now = Date.now();
    const remotes = (this.client.remoteStatuses?.() ?? []).filter((entry) => entry.enabled && (entry.environmentId === current || this.machineProjects(entry.environmentId).length));
    if (!remotes.length || !this.server) return undefined;
    return [{ environmentId: this.server.descriptor.environmentId, label: this.localLabel() ?? this.server.descriptor.label, local: true, status: "connected" },
      ...remotes.map((entry) => ({ environmentId: entry.environmentId, label: entry.label, local: false, status: environmentDisplayStatus(entry, now) }))];
  }
  /**
   * The paired machine a view's new conversation targets, for as long as it stays paired and enabled. A machine that is
   * away (its shell dropped while reconnecting or after expiry) keeps the draft: it must never fall back to this computer.
   */
  private draftMachine(view: ViewState): string | undefined {
    const id = view.draftEnvironmentId;
    return id && this.client.remoteStatuses?.().some((entry) => entry.environmentId === id && entry.enabled) ? id : undefined;
  }
  // A reused view remembers its next machine, but a selected local session owns its checkout.
  private composerView(view: ViewState): ViewState {
    if (!view.draftEnvironmentId || !view.activeThreadId || this.remoteThread(view.activeThreadId)) return view;
    const thread = this.findThread(view.activeThreadId);
    if (!thread) return view;
    const { draftEnvironmentId: _remembered, ...local } = view;
    return { ...local, draftProjectId: thread.projectId, draftWorkspaceRoot: undefined };
  }
  /** A new editor tab bound for another machine needs no empty thread up front. */
  draftOnOtherMachine(viewId: string): boolean { return !!this.draftMachine(this.requireView(viewId)); }
  returnToRemoteDraft(viewId: string): Promise<boolean> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId);
      // A second New Chat must leave an open remote draft in place.
      if (!view.activeThreadId || !this.draftMachine(view)) return false;
      const previous = view.chatThreadId;
      this.cancelSessionSearch(viewId);
      delete view.workspaceChoice;
      view.activeThreadId = undefined;
      view.chatThreadId = undefined;
      await this.syncThreadSubscriptions();
      this.emit();
      if (previous) await this.cleanupEmptyThread(previous);
      return true;
    });
  }
  /** Providers a view's new conversation can use: its chosen machine's, or this computer's. */
  private draftConfig(view: ViewState) {
    const machine = this.draftMachine(view);
    return machine ? this.client.configForEnvironment?.(machine) ?? null : this.client.config;
  }
  /** Checkouts on a paired machine, read from its repository by its own server; loaded on first use and refreshed when the picker opens. */
  private readonly remoteCheckouts = new Map<string, RemoteCheckouts>();
  private remoteCheckoutsFor(environmentId: string, projectId: string, root: string): RemoteCheckouts {
    const key = `${environmentId}\0${projectId}`, cached = this.remoteCheckouts.get(key);
    if (cached) return cached;
    const loading: RemoteCheckouts = { loading: true, items: [], branches: [] };
    this.remoteCheckouts.set(key, loading);
    void this.loadRemoteCheckouts(environmentId, projectId, root);
    return loading;
  }
  isRemoteProject(projectId: string): boolean { return !!this.remoteProject(projectId); }
  /** The checkout picker reopened on a paired machine's project. */
  refreshRemoteCheckouts(projectId: string): Promise<void> {
    const environmentId = this.remoteProject(projectId)?.environmentId, root = this.visibleProjects().find((project) => project.id === projectId)?.workspaceRoot;
    return environmentId && root ? this.loadRemoteCheckouts(environmentId, projectId, root) : Promise.resolve();
  }
  /** Sidebar refresh is explicitly routed per project; unavailable remotes never use the local server. */
  async refreshSidebarRemoteCheckouts(): Promise<void> {
    // Machines no longer paired or enabled drop their cached listings, so a re-paired machine starts fresh.
    const live = new Set((this.client.remoteStatuses?.() ?? []).filter((entry) => entry.enabled).map((entry) => entry.environmentId));
    for (const key of [...this.remoteCheckouts.keys()]) if (!live.has(key.split("\0")[0]!)) { this.remoteCheckouts.delete(key); this.remoteCheckoutLoads.delete(key); }
    await Promise.all(this.visibleProjects().filter((project) => this.remoteProject(project.id)).map((project) => this.refreshRemoteCheckouts(project.id)));
  }
  private sidebarMachineCheckouts(): Readonly<Record<string, RemoteCheckouts>> {
    const machines: Record<string, RemoteCheckouts> = {};
    for (const project of this.visibleProjects()) {
      const remote = this.remoteProject(project.id);
      if (!remote) continue;
      const listing = this.remoteCheckouts.get(`${remote.environmentId}\0${project.id}`);
      if (!listing) continue;
      const previous = machines[remote.environmentId];
      machines[remote.environmentId] = { loading: !!previous?.loading || listing.loading,
        ...((previous?.error ?? listing.error) ? { error: previous?.error ?? listing.error } : {}),
        items: [...previous?.items ?? [], ...listing.items], branches: [...previous?.branches ?? [], ...listing.branches] };
    }
    return machines;
  }
  private readonly remoteCheckoutLoads = new Map<string, number>();
  /** Threads this extension created up front for a new chat; only these may be removed when a chat moves to another machine. */
  private readonly placeholders = new Set<string>();
  private async loadRemoteCheckouts(environmentId: string, projectId: string, root: string): Promise<void> {
    const key = `${environmentId}\0${projectId}`, previous = this.remoteCheckouts.get(key), load = (this.remoteCheckoutLoads.get(key) ?? 0) + 1;
    this.remoteCheckoutLoads.set(key, load);
    this.remoteCheckouts.set(key, { loading: true, items: previous?.items ?? [], branches: previous?.branches ?? [] }); this.scheduleEmit();
    let next: RemoteCheckouts;
    try {
      const calls = this.client.environmentCalls?.(environmentId);
      if (!calls) throw new Error("This connection cannot reach other machines.");
      const refs: Array<{ readonly name: string; readonly isRemote?: boolean | undefined; readonly current: boolean; readonly worktreePath: string | null }> = [];
      let cursor: number | undefined;
      do {
        const page = await calls.listRefs({ cwd: root, refKind: "all", limit: 200, ...(cursor === undefined ? {} : { cursor }) });
        refs.push(...page.refs); cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined && refs.length < 1000);
      const sessions = (path: string) => this.allThreads().filter((thread) => thread.projectId === projectId && thread.worktreePath === path).map((thread) => thread.id);
      const local = refs.filter((ref) => !ref.isRemote);
      const rootRef = local.find((ref) => ref.worktreePath === root) ?? local.find((ref) => ref.current);
      const repositoryId = this.visibleProjects().find((project) => project.id === projectId)?.repositoryIdentity?.canonicalKey;
      const repository = repositoryId ? { repositoryId } : {};
      const items: WorktreeSummary[] = [
        { ...repository, id: `${environmentId}:${root}`, projectId, path: root, branch: rootRef?.name ?? "", root: true, missing: false, threadIds: sessions(root), active: false },
        ...local.filter((ref) => ref.worktreePath && ref.worktreePath !== root).map((ref) => ({ ...repository, id: `${environmentId}:${ref.worktreePath}`, projectId, path: ref.worktreePath!, branch: ref.name, root: false, missing: false, threadIds: sessions(ref.worktreePath!), active: false })),
      ];
      next = { loading: false, items, branches: refs.map((ref) => ({ projectId, name: ref.name, path: ref.worktreePath, remote: !!ref.isRemote })) };
    } catch (cause) {
      // Keep what was listed before; the picker shows why it could not refresh.
      next = { loading: false, error: describeError(cause), items: previous?.items ?? [], branches: previous?.branches ?? [] };
    }
    if (this.disposed || this.remoteCheckoutLoads.get(key) !== load) return;
    this.remoteCheckouts.set(key, next); this.emit();
  }
  // ---- Cloning this repository onto a paired machine (T3's "Add to another machine") ----
  private readonly cloneStreams = new Map<string, Subscription>();
  private readonly cloneSnapshots = new Map<string, ReadonlyArray<{ readonly projectId: string; readonly phase: MachineClone["phase"]; readonly stage: string; readonly percent: number | null; readonly detail: string | null; readonly error: string | null; readonly destinationPath: string; readonly repository: { readonly nameWithOwner: string } | null }>>();
  /** Clones started from the Machines list, by machine; each is shown on that machine's row until it finishes. */
  private readonly machineClones = new Map<string, string>();
  /** Clones this extension started, and the ignored files to copy from this computer once each finishes. */
  private readonly cloneCopies = new Map<string, { environmentId: string; cwd: string; sourceRoot: string; files: ReadonlyArray<string>; phase: "pending" | "copying" | "done" | "failed"; error?: string; seen?: boolean }>();
  /** This window's repository: the draft's own local project when it has one, else a local project with a Git remote to clone from. */
  private cloneSourceProject(source?: ViewState) {
    const view = source && this.composerView(source);
    const projects = this.visibleLocalProjects().filter((project) => project.repositoryIdentity?.locator.remoteUrl);
    const chosen = view && !this.draftMachine(view) ? this.conversationDraft(view).projectId : undefined;
    const roots = new Set(this.workspaceRoots().map((root) => this.pathIdentity(root)));
    return projects.find((project) => project.id === chosen) ?? projects.find((project) => roots.has(this.pathIdentity(project.workspaceRoot))) ?? projects[0];
  }
  /** The top of the source repository: a clone holds the whole repository, so files are named from its root even when the window opens a subfolder. */
  private async cloneSourceRoot(view?: ViewState): Promise<string | undefined> {
    const project = this.cloneSourceProject(view);
    if (!project) return undefined;
    const folder = this.repositoryRoot(project) ?? project.workspaceRoot;
    return new Promise((resolve) => execFile("git", ["rev-parse", "--show-toplevel"], { cwd: folder }, (error, out) => resolve(error ? folder : out.trim() || folder)));
  }
  /** The clone a view's new chat waits for, while it runs, fails, or its files are being copied. */
  private viewClone(view: ViewState): MachineClone | undefined {
    const machine = this.draftMachine(view), projectId = view.draftProjectId;
    return machine && projectId ? this.cloneStatus(machine, projectId) : undefined;
  }
  /** A clone's progress, then the copy of its files; undefined once both are done. */
  private cloneStatus(machine: string, projectId: string): MachineClone | undefined {
    const snapshot = this.cloneSnapshots.get(machine)?.find((entry) => entry.projectId === projectId), copy = this.cloneCopies.get(projectId);
    if (!snapshot && !copy) return undefined;
    // Not yet reported: still starting. Reported and then gone: the server drops finished clones after a short grace period.
    const phase = snapshot?.phase ?? (copy && !copy.seen ? "running" : "done");
    if (phase === "done" && (!copy || copy.phase === "done")) return undefined;
    const label = this.client.remoteStatuses?.().find((entry) => entry.environmentId === machine)?.label ?? machine;
    const STAGES: Record<string, string> = { connecting: "Connecting", counting: "Counting objects", receiving: "Receiving objects", resolving: "Resolving deltas", checkout: "Checking out files" };
    return { environmentId: machine, label, projectId, name: snapshot?.repository?.nameWithOwner ?? basename(snapshot?.destinationPath ?? copy?.cwd ?? projectId),
      phase, stage: snapshot ? STAGES[snapshot.stage] ?? snapshot.stage : phase === "running" ? "Connecting" : "Done", percent: snapshot?.percent ?? null, detail: snapshot?.detail ?? null, error: snapshot?.error ?? null,
      ...(copy && copy.files.length ? { copy: { phase: copy.phase, ...(copy.error ? { error: copy.error } : {}) } } : {}) };
  }
  /** Sending waits for the clone, then for the copy of the chosen files, as in T3 Code. */
  private cloneBlocksSend(clone: MachineClone | undefined): string | undefined {
    if (!clone) return undefined;
    if (clone.phase === "running") return "Cloning repository";
    if (clone.phase !== "done") return "Repository not cloned";
    return clone.copy?.phase === "pending" || clone.copy?.phase === "copying" ? "Copying files" : undefined;
  }
  /** Machines a view could clone this repository onto, and the source to clone from. */
  private cloneDraftFields(view: ViewState): Pick<ConversationDraft, "addTargets" | "cloneSource" | "clone"> {
    const source = this.cloneSourceProject(view), url = source?.repositoryIdentity?.locator.remoteUrl, clone = this.viewClone(view);
    if (!source || !url || !this.client.cloneAccess) return clone ? { clone } : {};
    const REASONS = { disconnected: "reconnecting…", unsupported: "update T3 Code there", permission: "needs source-control access" } as const;
    const addTargets = (this.client.remoteStatuses?.() ?? []).filter((entry) => entry.enabled && !this.machineProjects(entry.environmentId).length && entry.environmentId !== this.draftMachine(view))
      .map((entry): AddMachineTarget => {
        const access = this.client.cloneAccess!(entry.environmentId);
        const base = this.client.configForEnvironment?.(entry.environmentId)?.settings?.addProjectBaseDirectory;
        return { environmentId: entry.environmentId, label: entry.label, available: access === "ok", ...(access === "ok" ? {} : { reason: REASONS[access] }),
          defaultDestination: getCloneDestinationPath(getAddProjectInitialQuery(base), getCloneDirectoryName(url)) };
      });
    return { ...(addTargets.length ? { addTargets } : {}), ...(clone ? { clone } : {}),
      cloneSource: { title: source.title, sshUrl: cloneUrlForProtocol(url, "ssh"), httpsUrl: cloneUrlForProtocol(url, "https"), protocol: cloneUrlProtocol(url) } };
  }
  /** Which machines have this window's repository, which could get it, and clones started from the Machines list. */
  private projectMachines(): HostStateSnapshot["projectMachines"] {
    // The window's repository, not a draft's choice: the list describes this workspace on each machine.
    const source = this.cloneSourceProject();
    if (!source) return undefined;
    const remotes = (this.client.remoteStatuses?.() ?? []).filter((entry) => entry.enabled);
    const present = remotes.filter((entry) => this.machineProjects(entry.environmentId).length).map((entry) => entry.environmentId);
    const clones = [...this.machineClones].flatMap(([environmentId, projectId]) => { const status = this.cloneStatus(environmentId, projectId); return status ? [status] : []; });
    const url = source.repositoryIdentity?.locator.remoteUrl;
    const REASONS = { disconnected: "reconnecting…", unsupported: "update T3 Code there", permission: "needs source-control access" } as const;
    const targets = url && this.client.cloneAccess ? remotes.filter((entry) => !present.includes(entry.environmentId) && !clones.some((clone) => clone.environmentId === entry.environmentId)).map((entry): AddMachineTarget => {
      const access = this.client.cloneAccess!(entry.environmentId);
      const base = this.client.configForEnvironment?.(entry.environmentId)?.settings?.addProjectBaseDirectory;
      return { environmentId: entry.environmentId, label: entry.label, available: access === "ok", ...(access === "ok" ? {} : { reason: REASONS[access] }),
        defaultDestination: getCloneDestinationPath(getAddProjectInitialQuery(base), getCloneDirectoryName(url)) };
    }) : [];
    return { title: source.title, present, targets, clones,
      ...(url ? { cloneSource: { title: source.title, sshUrl: cloneUrlForProtocol(url, "ssh"), httpsUrl: cloneUrlForProtocol(url, "https"), protocol: cloneUrlProtocol(url) } } : {}) };
  }
  /** Ignored files under 1 MB in this window's checkout; env files are checked by default. Ignored folders are skipped whole. */
  /** `windowSource`: the Machines list clones the window's repository, not the one a view's new chat chose. */
  async listCopyableFiles(viewId = SIDEBAR_VIEW_ID, windowSource = false): Promise<ReadonlyArray<{ readonly path: string; readonly checked: boolean }>> {
    const root = await this.cloneSourceRoot(windowSource ? undefined : this.views.get(viewId));
    if (!root) return [];
    const stdout = await new Promise<string>((resolve, reject) => execFile("git", ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"], { cwd: root, maxBuffer: 8 << 20 },
      (error, out) => error ? reject(error) : resolve(out)));
    const paths = stdout.split("\0").filter((path) => path && !path.endsWith("/")).slice(0, 500);
    // Regular text files only: symlinks (which could point outside the repository), folders, devices and binaries are not offered.
    const copyable = await Promise.all(paths.map(async (path) => {
      const info = await lstat(join(root, path)).catch(() => null);
      if (!info?.isFile() || info.size > COPYABLE_FILE_MAX_BYTES) return null;
      const handle = await openFile(join(root, path), "r").catch(() => null);
      if (!handle) return null;
      try { const head = Buffer.alloc(Math.min(8192, info.size)); await handle.read(head, 0, head.length, 0); return head.includes(0) ? null : path; }
      finally { await handle.close(); }
    }));
    return copyable.filter((path): path is string => path !== null).slice(0, 200).map((path) => ({ path, checked: isDefaultCopiedFile(path) }));
  }
  /** Progress streams follow connections: a lost machine ends its stream, and a tracked clone resubscribes once it is back. */
  private async syncCloneStreams(): Promise<void> {
    const tracked = new Set([...this.cloneCopies.values()].map((copy) => copy.environmentId));
    for (const [environmentId, stop] of this.cloneStreams) if (!this.machineConnected(environmentId) || !tracked.has(environmentId)) { this.cloneStreams.delete(environmentId); await stop().catch(() => undefined); }
    for (const environmentId of tracked) if (this.machineConnected(environmentId)) await this.ensureCloneStream(environmentId).catch(() => undefined);
  }
  private async ensureCloneStream(environmentId: string): Promise<void> {
    if (this.cloneStreams.has(environmentId)) return;
    const calls = this.client.environmentCalls?.(environmentId);
    if (!calls) return;
    const stop = await calls.subscribeProjectClones((clones) => {
      this.cloneSnapshots.set(environmentId, clones);
      for (const [projectId, copy] of this.cloneCopies) {
        if (copy.environmentId !== environmentId) continue;
        const entry = clones.find((item) => item.projectId === projectId);
        if (entry) copy.seen = true;
        if (copy.phase !== "pending") continue;
        if (entry?.phase === "done") void this.copyCloneFiles(projectId);
        // The server drops a finished clone after a short grace period, and forgets them all when it restarts.
        else if (!entry && copy.seen) {
          if (this.shell?.projects.some((project) => project.id === projectId)) void this.copyCloneFiles(projectId);
          else { copy.phase = "failed"; copy.error = "That machine no longer reports this clone. Check the destination folder there, then retry."; }
        }
      }
      this.emit();
    });
    if (this.disposed) { await stop(); return; }
    this.cloneStreams.set(environmentId, stop);
  }
  private async copyCloneFiles(projectId: string): Promise<void> {
    const copy = this.cloneCopies.get(projectId);
    if (!copy || copy.phase !== "pending") return;
    if (!copy.files.length) { this.cloneCopies.delete(projectId); this.emit(); return; }
    copy.phase = "copying"; delete copy.error; this.emit();
    try {
      const calls = this.client.environmentCalls?.(copy.environmentId);
      if (!calls) throw new Error("This connection cannot reach other machines.");
      // One bad file does not stop the rest; failures are reported together and Retry copies again.
      const failures: string[] = [];
      for (const file of copy.files) {
        try {
          const bytes = await readFile(join(copy.sourceRoot, file));
          // T3 writes text; binary or large files are left out rather than corrupted.
          if (bytes.byteLength > COPYABLE_FILE_MAX_BYTES || bytes.includes(0)) throw new Error("not a text file under 1 MB");
          await calls.writeProjectFile(copy.cwd, file, bytes.toString("utf8"));
        } catch (cause) { failures.push(`${file} (${describeError(cause)})`); }
      }
      if (failures.length) { copy.phase = "failed"; copy.error = failures.join("; "); }
      else { copy.phase = "done"; this.cloneCopies.delete(projectId); }
    } catch (cause) { copy.phase = "failed"; copy.error = describeError(cause); }
    if (!this.disposed) this.emit();
  }
  /** Clone this repository onto a paired machine and point this view's new chat at it; sending waits until it is ready. */
  startClone(input: { readonly environmentId: string; readonly destinationPath: string; readonly protocol: CloneProtocol; readonly files: ReadonlyArray<string> }, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId), thread = this.findThread(view.activeThreadId);
      this.assertNewChat(view, thread);
      const { projectId, result } = await this.beginClone(view, viewId, input);
      await this.detachPlaceholder(view, viewId, thread);
      view.draftEnvironmentId = input.environmentId; view.draftProjectId = projectId; view.draftWorkspaceRoot = result.cwd; delete view.workspaceChoice;
      this.shell = await this.client.snapshotShell().catch(() => this.shell);
      if (this.cloneSnapshots.get(input.environmentId)?.find((entry) => entry.projectId === projectId)?.phase === "done") void this.copyCloneFiles(projectId);
      this.emit();
    });
  }
  /** Add this window's repository to a paired machine from the Machines list, without a new chat waiting for it. */
  cloneToMachine(input: { readonly environmentId: string; readonly destinationPath: string; readonly protocol: CloneProtocol; readonly files: ReadonlyArray<string> }, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      this.requireView(viewId);
      const { projectId } = await this.beginClone(undefined, viewId, input);
      this.machineClones.set(input.environmentId, projectId);
      this.shell = await this.client.snapshotShell().catch(() => this.shell);
      if (this.cloneSnapshots.get(input.environmentId)?.find((entry) => entry.projectId === projectId)?.phase === "done") void this.copyCloneFiles(projectId);
      this.emit();
    });
  }
  /** Starts a clone of this window's repository on a paired machine and tracks the copy of the chosen ignored files. */
  private async beginClone(view: ViewState | undefined, viewId: string, input: { readonly environmentId: string; readonly destinationPath: string; readonly protocol: CloneProtocol; readonly files: ReadonlyArray<string> }) {
      const source = this.cloneSourceProject(view), url = source?.repositoryIdentity?.locator.remoteUrl, sourceRoot = await this.cloneSourceRoot(view);
      if (!source || !url || !sourceRoot) throw new Error("This window's repository has no Git remote to clone from.");
      const access = this.client.cloneAccess?.(input.environmentId) ?? "unsupported";
      if (access !== "ok") throw new Error({ disconnected: "That machine is reconnecting. Try again once it is back.", unsupported: "That machine's T3 Code cannot clone projects. Update it, then retry.", permission: "This computer's pairing with that machine lacks source-control access. Pair again with a default link, then retry." }[access]);
      const destinationPath = input.destinationPath.trim();
      if (!destinationPath) throw new Error("Choose a destination folder on that machine.");
      if (this.machineProjects(input.environmentId).length) throw new Error("That machine already has this repository.");
      const allowed = new Set((await this.listCopyableFiles(viewId, !view)).map((file) => file.path));
      const files = [...new Set(input.files)].filter((file) => allowed.has(file));
      const calls = this.client.environmentCalls!(input.environmentId);
      await this.ensureCloneStream(input.environmentId);
      const projectId = randomUUID();
      const result = await calls.startProjectClone({ projectId, title: source.title, createdAt: new Date().toISOString(), remoteUrl: cloneUrlForProtocol(url, input.protocol) ?? url, destinationPath, protocol: input.protocol });
      // The server may publish the clone before this call returns, so an entry already received counts as seen.
      this.cloneCopies.set(projectId, { environmentId: input.environmentId, cwd: result.cwd, sourceRoot, files, phase: "pending",
        ...(this.cloneSnapshots.get(input.environmentId)?.some((entry) => entry.projectId === projectId) ? { seen: true } : {}) });
      return { projectId, result };
  }
  /** Retry or remove a clone started from the Machines list; removing forgets its project there (refused if a thread appeared). */
  machineCloneAction(environmentId: string, action: string): Promise<void> {
    return this.enqueue(async () => {
      const projectId = this.machineClones.get(environmentId), clone = projectId ? this.cloneStatus(environmentId, projectId) : undefined;
      if (!projectId || !clone) { this.machineClones.delete(environmentId); this.emit(); return; }
      const calls = this.client.environmentCalls?.(environmentId);
      if (!calls) throw new Error("This connection cannot reach other machines.");
      if (action === "cancel") await calls.cancelProjectClone(projectId);
      else if (action === "retry") {
        if (clone.phase === "failed" || clone.phase === "cancelled") await calls.retryProjectClone(projectId);
        else { const copy = this.cloneCopies.get(projectId); if (copy?.phase === "failed") { copy.phase = "pending"; void this.copyCloneFiles(projectId); } }
      } else if (action === "remove") {
        // Forgotten here even when that machine already lost the project, so a failed row can always be cleared.
        try { await calls.deleteProject(projectId); }
        finally { this.cloneCopies.delete(projectId); this.machineClones.delete(environmentId); this.shell = await this.client.snapshotShell().catch(() => this.shell); this.emit(); }
      } else throw new Error("Unknown clone action.");
      this.emit();
    });
  }
  /** Cancel, retry (the clone, or the file copy after it), or remove a clone this view is waiting for. */
  cloneAction(action: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId), clone = this.viewClone(view);
      if (!clone) throw new Error("There is no clone to act on.");
      const calls = this.client.environmentCalls?.(clone.environmentId);
      if (!calls) throw new Error("This connection cannot reach other machines.");
      if (action === "cancel") await calls.cancelProjectClone(clone.projectId);
      else if (action === "retry") {
        if (clone.phase === "failed" || clone.phase === "cancelled") await calls.retryProjectClone(clone.projectId);
        else { const copy = this.cloneCopies.get(clone.projectId); if (copy?.phase === "failed") { copy.phase = "pending"; void this.copyCloneFiles(clone.projectId); } }
      } else if (action === "remove") {
        // Not forced: a project whose clone never landed has no threads, and the server refuses if one appeared.
        await calls.deleteProject(clone.projectId);
        this.cloneCopies.delete(clone.projectId);
        delete view.draftEnvironmentId; view.draftProjectId = undefined; view.draftWorkspaceRoot = undefined; delete view.workspaceChoice;
        this.shell = await this.client.snapshotShell().catch(() => this.shell);
      } else throw new Error("Unknown clone action.");
      this.emit();
    });
  }
  /** Only a new chat chooses where it runs; a conversation that has started stays on its machine. */
  private assertNewChat(view: ViewState, thread: OrchestrationV2ThreadShell | undefined): void {
    // A shell can lag a just-sent first message, so an accepted send or another machine's thread counts as started.
    // T3 Code cannot move a forked conversation to another machine, whatever its own item count.
    if (thread?.lineage.relationshipToParent === "fork") throw new Error("A conversation stays on its machine. Start a new chat to choose another.");
    if (thread && !this.emptyThreads.has(thread.id) && (thread.itemCount > 0 || this.acceptedMessages.has(thread.id) || this.remoteThread(thread.id))) throw new Error("A conversation stays on its machine. Start a new chat to choose another.");
    if (view.sending) throw new Error("Wait for the message to send before choosing another machine.");
  }
  /** A new editor tab starts with an empty local thread; leaving this computer moves its draft to the new-chat key and removes the placeholder. */
  private async detachPlaceholder(view: ViewState, viewId: string, thread: OrchestrationV2ThreadShell | undefined): Promise<void> {
    if (!thread) return;
    this.composerDrafts.rekey(this.draftScope(), viewId, thread.id, "new");
    view.activeThreadId = undefined; if (view.chatActive) view.chatThreadId = undefined; await this.syncThreadSubscriptions();
    // Typing a draft does not use a thread: a placeholder this extension created is removed once the server confirms it is unused.
    if (this.placeholders.has(thread.id) && thread.itemCount === 0 && !thread.activeRunId) this.emptyThreads.add(thread.id);
    await this.cleanupEmptyThread(thread.id);
  }
  /** Where a view's next new conversation runs. A conversation that has started stays on its machine. */
  chooseMachine(environmentId: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId), thread = this.findThread(view.activeThreadId);
      this.assertNewChat(view, thread);
      const local = environmentId === this.server?.descriptor.environmentId;
      const project = local ? undefined : this.machineProjects(environmentId)[0];
      if (!local && !project) throw new Error("That machine does not have this repository.");
      if ((this.composerView(view).draftEnvironmentId ?? this.server?.descriptor.environmentId) === environmentId) return;
      if (local) delete view.draftEnvironmentId; else view.draftEnvironmentId = environmentId;
      view.draftProjectId = project?.id; view.draftWorkspaceRoot = local ? undefined : project!.workspaceRoot;
      delete view.workspaceChoice;
      // An untouched conversation already created here would otherwise stay behind on this computer.
      await this.detachPlaceholder(view, viewId, thread);
      this.emit();
    });
  }
  private machineConnected(environmentId: string): boolean {
    return this.client.remoteStatuses?.().find((entry) => entry.environmentId === environmentId)?.state === "connected";
  }
  private remoteTarget(environmentId: string | undefined): string | undefined {
    return environmentId && environmentId !== this.server?.descriptor.environmentId ? environmentId : undefined;
  }
  /** Checkouts, saved-turn files and restores read the local filesystem, which a remote session does not share. */
  private assertLocalThread(id: string | undefined, action: string): void {
    const remote = this.remoteThread(id);
    if (remote) throw new Error(`${action} is not available for sessions on ${remote.label} yet.`);
  }
  /** An older server says nothing of the setting, which then reads as on: only one that has update pages counts. */
  private hasFigures(config: HostTransport["config"]): boolean { return config?.environment?.capabilities?.sessionUpdates === true && config.settings?.figuresAndUpdatesEnabled === true; }
  private configForThread(id: string | undefined) { return this.client.configForThread ? this.client.configForThread(id) : this.client.config; }
  private sideChatReason(thread: OrchestrationV2ThreadShell | undefined, config = this.configForThread(thread?.id)): string | null {
    return sideChatBlockMessage(this.sideChatBlock(thread, config));
  }
  private sideChatBlock(thread: OrchestrationV2ThreadShell | undefined, config = this.configForThread(thread?.id)): SideChatBlock | null {
    return sideChatBlockCode({
      sideChat: thread?.lineage.sideChat === true,
      subagent: thread?.lineage.relationshipToParent === "subagent" || thread?.delegatedFrom !== undefined,
      capability: config ? config.environment?.capabilities?.sideChats === true : undefined,
      hasUserMessage: !!thread && this.hasUserMessage(thread),
      worktreePending: !!thread && orchestrationV2WorktreePending(thread.worktreePath, this.boundThread(thread.id)?.projection?.runs ?? []),
    });
  }
  private hasUserMessage(thread: OrchestrationV2ThreadShell): boolean {
    return thread.latestUserMessageAt != null || this.acceptedMessages.has(thread.id)
      || this.boundThread(thread.id)?.projection?.visibleTurnItems.some(row => row.visibility === "local" && row.item.type === "user_message") === true;
  }
  private sideChatsOf(id: string): OrchestrationV2ThreadShell[] {
    const environmentId = this.attachmentEnvironment(id);
    return this.allThreads().filter(thread => thread.lineage.sideChat === true && thread.lineage.parentThreadId === id
      && this.attachmentEnvironment(thread.id) === environmentId && !thread.deletedAt);
  }
  /** The chat, its subagents and side chats on every level: what the server deletes with it. */
  private descendants(id: string): Set<string> {
    const machine = this.answerMachine(id), family = new Set([id]);
    for (let size = 0; size !== family.size;) { size = family.size; for (const { id: child, lineage } of this.allThreads()) if (lineage.parentThreadId && family.has(lineage.parentThreadId) && (lineage.sideChat === true || lineage.relationshipToParent === "subagent") && this.answerMachine(child) === machine) family.add(child); }
    return family;
  }
  sideChatContext(viewId: string, id: string): { draftKey: string; record: ThreadContextRecord } {
    const view = this.requireView(viewId), side = this.requireThread(id);
    const parent = side.lineage.parentThreadId && this.findThread(side.lineage.parentThreadId);
    const environmentId = this.attachmentEnvironment(id);
    if (view.activeThreadId !== id || side.lineage.sideChat !== true || !this.hasUserMessage(side) || side.archivedAt
        || !parent || parent.archivedAt || !environmentId || this.attachmentEnvironment(parent.id) !== environmentId) {
      throw new Error("This side chat is not available to add to the main chat.");
    }
    return { draftKey: parent.id, record: threadContextRecord({ environmentId: EnvironmentId.make(environmentId), threadId: side.id }, side.title) };
  }
  /** Older servers omit the capability, so the action stays hidden rather than failing. */
  private canRegenerateTitle(id: string): boolean { return this.configForThread(id)?.environment?.capabilities?.threadTitleRegeneration === true; }
  private supports(id: string, capability: "threadForceStop" | "threadSnooze" | "threadVisitedTracking" | "threadAutoSettleOptOut"): boolean { return this.configForThread(id)?.environment?.capabilities?.[capability] === true; }
  /**
   * Whether the thread's machine auto-settles anything; unknown counts as yes. Mirrors T3's `autoSettlementConfigured`: once
   * any project auto-settles, its sweep also settles threads whose pull request closed, whatever their own project says.
   */
  private machineAutoSettles(thread: OrchestrationV2ThreadShell): boolean {
    const settings = (this.configForThread(thread.id) as Partial<Pick<ServerConfig, "settings">> | null)?.settings;
    if (!settings) return true;
    return settings.sidebarAutoSettleOnMerge || settings.sidebarAutoSettleAfterDays !== null
      || Object.values(settings.projectSettingsOverrides).some((entry) => entry.sidebarAutoSettleOnMerge === true || (entry.sidebarAutoSettleAfterDays !== undefined && entry.sidebarAutoSettleAfterDays !== null));
  }
  private attentionRequestsCache: { shell: OrchestrationV2ShellSnapshot | null; archive: OrchestrationV2ArchivedShellSnapshot | null; requests: Map<string, "approval" | "user_input"> } | null = null;
  /** threadShell.ts keeps child-attention rollup private; cache it per shell/archive revision. */
  private attentionShell(thread: OrchestrationV2ThreadShell) {
    if (this.attentionRequestsCache?.shell !== this.shell || this.attentionRequestsCache?.archive !== this.archive) {
      const threads = this.allThreads(), byId = new Map(threads.map((entry) => [entry.id, entry]));
      const requests = new Map<string, "approval" | "user_input">();
      for (const child of threads) {
        const kind = child.pendingRuntimeRequest?.kind;
        if (!kind || kind === "auth_refresh") continue;
        const request = kind === "user_input" ? "user_input" : "approval";
        let parentId = child.delegatedFrom?.threadId ?? child.lineage.parentThreadId;
        if (child.lineage.sideChat === true) {
          if (!child.archivedAt && parentId !== null && requests.get(parentId) !== "approval") requests.set(parentId, request);
          continue;
        }
        const live = child.activityRunStatus !== undefined ? child.activityRunStatus !== null : ["preparing", "starting", "running", "waiting"].includes(child.status);
        if ((child.lineage.relationshipToParent !== "subagent" && child.delegatedFrom === undefined) || isProviderNativeSubagentThread(child) || !live || request === "user_input") continue;
        const seen = new Set([child.id]);
        while (parentId !== null && !seen.has(parentId)) {
          requests.set(parentId, "approval"); seen.add(parentId);
          const parent = byId.get(parentId);
          parentId = parent?.delegatedFrom?.threadId ?? (parent?.lineage.relationshipToParent === "subagent" || parent?.lineage.sideChat === true ? parent.lineage.parentThreadId : null);
        }
      }
      this.attentionRequestsCache = { shell: this.shell, archive: this.archive, requests };
    }
    return presentThreadShell(ATTENTION_ENVIRONMENT, thread, this.attentionRequestsCache?.requests.get(thread.id) ?? null);
  }
  /** Read state, snooze and auto-settle as T3 Code's sidebar derives them, each only where the thread's server supports it. */
  private attention(thread: OrchestrationV2ThreadShell, now: number): Pick<ThreadSummary, "tracksVisits" | "canMarkUnread" | "unseen" | "woke" | "snoozedUntil" | "canSnooze" | "autoSettle"> {
    const visits = this.supports(thread.id, "threadVisitedTracking"), snooze = this.supports(thread.id, "threadSnooze");
    // A per-thread opt-out means nothing on a machine that never auto-settles, so the choice is hidden there.
    const autoSettle = this.supports(thread.id, "threadAutoSettleOptOut") && this.machineAutoSettles(thread);
    if (!visits && !snooze && !autoSettle) return {};
    const shell = this.attentionShell(thread), at = { now: new Date(now).toISOString() };
    const lastVisitedAt = shell.lastVisitedAt ?? null;
    const unseen = visits ? unseenRun(shell.latestRun, lastVisitedAt) : null;
    const wokeAt = visits && snooze && thread.settledOverride !== "settled" && thread.archivedAt === null ? threadWokeAt(shell, at) : null;
    return {
      // T3 rewinds the watermark to just before the latest run's completion, so it needs one.
      ...(visits ? { tracksVisits: true } : {}), ...(visits && thread.latestRunCompletedAt ? { canMarkUnread: true } : {}), ...(unseen ? { unseen } : {}),
      ...(isThreadWokeUnseen({ wokeAt, settled: thread.settledOverride === "settled", lastVisitedAt, latestRunCompletedAt: shell.latestRun?.completedAt ?? null }) ? { woke: true } : {}),
      ...(snooze && effectiveSnoozed(shell, at) ? { snoozedUntil: shell.snoozedUntil! } : {}),
      ...(snooze ? { canSnooze: canSnooze(shell, at) } : {}),
      ...(autoSettle ? { autoSettle: thread.autoSettleDisabledAt == null } : {}),
    };
  }
  /** Editor tabs on screen; the extension reports their visibility and the window's focus. */
  private readonly visibleViews = new Set<string>();
  private windowFocused = true;
  private readonly visits = new ThreadVisits(async (threadId, visitedAt) => {
    await this.client.dispatch({ type: "thread.visit", commandId: randomUUID(), threadId, visitedAt });
  });
  private snoozeWake: { at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** What a tab title needs, without building the view's whole snapshot. */
  viewTitle(viewId: string, taskId?: string): { activeThreadId: string | undefined; threadTitle: string | undefined; taskTitle: string | undefined } {
    const thread = this.findThread(this.views.get(viewId)?.activeThreadId);
    const task = taskId === undefined ? undefined : this.scheduledTasks.find((item) => item.id === taskId);
    const taskVisible = !!task && this.visibleProjects().some((project) => project.id === task.projectId);
    return { activeThreadId: thread?.id, threadTitle: thread?.title, taskTitle: taskVisible ? task!.title : undefined };
  }
  setViewVisible(viewId: string, visible: boolean): void {
    if (visible === this.visibleViews.has(viewId)) return;
    if (visible) this.visibleViews.add(viewId); else this.visibleViews.delete(viewId);
    this.updateVisits();
  }
  setWindowFocused(focused: boolean): void {
    if (focused === this.windowFocused) return;
    this.windowFocused = focused; this.updateVisits();
  }
  /** A thread counts as seen only while its tab is visible and the window has focus. */
  private updateVisits(): void {
    // Holds survive a reconnect; nothing is read while disconnected.
    if (this.disposed || this.phase !== "ready") return;
    const seen = new Map<string, Parameters<ThreadVisits["update"]>[0][number]>();
    if (this.windowFocused) for (const viewId of this.visibleViews) {
      const threadId = this.views.get(viewId)?.activeThreadId;
      const thread = threadId ? this.findThread(threadId) : undefined;
      if (!thread || seen.has(thread.id) || !this.supports(thread.id, "threadVisitedTracking")) continue;
      const attention = this.attention(thread, Date.now());
      seen.set(thread.id, { threadId: thread.id, updatedAt: DateTime.formatIso(thread.updatedAt), lastVisitedAt: thread.lastVisitedAt ? DateTime.formatIso(thread.lastVisitedAt) : null, urgent: !!attention.unseen || !!attention.woke });
    }
    this.visits.update([...seen.values()]);
  }
  private nextSnooze(threads: readonly OrchestrationV2ThreadShell[], now: number): number {
    if (this.wakeDeadline?.threads === threads && this.wakeDeadline.at > now) return this.wakeDeadline.at;
    let at = Infinity;
    for (const thread of threads) if (thread.snoozedUntil) {
      const until = DateTime.toEpochMillis(thread.snoozedUntil);
      if (until > now && until < at) at = until;
    }
    this.wakeDeadline = { threads, at };
    return at;
  }
  /** No server event marks a snooze running out, so re-emit when the next one does. */
  private scheduleSnoozeWake(): void {
    const now = Date.now();
    const next = this.nextSnooze(this.visibleThreads(), now);
    if (this.snoozeWake?.at === next) return;
    if (this.snoozeWake) clearTimeout(this.snoozeWake.timer);
    this.snoozeWake = Number.isFinite(next) ? { at: next, timer: setTimeout(() => { this.snoozeWake = null; this.emit(); }, Math.min(next - now + 50, 2 ** 31 - 1)) } : null;
  }
  async restoreComposerDraft(threadId: string, viewId = SIDEBAR_VIEW_ID, hasKeys = false): Promise<{ draft: ViewDraft; selection?: TextSelection | undefined }> {
    this.requireView(viewId);
    if (!this.client.connected || !this.server) throw new Error("Reconnect to T3 to recover this draft.");
    if (threadId !== "new") this.requireThread(threadId);
    const record = this.composerDrafts.claim(this.draftScope(), threadId, viewId); if (!hasKeys) this.keyedBoxes.delete(record.id);
    // A reopened new-conversation draft returns to the machine it was written for, while that machine still has the repository.
    const savedMachine = threadId === "new" ? record.draft.environmentId : undefined, view = this.requireView(viewId);
    if (savedMachine && !view.draftEnvironmentId && this.client.remoteStatuses?.().some((entry) => entry.environmentId === savedMachine && entry.enabled)) {
      const project = this.machineProjects(savedMachine)[0];
      view.draftEnvironmentId = savedMachine; view.draftProjectId = project?.id; view.draftWorkspaceRoot = project?.workspaceRoot; delete view.workspaceChoice; this.emit();
    }
    for (const file of record.draft.attachments ?? []) {
      let restored = file;
      const bytes = this.composerDrafts.file(record, file.key);
      const elsewhere = file.environmentId !== undefined && file.environmentId !== this.attachmentEnvironment(threadId, viewId);
      // A new conversation's machine was chosen, so its files follow. Another machine's copy of this chat was not.
      if (elsewhere && threadId !== "new") { const { attachment: _, ...kept } = file; restored = { ...kept, pending: false, error: "This file was added on another machine. Attach it again to send it here." }; }
      else if ((!file.attachment || !this.uploads.has(file.attachment.id) || elsewhere) && bytes && !this.draftUploads.has(`${record.id}:${file.key}`)) {
        try { restored = await this.completeDraftUpload(record, file, bytes, viewId, threadId); }
        catch (cause) { if (!this.client.connected) throw cause; restored = { ...file, pending: true, error: describeError(cause) }; }
      } else if (file.pending && !this.draftUploads.has(`${record.id}:${file.key}`)) restored = { ...file, pending: false, error: "Upload was interrupted before its file reached the extension. Attach it again." };
      // A recovery upload can finish after the user has removed a slot or attached another file.
      // Merge only into the original slot; never overwrite the current draft's attachment array.
      if (restored !== file && record.draft.attachments?.includes(file)) this.composerDrafts.save(record, {
        ...record.draft, attachments: record.draft.attachments.map(current => current === file ? restored : current),
      }, record.selection);
      const current = record.draft.attachments?.find(current => current.key === file.key);
      if (!current || current.pending || current.attachment?.id !== restored.attachment?.id) continue;
      if (restored.attachment && restored.environmentId === this.attachmentEnvironment(threadId, viewId)) {
        const upload = this.uploads.get(restored.attachment.id);
        if (upload) { upload.owners.add(viewId); upload.owners.add(`draft:${record.id}`); }
        else this.uploads.set(restored.attachment.id, { attachment: restored.attachment, environmentId: restored.environmentId!, owners: new Set([viewId, `draft:${record.id}`]), sent: false });
      }
    }
    this.reconcileUnsent();
    return { draft: record.draft, selection: record.selection };
  }
  /** `taken`: the box shows what `takeUnsent` gave it under that id, and with `both` its own text too, which the other computers do not have yet. Without it no save says what the server has, so a text nobody has seen is asked about. `hasKeys`: a pasted key waits beside it, which must not leave this computer. */
  saveComposerDraft(threadId: string, draft: ViewDraft, selection: TextSelection | undefined, viewId = SIDEBAR_VIEW_ID, next?: ViewDraft, { taken: takenId, hasKeys = false }: { readonly taken?: string | undefined; readonly hasKeys?: boolean } = {}): void {
    this.requireView(viewId);
    const known = this.composerDrafts.owned(this.draftScope(), threadId, viewId);
    // Local durability must not depend on the server staying connected between input and save.
    if (!this.client.connected && !known) throw new Error("Reconnect to T3 before opening this draft.");
    if (threadId !== "new") {
      if (this.client.connected) {
        const thread = this.requireThread(threadId);
        if (thread.lineage.sideChat === true && thread.archivedAt) return;
      }
      if (draft.text || draft.contexts.length || draft.attachments?.length) this.emptyThreads.delete(threadId);
    }
    const record = known ?? this.composerDrafts.claim(this.draftScope(), threadId, viewId), owner = `draft:${record.id}`;
    // The window clears the message only when it hears that the send is done. Until then what waits is all that is left.
    if (this.composerDrafts.delivered(record)) { draft = next ?? { text: "", contexts: [] }; next = undefined; selection = undefined; }
    const attachments = draft.attachments?.map(file => {
      const previous = record.draft.attachments?.find(old => old.key === file.key);
      // A final upload reply may beat a renderer save containing the earlier pending slot.
      if (file.pending && previous?.attachment) return { ...previous, ...draftFields(file) };
      if (!file.attachment) return threadId === "new" ? file : { ...file, environmentId: file.environmentId ?? this.attachmentEnvironment(threadId, viewId)! };
      const upload = this.uploads.get(file.attachment.id);
      if (!upload || !upload.owners.has(viewId) || upload.environmentId !== this.attachmentEnvironment(threadId, viewId)) throw new Error("Cannot save an attachment owned by another chat.");
      this.composerDrafts.copyAttachmentFile(record, file.key, file.attachment.id);
      return { ...file, attachment: upload.attachment, environmentId: upload.environmentId, ...((file.previewUrl ?? previous?.previewUrl) ? { previewUrl: (file.previewUrl ?? previous?.previewUrl)! } : {}) };
    });
    const retained = new Set(attachments?.flatMap(file => file.attachment ? [file.attachment.id] : []));
    for (const [id, upload] of this.uploads) {
      if (retained.has(id)) upload.owners.add(owner);
      else if (upload.owners.has(owner)) void this.releaseAttachment(id, owner).catch(() => undefined);
    }
    const { environmentId: _renderer, ...text } = draft, machine = threadId === "new" ? this.draftMachine(this.requireView(viewId)) : undefined;
    record.next = next;
    if (hasKeys) this.keyedBoxes.add(record.id); else this.keyedBoxes.delete(record.id);
    const last = this.takenUnsent.get(record.id), isThere = last !== undefined && (last.bytes !== null || record.unsent?.revision === last.revision);
    // The box saves one change more than once, as its own field answers to it.
    const taken = isThere && last.id === takenId && last.viewId === viewId ? last : undefined; if (taken) this.takenUnsent.set(record.id, { ...taken, bytes: null });
    if (taken?.bytes) for (const { key } of attachments ?? []) { const bytes = taken.bytes.get(key); if (bytes) this.composerDrafts.keepFile(record, key, bytes); }
    this.composerDrafts.save(record, { ...text, ...(attachments ? { attachments } : {}), ...(machine ? { environmentId: machine } : {}) }, selection, taken && { revision: taken.revision, files: taken.files, ...(taken.both ? { content: "" } : {}) });
  }
  private async completeDraftUpload(record: StoredComposerDraft, file: DraftAttachment, bytes: Uint8Array, viewId: string, threadId: string): Promise<DraftAttachment> {
    const key = `${record.id}:${file.key}`, environmentId = this.attachmentEnvironment(threadId, viewId)!, target = this.remoteTarget(environmentId);
    this.draftUploads.add(key);
    const releaseLease = this.composerDrafts.retain(record);
    try {
      const attachment = uploadedAs(await this.client.uploadAttachment(attachmentUploadInput(file.name, file.mimeType, bytes.byteLength), bytes, target), file.pastedText);
      const stillAttached = record.draft.attachments?.some(current => current.key === file.key);
      if (!stillAttached || this.attachmentEnvironment(threadId, viewId) !== environmentId) {
        await this.client.deleteAttachment(attachment.id, target).catch(() => undefined); throw new Error("The file was removed before its upload finished.");
      }
      const { error: _error, ...source } = file;
      const ready: DraftAttachment = { ...source, pending: false, attachment, environmentId,
        ...(attachment.type === "image" ? { previewUrl: `data:${attachment.mimeType};base64,${Buffer.from(bytes).toString("base64")}` } : {}) };
      this.uploads.set(attachment.id, { attachment, environmentId, owners: new Set([`draft:${record.id}`, ...(this.views.has(viewId) ? [viewId] : [])]), sent: false });
      this.composerDrafts.save(record, { ...record.draft, attachments: record.draft.attachments!.map(current => current.key === file.key ? { ...ready, ...draftFields(current) } : current) }, record.selection);
      this.composerDrafts.flush();
      return ready;
    } finally { this.draftUploads.delete(key); releaseLease(); }
  }
  /**
   * Whether a too-large picked file may become its local path here (T3 Code's Full-access rule): the conversation
   * or draft is on this computer's server, in Full access, and no managed policy denies it.
   */
  localFilePathsAllowed(viewId = SIDEBAR_VIEW_ID): boolean {
    const view = this.requireView(viewId);
    if (!this.attachmentsAreLocal(viewId)) return false;
    const thread = this.findThread(view.activeThreadId);
    const config = thread ? this.configForThread(thread.id) : this.draftConfig(view);
    return canInsertLocalFilePaths({ runtimeMode: thread?.runtimeMode ?? view.draftRuntimeMode, fullAccessDenied: !!managedRuntimeModeDenial(config?.managedPolicy, "full-access"), local: true });
  }
  /** Whether this view's attachments go to the server on this machine, where a local file path names the same file. */
  attachmentsAreLocal(viewId = SIDEBAR_VIEW_ID): boolean {
    return !this.remoteTarget(this.attachmentEnvironment(this.requireView(viewId).activeThreadId, viewId));
  }
  async uploadAttachment(name: string, mimeType: string, bytes: Uint8Array, viewId = SIDEBAR_VIEW_ID, threadId?: string, slotKey?: string, pastedText = false): Promise<DraftAttachment> {
    const view = this.requireView(viewId);
    if (!this.client.connected || !this.server) throw new Error("T3 is disconnected. Retry after reconnecting.");
    if (threadId && view.activeThreadId !== threadId) throw new Error("The conversation changed before the file could be attached.");
    if (view.activeThreadId) this.emptyThreads.delete(view.activeThreadId);
    const input = attachmentUploadInput(name, mimeType, bytes.byteLength);
    const draftThreadId = threadId ?? view.activeThreadId ?? "new";
    const environmentId = this.attachmentEnvironment(draftThreadId, viewId)!, target = this.remoteTarget(environmentId);
    const record = this.composerDrafts.owned(this.draftScope(), draftThreadId, viewId);
    if (record) {
      const key = slotKey ?? randomUUID();
      const waiting = record.draft.attachments?.find(file => file.key === key);
      // A picture can have become another file since its place was taken.
      const file: DraftAttachment = waiting ? { ...waiting, name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes } : { key, name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes, pending: true, ...(pastedText ? { pastedText } : {}), ...(draftThreadId === "new" ? {} : { environmentId }), contextId: `${input.type === "image" ? "image" : "file"}_${randomUUID()}` };
      if (!record.draft.attachments?.some(file => file.key === key)) this.composerDrafts.save(record, { ...record.draft, attachments: [...(record.draft.attachments ?? []), file] }, record.selection);
      this.composerDrafts.keepFile(record, key, bytes); this.composerDrafts.flush();
      // The file is already kept here; while the chosen machine is away it waits and is uploaded once it reconnects.
      if (target && !this.machineConnected(target)) return { ...file, pending: true, error: "Waiting for the machine to reconnect." };
      return this.completeDraftUpload(record, file, bytes, viewId, draftThreadId);
    }
    const attachment = uploadedAs(await this.client.uploadAttachment(input, bytes, target), pastedText);
    if (!this.views.has(viewId) || this.attachmentEnvironment(draftThreadId, viewId) !== environmentId) {
      await this.client.deleteAttachment(attachment.id, target).catch(() => undefined); throw new Error("The chat closed before its file could be attached.");
    }
    this.uploads.set(attachment.id, { attachment, environmentId, owners: new Set([viewId]), sent: false });
    return { key: attachment.id, name: attachment.name, mimeType: attachment.mimeType, sizeBytes: attachment.sizeBytes, attachment, environmentId,
      ...(attachment.type === "image" ? { previewUrl: `data:${attachment.mimeType};base64,${Buffer.from(bytes).toString("base64")}` } : {}) };
  }
  async releaseAttachment(id: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    const upload = this.uploads.get(id); if (!upload?.owners.delete(viewId) || upload.owners.size) return;
    this.uploads.delete(id);
    const local = upload.environmentId === this.server?.descriptor.environmentId;
    if (!upload.sent && this.client.connected && local) await this.client.deleteAttachment(id);
    // The remote may be disconnected or unpaired; a failed cleanup must not fail the caller.
    else if (!upload.sent && this.remoteTarget(upload.environmentId)) await this.client.deleteAttachment(id, upload.environmentId).catch(() => undefined);
  }
  private enqueue<T>(action: () => Promise<T>): Promise<T> {
    const next = this.chain.then(() => {
      if (this.disposed) throw new Error("T3 extension is closed.");
      return action();
    });
    this.chain = next.catch(() => undefined);
    return next;
  }
  start(): Promise<void> { return this.enqueue(() => this.connect(false)); }
  reconnect(): Promise<void> { return this.enqueue(() => this.connect(false)); }
  /** Asks for T3 to be started, then connects once it answers. Several clicks or windows start it once. */
  async startServer(): Promise<void> {
    if (!this.options.startServer || this.starting || this.phase !== "no-server") return;
    this.starting = true; this.emit();
    try {
      if (await this.options.startServer() === "unavailable") throw new Error("T3 Code could not be started from here. Open it yourself, or use the commands below, then retry.");
      const discover = this.options.discover ?? discoverServer, checkMs = this.options.startCheckMs ?? 1_000;
      for (let attempt = 0; attempt < START_CHECKS; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, checkMs));
        // Closed, or connected meanwhile by Retry.
        if (this.disposed || this.phase !== "no-server") return;
        if ((await discover(this.options.home, this.options.serverStartupHint)).ok) { await this.reconnect(); return; }
      }
      throw new Error("T3 Code was asked to start, but does not answer yet. Give it a moment, then retry.");
    } finally { this.starting = false; this.emit(); }
  }
  pairNow(): Promise<void> { return this.enqueue(() => this.connect(true)); }
  refreshAppearance(): void { this.reconcileAllDrafts(); this.emit(); }
  /** Remote connection states changed; their sessions arrive through the merged shell stream. */
  remoteEnvironmentsChanged(): void {
    if (this.disposed) return;
    this.derived.delete("visibleProjects"); this.followUpdatePages();
    void this.enqueue(async () => {
      // A lost remote ends its thread streams; keep the last transcript and resubscribe once it reconnects.
      // Window remotes are only resolved once a machine is paired.
      if (!this.workspaceRemoteKeys.size && this.client.remoteStatuses?.().length) await this.refreshRepositoryIdentities().catch(() => undefined);
      for (const [id, state] of this.threads) if (state.subscription && this.remoteThread(id) && !this.remoteConnected(id)) {
        const subscription = state.subscription; state.subscription = null; await subscription().catch(() => undefined);
        await state.draftsSubscription?.().catch(() => undefined); state.draftsSubscription = null;
      }
      if (this.client.connected) { await this.syncThreadSubscriptions().catch(() => undefined); this.sendOwedDeletions(); }
      await this.syncCloneStreams();
      this.emit();
    }).catch(() => undefined);
  }
  /** Live state of subagents, by child thread: loaded parent transcripts first, then parents' background rosters. */
  private subagentActivity(): Map<string, { readonly status: string; readonly startedAt: string | null }> {
    const activity = new Map<string, { status: string; startedAt: string | null }>();
    for (const state of this.threads.values()) for (const subagent of state.projection?.subagents ?? [])
      if (subagent.childThreadId) activity.set(subagent.childThreadId, { status: subagent.status, startedAt: subagent.startedAt ? DateTime.formatIso(subagent.startedAt) : null });
    for (const thread of this.allThreads()) for (const task of thread.pendingBackgroundTasks ?? [])
      if (task.kind === "subagent" && "childThreadId" in task && task.childThreadId && !activity.has(task.childThreadId)) activity.set(task.childThreadId, { status: "running", startedAt: null });
    return activity;
  }
  private environmentsSection(peers: PeerLinksState): Pick<HostStateSnapshot, "environments"> {
    const statuses = this.client.remoteStatuses?.();
    if (!statuses) return {};
    const now = Date.now(), descriptor = this.server?.descriptor;
    const rows = statuses.map((entry): EnvironmentRow => {
      const status = environmentDisplayStatus(entry, now);
      const detail = status === "expiring" && entry.expiresAt !== null ? expiryLabel(entry.expiresAt, now) : status === "reconnecting" || status === "expired" ? entry.error : undefined;
      const config = this.client.configForEnvironment?.(entry.environmentId);
      return { environmentId: entry.environmentId, label: entry.label, host: hostOf(entry.httpBaseUrl), status, expiresAt: entry.expiresAt,
        ignored: entry.ignoredStatus === status, ...(entry.state === "connected" && config?.environment?.capabilities?.environmentName === true && this.client.settingsWritable?.(entry.environmentId) !== false ? { canRename: true } : {}), ...(this.client.configForEnvironment?.(entry.environmentId)?.managedPolicy?.organization ? { managedOrganization: this.client.configForEnvironment!(entry.environmentId)!.managedPolicy!.organization } : {}), ...(entry.serverVersion ? { serverVersion: entry.serverVersion } : {}), ...(detail ? { detail } : {}),
        ...(entry.awaySince === undefined ? {} : { awaySince: entry.awaySince, ignoresAway: entry.ignoredStatus === "reconnecting" }) };
    });
    const indicator = environmentIndicator(this.phase, rows.map((row, index) => ({
      ...row, disconnected: statuses[index]?.state === "error",
    })), peers);
    return { environments: { rows, indicator,
      ...(descriptor && this.server ? { local: { label: this.localLabel() ?? descriptor.label, host: hostOf(this.server.origin), serverVersion: this.client.config?.environment?.serverVersion ?? descriptor.serverVersion,
        ...(this.client.connected && this.client.config?.environment?.capabilities?.environmentName === true && grantsSettingsWrite(this.localScopes) ? { canRename: true } : {}) } } : {}) } };
  }
  /** T3 0.1.15 renames a machine live; its config carries the current name, discovery only the one it started with. */
  private localLabel(): string | undefined {
    return this.client.config?.environment?.label || undefined;
  }
  private remoteConnected(id: string): boolean {
    const remote = this.remoteThread(id);
    return !remote || this.client.remoteStatuses?.().some(status => status.environmentId === remote.environmentId && status.state === "connected") === true;
  }

  private async stopSubscriptions(): Promise<void> {
    this.archiveGeneration += 1; this.archiveLoad = null; this.archiveError = undefined; this.archiveStale = false;
    for (const viewId of this.sessionSearches.keys()) this.cancelSessionSearch(viewId);
    this.scheduledGeneration += 1;
    await this.scheduledSubscription?.(); this.scheduledSubscription = null;
    this.scheduledTasks = []; this.scheduledTasksLoading = true; this.scheduledTaskError = undefined;
    const shell = this.shellSubscription;
    if (this.archiveRefresh) { clearTimeout(this.archiveRefresh); this.archiveRefresh = null; }
    const threads = [...this.threads.values()]; this.threads.clear(); this.projectionRevision++;
    for (const state of threads) this.retainHistory(state);
    this.shellSubscription = null;
    await shell?.();
    for (const state of threads) { await state.subscription?.(); await state.promptSuggestionSubscription?.(); await state.draftsSubscription?.(); }
  }
  private async connect(forcePair: boolean): Promise<void> {
    // A session-wide MCP app approval belongs to one connected session, not to the next one.
    clearMcpAppSessionApprovals();
    await this.stopSubscriptions();
    this.peerLists.clear(); this.peerListErrors.clear(); this.peerListCheckedAt.clear();
    await this.client.disconnect(); this.followUpdatePages();
    this.setPhase("discovering");
    const discovered = await (this.options.discover ?? discoverServer)(this.options.home, this.options.serverStartupHint);
    if (!discovered.ok) { this.options.log?.warn("Local server discovery failed"); this.setPhase("no-server", discovered.reason, discovered.problem); return; }
    if (this.server?.descriptor.environmentId !== discovered.server.descriptor.environmentId) {
      this.shell = null; this.archive = null;
      this.repositoryIdentities.clear();
      for (const view of this.views.values()) { delete view.workspaceChoice; Object.assign(view, blankView()); }
      this.retainedHistory.clear();
      this.recovery?.threads.clear();
    }
    this.server = discovered.server;
    try {
      const stored = forcePair ? null : await this.options.credentials.get();
      // Bind the credential to the address it was issued for. The environment id alone is the
      // server's own claim and is not secret — it travels in every shareable thread link — so a
      // server that merely asserts a familiar id must not receive this machine's bearer token.
      const sameServer = stored !== null && stored.environmentId === this.server.descriptor.environmentId
        && sameOrigin(stored.origin, this.server.origin);
      if (stored && sameServer) {
        this.setPhase("connecting");
        this.localScopes = stored.scopes;
        this.options.log?.info("Local server connecting");
        try { await this.client.connect(this.server, await this.localAuth(stored)); }
        catch (cause) {
          if (!authFailure(cause)) throw cause;
          this.options.log?.warn("Local pairing expired or revoked, pairing again");
          await this.options.credentials.clear();
        }
      }
      if (!this.client.connected) {
        this.setPhase("pairing");
        const session = await (this.options.pair ?? pairWithServer)({ home: this.options.home,
          origin: this.server.origin, environmentId: this.server.descriptor.environmentId,
          ...(this.options.deviceKey && this.server.descriptor.capabilities?.accessTokenRenewal === true ? { deviceKey: this.options.deviceKey } : {}) });
        await this.options.credentials.save(session);
        this.setPhase("connecting");
        this.localScopes = session.scopes;
        this.options.log?.info("Local server connecting after pairing");
        await this.client.connect(this.server, await this.localAuth(session));
      }
      if (this.disposed) { await this.client.disconnect(); return; }
      this.shell = await this.client.snapshotShell();
      await this.refreshRepositoryIdentities();
      this.shellSubscription = await this.client.subscribeShell((item) => this.handleShell(item));
      await this.reconcileViews(true);
      if (!this.client.connected) throw new Error("Connection closed during setup.");
      this.recovery = null;
      this.options.log?.info("Local server connected");
      this.setPhase("ready"); this.sendOwedDeletions(); this.followUpdatePages();
      void this.worktrees?.refresh().catch(() => {});
      void this.fetchArchive().catch(() => {}); // Archive failures must not block chat startup.
      await this.loadScheduledTasks();
    } catch (cause) {
      const kind = cause instanceof PairingError ? cause.kind : this.phase === "pairing" ? "pairing" : "connection";
      this.options.log?.warn(`Local ${kind} failed (${connectionFailure(cause)})`);
      this.setPhase("error", describeError(cause), { kind });
    }
  }
  private localAuth(session: PairedSession) { return localSessionAuth(session, renewed => this.options.credentials.save(renewed)); }
  private async recoverConnection(): Promise<void> {
    if (this.phase === "ready") {
      // Discovery and pairing tear down the live subscriptions. Keep their last rendered state
      // through intermediate failures, and seed replacement streams until their first snapshot.
      const views = new Map<string, HostStateSnapshot>();
      for (const id of this.views.keys()) if (!this.parked.has(id)) views.set(id, this.snapshot(id));
      this.recovery = { views, threads: new Map(this.threads) };
    }
    try {
      for (let attempt = 1; attempt <= 3 && !this.disposed; attempt++) {
        this.setPhase("connecting", "Connection lost. Reconnecting…");
        await new Promise(resolve => setTimeout(resolve, (this.options.reconnectDelayMs ?? 1000) * attempt));
        if (this.disposed) return;
        const action = `Local reconnect attempt ${attempt}/3`;
        this.options.log?.info(action);
        try { await this.connect(false); }
        catch (cause) { this.setPhase("error", describeError(cause), { kind: "connection" }); }
        if (this.client.connected && this.phase === "ready") {
          this.options.log?.info(`${action} succeeded`);
          return;
        }
        this.options.log?.warn(`${action} failed (${this.phase})`);
      }
      if (!this.disposed) this.options.log?.error("Local reconnect failed after 3 attempts");
    } finally {
      if (this.recovery) { this.recovery = null; this.emit(); }
    }
  }
  private handleShell(item: OrchestrationV2ShellStreamItem): void {
    if (item.kind === "synchronized") return;
    // T3 0.1.8 added `snapshot-required`: a resume gap the server cannot replay. It only arrives
    // for a subscription that asked for `httpSnapshotFallback`, which this client never does
    // (`t3Client.subscribeShell`), so there is no cursor to reload. Ignore it rather than treat it
    // as a delta, which would read fields it does not carry.
    if (item.kind === "snapshot-required") return;
    // Apply deltas in sequence, but reconcile the final selection and worktree scope once per burst.
    this.shellChange ??= this.worktrees ? { workspaces: this.worktreeScopeKey() } : {};
    if (item.kind === "snapshot") {
      this.shell = ShellState.mergeShellSnapshotProjects(this.shell, item.snapshot,
        item.resolvedRepositoryIdentityRoots === undefined ? undefined : { resolvedRepositoryIdentityRoots: item.resolvedRepositoryIdentityRoots });
      // A replacement snapshot can introduce a checkout that needs discovery immediately.
      if (this.shellChange.workspaces !== undefined && this.shellChange.workspaces !== this.worktreeScopeKey()) {
        this.scheduleWorktreeRefresh();
        delete this.shellChange.workspaces;
      }
    } else if (this.shell) {
      // T3 0.1.5 removed the archive subscription; archive moves arrive here, or only as an active removal.
      const leavesActive = (item.kind === "thread.updated" && item.location === "archive")
        || (item.kind === "thread.removed" && this.shell.threads.some((thread) => thread.id === item.threadId));
      const entersActive = item.kind === "thread.updated" && item.location === "active" && this.archive
        && this.memo("archiveIds", [this.archive], () => new Set(this.archive?.threads.map(thread => thread.id))).has(item.thread.id);
      // `cursor` and `thread.patched` arrive only for `acceptShellDeltas`, which `t3Client.subscribeShell` never sends.
      if ((item.kind === "thread.updated" || item.kind === "thread.removed") && item.location === "archive") this.handleArchive(item);
      this.shell = ShellState.applyShellStreamEvent(this.shell, item);
      if (entersActive && this.archive) this.archive = { ...this.archive, threads: this.archive.threads.filter((thread) => thread.id !== item.thread.id) };
      if (leavesActive) this.scheduleArchiveRefresh();
    }
    for (const [threadId, listed] of this.shellThreadWaiters) if (this.findThread(threadId)) listed("listed");
    this.scheduleEmit();
  }
  private worktreeScopeKey(): string {
    const projects = this.visibleProjects();
    const ids = new Set(projects.map(project => project.id));
    return JSON.stringify([
      projects.map(project => [project.id, project.workspaceRoot, project.scripts]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [...new Set(this.allThreads().filter(thread => ids.has(thread.projectId) && thread.worktreePath).map(thread => thread.worktreePath!))].sort(),
    ]);
  }
  loadArchive(): Promise<void> { return this.archive ? Promise.resolve() : this.fetchArchive(); }
  /** Coalesces archive refetches; the server no longer streams archive changes. */
  private scheduleArchiveRefresh(): void {
    if (this.archive === null || this.disposed || this.archiveRefresh) return;
    this.archiveRefresh = setTimeout(() => {
      this.archiveRefresh = null;
      if (this.archiveLoad) { this.archiveStale = true; return; }
      void this.fetchArchive().catch(() => {});
    }, this.options.archiveRefreshDelayMs ?? 300);
  }
  private fetchArchive(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.archiveLoad) return this.archiveLoad;
    const generation = this.archiveGeneration;
    this.archiveError = undefined;
    const current = () => !this.disposed && generation === this.archiveGeneration;
    this.archiveLoad = (async () => {
      try {
        const snapshot = await this.client.snapshotArchive();
        if (!current()) return;
        this.archive = snapshot;
        this.reconcileRemovedThreads();
      } catch (cause) {
        if (current()) this.archiveError = describeError(cause);
        throw cause;
      } finally {
        if (current()) {
          this.archiveLoad = null; this.emit();
          if (this.archiveStale) { this.archiveStale = false; this.scheduleArchiveRefresh(); }
        }
      }
    })();
    this.emit();
    return this.archiveLoad;
  }
  private handleArchive(item: Extract<OrchestrationV2ShellStreamItem, { kind: "thread.updated" | "thread.removed" }>): void {
    if (this.archive && item.sequence > this.archive.snapshotSequence) {
      const id = item.kind === "thread.updated" ? item.thread.id : item.threadId;
      this.archive = { ...this.archive, snapshotSequence: item.sequence,
        threads: [...this.archive.threads.filter((thread) => thread.id !== id), ...(item.kind === "thread.updated" ? [item.thread] : [])] };
    }
  }

  private memo<T>(key: string, inputs: readonly unknown[], compute: () => T): T {
    const cached = this.derived.get(key);
    if (cached && cached.inputs.length === inputs.length && inputs.every((input, i) => input === cached.inputs[i])) return cached.value as T;
    const value = compute();
    this.derived.set(key, { inputs, value });
    return value;
  }
  private allThreads(): ReadonlyArray<OrchestrationV2ThreadShell> {
    return this.memo("allThreads", [this.shell, this.archive], () => this.computeAllThreads());
  }
  private computeAllThreads(): ReadonlyArray<OrchestrationV2ThreadShell> {
    const active = this.shell?.threads ?? [];
    const activeIds = new Set(active.map((thread) => thread.id));
    return [...active, ...(this.archive?.threads ?? this.shell?.archivedThreads ?? []).filter((thread) => !activeIds.has(thread.id))];
  }
  private workspaceRoots(): ReadonlyArray<string> {
    const root = this.options.workspaceRoot?.();
    return this.options.workspaceRoots?.() ?? (root ? [root] : []);
  }
  private pathIdentity(path: string): string {
    let identity = this.pathIdentities.get(path);
    if (!identity) {
      const absolute = resolve(path);
      try { identity = realpathSync.native(absolute); } catch { identity = absolute; }
      this.pathIdentities.set(path, identity);
    }
    return identity;
  }
  private pathInWorkspace(path: string): boolean {
    const roots = this.workspaceRoots();
    return !roots.length || roots.some((root) => this.pathIdentity(root) === this.pathIdentity(path));
  }
  private async refreshRepositoryIdentities(): Promise<void> {
    const paths = [...new Set([...this.workspaceRoots(), ...this.localProjects().map(p => p.workspaceRoot)])];
    await Promise.all(paths.map(async path => {
      const identity = await repositoryIdentity(path);
      const key = this.pathIdentity(path);
      if (this.repositoryIdentities.get(key) === identity?.commonDir) return;
      if (identity) this.repositoryIdentities.set(key, identity.commonDir);
      else this.repositoryIdentities.delete(key);
      this.derived.delete("visibleProjects");
    }));
    if (this.client.remoteStatuses?.().length) this.workspaceRemoteKeys = new Map(await Promise.all(this.workspaceRoots().map(async root => [root, new Set(await repositoryRemoteKeys(root).catch(() => []))] as const)));
  }
  private projectContainsWorkspace(project: { id: string; workspaceRoot: string; repositoryIdentity?: { readonly canonicalKey: string } | null | undefined }): boolean {
    // A remote project's paths name another machine's disk, so only its Git remote can match this window.
    if (this.remoteProject(project.id)) {
      return !this.workspaceRoots().length || this.repositoryRoot(project) !== undefined;
    }
    if (this.pathInWorkspace(project.workspaceRoot)) return true;
    const common = this.repositoryIdentities.get(this.pathIdentity(project.workspaceRoot));
    const worktrees = this.projectWorktreeIdentities().get(project.id);
    return this.workspaceRoots().some(root => common && this.repositoryIdentities.get(this.pathIdentity(root)) === common
      || !!worktrees?.has(this.pathIdentity(root)));
  }
  private projectWorktreeIdentities(): ReadonlyMap<string, ReadonlySet<string>> {
    return this.memo("projectWorktrees", [this.allThreads()], () => {
      const result = new Map<string, Set<string>>();
      for (const thread of this.allThreads()) if (thread.worktreePath) {
        const set = result.get(thread.projectId) ?? new Set<string>(); set.add(this.pathIdentity(thread.worktreePath)); result.set(thread.projectId, set);
      }
      return result;
    });
  }
  /** The window folder whose Git remote matches a remote project's repository. */
  private repositoryRoot(project: { repositoryIdentity?: { readonly canonicalKey: string } | null | undefined }): string | undefined {
    const key = project.repositoryIdentity?.canonicalKey.toLowerCase();
    return key ? this.workspaceRoots().find(root => this.workspaceRemoteKeys.get(root)?.has(key)) : undefined;
  }
  /** A remote session names paths on its own machine; one inside its checkout opens the same file in this window's checkout. */
  /** True when the thread lives on a paired machine, whose home folder and files are not this machine's. */
  isRemoteThread(threadId: string | undefined): boolean { return !!this.remoteThread(threadId); }
  localPathForThread(threadId: string | undefined, path: string): string {
    if (!this.remoteThread(threadId)) return path;
    const thread = this.findThread(threadId), project = this.visibleProjects().find(item => item.id === thread?.projectId);
    const remoteRoot = thread?.worktreePath ?? project?.workspaceRoot, localRoot = project && this.repositoryRoot(project);
    if (!remoteRoot || !localRoot) return path;
    const inside = workspaceRelativeFilePath(path, remoteRoot);
    return inside === null ? path : inside === "." ? localRoot : join(localRoot, inside);
  }
  private visibleProjects() {
    return this.memo("visibleProjects", [this.shell, this.archive, this.workspaceRemoteKeys, ...this.workspaceRoots()],
      () => this.shell?.projects.filter(project => this.projectContainsWorkspace(project)) ?? []);
  }
  private localProjects() { return this.shell?.projects.filter(project => !this.remoteProject(project.id)) ?? []; }
  /** Projects new conversations, checkouts and file references can use: remote environments are browse-and-reply only. */
  private visibleLocalProjects() { return this.visibleProjects().filter(project => !this.remoteProject(project.id)); }
  private visibleThreads(): ReadonlyArray<OrchestrationV2ThreadShell> {
    return this.memo("visibleThreads", [this.visibleProjects(), this.server, this.projectionRevision], () => this.computeVisibleThreads());
  }
  private visibleThreadById() {
    const threads = this.visibleThreads();
    return this.memo("visibleThreadById", [threads], () => new Map(threads.map(thread => [thread.id as string, thread])));
  }
  private computeVisibleThreads(): ReadonlyArray<OrchestrationV2ThreadShell> {
    const projects = new Set(this.visibleProjects().map((project) => project.id));
    const all = this.allThreads().filter(thread => !thread.deletedAt);
    const byId = new Map(all.map(thread => [thread.id, thread]));
    const environment = (id: string) => this.remoteThread(id)?.environmentId ?? this.server?.descriptor.environmentId;
    const children = new Map<string, string[]>();
    const link = (parent: string, child: string) => { const list = children.get(parent) ?? []; list.push(child); children.set(parent, list); };
    // A delegated conversation may use a different repository on the paired machine.
    for (const thread of all) {
      const lineageParent = (thread.lineage.relationshipToParent === "subagent" || thread.lineage.sideChat === true) && thread.lineage.parentThreadId ? byId.get(thread.lineage.parentThreadId) : undefined;
      if (lineageParent && lineageParent.projectId === thread.projectId && environment(lineageParent.id) === environment(thread.id)) link(lineageParent.id, thread.id);
      const from = thread.delegatedFrom;
      if (from && byId.has(from.threadId) && environment(from.threadId) === from.environmentId) link(from.threadId, thread.id);
      const projection = this.boundThread(thread.id)?.projection;
      for (const agent of [...projection?.subagents ?? [], ...(projection?.turnItems ?? []).filter(item => item.type === "subagent")]) {
        const remote = "remoteChild" in agent ? agent.remoteChild : undefined;
        if (remote && byId.has(remote.threadId) && environment(remote.threadId) === remote.environmentId) link(thread.id, remote.threadId);
      }
    }
    const visible = new Set<string>();
    const stack = all.filter(thread => projects.has(thread.projectId)).map(thread => thread.id as string);
    while (stack.length) {
      const id = stack.pop()!;
      if (visible.has(id)) continue;
      visible.add(id);
      stack.push(...children.get(id) ?? []);
    }
    return all.filter(thread => {
      if (!visible.has(thread.id)) return false;
      if (thread.lineage.sideChat !== true) return true;
      const parent = thread.lineage.parentThreadId && byId.get(thread.lineage.parentThreadId);
      // The server keeps a side chat with running work active when its parent is archived; it stays
      // reachable even while the archived parent is not loaded. Archived side chats follow their parent.
      if (!parent || !visible.has(parent.id)) return !thread.archivedAt;
      // With its parent listed, a side chat nests beneath it in that parent's shelf, archived or not, as subagents do.
      return environment(parent.id) === environment(thread.id);
    });
  }
  /** A side chat that is gone or archived, so its draft has nothing left to belong to. */
  sideChatClosed(id: string): boolean {
    const thread = this.allThreads().find((entry) => entry.id === id);
    return !thread || !!thread.archivedAt || !!thread.deletedAt;
  }
  private readonly shellThreadWaiters = new Map<string, (outcome: "listed" | "stopped") => void>();
  /**
   * Resolves once the shell stream lists `threadId`, after `timeoutMs`, or when the connection drops or the host
   * closes. The wait holds the shared queue, so a drop must end it for recovery to start.
   */
  private shellListsThread(threadId: string, timeoutMs: number): Promise<"listed" | "timeout" | "stopped"> {
    if (this.findThread(threadId)) return Promise.resolve("listed");
    // A drop or close between the launch answer and this wait found nothing to end; waiting would hold recovery back.
    if (!this.client.connected || this.disposed) return Promise.resolve("stopped");
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.shellThreadWaiters.delete(threadId); resolve("timeout"); }, timeoutMs);
      this.shellThreadWaiters.set(threadId, (outcome) => { clearTimeout(timer); this.shellThreadWaiters.delete(threadId); resolve(outcome); });
    });
  }
  private stopShellThreadWaits(): void { for (const stop of this.shellThreadWaiters.values()) stop("stopped"); }
  private findThread(id: string | undefined): OrchestrationV2ThreadShell | undefined {
    return id === undefined ? undefined : this.visibleThreadById().get(id);
  }
  private latestThreadId(): string | undefined {
    return [...this.visibleThreads()].filter((thread) => !thread.archivedAt)
      .sort((a, b) => DateTime.toEpochMillis(b.updatedAt) - DateTime.toEpochMillis(a.updatedAt))[0]?.id;
  }
  private reconcileRemovedThreads(): void {
    if ([...this.views].some(([id, view]) => !this.parked.has(id) && view.activeThreadId && !this.findThread(view.activeThreadId))
      || [...this.threads].some(([id, state]) => !this.isBound(id, state))) {
      void this.enqueue(() => this.reconcileViews()).catch((cause) => { if (!this.disposed) this.setPhase("error", describeError(cause)); });
    }
  }
  private async reconcileViews(selectSidebar = false): Promise<void> {
    for (const [viewId, view] of this.views) {
      if (this.parked.has(viewId)) continue;
      if (view.activeThreadId && !this.findThread(view.activeThreadId)) {
        view.activeThreadId = viewId === SIDEBAR_VIEW_ID ? this.latestThreadId() : undefined;
      } else if (selectSidebar && viewId === SIDEBAR_VIEW_ID && !view.activeThreadId) {
        view.activeThreadId = this.latestThreadId();
      }
      view.chatThreadId = view.chatActive ? view.activeThreadId : undefined;
    }
    await this.syncThreadSubscriptions(); this.emit();
  }
  workspaceChanged(): Promise<void> {
    return this.enqueue(async () => {
      this.pathIdentities.clear(); this.derived.clear();
      this.repositoryIdentities.clear();
      await this.refreshRepositoryIdentities();
      for (const view of this.views.values()) {
        delete view.workspaceChoice; view.draftProjectId = undefined; view.draftWorkspaceRoot = undefined;
      }
      await this.reconcileViews(true);
      this.scheduleWorktreeRefresh();
    });
  }
  async conversationPullRequest(id: string, operation: string, number: number, url: string) {
    if (!pullRequestOperations.includes(operation as PullRequestOperation)) throw new Error("Unsupported pull request operation.");
    const thread = this.requireThread(id);
    const link = conversationPullRequests(thread).find(link => link.number === number && link.url === url);
    if (!link) throw new Error("This pull request is not linked to the conversation.");
    const definition = pullRequestHost(link.url);
    const op = operation as PullRequestOperation;
    const input = op.startsWith("signIn") || op === "appAccess"
      ? { provider: definition.kind, host: link.host, ...(op === "appAccess" ? { repository: link.repository } : {}) }
      : { projectId: thread.projectId, host: link.host, repository: link.repository, number: link.number };
    return this.client.pullRequestRequest(id, op, input);
  }
  private requireThread(id: string): OrchestrationV2ThreadShell {
    if (!this.client.connected) throw new Error("T3 is disconnected.");
    const thread = this.findThread(id);
    if (!thread) throw new Error("This thread is not available in the current workspace. Refresh the thread list.");
    return thread;
  }
  /** The message box of these stays off. What comes for it from outside is refused, too: it would wait there unseen. */
  assertWritable(id: string): void {
    const thread = this.findThread(id);
    if (thread?.archivedAt) throw new Error("Restore this thread before you write in it.");
    if (thread?.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider") throw new Error("This subagent conversation is controlled by its provider. Return to the parent conversation to send instructions.");
  }
  selectThread(id: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(id);
      const view = this.requireView(viewId);
      if (view.activeThreadId === id && this.boundThread(id)?.subscription) return;
      const previous = view.chatThreadId;
      this.cancelSessionSearch(viewId);
      delete view.workspaceChoice;
      view.activeThreadId = id;
      if (view.chatActive) view.chatThreadId = id;
      await this.syncThreadSubscriptions(); this.emit();
      if (previous && previous !== id) await this.cleanupEmptyThread(previous);
    });
  }
  private async syncThreadSubscriptions(): Promise<void> {
    const watched = new Set([...this.watchedSessions.values()].flatMap((ids) => [...ids]));
    const live = [...this.views].filter(([key]) => !this.parked.has(key));
    const selected = new Set<string>(this.client.connected
      ? [...live.map(([, view]) => view.activeThreadId), ...watched].map((id) => this.findThread(id)?.id).filter((id) => id !== undefined) : []);
    const parkedThreads = new Set([...this.parked].map(key => this.views.get(key)?.activeThreadId));
    // Keep earlier pages read by parked tabs, without keeping their live stream or row cache.
    if (this.client.connected) for (const id of this.retainedHistory.keys()) if (!selected.has(id) && !parkedThreads.has(id)) this.retainedHistory.delete(id);
    for (const [id, state] of this.threads) {
      if (selected.has(id)) continue;
      // Delete first so callbacks and history responses in flight cannot revive this projection.
      this.threads.delete(id); this.projectionRevision++;
      if (parkedThreads.has(id)) this.retainHistory(state); else this.retainedHistory.delete(id);
      await state.subscription?.(); await state.promptSuggestionSubscription?.(); await state.draftsSubscription?.();
    }
    for (const id of selected) {
      const open = live.some(([, view]) => view.activeThreadId === id);
      // Only a surface that renders a composer can offer a suggestion; a sessions-only view cannot.
      const composed = live.some(([key, view]) => view.activeThreadId === id && this.options.rendersTranscript?.(key) !== false);
      if (!open && !watched.has(id)) continue;
      let previous = this.threads.get(id);
      if (previous && !this.isBound(id, previous)) {
        // Another machine supplies this chat now. Nothing of the old one may show, or decide about answers.
        this.threads.delete(id); this.retainedHistory.delete(id); this.projectionRevision++;
        await previous.subscription?.().catch(() => undefined); await previous.promptSuggestionSubscription?.().catch(() => undefined); await previous.draftsSubscription?.().catch(() => undefined);
        previous = undefined;
      }
      // Only a remote stream that ended with its connection is resumed; local subscriptions are never duplicated.
      if (previous && (previous.subscription || (!this.remoteThread(id) && !previous.streamFailed))) {
        // A thread first subscribed as watched (an expanded subagent row) and only later opened
        // reaches here, so its suggestion subscription is reconciled rather than never started.
        if (previous.subscription) { this.reconcilePromptSuggestion(id, previous, composed); this.reconcileDrafts(id, previous, composed); }
        continue;
      }
      if (!this.remoteConnected(id)) continue;
      if (previous) {
        this.retainHistory(previous);
        // The replacement starts its own suggestion subscription; the old one would otherwise never be stopped.
        const stopSuggestion = previous.promptSuggestionSubscription; previous.promptSuggestionSubscription = null;
        await stopSuggestion?.().catch(() => undefined);
        const stopDrafts = previous.draftsSubscription; previous.draftsSubscription = null;
        await stopDrafts?.().catch(() => undefined);
      }
      const state = blankThread(this.remoteThread(id)?.environmentId ?? this.server?.descriptor.environmentId), retained = previous ?? this.recovery?.threads.get(id);
      if (retained?.machine === state.machine) state.projection = retained!.projection;
      this.threads.set(id, state);
      try {
        await this.openThreadStream(id, state);
        if (state.subscription) { this.reconcilePromptSuggestion(id, state, composed); this.reconcileDrafts(id, state, composed); }
      } catch (cause) {
        this.threads.delete(id); this.projectionRevision++;
        // An expanded row only refines subagent status; it must not fail the conversation being opened.
        if (open) throw cause;
      }
    }
    this.reconcileUnsent();
  }
  /**
   * Start or stop a thread's predicted-next-prompt subscription to match whether it is open.
   *
   * Suggestions are an extra: `subscribePromptSuggestion` arrived in T3 0.1.8 while this client
   * still supports 0.1.5, and no capability advertises it, so a rejection must not fail opening a
   * conversation. Watched-only threads do not need it — nothing renders a composer for them.
   */
  private reconcilePromptSuggestion(id: string, state: ThreadState, open: boolean): void {
    if (!open) {
      const stop = state.promptSuggestionSubscription;
      if (!stop) return;
      state.promptSuggestionSubscription = null;
      if (state.promptSuggestion) { state.promptSuggestion = null; this.scheduleEmit(); }
      void stop().catch(() => undefined);
      return;
    }
    if (state.promptSuggestionSubscription || !this.client.subscribePromptSuggestion) return;
    // Claimed up front, so a second pass cannot open a duplicate while this one is in flight.
    state.promptSuggestionSubscription = async () => undefined;
    void this.client.subscribePromptSuggestion(id, (suggestion) => {
      if (this.disposed || this.threads.get(id) !== state) return;
      const next = suggestion ? { runId: suggestion.runId as string, text: suggestion.text } : null;
      if (next?.text === state.promptSuggestion?.text && next?.runId === state.promptSuggestion?.runId) return;
      state.promptSuggestion = next; this.scheduleEmit();
    }).then((stop) => {
      if (this.disposed || this.threads.get(id) !== state || !state.promptSuggestionSubscription) void stop();
      else state.promptSuggestionSubscription = stop;
    }, () => { if (this.threads.get(id) === state) state.promptSuggestionSubscription = null; });
  }
  // ---- Update pages, which agents keep about their sessions ----
  private readonly updatePages = new UpdatePages((id, handler, onFailure) => this.client.sessionUpdates!(this.remoteTarget(id)).subscribe(handler, onFailure), () => { if (!this.disposed) this.scheduleEmit(); });
  /** Tabs that show a page. `marksSince` is what its changes are marked against while the reader is on it. */
  private readonly updateViews = new Map<string, { readonly link: UpdateLink; marksSince?: number }>();
  private configForMachine(environmentId: string): HostTransport["config"] { const remote = this.remoteTarget(environmentId); return remote ? this.client.configForEnvironment?.(remote) ?? null : this.client.config; }
  private isMachineConnected(environmentId: string): boolean { return this.remoteTarget(environmentId) ? this.machineConnected(environmentId) : this.client.connected; }
  private followUpdatePages(): void {
    const connected = new Set<string>(), away = new Set<string>(), local = this.server?.descriptor.environmentId;
    if (!this.disposed && this.client.sessionUpdates) for (const id of [...(local ? [local] : []), ...(this.client.remoteStatuses?.() ?? []).filter(({ enabled }) => enabled).map(({ environmentId }) => environmentId)]) {
      if (!this.isMachineConnected(id)) away.add(id); else if (this.hasFigures(this.configForMachine(id))) connected.add(id);
    }
    this.updatePages.follow(connected, away);
  }
  /** The pages of each session, for the list. An id that two machines have means the one the list shows. */
  private updatesBySession(): Record<string, ReadonlyArray<SessionUpdateRow>> {
    const local = this.server?.descriptor.environmentId;
    return Object.fromEntries([...this.updatePages.sessions()].filter(([machine, threadId]) => (this.remoteThread(threadId)?.environmentId ?? local) === machine).map(([, threadId, rows]) => [threadId, rows]));
  }
  updatePageLink(threadId: string, pageId: string): UpdateLink | null { return parseUpdateLinkHref(updateLinkHref({ environmentId: this.attachmentEnvironment(threadId) ?? "", threadId, pageId } as UpdateLink)); }
  registerUpdateView(viewId: string, link: UpdateLink): void { this.updateViews.set(viewId, { link }); this.registerView(viewId, undefined, false); }
  /** What changes from here on is new again when the reader comes back. */
  leaveUpdatePage(viewId: string): void { delete this.updateViews.get(viewId)?.marksSince; }
  updatePageName(viewId: string): string | undefined { return this.updatePageView(viewId)?.row?.name; }
  private updatePageView(viewId: string): UpdatePageView | undefined {
    const open = this.updateViews.get(viewId); if (!open) return undefined;
    const { environmentId, threadId, pageId } = open.link, remote = this.client.remoteStatuses?.().find((entry) => entry.environmentId === environmentId), isLocal = !this.remoteTarget(environmentId);
    const config = this.configForMachine(environmentId), rows = this.updatePages.rows(environmentId, threadId), row = rows?.find(({ id }) => id === pageId), sessionTitle = this.findThread(threadId)?.title;
    const status = !isLocal && !remote ? "unknown" : !this.isMachineConnected(environmentId) ? "away" : config?.environment?.capabilities?.sessionUpdates !== true ? "old" : !this.hasFigures(config) ? "off" : !rows ? "loading" : row ? "ready" : "gone";
    return { href: updateLinkHref(open.link), threadId, machine: isLocal ? this.localLabel() ?? "This computer" : remote?.label ?? "That machine", status, seen: open.marksSince !== undefined, ...(row ? { row } : {}), ...(sessionTitle ? { sessionTitle } : {}) };
  }
  private updatePageCalls(viewId: string) {
    const open = this.updateViews.get(viewId); if (!open || !this.client.sessionUpdates) throw new Error("This page is not open.");
    if (!this.hasFigures(this.configForMachine(open.link.environmentId))) throw new Error("Figures and updates are switched off on this machine.");
    return { open, calls: this.client.sessionUpdates(this.remoteTarget(open.link.environmentId)) };
  }
  async readUpdatePage(viewId: string): Promise<SessionUpdateOpenResult> {
    const { open, calls } = this.updatePageCalls(viewId), page = await calls.open(open.link.threadId, open.link.pageId, open.marksSince);
    open.marksSince = marksSinceOf(page);
    // Before the answer, so the tab knows that it is read.
    this.emit(); return page;
  }
  async settleUpdatePage(viewId: string, isSettled: boolean): Promise<void> { const { open, calls } = this.updatePageCalls(viewId); await calls.setSettled(open.link.threadId, open.link.pageId, isSettled); }
  // ---- Messages kept on a session for later (T3 Code's drafts) ----
  /** Only with fork features, and only what the session's own server can do. */
  private queueAbilities(id: string): { readonly hold: boolean; readonly together: boolean } {
    const can = this.forkOn ? this.configForThread(id)?.environment?.capabilities : undefined;
    return { hold: can?.queuedRunEditHold === true, together: can?.queueSendTogether === true };
  }
  /** Lets go of the message a page was editing, when that page goes. */
  private async endQueueEdit(viewId: string): Promise<void> {
    const edit = this.queueEdits.get(viewId); if (!edit) return;
    this.queueEdits.delete(viewId);
    await this.client.dispatch({ type: "queued-run.hold-for-edit", commandId: randomUUID(), threadId: edit.threadId, runId: edit.runId, held: false });
  }
  /** Whether the chat's own server keeps drafts. With Fork Features off, or an older server, nothing of them shows. */
  private keepsDrafts(id: string): boolean {
    const thread = this.findThread(id);
    return !!thread && !thread.archivedAt && this.forkOn && !!this.client.sessionDrafts && this.configForThread(id)?.environment?.capabilities?.sessionDrafts === true
      && !(thread.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider");
  }
  /** Some open chat keeps drafts, so the commands for them make sense. */
  get offersDrafts(): boolean { return [...this.threads.keys()].some((id) => this.keepsDrafts(id)); }
  private reconcileDrafts(id: string, state: ThreadState, open: boolean): void {
    if (!open || !this.keepsDrafts(id)) {
      const stop = state.draftsSubscription; if (!stop) return;
      state.draftsSubscription = null; state.drafts = null; state.unsent = undefined; this.reconcileUnsent(); this.scheduleEmit();
      void stop().catch(() => undefined); return;
    }
    if (state.draftsSubscription) return;
    // Claimed up front, as for the suggestion above.
    state.draftsSubscription = async () => undefined;
    const claimed = state.draftsSubscription;
    void (async () => this.client.sessionDrafts!(id).subscribe((drafts, unsent) => {
      if (this.disposed || this.threads.get(id) !== state || !state.draftsSubscription) return;
      state.drafts = drafts; state.unsent = unsent ?? null; this.reconcileUnsent(); this.scheduleEmit();
    }))().then((stop) => {
      if (this.disposed || this.threads.get(id) !== state || state.draftsSubscription !== claimed) void stop();
      else state.draftsSubscription = stop;
    }, () => { if (state.draftsSubscription === claimed) state.draftsSubscription = null; });
  }
  /** Fork Features was turned on or off, or a machine's server is another version now. */
  private reconcileAllDrafts(): void {
    for (const [id, state] of this.threads) if (state.subscription) this.reconcileDrafts(id, state, [...this.views].some(([key, view]) => !this.parked.has(key) && view.activeThreadId === id && this.options.rendersTranscript?.(key) !== false));
  }
  private draftCalls(id: string, viewId: string) {
    this.requireView(viewId); this.requireThread(id);
    if (!this.keepsDrafts(id)) throw new Error("This T3 Code cannot keep drafts. Update it, then try again.");
    return this.client.sessionDrafts!(id);
  }
  private knownDraft(id: string, draftId: string): SessionDraft {
    const draft = this.threads.get(id)?.drafts?.find((entry) => entry.id === draftId);
    if (!draft) throw new Error("This draft is no longer on the list.");
    return draft;
  }
  /** Keeps what is in the message box of a view on its session, and takes it out of there. `draftId` comes from the page: a save repeated after a lost answer adds no second one. */
  saveSessionDraft(id: string, draftId: string, sendAt: string | null, text: string, viewId = SIDEBAR_VIEW_ID, attachmentIds: ReadonlyArray<string> = [], attachmentReferences: ReadonlyArray<AttachmentReference> = [], responseRecords: ReadonlyArray<ResponseContextRecord> = [], threadRecords: ReadonlyArray<ThreadContextRecord> = [], machineFiles: ReadonlyArray<MachineFileRecord> = []): Promise<void> {
    // The server may send it without this window, so the files of other machines are copied now.
    return this.takingDraft(text, id, viewId, machineFiles, (files, copies) => this.enqueue(async () => {
      const calls = this.draftCalls(id, viewId); this.assertWritable(id);
      const command = parseSideChatMessage(text) || isForkComposerCommand(text) ? text.trim().split(/\s/, 1)[0] : undefined;
      if (command) throw new Error(`${command} cannot be saved as a draft. It works only when you send it from the message box.`);
      const ids = [...attachmentIds, ...copies], attachments = this.uploadedAttachments(ids, id, viewId);
      const context = this.outgoingContext(text, this.findThread(id), attachments, attachmentReferences, responseRecords, threadRecords, files);
      if (context?.records.some((record) => record.kind === "response")) this.assertReplies(id, context, responseRecords);
      if (!text.trim() && !attachments.length) throw new Error("Write the message first, then save it.");
      const saved = await calls.save({ id: draftId, text, attachments: [...attachments], sendAt, ...(context ? { context } : {}) });
      await this.completeSentDraft(ids, id, viewId);
      // An earlier try with this id got through with another time.
      if ((saved.sendAt && Date.parse(saved.sendAt)) !== (sendAt && Date.parse(sendAt))) await calls.setTime(draftId, saved.revision, sendAt).catch((cause) => { throw new Error(`Draft saved without its new time. ${cause instanceof Error ? cause.message : String(cause)}`); });
    }));
  }
  draftAction(id: string, draftId: string, action: string, sendAt: string | null | undefined, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const calls = this.draftCalls(id, viewId), { revision } = this.knownDraft(id, draftId);
      if (action === "send") await calls.sendNow(draftId, revision);
      else if (action === "remove") await calls.remove(draftId, revision);
      else if (action === "time" && sendAt !== undefined) await calls.setTime(draftId, revision, sendAt);
      else throw new Error("Unknown draft action.");
    });
  }
  /**
   * What a saved draft holds, for the message box of a view. It stays on the list until `removeOpenedDraft`, so nothing is lost on the way, but
   * without its time: the server could send it while it is being edited.
   */
  async openSessionDraft(id: string, draftId: string, viewId = SIDEBAR_VIEW_ID): Promise<{ draft: ViewDraft; revision: number }> {
    const calls = this.draftCalls(id, viewId), known = this.knownDraft(id, draftId), { sendAt } = known;
    const untimed = sendAt === null ? null : await calls.setTime(draftId, known.revision, null), environmentId = this.attachmentEnvironment(id, viewId)!, target = this.remoteTarget(environmentId);
    let copies: ReadonlyArray<ChatAttachment> = [];
    try {
      const opened = await calls.open(draftId); copies = opened.attachments;
      // Another computer gave it a time meanwhile, and the server may send it any moment.
      if (opened.draft.sendAt !== null) throw new Error("The draft was given a new time meanwhile. Open it again to edit it.");
      const unreachable = new Set((opened.context?.records ?? []).flatMap((record) => record.kind === "environment" && "file" in record && record.file?.copy && (this.machineAway(record.environmentId) || !this.filesReadable(record.environmentId)) ? [record.contextId as string] : []));
      const reopened = reopenMessage(draftId, opened, unreachable);
      if (!reopened || !reopened.text.trim() && !reopened.files.length) throw new Error("This draft holds something that only T3 Code's own message box can edit. Open the session there.");
      const record = this.composerDrafts.owned(this.draftScope(), id, viewId);
      const attachments = await this.receiveFiles(reopened.files, id, viewId, environmentId, (key, bytes) => { if (record) this.composerDrafts.keepFile(record, key, bytes); });
      const kept = new Set(attachments.map((file) => file.attachment!.id));
      for (const copy of copies) if (!kept.has(copy.id)) void this.client.deleteAttachment(copy.id, target).catch(() => undefined);
      return { draft: { text: reopened.text, contexts: reopened.contexts, attachments, ...(sendAt === null ? {} : { sendAt }) }, revision: opened.draft.revision };
    } catch (cause) {
      for (const copy of copies) void this.client.deleteAttachment(copy.id, target).catch(() => undefined);
      // Once its time is over it stays without one: it would go out at once.
      if (untimed && isAhead(sendAt, new Date())) await calls.setTime(draftId, untimed.revision, sendAt).catch(() => undefined);
      throw cause;
    }
  }
  /** Files of a saved message, for the message box of a view. */
  private async receiveFiles(kept: ReadonlyArray<KeptFile>, id: string, viewId: string, environmentId: string, keep: (key: string, bytes: Uint8Array) => void): Promise<DraftAttachment[]> {
    const files = await Promise.all(kept.map(async ({ attachment, contextId }) => {
      const { url } = await this.client.createAssetUrl({ _tag: "attachment", attachmentId: attachment.id, fileName: attachment.name, mimeType: attachment.mimeType, disposition: "inline" }, id);
      const { bytes } = await download(url, PROVIDER_SEND_TURN_MAX_FILE_BYTES).catch(() => { throw new Error(`Could not read '${attachment.name}' of the draft. Try again.`); });
      return { attachment, bytes, contextId };
    }));
    this.requireView(viewId); this.requireThread(id);
    return files.map(({ attachment, bytes, contextId }): DraftAttachment => {
      const key = randomUUID(), pastedText = (attachment as { source?: { _tag?: string } }).source?._tag === "pasted-text";
      this.uploads.set(attachment.id, { attachment, environmentId, owners: new Set([viewId]), sent: false }); keep(key, bytes);
      return { key, contextId, name: attachment.name, mimeType: attachment.mimeType, sizeBytes: attachment.sizeBytes, attachment, environmentId, ...(pastedText ? { pastedText } : {}),
        ...(attachment.type === "image" ? { previewUrl: `data:${attachment.mimeType};base64,${Buffer.from(bytes).toString("base64")}` } : {}) };
    });
  }
  /** The message box holds it now, and that is saved. */
  removeOpenedDraft(id: string, draftId: string, revision: number, viewId = SIDEBAR_VIEW_ID): Promise<void> { return this.draftCalls(id, viewId).remove(draftId, revision); }
  // ---- Text that is typed and not sent, on the person's other computers ----
  private keepsUnsent(id: string): boolean {
    const thread = this.findThread(id);
    return !!thread && this.keepsDrafts(id) && this.configForThread(id)?.environment?.capabilities?.unsentText === true && this.hasUserMessage(thread);
  }
  private unsentWriter(record: StoredComposerDraft): string { return unsentWriter(this.options.computerId ?? "here", record.id); }
  private reconcileUnsent(): void {
    const shown = new Set<string>();
    if (!this.disposed && this.client.connected) for (const [viewId, { activeThreadId: id }] of this.views) {
      const state = id && !this.parked.has(viewId) ? this.threads.get(id) : undefined, record = state && this.composerDrafts.owned(this.draftScope(), id!, viewId);
      if (!record || state.unsent === undefined || !this.keepsUnsent(id!)) continue;
      shown.add(record.id);
      let entry = this.unsentSyncs.get(record.id);
      if (!entry) { entry = { sync: this.followUnsent(record), threadId: id! }; this.unsentSyncs.set(record.id, entry); }
      entry.sync.show(state.unsent);
    }
    for (const [key, { viewId }] of this.takenUnsent) if (!this.views.has(viewId)) this.takenUnsent.delete(key);
    for (const [key, { sync }] of this.unsentSyncs) if (!shown.has(key) && sync.isShown) {
      const record = this.composerDrafts.byId(key)!, release = this.composerDrafts.retain(record);
      void sync.hide().finally(() => { if (!sync.isShown) this.unsentSyncs.delete(key); release(); });
    }
  }
  private followUnsent(record: StoredComposerDraft): UnsentSync {
    const id = record.threadId, calls = () => this.client.sessionDrafts!(id), writer = this.unsentWriter(record);
    return createUnsentSync({
      writer, content: () => this.composerDrafts.content(record), synced: () => record.unsent, note: (unsent) => this.composerDrafts.noteUnsent(record, unsent),
      isUnfinished: () => this.keyedBoxes.has(record.id) || liveAttachments(record.draft.text, record.draft.attachments).some((file) => file.pending || !file.attachment), isBeingSent: () => this.composerDrafts.isBeingSent(record),
    }, {
      save: async (revision, uploadsAgain) => {
        // Fork Features may be off by now, or the session archived. The text stays in its box.
        if (!this.keepsUnsent(id)) return "held";
        const message = this.unsentMessage(record, id, uploadsAgain); if (message === null) return "held";
        const saved = await calls().saveUnsent({ writer, revision, ...message.input }); return saved === "changed" ? saved : { saved, files: message.files };
      },
      open: async () => {
        const { unsent, text, attachments, context } = await calls().openUnsent(), { draft } = record, target = this.remoteTarget(this.attachmentEnvironment(id)!);
        for (const { id } of attachments) void this.client.deleteAttachment(id, target).catch(() => undefined);
        return { revision: unsent.revision, content: { text: readableText(text), files: attachments.map(({ name }) => name) }, same: !attachments.length && !context && !liveAttachments(draft.text, draft.attachments).length && !draft.contexts.some((entry) => contextIsReferenced(draft.text, entry)) && text.trim() === draft.text.trim() };
      },
    }, () => this.scheduleEmit());
  }
  /** What the box holds, as it would be sent. Null while it has something that must not leave this computer. */
  private unsentMessage(record: StoredComposerDraft, id: string, uploadsAgain: boolean) {
    const { draft } = record, files = liveAttachments(draft.text, draft.attachments);
    if (!holdsUnsent(draft)) return { input: { text: "", attachments: [] } };
    const outgoing = toSentMessage(draft.text, files, draft.contexts), text = formatComposerMessage(outgoing.text, outgoing.contexts), known: Record<string, { id: string; print: string }> = {};
    const attachments = outgoing.attachments.map((file): ChatAttachment => {
      if (!file.attachment) throw new Error("A file is not ready.");
      const print = this.composerDrafts.print(record, file.key), stored = record.unsent?.files?.[file.key], name = !uploadsAgain && stored?.print === print ? stored.id : file.attachment.id;
      known[file.key] = { id: name, print }; return { ...file.attachment, id: name } as ChatAttachment;
    });
    const machineFiles = machineFilesForMessage(text, draft.contexts.flatMap((context) => context.type === "environment" ? [context.record] : []));
    const context = this.outgoingContext(text, this.findThread(id), attachments, outgoing.attachments.flatMap((file) => file.contextId ? [{ contextId: file.contextId, attachmentId: known[file.key]!.id }] : []), responseRecordsForMessage(text, draft.contexts), sideChatRecordsForMessage(text, draft.contexts), machineFiles.map((record) => ({ record })));
    // It leaves by itself here, so a key anywhere in it stays. The text in the box shows only a part: labels stand for comments and for what was selected.
    const input = { text, attachments, ...(context ? { context } : {}) }; return holdsKey(input) ? null : { input, files: known };
  }
  /** Texts that were sent or deleted in a tab that closed before the server heard of it. */
  private sendOwedDeletions(): void {
    for (const record of this.composerDrafts.owedDeletions(this.draftScope())) {
      const release = this.composerDrafts.retain(record), id = record.threadId, writer = this.unsentWriter(record);
      if (!this.keepsUnsent(id) || !this.remoteConnected(id)) { release(); continue; }
      const { unsent } = record, calls = this.client.sessionDrafts!(id), empty = { writer, text: "", attachments: [] };
      void (async () => {
        if (await calls.saveUnsent({ ...empty, revision: unsent!.revision }) === "changed") {
          // By this box itself, when the answer to its last save got lost. Any other text there is newer.
          const { unsent: there, attachments } = await calls.openUnsent(); for (const copy of attachments) void this.client.deleteAttachment(copy.id, this.remoteTarget(this.attachmentEnvironment(id)!)).catch(() => undefined);
          if (there.writer === writer && !there.isEmpty) await calls.saveUnsent({ ...empty, revision: there.revision });
        }
        if (record.unsent === unsent && !this.unsentSyncs.has(record.id)) this.composerDrafts.noteUnsent(record, undefined);
      })().catch(() => undefined).finally(release);
    }
  }
  /** The other computer's text for the box of a view, which decides whether it can still take it. `both`: below the box's own text, which it is asked about. */
  async takeUnsent(id: string, viewId = SIDEBAR_VIEW_ID, both = false): Promise<TakenUnsent | null> {
    this.requireView(viewId);
    const record = this.composerDrafts.owned(this.draftScope(), id, viewId), offer = record && this.unsentSyncs.get(record.id)?.sync.offer();
    if (!record || !offer || (offer.step === "offer") !== both) return null;
    const give = (revision: number, draft: ViewDraft | null, files: NonNullable<SyncedUnsent["files"]> = {}, bytes: ReadonlyMap<string, Uint8Array> = new Map()): TakenUnsent => { const id = randomUUID(); this.takenUnsent.set(record.id, { id, viewId, revision, both, files, bytes }); return { id, draft }; };
    if (offer.step === "empty") return give(offer.revision, null);
    const environmentId = this.attachmentEnvironment(id, viewId)!, target = this.remoteTarget(environmentId), opened = await this.client.sessionDrafts!(id).openUnsent(), { revision } = opened.unsent;
    const release = (copies: ReadonlyArray<ChatAttachment>) => { for (const copy of copies) void this.client.deleteAttachment(copy.id, target).catch(() => undefined); };
    try {
      if (opened.unsent.isEmpty) return both ? null : give(revision, null);
      const reopened = reopenMessage("unsent", opened);
      if (!reopened) { release(opened.attachments); return { draft: null, problem: "The other text holds something that only T3 Code's own message box can edit. Open the session there." }; }
      // A file that is here already is not fetched again.
      const names = new Map(opened.attachments.map((attachment, index) => [attachment.id, opened.storedIds[index]!])), known = record.unsent?.files ?? {};
      const here = new Map((record.draft.attachments ?? []).flatMap((file) => { const stored = known[file.key]; return stored && file.attachment && !file.pending && this.composerDrafts.print(record, file.key) === stored.print ? [[stored.id, file] as const] : []; }));
      const held = (file: KeptFile) => here.get(names.get(file.attachment.id)!), bytes = new Map<string, Uint8Array>();
      const received = await this.receiveFiles(reopened.files.filter((file) => !held(file)), id, viewId, environmentId, (key, content) => bytes.set(key, content));
      release(opened.attachments.filter(({ id }) => !received.some((file) => file.attachment!.id === id)));
      const prints = new Map([...bytes].map(([key, content]) => [key, createHash("sha256").update(content).digest("hex")]));
      // Put in on both computers it is one file all the same: a picture by what it shows, any other by its name too.
      const unmatched = both ? (record.draft.attachments ?? []).filter((file) => file.attachment && !file.pending && !file.error && ![...here.values()].includes(file)) : [], same = new Map<string, DraftAttachment>();
      for (const file of received) {
        const at = unmatched.findIndex((own) => isPicture(own) === isPicture(file) && (isPicture(own) || own.name === file.name) && this.composerDrafts.print(record, own.key) === prints.get(file.key)); if (at < 0) continue;
        same.set(file.attachment!.id, unmatched.splice(at, 1)[0]!); void this.releaseAttachment(file.attachment!.id, viewId).catch(() => undefined);
      }
      const attachments = reopened.files.map((file): DraftAttachment => { const own = held(file) ?? same.get(file.attachment.id); return own ? { ...own, contextId: file.contextId } : received.find(({ attachment }) => attachment!.id === file.attachment.id)!; });
      const files = Object.fromEntries(attachments.map((file, index) => [file.key, { id: names.get(reopened.files[index]!.attachment.id)!, print: prints.get(file.key) ?? this.composerDrafts.print(record, file.key) }]));
      this.requireView(viewId); if (this.disposed) throw new Error("T3 extension is closed.");
      return give(revision, { text: reopened.text, contexts: reopened.contexts, attachments }, both ? { ...known, ...files } : files, bytes);
    } catch (cause) { release(opened.attachments); throw cause; }
  }
  /** The words of the other text, which the box is asked about. */
  readUnsent(id: string, viewId = SIDEBAR_VIEW_ID): OtherUnsent | null {
    this.requireView(viewId); const record = this.composerDrafts.owned(this.draftScope(), id, viewId); return (record && this.unsentSyncs.get(record.id)?.sync.other()) ?? null;
  }
  /** This box's text stays, and the person's other computers get it instead of the one that was shown. */
  keepUnsent(id: string, revision: number, viewId = SIDEBAR_VIEW_ID): void {
    this.requireView(viewId); const record = this.composerDrafts.owned(this.draftScope(), id, viewId);
    if (record && this.unsentSyncs.get(record.id)?.sync.keepMine(revision) === false) throw new Error("The other text changed meanwhile. Look at it, then choose again.");
  }
  /** The box did not take what `takeUnsent` gave it. */
  dropUnsent(takenId: string): void { for (const [key, { id }] of this.takenUnsent) if (id === takenId) this.takenUnsent.delete(key); }
  private unsentOffer(id: string, viewId: string): UnsentOffer | null { const record = this.composerDrafts.owned(this.draftScope(), id, viewId); return (record && this.unsentSyncs.get(record.id)?.sync.offer()) ?? null; }
  private async openThreadStream(id: string, state: ThreadState): Promise<void> {
    const generation = state.streamGeneration;
    const current = () => !this.disposed && this.threads.get(id) === state && state.streamGeneration === generation;
    let failed = false;
    const subscription = await this.client.subscribeThread(id, (item) => { if (current()) this.handleThread(id, state, item); }, {
      textDeltas: state.textDeltaResyncs < MAX_TEXT_DELTA_RESYNCS,
      // A failed stream is never kept as the active one, so it cannot leave the transcript frozen. It is retried once
      // with full events, keeping what is shown; after that, selecting the conversation again opens a new stream.
      onFailure: () => {
        if (!current()) return;
        failed = true; state.subscription = null;
        if (state.textDeltaResyncs < MAX_TEXT_DELTA_RESYNCS) { state.textDeltaResyncs = MAX_TEXT_DELTA_RESYNCS - 1; this.resyncThread(id, state); return; }
        state.streamFailed = true; state.loading = false; this.scheduleEmit();
      },
    });
    if (current() && !state.subscription && !failed) state.subscription = subscription;
    else await subscription();
  }
  /** A text delta that does not match the projection needs a fresh snapshot; the transcript stays on screen meanwhile. */
  private resyncThread(id: string, state: ThreadState): void {
    state.streamGeneration += 1; state.textDeltaResyncs += 1;
    const stop = state.subscription; state.subscription = null;
    void this.enqueue(async () => {
      await stop?.().catch(() => undefined);
      if (this.threads.get(id) !== state || state.subscription || !this.client.connected) return;
      if (!this.isBound(id, state)) { await this.syncThreadSubscriptions().catch(() => undefined); this.emit(); return; }
      try { await this.openThreadStream(id, state); }
      catch {
        // Start over like a newly opened conversation, which reports its own failure.
        if (this.threads.get(id) === state) { this.retainHistory(state); this.threads.delete(id); this.projectionRevision++; await state.promptSuggestionSubscription?.().catch(() => undefined); await state.draftsSubscription?.().catch(() => undefined); }
        await this.syncThreadSubscriptions().catch(() => undefined);
        this.emit();
      }
    }).catch(() => undefined);
  }
  /** Earlier pages a user loaded survive a resubscribe; the new snapshot carries only the latest window. */
  private retainHistory(state: ThreadState): void {
    if (state.projection && state.history.expanded) this.retainedHistory.set(state.projection.thread.id, { machine: state.machine, projection: state.projection, history: state.history });
  }
  private handleThread(id: string, state: ThreadState, item: OrchestrationV2ThreadStreamItem): void {
    if (item.kind === "snapshot") {
      const id = item.projection.thread.id;
      const kept = this.retainedHistory.get(id);
      const loaded = state.history.expanded && state.projection ? { projection: state.projection, history: state.history } : kept?.machine === state.machine ? kept : undefined;
      this.retainedHistory.delete(id);
      state.projection = item.projection; state.sequence = item.snapshotSequence; state.loading = false;
      state.history = { ...EMPTY_THREAD_HISTORY_META, historyCursor: item.historyCursor ?? null,
        hasMoreHistory: item.hasMoreHistory ?? false, latestLocalTurnOrdinal: item.latestLocalTurnOrdinal ?? null };
      const first = item.projection.visibleTurnItems[0];
      const overlap = first && state.history.hasMoreHistory && loaded ? loaded.projection.visibleTurnItems.findIndex((row) => row.sourceThreadId === first.sourceThreadId && row.sourceItemId === first.sourceItemId) : -1;
      // Only a contiguous window can be stitched; otherwise "Load earlier" starts again from the snapshot's cursor.
      if (loaded && overlap > 0) {
        state.projection = mergeOlderHistoryIntoProjection(state.projection, loaded.projection.visibleTurnItems.slice(0, overlap));
        state.history = { ...state.history, historyCursor: loaded.history.historyCursor, hasMoreHistory: loaded.history.hasMoreHistory, expanded: true };
      }
    } else if (item.kind === "event" && item.sequence > state.sequence) {
      state.projection = applyOrchestrationV2ProjectionEvent(state.projection, item.event, {
        partialTimeline: state.history.hasMoreHistory || state.history.expanded,
        latestLocalTurnOrdinal: state.history.latestLocalTurnOrdinal,
      });
      state.sequence = item.sequence;
      if (item.event.type === "turn-item.updated") {
        state.history = { ...state.history, latestLocalTurnOrdinal: Math.max(state.history.latestLocalTurnOrdinal ?? 0, item.event.payload.ordinal) };
      }
    } else if (item.kind === "text-delta" && item.sequence > state.sequence) {
      const next = applyOrchestrationV2ThreadTextDelta(state.projection, item, {
        partialTimeline: state.history.hasMoreHistory || state.history.expanded,
        latestLocalTurnOrdinal: state.history.latestLocalTurnOrdinal,
      });
      if (!next) { this.resyncThread(id, state); return; }
      const cached = state.presentation;
      if (cached && cached.projection === state.projection) {
        // Assistant text, reasoning and proposed plans do not affect requests, usage
        // or the queue. Only a change to a user message could edit a queued prompt.
        if (next.messages !== cached.projection.messages) {
          const index = getProjectionArrayReplacementIndex(cached.projection.messages, next.messages);
          if (index === undefined || next.messages[index]?.role !== "assistant") {
            cached.details = { ...cached.details, ...conversationActivity(next) };
          }
        }
        const before = cached.projection.visibleTurnItems;
        if (cached.transcript && before !== next.visibleTurnItems) {
          const index = getProjectionArrayReplacementIndex(before, next.visibleTurnItems);
          if (index === undefined) delete cached.transcript;
          else cached.transcript.dirty.add(index);
        }
        cached.projection = next;
      }
      state.projection = next; state.sequence = item.sequence;
    } else if (item.kind === "synchronized") { state.loading = false; }
    // Text deltas only change assistant, reasoning or plan text, never session metadata or child links.
    if (item.kind === "snapshot" || item.kind === "event") this.projectionRevision++;
    if (state.projection) for (const job of this.sessionSearches.values()) {
      if (job.threadId === state.projection.thread.id) job.refresh(state.projection.visibleTurnItems);
    }
    this.scheduleEmit();
  }
  newThread(projectId?: string, viewId = SIDEBAR_VIEW_ID): Promise<string> { return this.enqueue(() => this.createThread(projectId, viewId)); }
  /**
   * New chat from the UI. Resolves to the new conversation, or to undefined when it starts with its first message
   * (No project, another machine).
   */
  startNewChat(projectId?: string, viewId = SIDEBAR_VIEW_ID): Promise<string | undefined> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId);
      if (!this.startsWithFirstMessage(view, projectId)) return this.createThread(projectId, viewId);
      if (projectId) this.applyProjectSelection(view, { projectId });
      const previous = view.chatThreadId;
      delete view.workspaceChoice;
      view.activeThreadId = undefined; view.chatThreadId = undefined;
      await this.syncThreadSubscriptions(); this.emit();
      if (previous) await this.cleanupEmptyThread(previous);
      return undefined;
    });
  }
  /**
   * Like T3 Code's own clients, a No project conversation starts with its first message through the server's launch,
   * which gives it its own folder under No project (and so lets it move to another machine). No empty thread is made
   * first. Choosing No project explicitly, or a new chat from one, both land here; a transport without launch keeps
   * the older empty-thread start.
   */
  private draftIsNoProject(view: ViewState, requestedProjectId?: string): boolean {
    if (!this.client.launchThread || this.draftMachine(view)) return false;
    const draft = this.conversationDraft(view);
    const projectId = requestedProjectId ?? draft.projectId ?? undefined;
    if (projectId) {
      const project = this.shell?.projects.find((item) => item.id === projectId);
      return !!project && !this.remoteProject(projectId) && isScratchProject(project, this.client.config?.scratchWorkspaceRoot);
    }
    return !draft.workspaceRoot && draft.supportsNoProject;
  }
  private isNoProjectThread(thread: OrchestrationV2ThreadShell): boolean {
    const project = this.shell?.projects.find((item) => item.id === thread.projectId);
    return !!project && !this.remoteProject(thread.projectId) && isScratchProject(project, this.configForThread(thread.id)?.scratchWorkspaceRoot);
  }
  private startsWithFirstMessage(view: ViewState, requestedProjectId?: string): boolean {
    return !!this.draftMachine(view) || this.draftIsNoProject(view, requestedProjectId);
  }
  /** A new editor tab that has no conversation until its first message launches one. */
  draftStartsWithFirstMessage(viewId: string): boolean { return this.startsWithFirstMessage(this.requireView(viewId)); }
  private availableModel(preferred?: ModelSelection | null, config = this.client.config): ModelSelection | null {
    const providers = config?.providers.filter((provider) => provider.enabled && provider.installed && provider.availability !== "unavailable" && isManagedDriverAllowed(config?.managedPolicy, provider.driver)) ?? [];
    if (preferred && providers.some((provider) => provider.instanceId === preferred.instanceId && provider.models.some((model) => model.slug === preferred.model))) return preferred;
    for (const provider of providers) {
      const model = provider.models.find((item) => item.isDefault) ?? provider.models[0];
      if (model) return { instanceId: provider.instanceId, model: model.slug };
    }
    return null;
  }
  private chooseModel(preferred?: ModelSelection | null, config = this.client.config): ModelSelection {
    const model = this.availableModel(preferred, config);
    if (!model) throw new Error("No available provider models. Configure a provider in T3 Code, then reconnect.");
    return model;
  }
  private compatibleRuntimeMode(selection: ModelSelection | null, preferred: RuntimeMode, config = this.client.config): RuntimeMode {
    const supported = config?.providers.find((provider) => provider.instanceId === selection?.instanceId)?.supportedRuntimeModes;
    const modes = supported?.length ? supported : RuntimeMode.literals;
    const compatible = modes.includes(preferred) ? preferred : modes.includes("approval-required") ? "approval-required" : modes[0]!;
    return clampManagedRuntimeMode(config?.managedPolicy, compatible, modes) ?? compatible;
  }
  private conversationDraft(source: ViewState): ConversationDraft {
    const view = this.composerView(source);
    const machine = this.draftMachine(view), machines = this.machineChoices(machine);
    if (machine) {
      // The machine's own copy of the repository; its checkouts, models and modes come from its server.
      // While it is away its projects may be unknown, so the draft keeps the project it chose.
      const projects = this.machineProjects(machine), project = projects.find((item) => item.id === view.draftProjectId) ?? projects[0];
      const config = this.draftConfig(view);
      const modelSelection = this.availableModel(view.draftModelSelection ?? project?.defaultModelSelection, config);
      return { environmentId: machine, ...(machines ? { machines } : {}), ...(project ? { remoteCheckouts: this.remoteCheckoutsFor(machine, project.id, project.workspaceRoot) } : {}),
        workspace: view.workspaceChoice ?? { type: "root" }, projectId: project?.id ?? view.draftProjectId ?? null, workspaceRoot: project?.workspaceRoot ?? view.draftWorkspaceRoot ?? null, supportsNoProject: false,
        modelSelection, runtimeMode: this.compatibleRuntimeMode(modelSelection, view.draftRuntimeMode, config), interactionMode: view.draftInteractionMode };
    }
    const roots = this.workspaceRoots();
    const chosenRoot = view.draftWorkspaceRoot === undefined ? roots[0] ?? null : view.draftWorkspaceRoot;
    const root = roots.length && (!chosenRoot || !this.pathInWorkspace(chosenRoot)) ? roots[0]! : chosenRoot;
    const active = this.findThread(view.activeThreadId);
    const projects = this.visibleLocalProjects();
    const project = projects.find((item) => item.id === view.draftProjectId)
      ?? (root ? projects.find((item) => this.pathIdentity(item.workspaceRoot) === this.pathIdentity(root) || this.repositoryIdentities.get(this.pathIdentity(root)) !== undefined && this.repositoryIdentities.get(this.pathIdentity(item.workspaceRoot)) === this.repositoryIdentities.get(this.pathIdentity(root)) || this.projectWorktreeIdentities().get(item.id)?.has(this.pathIdentity(root)))
        : view.draftWorkspaceRoot === null ? undefined : projects.find((item) => item.id === active?.projectId));
    const modelSelection = this.availableModel(view.draftModelSelection ?? project?.defaultModelSelection ?? active?.modelSelection);
    const supportsNoProject = !roots.length && availableScratchWorkspaceRoot(this.client.connected ? "connected" : null, this.client.config) !== null;
    const windowWorktree = project && roots.find(path => this.pathIdentity(path) !== this.pathIdentity(project.workspaceRoot)
      && (this.repositoryIdentities.get(this.pathIdentity(path)) !== undefined && this.repositoryIdentities.get(this.pathIdentity(path)) === this.repositoryIdentities.get(this.pathIdentity(project.workspaceRoot))
        || this.projectWorktreeIdentities().get(project.id)?.has(this.pathIdentity(path))));
    return { ...(machines ? { machines } : {}), workspace: view.workspaceChoice ?? (active ? active.worktreePath ? { type: "existing", path: active.worktreePath, ...(active.branch ? { branch: active.branch } : {}) } : { type: "root" } : windowWorktree ? { type: "existing", path: windowWorktree } : { type: "root" }), projectId: project?.id ?? null, workspaceRoot: project?.workspaceRoot ?? root, supportsNoProject, modelSelection,
      runtimeMode: this.compatibleRuntimeMode(modelSelection, view.draftRuntimeMode), interactionMode: view.draftInteractionMode };
  }
  chooseProject(projectId?: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId);
      if (projectId) this.applyProjectSelection(view, { projectId });
      else await this.pickDraftProject(viewId);
      this.emit();
    });
  }
  private applyProjectSelection(view: ViewState, selection: ProjectSelection): void {
    delete view.workspaceChoice;
    if ("noProject" in selection) {
      if (!this.conversationDraft(view).supportsNoProject) throw new Error("This server requires a project. Choose a project folder.");
      view.draftProjectId = undefined; view.draftWorkspaceRoot = null;
    } else if ("projectId" in selection) {
      const project = this.visibleLocalProjects().find((item) => item.id === selection.projectId);
      if (!project) throw new Error(this.remoteProject(selection.projectId) ? "That project is on another machine. Choose the machine above the message box." : "Project not found in the current workspace.");
      view.draftProjectId = project.id; view.draftWorkspaceRoot = project.workspaceRoot;
    } else {
      if (!isAbsolute(selection.workspaceRoot)) throw new Error("Choose an absolute project folder.");
      if (!this.pathInWorkspace(selection.workspaceRoot)) throw new Error("Choose a folder from the current VS Code workspace.");
      view.draftProjectId = undefined; view.draftWorkspaceRoot = resolve(selection.workspaceRoot);
    }
  }
  private async pickDraftProject(viewId: string): Promise<boolean> {
    const view = this.requireView(viewId);
    const projects = this.visibleLocalProjects().map((project) => ({ id: project.id, title: project.title, workspaceRoot: project.workspaceRoot }));
    const selected = await this.options.pickProject?.(projects, this.conversationDraft(view).supportsNoProject, this.workspaceRoots());
    if (!selected) return false;
    this.applyProjectSelection(this.requireView(viewId), selected);
    return true;
  }
  private async createThread(requestedProjectId: string | undefined, viewId: string, activate = true): Promise<string> {
    const view = this.requireView(viewId);
    if (!this.client.connected) throw new Error("T3 is disconnected.");
    this.chooseModel();
    let draft = this.conversationDraft(view);
    let projectId = requestedProjectId ?? draft.projectId ?? undefined;
    // A conversation on another machine starts with its first message, which that machine's server prepares in one step.
    if (projectId && this.remoteProject(projectId)) throw new Error("Send the first message to start a conversation on another machine.");
    if (projectId && !this.visibleProjects().some((project) => project.id === projectId)) throw new Error("Project not found in the current workspace.");
    if (!projectId && !draft.workspaceRoot) {
      if (draft.supportsNoProject) projectId = await this.client.ensureScratchProject();
      else {
        if (!await this.pickDraftProject(viewId)) throw new Error("Choose a project or open a folder before starting a conversation.");
        draft = this.conversationDraft(view);
        projectId = draft.projectId ?? undefined;
      }
    }
    if (!projectId) {
      const root = draft.workspaceRoot;
      if (root) {
        projectId = this.visibleLocalProjects().find((project) => this.pathIdentity(project.workspaceRoot) === this.pathIdentity(root))?.id;
        if (!projectId) projectId = await this.client.createProject(root, basename(root));
      }
    }
    if (!projectId) throw new Error("Choose a project before starting a conversation.");
    this.shell = await this.client.snapshotShell();
    const project = this.shell.projects.find((candidate) => candidate.id === projectId);
    this.requireView(viewId);
    const model = this.chooseModel(view.draftModelSelection ?? project?.defaultModelSelection ?? draft.modelSelection);
    const id = randomUUID();
    this.placeholders.add(id);
    await this.client.dispatch({ type: "thread.create", commandId: randomUUID(), threadId: id, projectId,
      createdBy: "user", creationSource: "web", title: "New thread", modelSelection: model,
      runtimeMode: this.compatibleRuntimeMode(model, draft.runtimeMode), interactionMode: draft.interactionMode,
      // Bind the directory now, but publish the branch only when a send prepares it.
      // T3's worktree-on-delete policy requires a branch: closing an untouched tab
      // must delete only this new conversation, never its existing checkout.
      branch: null,
      worktreePath: draft.workspace?.type === "existing" ? draft.workspace.path ?? null : null });
    this.shell = await this.client.snapshotShell();
    this.emptyThreads.add(id);
    const previous = view.chatThreadId;
    if (activate && this.views.get(viewId) === view) { view.activeThreadId = id; if (view.chatActive) view.chatThreadId = id; }
    await this.syncThreadSubscriptions(); this.emit();
    if (activate && previous) await this.cleanupEmptyThread(previous);
    if (!this.views.has(viewId)) await this.cleanupEmptyThread(id);
    return id;
  }
  /** Sends what is in the message box of a view, and takes it out of there. Any other message leaves the draft alone. */
  async sendDraft(text: string, id?: string, viewId = SIDEBAR_VIEW_ID, mode?: string, attachmentIds: ReadonlyArray<string> = [], attachmentReferences?: ReadonlyArray<AttachmentReference>, responseRecords?: ReadonlyArray<ResponseContextRecord>, threadRecords?: ReadonlyArray<ThreadContextRecord>, fromQuestion?: boolean, machineFiles: ReadonlyArray<MachineFileRecord> = []): Promise<string | void> {
    const view = this.views.get(viewId);
    if (view) delete view.startedThreadId;
    return this.takingDraft(text, id, viewId, machineFiles, (files, copies) => this.sendMessage(text, id, viewId, mode, [...attachmentIds, ...copies], attachmentReferences, responseRecords, threadRecords, fromQuestion, files));
  }
  /** The draft of a view stays as it is while `deliver` takes it away, with the files of other machines copied for it. */
  private async takingDraft<T>(text: string, id: string | undefined, viewId: string, machineFiles: ReadonlyArray<MachineFileRecord>, deliver: (files: ReadonlyArray<SentMachineFile>, copies: ReadonlyArray<string>) => Promise<T>): Promise<T> {
    const draft = this.composerDrafts.owned(this.draftScope(), id ?? "new", viewId), done = draft && this.composerDrafts.send(draft);
    const copies: string[] = [];
    try {
      // Before it takes its turn: a slow machine must not hold up what else this window does.
      const files = await this.copyMachineFiles(machineFilesForMessage(text, machineFiles), id, viewId, copies);
      return await deliver(files, copies);
    } finally {
      done?.(); if (draft) this.unsentSyncs.get(draft.id)?.sync.changed();
      for (const copy of copies) await this.releaseAttachment(copy, viewId).catch(() => undefined);
    }
  }
  /** The uploads a message names, which this view must hold for this chat. */
  private uploadedAttachments(ids: ReadonlyArray<string>, threadId: string | undefined, viewId: string): ReadonlyArray<ChatAttachment> {
    const attachments = ids.map((id) => {
      const upload = this.uploads.get(id);
      if (!upload?.owners.has(viewId) || upload.environmentId !== this.attachmentEnvironment(threadId, viewId)) throw new Error("This attachment is not available in the current chat. Remove it and attach it again.");
      return upload.attachment;
    });
    const limitError = getProviderAttachmentLimitError(attachments); if (limitError) throw new Error(limitError);
    return attachments;
  }
  private outgoingContext(text: string, thread: OrchestrationV2ThreadShell | undefined, attachments: ReadonlyArray<ChatAttachment>, attachmentReferences: ReadonlyArray<AttachmentReference>, responseRecords: ReadonlyArray<ResponseContextRecord>, threadRecords: ReadonlyArray<ThreadContextRecord>, machineFiles: ReadonlyArray<SentMachineFile>) {
    const context = messageContextWithMachineFiles(messageContextWithSideChats(messageContextWithReplies(attachmentMessageContext(text, attachments, attachmentReferences), text, responseRecords), text, threadRecords), machineFiles);
    if (context?.records.some(record => record.kind === "thread" && "threadId" in record
      && (!thread || !this.sideChatsOf(thread.id).some(child => child.id === record.threadId && !child.archivedAt && this.hasUserMessage(child))
        || record.environmentId !== this.attachmentEnvironment(thread.id)))) throw new Error("Only this conversation's side chats can be attached.");
    return context;
  }
  private assertReplies(id: string, context: OrchestrationMessageContext, responseRecords: ReadonlyArray<ResponseContextRecord>): void {
    const config = this.configForThread(id);
    // An older server drops the reply's record without an error, so the message would lose what it replies to.
    if (!responseRepliesSupported(config?.environment?.serverVersion)) throw new Error(`Replying to a response needs T3 Code ${RESPONSE_REPLY_MINIMUM_SERVER_VERSION} or later on this machine. Remove the reply, or update T3 Code.`);
    // A reply names a response in this conversation only, with no more of it than the composer captures: the record
    // tells the agent to read that response, so it must not point elsewhere or smuggle in extra hidden text.
    const ownEnvironments = new Set([this.server?.descriptor?.environmentId, config?.environment?.environmentId].filter(Boolean));
    const sentReplies = new Set(context.records.flatMap((record) => record.kind === "response" ? [record.contextId as string] : []));
    // A fork or copy shows its source's earlier responses under the source's thread id, so a response counts as this
    // conversation's when its own transcript holds it, not only when the ids match.
    const rows = this.boundThread(id)?.projection?.visibleTurnItems ?? [];
    const inConversation = (record: ResponseContextRecord) => record.citation.threadId === id
      || rows.some((row) => row.sourceThreadId === record.citation.threadId && row.item.type === (record.from === "user" ? "user_message" : "assistant_message") && row.item.messageId === record.citation.messageId);
    const refused = responseRecords.find((record) => sentReplies.has(record.contextId) && (!inConversation(record) || !ownEnvironments.has(record.citation.environmentId) || record.citation.text.length > RESPONSE_OPENING_MAX_CHARS));
    if (refused) {
      // A saved draft can reply to a carried-over response on a history page that is not loaded since a reload.
      const unloaded = ownEnvironments.has(refused.citation.environmentId) && refused.citation.text.length <= RESPONSE_OPENING_MAX_CHARS && this.threads.get(id)?.history.hasMoreHistory === true;
      throw new Error(unloaded ? "A reply can only be sent in the conversation it replies to. If its response is further up, load earlier messages, then send again." : "A reply can only be sent in the conversation it replies to.");
    }
  }
  sendMessage(text: string, targetThreadId?: string, viewId = SIDEBAR_VIEW_ID, mode = "auto", attachmentIds: ReadonlyArray<string> = [], attachmentReferences: ReadonlyArray<AttachmentReference> = [], responseRecords: ReadonlyArray<ResponseContextRecord> = [], threadRecords: ReadonlyArray<ThreadContextRecord> = [], fromQuestion: boolean | (() => void) = false, machineFiles: ReadonlyArray<SentMachineFile> = []): Promise<string | void> {
    return this.enqueue(async () => {
      this.requireView(viewId);
      if (!["auto", "queue", "steer"].includes(mode)) throw new Error("Unknown message delivery mode.");
      if (new Set(attachmentIds).size !== attachmentIds.length) throw new Error("Duplicate attachments are not allowed.");
      const attachments = this.uploadedAttachments(attachmentIds, targetThreadId, viewId);
      const side = parseSideChatMessage(text);
      const parent = this.findThread(targetThreadId);
      if (typeof fromQuestion === "function") fromQuestion();
      if (fromQuestion) {
        const projection = parent && this.boundThread(parent.id)?.projection;
        if (!side || targetThreadId !== this.requireView(viewId).activeThreadId || !projection || !derivePendingThreadRequests(projection).userInputs.length)
          throw new Error("This side question is no longer available.");
      }
      if (side) {
        const reason = this.sideChatReason(parent, parent ? this.configForThread(parent.id) : this.draftConfig(this.requireView(viewId)));
        if (reason || !parent) throw new Error(reason ?? "Side chats start after the first message.");
        text = side.prompt;
      }
      const context = this.outgoingContext(text, parent, attachments, attachmentReferences, responseRecords, threadRecords, machineFiles);
      const replying = !!context?.records.some((record) => record.kind === "response");
      if (replying && !targetThreadId) throw new Error("A reply can only be sent in the conversation it replies to.");
      if (!side && !text.trim() && !attachments.length) throw new Error("Enter a message or attach a file.");
      const machine = targetThreadId ? undefined : this.draftMachine(this.requireView(viewId));
      if (machine) { await this.launchOnMachine(machine, text, attachments, context, viewId, attachmentIds); return; }
      if (!targetThreadId && this.draftIsNoProject(this.requireView(viewId))) { await this.launchNoProject(text, attachments, context, viewId, attachmentIds); return; }
      const id = targetThreadId ?? await this.createThread(undefined, viewId, false);
      const view = this.requireView(viewId);
      let thread = this.requireThread(id);
      this.assertWritable(id);
      const config = this.configForThread(id);
      if (replying) this.assertReplies(id, context!, responseRecords);
      const modeDenial = managedRuntimeModeDenial(config?.managedPolicy, thread.runtimeMode);
      if (modeDenial) throw new Error(modeDenial);
      const currentProvider = config?.providers.find((provider) => provider.instanceId === thread.modelSelection.instanceId);
      if (currentProvider && !isManagedDriverAllowed(config?.managedPolicy, currentProvider.driver)) throw new Error(managedPolicyDeniedMessage(config!.managedPolicy!.organization, `${currentProvider.driver} providers`));
      view.sending = true; this.emit();
      try {
        if (side) {
          const created = await this.createSideChat(thread, text.trim() || attachments.length ? { text, attachments, context } : undefined);
          if (!fromQuestion) await this.completeSentDraft(attachmentIds, id, viewId);
          return created;
        }
        // A remote session's checkout is on its own machine; its server prepares the workspace. A No project chat's
        // folder is the server's plain Scratch folder, never a Git checkout, so it takes no worktree step either.
        const local = !this.remoteThread(id) && !this.isNoProjectThread(thread);
        const choice = view.workspaceChoice ?? this.conversationDraft(view).workspace;
        if (!local) delete view.workspaceChoice;
        else if (this.worktrees && choice && (this.emptyThreads.has(id) || thread.itemCount === 0)) {
          const allocations = choice.runs?.flatMap(run => Array.from({ length: run.count }, () => run.modelSelection)) ?? [thread.modelSelection];
          for (const model of allocations) this.assertWorktreeModel(model);
          if (allocations.length > 1) {
            await this.sendParallelWorktrees(id, choice, allocations, text, attachments, context, viewId, targetThreadId ?? "new");
            delete view.workspaceChoice;
            await this.completeSentDraft(attachmentIds, targetThreadId ?? "new", viewId);
            return;
          }
          if (choice.runs?.length) await this.applyModelSelection(id, allocations[0], viewId);
          await this.prepareThreadWorkspace(id, choice);
          thread = this.requireThread(id);
          delete view.workspaceChoice;
        } else if (this.worktrees && thread.worktreePath && !thread.activeRunId && !this.acceptedMessages.has(id)) {
          const tree = this.worktrees.snapshot().items.find(w => w.projectId === thread.projectId && w.path === thread.worktreePath);
          if (tree?.missing) await this.worktrees.restore(thread.projectId, thread.worktreePath);
          // Check before preparation so a pinned mismatch does not leave a failed setup attempt behind.
          const checkout = await this.worktrees.requireCheckout(thread.projectId, thread.worktreePath).catch(() => undefined);
          if (checkout && !checkout.tree.root) await this.reconcileThreadBranch(id, checkout.tree.branch || null);
          await this.prepareThreadWorkspace(id, { type: "existing", path: thread.worktreePath });
        }
        const instructions = local && thread.worktreePath ? await this.worktrees?.environmentInstructions(thread.projectId, thread.worktreePath) : undefined;
        const dispatchText = instructions ? `${text}\n\n<worktree_environment>\n${instructions}\n</worktree_environment>` : text;
        const messageId = randomUUID(), alreadyWorking = !!thread.activeRunId || !!(this.boundThread(id)?.projection && deriveThreadQueueWorkflowState(this.boundThread(id)!.projection!).activeRun) || this.acceptedMessages.has(id);
        const cwd = local ? this.workspaceForThread(id) : null;
        // Queued/steered runs have no reliable pre-execution boundary on the client.
        // Failure to capture must never prevent sending a message.
        if (!alreadyWorking && mode === "auto" && cwd)
          await this.client.captureTurnBaseline(cwd, id, messageId).catch(() => undefined);
        await this.client.dispatch({ type: "message.dispatch", commandId: randomUUID(), threadId: id,
          createdBy: "user", creationSource: "web", messageId, text: dispatchText, attachments, ...(context ? { context } : {}),
          titleSeed: deriveThreadTitleSeed({ text, attachments }), ...(mode !== "queue" ? { deliveryIntent: mode } : {}), dispatchMode: { type: mode === "queue" ? "queue_after_active" : "start_immediately" } });
        this.emptyThreads.delete(id);
        if (!alreadyWorking) this.acceptedMessages.set(id, { messageId, startedAt: new Date().toISOString() });
        await this.completeSentDraft(attachmentIds, targetThreadId ?? "new", viewId);
        if (!targetThreadId) await this.followStarted(view, viewId, id);
      } catch (cause) {
        if (!targetThreadId && !this.findThread(id)?.worktreePath) await this.cleanupEmptyThread(id).catch(() => undefined);
        throw cause;
      } finally { view.sending = false; this.emit(); }
    });
  }
  /** The first message of a No project conversation: the server creates it in its own folder and sends the message in one step. */
  private async launchNoProject(text: string, attachments: ReadonlyArray<ChatAttachment>, context: ReturnType<typeof attachmentMessageContext>, viewId: string, attachmentIds: ReadonlyArray<string>): Promise<void> {
    const view = this.requireView(viewId), config = this.client.config;
    this.chooseModel();
    const draft = this.conversationDraft(view);
    const projectId = draft.projectId && this.shell?.projects.some((project) => project.id === draft.projectId) ? draft.projectId : await this.client.ensureScratchProject();
    this.shell = await this.client.snapshotShell();
    const project = this.shell.projects.find((candidate) => candidate.id === projectId);
    const model = this.chooseModel(view.draftModelSelection ?? project?.defaultModelSelection ?? draft.modelSelection);
    const runtimeMode = this.compatibleRuntimeMode(model, draft.runtimeMode);
    const modeDenial = managedRuntimeModeDenial(config?.managedPolicy, runtimeMode);
    if (modeDenial) throw new Error(modeDenial);
    const provider = config?.providers.find((candidate) => candidate.instanceId === model.instanceId);
    if (provider && !isManagedDriverAllowed(config?.managedPolicy, provider.driver)) throw new Error(managedPolicyDeniedMessage(config!.managedPolicy!.organization, `${provider.driver} providers`));
    view.sending = true; this.emit();
    try {
      const messageId = randomUUID();
      const result = await this.client.launchThread!({ commandId: randomUUID(), creationSource: "web", projectId, title: "New thread", generateTitle: true,
        modelSelection: model, runtimeMode, interactionMode: draft.interactionMode, workspaceStrategy: { type: "root" },
        initialMessage: { messageId, text, attachments, ...(context ? { context } : {}) } });
      this.acceptedMessages.set(result.threadId, { messageId, startedAt: new Date().toISOString() });
      await this.completeSentDraft(attachmentIds, "new", viewId);
      // The shell subscription lists the new conversation shortly; follow it as a typed first message would.
      if (await this.shellListsThread(result.threadId, 10_000) === "timeout") this.shell = await this.client.snapshotShell().catch(() => this.shell);
      await this.followStarted(view, viewId, result.threadId);
    } finally { view.sending = false; this.emit(); }
  }
  /**
   * The first message of a conversation on a paired machine. That machine's server creates the thread,
   * prepares its checkout (root, an existing worktree or a new one) and sends the message in one step,
   * so no empty conversation is left behind if anything fails.
   */
  private async launchOnMachine(environmentId: string, text: string, attachments: ReadonlyArray<ChatAttachment>, context: ReturnType<typeof attachmentMessageContext>, viewId: string, attachmentIds: ReadonlyArray<string>): Promise<void> {
    const view = this.requireView(viewId), label = this.client.remoteStatuses?.().find((entry) => entry.environmentId === environmentId)?.label ?? "That machine";
    if (!this.machineConnected(environmentId)) throw new Error(`${label} is reconnecting. Your draft is kept; send it once it is back.`);
    const waiting = this.cloneBlocksSend(this.viewClone(view));
    if (waiting) throw new Error(`${waiting} on ${label}. Your draft is kept; send it once it is ready.`);
    const calls = this.client.environmentCalls?.(environmentId);
    if (!calls) throw new Error("This connection cannot start conversations on other machines.");
    const draft = this.conversationDraft(view), config = this.draftConfig(view);
    if (!draft.projectId) throw new Error(`${label} does not have this repository.`);
    const model = this.chooseModel(draft.modelSelection, config);
    const workspaceStrategy = remoteWorkspaceStrategy(view.workspaceChoice ?? draft.workspace ?? { type: "root" });
    view.sending = true; this.emit();
    try {
      const messageId = randomUUID();
      const result = await calls.launchThread({ commandId: randomUUID(), creationSource: "web", projectId: draft.projectId, title: "New thread", generateTitle: true,
        modelSelection: model, runtimeMode: this.compatibleRuntimeMode(model, draft.runtimeMode, config), interactionMode: draft.interactionMode, workspaceStrategy,
        initialMessage: { messageId, text, attachments, ...(context ? { context } : {}) } });
      // The message is on that machine now: clear the draft so a retry cannot send it twice.
      delete view.workspaceChoice;
      this.acceptedMessages.set(result.threadId, { messageId, startedAt: new Date().toISOString() });
      await this.completeSentDraft(attachmentIds, "new", viewId);
      // Follow the new conversation once that machine's shell lists it. The wait is bounded because it holds the shared
      // queue; a machine slower than that still has the message, and the conversation joins Sessions when it reports it.
      if (await this.shellListsThread(result.threadId, 10_000) === "timeout") this.shell = await this.client.snapshotShell().catch(() => this.shell);
      await this.followStarted(view, viewId, result.threadId);
    } finally { view.sending = false; this.emit(); }
  }
  startSideChat(id: string, viewId = SIDEBAR_VIEW_ID): Promise<string> {
    return this.enqueue(async () => {
      this.requireView(viewId);
      return this.createSideChat(this.requireThread(id));
    });
  }
  private async clearSideChatDraft(id: string): Promise<void> {
    for (const record of this.composerDrafts.clearThread(this.draftScope(), id)) {
      for (const attachmentId of record.attachmentIds) await this.releaseAttachment(attachmentId, `draft:${record.id}`);
    }
  }
  private async createSideChat(parent: OrchestrationV2ThreadShell, message?: {
    text: string;
    attachments: ReadonlyArray<ChatAttachment>;
    context: OrchestrationMessageContext | undefined;
  }): Promise<string> {
    const reason = this.sideChatReason(parent);
    if (reason || parent.archivedAt) throw new Error(reason ?? "Restore this thread before starting a side chat.");
    const modeDenial = managedRuntimeModeDenial(this.configForThread(parent.id)?.managedPolicy, parent.runtimeMode);
    if (modeDenial) throw new Error(modeDenial);
    const remote = this.remoteThread(parent.id);
    const calls = remote ? this.client.environmentCalls?.(remote.environmentId) : this.client;
    if (!calls?.dispatch) throw new Error("Could not start a side chat.");
    const dispatch = calls.dispatch.bind(calls);
    const id = randomUUID();
    const discard = () => dispatch({ type: "thread.delete", commandId: randomUUID(), threadId: id, onlyIfUnused: true }).catch(() => {});
    const step = async <T>(operation: () => Promise<T>, fallback: string): Promise<T> => {
      try { return await operation(); }
      catch (cause) { throw new Error(cause instanceof Error && cause.message ? cause.message : fallback, { cause }); }
    };
    await step(() => dispatch({ type: "thread.fork", commandId: randomUUID(), createdBy: "user", creationSource: "web",
      sourceThreadId: parent.id, targetThreadId: id, sourcePoint: { type: "latest_stable" }, sideChat: true, title: "Side chat" }), "Could not start a side chat.");
    try {
      // The live list usually has the fork already; fetch a full shell only while it does not, backing off.
      const deadline = Date.now() + 5000;
      for (let wait = 100; !this.findThread(id) && Date.now() < deadline; wait = Math.min(wait * 2, 800)) {
        this.shell = await this.client.snapshotShell().catch(() => this.shell);
        if (!this.findThread(id)) await new Promise(resolve => setTimeout(resolve, wait));
      }
      const child = this.findThread(id);
      if (!child) throw new Error("The side chat was created, but it did not reach this client.");
      if (child.runtimeMode !== parent.runtimeMode)
        await step(() => dispatch({ type: "thread.runtime-mode.set", commandId: randomUUID(), threadId: id, runtimeMode: parent.runtimeMode }), "Could not set the side chat's permission mode.");
      if (child.interactionMode !== "default")
        await step(() => dispatch({ type: "thread.interaction-mode.set", commandId: randomUUID(), threadId: id, interactionMode: "default" }), "Could not set the side chat's interaction mode.");
      if (message) {
        const messageId = randomUUID();
        await step(() => dispatch({ type: "message.dispatch", commandId: randomUUID(), threadId: id, messageId,
          createdBy: "user", creationSource: "web", text: message.text || ATTACHMENT_ONLY_BOOTSTRAP_PROMPT,
          attachments: message.attachments, ...(message.context ? { context: message.context } : {}),
          modelSelection: parent.modelSelection, titleSeed: deriveThreadTitleSeed(message), deliveryIntent: "auto",
          dispatchMode: { type: "start_immediately" } }), "Could not send the side chat message.");
        this.acceptedMessages.set(id, { messageId, startedAt: new Date().toISOString() });
      } else if (JSON.stringify(child.modelSelection) !== JSON.stringify(parent.modelSelection)) {
        await step(() => dispatch({ type: "thread.model-selection.set", commandId: randomUUID(), threadId: id, modelSelection: parent.modelSelection }), "Could not set the side chat's model.");
      }
      this.emit();
      return id;
    } catch (cause) {
      await discard();
      this.shell = await this.client.snapshotShell().catch(() => this.shell);
      this.emit();
      throw cause;
    }
  }
  discardUnusedSideChat(id: string): Promise<void> {
    return this.enqueue(async () => {
      const thread = this.findThread(id);
      if (thread?.lineage.sideChat !== true || thread.archivedAt || this.hasUserMessage(thread)) return;
      // As with other untouched chats, a typed but unsent draft keeps it (T3 deletes it with the draft);
      // it stays under its conversation in Sessions to come back to.
      if (this.composerDrafts.hasContent(this.draftScope(), id)) return;
      await this.client.dispatch({ type: "thread.delete", commandId: randomUUID(), threadId: id, onlyIfUnused: true });
      this.shell = await this.client.snapshotShell();
      if (!this.findThread(id)) await this.clearSideChatDraft(id);
      await this.reconcileViews();
    });
  }
  /** After a first message its view goes on in the chat that it began, once that is listed, and what came in meanwhile goes where the view is. */
  private async followStarted(view: ViewState, viewId: string, id: string): Promise<void> {
    if (!this.findThread(id)) return;
    if (this.views.get(viewId) !== view) { const left = this.composerDrafts.sending(this.draftScope(), "new", viewId); if (left) this.composerDrafts.move(left, id); return; }
    view.activeThreadId = view.startedThreadId = id; if (view.chatActive) view.chatThreadId = id; await this.syncThreadSubscriptions();
  }
  /** Only what was sent goes. What came in meanwhile stays. */
  private async completeSentDraft(attachmentIds: ReadonlyArray<string>, draftKey: string, owner: string, record = this.composerDrafts.sending(this.draftScope(), draftKey, owner)): Promise<void> {
    // The new chat is now a conversation; the tab's next new chat files its keys under a fresh id.
    if (draftKey === "new") this.pastedSecretThreads.delete(owner);
    for (const id of attachmentIds) { const upload = this.uploads.get(id); if (upload) upload.sent = true; }
    if (record) {
      const { attachments } = record.draft; this.composerDrafts.sent(record);
      for (const file of attachments ?? []) if (file.attachment) await this.releaseAttachment(file.attachment.id, `draft:${record.id}`);
    }
  }
  async refreshWorktrees(cleanupEnvironments = false): Promise<void> {
    this.shell = await this.client.snapshotShell(); await this.refreshRepositoryIdentities(); await this.worktrees?.refresh(); this.emit();
    if (cleanupEnvironments) { await this.worktrees?.cleanupMissingEnvironments(); this.emit(); }
  }
  async saveChatColumns(value: unknown): Promise<void> {
    const choice = parseChatColumns(value);
    if (!choice) throw new Error("Invalid message columns.");
    await this.options.saveChatColumns?.(choice); this.emit();
  }
  async saveQuestionWindow(input: unknown): Promise<void> {
    const value = parseQuestionWindow(input);
    if (!value) throw new Error("Invalid question window.");
    await this.options.saveQuestionWindow?.(value); this.emit();
  }
  /** The folder of a project row, on this computer. */
  projectFolder(groupId: string): string {
    const folder = this.snapshot().fork?.groups.find((group) => group.id === groupId)?.folder;
    if (!folder) throw new Error("This project has no folder on this computer.");
    return folder;
  }
  async configureWorktree(input: unknown, projectId: string | undefined, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    if (!this.worktrees) throw new Error("Worktree support is unavailable.");
    const choice = parseWorktreeChoice(input), view = this.requireView(viewId), thread = this.findThread(view.activeThreadId);
    this.assertLocalThread(thread?.id, "Choosing a checkout");
    if (thread && !this.emptyThreads.has(thread.id) && thread.itemCount > 0) throw new Error("An existing conversation keeps its checkout. Start a new conversation or use Continue in worktree.");
    if (thread?.activeRunId || view.sending) throw new Error("Wait for the current operation before changing the workspace.");
    const machine = this.draftMachine(this.composerView(view));
    if (machine) {
      // The machine's server prepares this checkout when the first message is sent.
      if (projectId && this.remoteProject(projectId)?.environmentId !== machine) throw new Error("Choose a checkout on the machine this chat runs on.");
      remoteWorkspaceStrategy(choice);
      const listed = this.conversationDraft(view).remoteCheckouts?.items ?? [];
      if (choice.type === "existing" && !listed.some((item) => !item.root && item.path === choice.path)) throw new Error("Choose a worktree listed on that machine.");
      view.workspaceChoice = choice; this.emit(); return;
    }
    if (projectId && thread && thread.projectId !== projectId) throw new Error("Open a new chat for another project.");
    if (projectId && !(thread && view.draftEnvironmentId)) this.applyProjectSelection(view, { projectId });
    const project = projectId ?? thread?.projectId ?? this.conversationDraft(view).projectId;
    if (!project) throw new Error("Choose a project first.");
    if (choice.type === "existing") await this.worktrees.requireCheckout(project, choice.path!);
    for (const run of choice.runs ?? []) this.assertWorktreeModel(run.modelSelection);
    view.workspaceChoice = choice; this.emit();
  }
  private assertWorktreeModel(selection: ModelSelection) {
    const provider = this.client.config?.providers.find(p => p.instanceId === selection.instanceId);
    const model = provider?.models.find(m => m.slug === selection.model);
    if (!provider?.enabled || !provider.installed || provider.availability === "unavailable" || !model) throw new Error("Choose an available model for each run.");
    Schema.decodeUnknownSync(ModelSelectionSchema)(selection);
    for (const option of selection.options ?? []) {
      const descriptor = model.capabilities?.optionDescriptors?.find(d => d.id === option.id);
      if (!descriptor || (descriptor.type === "boolean" ? typeof option.value !== "boolean" : typeof option.value !== "string" || !descriptor.options.some(o => o.id === option.value) || descriptor.promptInjectedValues?.includes(option.value))) throw new Error("A run uses an unsupported model option.");
    }
  }
  private async bindEmptyThread(id: string, path: string | null, branch: string | null): Promise<void> {
    const current = this.requireThread(id);
    const existing = !!(current.activeRunId || this.acceptedMessages.has(id) || (!this.emptyThreads.has(id) && current.itemCount > 0));
    // The folder is the binding; a branch switched inside it follows the session's branch policy.
    if (existing && path && current.worktreePath === path) await this.reconcileThreadBranch(id, branch || null);
    else if (current.worktreePath !== path || current.branch !== branch) {
      if (existing) throw new Error("Cannot change an existing conversation’s checkout.");
      await this.client.dispatch({ type: "thread.metadata.update", commandId: randomUUID(), threadId: id, worktreePath: path, branch, expectedWorktreePath: current.worktreePath, expectedEmpty: true });
      this.shell = await this.client.snapshotShell(); await this.syncThreadSubscriptions();
    }
    // Once a checkout exists, a failed preparation retries it instead of creating another.
    for (const view of this.views.values()) if (view.activeThreadId === id) view.workspaceChoice = path ? { type: "existing", path, ...(branch ? { branch } : {}) } : { type: "root" };
    this.emit();
  }
  /** Applies the session branch policy when its checkout is on another branch than the session records. */
  private async reconcileThreadBranch(id: string, branch: string | null): Promise<void> {
    const current = this.requireThread(id);
    if (current.branch === branch || !current.worktreePath) return;
    if (await this.worktrees!.branchPolicy(current.projectId, id) === "pinned")
      throw new Error(`This session is pinned to ${current.branch ? `branch ${current.branch}` : "a detached checkout"}, but its checkout is on ${branch ? `branch ${branch}` : "a detached HEAD"}. Open Session checkout to use the current branch or switch the checkout back.`);
    // Same compare-and-set T3 uses when it renames a shared worktree branch.
    await this.client.dispatch({ type: "thread.metadata.update", commandId: randomUUID(), threadId: id, branch, expectedWorktreePath: current.worktreePath });
    this.shell = await this.client.snapshotShell(); this.emit();
  }
  /** Records the checkout's current branch as this session's branch. */
  adoptCheckoutBranch(threadId: string): Promise<void> {
    return this.enqueue(async () => {
      if (!this.worktrees) throw new Error("Worktree support is unavailable.");
      const thread = this.requireThread(threadId);
      this.assertLocalThread(threadId, "Checkout actions");
      if (!thread.worktreePath) throw new Error("This session uses the main checkout.");
      const { tree } = await this.worktrees.requireCheckout(thread.projectId, thread.worktreePath);
      if (thread.branch === (tree.branch || null)) return;
      await this.client.dispatch({ type: "thread.metadata.update", commandId: randomUUID(), threadId, branch: tree.branch || null, expectedWorktreePath: thread.worktreePath });
      this.shell = await this.client.snapshotShell(); this.emit();
    });
  }
  /** Switches the session's checkout back to the branch the session records. */
  switchCheckoutToSessionBranch(threadId: string): Promise<void> {
    return this.enqueue(async () => {
      if (!this.worktrees) throw new Error("Worktree support is unavailable.");
      const thread = this.requireThread(threadId);
      this.assertLocalThread(threadId, "Checkout actions");
      if (!thread.worktreePath) throw new Error("This session uses the main checkout.");
      if (!thread.branch) throw new Error("This session does not record a branch.");
      // Another session in the same folder may have a message accepted before its run appears.
      if ((this.shell?.threads ?? []).some(t => t.worktreePath === thread.worktreePath && !this.remoteThread(t.id) && (t.activeRunId || this.acceptedMessages.has(t.id)))) throw new Error("Wait for the current run before switching branches.");
      await this.worktrees.switchBranch(thread.projectId, thread.worktreePath, thread.branch);
      this.emit();
    });
  }
  async setSessionBranchPolicy(threadId: string, policy: unknown): Promise<void> {
    if (!this.worktrees) throw new Error("Worktree support is unavailable.");
    if (policy !== null && policy !== "follow" && policy !== "pinned") throw new Error("Invalid branch policy.");
    const thread = this.requireThread(threadId);
    this.assertLocalThread(threadId, "Checkout actions");
    await this.worktrees.setSessionBranchPolicy(thread.projectId, threadId, policy);
  }
  async prepareThreadWorkspace(id: string, choice: WorktreeChoice, group?: { groupId: string; title: string }): Promise<void> {
    if (!this.worktrees) throw new Error("Worktree support is unavailable.");
    const thread = this.requireThread(id);
    this.assertLocalThread(id, "Checkout actions");
    // A preparation attempt represents user work even when setup fails before a run starts.
    this.emptyThreads.delete(id);
    await this.worktrees.prepare(thread.projectId, id, choice, (path, branch) => this.bindEmptyThread(id, path, branch), group);
  }
  async retryWorktreePreparation(id: string): Promise<void> {
    if (!this.worktrees) throw new Error("Worktree support is unavailable.");
    const preparation = this.worktrees.snapshot().preparations.find(p => p.id === id);
    if (!preparation) throw new Error("Refresh worktrees before retrying setup.");
    const handoff = this.worktrees.handoffFor(id);
    await this.worktrees.retry(id, preparation.threadId && !preparation.threadId.startsWith("checkout:") ? (path, branch) => handoff
      ? this.bindContinuedThread(preparation.threadId!, path, branch, handoff)
      : this.bindEmptyThread(preparation.threadId!, path, branch) : undefined);
  }
  private async bindContinuedThread(id: string, path: string | null, branch: string | null, handoff: WorktreeHandoff): Promise<void> {
    if (!path) throw new Error("A worktree is required to continue.");
    this.shell = await this.client.snapshotShell();
    const current = this.requireThread(id);
    if (current.worktreePath === path) return; // The metadata response may have been lost after commit.
    if (current.worktreePath || current.activeRunId || current.archivedAt || this.acceptedMessages.has(id)) throw new Error("The conversation changed while preparing its worktree.");
    const root = this.visibleProjects().find(p => p.id === current.projectId)?.workspaceRoot;
    if (!root) throw new Error("The project is no longer available.");
    if (handoff.copyEdits && handoff.files.length) {
      if ((await worktreeChanges({ projectRoot: root, path: root, baseRef: "HEAD" })).baseRef !== handoff.baseRef) throw new Error("The source branch changed during handoff. Restore the original branch before retrying.");
      await applyWorktreeFiles({ projectRoot: root, path: root, destination: path, baseRef: handoff.baseRef, files: [...handoff.files], allowAlreadyApplied: true });
    }
    await this.client.dispatch({ type: "thread.metadata.update", commandId: randomUUID(), threadId: id, worktreePath: path, branch, expectedWorktreePath: null });
    this.shell = await this.client.snapshotShell(); await this.syncThreadSubscriptions();
    for (const view of this.views.values()) if (view.activeThreadId === id) view.workspaceChoice = { type: "existing", path, ...(branch ? { branch } : {}) };
    this.emit();
  }
  continueInWorktree(viewId = SIDEBAR_VIEW_ID, copyEdits = false): Promise<void> {
    return this.enqueue(async () => {
      if (!this.worktrees) throw new Error("Worktree support is unavailable.");
      const view = this.requireView(viewId), id = view.activeThreadId;
      if (!id) throw new Error("Open a conversation first.");
      const thread = this.requireThread(id);
      this.assertLocalThread(id, "Checkout actions");
      if (thread.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider") throw new Error("This subagent conversation is controlled by its provider. Continue from its parent conversation.");
      if (thread.worktreePath || thread.activeRunId || thread.archivedAt || this.acceptedMessages.has(id) || view.sending) throw new Error("Only an idle conversation in the main checkout can continue in a new worktree.");
      const root = this.workspaceForThread(id)!;
      const changes = await worktreeChanges({ projectRoot: root, path: root, baseRef: "HEAD" });
      const handoff: WorktreeHandoff = { copyEdits, baseRef: changes.baseRef, files: changes.files.map(f => f.path) };
      view.sending = true; this.emit();
      try {
        await this.worktrees.prepare(thread.projectId, id, { type: "new", baseRef: changes.baseRef, startFromOrigin: false },
          (path, branch) => this.bindContinuedThread(id, path, branch, handoff), { handoff });
      } finally { view.sending = false; this.emit(); }
    });
  }
  private async sendParallelWorktrees(firstId: string, choice: WorktreeChoice, models: ReadonlyArray<ModelSelection>, text: string, attachments: ReadonlyArray<ChatAttachment>, context: unknown, viewId: string, draftKey: string) {
    const initial = this.requireThread(firstId), view = this.requireView(viewId), ids = [firstId], group = { groupId: randomUUID(), title: deriveThreadTitleSeed({ text, attachments }) };
    const sourceDraft = this.composerDrafts.owned(this.draftScope(), draftKey, viewId);
    const pendingDraft = sourceDraft?.draft ?? { text, contexts: [] };
    const titles = new Map<string, string>();
    try {
      for (let i = 1; i < models.length; i++) {
        const id = randomUUID(), title = `${group.title} · ${i + 1}`;
        ids.push(id); titles.set(id, title); this.emptyThreads.add(id);
        await this.client.dispatch({ type: "thread.create", commandId: randomUUID(), threadId: id, projectId: initial.projectId,
          createdBy: "user", creationSource: "web", title, modelSelection: models[i],
          runtimeMode: this.compatibleRuntimeMode(models[i]!, initial.runtimeMode), interactionMode: initial.interactionMode, branch: null, worktreePath: null });
      }
      this.shell = await this.client.snapshotShell();
    } catch (cause) {
      // Nothing has been prepared or sent yet. Re-read even after a lost create response
      // and remove only our still-untouched siblings, before claiming any draft leases.
      this.shell = await this.client.snapshotShell().catch(() => this.shell);
      for (const id of ids.slice(1)) await this.cleanupEmptyThread(id, titles.get(id)!).catch(() => undefined);
      throw cause;
    }
    let results: PromiseSettledResult<void>[];
    try {
      for (const id of ids) {
        if (id === firstId && draftKey === firstId) continue;
        const owner = id === firstId ? viewId : `worktree-run:${id}`, draft = this.composerDrafts.claim(this.draftScope(), id, owner);
        this.composerDrafts.save(draft, structuredClone(pendingDraft), sourceDraft?.selection);
        for (const file of draft.draft.attachments ?? []) if (file.attachment) {
          this.composerDrafts.copyAttachmentFile(draft, file.key, file.attachment.id);
          this.uploads.get(file.attachment.id)?.owners.add(`draft:${draft.id}`);
        }
      }
      this.composerDrafts.flush();
      results = await Promise.allSettled(ids.map(async (id, i) => {
        await this.applyModelSelection(id, models[i], viewId);
        const { runs: _runs, ...single } = choice;
        await this.prepareThreadWorkspace(id, { ...single, ...(choice.branch ? { branch: `${choice.branch}-${i + 1}` } : {}) }, group);
        const t = this.requireThread(id), instructions = t.worktreePath ? await this.worktrees?.environmentInstructions(t.projectId, t.worktreePath) : undefined;
        const messageId = randomUUID();
        if (t.worktreePath) await this.client.captureTurnBaseline(t.worktreePath, id, messageId).catch(() => undefined);
        await this.client.dispatch({ type: "message.dispatch", commandId: randomUUID(), threadId: id, createdBy: "user", creationSource: "web", messageId,
          text: instructions ? `${text}\n\n<worktree_environment>\n${instructions}\n</worktree_environment>` : text, attachments, ...(context ? { context } : {}), titleSeed: deriveThreadTitleSeed({ text, attachments }), dispatchMode: { type: "start_immediately" } });
        this.emptyThreads.delete(id); this.acceptedMessages.set(id, { messageId, startedAt: new Date().toISOString() });
        for (const attachment of attachments) { const upload = this.uploads.get(attachment.id); if (upload) upload.sent = true; }
        if (id !== firstId || draftKey !== firstId) {
          const owner = id === firstId ? viewId : `worktree-run:${id}`;
          await this.completeSentDraft(attachments.map(a => a.id), id, owner, this.composerDrafts.owned(this.draftScope(), id, owner));
        }
      }));
    } finally {
      for (const id of ids.slice(1)) this.composerDrafts.release(`worktree-run:${id}`);
    }
    const failed = results.flatMap((r, i) => r.status === "rejected" ? [`Run ${i + 1}: ${describeError(r.reason)}`] : []);
    if (failed.length) this.notice = `${failed.join("; ")}. Successful runs were not repeated. Retry preparation in the failed checkout, then send its prompt.`;
    await this.followStarted(view, viewId, firstId); this.emit();
    if (results[0]?.status === "rejected") throw new Error(this.notice);
  }
  referenceForView(reference: FileReference, viewId: string): FileReference {
    if (attachedFile(reference.uri) !== null) return reference;
    const root = this.remoteReferenceRoot(viewId) ?? this.referenceRoot(viewId);
    const label = root ? relative(root, reference.path).replaceAll("\\", "/") : reference.path;
    return { ...reference, label: !root || label === ".." || label.startsWith("../") || isAbsolute(label) ? reference.path : label || basename(reference.path) };
  }
  /**
   * For a conversation on another machine, local editor files are written as paths inside this computer's copy of the
   * repository, which name the same files in that machine's copy.
   */
  private remoteReferenceRoot(viewId: string): string | undefined {
    const view = this.requireView(viewId), thread = this.findThread(view.activeThreadId);
    if (!(thread ? this.remoteThread(thread.id) : this.draftMachine(view))) return undefined;
    const project = this.visibleProjects().find((item) => item.id === (thread?.projectId ?? this.conversationDraft(view).projectId));
    return project ? this.repositoryRoot(project) ?? undefined : undefined;
  }
  private referenceRoot(viewId: string): string | null {
    const view = this.requireView(viewId), thread = this.findThread(view.activeThreadId);
    if (thread && thread.itemCount > 0) return this.workspaceForThread(thread.id);
    const draft = this.conversationDraft(view);
    const choice = view.workspaceChoice ?? draft.workspace;
    if (choice?.type === "new" || choice?.type === "pr" || choice?.type === "branch") return null;
    if (choice?.type === "existing") return choice.path ?? null;
    return this.visibleProjects().find(p => p.id === (thread?.projectId ?? draft.projectId))?.workspaceRoot ?? draft.workspaceRoot;
  }
  setModel(id: string | undefined, input: unknown, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(() => this.applyModelSelection(id, input, viewId));
  }
  private async applyModelSelection(id: string | undefined, input: unknown, viewId: string): Promise<void> {
      const view = this.requireView(viewId);
      const selection = Schema.decodeUnknownSync(ModelSelectionSchema)(input);
      const config = id === undefined ? this.draftConfig(view) : this.configForThread(id);
      const provider = config?.providers.find((item) => item.instanceId === selection.instanceId);
      if (provider && !isManagedDriverAllowed(config?.managedPolicy, provider.driver)) throw new Error(managedPolicyDeniedMessage(config!.managedPolicy!.organization, `${provider.driver} providers`));
      if (!provider?.enabled || !provider.installed || provider.availability === "unavailable" || !provider.models.some((model) => model.slug === selection.model)) throw new Error("This model is unavailable.");
      if (id === undefined) {
        view.draftModelSelection = selection;
        view.draftRuntimeMode = this.compatibleRuntimeMode(selection, view.draftRuntimeMode, config);
        this.emit(); return;
      }
      const thread = this.requireThread(id);
      await this.client.dispatch({ type: "thread.model-selection.set", commandId: randomUUID(), threadId: id, modelSelection: selection });
  }
  setModelOption(id: string | undefined, optionId: string, value: unknown, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId);
      const selection = id === undefined ? this.conversationDraft(view).modelSelection : this.requireThread(id).modelSelection;
      if (!selection) throw new Error("Choose a model first.");
      const model = (id === undefined ? this.draftConfig(view) : this.configForThread(id))?.providers.find((provider) => provider.instanceId === selection.instanceId)?.models.find((model) => model.slug === selection.model);
      const descriptor = model?.capabilities?.optionDescriptors?.find((option) => option.id === optionId);
      if (!descriptor || (descriptor.type === "boolean" ? typeof value !== "boolean" : typeof value !== "string" || !descriptor.options.some((option) => option.id === value))) throw new Error("This model does not support that option value.");
      if (descriptor.type === "select" && typeof value === "string" && descriptor.promptInjectedValues?.includes(value)) throw new Error("This effort is controlled by the message text.");
      const options = [...(selection.options ?? []).filter((option) => option.id !== optionId), { id: optionId, value: value as string | boolean }];
      await this.applyModelSelection(id, { ...selection, options }, viewId);
    });
  }
  private sharedModelPreferencesEnabled(config: HostTransport["config"]): boolean {
    return forkFeatureEnabled("sharedModelPreferences", this.options.forkFeaturesEnabled?.() === true, config?.environment?.serverVersion);
  }
  private modelPreferenceContext(viewId: string) {
    const view = this.requireView(viewId), thread = this.findThread(view.activeThreadId);
    const environmentId = thread ? this.remoteThread(thread.id)?.environmentId : this.draftMachine(view);
    const config = thread ? this.configForThread(thread.id) : this.draftConfig(view);
    const shared = this.sharedModelPreferencesEnabled(config);
    return { environmentId, config, shared, preferences: this.modelPreferences(config) };
  }
  private readonly sharedPreferences = new WeakMap<ServerSettings, ModelPickerPreferences>();
  private modelPreferences(config: HostTransport["config"]): ModelPickerPreferences {
    const settings = config?.settings;
    if (settings && this.sharedModelPreferencesEnabled(config)) {
      const cached = this.sharedPreferences.get(settings);
      if (cached) return cached;
      const preferences = resolveModelPreferences(settings);
      const result = { favoriteModels: preferences.favorites.map(({ provider, model }) => ({ instanceId: provider, model })), providerModelPreferences: preferences.providerModelPreferences };
      this.sharedPreferences.set(settings, result);
      return result;
    }
    return this.options.modelPreferences?.() ?? { favoriteModels: this.options.favoriteModels?.() ?? [], providerModelPreferences: {} };
  }
  private async saveSharedModelPreferences(context: ReturnType<HostState["modelPreferenceContext"]>, patch: ServerSettingsPatch) {
    const { environmentId: sourceId, config: source } = context;
    if (!source?.settings) throw new Error("T3 has not sent its settings yet.");
    const drivers = new Map(source.providers.map(provider => [provider.instanceId, provider.driver]));
    // A removal counts as soon as its mark is here, before the list of the user's machines follows.
    const removed = (id: string) => isRemovedMachine(this.client.config?.settings?.everywhere ?? {}, id);
    // Only the user's own machines share their lists; the local server knows which ones are.
    const sharesLists = (id: string | undefined, config: HostTransport["config"]) => config?.environment?.capabilities?.everywhereSettings === true
      && (id === undefined || !removed(id) && this.client.config?.settings?.ownMachines?.some(own => own === id) === true);
    const others = [
      ...(sourceId && this.client.connected ? [{ id: undefined, label: this.client.config?.environment?.label ?? "This machine", config: this.client.config }] : []),
      ...(this.client.remoteStatuses?.() ?? []).filter(entry => entry.enabled && entry.state === "connected" && entry.environmentId !== sourceId && !removed(entry.environmentId))
        .map(entry => ({ id: entry.environmentId, label: entry.label, config: this.client.configForEnvironment?.(entry.environmentId) ?? null })),
    ].filter(entry => entry.config?.settings && this.sharedModelPreferencesEnabled(entry.config));
    const patchFor = (config: HostTransport["config"]) => filterModelPreferencesPatch(patch, instanceId => config!.providers.some(provider => provider.instanceId === instanceId && provider.driver === drivers.get(instanceId)));
    const own = [{ id: sourceId, config: source }, ...others].filter(({ id, config }) => sharesLists(id, config));
    const known = own.map(({ config }) => config!.settings!.everywhere ?? {}), now = Date.now();
    const changeOn = (config: HostTransport["config"], patch: ServerSettingsPatch) => config?.settings && config.environment ? modelListChange(config.settings, config.environment.environmentId, patch, now, known) : null;
    // The shared lists change as the conversation's machine sees them. Where that is somebody else's, they change as one of the user's
    // machines that follows them does; if all keep their own, only the conversation's machine changes, as in T3 Code.
    const fromOwn = own.some(({ id }) => id === sourceId);
    const changes = fromOwn ? [changeOn(source, patch)] : own.flatMap(({ config }) => { const there = patchFor(config); return Object.keys(there).length ? [changeOn(config, there)] : []; });
    const change = changes.find(entry => entry?.type === "everywhere") ?? changes.find(entry => entry?.type === "machine");
    const targets: Array<{ readonly id: string | undefined; readonly label: string; readonly patch: ServerSettingsPatch }> = [
      { id: sourceId, label: source.environment?.label ?? "This machine", patch: fromOwn && change?.type === "everywhere" ? { everywhere: change.entries } : patch },
    ];
    for (const target of fromOwn && change?.type === "machine" ? [] : others) {
      if (change && sharesLists(target.id, target.config)) {
        if (change.type === "everywhere") targets.push({ id: target.id, label: target.label, patch: { everywhere: change.entries } });
        continue;
      }
      let targetPatch = patchFor(target.config);
      if (!Object.keys(targetPatch).length) continue;
      const order = targetPatch.setProviderModelOrder;
      const current = order && getProviderModelPreference(target.config!.settings!.providerModelPreferences ?? {}, order.provider)?.modelOrder;
      if (order && current) targetPatch = { ...targetPatch, setProviderModelOrder: { ...order, modelOrder: mergeModelOrder(current, order.modelOrder) } };
      targets.push({ id: target.id, label: target.label, patch: targetPatch });
    }
    const outcomes = await Promise.allSettled(targets.map(async target => {
      const transport = target.id ? this.client.environmentCalls?.(target.id) : this.client;
      if (!transport?.updateSettings) throw new Error("Settings are unavailable for this environment.");
      await transport.updateSettings(target.patch);
    }));
    this.emit();
    const failures = outcomes.flatMap((outcome, index) => outcome.status === "rejected" ? [`${targets[index]!.label}: ${describeError(outcome.reason)}`] : []);
    if (failures.length) throw new Error(`Could not save model preferences on ${failures.join("; ")}`);
  }
  toggleFavoriteModel(instanceId: string, model: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const context = this.modelPreferenceContext(viewId);
      const { preferences } = context, favorites = preferences.favoriteModels;
      const exists = favorites.some((favorite) => favorite.instanceId === instanceId && favorite.model === model);
      const config = context.shared ? context.config : this.client.config;
      if (!exists && !config?.providers.some((provider) => provider.instanceId === instanceId && provider.models.some((entry) => entry.slug === model))) throw new Error("Model not found.");
      if (context.shared) {
        await this.saveSharedModelPreferences(context, { setModelFavorites: [{ provider: ProviderInstanceId.make(instanceId), model, favorite: !exists }] });
        return;
      }
      const next = exists ? favorites.filter((favorite) => favorite.instanceId !== instanceId || favorite.model !== model) : [...favorites, { instanceId, model }];
      if (this.options.saveModelPreferences) await this.options.saveModelPreferences({ ...preferences, favoriteModels: next });
      else if (this.options.saveFavoriteModels) await this.options.saveFavoriteModels(next);
      else throw new Error("Model favorites are unavailable.");
      this.emit();
    });
  }
  private async saveModelPreferences(preferences: ModelPickerPreferences): Promise<void> {
    if (!this.options.saveModelPreferences) throw new Error("Model preferences are unavailable.");
    await this.options.saveModelPreferences(preferences);
    this.emit();
  }
  setModelVisibility(instanceId: string, model: string, visible: unknown, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      if (typeof visible !== "boolean") throw new Error("Invalid model visibility.");
      const context = this.modelPreferenceContext(viewId);
      const provider = (context.shared ? context.config : this.client.config)?.providers.find((provider) => provider.instanceId === instanceId);
      if (!provider?.models.some((entry) => entry.slug === model)) throw new Error("Model not found.");
      if (context.shared) {
        await this.saveSharedModelPreferences(context, { setModelsHidden: [{ provider: provider.instanceId, model, hidden: !visible }] });
        return;
      }
      const current = context.preferences;
      const previous = getProviderModelPreference(current.providerModelPreferences, instanceId) ?? defaultProviderModelPreference(provider);
      const hiddenModels = previous.hiddenModels.filter((slug) => slug !== model);
      if (!visible) hiddenModels.push(model);
      await this.saveModelPreferences({ ...current, providerModelPreferences: { ...current.providerModelPreferences,
        [instanceId]: { ...previous, hiddenModels } } });
    });
  }
  private async saveModelOrder(context: ReturnType<HostState["modelPreferenceContext"]>, provider: ProviderInstanceId, previous: ReturnType<typeof defaultProviderModelPreference>, order: string[]) {
    if (context.shared) {
      await this.saveSharedModelPreferences(context, { setProviderModelOrder: { provider, modelOrder: order } });
    } else {
      await this.saveModelPreferences({ ...context.preferences, providerModelPreferences: { ...context.preferences.providerModelPreferences,
        [provider]: { ...previous, modelOrder: order } } });
    }
  }
  moveModel(instanceId: string, model: string, direction: unknown, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      if (direction !== "up" && direction !== "down") throw new Error("Invalid model direction.");
      const context = this.modelPreferenceContext(viewId);
      const provider = (context.shared ? context.config : this.client.config)?.providers.find((provider) => provider.instanceId === instanceId);
      if (!provider?.models.some((entry) => entry.slug === model)) throw new Error("Model not found.");
      const previous = getProviderModelPreference(context.preferences.providerModelPreferences, instanceId) ?? defaultProviderModelPreference(provider);
      const order = orderedProviderModels(provider, previous).map((entry) => entry.slug);
      const from = order.indexOf(model), to = from + (direction === "up" ? -1 : 1);
      if (to < 0 || to >= order.length) return;
      [order[from], order[to]] = [order[to]!, order[from]!];
      await this.saveModelOrder(context, provider.instanceId, previous, [...order, ...previous.modelOrder.filter((slug) => !order.includes(slug))]);
    });
  }
  reorderModel(instanceId: string, model: string, before: unknown, expectedOrder: unknown, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const context = this.modelPreferenceContext(viewId);
      const provider = (context.shared ? context.config : this.client.config)?.providers.find((entry) => entry.instanceId === instanceId);
      if (!provider?.models.some((entry) => entry.slug === model)) throw new Error("Model not found.");
      const previous = getProviderModelPreference(context.preferences.providerModelPreferences, instanceId) ?? defaultProviderModelPreference(provider);
      const order = orderedProviderModels(provider, previous).map((entry) => entry.slug);
      if (!Array.isArray(expectedOrder) || JSON.stringify(expectedOrder) !== JSON.stringify(order)) throw new Error("Model order changed. Try the move again.");
      if (before !== null && (typeof before !== "string" || !order.includes(before))) throw new Error("Invalid model destination.");
      if (before === model) return;
      const next = order.filter((slug) => slug !== model);
      next.splice(before === null ? next.length : next.indexOf(before as string), 0, model);
      if (next.every((slug, index) => slug === order[index])) return;
      await this.saveModelOrder(context, provider.instanceId, previous, [...next, ...previous.modelOrder.filter((slug) => !order.includes(slug))]);
    });
  }
  setModes(id: string | undefined, input: { runtimeMode?: unknown; interactionMode?: unknown }, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      const view = this.requireView(viewId);
      if (id === undefined) {
        const draft = this.conversationDraft(view);
        const mode = input.runtimeMode === undefined ? draft.runtimeMode : Schema.decodeUnknownSync(RuntimeMode)(input.runtimeMode);
        const interaction = input.interactionMode === undefined ? draft.interactionMode : Schema.decodeUnknownSync(ProviderInteractionMode)(input.interactionMode);
        const denial = managedRuntimeModeDenial(this.draftConfig(view)?.managedPolicy, mode); if (denial) throw new Error(denial);
        if (this.compatibleRuntimeMode(draft.modelSelection, mode, this.draftConfig(view)) !== mode) throw new Error("This provider does not support that permission mode.");
        view.draftRuntimeMode = mode; view.draftInteractionMode = interaction; this.emit(); return;
      }
      const thread = this.requireThread(id);
      if (input.runtimeMode !== undefined) {
        const mode = Schema.decodeUnknownSync(RuntimeMode)(input.runtimeMode);
        const denial = managedRuntimeModeDenial(this.configForThread(id)?.managedPolicy, mode); if (denial) throw new Error(denial);
        const supported = this.configForThread(id)?.providers.find((provider) => provider.instanceId === thread.modelSelection.instanceId)?.supportedRuntimeModes;
        if (supported && !supported.includes(mode)) throw new Error("This provider does not support that permission mode.");
        await this.client.dispatch({ type: "thread.runtime-mode.set", commandId: randomUUID(), threadId: id, runtimeMode: mode });
      }
      if (input.interactionMode !== undefined) await this.client.dispatch({ type: "thread.interaction-mode.set", commandId: randomUUID(), threadId: id,
        interactionMode: Schema.decodeUnknownSync(ProviderInteractionMode)(input.interactionMode) });
    });
  }
  private get stopsNeedSecondClick(): boolean { return this.forkOn && this.client.config?.settings?.everywhere?.["client.stopNeedsSecondClick"]?.value !== false; }
  /**
   * What a Stop would end now, each part by every name it can have, so that an accepted message is known again once it has a run. The whole
   * tree counts, not only what a window shows. `stopped` is a conversation that is stopped itself; `read` are conversations fetched for this.
   */
  private stopWork(id: string, scope: StopScope, read: ReadonlyMap<string, OrchestrationV2ThreadProjection>, stopped = id): string[][] {
    const work: string[][] = [], under = new Set(stopped === id ? [] : [stopped]);
    const known = (at: string) => [this.boundThread(at)?.projection, read.get(at)].filter(projection => projection != null);
    const add = (agent: OrchestrationV2ThreadProjection["subagents"][number]) => {
      if (statusIsWorking(agent.status)) work.push([`agent:${agent.id}:${agent.runId}`]);
      const child = agent.remoteChild?.threadId ?? agent.childThreadId; if (child) under.add(child);
    };
    if (scope.subagentId === undefined) under.add(id); else for (const { subagents } of known(id)) for (const agent of subagents) if (agent.id === scope.subagentId) add(agent);
    // A set goes on with what is added on the way, so helpers of helpers come too.
    for (const at of under) {
      const thread = this.allThreads().find(entry => entry.id === at), accepted = this.acceptedMessages.get(at), projections = known(at);
      const runs = projections.flatMap(({ runs }) => runs), active = new Set<string | null | undefined>([thread?.activeRunId, ...projections.map(projection => deriveThreadQueueWorkflowState(projection).activeRun?.id)]);
      const ownTurn = scope.subagentId === undefined && !scope.everything && this.stopKeepsHelpers(id);
      // Without a run it can still work, as while it waits for its tasks: that belongs to its last run.
      if (!ownTurn && ![...active].some(Boolean) && thread && threadIsWorking({ status: thread.status, activityRunStatus: thread.activityRunStatus ?? null })) active.add(thread.latestRunId ?? at);
      for (const run of active) if (run) work.push([`run:${run}`, ...runs.filter(entry => entry.id === run).map(entry => `message:${entry.userMessageId}`)]);
      if (accepted) work.push([`message:${accepted.messageId}`]);
      if (ownTurn) break;
      for (const { taskId } of thread?.pendingBackgroundTasks ?? []) work.push([`task:${at}:${taskId}`]);
      for (const { subagents } of projections) subagents.forEach(add);
      for (const { id: child, lineage, delegatedFrom } of this.allThreads())
        if (delegatedFrom?.threadId === at || lineage.parentThreadId === at && lineage.relationshipToParent === "subagent" && lineage.sideChat !== true) under.add(child);
    }
    return work;
  }
  private readonly namedStops = new Map<string, { readonly target: string; readonly work: ReadonlySet<string>; readonly at: number }>();
  /** The first click of a Stop: what it would end now gets a name, and the second click ends that and nothing else. */
  async nameStop(id: string, scope: StopScope): Promise<string> {
    this.requireThread(id);
    const read = await this.readForStop(id), name = randomUUID(), now = Date.now();
    for (const [old, { at }] of this.namedStops) if (now - at > NAMED_STOP_MS) this.namedStops.delete(old);
    this.namedStops.set(name, { target: stopTargetKey(id, scope), work: new Set(this.stopWork(id, scope, read).flat()), at: now });
    return name;
  }
  private async readForStop(id: string) { return new Map(this.boundThread(id)?.projection ? [] : [[id, await this.client.getThreadProjection(id)]]); }
  /**
   * The only way to send what stops an agent. With a name it looks again right before each command, and refuses when anything is there that
   * was not at the first click. `name` is null for one click, which is refused where a second one is asked for. One gap is left: thread.stop
   * cannot say which run it means, so one that starts after this look and before the server's answer is stopped too.
   */
  private stopSender(id: string, scope: StopScope, name: string | null): (command: { readonly type: string; readonly threadId: string; readonly [field: string]: unknown }) => Promise<void> {
    const named = name === null ? undefined : this.namedStops.get(name); if (name !== null) this.namedStops.delete(name);
    if (name === null && !this.stopsNeedSecondClick) return command => this.client.dispatch(command);
    if (!named || named.target !== stopTargetKey(id, scope) || Date.now() - named.at > NAMED_STOP_MS) throw new Error("Stop needs two clicks. Click Stop again.");
    return async command => {
      const read = await this.readForStop(id), somethingNew = () => this.stopWork(id, scope, read, command.threadId).some(names => !names.some(entry => named.work.has(entry)));
      // Only the conversation says that a run is the one of a message that was named without it.
      if (somethingNew()) for (const [at, { messageId }] of this.acceptedMessages) if (named.work.has(`message:${messageId}`)) read.set(at, await this.client.getThreadProjection(at));
      if (somethingNew()) throw new Error("Something new started. Click Stop again to stop it too.");
      return this.client.dispatch(command);
    };
  }
  /** The agent's own turn, or with `everything` also its helpers and commands. */
  async interrupt(id: string, everything: boolean, name: string | null): Promise<void> {
    const send = this.stopSender(id, { everything }, name);
    return this.enqueue(async () => {
      this.requireThread(id);
      // thread.stop only holds a run that is still queued, so a just-sent message is cancelled instead.
      const accepted = this.acceptedMessages.get(id);
      if (accepted) {
        // If the run cannot be read, or starts before the cancel lands, Stop falls back to thread.stop.
        const cancelled = await (async () => {
          const run = (await this.client.getThreadProjection(id)).runs.find(run => run.userMessageId === accepted.messageId);
          if (run?.status !== "queued") return false;
          await send({ type: "queued-run.cancel", commandId: randomUUID(), threadId: id, runId: run.id });
          return true;
        })().catch(() => false);
        if (cancelled) { this.acceptedMessages.delete(id); this.emit(); return; }
      }
      // Thread-wide Stop includes work omitted from paginated history and delegated tasks.
      await send({ type: "thread.stop", commandId: randomUUID(), threadId: id, ...(!everything && this.stopKeepsHelpers(id) ? { keepHelpers: true } : {}) });
    });
  }
  private forceStopRun(id: string) {
    const projection = this.boundThread(id)?.projection;
    const stop = projection ? presentRunStop(projection) : null;
    return stop?.state === "unresponsive" && (!stop.background || !!this.findThread(id)?.pendingBackgroundTasks?.length)
      && this.supports(id, "threadForceStop") ? stop : null;
  }
  forceStop(id: string, runId: string): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(id);
      const stop = this.forceStopRun(id);
      if (!stop || stop.runId !== runId) throw new Error("This agent is no longer waiting for Force stop.");
      await this.client.forceStopThread({ threadId: id, runId });
    });
  }
  /**
   * The detail of an approval held by a visible descendant, read on demand.
   *
   * Deliberately not carried on every snapshot: it needs that conversation's projection, and the
   * parent does not subscribe to it. The card uses this so the reader sees the command or change
   * being approved instead of only its conversation's title.
   */
  async childRequestDetail(threadId: string, requestId: string, viewId = SIDEBAR_VIEW_ID): Promise<{ requestKind: string; detail?: string; reason?: string }> {
    this.requireThread(threadId);
    const answerable = this.childApprovalRows(this.requireView(viewId).activeThreadId).some((row) => row.threadId === threadId && row.requestId === requestId);
    if (!answerable) throw new Error("This request does not belong to a delegated conversation here.");
    const projection = this.boundThread(threadId)?.projection ?? await this.client.getThreadProjection(threadId);
    const approval = derivePendingThreadRequests(projection).approvals.find((entry) => entry.requestId === requestId);
    if (!approval) throw new Error("This request is no longer pending.");
    return { requestKind: approval.requestKind,
      ...(approval.detail === undefined ? {} : { detail: approval.detail }),
      ...(approval.reason === undefined ? {} : { reason: approval.reason }) };
  }
  /**
   * Approvals held by a visible descendant of `activeThreadId`, read from the shell so no child
   * subscription is needed. A question stays with the child, which is where its answer panel lives.
   *
   * Kept separate from `snapshot()` so the authority checks below can reuse it: building a whole
   * snapshot to answer one card's question is the per-emit cost this client is trying to avoid.
   */
  private childApprovalRows(activeThreadId: string | undefined): ChildRequestSummary[] {
    if (!activeThreadId) return [];
    const rows: ChildRequestSummary[] = [];
    const seen = new Set([activeThreadId]);
    const queue = [activeThreadId];
    const threads = this.visibleThreads();
    const byParent = this.memo("children", [threads], () => {
      const result = new Map<string, OrchestrationV2ThreadShell[]>();
      for (const thread of threads) {
        const parentId = thread.delegatedFrom?.threadId ?? thread.lineage.parentThreadId;
        if (parentId == null) continue;
        const siblings = result.get(parentId);
        if (siblings) siblings.push(thread); else result.set(parentId, [thread]);
      }
      return result;
    });
    while (queue.length) {
      for (const child of byParent.get(queue.shift()!) ?? []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id); queue.push(child.id);
        const request = child.pendingRuntimeRequest;
        // Mirror derivePendingThreadRequests: a question belongs to the child, and neither an auth
        // refresh nor a dynamic tool call is an approval the user accepts or declines.
        if (!request || request.kind === "user_input" || request.kind === "auth_refresh" || request.kind === "dynamic_tool_call") continue;
        rows.push({ threadId: child.id, title: child.title || "Untitled", requestId: request.id, kind: request.kind,
          createdAt: request.createdAt ? DateTime.formatIso(request.createdAt) : null });
      }
    }
    return rows;
  }
  respondToRequest(input: RequestResponse, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(input.threadId);
      const subscribed = this.boundThread(input.threadId)?.projection;
      // A child's approval can be answered from its parent (T3 0.1.7), where the child has no
      // subscription of its own. That on-demand read is deliberately narrower than the subscribed
      // path: only an approval, only accept/decline, and only on a conversation the reader can
      // actually see as a descendant. Anything else keeps requiring the conversation's own tab,
      // so a forged or compromised renderer cannot answer arbitrary requests across the workspace.
      if (!subscribed) {
        const answerable = this.childApprovalRows(this.requireView(viewId).activeThreadId).some((row) => row.threadId === input.threadId && row.requestId === input.requestId);
        if (!answerable) throw new Error("Open this conversation to respond to its request.");
        if (input.decision !== "accept" && input.decision !== "decline") throw new Error("A delegated request can only be approved or declined from its parent.");
      }
      const state = subscribed ?? await this.client.getThreadProjection(input.threadId).catch(() => null);
      const request = state?.runtimeRequests.find((request) => request.id === input.requestId && request.status === "pending");
      if (!request) throw new Error("This request is no longer pending.");
      if (request.responseCapability.type === "not_resumable") throw new Error("The provider process has ended. Restart the turn to respond.");
      const send = (response: object) => this.client.dispatch({ type: "runtime-request.respond", commandId: randomUUID(), threadId: input.threadId, requestId: input.requestId, ...response });
      if (input.decision !== undefined) {
        await send({ decision: Schema.decodeUnknownSync(ProviderApprovalDecision)(input.decision),
          ...(input.decision === "decline" && request.responseCapability.type === "live" && request.responseCapability.supportsFeedback && input.feedback?.trim() ? { feedback: input.feedback.trim() } : {}) });
      } else await send({ answers: input.answers ?? {} });
    });
  }
  /** The machine that has the chat, never a guess: while none is known, nothing goes anywhere. */
  private answerMachine(threadId: string): string | undefined {
    return this.remoteThread(threadId)?.environmentId ?? (this.client.ownsThread?.(threadId) ?? this.allThreads().some(({ id }) => id === threadId) ? this.server?.descriptor.environmentId : undefined);
  }
  private isBound(id: string, state: ThreadState): boolean { const machine = this.answerMachine(id); return machine === undefined || machine === state.machine; }
  /** A chat's data, unless it came from another machine than the one that has the chat now. */
  private boundThread(id: string): ThreadState | undefined { const state = this.threads.get(id); return state && this.isBound(id, state) ? state : undefined; }
  private answering(viewId: string, retained?: Answering): { readonly answering?: Answering } {
    const threadId = this.views.get(viewId)?.activeThreadId, machine = this.recovery ? retained?.machine : threadId && this.answerMachine(threadId);
    if (!threadId || !machine) return {};
    const projection = this.boundThread(threadId)?.projection;
    if (!projection && !this.recovery) return {};
    let held = this.held.ofThread(machine, threadId);
    if (projection && Object.keys(held).length) {
      const answered = new Set([...projection.runtimeRequests.flatMap(({ id, answers }) => answers === undefined ? [] : [firstRequestId(id)]),
        ...projection.turnItems.flatMap((item) => item.type === "user_input_request" && (item.status === "completed" || item.questionAnswer !== undefined) ? [firstRequestId(item.requestId)] : [])].filter((id) => id in held));
      if (answered.size) { this.held.remove(...[...answered].map((requestId) => ({ machine, threadId, requestId }))); held = this.held.ofThread(machine, threadId); }
    }
    if (!this.forkOn) held = Object.fromEntries(Object.entries(held).filter(([requestId]) => this.held.has({ machine, threadId, requestId })));
    if (!this.forkOn && !Object.keys(held).length) return {};
    const { questionAttachments, attachmentUploads, questionReopen } = this.recovery ? {} : this.configForThread(threadId)?.environment?.capabilities ?? {};
    return { answering: { ...(retained ?? { machine, ...(questionAttachments && attachmentUploads ? { files: true as const } : {}), ...(questionReopen ? { reopen: true as const } : {}) }), held } };
  }
  /** Only the chat a view shows, on the machine its card shows. */
  private answerRef(viewId: string, ref: AnswerRef): AnswerRef {
    if (this.requireView(viewId).activeThreadId !== ref.threadId || (this.recovery ? this.recovery.views.get(viewId)?.answering?.machine : this.boundThread(ref.threadId)?.projection && this.answerMachine(ref.threadId)) !== ref.machine)
      throw new Error("This chat is not open here on that machine any more. Nothing was sent or changed.");
    if (!this.forkOn && !this.held.has(ref)) throw new Error("Turn on Fork Features first.");
    return ref;
  }
  /** An unknown version counts as an older one: a label is readable everywhere. */
  private stopKeepsHelpers(threadId: string | null | undefined): boolean { return !!threadId && forkFeatureEnabled("stopKeepsHelpers", this.forkOn, this.configForThread(threadId)?.environment?.serverVersion); }
  private answersByLabel(threadId: string): boolean { return !forkFeatureEnabled("answersWithWords", true, this.configForThread(threadId)?.environment?.serverVersion); }
  editAnswer(viewId: string, ref: AnswerRef, revision: number, input: unknown): number {
    const edit = parseAnswerEdit(input);
    if (edit.type === "add") attachmentUploadInput(edit.file.name, edit.file.type, Buffer.byteLength(edit.base64, "base64"));
    return this.held.edit(this.answerRef(viewId, ref), revision, edit);
  }
  answerFile(viewId: string, ref: AnswerRef, key: string): string { return Buffer.from(this.held.bytes(this.answerRef(viewId, ref), key)).toString("base64"); }
  private readonly questionWindows = new Set<string>();
  /** True once for each question, whichever view of this VS Code window asks. */
  firstQuestionWindow({ machine, threadId, requestId }: AnswerRef): boolean {
    const own = JSON.stringify([machine, threadId, firstRequestId(requestId)]); if (this.questionWindows.has(own)) return false;
    this.questionWindows.add(own); return true;
  }
  /** Undefined until the chat is loaded. */
  isQuestionOpen(threadId: string, requestId: string): boolean | undefined {
    const bound = this.boundThread(threadId); if (!bound?.projection || bound.loading) return undefined;
    return derivePendingThreadRequests(bound.projection).userInputs.some((request) => firstRequestId(request.requestId) === firstRequestId(requestId));
  }
  deleteAnswer(viewId: string, ref: AnswerRef): void { this.held.remove(this.answerRef(viewId, ref)); }
  /** Not in the queue of the window's other actions: an upload can take long. `side`: `/side` in that question, which starts a side chat with its text. */
  async submitAnswer(viewId: string, ref: AnswerRef, revision: number, side?: string): Promise<string | void> {
    this.answerRef(viewId, ref);
    const { machine, threadId, requestId } = ref, on = this.forkOn;
    const questions = () => { const projection = this.boundThread(threadId)?.projection; return projection && derivePendingThreadRequests(projection).userInputs.find((request) => request.requestId === requestId)?.questions; };
    const still = () => {
      if (this.forkOn !== on) throw new AnswerRefused("Fork Features were switched meanwhile. Look at your answer, then send it again.");
      if (!this.client.connected || this.answerMachine(threadId) !== machine || this.boundThread(threadId)?.machine !== machine || this.remoteTarget(machine) && !this.machineConnected(machine)) throw new AnswerRefused("The machine of this chat is not connected. Your answer is kept.");
      if (!questions()) throw new AnswerRefused("This question is no longer open. Your answer is kept.");
    };
    if (this.held.ofThread(machine, threadId)[firstRequestId(requestId)]?.files.length && this.configForThread(threadId)?.environment?.capabilities?.questionAttachments !== true) throw new Error("This T3 Code takes no files in answers. Remove them, or update it.");
    let created: string | void = undefined;
    await this.held.submit(ref, revision, still, async (held, files) => {
      if (side !== undefined) {
        const parent = this.requireThread(threadId), reason = this.sideChatReason(parent);
        if (reason) throw new AnswerRefused(reason);
        created = await this.sendMessage(held[side]?.customAnswer ?? "", threadId, viewId, "auto", [], [], [], [], still); return;
      }
      const asked = questions()!, seeds = seedUserInputDraftAnswers(asked, {}), limit = getProviderAttachmentLimitError(Object.values(files).flat()), kept = this.held.ofThread(machine, threadId)[firstRequestId(requestId)]?.files ?? [];
      if (limit) throw new AnswerRefused(limit);
      const answers = Object.fromEntries(asked.map((question) => {
        const answer = answerToSend(question, { ...(held[question.id] ?? seeds[question.id]), ...noteFiles(kept, question.id), ...(files[question.id] ? { attachmentCount: files[question.id]!.length } : {}) }, this.answersByLabel(threadId));
        if (answer === null && question.required !== false) throw new AnswerRefused("Answer every question first.");
        return [question.id, answer ?? ""];
      }));
      await this.client.dispatch({ type: "runtime-request.respond", commandId: randomUUID(), threadId, requestId, answers, ...(Object.keys(files).length ? { attachmentsByQuestionId: files } : {}) });
    }, side);
    return created;
  }
  /** The secret is passed straight to T3 and is never stored, logged or echoed in errors. */
  answerSecretRequest(input: SecretRequestAnswerParams): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(input.threadId);
      await this.client.answerSecretRequest(input);
    });
  }
  private readonly peerLists = new Map<string, Awaited<ReturnType<T3Client["listPeerLinks"]>>["links"]>();
  private readonly peerListErrors = new Set<string>();
  private readonly peerListCheckedAt = new Map<string, number>();
  private readonly peerListRequests = new Map<string, number>();
  private peerScope(threadId?: string) {
    const config = threadId && this.client.configForThread ? this.client.configForThread(threadId) : this.client.config;
    return { config, key: config?.environment?.environmentId ?? "local" };
  }
  private peerLinksSnapshot(threadId?: string): PeerLinksState {
    const { config, key } = this.peerScope(threadId), denial = peerLinksDenial(config);
    const links = denial ? [] : this.peerLists.get(key) ?? [];
    const remotes = this.client.remoteStatuses?.() ?? [];
    const pairedIds = new Set(remotes.map(remote => remote.environmentId));
    const machines = links.filter(link => link.status !== "expired").map(link => ({ environmentId: String(link.environmentId), label: link.label, urls: link.urls, linked: true, paired: pairedIds.has(link.environmentId) }));
    for (const remote of remotes) {
      if (remote.environmentId === key || machines.some(machine => machine.environmentId === remote.environmentId)) continue;
      const remoteConfig = this.client.configForEnvironment?.(remote.environmentId);
      machines.push({ environmentId: remote.environmentId, label: remote.label, urls: peerReachableUrls([...(remoteConfig?.directEndpoints ?? []).map(endpoint => endpoint.httpBaseUrl), remote.httpBaseUrl]), linked: false, paired: true });
    }
    // For remote conversations the local server is also a known machine.
    const primary = this.client.config?.environment;
    if (primary && primary.environmentId !== key && !machines.some(machine => machine.environmentId === primary.environmentId)) machines.push({ environmentId: primary.environmentId, label: primary.label, urls: peerReachableUrls(this.client.config?.directEndpoints?.map(endpoint => endpoint.httpBaseUrl) ?? []), linked: false, paired: true });
    return { environmentId: key, ...(denial ? { denial } : {}), loaded: !denial && this.peerLists.has(key), ...(this.peerListErrors.has(key) && !denial ? { error: "Could not load agent links." } : {}),
      links: links.map(link => ({ environmentId: link.environmentId, label: link.label, access: link.access, status: peerLinkHealth(link, DateTime.nowUnsafe()).kind, paired: pairedIds.has(link.environmentId) })), machines: denial ? [] : machines };
  }
  async refreshPeerLinksIfStale(): Promise<void> {
    if (this.phase !== "ready" || this.disposed) return;
    const { config, key } = this.peerScope();
    if (peerLinksDenial(config) || Date.now() - (this.peerListCheckedAt.get(key) ?? -Infinity) < PEER_LINK_REFRESH_MS) return;
    await this.refreshPeerLinks();
  }
  async refreshPeerLinks(threadId?: string): Promise<void> {
    if (threadId) this.requireThread(threadId);
    const { config, key } = this.peerScope(threadId), denial = peerLinksDenial(config);
    if (denial) { this.peerLists.delete(key); this.peerListCheckedAt.delete(key); this.emit(); return; }
    if (!this.client.listPeerLinks) throw new Error("Linked environments are unavailable.");
    this.peerListCheckedAt.set(key, Date.now());
    // Only the newest check may write: an older one finishing after a link change would restore stale links.
    const request = (this.peerListRequests.get(key) ?? 0) + 1;
    this.peerListRequests.set(key, request);
    try {
      const result = await this.client.listPeerLinks(threadId);
      if (this.peerListRequests.get(key) !== request) return;
      if (this.peerScope(threadId).key === key && !peerLinksDenial(this.peerScope(threadId).config)) { this.peerLists.set(key, result.links); this.peerListErrors.delete(key); }
    } catch {
      if (this.peerListRequests.get(key) !== request) return;
      this.peerListErrors.add(key);
      // A failed check is retried on the next focus instead of waiting out the cache.
      this.peerListCheckedAt.delete(key);
    }
    this.emit();
  }
  async linkPeer(input: unknown): Promise<void> {
    const denial = peerLinksDenial(this.client.config);
    if (denial) throw new Error(denial);
    if (!this.client.linkPeer) throw new Error("Linked environments are unavailable.");
    try {
      const value = input as { environmentId?: string; pairingCode?: string; access: import("@t3tools/contracts/auth").AuthMcpClientAccess };
      if (value.environmentId && !value.pairingCode) {
        const machine = this.peerLinksSnapshot().machines.find(machine => machine.environmentId === value.environmentId && machine.paired);
        if (!machine || !machine.urls[0] || !this.client.mintPeerPairingCodeOn) throw new Error("Unavailable machine");
        const access = Schema.decodeUnknownSync(AuthMcpClientAccess)(value.access);
        const pairingCode = await this.client.mintPeerPairingCodeOn(machine.environmentId, access);
        await this.client.linkPeer({ url: machine.urls[0], alternateUrls: machine.urls.slice(1), expectedEnvironmentId: machine.environmentId, expectedLabel: machine.label, access, pairingCode });
      } else await this.client.linkPeer(input);
    } catch { throw new Error("Could not link the machine. Check its address and pairing code."); }
    await this.refreshPeerLinks();
  }
  async unlinkPeer(environmentId: string): Promise<void> {
    const denial = peerLinksDenial(this.client.config);
    if (denial) throw new Error(denial);
    if (!this.client.unlinkPeer) throw new Error("Linked environments are unavailable.");
    await this.client.unlinkPeer({ environmentId });
    await this.refreshPeerLinks();
  }
  /** Pairing codes go straight to the peer RPC; inherited/resolved requests cannot be answered here. */
  answerLinkRequest(input: import("@t3tools/contracts/peerLink").PeerLinkRequestAnswerInput): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(input.threadId);
      const row = this.boundThread(input.threadId)?.projection?.visibleTurnItems.find(row => row.item.id === input.turnItemId);
      if (!row || row.visibility !== "local" || row.item.type !== "link_request" || row.item.linkStatus !== "pending") throw new Error("This link request is no longer pending here.");
      try { await this.client.answerLinkRequest(input); } catch { throw new Error("Could not answer the request. Try again."); }
      await this.refreshPeerLinks(input.threadId);
    });
  }
  dismissRequest(id: string, requestId: string): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(id);
      await this.client.dispatch({ type: "thread.user-input.dismiss", commandId: randomUUID(), threadId: id, requestId });
    });
  }
  /** Opens a closed question again; the answer then goes out as a message. */
  reopenQuestion(id: string, requestId: string): Promise<void> {
    return this.enqueue(async () => {
      this.requireThread(id); const machine = this.answerMachine(id);
      if (!this.forkOn && !(machine && this.held.has({ machine, threadId: id, requestId }))) throw new Error("Turn on Fork Features to answer a closed question.");
      if (this.configForThread(id)?.environment?.capabilities?.questionReopen !== true) throw new Error("This T3 Code cannot open a closed question again.");
      await this.client.dispatch({ type: "thread.user-input.reopen", commandId: randomUUID(), threadId: id, requestId });
    });
  }
  /** Full projections carry the share; preserve it too when a shell supplies the field. */
  private threadGuestShare(thread: OrchestrationV2ThreadShell): ThreadGuestShare | null {
    const projection = this.boundThread(thread.id)?.projection;
    return (projection ? projection.thread.guestShare : (thread as OrchestrationV2ThreadShell & { guestShare?: ThreadGuestShare | null }).guestShare) ?? null;
  }
  createGuestShare(id: string) {
    return this.enqueue(async () => {
      this.requireThread(id);
      const reason = this.guestSharingDisabledReason(id);
      if (reason) throw new Error(reason);
      return this.client.createGuestShare(id);
    });
  }
  private guestSharingDisabledReason(id: string): string | undefined {
    const config = this.configForThread(id);
    return managedCapabilityDenial(config?.managedPolicy, "connect")
      ?? (config?.settings?.guestSharingEnabled === true ? undefined : "Guest links are off. Turn them on in T3 Code's settings.");
  }
  /**
   * Why a No project thread cannot move to a linked machine now, or null when it can (T3 0.1.17,
   * "Continue on another machine…"). Threads in a project are not offered here.
   */
  private noProjectMoveBlock(thread: OrchestrationV2ThreadShell): string | null {
    const config = this.configForThread(thread.id);
    if (!config?.environment || !offersLinkedEnvironments({ environment: config.environment, ...(config.managedPolicy ? { managedPolicy: config.managedPolicy } : {}) })) return "This machine has no linked machines.";
    if (!noProjectMoveSupported(config.environment.serverVersion)) return `Moving a No project chat needs T3 Code ${NO_PROJECT_MOVE_MINIMUM_SERVER_VERSION} or later on this machine.`;
    const project = this.shell?.projects.find((item) => item.id === thread.projectId);
    if (!project || !isScratchProject(project, config.scratchWorkspaceRoot)) return "Only No project chats can move here.";
    // T3 moves a No project chat with its own folder under No project, as its launch gives one; a chat
    // working in the shared No project folder itself is refused as "not a Git repository".
    if (!thread.worktreePath || dirname(resolve(thread.worktreePath)) !== resolve(project.workspaceRoot)) return "Only a No project chat with its own folder can move.";
    if (thread.archivedAt || thread.lineage.relationshipToParent === "subagent" || thread.lineage.sideChat === true) return "This chat cannot move.";
    if (thread.handoff && thread.handoff.state !== "failed") return "This chat is already moving.";
    return null;
  }
  private canTurnIntoSession(thread: OrchestrationV2ThreadShell): boolean {
    return thread.lineage.sideChat === true && !thread.archivedAt && this.forkActionEnabled("turnIntoSession", thread.id);
  }
  /** Nothing was sent yet, so the message box still offers the checkout choice. */
  private checkoutStillChosen(thread: OrchestrationV2ThreadShell): boolean {
    return thread.lineage.sideChat !== true && !thread.activeRunId && (this.emptyThreads.has(thread.id) || thread.itemCount === 0) && !thread.archivedAt;
  }
  private forkActionEnabled(action: ForkThreadAction, id: string): boolean {
    return forkThreadActionEnabled(action, this.options.forkFeaturesEnabled?.() === true, this.configForThread(id)?.environment?.capabilities);
  }
  private threadProject(thread: OrchestrationV2ThreadShell) {
    const project = this.shell?.projects.find((item) => item.id === thread.projectId);
    return project && { project, scratch: isScratchProject(project, this.configForThread(thread.id)?.scratchWorkspaceRoot) };
  }
  /** Whether a thread is offered a move to a linked machine (`refusal` null) and what it waits for (`wait`). No project chats need no setting. */
  private machineMove(thread: OrchestrationV2ThreadShell): { readonly inProject: boolean; readonly refusal: string | null; readonly wait: string | null } {
    const config = this.configForThread(thread.id);
    if (this.threadProject(thread)?.scratch === false && this.forkActionEnabled("moveProjectChat", thread.id)
      && config?.environment && offersLinkedEnvironments({ environment: config.environment, ...(config.managedPolicy ? { managedPolicy: config.managedPolicy } : {}) }))
      return { inProject: true, refusal: projectChatMoveRefusal(thread), wait: projectChatMoveWait(thread) };
    return { inProject: false, refusal: this.noProjectMoveBlock(thread), wait: thread.activeRunId ? "Wait for the current response to finish, then move the chat." : null };
  }
  /** T3's own choices for a machine, then the projects this window knows there; one with the same repository comes first. */
  private handoffProjects(thread: OrchestrationV2ThreadShell, environmentId: string, choices: NonNullable<HandoffChoice["projects"]> | undefined): NonNullable<HandoffChoice["projects"]> {
    const here = this.server?.descriptor.environmentId;
    const scratchRoot = this.client.configForEnvironment?.(this.remoteTarget(environmentId))?.scratchWorkspaceRoot;
    const known = (this.shell?.projects ?? []).filter((project) => (this.remoteProject(project.id)?.environmentId ?? here) === environmentId && project.archivedAt == null && !isScratchProject(project, scratchRoot));
    const key = this.threadProject(thread)?.project.repositoryIdentity?.canonicalKey;
    const matches = key ? known.filter((project) => project.repositoryIdentity?.canonicalKey === key) : [];
    return [...new Map([...choices ?? [], ...matches, ...known].map(({ id, title, workspaceRoot }) => [id as string, { id, title, workspaceRoot }])).values()];
  }
  private folderMove(thread: OrchestrationV2ThreadShell): ThreadFolderMove | null {
    if (this.threadProject(thread)?.scratch !== false || this.checkoutStillChosen(thread)) return null;
    return threadFolderMove(thread, this.options.forkFeaturesEnabled?.() === true, this.configForThread(thread.id)?.environment?.capabilities);
  }
  private requireFolderMove(id: string, to: ThreadFolderMove["to"]): OrchestrationV2ThreadShell {
    const thread = this.requireThread(id), move = this.folderMove(thread);
    if (move?.to !== to) throw new Error("This chat cannot move to another folder.");
    if (move.blocked) throw new Error(move.blocked);
    return thread;
  }
  /** What to ask before the move, read from the folder the thread leaves, on its own machine; null needs no question. */
  async threadFolderMoveQuestion(id: string, to: ThreadFolderMove["to"]) {
    const thread = this.requireFolderMove(id, to);
    const status = await Promise.resolve(this.client.readFolderStatus?.(id, thread.worktreePath ?? this.threadProject(thread)!.project.workspaceRoot)).catch(() => null);
    return threadFolderMoveQuestion(to, status ?? null);
  }
  /** Not queued with other host work: making a worktree and starting its setup can take a while. Resolves to T3's own result message. */
  async moveThreadFolder(id: string, to: ThreadFolderMove["to"]): Promise<{ readonly message: string; readonly warning: boolean }> {
    const thread = this.requireFolderMove(id, to);
    if (!this.client.moveThreadToNewWorktree || !this.client.moveThreadToProject) throw new Error("Moving to another folder is unavailable for this environment.");
    let result = { message: "Moved back to the project folder.", warning: false };
    if (to === "project") await this.client.moveThreadToProject(id, thread.projectId);
    else {
      const { branch, setupScript, leftOutDetail } = await this.client.moveThreadToNewWorktree(id);
      const problems = [...(setupScript.status === "failed" ? [`The setup script failed: ${setupScript.detail}`] : []), ...(leftOutDetail ? [leftOutDetail] : [])];
      result = { message: [`Moved to a new worktree on ${branch}.`, "The next message runs there.", ...problems].join(" "), warning: problems.length > 0 };
    }
    // A follow-up kept the folder it ran in as the view's choice; the header would go on showing that one.
    for (const view of this.views.values()) if (view.activeThreadId === id) delete view.workspaceChoice;
    await this.enqueue(async () => { this.shell = await this.client.snapshotShell().catch(() => this.shell); await this.reconcileViews(); });
    void (this.isRemoteProject(thread.projectId) ? this.refreshRemoteCheckouts(thread.projectId) : this.refreshWorktrees()).catch(() => undefined);
    return result;
  }
  /** A new chat has no thread yet; its keys are filed under one stable id per tab and new chat, which only salts the file name. */
  private readonly pastedSecretThreads = new Map<string, string>();
  /**
   * T3 0.1.17: a key pasted into the composer goes to an owner-only file on the machine that will run
   * the message, and the draft carries the returned path instead of the key.
   */
  async storePastedSecret(value: string, viewId = SIDEBAR_VIEW_ID): Promise<{ file: string }> {
    const view = this.requireView(viewId);
    const thread = this.findThread(view.activeThreadId);
    const config = thread ? this.configForThread(thread.id) : this.draftConfig(view);
    if (config?.pastedSecretFiles !== true || !this.client.storePastedSecret) throw new Error("Update T3 Code on this machine to secure pasted keys.");
    let threadId = thread?.id ?? this.pastedSecretThreads.get(viewId);
    if (!threadId) { threadId = randomUUID(); this.pastedSecretThreads.set(viewId, threadId); }
    const machine = thread ? undefined : this.draftMachine(view);
    return { file: await this.client.storePastedSecret(threadId, value, machine) };
  }
  hasUnsentDraft(id: string): boolean { return this.composerDrafts.hasContent(this.draftScope(), id); }
  /** Linked machines for "Continue on another machine…", with the server's reason for each one that cannot take it. */
  async threadHandoffOptions(id: string): Promise<{ readonly inProject: boolean; readonly options: ReadonlyArray<HandoffChoice> }> {
    const thread = this.requireThread(id), { inProject, refusal, wait } = this.machineMove(thread);
    const block = refusal ?? (inProject ? wait : null);
    if (block) throw new Error(block);
    if (!this.client.threadHandoffOptions) throw new Error("Moving threads is unavailable for this environment.");
    const answer = await this.client.threadHandoffOptions(id);
    // Servers before T3 0.1.17 answer without `scratch` and refuse a No project folder. A 0.1.17 answer
    // always carries it; when it is false, each machine's reason says why the chat cannot move.
    if (!inProject && !("scratch" in answer)) throw new Error(`Moving a No project chat needs T3 Code ${NO_PROJECT_MOVE_MINIMUM_SERVER_VERSION} or later on this machine.`);
    return { inProject, options: answer.options.map(({ environmentId, label, reason, projectSelectionRequired, projectChoices }) => ({ environmentId, label, reason,
      ...(inProject && projectSelectionRequired ? { projects: this.handoffProjects(thread, environmentId, projectChoices) } : {}) })) };
  }
  /**
   * Not queued with other host work: the server packs and sends the folder, which can take a while.
   * Where this client is connected to the destination too, the moved thread becomes the user's there.
   */
  async startThreadHandoff(id: string, environmentId: string, projectId?: string) {
    const { inProject, refusal, wait } = this.machineMove(this.requireThread(id));
    if (refusal ?? wait) throw new Error((refusal ?? wait)!);
    if (!this.client.threadHandoffStart) throw new Error("Moving threads is unavailable for this environment.");
    const moved = inProject && projectId !== undefined
      ? await this.client.threadHandoffStart(id, environmentId, projectId) : await this.client.threadHandoffStart(id, environmentId);
    if (moved.state === "departed") await this.client.adoptThreadHandoff?.(moved.environmentId, moved.threadId).catch(() => undefined);
    await this.enqueue(async () => { this.shell = await this.client.snapshotShell().catch(() => this.shell); await this.reconcileViews(); });
    return moved;
  }
  /** `value` is the new title for rename and the ISO wake time for snooze. Duplicate resolves to the new thread's id. */
  threadAction(id: string, action: string, value?: string): Promise<string | undefined> {
    const title = value;
    return this.enqueue(async () => {
      this.requireThread(id);
      let created: string | undefined;
      if (action !== "delete") this.emptyThreads.delete(id);
      if (action === "stop-sharing") {
        await this.client.dispatch({ type: "thread.guest-share.close", commandId: randomUUID(), threadId: id });
      } else if (action === "send-guest-message" || action === "dismiss-guest-message") {
        const share = this.threadGuestShare(this.requireThread(id)) ?? (await this.client.getThreadProjection(id)).thread.guestShare;
        if (!share?.messages.some((message) => message.id === value && message.status === "pending")) throw new Error("This guest message is no longer waiting.");
        const commandId = randomUUID();
        await this.client.dispatch(action === "dismiss-guest-message"
          ? { type: "thread.guest-message.dismiss", commandId, threadId: id, guestMessageId: value }
          : { type: "message.dispatch", commandId, threadId: id, messageId: commandId, guestMessageId: value, text: "", attachments: [], dispatchMode: { type: "queue_after_active" }, createdBy: "user", creationSource: "web" });
      } else if (action === "tag-add" || action === "tag-remove") {
        const tag = Schema.decodeUnknownSync(ThreadTag)(value);
        await this.client.dispatch({ type: "thread.tag.set", commandId: randomUUID(), threadId: id, tag, tagged: action === "tag-add" });
      } else if (action === "leave-section") {
        for (const change of sectionTagChanges(this.requireThread(id).tags, null)) {
          await this.client.dispatch({ type: "thread.tag.set", commandId: randomUUID(), threadId: id, ...change });
        }
      } else if (["hide-tag", "show-tag", "toggle-tag-hiding"].includes(action)) {
        const settings = this.configForThread(id)?.settings;
        if (!settings) throw new Error("T3 has not sent its settings yet.");
        const tag = action === "toggle-tag-hiding" ? undefined : Schema.decodeUnknownSync(ThreadTag)(value);
        const hiddenTags = settings.hiddenThreadTags.map(tag => tag.trim()).filter(Boolean);
        const patch = tag === undefined ? { hideTaggedThreads: !settings.hideTaggedThreads }
          : { hiddenThreadTags: action === "hide-tag" ? [...new Set([...hiddenTags, tag])] : hiddenTags.filter(entry => entry !== tag) };
        const remote = this.remoteThread(id);
        const calls = remote ? this.client.environmentCalls?.(remote.environmentId) : this.client;
        if (!calls?.updateSettings) throw new Error("Settings are unavailable for this environment.");
        await calls.updateSettings(patch);
      } else if (action === "rename") {
        if (!title?.trim()) throw new Error("Enter a thread title.");
        await this.client.dispatch({ type: "thread.metadata.update", commandId: randomUUID(), threadId: id, title });
      } else if (action === "regenerate-title" || action === "stop-title-regeneration") {
        // T3 generates the title asynchronously, as for a first message; the shell's marker reports it until the title lands.
        if (!this.canRegenerateTitle(id)) throw new Error("This T3 server cannot regenerate titles. Update T3 Code, then retry.");
        const thread = this.requireThread(id);
        if (thread.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider") throw new Error("This subagent conversation is controlled by its provider.");
        await this.client.dispatch({ type: "thread.metadata.update", commandId: randomUUID(), threadId: id, regenerateTitle: action === "regenerate-title" });
      } else if (["archive", "unarchive", "pin", "unpin", "delete", "settle", "unsettle"].includes(action)) {
        const closing = action === "archive" || action === "delete";
        const sideChatIds = closing ? this.sideChatsOf(id).map(child => child.id) : [];
        if (closing && this.requireThread(id).lineage.sideChat === true) sideChatIds.push(ThreadId.make(id));
        const machine = action === "delete" ? this.answerMachine(id) : undefined, family = machine ? this.descendants(id) : new Set<string>();
        await this.client.dispatch({ type: `thread.${action}`, commandId: randomUUID(), threadId: id, ...(action === "unsettle" ? { reason: "user" } : {}) });
        if (machine) this.held.removeThreads(machine, family);
        if (sideChatIds.length) {
          // The server keeps a side chat with running work active; only drafts of side chats it closed go.
          this.shell = await this.client.snapshotShell().catch(() => this.shell);
          for (const childId of sideChatIds) if (this.sideChatClosed(childId)) await this.clearSideChatDraft(childId);
        }
      } else if (action === "turn-into-session") {
        if (!this.canTurnIntoSession(this.requireThread(id))) throw new Error("This chat cannot be turned into a session.");
        await this.client.dispatch({ type: "thread.side-chat.promote", commandId: randomUUID(), threadId: id });
      } else if (action === "snooze" || action === "unsnooze") {
        if (!this.supports(id, "threadSnooze")) throw new Error("This T3 server cannot snooze threads. Update T3 Code, then retry.");
        if (action === "unsnooze") await this.client.dispatch({ type: "thread.unsnooze", commandId: randomUUID(), threadId: id, reason: "user" });
        else {
          const until = Date.parse(value ?? "");
          if (!(until > Date.now())) throw new Error("Choose a time in the future to snooze until.");
          const thread = this.requireThread(id);
          if (!canSnooze(this.attentionShell(thread), { now: new Date().toISOString() })) throw new Error("This thread is waiting for you, so it cannot be snoozed.");
          await this.client.dispatch({ type: "thread.snooze", commandId: randomUUID(), threadId: id, snoozedUntil: new Date(until).toISOString() });
        }
      } else if (action === "auto-settle-on" || action === "auto-settle-off") {
        if (!this.supports(id, "threadAutoSettleOptOut")) throw new Error("This T3 server cannot change auto-settle for a thread. Update T3 Code, then retry.");
        await this.client.dispatch({ type: "thread.auto-settle.set", commandId: randomUUID(), threadId: id, enabled: action === "auto-settle-on" });
      } else if (action === "mark-unread") {
        if (!this.supports(id, "threadVisitedTracking")) throw new Error("This T3 server does not track read state. Update T3 Code, then retry.");
        if (!this.requireThread(id).latestRunCompletedAt) throw new Error("Only a thread with a finished response can be marked unread.");
        // Keep it unread while it stays on screen; otherwise the open tab would visit it again at once.
        this.visits.holdUnread(id, DateTime.formatIso(this.requireThread(id).updatedAt));
        await this.client.dispatch({ type: "thread.mark-unread", commandId: randomUUID(), threadId: id });
      } else if (action === "duplicate") {
        // A fork from the latest settled point copies the whole conversation into a new thread.
        const source = this.requireThread(id);
        if (source.activeRunId) throw new Error("Wait for the current response to finish, then duplicate the thread.");
        created = randomUUID();
        await this.client.dispatch({ type: "thread.fork", commandId: randomUUID(), createdBy: "user", creationSource: "web",
          sourceThreadId: id, targetThreadId: created, sourcePoint: { type: "latest_stable" }, title: `${source.title} (copy)` });
      } else throw new Error("Unknown thread action.");
      this.shell = await this.client.snapshotShell();
      if (action === "archive" || action === "unarchive" || action === "delete") {
        this.archive = await this.client.snapshotArchive();
      }
      await this.reconcileViews();
      return created;
    });
  }
  /** `threads` lets a whole-transcript pass resolve visible threads once instead of per row. */
  private canForkRow(projection: OrchestrationV2ThreadProjection, row: OrchestrationV2ThreadProjection["visibleTurnItems"][number], threads?: ReadonlyMap<string, OrchestrationV2ThreadShell>): boolean {
    if (row.item.type !== "assistant_message" || row.item.runId === null || row.item.status !== "completed") return false;
    const run = indexBy(projection.runs, "id", (run) => run.id as string).get(row.item.runId);
    if (run && !["completed", "failed", "cancelled", "interrupted", "rolled_back"].includes(run.status) || (threads ? threads.get(row.sourceThreadId) : this.findThread(row.sourceThreadId))?.activeRunId === row.item.runId) return false;
    const last = indexBy(projection.visibleTurnItems, "lastAssistantOfRun", (item) => item.item.type === "assistant_message" ? `${item.sourceThreadId}\0${item.item.runId}` : null, true).get(`${row.sourceThreadId}\0${row.item.runId}`);
    if (last && last.sourceItemId !== row.sourceItemId) return false;
    const providerThread = row.item.providerThreadId ? indexBy(projection.providerThreads, "id", (thread) => thread.id as string).get(row.item.providerThreadId) : undefined;
    const session = providerThread?.providerSessionId ? indexBy(projection.providerSessions, "id", (session) => session.id as string).get(providerThread.providerSessionId) : undefined;
    return canForkProjectedAssistantItem({ projectedItem: row, capabilities: session?.capabilities });
  }
  forkFromResponse(id: string, sourceThreadId: string, itemId: string, viewId = SIDEBAR_VIEW_ID): Promise<string> {
    return this.enqueue(async () => {
      this.requireView(viewId); this.requireThread(id);
      const projection = this.boundThread(id)?.projection;
      const row = projection?.visibleTurnItems.find((item) => item.sourceThreadId === sourceThreadId && item.sourceItemId === itemId);
      if (!projection || !row || !this.canForkRow(projection, row) || row.item.runId === null) throw new Error("This response cannot be forked.");
      this.requireThread(row.sourceThreadId);
      const targetId = randomUUID();
      await this.client.dispatch({ type: "thread.fork", commandId: randomUUID(), createdBy: "user", creationSource: "web",
        sourceThreadId: row.sourceThreadId, targetThreadId: targetId, sourcePoint: { type: "run", runId: row.item.runId } });
      this.shell = await this.client.snapshotShell();
      this.requireThread(targetId);
      this.requireView(viewId).activeThreadId = targetId;
      await this.syncThreadSubscriptions(); this.emit(); return targetId;
    });
  }
  /** `/fork`: the last completed reply, when Response forks would offer it (T3 0.1.17 `latestForkTarget`). */
  private latestForkRow(id: string): OrchestrationV2ThreadProjection["visibleTurnItems"][number] | undefined {
    const projection = this.boundThread(id)?.projection;
    const row = projection?.visibleTurnItems.findLast(({ item }) => item.type === "assistant_message" && item.status === "completed");
    return projection && row && this.canForkRow(projection, row) ? row : undefined;
  }
  async forkLatest(id: string, viewId = SIDEBAR_VIEW_ID): Promise<string> {
    const row = this.latestForkRow(id);
    if (!row) throw new Error(FORK_UNAVAILABLE_MESSAGE);
    return this.forkFromResponse(id, row.sourceThreadId, row.sourceItemId, viewId);
  }
  /** The checkpoint saved just before a user message's run — reused by both "Edit from here" and "Restore files". */
  private revertTarget(projection: OrchestrationV2ThreadProjection, row: OrchestrationV2ThreadProjection["visibleTurnItems"][number]): { checkpoint: OrchestrationV2Checkpoint; turnNumber?: number } | null {
    const item = row.item;
    if (item.type !== "user_message") return null;
    const run = indexBy(projection.runs, "userMessageId", (run) => run.userMessageId as string | null).get(item.messageId);
    const after = run ? indexBy(projection.visibleTurnItems, "checkpointOfRun", (entry) => entry.item.type === "checkpoint" ? entry.item.runId as string | null : null).get(run.id) : undefined;
    if (after?.item.type !== "checkpoint") return null;
    let range: ReturnType<typeof turnCheckpointRange>;
    try { range = turnCheckpointRange(projection, after.item.checkpointId); } catch { return null; }
    const checkpoint = indexBy(projection.checkpoints, "ref", (entry) => entry.ref as string).get(range.baseRef);
    if (!checkpoint || checkpoint.status !== "ready") return null;
    return { checkpoint, ...(range.turnNumber !== undefined ? { turnNumber: range.turnNumber } : {}) };
  }
  private latestReadyCheckpoint(projection: OrchestrationV2ThreadProjection, scopeId: string): OrchestrationV2Checkpoint | undefined {
    return projection.checkpoints.filter((entry) => entry.scopeId === scopeId && entry.status === "ready")
      .sort((a, b) => b.ordinalWithinScope - a.ordinalWithinScope)[0];
  }
  private providerSupportsRollback(projection: OrchestrationV2ThreadProjection): boolean {
    const providerThread = projection.providerThreads.find((thread) => thread.id === projection.thread.activeProviderThreadId);
    const session = projection.providerSessions.find((session) => session.id === providerThread?.providerSessionId);
    return !!session?.capabilities.checkpointing.providerCanRollbackConversation;
  }
  /** `revertTurnCount` gates "Restore files" (checkpoint-only); `canRevert` additionally gates "Edit from here" (needs rollback support and no active run). */
  private transcriptRevertFields(projection: OrchestrationV2ThreadProjection, row: OrchestrationV2ThreadProjection["visibleTurnItems"][number], threadId: string | undefined, threads?: ReadonlyMap<string, OrchestrationV2ThreadShell>): { canRevert?: boolean; revertTurnCount?: number } {
    const target = this.revertTarget(projection, row);
    if (!target) return {};
    const canRevert = !!threadId && !(threads ? threads.get(threadId) : this.findThread(threadId))?.activeRunId && this.providerSupportsRollback(projection);
    return { ...(canRevert ? { canRevert: true } : {}), ...(target.turnNumber !== undefined ? { revertTurnCount: target.turnNumber } : {}) };
  }
  /** Rewind marker and most recent restore result for the active thread, clearing a marker once a later turn completes. */
  private revertState(threadId: string, projection: OrchestrationV2ThreadProjection | null | undefined): { rewindMarker?: RewindMarker | null; restoreResult?: RestoreResult | null; rollbackFailure?: string | null } {
    const marker = this.rewindMarkers.get(threadId);
    if (marker && projection?.runs.some((run) => run.status === "completed" && run.completedAt && DateTime.toEpochMillis(run.completedAt) > Date.parse(marker.rewoundAt))) this.rewindMarkers.delete(threadId);
    const current = this.rewindMarkers.get(threadId);
    const restore = this.restoreResults.get(threadId);
    return { ...(current !== undefined ? { rewindMarker: current } : {}), ...(restore !== undefined ? { restoreResult: restore } : {}),
      ...(projection?.thread.rollbackFailure ? { rollbackFailure: projection.thread.rollbackFailure.message } : {}) };
  }
  /** Conversation-only rewind: `restoreFiles: false` means the server never touches the working tree; see restoreFiles() for the extension-owned file restore. */
  revertConversation(id: string, sourceThreadId: string, itemId: string, viewId = SIDEBAR_VIEW_ID): Promise<{ text: string }> {
    return this.enqueue(async () => {
      this.requireView(viewId);
      if (this.requireThread(id).activeRunId || this.requireThread(sourceThreadId).activeRunId) throw new Error("Wait for the current response to finish before rewinding.");
      const projection = await this.client.getThreadProjection(sourceThreadId);
      this.requireView(viewId); this.requireThread(id); this.requireThread(sourceThreadId);
      const row = projection.visibleTurnItems.find((entry) => entry.sourceThreadId === sourceThreadId && entry.sourceItemId === itemId);
      if (!row || row.item.type !== "user_message") throw new Error("This message cannot be rewound.");
      const target = this.revertTarget(projection, row);
      if (!target || !this.providerSupportsRollback(projection)) throw new Error("This conversation cannot be rewound.");
      const messages = projection.visibleTurnItems.filter((entry) => entry.item.type === "user_message" || entry.item.type === "assistant_message");
      const index = messages.findIndex((entry) => entry === row);
      const rewoundMessageCount = index >= 0 ? messages.length - index : 1;
      await this.client.dispatch({ type: "checkpoint.rollback", restoreFiles: false, commandId: randomUUID(), threadId: sourceThreadId, scopeId: target.checkpoint.scopeId, checkpointId: target.checkpoint.id });
      this.rewindMarkers.set(id, { checkpointId: target.checkpoint.id, scopeId: target.checkpoint.scopeId, ...(target.turnNumber !== undefined ? { turnNumber: target.turnNumber } : {}), rewoundAt: new Date().toISOString(), rewoundMessageCount });
      this.restoreResults.delete(id);
      this.emit();
      return { text: row.item.text };
    });
  }
  dismissRewindMarker(id: string, viewId = SIDEBAR_VIEW_ID): Promise<void> {
    return this.enqueue(async () => { this.requireView(viewId); this.requireThread(id); this.rewindMarkers.delete(id); this.emit(); });
  }
  /** Either the user message to restore before, or (from a rewind marker, once that message has scrolled out of the projection) a checkpoint directly. */
  private async resolveRestoreScope(sourceThreadId: string, locator: { itemId: string } | { checkpointId: string; scopeId: string }) {
    this.assertLocalThread(sourceThreadId, "Restoring files");
    const projection = await this.client.getThreadProjection(sourceThreadId);
    let target: { checkpoint: OrchestrationV2Checkpoint; turnNumber?: number } | null;
    if ("itemId" in locator) {
      const row = projection.visibleTurnItems.find((entry) => entry.sourceThreadId === sourceThreadId && entry.sourceItemId === locator.itemId);
      if (!row) throw new Error("This message is no longer available.");
      target = this.revertTarget(projection, row);
    } else {
      const checkpoint = projection.checkpoints.find((entry) => entry.id === locator.checkpointId && entry.scopeId === locator.scopeId);
      target = checkpoint && checkpoint.status === "ready" ? { checkpoint } : null;
    }
    if (!target) throw new Error("This turn's checkpoint is not ready for a restore.");
    const latest = this.latestReadyCheckpoint(projection, target.checkpoint.scopeId);
    if (!latest) throw new Error("No agent checkpoint is available to restore from.");
    const scope = projection.checkpointScopes.find((entry) => entry.id === target.checkpoint.scopeId);
    if (!scope) throw new Error("This conversation's checkpoint scope is unavailable.");
    return { projection, target, latest, scope };
  }
  /** Attribution + dry-run preview for "Restore files to this point"; never touches the working tree. */
  async restorePreview(id: string, sourceThreadId: string, locator: { itemId: string } | { checkpointId: string; scopeId: string }, viewId = SIDEBAR_VIEW_ID): Promise<RestorePreview> {
    this.requireView(viewId); this.requireThread(id); this.requireThread(sourceThreadId);
    const { target, latest, scope } = await this.resolveRestoreScope(sourceThreadId, locator);
    this.requireView(viewId); this.requireThread(id); this.requireThread(sourceThreadId);
    const attribution = await restoreAttribution(execGit, { cwd: scope.cwd, checkpointRef: target.checkpoint.ref, latestRef: latest.ref });
    const trackedYouPaths = attribution.filter((file) => file.you && !file.you.untracked).map((file) => file.path);
    const verdicts = await restoreDryRun(execGit, { cwd: scope.cwd, checkpointRef: target.checkpoint.ref, latestRef: latest.ref, paths: trackedYouPaths });
    this.requireView(viewId); this.requireThread(id);
    const branch = await currentBranch(scope.cwd).catch(() => "");
    return { cwd: scope.cwd, branch, ...(target.turnNumber !== undefined ? { turnNumber: target.turnNumber } : {}), checkpointAt: DateTime.formatIso(target.checkpoint.capturedAt),
      files: attribution.map((file) => ({ ...file, ...(verdicts[file.path] ? { keepVerdict: verdicts[file.path] } : {}) })) };
  }
  /** Old/new contents for a single restore-preview row, opened through the same native-diff port as turn diffs. */
  async restoreDiffFile(id: string, sourceThreadId: string, locator: { itemId: string } | { checkpointId: string; scopeId: string }, path: string, viewId = SIDEBAR_VIEW_ID): Promise<{ cwd: string; path: string; oldContents: string; newContents: string }> {
    this.requireView(viewId); this.requireThread(id); this.requireThread(sourceThreadId);
    const { target, scope } = await this.resolveRestoreScope(sourceThreadId, locator);
    this.requireView(viewId); this.requireThread(id);
    const [oldContents, newContents] = await Promise.all([
      execGit(scope.cwd, ["cat-file", "blob", `${target.checkpoint.ref}:${path}`]).then((buffer) => buffer.toString("utf8")).catch(() => ""),
      readFile(join(scope.cwd, path), "utf8").catch(() => ""),
    ]);
    return { cwd: scope.cwd, path, oldContents, newContents };
  }
  /** Extension-owned restore: snapshots kept files, runs `git restore` + `git clean`, then re-applies kept edits. No stash is created — see docs/feature-history.md. */
  restoreFiles(id: string, sourceThreadId: string, locator: { itemId: string } | { checkpointId: string; scopeId: string }, keep: ReadonlyArray<string>, mode: "keep" | "everything", viewId = SIDEBAR_VIEW_ID): Promise<RestoreResult> {
    return this.enqueue(async () => {
      this.requireView(viewId);
      if (this.requireThread(id).activeRunId || this.requireThread(sourceThreadId).activeRunId) throw new Error("Wait for the current response to finish before restoring files.");
      const { target, latest, scope } = await this.resolveRestoreScope(sourceThreadId, locator);
      this.requireView(viewId); this.requireThread(id); this.requireThread(sourceThreadId);
      if (this.visibleThreads().some((other) => other.activeRunId && !this.remoteThread(other.id) && this.workspaceForThread(other.id) === scope.cwd)) throw new Error("Another conversation is actively using this checkout. Wait for it to finish before restoring files.");
      const attribution = await restoreAttribution(execGit, { cwd: scope.cwd, checkpointRef: target.checkpoint.ref, latestRef: latest.ref });
      const keepSet = mode === "everything" ? new Set<string>() : new Set(keep);
      const keepTracked = attribution.filter((file) => file.you && !file.you.untracked && keepSet.has(file.path)).map((file) => file.path);
      const keepUntracked = attribution.filter((file) => file.you?.untracked && keepSet.has(file.path)).map((file) => file.path);
      const storageDir = join(this.options.restoreStorageRoot ?? join(tmpdir(), "t3-restore"), id, Date.now().toString(36));
      const files = await restoreExecute(execGit, nodeIo, { cwd: scope.cwd, checkpointRef: target.checkpoint.ref, latestRef: latest.ref, keepTracked, keepUntracked, storageDir });
      const result: RestoreResult = { ...(target.turnNumber !== undefined ? { turnNumber: target.turnNumber } : {}),
        keptCount: keepTracked.length + keepUntracked.length, totalFiles: attribution.length, files, restoredAt: new Date().toISOString(), skippedStash: true };
      this.restoreResults.set(id, result);
      this.emit();
      return result;
    });
  }
  /** The restore result row's "Compare" link: both files are now plain working-tree files, not checkpoint blobs. */
  async compareRestoredFile(id: string, path: string, yoursPath: string, viewId = SIDEBAR_VIEW_ID): Promise<{ cwd: string; path: string; oldContents: string; newContents: string }> {
    this.requireView(viewId); this.requireThread(id); this.assertLocalThread(id, "Restoring files");
    const cwd = this.workspaceForThread(id);
    if (!cwd) throw new Error("This conversation's checkout is unavailable.");
    const [restored, yours] = await Promise.all([
      readFile(join(cwd, path), "utf8").catch(() => ""),
      readFile(join(cwd, yoursPath), "utf8").catch(() => ""),
    ]);
    return { cwd, path, oldContents: restored, newContents: yours };
  }
  async loadHistory(id: string): Promise<void> {
    this.requireThread(id);
    const state = this.boundThread(id);
    const cursor = state?.history.historyCursor;
    if (!state?.projection || !cursor || state.history.loading) return;
    state.history = { ...state.history, loading: true, error: null }; this.emit();
    try {
      const page = await this.client.getHistory(id, cursor);
      if (this.threads.get(id) !== state || state.history.historyCursor !== cursor) return;
      state.projection = mergeOlderHistoryIntoProjection(state.projection, page.items);
      state.history = applyHistoryPageMeta(state.history, page); this.projectionRevision++;
    } catch (cause) { state.history = { ...state.history, loading: false, error: describeError(cause) }; }
    this.emit();
  }
  async loadItemDetail(id: string, sourceId: string, itemId: string): Promise<void> {
    this.requireThread(id);
    const state = this.boundThread(id);
    const row = state?.projection?.visibleTurnItems.find((row) => row.sourceThreadId === sourceId && row.sourceItemId === itemId);
    if (!state?.projection || !row) throw new Error("Timeline item not found.");
    const machine = this.configForThread(id)?.environment?.environmentId;
    const result = await this.client.getTurnItem(sourceId, itemId);
    // A stream retry may have replaced the thread's state meanwhile; the detail belongs to whichever state is current.
    const current = this.threads.get(id);
    if (!current?.projection || !result.item || this.configForThread(id)?.environment?.environmentId !== machine) return;
    const fullItem = result.item;
    // Do not replace a newer streamed revision with a late detail response. A snapshot that arrived meanwhile with the
    // same revision (a resubscribe) is not newer, so its rows take the detail too.
    const revision = DateTime.toEpochMillis(row.item.updatedAt);
    const sameRevision = (candidate: typeof row) => candidate.sourceThreadId === sourceId && candidate.sourceItemId === itemId
      && candidate.item.id === row.item.id && DateTime.toEpochMillis(candidate.item.updatedAt) === revision;
    if (!current.projection.visibleTurnItems.some(sameRevision)) return;
    this.projectionRevision++;
    current.projection = { ...current.projection,
      turnItems: current.projection.turnItems.map((item) => item.id === fullItem.id ? fullItem : item),
      visibleTurnItems: current.projection.visibleTurnItems.map((candidate) => sameRevision(candidate) ? { ...candidate, item: fullItem } : candidate) };
    this.emit();
  }
  /** An answered question with its texts and pictures: the chat has it without them, and one of an older page not at all. */
  async answeredQuestion(id: string, source: ChatAssetSource): Promise<WireTurnItem> {
    this.requireThread(id);
    if (source.sourceThreadId !== id && !this.boundThread(id)?.projection?.visibleTurnItems.some((row) => row.sourceThreadId === source.sourceThreadId)) throw new Error("This question belongs to another session.");
    const { item } = await this.client.getTurnItem(source.sourceThreadId, source.itemId);
    if (item?.type !== "user_input_request") throw new Error("This question is not on its machine any more.");
    const key = JSON.stringify([id, source.sourceThreadId, item.id]); this.openedQuestions.delete(key); this.openedQuestions.set(key, { id, sourceThreadId: source.sourceThreadId, item });
    if (this.openedQuestions.size > 32) this.openedQuestions.delete(this.openedQuestions.keys().next().value!);
    return encodeTurnItem(item);
  }
  workspaceForThread(id?: string): string | null {
    const thread = this.findThread(id);
    if (id && !thread) throw new Error("This thread is not available in the current workspace.");
    return thread?.worktreePath ?? this.visibleProjects().find((project) => project.id === thread?.projectId)?.workspaceRoot ?? this.workspaceRoots()[0] ?? null;
  }
  async searchThreads(query: string, viewId = SIDEBAR_VIEW_ID): Promise<ReadonlyArray<ThreadSearchMatch>> {
    this.requireView(viewId);
    const normalized = query.trim();
    if (normalized.length < 2) return [];
    if (normalized.length > 200) throw new Error("Search is limited to 200 characters.");
    const result = await this.client.searchThreads(normalized);
    this.requireView(viewId);
    const visible = new Set(this.visibleThreads().map((thread) => thread.id));
    return result.matches.filter((match) => visible.has(match.threadId));
  }
  /** For search: an answered question reads as the chat shows it, and an answer that the question shows has no row of its own. */
  private answeredIn(projection: OrchestrationV2ThreadProjection | null, row: SearchRow, known?: SearchRow): Pick<TranscriptItem, "answered" | "merged"> {
    const present = (entry: SearchRow) => ({ key: `${entry.sourceThreadId}:${entry.sourceItemId}`, sourceThreadId: entry.sourceThreadId, sourceItemId: entry.sourceItemId, item: this.presentItem(entry.item).item });
    const isRequest = row.item.type === "user_input_request"; if (!isRequest && !(row.item.type === "user_message" && isAnswerMessageId(row.item.messageId))) return {};
    const own = present(row), id = answerIdOfRow(own); if (!id) return {};
    const other = known ?? projection?.visibleTurnItems.find(({ item }) => isRequest ? item.type === "user_message" && item.messageId === id : item.type === "user_input_request" && answerMessageId(item) === id), waits = projection ? deriveThreadQueueWorkflowState(projection).queuedRuns.find(({ run }) => run.userMessageId === id) : undefined;
    const place = answeredPlace(own, other && present(other), waits && { id, text: waits.text });
    return place === "merged" ? { merged: true } : place ? { answered: place } : {};
  }
  cancelSessionSearch(viewId = SIDEBAR_VIEW_ID): void {
    this.sessionSearches.get(viewId)?.cancel();
    this.sessionSearches.delete(viewId);
  }
  async setUsagePanelAccounts(value: AccountsDisplay): Promise<void> {
    this.usagePanelAccounts = value;
    await this.options.saveUsagePanelAccounts?.(value);
    this.emit();
  }
  async setSearchPreferences(patch: Partial<SearchPreferences>): Promise<void> {
    this.searchPreferences = resolveSearchPreferences({ ...this.searchPreferences, ...patch });
    this.emit();
    await this.options.saveSearchPreferences?.(this.searchPreferences);
  }
  sessionSearchPreviews(threadId: string, query: string, ids: readonly string[], viewId = SIDEBAR_VIEW_ID): SessionSearchPreview[] {
    const job = this.sessionSearches.get(viewId);
    if (!job || job.threadId !== threadId || job.options.query !== query || this.requireView(viewId).activeThreadId !== threadId) throw new Error("Search this conversation again.");
    return job.previews(ids);
  }
  searchSession(id: string, options: SessionSearchOptions, viewId = SIDEBAR_VIEW_ID): void {
    this.requireThread(id);
    if (this.requireView(viewId).activeThreadId !== id) throw new Error("Open this conversation before searching it.");
    if (!options.query || options.query.length > 500) throw new Error("Enter between 1 and 500 characters to search.");
    const state = this.boundThread(id);
    if (!state?.projection || state.loading) throw new Error("Wait for this conversation to finish loading.");
    this.cancelSessionSearch(viewId);
    const job = new SessionSearchJob(id, options, () => { if (this.sessionSearches.get(viewId) === job && this.views.has(viewId)) this.scheduleEmit(); });
    this.sessionSearches.set(viewId, job); this.emit();
    const sources = {
      cwd: this.referenceRoot(viewId) ?? undefined,
      present: (row: SearchRow, other?: SearchRow) => ({ key: `${row.sourceThreadId}:${row.sourceItemId}`, sourceThreadId: row.sourceThreadId, sourceItemId: row.sourceItemId, visibility: row.visibility, ...this.presentItem(row.item), ...this.answeredIn(state.projection, row, other) }),
      history: (cursor: string) => this.client.getHistory(id, cursor),
      detail: async (row: SearchRow) => { const result = await this.client.getTurnItem(row.sourceThreadId, row.sourceItemId); if (!result.item) throw new Error("Some activity details could not be loaded; the match count is incomplete."); return { ...row, item: result.item }; },
    };
    if (supportsThreadFindStream(options)) void job.stream(state.projection.visibleTurnItems, state.history.historyCursor, sources,
      (handler, onError, index) => this.client.searchThreadStream(id, options.query, handler, onError, index));
    else void job.scan(state.projection.visibleTurnItems, state.history.historyCursor, sources, state.history.hasMoreHistory);
  }
  revealSessionMatch(matchId: string, viewId = SIDEBAR_VIEW_ID): void {
    const job = this.sessionSearches.get(viewId);
    if (!job || job.threadId !== this.requireView(viewId).activeThreadId) throw new Error("Search this conversation again.");
    const match = job.state.matches.find((entry) => entry.id === matchId), state = this.boundThread(job.threadId);
    const row = match ? job.rows.get(match.rowKey) : undefined;
    if (!row || !state?.projection) throw new Error("The search result is no longer available.");
    this.requireThread(job.threadId);
    const existing = state.projection.visibleTurnItems.find((item) => item.sourceThreadId === row.sourceThreadId && item.sourceItemId === row.sourceItemId);
    this.projectionRevision++;
    if (existing) state.projection = { ...state.projection, visibleTurnItems: state.projection.visibleTurnItems.map((entry) => entry === existing && DateTime.toEpochMillis(entry.item.updatedAt) <= DateTime.toEpochMillis(row.item.updatedAt) ? row : entry) };
    else state.projection = mergeOlderHistoryIntoProjection(state.projection, job.historyPages.get(match!.rowKey) ?? [row]);
    this.emit();
  }
  /** The machines whose files the `@` menu of a view can search, none where a message could not carry one. `cwd`: the chat's project there, or null when that machine does not have it. */
  private fileMachines(viewId: string) {
    const view = this.requireView(viewId), config = view.activeThreadId ? this.configForThread(view.activeThreadId) : this.draftConfig(view);
    if (!forkFeatureEnabled("filesOfMachines", this.forkOn, config?.environment?.serverVersion)) return [];
    const here = this.attachmentEnvironment(view.activeThreadId, viewId), local = this.server?.descriptor.environmentId;
    if (!here || !local) return [];
    const thread = this.findThread(view.activeThreadId), draft = this.conversationDraft(view), projectId = thread?.projectId ?? draft.projectId;
    const all = this.projectsOnMachines(), root = projectId || !draft.workspaceRoot ? undefined : this.pathIdentity(draft.workspaceRoot);
    const project = all.find((item) => projectId ? item.id === projectId : root !== undefined && item.environmentId === local && this.pathIdentity(item.workspaceRoot) === root);
    const key = project && !project.isScratch && project.repositoryIdentity ? projectKeyOf(project) : undefined;
    // Only a repository can be told to be the same project elsewhere.
    const copyOn = (id: string) => key === undefined ? null : all.find((item) => item.environmentId === id && item.archivedAt == null && item.repositoryIdentity && projectKeyOf(item) === key)?.workspaceRoot ?? null;
    const machine = (environmentId: string, label: string, connected: boolean) => { const cwd = environmentId === here ? null : copyOn(environmentId); return { environmentId, label, here: environmentId === here, local: environmentId === local, connected, cwd, hasProject: environmentId === here || cwd !== null }; };
    return nameMachines([machine(local, this.localLabel() ?? this.server!.descriptor.label, this.client.connected),
      ...(this.client.remoteStatuses?.() ?? []).filter(({ enabled }) => enabled).map((entry) => machine(entry.environmentId, entry.label, entry.state === "connected"))]);
  }
  /** What the row above the `@` menu offers in a view. */
  mentionScope(viewId = SIDEBAR_VIEW_ID): MentionScope {
    const view = this.requireView(viewId), thread = this.findThread(view.activeThreadId), draft = this.conversationDraft(view);
    const inProject = !!(thread?.projectId ?? draft.projectId ?? draft.workspaceRoot);
    const config = thread ? this.configForThread(thread.id) : this.draftConfig(view);
    const machines = inProject ? this.fileMachines(viewId) : [];
    return { kinds: [...(inProject ? ["file" as const] : []), ...(thread && !thread.archivedAt && this.sideChatReason(thread) === null ? ["session" as const] : []),
      ...(this.projectsBeside(viewId, "", true).length ? ["project" as const] : []), ...(hasMentionableModels(config?.providers ?? []) ? ["model" as const] : [])],
      machines: machines.length > 1 ? machines.map(({ cwd: _cwd, ...machine }) => machine) : [] };
  }
  private projectsBeside(viewId: string, query: string, only: boolean): ComposerSuggestion[] {
    const here = this.attachmentEnvironment(this.requireView(viewId).activeThreadId, viewId);
    return here ? projectSuggestions(this.projectsOnMachines(), here, query, only, fileUrlOf, new Map(this.fileMachines(viewId).flatMap((machine) => machine.connected && !machine.here ? [[machine.environmentId, machine.name]] : []))) : [];
  }
  private fileCalls(environmentId: string): FileCalls | undefined {
    return environmentId === this.server?.descriptor.environmentId ? this.client.localCalls?.() : this.client.environmentCalls?.(environmentId);
  }
  private filesReadable(environmentId: string): boolean {
    return environmentId === this.server?.descriptor.environmentId ? !this.localScopes.length || this.localScopes.includes("filesystem:read") : this.client.filesReadable?.(environmentId) !== false;
  }
  private async filesOnMachine(machine: { readonly environmentId: string; readonly name: string; readonly local: boolean }, cwd: string, query: string, viewId: string): Promise<ReadonlyArray<ComposerSuggestion>> {
    if (!this.filesReadable(machine.environmentId)) throw new Error(machineFileNote("denied", machine.name));
    const calls = machine.local ? this.client.localCalls?.() : this.client.environmentCalls?.(machine.environmentId);
    const result = await calls?.searchPaths(cwd, query); this.requireView(viewId);
    return (result?.entries ?? []).map((entry) => {
      const path = entry.path.replaceAll("\\", "/"), slash = path.lastIndexOf("/");
      return { id: `path:${entry.kind}:${machine.environmentId}:${path}`, kind: entry.kind, value: path, label: path.slice(slash + 1), description: slash < 0 ? "" : path.slice(0, slash),
        machineFile: machineFileContextRecord(EnvironmentId.make(machine.environmentId), { cwd, path, kind: entry.kind, machine: machine.name }) as MachineFileRecord };
    });
  }
  /** The largest file that the server of a view's chat takes as an attachment. */
  private machineFileLimit(threadId: string | undefined, viewId: string): number {
    const config = threadId && threadId !== "new" ? this.configForThread(threadId) : this.draftConfig(this.requireView(viewId));
    return Math.min(config?.environment?.capabilities?.fileAttachments?.maxUploadBytes ?? 0, PROVIDER_SEND_TURN_MAX_FILE_BYTES);
  }
  private machineAway(environmentId: string): boolean {
    return environmentId === this.server?.descriptor.environmentId ? !this.client.connected : !this.machineConnected(environmentId);
  }
  /** What the agent will get of a file of another machine, for its chip in the message box. */
  async machineFileState(record: MachineFileRecord, viewId = SIDEBAR_VIEW_ID): Promise<MachineFileState> {
    const view = this.requireView(viewId), { environmentId, file } = record;
    if (file.kind === "directory") return "folder";
    if (this.machineAway(environmentId)) return "away";
    if (!this.filesReadable(environmentId)) return "denied";
    return (await machineFileState(this.fileCalls(environmentId) ?? {}, record, this.machineFileLimit(view.activeThreadId, viewId))).state;
  }
  /** Takes the files of other machines along with a message: their bytes as they are now, as attachments on the chat's own server. `ids` gets each one as soon as it is there. */
  private async copyMachineFiles(records: ReadonlyArray<MachineFileRecord>, threadId: string | undefined, viewId: string, ids: string[]): Promise<ReadonlyArray<SentMachineFile>> {
    if (!records.length) return [];
    const view = this.requireView(viewId), config = threadId ? this.configForThread(threadId) : this.draftConfig(view);
    if (!forkFeatureEnabled("filesOfMachines", this.forkOn, config?.environment?.serverVersion)) throw new Error("The T3 Code that runs this chat cannot take files of other machines. Update it, or remove the file.");
    const environmentId = this.attachmentEnvironment(threadId, viewId)!, target = this.remoteTarget(environmentId), limit = this.machineFileLimit(threadId, viewId), projects = this.projectsOnMachines();
    const read = await Promise.all(records.map(async (record) => {
      const { file, environmentId: machine } = record;
      if (file.kind === "directory") return { record };
      if (this.machineAway(machine)) throw new Error(`${file.machine} is not connected, so ${machineFileName(file)} cannot be copied. Connect it or remove the file, then send again.`);
      if (!this.filesReadable(machine)) throw new Error(machineFileNote("denied", file.machine));
      // A record comes from the page, so it can name no folder but a project's.
      if (!projects.some((project) => project.environmentId === machine && project.workspaceRoot === file.cwd)) throw new Error(`The project of ${machineFileName(file)} is no longer on ${file.machine}.`);
      return { record, bytes: await readMachineFile(this.fileCalls(machine) ?? {}, record, limit) };
    }));
    const files: SentMachineFile[] = [];
    for (const { record, bytes: content } of read) {
      if (!content) { files.push({ record }); continue; }
      const { bytes, mimeType } = content;
      // Always a file, never a picture: a picture has a number and a label of its own in the text.
      const attachment = await this.client.uploadAttachment({ type: "file", name: machineFileCopyName(record.file), mimeType, sizeBytes: bytes.byteLength }, bytes, target);
      this.uploads.set(attachment.id, { attachment, environmentId, owners: new Set([viewId]), sent: false }); ids.push(attachment.id);
      files.push({ record, copy: { contextId: randomUUID(), attachment } });
    }
    return files;
  }
  async composerSuggestions(kind: string, query: string, atPromptStart: boolean, viewId = SIDEBAR_VIEW_ID): Promise<ReadonlyArray<ComposerSuggestion>> {
    const view = this.requireView(viewId);
    if (query.length > 256) throw new Error("Suggestion query is too long.");
    const thread = this.findThread(view.activeThreadId);
    const draft = this.conversationDraft(view);
    // Another machine's files, commands and skills come from its own server, in its own checkout.
    const machine = thread ? this.remoteThread(thread.id)?.environmentId : draft.environmentId;
    let remote: ReturnType<NonNullable<HostTransport["environmentCalls"]>> | undefined;
    try { remote = machine ? this.client.environmentCalls?.(machine) : undefined; } catch { /* A machine that is away offers no suggestions until it reconnects. */ }
    const chosen = !thread && draft.workspace?.type === "existing" ? draft.workspace.path : undefined;
    const cwd = machine ? thread?.worktreePath ?? chosen ?? this.visibleProjects().find((project) => project.id === (thread?.projectId ?? draft.projectId))?.workspaceRoot ?? null : this.referenceRoot(viewId) ?? draft.workspaceRoot;
    const filter = parseMentionFilter(kind === "path" ? query : "");
    if (kind === "path") {
      query = filter.query;
      if (filter.stage !== "search") return [];
      if (filter.machine !== null) {
        const machines = this.fileMachines(viewId), named = machineNamed(machines, filter.machine);
        if (!named?.here) {
          const block = mentionBlock(filter, { kinds: ["file"], machines });
          if (block || !named?.cwd) throw new Error(block ?? "That machine is not available.");
          return this.filesOnMachine(named, named.cwd, query, viewId);
        }
      }
    }
    const selection = thread?.modelSelection ?? draft.modelSelection;
    const instanceId = selection?.instanceId;
    const sideChats: ComposerSuggestion[] = kind === "path" && searchesKind(filter, "session") && thread && !thread.archivedAt && this.sideChatReason(thread) === null
      ? this.sideChatsOf(thread.id).filter(child => !child.archivedAt && this.hasUserMessage(child) && child.title.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a, b) => DateTime.toEpochMillis(b.updatedAt) - DateTime.toEpochMillis(a.updatedAt))
        .slice(0, filter.kind === "session" ? FILTERED_RESULT_LIMIT : 10).map(child => {
          const minutes = Math.max(0, Math.floor((Date.now() - DateTime.toEpochMillis(child.updatedAt)) / 60_000));
          const time = minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
          const environmentId = EnvironmentId.make(this.attachmentEnvironment(child.id)!);
          const working = threadIsWorking({ status: child.status, activityRunStatus: child.activityRunStatus ?? null }) || this.acceptedMessages.has(child.id);
          return { id: `thread:${child.id}`, kind: "thread", label: child.title, description: `Side chat · ${working ? "Working" : time}`,
            value: child.id, threadContext: threadContextRecord({ environmentId, threadId: child.id }, child.title) };
        }) : [];
    // In T3 Code's order: chats, models, projects, files.
    const named = kind !== "path" ? [] : [...sideChats, ...(searchesKind(filter, "model") ? modelSuggestions((thread ? this.configForThread(thread.id) : this.draftConfig(view))?.providers ?? [], query, filter.kind === "model") : []),
      ...(searchesKind(filter, "project") ? this.projectsBeside(viewId, query, filter.kind === "project") : [])];
    if (kind === "path" && !searchesKind(filter, "file")) return named;
    if (kind === "path" && machine) {
      if (!cwd || !remote) return named;
      const result = await remote.searchPaths(cwd, query).catch(error => { if (!named.length) throw error; return { entries: [] }; });
      this.requireView(viewId);
      // Repository-relative paths mean the same file on that machine; links still open the local copy when there is one.
      return [...named, ...result.entries.map(entry => {
        const path = pathsLike(cwd).resolve(cwd, entry.path), uri = fileUrlOf(path), value = entry.path.replaceAll("\\", "/");
        return { id: `path:${entry.kind}:${machine}:${path}`, kind: entry.kind, value, uri, label: basename(entry.path), description: value.includes("/") ? value.slice(0, value.lastIndexOf("/")) : "" };
      })].slice(0, 100);
    }
    if (kind === "path") {
      if (!cwd) return named;
      const projectId = thread?.projectId ?? draft.projectId;
      const projectRoot = this.visibleProjects().find(p => p.id === projectId)?.workspaceRoot;
      const common = projectRoot ? this.repositoryIdentities.get(this.pathIdentity(projectRoot)) : undefined;
      const sources = [cwd, ...this.workspaceRoots().filter(path => projectRoot && (this.pathIdentity(path) === this.pathIdentity(projectRoot) || common !== undefined && this.repositoryIdentities.get(this.pathIdentity(path)) === common)),
        ...(this.worktrees?.snapshot().items.filter(w => w.projectId === projectId && !w.missing).map(w => w.path) ?? [])];
      const roots = [...new Set(sources.map(path => this.pathIdentity(path)))].slice(0, 20);
      const results = await Promise.allSettled(roots.map(async root => ({ root, result: await this.client.searchPaths(root, query) })));
      this.requireView(viewId);
      const available = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      if (!named.length && !available.length && results[0]?.status === "rejected") throw results[0].reason;
      // Each absolute URI identifies its source checkout even when two files share a name.
      return [...named, ...available.flatMap(({ root, result }) => result.entries.map(entry => {
        const path = resolve(root, entry.path), uri = pathToFileURL(path).toString();
        const value = this.referenceForView({ type: "file", path, uri, label: entry.path }, viewId).label;
        return { id: `path:${entry.kind}:${path}`, kind: entry.kind, value, uri, label: basename(entry.path), description: value.includes("/") ? value.slice(0, value.lastIndexOf("/")) : "" };
      }))].slice(0, 100);
    }
    if (kind !== "slash-command" && kind !== "skill") throw new Error("Unknown composer trigger.");
    const config = () => machine ? this.client.configForEnvironment?.(machine) ?? null : this.client.config;
    let provider = config()?.providers.find((provider) => provider.instanceId === instanceId);
    const workspaceSnapshot = provider?.workspaceSnapshots?.find((snapshot) => snapshot.cwd === cwd);
    if (instanceId && cwd && (!machine || remote) && (!workspaceSnapshot || workspaceSnapshot.slashCommandsPending || !isProviderWorkspaceSnapshotCurrent(workspaceSnapshot, Date.now()))) {
      const key = `${machine ?? ""}:${instanceId}:${cwd}`;
      const pending = this.workspaceRefreshes.get(key) ?? (remote ? remote.refreshProviders(instanceId, cwd) : this.client.refreshProviders(instanceId, cwd)).finally(() => this.workspaceRefreshes.delete(key));
      this.workspaceRefreshes.set(key, pending);
      await pending;
      provider = config()?.providers.find((provider) => provider.instanceId === instanceId);
    }
    this.requireView(viewId);
    const items = slashSuggestions(provider, cwd, kind === "skill" ? `skill:${query}` : query, atPromptStart, this.sideChatReason(thread) === null, !!thread && !thread.activeRunId && this.latestForkRow(thread.id) !== undefined);
    return kind === "skill" ? items.filter((item) => item.kind === "skill") : items;
  }
  async refreshUsage(instanceId?: string): Promise<void> { await this.client.refreshProviders(instanceId); this.emit(); }
  /** True while any view is sending or any live thread is running, so background work can stay out of the way. */
  get busy(): boolean {
    // Archived threads are visible but cannot run, and a stale activeRunId on one would pin this on forever.
    return [...this.views.values()].some((view) => view.sending)
      || this.visibleThreads().some((thread) => !thread.archivedAt && Boolean(thread.activeRunId));
  }
  reorderPins(id: string, beforeId: string | null): Promise<void> {
    return this.enqueue(async () => {
      const thread = this.requireThread(id);
      if (!thread.pinnedAt || thread.archivedAt) throw new Error("Only active pinned threads can be reordered.");
      const allPins = sortPinnedThreadsByOrderKey(this.visibleThreads().filter(entry => entry.pinnedAt && !entry.archivedAt).map(entry => ({
        id: entry.id,
        pinOrderKey: entry.pinOrderKey,
        createdAt: DateTime.formatIso(entry.createdAt),
        environmentId: this.remoteThread(entry.id)?.environmentId ?? this.server?.descriptor.environmentId ?? "",
      })));
      const visibleIds = new Set(this.snapshot().threads.filter(entry => !entry.hiddenByTag).map(entry => entry.id));
      const pins = allPins.filter(entry => visibleIds.has(entry.id));
      if (!visibleIds.has(id)) throw new Error("This pinned thread is hidden by tag settings.");
      if (beforeId === id) return;
      if (beforeId !== null && !pins.some(entry => entry.id === beforeId)) throw new Error("The destination thread is no longer pinned.");
      const order = pins.filter(entry => entry.id !== id).map(entry => entry.id);
      order.splice(beforeId === null ? order.length : order.indexOf(beforeId as typeof thread.id), 0, thread.id);
      for (const assignment of planPinnedReorder({ orderedIds: order, keysById: new Map(allPins.map(entry => [entry.id, entry.pinOrderKey])), movedId: id })) {
        await this.client.dispatch({ type: "thread.pin.reorder", commandId: randomUUID(), threadId: assignment.id, orderKey: assignment.orderKey });
      }
      this.shell = await this.client.snapshotShell();
    });
  }
  private stoppableSubagent(agent: OrchestrationV2ThreadProjection["subagents"][number]): boolean {
    const childId = agent.remoteChild?.threadId ?? agent.childThreadId;
    const child = childId && (!agent.remoteChild || this.remoteThread(childId)?.environmentId === agent.remoteChild.environmentId) ? this.findThread(childId) : undefined;
    return canStopSubagent(agent, child);
  }
  async stopSubagent(id: string, subagentId: string, name: string | null): Promise<void> {
    const send = this.stopSender(id, { subagentId }, name);
    return this.enqueue(async () => {
      this.requireThread(id);
      const projection = this.boundThread(id)?.projection ?? await this.client.getThreadProjection(id);
      const agent = projection.subagents.find(entry => entry.id === subagentId);
      if (!agent || !this.stoppableSubagent(agent)) throw new Error("This subagent cannot be stopped.");
      let parentStopError: unknown;
      if (agent.runId !== null) {
        try { await send({ type: "subagent.stop", commandId: randomUUID(), threadId: id, runId: agent.runId, subagentId: agent.id }); }
        catch (error) { if (agent.origin !== "app_owned") throw error; parentStopError = error; }
      }
      // App-owned tasks also stop their child, including a remote child on its owning machine.
      if (agent.origin === "app_owned") {
        const childId = agent.remoteChild?.threadId ?? agent.childThreadId;
        if (childId && this.findThread(childId) && (!agent.remoteChild || this.remoteThread(childId)?.environmentId === agent.remoteChild.environmentId))
          await send({ type: "thread.stop", commandId: randomUUID(), threadId: childId });
        else if (parentStopError) throw parentStopError;
        else if (agent.runId === null) throw new Error("This subagent's owning environment is unavailable.");
      }
    });
  }
  queueAction(id: string, action: string, runId: string | undefined, text: string | undefined, beforeRunId: string | null | undefined, viewId = SIDEBAR_VIEW_ID, choice?: string, /** The version of the text that was opened to be edited. */ writtenAt?: string): Promise<void> {
    return this.enqueue(async () => {
      this.requireView(viewId); this.requireThread(id);
      if (action === "release") {
        const own = this.queueEdits.get(viewId); if (own?.threadId === id && own.runId === runId) this.queueEdits.delete(viewId);
        if (runId) await this.client.dispatch({ type: "queued-run.hold-for-edit", commandId: randomUUID(), threadId: id, runId, held: false }); return;
      }
      const projection = this.boundThread(id)?.projection;
      if (!projection) throw new Error("This conversation's queue is not available.");
      const workflow = deriveThreadQueueWorkflowState(projection);
      const command = { commandId: randomUUID(), threadId: id };
      if (action === "resume") {
        if (!workflow.isHeld) throw new Error("This queue is not paused.");
        await this.client.dispatch({ ...command, type: "queue.resume" }); return;
      }
      if (action === "together") {
        const known = queuedSendChoices(workflow.queuedRuns).find((entry) => entry === choice);
        if (!known || !this.queueAbilities(id).together) throw new Error("These messages can't be sent together any more.");
        await this.client.dispatch({ ...command, type: "queue.send-together", choice: known }); return;
      }
      const entry = workflow.queuedRuns.find((entry) => entry.run.id === runId);
      if (!entry) throw new Error("This message is no longer queued.");
      if (action === "hold") {
        // One message at a time in a page: opening another lets the first one go.
        const other = this.queueEdits.get(viewId); if (other && other.runId !== entry.run.id) await this.endQueueEdit(viewId).catch(() => undefined);
        await this.client.dispatch({ ...command, type: "queued-run.hold-for-edit", runId: entry.run.id, held: true });
        this.queueEdits.set(viewId, { threadId: id, runId: entry.run.id }); return;
      }
      if (action === "start") {
        if (!workflow.canSendNow) throw new Error("Wait for the current turn to finish before starting a queued message.");
        await this.client.dispatch({ ...command, type: "queued-run.start", runId: entry.run.id });
      } else if (action === "steer") {
        if (!workflow.canPromoteToSteer || !workflow.activeRun) throw new Error("This provider cannot steer the current turn.");
        await this.client.dispatch({ ...command, type: "queued-message.promote-to-steer", queuedRunId: entry.run.id, targetRunId: workflow.activeRun.id });
      } else if (action === "cancel") await this.client.dispatch({ ...command, type: "queued-run.cancel", runId: entry.run.id });
      else if (action === "edit") {
        if (!text?.trim()) throw new Error("Enter a queued message.");
        if (parseSideChatMessage(text)) throw new Error("A queued message can't move to a side chat. Remove /side or /btw to save it.");
        const kept = entry.context && withoutRemovedMachineFiles(text, entry.context, entry.attachments);
        const edited = kept ? renumberSent(text, kept.context) : { text };
        const files = kept && "context" in edited ? inPictureOrder(kept.attachments, edited.context) : entry.attachments;
        const own = this.queueEdits.get(viewId), opened = own?.runId === entry.run.id && writtenAt ? DateTime.makeUnsafe(writtenAt) : undefined;
        try { await this.client.dispatch({ ...command, type: "queued-run.edit", runId: entry.run.id, ...(opened ? { openedMessageUpdatedAt: opened } : {}), ...edited, ...(files.length !== entry.attachments.length || files.some((file, index) => file !== entry.attachments[index]) ? { attachments: files } : {}) }); }
        catch (cause) {
          const written = this.boundThread(id)?.projection?.messages.find((message) => message.id === entry.run.userMessageId)?.updatedAt;
          if (opened && written && !DateTime.Equivalence(written, opened)) throw new Error("This message was changed in another window or device. Copy what you want to keep, cancel, and edit it again.");
          throw cause;
        }
        // Saving ends the hold.
        if (own?.runId === entry.run.id) this.queueEdits.delete(viewId);
      } else if (action === "reorder") {
        if (workflow.queuedRuns.length < 2) throw new Error("This provider cannot reorder queued messages.");
        if (beforeRunId !== null && !workflow.queuedRuns.some((entry) => entry.run.id === beforeRunId)) throw new Error("The destination message is no longer queued.");
        await this.client.dispatch({ ...command, type: "queued-run.reorder", runId: entry.run.id, beforeRunId });
      } else throw new Error("Unknown queue action.");
    });
  }
  async prepareTurnDiff(id: string, sourceId: string, itemId: string, viewId = SIDEBAR_VIEW_ID): Promise<TurnDiff> {
    this.requireView(viewId); this.requireThread(id); this.requireThread(sourceId); this.assertLocalThread(sourceId, "Saved turn diffs");
    const row = this.boundThread(id)?.projection?.visibleTurnItems.find((row) => row.sourceThreadId === sourceId && row.sourceItemId === itemId);
    if (row?.item.type !== "checkpoint") throw new Error("The selected item is not a saved turn checkpoint.");
    const projection = await this.client.getThreadProjection(sourceId);
    const range = turnCheckpointRange(projection, row.item.checkpointId);
    const checkpointId = row.item.checkpointId;
    const checkpoint = projection.checkpoints.find((entry) => entry.id === checkpointId);
    const run = projection.runs.find((entry) => entry.id === checkpoint?.runId);
    const baseline = run?.userMessageId ? await this.client.findTurnBaseline(range.cwd, sourceId, run.userMessageId) : null;
    if (!baseline) throw new Error("Agent-only diff unavailable: no snapshot was saved before this response. Older, queued, steered, and externally started responses may include manual edits in their checkpoint totals.");
    const patch = await this.client.getSavedTurnDiff({ ...range, baseRef: baseline });
    this.requireView(viewId); this.requireThread(id); this.requireThread(sourceId);
    const files = turnDiffFiles(patch);
    const branch = await currentBranch(range.cwd).catch(() => "");
    return { ...range, ...(branch ? { branch } : {}), baseRef: baseline, files };
  }
  /** Merges recorded against `sourceId`'s checkout, attached to the specific checkpoint being diffed. */
  private async mergesForCheckpoint(sourceId: string, checkpointId: string): Promise<ReadonlyArray<MergeRecord>> {
    const store = this.worktrees?.merges;
    if (!store) return [];
    const merges = await store.forThread(sourceId);
    if (!merges.length) return [];
    const projection = await this.client.getThreadProjection(sourceId);
    const turns = projection.checkpoints.filter((checkpoint) => checkpoint.status === "ready" && checkpoint.appRunOrdinal !== null)
      .map((checkpoint) => ({ id: checkpoint.id, capturedAtMs: DateTime.toEpochMillis(checkpoint.capturedAt) }));
    return attachMergesToTurns(merges, turns, null).get(checkpointId) ?? [];
  }
  async turnDiffMerges(id: string, sourceId: string, itemId: string, viewId = SIDEBAR_VIEW_ID): Promise<ReadonlyArray<MergeRecord>> {
    this.requireView(viewId); this.requireThread(id); this.requireThread(sourceId);
    if (this.remoteThread(sourceId)) return [];
    const row = this.boundThread(id)?.projection?.visibleTurnItems.find((row) => row.sourceThreadId === sourceId && row.sourceItemId === itemId);
    if (row?.item.type !== "checkpoint") return [];
    return this.mergesForCheckpoint(sourceId, row.item.checkpointId);
  }
  /** Fallback single-file view: no "before" snapshot is kept for a merge, only the patch that was applied. */
  async mergePatchFile(threadId: string, appliedAt: string, path: string): Promise<{ cwd: string; sourceTitle: string; patchText: string }> {
    this.requireThread(threadId); this.assertLocalThread(threadId, "Worktree merges");
    const store = this.worktrees?.merges;
    if (!store) throw new Error("Worktree merges are unavailable.");
    const record = (await store.forThread(threadId)).find((entry) => entry.appliedAt === appliedAt);
    if (!record) throw new Error("This merge record is no longer available.");
    const section = extractFilePatch(await store.readPatch(record), path);
    if (!section) throw new Error("This file is not part of the recorded merge patch.");
    return { cwd: record.cwd, sourceTitle: record.sourceTitle, patchText: section };
  }
  async loadTurnDiffFile(diff: TurnDiff, file: TurnDiffFile, viewId = SIDEBAR_VIEW_ID) {
    this.requireView(viewId); this.requireThread(diff.threadId); this.assertLocalThread(diff.threadId, "Saved turn diffs");
    const result = await this.client.getDiffFileContents(turnDiffFileRequest(diff, file));
    this.requireView(viewId); this.requireThread(diff.threadId);
    return result;
  }
  async mcpAppRequest(id: string, source: ChatAssetSource, method: string, params: unknown, native: McpAppNativePort, viewId = SIDEBAR_VIEW_ID) {
    const scope = () => {
      this.requireView(viewId); this.requireThread(id);
      const row = this.boundThread(id)?.projection?.visibleTurnItems.find((row) => row.sourceThreadId === source.sourceThreadId && row.sourceItemId === source.itemId);
      const app = row?.item.type === "dynamic_tool" ? mcpAppFromToolItem(row.item) : undefined;
      if (!row || !app) throw new Error("This tool call has no MCP app in this conversation.");
      return { row, app };
    };
    const { row, app } = scope();
    if (method === "tool-call") {
      const detail = await this.client.getTurnItem(source.sourceThreadId, source.itemId);
      scope();
      const item = detail.item ?? row.item;
      if (item.type !== "dynamic_tool") throw new Error("This tool call has no MCP app.");
      return { arguments: item.input, result: (item.output as { result?: unknown } | undefined)?.result };
    }
    return relayMcpAppRequest(this.client, { threadId: source.sourceThreadId, itemId: source.itemId, conversationThreadId: id }, app, method, params, {
      ...native,
      // Revalidate after native dialogs before any side effect.
      confirm: async (message) => { const approved = await native.confirm(message); scope(); return approved; },
      ...(native.confirmTool ? { confirmTool: async (message: string) => { const decision = await native.confirmTool!(message); scope(); return decision; } } : {}),
      sendMessage: async (text) => { scope(); await this.sendMessage(text, id, viewId); },
    });
  }
  /** That PDF of this conversation; by its name alone the latest. */
  attachedPdf(id: string, { name, attachmentId }: AttachedFile): { readonly source: ChatAssetSource; readonly attachment: AttachedPdf } | undefined {
    const rows = this.boundThread(id)?.projection?.visibleTurnItems ?? [];
    for (const { sourceThreadId, item } of [...rows].reverse()) {
      const attachment = attachmentsOf(item).find((file) => isPdf(file) && (attachmentId ? file.id === attachmentId : pdfFileName(file.name) === name));
      if (attachment) return { source: { sourceThreadId, itemId: item.id }, attachment: { attachmentId: attachment.id, name: attachment.name } };
    }
    return undefined;
  }
  async chatAsset(id: string, source: ChatAssetSource, reference: ChatAssetReference, viewId = SIDEBAR_VIEW_ID) {
    this.requireView(viewId); this.requireThread(id);
    const row = this.boundThread(id)?.projection?.visibleTurnItems.find((row) => row.sourceThreadId === source.sourceThreadId
      && (row.sourceItemId === source.itemId || row.item.type === "user_input_request" && row.item.requestId === source.itemId));
    const opened = [...this.openedQuestions.values()].find((entry) => entry.id === id && entry.sourceThreadId === source.sourceThreadId && (entry.item.id === source.itemId || entry.item.requestId === source.itemId))?.item;
    if (!row && !opened && reference.kind === "attachment" && source.sourceThreadId === id) {
      const guestShare = this.boundThread(id)?.projection?.thread.guestShare;
      const message = guestShare?.messages.find((message) => message.id === source.itemId && message.status === "pending");
      const attachment = message?.attachments?.find((attachment) => attachment.id === reference.attachmentId);
      if (!attachment) throw new Error("This attachment does not belong to the selected guest message.");
      const result = await this.client.createAssetUrl({ _tag: "attachment", attachmentId: attachment.id, fileName: attachment.name, mimeType: attachment.mimeType, disposition: "inline" }, id);
      this.requireView(viewId); this.requireThread(id);
      return result;
    }
    if (!row && !opened) throw new Error("The visual's message is no longer available. Load its history and try again.");
    const item = opened ?? row!.item;
    let resource: Parameters<HostTransport["createAssetUrl"]>[0];
    if (reference.kind === "html") {
      const visual = item.type === "user_input_request" ? questionContextParts(item).flatMap(part => part.type === "html" && part.attachmentId === reference.attachmentId ? [part] : [])[0]
        : htmlVisual(encodeTurnItem(item));
      if (!visual) throw new Error("This item has no rendered HTML page.");
      resource = { _tag: "attachment", attachmentId: visual.attachmentId, fileName: "visualization.html", mimeType: "text/html", disposition: "inline" };
    } else if (reference.kind === "mcp-app") {
      const app = item.type === "dynamic_tool" ? mcpAppFromToolItem(item) : undefined;
      if (!app) throw new Error("This item has no MCP app.");
      resource = { _tag: "attachment", attachmentId: app.attachmentId, fileName: mcpAppFileName(app), mimeType: "text/html", disposition: "inline", renderIntent: "mcp-app" };
    } else if (reference.kind === "tool-output-image") {
      // MCP and OpenCode tools return image blocks in their own output (T3 0.1.8). The server
      // addresses them by position, so the index must name an image this very item produced.
      const images = turnItemOutputImages(item);
      const image = images[reference.index];
      if (!image) throw new Error("This image does not belong to the selected tool result.");
      resource = image;
    } else if (reference.kind === "attachment") {
      const attachment = attachmentsOf(item).find((entry) => entry.id === reference.attachmentId);
      if (!attachment) throw new Error("This attachment does not belong to the selected message.");
      resource = { _tag: "attachment", attachmentId: attachment.id, fileName: attachment.name, mimeType: attachment.mimeType, disposition: "inline" };
    } else {
      const text = "text" in item && typeof item.text === "string" ? item.text : item.type === "subagent" ? item.result ?? item.progress ?? item.prompt
        : item.type === "user_input_request" ? questionContextParts(item).map(part => part.type === "markdown" ? part.markdown : "").join("\n") : "";
      if (!text.includes(reference.path) && !text.includes(encodeURI(reference.path)) && !(item.type === "dynamic_tool" && item.viewedImagePath === reference.path)) throw new Error("This media reference does not belong to the selected message.");
      const thread = this.findThread(source.sourceThreadId) ?? this.requireThread(id);
      const cwd = this.workspaceForThread(thread.id) ?? undefined;
      const media = classifyMarkdownImageSource(reference.path, cwd);
      if (media._tag !== "WorkspaceFile") throw new Error("Unsupported local media reference.");
      resource = { _tag: "media-file", threadId: ThreadId.make(source.sourceThreadId), path: media.path };
    }
    const result = await this.client.createAssetUrl(resource, source.sourceThreadId);
    this.requireView(viewId); this.requireThread(id);
    return result;
  }
  private presentItem(item: OrchestrationV2TurnItem): Omit<TranscriptItem, "key" | "sourceThreadId"> {
    const cached = this.encodedItems.get(item);
    if (cached) return cached;
    const tool = resolveWorkEntryToolPresentation({ label: item.title ?? item.type, structuredPayload: item });
    const result = { item: encodeTurnItem(item), toolLabel: tool?.displayName ?? null,
      output: turnItemOutputText(item), needsDetail: turnItemNeedsDetailFetch(item) };
    this.encodedItems.set(item, result); return result;
  }
  // Shell pushes for unrelated sessions must not invalidate a long conversation. Fork
  // and rewind depend on active runs, inherited rows on their source, and Stop on children.
  private transcriptInputs(sources: Set<string>, threads: ReadonlyMap<string, OrchestrationV2ThreadShell>) {
    const inputs: unknown[] = [];
    for (const id of sources) {
      const source = this.boundThread(id)?.projection;
      inputs.push(threads.has(id), threads.get(id)?.activeRunId, source?.runs, source?.subagents);
      for (const agent of source?.subagents ?? []) {
        const child = agent.remoteChild?.threadId ?? agent.childThreadId;
        if (child) inputs.push(threads.get(child), this.remoteThread(child)?.environmentId);
      }
    }
    return inputs;
  }
  private transcript(presentation: NonNullable<ThreadState["presentation"]>, threads: ReadonlyMap<string, OrchestrationV2ThreadShell>) {
    const { projection, transcript: cached } = presentation;
    const revision = this.memo("transcriptRevision", [threads], () => Symbol());
    if (cached && cached.revision !== revision) {
      const inputs = this.transcriptInputs(cached.sources, threads);
      if (inputs.length === cached.inputs.length && inputs.every((value, i) => value === cached.inputs[i])) cached.revision = revision;
    }
    if (cached?.revision === revision) {
      if (cached.dirty.size) {
        const replacements = new Map<number, TranscriptItem>();
        for (const index of cached.dirty) {
          replacements.set(cached.positions[index]!, this.presentRow(projection, projection.visibleTurnItems[index]!, threads));
        }
        cached.rows = replaceTranscriptRows(cached.rows, replacements);
        cached.dirty.clear();
      }
      return cached.rows;
    }
    const rows: TranscriptItem[] = [], positions: number[] = [];
    const sources = new Set<string>([projection.thread.id]);
    for (const row of this.projectQuestionHistory(projection)) {
      positions.push(rows.length);
      if (turnItemIsWorkspacePreparation(row.item)) continue;
      sources.add(row.sourceThreadId);
      rows.push(this.presentRow(projection, row, threads));
    }
    presentation.transcript = { rows, positions, sources, dirty: new Set(), revision, inputs: this.transcriptInputs(sources, threads) };
    return rows;
  }
  private presentRow(projection: OrchestrationV2ThreadProjection, row: OrchestrationV2ThreadProjection["visibleTurnItems"][number], threads: ReadonlyMap<string, OrchestrationV2ThreadShell>) {
    const source = this.boundThread(row.sourceThreadId)?.projection ?? projection;
    const status = row.item.type === "checkpoint" && row.item.runId ? indexBy(source.runs, "id", run => run.id as string).get(row.item.runId)?.status : undefined;
    const agent = row.item.type === "subagent" ? indexBy(source.subagents, "id", agent => agent.id as string).get(row.item.subagentId) : undefined;
    return this.stableRow({ ...(agent && this.stoppableSubagent(agent) ? { stopSubagent: { threadId: row.sourceThreadId, subagentId: agent.id } } : {}),
      key: `${row.sourceThreadId}:${row.sourceItemId}`, sourceThreadId: row.sourceThreadId, sourceItemId: row.sourceItemId, visibility: row.visibility,
      ...this.presentItem(row.item), canFork: threads.has(row.sourceThreadId) && this.canForkRow(projection, row, threads),
      ...(status ? { checkpointRunStatus: status } : {}),
      ...(row.item.type === "user_message" && this.sentByOther(source, row.item) ? { fromOther: true } : {}),
      ...this.transcriptRevertFields(projection, row, projection.thread.id, threads),
    });
  }
  /** A message of an older page can come without its own record, but the item names its sender too. */
  private sentByOther({ messages }: OrchestrationV2ThreadProjection, item: Extract<OrchestrationV2TurnItem, { type: "user_message" }>): boolean {
    const message = indexBy(messages, "id", ({ id }) => id as string).get(item.messageId);
    return !!item.senderThreadId || !!item.linkedSender || resolveUserMessagePresentation({ role: "user", id: item.messageId, text: item.text, context: item.context, scheduledTaskId: item.scheduledTaskId, ...(message ? { createdBy: message.createdBy, creationSource: message.creationSource } : {}) }).attribution !== null;
  }
  /** Reuses the previous row object when nothing in it changed, so the bridge can send only changed rows. */
  private stableRow(row: TranscriptItem): TranscriptItem {
    const previous = this.transcriptRows.get(row.item);
    if (previous && (Object.keys(row) as Array<keyof TranscriptItem>).every((key) => previous[key] === row[key]) && Object.keys(previous).length === Object.keys(row).length) return previous;
    this.transcriptRows.set(row.item, row); return row;
  }
  /** This client's own display settings, read live: none of them waits for the server. */
  private clientDisplay() {
    return {
      searchPreferences: this.searchPreferences,
      messageNavigation: resolveMessageNavigation(this.options.messageNavigation?.()), sendShortcut: resolveSendShortcut(this.options.sendShortcut?.()),
      broadcastMode: this.options.broadcastMode?.() === true, resizePictures: this.options.resizePictures?.() !== false, justifiedText: this.options.justifiedText?.() !== false, describePictures: this.options.describePictures?.() === true, cutTakes: this.options.cutTakes?.() ?? { named: true, unnamed: true }, questionOpensAs: parseQuestionOpensAs(this.options.questionOpensAs?.()), taskDefaultSpeed: resolveTaskDefaultSpeed(this.options.taskDefaultSpeed?.()),
      usagePanelAccounts: resolveAccountsDisplay(this.options.usagePanelAccounts?.() ?? this.usagePanelAccounts),
      dateFormat: resolveDateFormat(this.options.dateFormat?.()), timeFormat: resolveTimeFormat(this.options.timeFormat?.()),
      appearance: resolveAppearance(this.options.appearance?.() ?? DEFAULT_APPEARANCE),
    } satisfies Partial<HostStateSnapshot>;
  }
  snapshot(viewId = SIDEBAR_VIEW_ID): HostStateSnapshot {
    // Listeners of one emit (bridge push, tab titles, status bar) share each view's snapshot.
    const cached = this.emitting?.get(viewId);
    if (cached) return cached;
    const retained = this.recovery?.views.get(viewId);
    // The retained conversation stays as it was, but settings of this client (broadcast mode above all) apply now.
    if (retained) {
      const { fork, answering, ...rest } = retained;
      return { ...rest, ...(fork && this.forkOn ? { fork } : {}), ...this.answering(viewId, answering), ...this.clientDisplay(), revision: this.revision, reconnecting: true };
    }
    const start = performance.now();
    const state = this.buildSnapshot(viewId);
    const elapsed = performance.now() - start;
    if (elapsed > 250) this.logSlow("snapshot", elapsed, state.transcript.length);
    this.emitting?.set(viewId, state); return state;
  }
  readonly workspaces = new WorkspaceStore({
    local: () => this.client.connected ? this.client.config : null,
    others: () => {
      const settings = this.client.config?.settings;
      return (this.client.remoteStatuses?.() ?? []).flatMap(({ environmentId: id, enabled, state }) => {
        const config = enabled && state === "connected" ? this.client.configForEnvironment?.(id) : null;
        // Only the user's own machines keep the same entries; the local server knows which ones are.
        return config?.environment?.capabilities?.everywhereSettings === true && !isRemovedMachine(settings?.everywhere ?? {}, id) && settings?.ownMachines?.some((own) => own === id) ? [{ id, config }] : [];
      });
    },
    projects: () => this.projectsOnMachines(),
    connected: () => new Set([...(this.server ? [this.server.descriptor.environmentId] : []), ...(this.client.remoteStatuses?.() ?? []).flatMap(({ environmentId, state }) => state === "connected" ? [environmentId] : [])]),
    label: (machine) => machine === this.server?.descriptor.environmentId ? this.localLabel() ?? this.server.descriptor.label : this.client.remoteStatuses?.().find(({ environmentId }) => environmentId === machine)?.label,
    save: async (entries, machine) => {
      const transport = machine ? this.client.environmentCalls?.(machine) : this.client;
      if (!transport?.updateSettings) throw new Error("Workspaces are unavailable on this connection.");
      if (Object.keys(entries).length) await transport.updateSettings({ everywhere: entries });
      if (!machine) this.emit();
    },
  });
  /** Whether the lists are complete, so a workspace's folders can be told from it. */
  get workspacesReady(): boolean { return this.forkOn && this.phase === "ready" && this.workspaces.available; }
  /** The folder a repository is copied to on this computer unless the user names another. */
  localCloneDestination(url: string): string {
    return getCloneDestinationPath(getAddProjectInitialQuery(this.client.config?.settings?.addProjectBaseDirectory), getCloneDirectoryName(url));
  }
  /** Copies a repository to this computer through its own T3 Code, which lists it as a project. Resolves to its folder. */
  async cloneHere(input: { readonly title: string; readonly url: string; readonly destination: string }, onProgress: (progress: LocalCloneProgress) => void, signal: AbortSignal, retry?: CloneAttempt): Promise<{ readonly projectId: string; readonly folder: string }> {
    const calls = this.client.localCalls?.();
    if (!calls || !this.client.connected) throw new Error("Connect to T3 Code first.");
    if (this.client.config?.environment?.capabilities?.projectCloneTracking !== true) throw new Error("This T3 Code cannot copy repositories. Update it, then try again.");
    if (this.localScopes.length && !this.localScopes.includes("source-control:write")) throw new Error("This sign-in may not copy repositories. Run “Pair with T3 Server”, then try again.");
    let folder: string | undefined;
    const { projectId } = await followClone(calls, retry, async () => {
      // False: it no longer knows the failed copy, as after a restart, so this is a new one.
      if (retry && (await calls.retryProjectClone(retry.projectId)).applied) return { projectId: retry.projectId };
      const started = await calls.startProjectClone({ projectId: randomUUID(), title: input.title, createdAt: new Date().toISOString(), remoteUrl: input.url, destinationPath: input.destination, protocol: cloneUrlProtocol(input.url) ?? "https" });
      folder = started.cwd;
      return { projectId: started.projectId };
    }, onProgress, signal, () => this.client.connected);
    this.shell = await this.client.snapshotShell(); this.emit();
    folder ??= this.shell.projects.find((project) => project.id === projectId)?.workspaceRoot;
    if (!folder) throw new Error("T3 Code did not say where it copied the repository to.");
    return { projectId, folder };
  }
  private get forkOn(): boolean { return this.options.forkFeaturesEnabled?.() === true; }
  /** Every project of the connected machines, with the machine it is on. */
  projectsOnMachines(): ReadonlyArray<MachineProject> {
    return this.memo("machineProjects", [this.shell, this.server, this.client.config], () => (this.shell?.projects ?? []).map((project): MachineProject => {
      const remote = this.remoteProject(project.id)?.environmentId;
      return { environmentId: EnvironmentId.make(remote ?? this.server?.descriptor.environmentId ?? "local"), id: project.id, title: project.title, workspaceRoot: project.workspaceRoot,
        hasCustomTitle: project.hasCustomTitle, repositoryIdentity: project.repositoryIdentity, archivedAt: project.archivedAt,
        ...(isScratchProject(project, (remote ? this.client.configForEnvironment?.(remote) : this.client.config)?.scratchWorkspaceRoot) ? { isScratch: true } : {}) };
    }));
  }
  private windowProjects(): WindowProjects {
    const roots = this.workspaceRoots();
    // Checkouts of one repository are one project.
    const places = new Set(roots.map((root) => this.repositoryIdentities.get(this.pathIdentity(root)) ?? this.pathIdentity(root)));
    return places.size === 0 ? "none" : places.size === 1 ? "one" : "several";
  }
  private forkState(viewId: string, threads: readonly OrchestrationV2ThreadShell[], activeThreadId: string | null | undefined): Pick<HostStateSnapshot, "fork"> {
    if (!this.forkOn) return {};
    const all = this.projectsOnMachines(), visible = this.visibleProjects(), window = this.windowProjects();
    const groups = this.memo("projectGroups", [all, visible, threads], () => {
      // A task delegated from here can stand in a project this window does not show.
      const listed = new Set<string>([...visible.map((project) => project.id), ...threads.map((thread) => thread.projectId)]);
      return projectGroups(all.filter((project) => listed.has(project.id)), this.server?.descriptor.environmentId);
    });
    const workspaces = viewId === SIDEBAR_VIEW_ID ? this.workspaces.summaries(this.options.openWorkspaceId?.()) : undefined;
    const columns = parseChatColumns(this.options.chatColumns?.()), questionWindow = parseQuestionWindow(this.options.questionWindow?.());
    const everywhere = this.client.config?.settings?.everywhere;
    const accountNames = this.memo("accountNames", [everywhere], () => Object.fromEntries(Object.entries(everywhere ?? {}).filter(([key]) => isAccountNameEntry(key))));
    return { fork: { window, groups, ...(workspaces ? { workspaces } : {}),
      ...(columns ? { columns } : {}), ...(questionWindow ? { questionWindow } : {}), ...(this.stopKeepsHelpers(activeThreadId) ? { stopKeepsHelpers: true as const } : {}), ...(this.stopsNeedSecondClick ? {} : { oneClickStops: true as const }), ...(Object.keys(accountNames).length ? { accountNames } : {}) } satisfies ForkState };
  }
  private threadList(threads: readonly OrchestrationV2ThreadShell[], now: number) {
    return this.memo("threadList", [threads, this.client.config, this.options.forkFeaturesEnabled?.() === true, this.nextSnooze(threads, now),
      this.acceptedMessages.size, ...this.acceptedMessages.keys(), ...this.emptyThreads],
      () => this.buildThreadList(threads, now));
  }
  private buildThreadList(threads: readonly OrchestrationV2ThreadShell[], now: number): HostStateSnapshot["threads"] {
    const descriptor = this.server?.descriptor;
    const delegatedChildren = new Map<string, OrchestrationV2ThreadShell[]>();
    for (const child of threads) if (child.delegatedFrom) delegatedChildren.set(child.delegatedFrom.threadId, [...delegatedChildren.get(child.delegatedFrom.threadId) ?? [], child]);
    const threadById = this.visibleThreadById();
    const subagentActivity = this.subagentActivity();
    const environmentOf = (id: string) => EnvironmentId.make(this.remoteThread(id)?.environmentId ?? descriptor?.environmentId ?? "local");
    const tagEnvironments = new Map<string, { environmentId: EnvironmentId; threads: OrchestrationV2ThreadShell[]; hiddenTags: ReadonlyArray<string> | null }>();
    for (const thread of this.allThreads()) {
      const environmentId = environmentOf(thread.id), settings = this.configForThread(thread.id)?.settings;
      const hiddenTags = settings?.hideTaggedThreads ? settings.hiddenThreadTags.map(tag => tag.trim()).filter(Boolean) : [];
      const entry = tagEnvironments.get(environmentId) ?? { environmentId, threads: [], hiddenTags: hiddenTags.length ? hiddenTags : null };
      entry.threads.push(thread); tagEnvironments.set(environmentId, entry);
    }
    const hiddenKeys = hiddenThreadKeys([...tagEnvironments.values()]);
    const stopTargets = new Map<string, NonNullable<ThreadSummary["stopSubagent"]>>();
    for (const parent of threads) for (const agent of this.boundThread(parent.id)?.projection?.subagents ?? []) {
      if (!this.stoppableSubagent(agent)) continue;
      const childId = agent.remoteChild?.threadId ?? agent.childThreadId;
      if (childId && (!agent.remoteChild || environmentOf(childId) === agent.remoteChild.environmentId)) stopTargets.set(childId, { threadId: parent.id, subagentId: agent.id });
    }
    const sideChatAttention = new Map<string, "input" | "approval">();
    for (const child of threads) {
      const parentId = child.lineage.parentThreadId;
      const kind = child.pendingRuntimeRequest?.kind;
      if (child.lineage.sideChat !== true || child.archivedAt || !parentId || !kind || kind === "auth_refresh") continue;
      if (sideChatAttention.get(parentId) !== "approval") sideChatAttention.set(parentId, kind === "user_input" ? "input" : "approval");
    }

    const forkFields = this.options.forkFeaturesEnabled?.() === true ? forkSessionFields(this.allThreads(), ATTENTION_ENVIRONMENT) : undefined;
    return withSubagentWorkingState(threads.map((thread) => {
        // visibleTurnItems lags each thread's own settled record (#the subagent's child thread
        // settles before the parent's turn item stops showing "Running"), so the roster above
        // (backgroundWork) is the primary signal and this transcript scan is only a fallback for
        // servers that predate it.
        const projection = this.boundThread(thread.id)?.projection;
        const hasRunningSubagentItem = !!projection?.visibleTurnItems.some((row) => row.item.type === "subagent" && statusIsWorking(row.item.status));
        const pendingBackgroundTasks = thread.pendingBackgroundTasks ?? [];
        const backgroundSubagents = pendingBackgroundTasks.filter((task) => task.kind === "subagent").length;
        const runningSubagentCount = thread.runningSubagentCount ?? backgroundSubagents;
        const remote = this.remoteThread(thread.id);
        const forceStop = this.forceStopRun(thread.id);
        const sideChatBlock = this.sideChatBlock(thread);
        const machineMove = this.machineMove(thread), folderMove = this.folderMove(thread);
        // Provider subagents have no runs of their own; their parent records whether they are still working.
        // App-owned subagents run their own threads, whose status already wins over a lagging parent record.
        const subagent = thread.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider" ? subagentActivity.get(thread.id) : undefined;
        const subagentWorking = !!subagent && statusIsWorking(subagent.status) && !statusIsWorking(thread.activityRunStatus ?? "") && !statusIsWorking(thread.status);
        const subagentOutcome = subagent && !subagentWorking ? subagent.status === "failed" ? "failed" as const : subagent.status === "cancelled" || subagent.status === "interrupted" ? "stopped" as const : undefined : undefined;
        return {
          ...((remote?.environmentId ?? descriptor?.environmentId) ? { environmentId: (remote?.environmentId ?? descriptor?.environmentId)! } : {}),
          remoteSubagents: (() => {
            const rows = new Map<string, NonNullable<ThreadSummary["remoteSubagents"]>[number]>();
            for (const agent of projection?.subagents ?? []) {
              if (!agent.remoteChild) continue;
              const remote = agent.remoteChild;
              rows.set(`${remote.environmentId}:${remote.threadId}`, { id: agent.id,
                environmentId: remote.environmentId, threadId: remote.threadId, label: remote.label,
                title: agent.title || agent.prompt || "Subagent", status: agent.status,
                ...(this.stoppableSubagent(agent) && agent.runId !== null ? { stopSubagent: { threadId: thread.id, subagentId: agent.id } } : {}),
                startedAt: agent.startedAt ? DateTime.formatIso(agent.startedAt) : null });
            }
            // Paired children identify their parent themselves: before expansion loads its tasks, and after,
            // because a long thread's windowed projection omits completed tasks from older runs.
            for (const child of delegatedChildren.get(thread.id) ?? []) {
              const from = child.delegatedFrom;
              if (from?.threadId !== thread.id || from.environmentId !== (remote?.environmentId ?? descriptor?.environmentId)) continue;
              const owner = this.remoteThread(child.id);
              const environmentId = owner?.environmentId ?? descriptor?.environmentId;
              if (!environmentId) continue;
              if (rows.has(`${environmentId}:${child.id}`)) continue;
              rows.set(`${environmentId}:${child.id}`, { id: child.id, environmentId, threadId: child.id,
                label: owner?.label ?? this.localLabel() ?? descriptor?.label ?? environmentId, title: child.title,
                status: child.activityRunStatus ?? child.status, startedAt: null });
            }
            return [...rows.values()];
          })(),
          ...(remote ? { environmentLabel: remote.label } : {}),
          guestShare: this.threadGuestShare(thread),
          pendingGuestMessageCount: projection ? pendingGuestMessageCount(projection.thread.guestShare) : thread.pendingGuestMessageCount ?? pendingGuestMessageCount(this.threadGuestShare(thread)),
          ...(this.guestSharingDisabledReason(thread.id) ? { guestSharingDisabledReason: this.guestSharingDisabledReason(thread.id)! } : {}),
          hiddenByTag: hiddenKeys.has(threadKey({ environmentId: environmentOf(thread.id), threadId: thread.id })),
          hiddenThreadTags: this.configForThread(thread.id)?.settings?.hiddenThreadTags?.map(tag => tag.trim()).filter(Boolean) ?? [],
          hideTaggedThreads: this.configForThread(thread.id)?.settings?.hideTaggedThreads ?? false,
          ...(stopTargets.has(thread.id) ? { stopSubagent: stopTargets.get(thread.id)! } : {}),
          pinOrderKey: thread.pinOrderKey ?? null, createdAt: DateTime.formatIso(thread.createdAt),
          id: thread.id, projectId: thread.projectId, title: thread.title, status: thread.status,
          modelSelection: thread.modelSelection, runtimeMode: thread.runtimeMode, interactionMode: thread.interactionMode,
          updatedAt: DateTime.formatIso(thread.updatedAt), archived: thread.archivedAt !== null, pinned: thread.pinnedAt != null,
          lastActiveAt: sessionActivityAt(thread),
          // A provider-run subagent's conversation is the provider's, like sending to it.
          ...(!(thread.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider") && this.canRegenerateTitle(thread.id) ? { canRegenerateTitle: true } : {}),
          ...(thread.titleRegeneration ? { titleRegenerating: true } : {}),
          tags: thread.tags ?? [], linkedPullRequest: thread.linkedPullRequest ?? null, pullRequests: thread.pullRequests ?? [],
          ...(forceStop ? { forceStopRunId: forceStop.runId } : {}),
          activeRunId: thread.activeRunId,
          workingStartedAt: thread.activityRunStartedAt !== undefined
            ? (thread.activityRunStartedAt ? DateTime.formatIso(thread.activityRunStartedAt) : null)
            : thread.activeRunId && thread.activeRunId === thread.latestRunId && !thread.latestRunCompletedAt
              ? (thread.latestRunStartedAt || thread.latestRunRequestedAt ? DateTime.formatIso((thread.latestRunStartedAt ?? thread.latestRunRequestedAt)!) : null) : null,
          settled: thread.settledOverride === "settled", searchTerms: threadPullRequestSearchTerms(thread),
          ...this.attention(thread, now),
          branch: thread.branch, worktreePath: thread.worktreePath,
          canChooseWorkspace: this.checkoutStillChosen(thread),
          ...(machineMove.refusal === null ? { canMoveToMachine: true, ...(machineMove.inProject && machineMove.wait ? { moveToMachineBlock: machineMove.wait } : {}) } : {}),
          ...(folderMove ? { folderMove } : {}),
          ...(this.canTurnIntoSession(thread) ? { canTurnIntoSession: true } : {}),
          parentThreadId: thread.lineage.parentThreadId && threadById.has(thread.lineage.parentThreadId) ? thread.lineage.parentThreadId : null,
          relationshipToParent: thread.lineage.sideChat === true ? "side-chat" : thread.lineage.relationshipToParent,
          hasUserMessage: this.hasUserMessage(thread),
          ...(sideChatBlock ? { sideChatBlock } : {}),
          ...(sideChatAttention.has(thread.id) ? { sideChatAttention: sideChatAttention.get(thread.id)! } : {}),
          providerNativeSubagent: thread.lineage.relationshipToParent === "subagent" && thread.creationSource === "provider",
          activityRunStatus: thread.activityRunStatus ?? null,
          ...(hasRunningSubagentItem ? { waitingOnSubagents: true } : {}),
          ...(runningSubagentCount > 0 ? { runningSubagentCount } : {}),
          ...(pendingBackgroundTasks.length ? { backgroundWork: {
            subagents: backgroundSubagents,
            monitors: pendingBackgroundTasks.filter((task) => task.kind === "monitor").length,
            commands: pendingBackgroundTasks.filter((task) => task.kind === "command").length,
            tasks: pendingBackgroundTasks.filter((task) => task.kind === "background_task").length,
            holdsCompletion: backgroundWorkHoldsCompletion(pendingBackgroundTasks),
            // The roster carries no timestamp per task, so Waiting counts from when the thread's own run ended.
            startedAt: thread.latestRunCompletedAt ? DateTime.formatIso(thread.latestRunCompletedAt) : null,
            // The roster itself (T3 0.1.9 shows details for background commands). Bounded: a long
            // roster must not bloat every snapshot this thread pushes to each view.
            items: pendingBackgroundTasks.slice(0, 20).map((task) => ({
              kind: task.kind,
              label: task.description?.trim() || task.command?.trim() || task.taskId,
              ...(task.awaited === true ? { awaited: true } : {}),
              ...(task.kind === "subagent" && task.childThreadId ? { threadId: task.childThreadId } : {}),
            })),
            ...(this.forkOn ? { title: presentPendingBackgroundWork(pendingBackgroundTasks)!.title } : {}),
          } } : {}),
          pendingRuntimeRequest: (() => {
            const request = thread.pendingRuntimeRequest ?? projection?.runtimeRequests.find((request) => request.status === "pending");
            return request ? { id: request.id, kind: request.kind, createdAt: DateTime.formatIso(request.createdAt) } : null;
          })(),
          ...(subagentWorking ? { activityRunStatus: "running", workingStartedAt: subagent.startedAt } : {}),
          ...(subagentOutcome ? { subagentOutcome } : {}),
          ...forkFields?.(thread),
        };
    }));
  }
  private buildSnapshot(viewId: string): HostStateSnapshot {
    const sessionsOnly = this.options.rendersTranscript?.(viewId) === false;
    const view = this.composerView(this.requireView(viewId)), now = Date.now();
    const activeThreadId = this.findThread(view.activeThreadId)?.id;
    const state = activeThreadId ? this.boundThread(activeThreadId) : undefined;
    const projection = state?.projection;
    const modelPreferences = this.modelPreferences(activeThreadId ? this.configForThread(activeThreadId) : this.draftConfig(view));
    const descriptor = this.server?.descriptor;
    const threads = this.visibleThreads();
    const threadById = this.visibleThreadById();
    const accepted = activeThreadId ? this.acceptedMessages.get(activeThreadId) : undefined;
    const acceptedRun = accepted ? projection?.runs.find(run => run.userMessageId === accepted.messageId) : undefined;
    if (state && projection && state.presentation?.projection !== projection) {
      state.presentation = { projection, details: conversationDetails(projection) };
    }
    const presentation = state?.presentation;
    const details = presentation?.details ?? emptyConversation;
    const observedActive = details.queue?.activeRunId;
    const acknowledgedWorking = accepted && !observedActive && !(acceptedRun && ["completed", "failed", "cancelled", "interrupted", "rolled_back"].includes(acceptedRun.status)) ? accepted : undefined;
    if (accepted && !acknowledgedWorking && activeThreadId) this.acceptedMessages.delete(activeThreadId);
    const peerLinks = this.peerLinksSnapshot(), updateView = this.updatePageView(viewId), updateMachine = this.updateViews.get(viewId)?.link.environmentId;
    const shown = updateMachine ? this.configForMachine(updateMachine) : activeThreadId ? this.configForThread(activeThreadId) : this.draftConfig(view);
    return {
      peerLinks, linkRequestPeers: this.peerLinksSnapshot(activeThreadId),
      ...(acknowledgedWorking ? { acknowledgedWorking } : {}), ...(view.startedThreadId ? { startedThreadId: view.startedThreadId } : {}),
      ...(this.worktrees ? { worktrees: this.memo("worktrees", [threads, ...this.acceptedMessages.keys()], () => this.worktrees!.snapshot()) } : {}),
      ...(viewId === SIDEBAR_VIEW_ID ? { machineCheckouts: this.sidebarMachineCheckouts() } : {}),
      revision: this.revision, clipboardNonce: this.clipboardNonce, phase: this.phase, home: this.options.home,
      connectionSetup: { ...this.setup, ...(this.options.startServer && !this.setup.startupHint ? { canStart: true, ...(this.starting ? { starting: true } : {}) } : {}), ...(this.connectionProblem ? { problem: this.connectionProblem } : {}) },
      ...(this.sessionSearches.get(viewId) ? { sessionSearch: this.sessionSearches.get(viewId)!.state } : {}),
      workspaceRoots: this.workspaceRoots(),
      ...(shown?.settings?.pseudocodeEnabled === true ? { pseudocode: true } : {}), ...(this.hasFigures(shown) ? { figures: true } : {}),
      ...(updateView ? { updatePage: updateView } : {}), ...(viewId === SIDEBAR_VIEW_ID ? { updates: this.updatesBySession() } : {}),
      ...((activeThreadId ? this.configForThread(activeThreadId) : this.draftConfig(view))?.pastedSecretFiles === true ? { pastedSecretFiles: true } : {}),
      ...this.clientDisplay(),
      ...(this.notice ? { notice: this.notice } : {}),
      ...((activeThreadId ? this.configForThread(activeThreadId) : this.draftConfig(view))?.managedPolicy ? { managedPolicy: (activeThreadId ? this.configForThread(activeThreadId) : this.draftConfig(view))!.managedPolicy } : {}),
      ...(this.client.config?.managedPolicy ? { localManagedPolicy: this.client.config.managedPolicy } : {}),
      ...(descriptor ? { environment: { environmentId: descriptor.environmentId, label: this.localLabel() ?? descriptor.label, serverVersion: descriptor.serverVersion } } : {}),
      // The active conversation's own machine, which may be a paired remote one: features its server must support check this.
      ...(() => { const own = activeThreadId ? this.configForThread(activeThreadId)?.environment : undefined; return own ? { conversationServerVersion: own.serverVersion } : {}; })(),
      scheduledTasks: { loading: this.scheduledTasksLoading, ...(this.scheduledTaskError ? { error: this.scheduledTaskError } : {}), tasks: (() => { const origins = this.options.taskOrigins?.(); return this.scheduledTasks.filter((task) => this.visibleProjects().some((project) => project.id === task.projectId)).map((task) => {
        const association = origins?.find((origin) => origin.environmentId === descriptor?.environmentId && origin.projectId === task.projectId && origin.taskId === task.id);
        const serverOrigin = typeof task.originThreadId === "string" && this.findThread(task.originThreadId)?.projectId === task.projectId ? task.originThreadId : null;
        return { ...task, editVersion: taskEditVersion(task), originThreadId: association ? association.threadId : serverOrigin, originKnown: !!association || serverOrigin !== null };
      }); })() },
      projects: (() => { const projects = this.visibleProjects(); const labels = repositoryProjectLabels(projects); return projects.map((project, index) => { const remote = this.remoteProject(project.id);
        return { id: project.id, title: labels[index]!, workspaceRoot: project.workspaceRoot, ...(remote ? { environmentLabel: remote.label, environmentId: remote.environmentId } : {}) }; }); })(),
      ...(activeThreadId && this.remoteThread(activeThreadId) ? { remoteSession: this.remoteThread(activeThreadId)! } : {}),
      ...this.environmentsSection(peerLinks),
      ...(() => { const projectMachines = viewId === SIDEBAR_VIEW_ID ? this.projectMachines() : undefined; return projectMachines ? { projectMachines } : {}; })(),
      threads: this.threadList(threads, now), ...this.forkState(viewId, threads, activeThreadId), ...this.answering(viewId),
      // A new conversation offers its chosen machine's providers.
      providers: (activeThreadId ? this.configForThread(activeThreadId) : this.draftConfig(view))?.providers ?? [],
      archiveLoaded: this.archive !== null, archiveLoading: this.archiveLoad !== null, ...(this.archiveError ? { archiveError: this.archiveError } : {}),
      usageLimitSources: this.client.config?.usageLimitSources ?? [],
      favoriteModels: modelPreferences.favoriteModels,
      providerModelPreferences: modelPreferences.providerModelPreferences,
      draft: { ...this.conversationDraft(view), ...this.cloneDraftFields(view) },
      ...(activeThreadId ? { activeThreadId } : {}),
      ...(activeThreadId ? this.revertState(activeThreadId, projection) : {}),
      ...details, ...(activeThreadId && details.queue ? { queue: queueFor(details.queue, this.queueAbilities(activeThreadId)) } : {}),
      ...(activeThreadId && details.pending.userInputs.length && this.answersByLabel(activeThreadId) ? { answersByLabel: true as const } : {}),
      // Sessions only needs the usage meter and selected-row highlight.
      transcript: presentation && !sessionsOnly ? this.transcript(presentation, threadById) : [],
      ...(() => { const rows = this.childApprovalRows(activeThreadId); return rows.length ? { childRequests: rows } : {}; })(),
      history: { hasMore: state?.history.hasMoreHistory ?? false, loading: state?.history.loading ?? false, error: state?.history.error ?? null },
      threadLoading: state?.loading ?? false, sending: view.sending,
      // Offered only while the composer is empty of its own text; a draft is the user's own intent.
      ...(state?.promptSuggestion ? { promptSuggestion: state.promptSuggestion } : {}),
      ...(activeThreadId && this.keepsDrafts(activeThreadId) ? { drafts: state?.drafts ?? [] } : {}),
      ...(() => { const unsent = activeThreadId ? this.unsentOffer(activeThreadId, viewId) : null; return unsent ? { unsent } : {}; })(),
    };
  }
  private async loadScheduledTasks(): Promise<void> {
    const generation = ++this.scheduledGeneration;
    await this.scheduledSubscription?.(); this.scheduledSubscription = null;
    this.scheduledTasksLoading = true; this.scheduledTaskError = undefined; this.scheduleEmit();
    try {
      const result = await this.client.listScheduledTasks();
      if (generation !== this.scheduledGeneration || this.disposed) return;
      this.scheduledTasks = result.tasks; this.scheduledTasksLoading = false;
      this.scheduledSubscription = await this.client.subscribeScheduledTasks((tasks) => {
        if (generation !== this.scheduledGeneration || this.disposed) return;
        this.scheduledTasks = tasks; this.scheduledTaskError = undefined; this.scheduleEmit();
        for (const wake of this.scheduledTaskWaiters) wake();
      }, () => { if (generation === this.scheduledGeneration) { this.scheduledTaskError = "Task updates disconnected. Refresh to reconnect."; this.scheduleEmit(); } });
    } catch (cause) { if (generation === this.scheduledGeneration) { this.scheduledTasksLoading = false; this.scheduledTaskError = `Scheduled tasks unavailable: ${describeError(cause)}`; } }
    this.scheduleEmit();
  }
  refreshScheduledTasks(): Promise<void> { return this.enqueue(() => this.loadScheduledTasks()); }
  scheduledTaskEditorRequest(input: Record<string, unknown>): ScheduledTaskEditorRequest {
    const projectId = input.projectId;
    if (typeof projectId !== "string" || !this.visibleProjects().some((project) => project.id === projectId)) throw new Error("Project is not available in this workspace.");
    if (input.taskId !== undefined) {
      if (typeof input.taskId !== "string" || !this.scheduledTasks.some((task) => task.id === input.taskId && task.projectId === projectId)) throw new Error("Task no longer exists in this project.");
      return { taskId: input.taskId, projectId };
    }
    if (input.originThreadId !== undefined && (typeof input.originThreadId !== "string" || this.findThread(input.originThreadId)?.projectId !== projectId)) throw new Error("Origin session is not available in this project.");
    return { projectId, ...(typeof input.originThreadId === "string" ? { originThreadId: input.originThreadId } : {}) };
  }
  private async freshTask(id: string, projectId: string): Promise<ScheduledTask> {
    if (this.phase !== "ready" || !this.visibleProjects().some((project) => project.id === projectId)) throw new Error("Project is not available in this workspace.");
    const result = await this.client.listScheduledTasks(); this.scheduledTasks = result.tasks; this.scheduleEmit();
    const task = result.tasks.find((task) => task.id === id && task.projectId === projectId);
    if (!task) throw new Error("Task no longer exists in this project.");
    return task;
  }
  saveScheduledTask(input: Record<string, unknown>): Promise<void> {
    return this.enqueue(async () => {
      const projectId = input.projectId;
      if (this.phase !== "ready" || typeof projectId !== "string" || !this.visibleProjects().some((project) => project.id === projectId)) throw new Error("Project is not available in this workspace.");
      if (typeof input.id !== "string" || !input.id || typeof input.existing !== "boolean") throw new Error("Invalid task identity.");
      const previous = input.existing ? await this.freshTask(input.id, projectId) : undefined;
      if (previous && input.editVersion !== taskEditVersion(previous)) throw new Error("Task changed elsewhere. Reopen it to load the latest settings; your draft has been kept.");
      if (previous && !supportedSchedule(previous.schedule)) throw new Error("This task uses a newer schedule. Edit it in T3 Web.");
      if (!previous) {
        const tasks = await this.client.listScheduledTasks();
        if (tasks.tasks.some((task) => task.id === input.id)) throw new Error("Task already exists. Reopen it before editing.");
      }
      const selection = Schema.decodeUnknownSync(ModelSelectionSchema)(input.modelSelection);
      const provider = this.client.config?.providers.find((provider) => provider.instanceId === selection.instanceId);
      const model = provider?.models.find((model) => model.slug === selection.model);
      if (provider && !isManagedDriverAllowed(this.client.config?.managedPolicy, provider.driver)) throw new Error(managedPolicyDeniedMessage(this.client.config!.managedPolicy!.organization, `${provider.driver} providers`));
      if (!provider?.enabled || !provider.installed || provider.availability === "unavailable" || !model) throw new Error("Choose an available model for this task.");
      const changedModel = !previous || previous.modelSelection.instanceId !== selection.instanceId || previous.modelSelection.model !== selection.model;
      for (const option of selection.options ?? []) {
        if (!changedModel && previous.modelSelection.options?.some((saved) => saved.id === option.id && saved.value === option.value)) continue;
        const descriptor = model.capabilities?.optionDescriptors?.find((entry) => entry.id === option.id);
        if (descriptor?.type === "select" && typeof option.value === "string" && descriptor.promptInjectedValues?.includes(option.value)) throw new Error("This effort is controlled by prompt text. Choose a supported task effort instead.");
        if (!(descriptor?.type === "boolean" ? typeof option.value === "boolean" : descriptor?.type === "select" && descriptor.options.some((entry) => entry.id === option.value))) throw new Error("Choose an advertised model option.");
      }
      const target = input.threadId;
      if (target !== null && (typeof target !== "string" || target !== previous?.threadId && this.findThread(target)?.projectId !== projectId)) throw new Error("Result session is not available in this project.");
      const origin = previous ? undefined : this.scheduledTaskEditorRequest({ projectId, ...(input.originThreadId ? { originThreadId: input.originThreadId } : {}) });
      // Only allow form-owned fields to override the fresh record; retain modes, attribution and newer server fields.
      // The gate script is not editable here; left out, the server keeps its own, also when an agent changes it during this save.
      const { gateScript: _gateScript, ...kept } = previous ?? {};
      const payload = Schema.decodeUnknownSync(ScheduledTaskUpsertInput)({ ...kept, id: input.id,
        requireExisting: input.existing, commandId: `vscode-task-${input.id}-${randomUUID()}`,
        title: input.title, prompt: input.prompt, enabled: input.enabled, schedule: input.schedule, projectId,
        threadId: target, ...(target === null && previous?.threadId ? { unbindThread: true } : {}), workspaceStrategy: input.workspaceStrategy ?? previous?.workspaceStrategy ?? { type: "root" },
        modelSelection: selection, runtimeMode: previous?.runtimeMode ?? this.compatibleRuntimeMode(selection, "full-access"),
        interactionMode: previous?.interactionMode ?? "default", createdBy: previous?.createdBy ?? "user", creationSource: previous?.creationSource ?? "web" });
      const webhookDenial = managedCapabilityDenial(this.client.config?.managedPolicy, "webhookTasks");
      if (payload.enabled && payload.schedule.type === "webhook" && webhookDenial) throw new Error(webhookDenial);
      const modeDenial = payload.enabled && payload.threadId === null ? managedRuntimeModeDenial(this.client.config?.managedPolicy, payload.runtimeMode) : undefined;
      if (modeDenial) throw new Error(modeDenial);
      if (previous && provider.supportedRuntimeModes?.length && !provider.supportedRuntimeModes.includes(previous.runtimeMode)) throw new Error("This model cannot keep the task's permission mode. Choose a compatible provider.");
      if (origin) {
        if (!this.options.saveTaskOrigin) throw new Error("Task origin storage is unavailable.");
        await this.options.saveTaskOrigin({ environmentId: this.server!.descriptor.environmentId, projectId, taskId: input.id, threadId: origin.originThreadId ?? null });
      }
      const result = await this.client.upsertScheduledTask(payload);
      this.scheduledTasks = [...this.scheduledTasks.filter((task) => task.id !== result.task.id), result.task]; this.emit();
    });
  }
  async rotateWebhookToken(id: string, projectId: string) {
    await this.freshTask(id, projectId); const result = await this.client.rotateWebhookToken(id);
    this.scheduledTasks = this.scheduledTasks.map((task) => task.id === id ? result.task : task); this.emit(); return result;
  }
  async listWebhookDeliveries(id: string, projectId: string) { await this.freshTask(id, projectId); return this.client.listWebhookDeliveries(id); }
  async getWebhookDelivery(id: string, projectId: string, deliveryId: string) { await this.freshTask(id, projectId); return this.client.getWebhookDelivery(id, deliveryId); }
  setScheduledTaskEnabled(id: string, projectId: string, enabled: unknown): Promise<void> {
    return this.enqueue(async () => {
      if (typeof enabled !== "boolean") throw new Error("Invalid enabled setting.");
      const task = await this.freshTask(id, projectId);
      const denial = enabled && supportedSchedule(task.schedule) && task.schedule.type === "webhook" ? managedCapabilityDenial(this.client.config?.managedPolicy, "webhookTasks") : undefined;
      const modeDenial = enabled && task.threadId === null ? managedRuntimeModeDenial(this.client.config?.managedPolicy, task.runtimeMode) : undefined;
      if (denial ?? modeDenial) throw new Error(denial ?? modeDenial);
      const result = await this.client.setScheduledTaskEnabled(id, enabled);
      this.scheduledTasks = this.scheduledTasks.map((task) => task.id === id ? result.task : task); this.emit();
    });
  }
  /** The repeating tasks a settle paused, once the server tells (fork 0.1.17-rev.4, right after it); an older one never does. */
  pausedBySettling(threadId: string, withinMs = 5_000): Promise<ReadonlyArray<ScheduledTask>> {
    const paused = () => this.scheduledTasks.filter((task) => task.threadId === threadId && task.pausedWhileSettled === true);
    if (this.remoteThread(threadId) || paused().length) return Promise.resolve(this.remoteThread(threadId) ? [] : paused());
    return new Promise((resolve) => {
      const finish = () => { clearTimeout(timer); this.scheduledTaskWaiters.delete(wake); resolve(paused()); };
      const wake = () => { if (paused().length) finish(); };
      const timer = setTimeout(finish, withinMs); timer.unref?.();
      this.scheduledTaskWaiters.add(wake);
    });
  }
  runScheduledTask(id: string, projectId: string): Promise<void> {
    return this.enqueue(async () => {
      const task = await this.freshTask(id, projectId);
      if (task.lastRunStatus === "running") throw new Error("This task is already running.");
      const result = await this.client.runScheduledTask(id);
      this.scheduledTasks = this.scheduledTasks.map((task) => task.id === id ? result.task : task); this.emit();
    });
  }
  /**
   * A link that opens this conversation from outside T3 Code (T3 0.1.7). The hosted app hands off
   * to the desktop app, the mobile app, or itself, so it is shareable where the local origin is not.
   */
  threadLink(threadId: string): string {
    if (!this.server || this.phase !== "ready") throw new Error("Connect to a local T3 Code server first.");
    const thread = this.findThread(threadId);
    if (!thread) throw new Error("This conversation is no longer available.");
    const environmentId = this.remoteThread(threadId)?.environmentId ?? this.server.descriptor.environmentId;
    return hostedThreadLink({ environmentId: EnvironmentId.make(environmentId), threadId: ThreadId.make(threadId) });
  }
  /** T3 Code's own Machines page in the browser. */
  machinesPageUrl(): string { return new URL("/settings/connections", this.webUiUrl()).href; }
  webUiUrl(viewId = SIDEBAR_VIEW_ID): string {
    if (!this.server || this.phase !== "ready") throw new Error("Connect to a local T3 Code server first.");
    const origin = this.server.runtime?.devUrl || this.server.origin;
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error("Invalid T3 web UI address.");
    // Browser pairing cookies belong to localhost, independently of the RPC origin.
    if (["127.0.0.1", "[::1]"].includes(url.hostname)) url.hostname = "localhost";
    const threadId = this.snapshot(viewId).activeThreadId;
    // The local web UI routes by environment, so a remote session opens there when that browser has paired the machine too.
    const environmentId = this.remoteThread(threadId)?.environmentId ?? this.server.descriptor.environmentId;
    url.pathname = threadId ? `/${encodeURIComponent(environmentId)}/${encodeURIComponent(threadId)}` : "/";
    url.search = ""; url.hash = "";
    return url.href;
  }
  private setPhase(phase: HostPhase, notice?: string, problem?: ConnectionProblem): void {
    this.phase = phase; this.notice = notice; this.connectionProblem = problem; this.emit();
  }
  private scheduleEmit(): void {
    if (this.disposed || this.emitTimer) return;
    this.emitTimer = setTimeout(() => { this.emitTimer = null; this.emit(); }, 32);
  }
  private logSlow(operation: "snapshot" | "emit", elapsed: number, rows: number): void {
    this.options.log?.warn(`Slow ${operation} ${Math.round(elapsed)} ms (${this.shell?.threads.length ?? 0} active, ${this.archive?.threads.length ?? this.shell?.archivedThreads.length ?? 0} archived, ${this.views.size} views, ${rows} transcript rows)`);
  }
  private emit(): void {
    if (this.disposed) return;
    const start = performance.now();
    if (this.shellChange) {
      const { workspaces } = this.shellChange;
      this.shellChange = null;
      this.reconcileRemovedThreads();
      if (workspaces !== undefined && workspaces !== this.worktreeScopeKey()) this.scheduleWorktreeRefresh();
    }
    this.revision += 1;
    const outer = this.emitting, snapshots = new Map<string, HostStateSnapshot>();
    this.emitting = snapshots;
    try { for (const [listener, viewId] of this.listeners) listener(this.snapshot(viewId)); }
    finally { this.emitting = outer; }
    this.scheduleSnoozeWake(); this.updateVisits();
    const elapsed = performance.now() - start;
    if (elapsed > 250) {
      const transcripts = new Set([...snapshots.values()].map(state => state.transcript));
      this.logSlow("emit", elapsed, [...transcripts].reduce((sum, rows) => sum + rows.length, 0));
    }
  }
  async dispose(): Promise<void> {
    this.stopShellThreadWaits();
    if (this.worktreeRefreshTimer) clearTimeout(this.worktreeRefreshTimer);
    if (this.worktreePoll) clearTimeout(this.worktreePoll);
    if (this.unsentSyncs.size) {
      // What was typed in the last second goes to the server too, but VS Code waits only a moment. It is on the disk in any case.
      try { this.composerDrafts.flush(); } catch { /* Tried again below. */ }
      const last = Promise.all([...this.unsentSyncs.values()].map(({ sync }) => sync.hide())); this.unsentSyncs.clear();
      await Promise.race([last, new Promise((done) => setTimeout(done, 1_000).unref())]);
    }
    this.composerDrafts.dispose(); this.takenUnsent.clear();
    this.disposed = true; this.followUpdatePages(); this.worktrees?.dispose(); this.client.onClose = null; this.client.onConfig = null;
    // A session-wide MCP app approval lasts only as long as this host; a reload starts over.
    clearMcpAppSessionApprovals();
    this.visits.dispose(); if (this.snoozeWake) clearTimeout(this.snoozeWake.timer);
    for (const stop of this.cloneStreams.values()) void stop().catch(() => undefined); this.cloneStreams.clear();
    if (this.emitTimer) clearTimeout(this.emitTimer);
    await this.stopSubscriptions(); await this.client.disconnect(); this.listeners.clear();
  }
}
