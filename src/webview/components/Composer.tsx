import { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { keepCursor } from "../keepCursor";
import { isManagedDriverAllowed, managedPolicyDeniedMessage, managedRuntimeModeDenial } from "@t3tools/contracts/managedPolicy";
import { ImageCaptionEditor } from "./ImageCaptionEditor";
import { ListNumberWindow } from "./ListNumberWindow";
import { MessageEditor } from "../messageEditor/MessageEditor";
import { besideChange, withBeside, withoutLostTime, type Beside } from "../messageEditor/draftBeside";
import { ChipLabel, LinkChip, type ChipDraft } from "../messageEditor/ChipLabel";
import { labelWordsOf } from "../messageEditor/LabelWords";
import type { MessageChip, MessageField, MessageChange, MessageHandlers, NumberedPlace, TablePlace } from "../messageEditor/MessageField";
import type { ComposerLink } from "@t3tools/client-runtime/composer-editor/links";
import type { DraftPictureMove } from "@t3tools/client-runtime/composer-editor/draft-pictures";
import { cleanWords, inText, isGiven, isPicture, liveAttachments, namedWords, pictureId, pictureLabel, pictureLabels, picturesMovedBy, matchPictures, presentWords, toSentMessage, toWireText, unnamedPictures, withMoves, withNames, withWords, type CutTakes, type LabelName } from "../../shared/pictureLabels";
import { bridge } from "../bridge-client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUpIcon, CheckIcon, SquareIcon, ChevronDownIcon, MoreHorizontalIcon, FolderIcon, XIcon, FileIcon, WandSparklesIcon, ZapIcon } from "lucide-react";
import { Events, type ComposerSuggestion, type HostStateSnapshot } from "../../shared/bridge";
import { useActions } from "../actions";
import { PendingRequests, type QuestionTurns } from "./PendingRequests";
import { draftIdFor, finishDraftSaves, flushWaiting, forgetDraftId, holdDraft, reopenDraft, trackDraftOpening, useDraftIsBeingSent, clearDraft, draftReady, draftTextEditor, readDraft, readDraftSelection, registerDraftTextEditor, rememberDraftSelection, noteKeys, hasOutsideCursor, takeOutsideCursor, updateDraft, useDraftRecovery, useComposerDraft, type DraftTextEdit, type DraftTextEditor } from "../composerDrafts";
import { latestHostState } from "../latestHostState";
import { fileReferenceOccurrences, references } from "../../shared/references";
import { assistantQuoteNumbers, contextIsReferenced, sameContext, formatComposerMessage, insertFileReference, insertRecordReference, insertSideChatReference, responseRecordsForMessage, sideChatRecordsForMessage, syncAssistantQuoteLabels, type AssistantQuoteContext, type FileReference } from "../../shared/composerContext";
import { withAssistantCitationComment, type AssistantCitation } from "../../shared/messageCitations.js";
import { applyClaudePromptEffortPrefix, getProviderOptionCurrentValue, isClaudeUltrathinkPrompt } from "@t3tools/shared/model";
import { effortDescriptor, effortOptionLabel, isPremiumSpeed, speedChoiceLabel, speedControl, steppedEffort, ultracodeOption } from "../../shared/modelOptions";
import { ModelPicker } from "./ModelPicker";
import { AUTO_COMPOSER_CEILING, ComposerResize, MIN_COMPOSER_HEIGHT, clampComposerHeight } from "./ComposerResize";
import { promptStart } from "../../shared/sideChats";
import { detectComposerTrigger, isForkComposerCommand } from "../../shared/composerSuggestions";
import { appendEdit, pastedKeyEdit, pastedSecretReferenceFiles, pendingKeysBlock, savedKeyReferences, type PastedKey } from "../../shared/pastedKeys";
import { addPendingKeys, isPendingKey, updatePendingKeys, usePendingKeys } from "../pendingKeys";
import { PastedKeyChips } from "./PastedKeyChips";
import { fillPendingSecretRequest } from "../secretFill";
import { isPasteAsTextShortcut, nextPastedTextFileName, pastedTextDisposition, wouldTextPasteExceedLimit } from "@t3tools/client-runtime/text-paste";
import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import { PROVIDER_SEND_TURN_MAX_ATTACHMENTS, PROVIDER_SEND_TURN_MAX_FILE_BYTES, PROVIDER_SEND_TURN_MAX_INPUT_CHARS } from "@t3tools/contracts/chatAttachment";
import { replaceTextRange } from "@t3tools/shared/composerTrigger";
import { useRecall } from "../recallSent";
import { useBridgeQuery } from "../useBridgeQuery";
import { ComposerSuggestions, type MenuItem } from "./ComposerSuggestions";
import { MentionFilterRow } from "./MentionFilterRow";
import { filterSuggestions, mentionBlock, mentionTabBeside, noMatches, parseMentionFilter, type MentionScope } from "../../shared/mentionFilter";
import { machineFilesForMessage } from "../../shared/machineFiles";
import { useEscapeCloses } from "../secondClick";
import { StopButton, useEscapeStop, type EndStop } from "../stops";
import { AnswerTabs } from "./AnswerTabs";
import { ConversationActivity } from "./ConversationActivity";
import { RowMenu, type RowMenuRequest } from "./RowMenu";
import { copyImage } from "../imageClipboard";
import { DraftsSection, SendOptions } from "./SessionDrafts";
import { OtherUnsentText } from "./OtherUnsentText";
import { useUnsentText } from "../unsentText";
import { isAhead } from "../../shared/draftTime";
import type { ViewDraft } from "../../shared/viewDraft";
import { idleStop, isStopDisabled, reconcileStop, STOP_PENDING_MAX_MS, stopClicked, stopKey, stopLabel, stopTimedOut } from "../../shared/stopPending";
import { resolveComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";
import { addDraftAttachments, citeHeldPicture, compareHeldPictures, nameDraftPicture, cutPictures, noteCut, undescribed, hasPendingAttachmentWork, pasteAttachments, pickAttachments, pasteComposerClipboard, removeDraftAttachment, settleDraftAttachmentsWithin, trackAttachmentWork } from "../composerAttachments";
import { buildComposerClipboard, planComposerPaste, parseComposerClipboardHtml, type ComposerClipboardPayload } from "../../shared/composerClipboard";
import { writeComposerClipboard } from "../composerClipboard";
import { canInsertLocalFilePaths, type AttachmentInsertionOptions, type DraftAttachment, type TextSelection } from "../../shared/composerAttachments";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { formatMarkdown, indentMarkdown, protectMarkdownSelection, textReplacement, type MarkdownEdit, type MarkdownFormat } from "../../shared/composerEditing";
import { useComposerPreferences } from "../composerPreferences";
import { ComposerFormatting } from "./ComposerFormatting";
import { ContextMeter } from "./ContextMeter";
import { relabelWorktreeReferences } from "../../shared/worktreeReferences";
import { PermissionPicker, permissionModes } from "./PermissionPicker";
import { WorktreeSelector, composerWorktreeLabel } from "./WorktreeSelector";
import { ColumnsControl } from "./ColumnsControl";
import { ComposerRow } from "./ComposerRow";
import { CloneBanner, MachineChip, draftMachineAway, draftSendBlock } from "./MachineChip";
import { activeWorktreePreparations, WorktreePreparation } from "./WorktreePreparation";
import { composerKeyIntent, composerShortcutHints } from "../../shared/sendShortcut";
import { afterComposing, borrowFocus, chatAway, isAway, isComposing, writesElsewhere } from "../borrowedFocus";
import { useFieldIsOpen } from "../openFields";
import { nextActiveSession } from "../../shared/sessionTree";
import { groupsSessions } from "../../shared/projectGroups";
import { useSessionSort } from "../sessionSortPreference";

const NO_FILES: ReadonlyArray<DraftAttachment> = [];
const isMac = navigator.userAgent.includes("Mac");
/** Where a picked file's local path would land, and whether T3 Code's Full-access rule allows it there. */
function localPathTarget(state: HostStateSnapshot) {
  const thread = state.threads?.find((item) => item.id === state.activeThreadId);
  // A conversation's own machine, not only its id: a paired machine can come to own the same conversation.
  const machine = state.activeThreadId ? state.remoteSession?.environmentId ?? "" : state.draft.environmentId ?? "";
  const local = state.activeThreadId ? !state.remoteSession : !machine || machine === state.environment?.environmentId;
  return { destination: `${state.activeThreadId ?? ""}\0${machine}`,
    allowed: canInsertLocalFilePaths({ runtimeMode: thread?.runtimeMode ?? state.draft.runtimeMode, fullAccessDenied: !!managedRuntimeModeDenial(state.managedPolicy, "full-access"), local }) };
}
/** Only an editor tab can close behind a sent message. The side bar chat has none. */
const hasTab = () => document.body.dataset.surface === "panel";
const DROPPED_PATHS = "Files over the upload limit were not added: the chat moved to another machine or left Full access.";
const openModifier = isMac ? "Cmd" : "Ctrl";
/** `$review` and a space behind it. */
const SKILL_NAME = /(?:^|\s)\$[a-z][\w:.-]*\s/i;
/** After this without a key the user is not writing, as in T3 Code. */
const JUST_TYPED_MS = 1500;
const TAKES_ALL: CutTakes = { named: true, unnamed: true };
const DESCRIBED = { useSelectedTextAsImageDescription: true };
const holdsMessage = (draft: ViewDraft) => !!draft.text.trim() || draft.contexts.length > 0 || !!draft.attachments?.length;
const modelNamed = (providers: HostStateSnapshot["providers"], instanceId: string, slug: string) => providers.find((provider) => provider.instanceId === instanceId)?.models.find((model) => model.slug === slug)?.name;
export function Composer({ state, onEditCitation, onUsage, onSelectionChange: notifySelection }: { readonly state: HostStateSnapshot; readonly onEditCitation: (quote: AssistantQuoteContext, save?: (comment: string) => boolean) => void; readonly onUsage: () => void; readonly onSelectionChange: (selection: TextSelection) => void }) {
  const draftKey = state.activeThreadId ?? "new";
  const [editingPreferences, setEditingPreferences] = useComposerPreferences();
  const onSelectionChange = useCallback((selection: TextSelection) => { rememberDraftSelection(draftKey, selection); notifySelection(selection); }, [draftKey, notifySelection]);
  const recovery = useDraftRecovery(draftKey);
  const draft = useComposerDraft(draftKey), { text, contexts } = draft;
  const labels = useMemo(() => pictureLabels(text, draft.attachments), [text, draft.attachments]);
  const attachments = useMemo(() => liveAttachments(text, draft.attachments), [text, draft.attachments]);
  const looseFiles = useMemo(() => { const named = inText(text, attachments); return attachments.filter(({ key }) => !named.has(key)).sort((a, b) => (a.number ?? Infinity) === (b.number ?? Infinity) ? 0 : (a.number ?? Infinity) - (b.number ?? Infinity)); }, [text, attachments]);
  const message = () => formatComposerMessage(toWireText(text, attachments), contexts);
  /** What an edit takes whole: a label of any kind. */
  const wholeRanges = () => references(text, contexts, draft.attachments);
  const keys = usePendingKeys(draftKey);
  const savedKeyNames = keys.length ? pastedSecretReferenceFiles(text).map((ref) => ref.name) : [];
  const [securingKeys, setSecuringKeys] = useState(false);
  const liveDraftKey = useRef(draftKey); liveDraftKey.current = draftKey;
  /** Ctrl/Cmd+Shift+V pastes as is, as in T3: the next paste skips key detection. */
  const pasteAsTextUntil = useRef(0);
  const visibleContexts = contexts.map((context, index) => ({ context, index })).filter(({ context }) => contextIsReferenced(text, context));
  const quoteOrder = assistantQuoteNumbers(text, contexts).join(), quoteNumbers = useMemo(() => assistantQuoteNumbers(text, contexts), [contexts, quoteOrder]);
  const typedAt = useRef(-Infinity);
  /** `chip` is the label itself: text that comes in above it moves its place. */
  const [caption, setCaption] = useState<{ readonly key: string; readonly start: number; readonly chip: HTMLElement | undefined; readonly words: string; readonly anchor: DOMRect } | null>(null);
  /** Pictures whose description opens by itself, one after the other, because they were just added. */
  const [toDescribe, setToDescribe] = useState<ReadonlyArray<string>>([]);
  const describe = (keys: ReadonlyArray<string>) => { if (!writesElsewhere(field.current?.dom ?? null)) setToDescribe(keys); };
  const describeNew = (keys: ReadonlyArray<string>) => { if (latestHostState()?.describePictures) describe(undescribed(draftKey, keys)); };
  const captionFile = caption ? attachments.find((file) => file.key === caption.key) : undefined;
  const touched = useRef(false);
  const markTouched = () => {
    if (touched.current || !state.activeThreadId) return;
    touched.current = true; void bridge.request("composerState", { threadId: state.activeThreadId, touched: true }).catch(() => undefined);
  };
  const setText = (value: string, edit: DraftTextEdit = "keep-focus", moves?: ReadonlyArray<DraftPictureMove>, beside?: Beside, names?: ReadonlyArray<LabelName>) => { if (value.length) markTouched(); updateDraft(draftKey, (draft) => ({ ...(beside ? withBeside(draft, beside) : draft), text: value, ...(draft.attachments && (moves?.length || names) ? { attachments: withMoves(withNames(value, draft.attachments, names ?? []), moves ?? []) } : {}) }), edit, true, moves !== undefined); };
  const cutTakes = () => latestHostState()?.cutTakes ?? TAKES_ALL;
  useEffect(() => {
    const threadId = state.activeThreadId; if (!threadId) return;
    const chatId = bridge.chatId;
    void bridge.request("composerState", { threadId, active: true }).catch(() => undefined);
    return () => { if (chatId === bridge.chatId) void bridge.request("composerState", { threadId, active: false }).catch(() => undefined); };
  }, [state.activeThreadId]);
  useEffect(() => { if (text.length || contexts.length || attachments.length) markTouched(); }, [text, contexts, attachments]);
  const [working, setBusy] = useState(false), busy = useDraftIsBeingSent(draftKey) || working;
  /** How long a send waits for in-flight uploads before handing the composer back to the user. */
  const UPLOAD_WAIT_MS = 30_000;
  // T3 0.1.8 predicts a next prompt once a run finishes. Dismissal is per run, so a later
  // suggestion still appears.
  const [dismissedSuggestionRun, setDismissedSuggestionRun] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // Picked files wait here until the commit that unlocks the message box, so their insertion is an edit of its own there.
  // It runs a frame later, when the box has taken the new state over.
  const pickedFiles = useRef<{ draftKey: string; attachments: DraftAttachment[]; paths: string[]; upload: (draftKey: string) => void; selection: { start: number; end: number }; destination: string } | null>(null);
  // The host allowed the paths when it answered, but placing them waits for a commit and a frame. Just before the edit,
  // the paths still need this very input for their draft, a restored draft, and the same destination in Full access by
  // the newest host state received (not yet rendered, perhaps); otherwise only the uploaded files are added.
  const pathsStillPlaceable = (picked: { draftKey: string; destination: string }) => {
    const live = latestHostState(), target = live ? localPathTarget(live) : null, input = field.current;
    return mounted.current && draftTextEditor(picked.draftKey) === editText && draftReady(picked.draftKey)
      && (live?.activeThreadId ?? "new") === picked.draftKey && target?.destination === picked.destination && target.allowed
      && !!input?.isConnected && !input.disabled;
  };
  const reportDroppedPaths = () => {
    if (mounted.current) setAttachmentError(DROPPED_PATHS);
    else window.dispatchEvent(new CustomEvent("t3-composer-error", { detail: DROPPED_PATHS }));
  };
  const [placingPicked, setPlacingPicked] = useState(false);
  const mounted = useRef(true);
  // A composer unmounted mid-dialog (a thread switch remounts it) still owes the files to the draft they were picked for.
  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    const picked = pickedFiles.current; pickedFiles.current = null;
    // Never paths here: whatever owns the draft next may be another machine or mode.
    if (picked) { addDraftAttachments(picked.draftKey, picked.attachments, picked.selection, DESCRIBED, []); picked.upload(picked.draftKey); if (picked.paths.length) reportDroppedPaths(); }
  }; }, []);
  useEffect(() => {
    const picked = pickedFiles.current;
    if (picking || !picked) return;
    pickedFiles.current = null;
    requestAnimationFrame(() => afterComposing(() => {
      const paths = picked.paths.length && pathsStillPlaceable(picked) ? picked.paths : [];
      if (picked.paths.length && !paths.length) reportDroppedPaths();
      const cursor = addDraftAttachments(picked.draftKey, picked.attachments, picked.selection, DESCRIBED, paths); picked.upload(picked.draftKey);
      if (cursor !== undefined) { setCursor(cursor); placeCursor(cursor); }
      setPlacingPicked(false); describeNew(picked.attachments.map(({ key }) => key));
    }));
  }, [picking]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  // It is only news: it goes by itself.
  useEffect(() => { if (!pasteNote) return; const timer = setTimeout(() => setPasteNote(null), 8_000); return () => clearTimeout(timer); }, [pasteNote]);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [cursor, setCursor] = useState(text.length);
  const [dismissedTrigger, setDismissedTrigger] = useState<string | null>(null);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const closeModels = useCallback(() => setModelsOpen(false), []);
  const field = useRef<MessageField>(null);
  const modelTrigger = useRef<HTMLButtonElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const overflow = useRef<HTMLDetailsElement>(null);
  const [compactControls, setCompactControls] = useState(false);
  // Holding Ctrl/Cmd turns the caret into a pointer, so it is visible that a click will open rather than edit.
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    const track = (event: KeyboardEvent) => setOpening(event.ctrlKey || event.metaKey);
    const clear = () => setOpening(false);
    window.addEventListener("keydown", track); window.addEventListener("keyup", track); window.addEventListener("blur", clear);
    return () => { window.removeEventListener("keydown", track); window.removeEventListener("keyup", track); window.removeEventListener("blur", clear); };
  }, []);
  const run = useActions();
  const thread = state.threads.find((item) => item.id === state.activeThreadId);
  const selection = thread?.modelSelection ?? state.draft.modelSelection;
  const provider = state.providers.find((item) => item.instanceId === selection?.instanceId);
  const model = provider?.models.find((item) => item.slug === selection?.model);
  const target = thread ? { threadId: thread.id } : {};
  const runtimeMode = thread?.runtimeMode ?? state.draft.runtimeMode;
  const effort = effortDescriptor(model, selection);
  const speed = speedControl(model, selection);
  const speedLabel = speed?.current ? speedChoiceLabel(speed.current) : speed?.explicit ? "Unavailable" : "Default";
  const promptEffort = effort?.promptInjectedValues?.includes("ultrathink") && isClaudeUltrathinkPrompt(text);
  const modelLabel = model?.name ?? selection?.model ?? "Choose model";

  const effortValue = promptEffort ? "ultrathink" : String(effort ? getProviderOptionCurrentValue(effort) ?? "" : "");
  const effortLabel = effort?.options.find((option) => option.id === effortValue)?.label ?? "Default";
  // The trigger carries the effort so it stays readable without opening the picker.
  const triggerLabel = effort && effortValue ? `${modelLabel} · ${effortLabel}` : modelLabel;
  const project = state.projects.find((item) => item.id === state.draft.projectId);
  const projectLabel = project?.title ?? state.draft.workspaceRoot?.split(/[\\/]/).filter(Boolean).at(-1)
    ?? (state.draft.supportsNoProject ? "No project" : "Choose project");
  const preparations = activeWorktreePreparations(state);
  // A new chat bound for a machine that dropped, or waiting for a clone there, keeps its draft; sending waits until it is ready.
  const policyBlock = managedRuntimeModeDenial(state.managedPolicy, runtimeMode) ?? (provider && state.managedPolicy && !isManagedDriverAllowed(state.managedPolicy, provider.driver) ? managedPolicyDeniedMessage(state.managedPolicy.organization, `${provider.driver} providers`) : undefined);
  const sendBlock = policyBlock ?? draftSendBlock(state);
  const setupBlocked = preparations.some((item) => !item.background && item.phase !== "ready") || !!sendBlock;
  const worktreeLabel = composerWorktreeLabel(state);
  const workspace = state.draft.workspace;
  const draftCheckout = !thread || thread.canChooseWorkspace;
  const referenceCheckoutRoot = draftCheckout && workspace && workspace.type !== "root"
    ? workspace.type === "existing" ? workspace.path ?? null
      : workspace.type === "branch" ? state.worktrees?.branches.find((item) => item.projectId === (thread?.projectId ?? state.draft.projectId) && item.name === workspace.branch)?.path ?? null : null
    : thread?.worktreePath ?? state.projects.find((item) => item.id === (thread?.projectId ?? state.draft.projectId))?.workspaceRoot ?? state.draft.workspaceRoot;
  const disabled = !recovery.ready || busy || state.sending || thread?.archived === true || thread?.providerNativeSubagent === true;
  /**
   * A message in flight locks the message box with `readOnly` and never with `disabled`, which would take the cursor and the undo keys
   * from it: a send that then failed would leave the user without them. It still keeps them from typing what a successful send clears.
   */
  const inFlight = busy || state.sending;
  // Restoring a draft holds the field read-only for the same reason. The first send in a new chat
  // moves the draft key from "new" to the thread's id, and the new key starts out restoring. Insertions still refuse while
  // restoring: paste and files check `disabled`, and no editor is registered.
  const restoring = !recovery.ready;
  const inputDisabled = thread?.archived === true || thread?.providerNativeSubagent === true;
  const inputSelection = (): TextSelection => ({ start: field.current?.selectionStart ?? text.length, end: field.current?.selectionEnd ?? text.length });
  // Skills are asked for only once the text could name one.
  const skillList = useBridgeQuery<ReadonlyArray<ComposerSuggestion>>("composerSuggestions", { kind: "skill", query: "", atPromptStart: false }, SKILL_NAME.test(text) && !disabled ? `skills:${draftKey}:${selection?.instanceId}:${referenceCheckoutRoot}` : null);
  const skills = useRef(skillList.data); if (skillList.data) skills.current = skillList.data;
  // A new object comes with every state, so what is known of the models decides when the text is looked through again.
  const modelsKey = state.providers.map(({ instanceId, models }) => `${instanceId}:${models.map(({ slug, name }) => `${slug}=${name}`).join()}`).join("\n"), models = useMemo(() => state.providers, [modelsKey]);
  const parts = useMemo(() => {
    const named = new Map(skills.current?.flatMap(({ value, skillName, description }) => skillName ? [[value.slice(1).trim(), { label: skillName, description }] as const] : []));
    return { contexts, attachments: draft.attachments ?? [], ...(named.size ? { skill: (name: string) => named.get(name) ?? null } : {}), model: (instanceId: string, model: string) => modelNamed(models, instanceId, model) !== undefined };
  }, [contexts, draft.attachments, skillList.data, models]);
  const known = useRef(parts); known.current = parts;
  /** A question has the place of the message box. The box stays there unseen, with its text, cursor and undo. */
  const [asking, setAsking] = useState(false), questions = useRef<QuestionTurns | null>(null);
  // Before the next key can come: a frame later one could be lost between the two boxes.
  const focusWhenBack = useRef(false);
  useLayoutEffect(() => { if (asking || !focusWhenBack.current) return; focusWhenBack.current = false; field.current?.focus(); }, [asking]);
  const showMessage = useRef(() => {}); showMessage.current = () => { if (asking) questions.current?.fold(); };
  const historyText = useRef<string | null>(null), checkoutRoot = useRef<string | null>(referenceCheckoutRoot);
  const applyEdit = (edit: MarkdownEdit | null) => {
    const input = field.current;
    if (!edit || !input || disabled || picking) return;
    if (!isAway(input.dom)) input.focus();
    const fitting = input.fit(edit.start, edit.end, edit.text);
    input.replace(edit.start, edit.end, fitting, fitting === edit.text ? edit.selection : undefined); setDismissedTrigger(null);
  };
  // Every change of ours goes into the field as an edit, a step of its undo. It needs no focus, so nobody's cursor moves for it.
  const editText: DraftTextEditor = useCallback((previous, next, mode, moves, beside) => {
    const input = field.current;
    if (!input || input.disabled || !input.isConnected || input.value !== previous) return;
    if (mode === "take-focus" && !isAway(input.dom)) input.focus();
    const draft = readDraft(draftKey), edit = textReplacement(previous, next);
    input.setParts({ ...known.current, contexts: draft.contexts, attachments: draft.attachments ?? [] });
    // Text that comes in by itself while the user is writing leaves the cursor where they write.
    input.replace(edit.start, edit.end, input.fit(edit.start, edit.end, edit.text), mode === "borrow-focus" || previous === next ? "keep" : undefined, moves, true, beside);
  }, [draftKey]);
  // Draft recovery can finish before React commits the restored value and clears readOnly.
  // Advertise an editor only after that commit, while the field can record native edits.
  const editable = recovery.ready && !inputDisabled && !picking;
  useLayoutEffect(() => {
    if (editable) return registerDraftTextEditor(draftKey, editText);
  }, [draftKey, editText, editable]);
  const applyFormat = (format: MarkdownFormat) => {
    if (disabled || picking) return;
    if (format === "bold" || format === "italic" || format === "strike" || format === "code") { field.current?.toggleMark(format); return; }
    const protectedSelection = protectMarkdownSelection(text, inputSelection(), wholeRanges());
    applyEdit(formatMarkdown(text, protectedSelection, format));
  };
  // What a label says is no command, also right behind it.
  const typing = detectComposerTrigger(text, cursor), trigger = typing && wholeRanges().some(({ start, end }) => start < typing.rangeStart && typing.rangeStart < end) ? null : typing;
  const queryKind = trigger?.kind;
  const canSuggest = queryKind === "path" || queryKind === "slash-command" || queryKind === "skill";
  const keyOf = ({ kind, rangeStart, query }: NonNullable<typeof trigger>) => `${draftKey}:${state.draft.projectId ?? state.draft.workspaceRoot}:${selection?.instanceId}:${kind}:${rangeStart}:${query}`;
  const triggerKey = canSuggest && trigger ? keyOf(trigger) : null;
  const suggestionsOpen = triggerKey !== null && triggerKey !== dismissedTrigger && !disabled && !asking;
  // What stands behind `@` is the menu's whole state: the filter row and the keys both only write it there.
  const mention = trigger?.kind === "path" ? parseMentionFilter(trigger.query) : null;
  /** Whether a message can carry another machine's file; which machines are there, and which one runs the chat. */
  const filesKey = `${!!state.fork}:${state.conversationServerVersion}`, machinesKey = `${filesKey}:${state.draft.environmentId}:${state.phase}:${state.environments?.rows.map(({ environmentId, label, status }) => `${environmentId}:${label}:${status}`).join()}`;
  const scopeQuery = useBridgeQuery<MentionScope>("mentionScope", {}, mention && suggestionsOpen ? `${draftKey}:${state.draft.projectId ?? state.draft.workspaceRoot}:${machinesKey}` : null, 0);
  const lastScope = useRef<MentionScope | undefined>(undefined); if (scopeQuery.data) lastScope.current = scopeQuery.data; else if (!mention) lastScope.current = undefined;
  const scope = scopeQuery.data ?? (scopeQuery.pending ? lastScope.current : undefined);
  const filters = mention && scope ? filterSuggestions(mention, scope) : undefined, filterBlock = mention && scope && !filters?.length ? mentionBlock(mention, scope) : undefined;
  // An unfiltered search waits for nothing.
  const scopePending = !!mention && !scope && scopeQuery.pending && (mention.stage !== "search" || mention.kind !== null);
  const suggestions = useBridgeQuery<ReadonlyArray<ComposerSuggestion>>("composerSuggestions", { kind: queryKind, query: trigger?.query ?? "", atPromptStart: trigger !== null && trigger.rangeStart === promptStart(text) }, !suggestionsOpen || filters || filterBlock || scopePending ? null : `${triggerKey}:${filesKey}`);
  const pictures = suggestionsOpen && mention?.stage === "search" && mention.machine === null && (mention.kind ?? "file") === "file" ? matchPictures(text, attachments, mention.query) : [];
  const items: ReadonlyArray<MenuItem> = filters ?? [...pictures.map(({ file, words }): MenuItem => ({ id: `picture:${file.key}`, kind: "picture", key: file.key, label: `Picture ${file.number}`, description: words || file.name, previewUrl: file.previewUrl })), ...suggestions.data ?? []];
  // Wherever the focus is: Shift+Tab goes from the text into the list, and on from there.
  useEscapeCloses(suggestionsOpen ? () => { if (document.activeElement?.closest(".composer-menu")) field.current?.focus(); setDismissedTrigger(triggerKey); } : null);
  // And the options of the narrow box.
  useEscapeCloses(compactControls ? () => { const options = overflow.current; if (!options?.open) return false; if (options.contains(document.activeElement)) options.querySelector("summary")?.focus(); options.open = false; } : null);
  const showsFilters = !!state.fork && !!mention && !!scope && (scope.kinds.length > 1 || scope.machines.length > 0);
  const highlighted = Math.min(suggestionIndex, Math.max(0, items.length - 1));
  useEffect(() => setSuggestionIndex(0), [triggerKey]);
  useEffect(() => { if (suggestionsOpen) document.getElementById(`composer-suggestion-${highlighted}`)?.scrollIntoView({ block: "nearest" }); }, [highlighted, suggestionsOpen]);
  // A text that was set as a whole has its cursor at the end. Putting it back before the browser paints,
  // rather than a frame later, keeps a keystroke in that frame from landing back at the old caret.
  const pendingCaret = useRef<{ position: number; end?: number; focus: boolean } | null>(null);
  useLayoutEffect(() => {
    const pending = pendingCaret.current; const input = field.current;
    if (!pending || !input) return;
    pendingCaret.current = null;
    if (pending.focus) input.focus();
    const position = Math.min(input.value.length, pending.position);
    input.setSelectionRange(position, Math.min(input.value.length, pending.end ?? position));
  });
  const [settled, settle] = useState({});
  // A quote's token carries its number and comment, which change when quotes are added, removed or edited.
  // Declared after the effect above, which would otherwise consume the caret before the new text lands.
  useLayoutEffect(() => {
    // Rewriting what an undo just restored would queue a fresh edit for the next undo to reach, so history wins and the label settles on the next edit.
    if (!recovery.ready || text === historyText.current) return;
    if (isComposing()) { afterComposing(() => settle({})); return; }
    const synced = syncAssistantQuoteLabels(text, contexts); if (!synced) return;
    const input = field.current;
    const caret = { start: synced.map(input?.selectionStart ?? text.length), end: synced.map(input?.selectionEnd ?? text.length) };
    updateDraft(draftKey, (draft) => draft.text === text ? { ...draft, text: synced.text } : draft, "keep-focus");
    pendingCaret.current = { position: caret.start, end: caret.end, focus: false };
    setCursor(caret.start); onSelectionChange(caret);
  }, [text, contexts, recovery.ready, draftKey, onSelectionChange, settled]);
  useLayoutEffect(() => {
    if (!recovery.ready || isComposing()) { if (recovery.ready) afterComposing(() => settle({})); return; }
    // An undo brought back the names of the other checkout, with what they stand for. Another step now would cost the redo.
    const moved = checkoutRoot.current !== referenceCheckoutRoot; checkoutRoot.current = referenceCheckoutRoot; if (!moved && text === historyText.current) return;
    const synced = relabelWorktreeReferences(text, contexts, referenceCheckoutRoot);
    if (!synced) return;
    const input = field.current;
    const caret = { start: synced.map(input?.selectionStart ?? text.length), end: synced.map(input?.selectionEnd ?? text.length) };
    updateDraft(draftKey, (draft) => draft.text === text ? { ...draft, text: synced.text, contexts: synced.contexts } : draft, /* Nothing to see is nothing to undo. */ synced.text === text ? undefined : "keep-focus");
    pendingCaret.current = { position: caret.start, end: caret.end, focus: false };
    setCursor(caret.start); onSelectionChange(caret);
  }, [text, contexts, referenceCheckoutRoot, recovery.ready, draftKey, onSelectionChange, settled]);
  const placeCursor = (position: number, focus = false) => { pendingCaret.current = { position, focus }; };
  const focusCursor = (position: number) => placeCursor(position, true);
  const canRecall = () => !disabled && !picking && !state.pending.userInputs.length && !attachments.length && !keys.length && contexts.every((context) => !contextIsReferenced("", context))
    && field.current?.focused === true;
  const recall = useRecall(run, canRecall, () => field.current?.value ?? text, ({ text, contexts }) => {
    markTouched(); updateDraft(draftKey, (draft) => ({ ...draft, text, contexts: [...draft.contexts.filter((context) => !contexts.some((next) => sameContext(context, next))), ...contexts] }), "take-focus");
    // Its last word can look like one that is being typed.
    const typed = detectComposerTrigger(text, text.length); setCursor(text.length); setDismissedTrigger(typed ? keyOf(typed) : null); focusCursor(text.length);
  });
  /** Puts another filter behind the `@`, as one step of the field's own undo; the menu stays open. */
  const filterMentions = (query: string) => {
    if (!trigger) return;
    const end = query.endsWith(" ") && text[trigger.rangeEnd] === " " ? trigger.rangeEnd + 1 : trigger.rangeEnd, at = trigger.rangeStart + 1 + query.length;
    applyEdit({ start: trigger.rangeStart, end, text: `@${query}`, selection: { start: at, end: at } });
  };
  const chooseSuggestion = (item: MenuItem) => {
    if (!trigger) return;
    if (item.kind === "picture") {
      markTouched(); const after = nameDraftPicture(draftKey, item.key, { start: trigger.rangeStart, end: trigger.rangeEnd }, true); if (after === null) return;
      setCursor(after); setDismissedTrigger(triggerKey); focusCursor(after); return;
    }
    if (item.kind === "thread" && item.threadContext) {
      const inserted = insertSideChatReference(text, contexts, item.threadContext, { start: trigger.rangeStart, end: trigger.rangeEnd });
      markTouched(); updateDraft(draftKey, (draft) => ({ ...draft, text: inserted.text, contexts: inserted.contexts }), "take-focus");
      setCursor(inserted.cursor); setDismissedTrigger(triggerKey); focusCursor(inserted.cursor); return;
    }
    if (item.filter) { if (!item.filter.away) filterMentions(item.value); return; }
    if (item.machineFile) {
      const inserted = insertRecordReference(text, contexts, { type: "environment", record: item.machineFile }, { start: trigger.rangeStart, end: trigger.rangeEnd });
      markTouched(); updateDraft(draftKey, (draft) => ({ ...draft, text: inserted.text, contexts: inserted.contexts }), "take-focus");
      setCursor(inserted.cursor); setDismissedTrigger(triggerKey); focusCursor(inserted.cursor); return;
    }
    if (item.kind === "file" || item.kind === "directory" || item.kind === "project") {
      // The relative path is the label, so three different `index.ts` stay distinguishable in the chips.
      const reference: FileReference = { type: "file", uri: item.uri ?? item.value, path: item.value, label: item.value };
      const inserted = insertFileReference(text, contexts, reference, { start: trigger.rangeStart, end: trigger.rangeEnd });
      markTouched(); updateDraft(draftKey, (draft) => ({ ...draft, text: inserted.text, contexts: inserted.contexts }), "take-focus");
      setCursor(inserted.cursor); setDismissedTrigger(triggerKey); focusCursor(inserted.cursor); return;
    }
    const next = replaceTextRange(text, trigger.rangeStart, trigger.rangeEnd, item.value);
    setText(next.text, item.kind === "model" || item.kind === "usage" ? "keep-focus" : "take-focus"); setCursor(next.cursor); setDismissedTrigger(triggerKey);
    if (item.kind === "model") setModelsOpen(true);
    else if (item.kind === "usage") onUsage();
    else focusCursor(next.cursor);
  };
  useEffect(() => {
    let endWish: (() => void) | undefined;
    const focus = (event: Event) => {
      const detail = (event as CustomEvent<{ draftKey?: string; cursor?: number }>).detail;
      if (detail?.draftKey && detail.draftKey !== draftKey) return;
      // Text that came from outside comes with a reveal of this tab, whatever sent it.
      const outside = takeOutsideCursor(draftKey);
      const nextCursor = detail?.cursor ?? outside;
      const input = field.current;
      showMessage.current();
      endWish?.(); endWish = outside !== undefined && document.body.dataset.secondaryChat !== "true" && input ? keepCursor(input) : undefined;
      requestAnimationFrame(() => {
        if (!input || input !== field.current) return;
        input.focus();
        const remembered = nextCursor === undefined ? readDraftSelection(draftKey) : { start: nextCursor, end: nextCursor };
        if (remembered) {
          const selection = { start: Math.min(input.value.length, remembered.start), end: Math.min(input.value.length, remembered.end) };
          input.setSelectionRange(selection.start, selection.end); setCursor(selection.start); onSelectionChange(selection);
        }
      });
    }; window.addEventListener("t3-focus-composer", focus);
    if (editable) queueMicrotask(() => afterComposing(() => {
      if (draftTextEditor(draftKey) === editText) flushWaiting(draftKey);
    }));
    // What came before this box was there.
    if (hasOutsideCursor(draftKey)) focus(new CustomEvent("t3-focus-composer", { detail: { draftKey } }));
    return () => { endWish?.(); window.removeEventListener("t3-focus-composer", focus); };
  }, [draftKey, onSelectionChange, editable, inFlight, editText]);
  // A height dragged with the grip holds while the text changes; otherwise the box grows with the text.
  const [liveHeight, setLiveHeight] = useState<number | null | undefined>(undefined);
  const chosenHeight = liveHeight !== undefined ? liveHeight : editingPreferences.height === null ? null : clampComposerHeight(editingPreferences.height);
  useEffect(() => { setModelsOpen(false); }, [draftKey]);
  useEffect(() => { if (recovery.ready && field.current) { const selection = readDraftSelection(draftKey); if (selection) { field.current.setSelectionRange(selection.start, selection.end); setCursor(selection.start); } } }, [draftKey, recovery.ready]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => { if (overflow.current && !overflow.current.contains(event.target as Node)) overflow.current.open = false; };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  useLayoutEffect(() => {
    const row = controls.current;
    const modelButton = modelTrigger.current;
    if (!row || !modelButton) return;
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    const measure = () => {
      const modelStyle = getComputedStyle(modelButton);
      context.font = `${modelStyle.fontWeight} ${modelStyle.fontSize} ${modelStyle.fontFamily}`;
      const modelWidth = context.measureText(triggerLabel).width + 22 + (isPremiumSpeed(speed?.current) ? 16 : 0);
      const style = getComputedStyle(row);
      const permissionWidth = context.measureText(permissionModes[runtimeMode].label).width + 28;
      context.font = `400 ${style.fontSize} ${style.fontFamily}`;
      const traitsWidth = permissionWidth + (state.worktrees && (state.draft.projectId || thread?.projectId) ? context.measureText(worktreeLabel).width + 44 : 0);
      const meterWidth = state.contextUsage ? context.measureText("100%").width + 27 : 0;
      setCompactControls(modelWidth + traitsWidth + meterWidth + 12 > row.clientWidth);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(row); measure();
    return () => observer.disconnect();
  }, [triggerLabel, speedLabel, runtimeMode, worktreeLabel, Boolean(state.worktrees), state.draft.projectId, thread?.projectId, state.appearance.fontSizeInterface, !!state.contextUsage]);
  const running = Boolean(thread?.activeRunId || state.queue?.activeRunId || state.acknowledgedWorking);
  // Work that has the bar above the message box is stopped there, where Stop can leave it to go on.
  const canStop = running || !(state.fork?.stopKeepsHelpers && thread?.backgroundWork?.items?.length) && Boolean(thread?.waitingOnSubagents || thread?.backgroundWork);
  // Stop shows "Stopping…" and ignores repeat clicks until the run stops, the run changes, or 10 s pass.
  const currentStopKey = stopKey(thread?.id, thread?.activeRunId ?? state.queue?.activeRunId);
  const [storedStop, setStoredStop] = useState(() => idleStop(currentStopKey));
  const stop = reconcileStop(storedStop, currentStopKey, canStop);
  if (stop !== storedStop) setStoredStop(stop);
  useEffect(() => {
    if (stop.phase !== "pending") return;
    const timer = setTimeout(() => setStoredStop((current) => stopTimedOut(current, currentStopKey)), STOP_PENDING_MAX_MS);
    return () => clearTimeout(timer);
  }, [stop.phase, currentStopKey]);
  const stopping = isStopDisabled(stop);
  const stopAgent = (end: EndStop) => {
    if (stopping || !thread) return;
    setStoredStop(stopClicked(currentStopKey));
    // A stop the host could not send leaves nothing to wait for, so allow another try.
    void end().then((ok) => { if (!ok) setStoredStop((current) => current.key === currentStopKey ? idleStop(currentStopKey) : current); });
  };
  const escapeStops = useEscapeStop(thread && state.fork?.stopKeepsHelpers && running && !stopping ? { threadId: thread.id } : null, currentStopKey, stopAgent);
  const hints = composerShortcutHints({ isMac, sendShortcut: state.sendShortcut, prompt: text, running, canSteer: state.queue?.canSteer === true, isNewChat: !thread });
  // The tab's History order, so "next session" is the row below this one there.
  const [sessionSort] = useSessionSort();
  // The queue list owns Send now's guard (an open edit of the head, a send in flight, key repeat).
  const sendHeadNow = useRef<((repeat: boolean) => void) | null>(null);
  const shortcutHint = hints.title;
  // Never over a draft the user is writing, never while sending, and not once dismissed.
  const suggested = state.promptSuggestion;
  const promptSuggestion = suggested && !text.trim() && !attachments.length && !disabled && !setupBlocked
    && suggested.runId !== dismissedSuggestionRun && suggested.text.trim() ? suggested : null;
  /** After something that took its time: the user may write in an answer or in Find by now. */
  const focusBack = () => { if (!writesElsewhere(field.current?.dom ?? null)) field.current?.focus(); };
  /** A composer that is gone cannot show what went wrong with a send or a picked file, so the view's banner does. */
  const showError = (message: string) => {
    if (mounted.current) setAttachmentError(message || null);
    else if (message) window.dispatchEvent(new CustomEvent("t3-composer-error", { detail: message }));
  };
  /** The message with its files on the server; null when it cannot go, which it then says. */
  const outgoingMessage = async () => {
    // T3 0.1.9 sends while attachments upload. The server still needs every attachment id, so the
    // send waits out the in-flight uploads instead of the button refusing the click. The draft and
    // its text stay put meanwhile, so a failure below leaves the message recoverable.
    if (hasPendingAttachmentWork(draftKey) || attachments.some((file) => file.pending)) {
      setAttachmentError(null);
      // Bounded: the composer is read-only while this send owns it, so a stalled upload must not
      // hold it indefinitely. The uploads continue regardless, so sending again later still works.
      if (!await settleDraftAttachmentsWithin(draftKey, UPLOAD_WAIT_MS)) {
        showError("Still uploading. Send again once the attachments finish, or remove them.");
        focusBack(); return null;
      }
    }
    // Read after settling: files that were on their way have their place and their id only now.
    const draft = readDraft(draftKey), references = draft.contexts ?? contexts;
    const settled = liveAttachments(draft.text, draft.attachments);
    const outgoing = toSentMessage(draft.text, settled, references), value = formatComposerMessage(outgoing.text, outgoing.contexts);
    const unusable = settled.filter((file) => file.pending || !file.attachment);
    if (unusable.length) {
      // Never send a message that silently drops the files it refers to.
      const failed = unusable.find((file) => file.error);
      showError(failed?.error ?? `Could not upload ${unusable.map((file) => file.name).join(", ")}.`);
      focusBack(); return null;
    }
    const machineFiles = machineFilesForMessage(value, references.flatMap((context) => context.type === "environment" ? [context.record] : []));
    return { draft, value, hasFiles: settled.length > 0, parts: { text: value, attachmentIds: outgoing.attachments.map((file) => file.attachment!.id), attachmentReferences: outgoing.attachments.flatMap((file) => file.contextId ? [{ contextId: file.contextId, attachmentId: file.attachment!.id }] : []),
      responseRecords: responseRecordsForMessage(value, references), threadRecords: sideChatRecordsForMessage(value, references), ...(machineFiles.length ? { machineFiles } : {}) } };
  };
  const send = async (intent: "send" | "alternate" | "next" | "close" = "send") => {
    if (keys.length && !disabled) { setAttachmentError(pendingKeysBlock(keys, savedKeyNames)); field.current?.focus(); return; }
    if ((!message() && !attachments.length) || disabled || setupBlocked || !selection || picking || placingPicked) return;
    const settle = holdDraft(draftKey); let to: string | undefined, sent = false;
    try { to = await deliver(intent, () => { sent = true; }); } finally { settle(to); }
    // A chat opened here meanwhile keeps its tab, and so does what came into the box during the send.
    if (intent === "close" && sent && latestHostState()?.activeThreadId === (to ?? state.activeThreadId) && !holdsMessage(readDraft(to ?? draftKey))) await finishDraftSaves().then(() => run("closeChatTab"), () => undefined);
  };
  /** Says in which chat this view goes on after a first message. */
  const deliver = async (intent: "send" | "alternate" | "next" | "close", onSent: () => void): Promise<string | undefined> => {
    const message = await outgoingMessage(); if (!message) return;
    // T3 0.1.17 `/fork`: a new chat from the last completed reply, through the Response forks path. With a picture it is a message.
    if (thread && !message.hasFiles && isForkComposerCommand(message.value)) {
      if (await run("forkLatest", { threadId: thread.id })) clearDraft(draftKey);
      focusBack(); return;
    }
    // Read before sending: the send makes this session the most recent, which can move it in the list.
    const advance = intent === "next" && thread ? nextActiveSession(state.threads, thread.id, sessionSort, groupsSessions(state.fork) ? state.fork!.groups : undefined) : undefined;
    const mode = resolveComposerDispatchMode({ running, activeTurnDefault: "queue", alternateModifier: intent === "alternate" && state.queue?.canSteer === true });
    const sent = await run("sendMessage", { ...message.parts, mode, ...(state.activeThreadId ? { threadId: state.activeThreadId } : {}) });
    if (sent) { clearDraft(draftKey); typedAt.current = -Infinity; onSent(); }
    // Past the last session T3 Code opens a new conversation rather than wrapping to the top.
    if (sent && advance !== undefined && mounted.current) { void run(advance ? "selectThread" : "newChatTab", advance ? { threadId: advance } : undefined); return undefined; }
    focusBack(); return sent && !state.activeThreadId ? latestHostState()?.startedThreadId : undefined;
  };
  // ---- Messages kept for later, as T3 Code's drafts ----
  const keepsDrafts = !!state.drafts && !!thread, [pickingTime, setPickingTime] = useState(false), [draftsOpen, setDraftsOpen] = useState(false), [draftBusy, setDraftBusy] = useState(false);
  useEffect(() => setPickingTime(false), [draftKey]);
  const hasMessage = !!text.trim() || visibleContexts.length > 0 || attachments.length > 0;
  /** Without a word about the time, the one it had before counts while it is still ahead. Null is for none. */
  const keepMessage = async (wanted?: string | null): Promise<boolean> => {
    if (!keepsDrafts || !hasMessage || disabled || picking || placingPicked) return false;
    if (keys.length) { setAttachmentError("Secure or remove pending keys before you save a draft."); return false; }
    const settle = holdDraft(draftKey);
    try {
      const message = await outgoingMessage(); if (!message) return false;
      const sendAt = wanted !== undefined ? wanted : isAhead(message.draft.sendAt, new Date()) ? message.draft.sendAt : null;
      const saved = await run("saveSessionDraft", { ...message.parts, threadId: thread.id, draftId: draftIdFor(draftKey, message.draft), sendAt });
      if (saved) { forgetDraftId(draftKey); clearDraft(draftKey); typedAt.current = -Infinity; }
      focusBack(); return saved;
    } finally { settle(); }
  };
  // ---- What is typed on the person's other computers ----
  const heldKeys = useRef(false), hasKeys = keys.length > 0;
  // Only this page knows of a pasted key, and the text beside it must not leave this computer meanwhile.
  useEffect(() => { if (hasKeys || heldKeys.current) noteKeys(draftKey); heldKeys.current = hasKeys; }, [draftKey, hasKeys]);
  const fieldOpen = useFieldIsOpen(), unsent = useUnsentText({ unsent: state.unsent, draftKey, threadId: state.activeThreadId, ready: editable && !inFlight && !asking && !fieldOpen, hasKeys, onProblem: setAttachmentError });
  const useBoth = async () => { setAttachmentError(hasKeys ? pendingKeysBlock(keys, savedKeyNames) : null); if (hasKeys) return; await unsent.useBoth(); focusBack(); };
  const useOther = async () => { if ((hasMessage || hasKeys) && !(hasMessage ? await keepMessage(null) : (setAttachmentError(pendingKeysBlock(keys, savedKeyNames)), false))) return; unsent.want(); };
  const draftAction = async (id: string, action: string, sendAt?: string | null) => { setDraftBusy(true); await run("draftAction", { threadId: thread?.id, draftId: id, action, ...(sendAt === undefined ? {} : { sendAt }) }); setDraftBusy(false); };
  const editSavedDraft = async (id: string) => {
    if (disabled || hasPendingAttachmentWork(draftKey) || attachments.some((file) => file.pending)) { setAttachmentError("Wait for attachments to finish preparing, then try again."); return; }
    setDraftBusy(true); setAttachmentError(null);
    try {
      const chat = bridge.chatId, threadId = thread!.id, { draft: saved, revision } = await bridge.request<{ draft: ViewDraft; revision: number }>("openSessionDraft", { threadId, draftId: id }, 6 * 60_000);
      if (bridge.chatId !== chat || !draftReady(draftKey)) {
        if (isAhead(saved.sendAt, new Date())) await bridge.request("draftAction", { threadId, draftId: id, action: "time", sendAt: saved.sendAt });
        throw new Error("Another chat was opened meanwhile, so it stays on the list.");
      }
      markTouched(); const kept = await reopenDraft(draftKey, saved); focusCursor(readDraft(draftKey).text.length);
      // It leaves the list only once this computer keeps all of it.
      if (!kept) showError("The draft is in the message box and still on the list, as this computer could not store all of it yet.");
      else await bridge.request("removeOpenedDraft", { threadId, draftId: id, revision }).catch((cause) => showError(`The draft is in the message box and may still be on the list. ${cause instanceof Error ? cause.message : String(cause)}`));
    } catch (cause) { showError(`Could not open the draft. ${cause instanceof Error ? cause.message : String(cause)}`); }
    finally { setDraftBusy(false); }
  };
  const keepByCommand = useRef<(what: unknown) => void>(() => undefined);
  keepByCommand.current = (what) => {
    if (!keepsDrafts || asking || disabled) { showError("This message can't be a draft right now."); return; }
    if (hasMessage) { if (what === "time") setPickingTime(true); else void keepMessage(); }
    else if (what !== "time" && state.drafts?.length) setDraftsOpen(true);
    else showError(what === "time" ? "Write the message first, then pick its time." : "Write the message first, then save it.");
  };
  useEffect(() => bridge.on(Events.keepMessage, (what) => keepByCommand.current(what)), []);
  const cannotSend = disabled || setupBlocked || picking || placingPicked || !selection || attachments.some((file) => !file.pending && !file.attachment) || !hasMessage;
  const removeKey = (id: number) => updatePendingKeys(draftKey, (current) => current.filter((key) => key.id !== id));
  const renameKey = (id: number, name: string) => updatePendingKeys(draftKey, (current) => current.map((key) => key.id === id ? { ...key, name } : key));
  const pastePlainKey = (id: number) => {
    const item = keys.find((key) => key.id === id);
    if (!item) return;
    applyEdit(appendEdit(field.current?.value ?? text, item.text, "\n")); removeKey(id);
  };
  // A duplicate replaces the saved reference of that name, or the earlier pending key.
  const replaceKey = (id: number) => {
    const item = keys.find((key) => key.id === id);
    if (!item) return;
    const saved = pastedSecretReferenceFiles(field.current?.value ?? text).find((ref) => ref.name === item.name);
    if (saved) applyEdit({ start: saved.start, end: saved.end, text: "", selection: { start: saved.start, end: saved.start } });
    else { const original = keys.find((key) => key.name === item.name); if (original && original.id !== id) removeKey(original.id); }
  };
  const secureKeys = async () => {
    if (securingKeys || !keys.length) return;
    const owner = draftKey, chat = bridge.chatId, saved: Array<{ key: PastedKey; file: string }> = [];
    setSecuringKeys(true); setAttachmentError(null);
    try {
      for (const key of keys) {
        const result = await bridge.request<{ file: string }>("storePastedSecret", { value: key.value });
        if (!isPendingKey(owner, key)) return;
        saved.push({ key, file: result.file });
      }
    } catch { setAttachmentError("Could not secure all keys. Try again."); }
    finally { setSecuringKeys(false); }
    await new Promise<void>(afterComposing);
    // The references belong to the draft that pasted the keys; another draft keeps them pending.
    if (!mounted.current || liveDraftKey.current !== owner || bridge.chatId !== chat) return;
    const { edit, inserted } = savedKeyReferences(field.current?.value ?? text, saved);
    if (!edit) return;
    if (writesElsewhere(field.current?.dom ?? null)) borrowFocus(() => applyEdit(edit)); else applyEdit(edit);
    updatePendingKeys(owner, (current) => current.filter((key) => !inserted.includes(key)));
  };
  const addFiles = (files: ReadonlyArray<File>, options: AttachmentInsertionOptions = DESCRIBED) => {
    if (disabled || !files.length) return;
    markTouched(); setAttachmentError(null);
    const selection = { start: field.current?.selectionStart ?? text.length, end: field.current?.selectionEnd ?? text.length };
    void pasteAttachments(draftKey, files, state.activeThreadId, selection, (cursor, keys) => {
      setCursor(cursor); placeCursor(cursor); describeNew(keys);
    }, options).catch((cause) => setAttachmentError(cause instanceof Error ? cause.message : String(cause)));
  };
  /** As in T3 Code, 32 KB of pasted text become a file, and less when the message has no room for it. Ctrl/Cmd+Shift+V keeps it text. */
  const foldPaste = (pasted: string): boolean => {
    const wouldExceedInputLimit = wouldTextPasteExceedLimit({ valueLength: (field.current?.value ?? text).length, selection: inputSelection(), textLength: pasted.length, maxLength: PROVIDER_SEND_TURN_MAX_INPUT_CHARS });
    if (disabled || pastedTextDisposition({ text: pasted, canAttach: true, wouldExceedInputLimit }) === "inline") return false;
    const file = new File([pasted], nextPastedTextFileName(attachments.map(({ name }) => name)), { type: "text/plain" });
    const error = attachments.length >= PROVIDER_SEND_TURN_MAX_ATTACHMENTS ? "Pasted text is too large for this message. Remove some text or an attachment, then paste again."
      : file.size > PROVIDER_SEND_TURN_MAX_FILE_BYTES ? "Pasted text is too large to attach. Reduce the clipboard contents or save a smaller excerpt as a file." : null;
    if (error) { if (wouldExceedInputLimit) setAttachmentError(error); return wouldExceedInputLimit; }
    addFiles([file], { pastedText: true });
    setPasteNote(`Large paste attached as ${file.name} (${formatAttachmentSize(file.size, undefined, "en")}). Use ${isMac ? "Cmd" : "Ctrl"}+Shift+V to keep a large paste as text.`);
    return true;
  };
  const pasteClipboard = (payload: ComposerClipboardPayload, pictures: ReadonlyArray<string>) => {
    if (disabled) return;
    markTouched(); setAttachmentError(null);
    const input = field.current;
    if (input?.table) {
      const { value } = input, draft = readDraft(draftKey), plan = planComposerPaste(payload, { ...draft, text: value }, { start: value.length, end: value.length }, () => crypto.randomUUID());
      if (input.pasteInTable(plan.text.slice(value.length), pictures, besideChange(draft, { ...draft, contexts: plan.contexts }))) return;
    }
    const room = input?.apart(payload.text, inputSelection());
    void pasteComposerClipboard(draftKey, room ? { ...payload, text: room.text } : payload, room ?? inputSelection(), (cursor) => {
      setCursor(cursor); placeCursor(cursor);
    }, pictures).catch((cause) => setAttachmentError(cause instanceof Error ? cause.message : String(cause)));
  };
  // What is marked is copied with what backs its references.
  const copySelection = (event: ClipboardEvent, cut: boolean, marked: TextSelection, said?: string): boolean => {
    // A cut text that is pasted back brings the pictures along that it took.
    if (cut && marked.start === 0 && marked.end === text.length) noteCut(draftKey, text, cutTakes().unnamed ? unnamedPictures(text, draft.attachments) : []);
    const clip = buildComposerClipboard({ text: said ?? field.current?.value ?? text, contexts }, said === undefined ? marked : { start: 0, end: said.length }, state.clipboardNonce);
    return !!clip && writeComposerClipboard(event, clip);
  };
  const pickFiles = () => {
    const selection = { start: field.current?.selectionStart ?? text.length, end: field.current?.selectionEnd ?? text.length };
    setPicking(true); setAttachmentError(null);
    // In Full access, as in T3 Code, a file over the upload limit is inserted as its local path instead.
    const { allowed: localPathFallback, destination } = localPathTarget(latestHostState() ?? state);
    void trackAttachmentWork(draftKey, pickAttachments({ localPathFallback }, state.activeThreadId).then((result) => {
      const { paths, upload } = result;
      if (result.attachments.length || paths.length) {
        markTouched();
        if (mounted.current) { pickedFiles.current = { draftKey, attachments: result.attachments, paths, upload, selection, destination }; setPlacingPicked(true); }
        // This composer is gone (a reconnect or thread switch remounted it), so nothing here can re-check the draft's
        // machine and permissions; the uploaded files still go to the draft, the local paths do not.
        else { addDraftAttachments(draftKey, result.attachments, selection, DESCRIBED, []); upload(draftKey); if (paths.length) reportDroppedPaths(); }
      }
      showError(result.errors.join("\n"));
    })).catch((cause) => showError(cause instanceof Error ? cause.message : String(cause))).finally(() => { setPicking(false); focusBack(); });
  };
  const openQuote = (citation: AssistantCitation) => window.dispatchEvent(new CustomEvent("t3-open-citation", { detail: citation }));
  // "Cite" on a picture: into this draft, wherever the user is once the picture is ready, and its description opens. An open question takes it into its answer instead.
  // Several stand in the order in which they were cited, whichever is ready first.
  const cited = useRef<Promise<void>>(Promise.resolve()), addPicture = useRef((_: Promise<File>): boolean => false); addPicture.current = (coming) => {
    if (disabled) return false;
    const { activeThreadId } = state, clicked = inputSelection();
    showMessage.current(); field.current?.focus(); markTouched(); setAttachmentError(null);
    const ready = coming.then(async (file) => { await compareHeldPictures(draftKey, file).catch(() => undefined); return file; });
    const placed = Promise.all([ready, cited.current]).then(([file]) => new Promise<{ readonly uploaded?: Promise<void> }>((done) => afterComposing(() => {
      const shown = mounted.current && liveDraftKey.current === draftKey, input = shown ? field.current : null, at = input ? { start: input.selectionStart, end: input.selectionEnd } : readDraftSelection(draftKey) ?? clicked;
      const added = (cursor: number, keys: ReadonlyArray<string>) => { if (shown && liveDraftKey.current === draftKey) { setCursor(cursor); placeCursor(cursor); describe(keys); } };
      const held = borrowFocus(() => citeHeldPicture(draftKey, file, at.end));
      if (held) { added(held.cursor, held.named ? [] : [held.key]); done({}); return; }
      done({ uploaded: pasteAttachments(draftKey, [file], activeThreadId, at, added, DESCRIBED, true).catch((cause: unknown) => showError(cause instanceof Error ? cause.message : String(cause))) });
    })));
    cited.current = Promise.allSettled([cited.current, placed]).then(() => undefined);
    void trackAttachmentWork(draftKey, placed.then(({ uploaded }) => uploaded).catch(() => undefined));
    return true;
  };
  useEffect(() => { const add = (event: Event) => { if (addPicture.current((event as CustomEvent<Promise<File>>).detail)) event.preventDefault(); }; window.addEventListener("t3-add-to-message", add); return () => window.removeEventListener("t3-add-to-message", add); }, []);
  // A whole-file reference has no position to carry, so it opens the file as-is.
  const openFileReference = (context: FileReference) => run("openLink", { href: context.range ? `${context.uri}:${context.range.start.line}:${context.range.start.column}` : context.uri });
  const activateInlineReference = (position: number, comment = true): boolean => {
    // Two that touch meet at one place, which is the second one's.
    const here = <Label extends TextSelection>(all: ReadonlyArray<Label>) => all.findLast(({ start, end }) => start <= position && position <= end);
    const fileContext = here(fileReferenceOccurrences(text, contexts))?.context;
    if (fileContext) { void openFileReference(fileContext); return true; }
    const reference = here(collectComposerContextReferences(text));
    if (reference?.kind === "thread") {
      const context = contexts.find(context => context.type === "thread" && context.record.contextId === reference.contextId);
      if (context?.type === "thread") { void run("openSessionTab", { threadId: context.record.threadId, environmentId: context.record.environmentId }); return true; }
    }
    if (reference?.kind === "response") {
      const context = contexts.find((context) => context.type === "response" && context.record.contextId === reference.contextId);
      if (context?.type === "response") { window.dispatchEvent(new CustomEvent("t3-open-citation", { detail: context.record.citation })); return true; }
    }
    if (reference?.kind === "assistant-quote") {
      const context = contexts.find((context) => context.type === "assistant" && context.contextId === reference.contextId);
      if (context?.type === "assistant") { if (state.fork && !comment) openQuote(context.citation); else onEditCitation(context); return true; }
    }
    const label = here(labels);
    return label ? openCaption(label.start) : false;
  };
  const openCaption = (start: number): boolean => {
    const label = labels.find((label) => label.start === start), node = field.current?.chipsShown().find((chip) => chip.range()?.start === start)?.dom;
    if (!label || !node || disabled || picking) return false;
    setCaption({ key: label.file.key, start, chip: node, words: label.words, anchor: node.getBoundingClientRect() }); return true;
  };
  const closeCaption = (skipOthers = false) => { setCaption(null); setToDescribe((keys) => skipOthers ? [] : keys.slice(1)); field.current?.focus(); };
  // A label that is deleted ends its description, or the undo that brings it back would open it again and take the keyboard.
  useEffect(() => { if (caption && !captionFile) { setCaption(null); setToDescribe((keys) => keys.filter((key) => key !== caption.key)); } }, [caption, captionFile]);
  useEffect(() => {
    const [next] = toDescribe; if (!next || captionFile) return;
    // Its label is drawn with this commit. One that went away meanwhile needs no words.
    const label = labels.find(({ file }) => file.key === next);
    if (!label || !openCaption(label.start)) setToDescribe((keys) => keys.slice(1));
  }, [toDescribe, captionFile, labels]);
  /** New words for one label, as one step of the field's own undo. The result is where it stands, or null when nothing was written. The picture learns them first, so the label is its own at once. */
  const renamePicture = (at: Omit<NonNullable<typeof caption>, "anchor">, value: string, given = true): number | null => {
    const words = cleanWords(value), current = readDraft(draftKey), start = field.current?.chipsShown().find(({ dom }) => dom === at.chip)?.range()?.start, own = pictureLabels(current.text, current.attachments).filter(({ file }) => file.key === at.key);
    // A label that was drawn anew is known by its words, the nearest one first.
    const label = own.find((label) => label.start === start) ?? own.filter((label) => label.words === at.words).sort((a, b) => Math.abs(a.start - at.start) - Math.abs(b.start - at.start))[0] ?? (own.length === 1 ? own[0] : undefined);
    if (!label || !field.current || field.current.value !== current.text || disabled || picking || inFlight) return null;
    if (label.words === words) return label.start;
    updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((file) => file.key === at.key ? withWords(file, words, given) : file) }));
    const next = pictureLabel(label.file.number!, words), end = label.start + next.length;
    applyEdit({ start: label.start, end: label.end, text: next, selection: { start: end, end } }); return label.start;
  };
  /** To write on behind the picture. A space that ends its line is there for that; before a word, the cursor stays in front of the space. */
  const standBehind = (start: number): void => {
    const input = field.current, end = input && pictureLabels(input.value, readDraft(draftKey).attachments).find((label) => label.start === start)?.end; if (!input || !end) return;
    input.setSelectionRange(/^ (?:\n|$)/.test(input.value.slice(end, end + 2)) ? end + 1 : end); input.revealCaret();
  };
  /** The label stays as it is, so there is nothing in the text to undo; words that were only the old file's name go with it. */
  const replacePicture = async (at: NonNullable<typeof caption>, value: string): Promise<void> => {
    setAttachmentError(null);
    try {
      const result = await trackAttachmentWork(draftKey, pickAttachments({ picture: true }, state.activeThreadId));
      const next = result.attachments[0];
      if (result.errors.length) setAttachmentError(result.errors.join("\n"));
      if (!next?.attachment) return;
      const old = readDraft(draftKey).attachments?.find((file) => file.key === at.key);
      if (!old) { await bridge.request("releaseAttachment", { attachmentId: next.attachment.id }); return; }
      const named = !isGiven(old, at.words) && value === at.words, words = named ? namedWords(next.name) : value;
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((file) => file.key === at.key ? { ...next, key: next.key, ...(file.number === undefined ? {} : { number: file.number, contextId: file.contextId ?? pictureId(file.number) }), ...(file.words ? { words: file.words } : {}), ...(file.given ? { given: file.given } : {}) } : file) }), undefined, true);
      if (old.attachment) void bridge.request("releaseAttachment", { attachmentId: old.attachment.id }).catch(() => undefined);
      setCaption((open) => open?.key === at.key ? { ...open, key: next.key, words } : open);
      if (named) renamePicture({ ...at, key: next.key }, words, false);
    } catch (cause) { setAttachmentError(cause instanceof Error ? cause.message : String(cause)); }
  };
  const [pictureMenu, setPictureMenu] = useState<RowMenuRequest | null>(null), closePictureMenu = useCallback(() => setPictureMenu(null), []);
  /** What a small picture can do, above the text or in it. An action it cannot do now is left out, as in T3 Code. */
  const commentOf = ({ node: { attrs } }: MessageChip): string | undefined => (attrs.citation as AssistantCitation | null | undefined)?.comment ?? contexts.flatMap((context) => context.type === "assistant" && context.contextId === attrs.contextId ? [context.citation.comment] : [])[0];
  const openPictureMenu = (event: React.MouseEvent) => {
    const chip = event.target instanceof Element ? event.target.closest<HTMLElement>(".composer-attachment[data-key]") : null, file = attachments.find(({ key }) => key === chip?.dataset.key);
    if (!chip || !file || !isPicture(file) || file.number === undefined || disabled || inFlight || picking) return;
    event.preventDefault(); event.stopPropagation();
    const { key } = file, clicked = field.current?.chipsShown().find(({ dom }) => dom.contains(chip))?.range()?.start, label = labels.find((entry) => entry.file.key === key && (clicked === undefined || entry.start === clicked)), box = chip.getBoundingClientRect(), byKey = event.clientX === 0 && event.clientY === 0;
    const name = () => { markTouched(); const after = nameDraftPicture(draftKey, key, inputSelection()); if (after !== null) { setCursor(after); focusCursor(after); } };
    setPictureMenu({ label: `Picture ${file.number}`, x: byKey ? box.left : event.clientX, y: byKey ? box.bottom : event.clientY, items: [
      { label: "Name it here in the text", run: name },
      { label: "Edit description…", run: () => {
        if (label && openCaption(label.start)) return;
        // One that only the comment on a quote names is described there: a label in the text would name it twice.
        const quote = !label && file.contextId ? field.current?.chipsShown().find((entry) => commentOf(entry)?.includes(file.contextId!)) : undefined; if (quote) openBox(quote); else { name(); setToDescribe([key]); }
      } },
      ...(label ? [{ label: "Replace picture…", run: () => { void replacePicture({ key, start: label.start, chip: field.current?.chipsShown().find((entry) => entry.range()?.start === label.start)?.dom, words: label.words, anchor: box }, label.words); } }] : []),
      ...(file.previewUrl && !file.pending ? [{ label: "Copy picture", run: () => { void copyImage(file.previewUrl!).catch((cause: unknown) => setAttachmentError(cause instanceof Error ? cause.message : String(cause))); } }] : []),
    ] });
  };
  /** VS Code draws the menu of the text, with its Cut, Copy and Paste. The rows for a list's numbers and for a table are commands that this names for it. */
  const listPlace = useRef<NumberedPlace | null>(null), tablePlace = useRef<TablePlace | null>(null), [askedNumber, setAskedNumber] = useState<NumberedPlace | null>(null), closeNumber = useCallback(() => { setAskedNumber(null); if (!writesElsewhere(field.current?.dom ?? null)) field.current?.focus(); }, []);
  const inTable = field.current?.table ?? null;
  const openTextMenu = (event: React.MouseEvent<HTMLElement>) => {
    openPictureMenu(event); if (event.defaultPrevented) return;
    const place = listPlace.current = disabled || picking ? null : field.current?.numberAt(event.target, event.clientY, event.button !== 2) ?? null;
    tablePlace.current = disabled || picking ? null : field.current?.cellAt(event.target, event.button !== 2) ?? null;
    if (tablePlace.current) event.currentTarget.dataset.vscodeContext = JSON.stringify({ t3Table: true }); else if (place) event.currentTarget.dataset.vscodeContext = JSON.stringify({ t3List: true, t3ListContinue: place.nextNumber !== null && place.nextNumber !== place.number, t3ListRestart: place.number !== 1 }); else delete event.currentTarget.dataset.vscodeContext;
  };
  useEffect(() => bridge.on(Events.changeTable, (action) => { if (tablePlace.current) field.current?.changeTable(tablePlace.current, String(action)); }), []);
  useEffect(() => bridge.on(Events.listNumber, (what) => {
    const place = listPlace.current; if (!place) return;
    if (what === "ask") setAskedNumber(place); else if (what === "restart") field.current?.setNumber(place, 1); else if (place.nextNumber !== null) field.current?.setNumber(place, place.nextNumber);
  }), []);
  // Effort, speed and Ultracode belong to the chosen model, so they live in the model picker (a
  // Reasoning column and its footer) rather than as three more selects in the composer row.
  // Choosing Ultrathink still edits the prompt exactly as before; this only moves where it is offered.
  const optionsDisabled = busy || thread?.providerNativeSubagent || !selection;
  const chooseEffort = (value: string) => {
    if (!effort) return;
    // Re-applying Ultrathink while the prompt already carries it would rewrite the text and add an undo
    // step. Any other level may be re-sent: choosing the model's shown default pins it explicitly.
    if (promptEffort && value === "ultrathink") return;
    if (effort.promptInjectedValues?.includes(value)) {
      closeModels();
      setText(text.trim() ? applyClaudePromptEffortPrefix(text, "ultrathink") : "Ultrathink:\n", "take-focus"); return;
    }
    if (promptEffort) {
      const body = text.replace(/^Ultrathink:\s*/i, "");
      if (isClaudeUltrathinkPrompt(body)) return;
      setText(body, "take-focus");
    }
    setBusy(true); void run("setModelOption", { ...target, optionId: effort.id, value }).finally(() => setBusy(false));
  };
  const stepEffort = useRef<(direction: 1 | -1) => void>(() => undefined);
  stepEffort.current = (direction) => {
    // A typed Ultrathink is the prompt's own text; stepping away would rewrite the draft.
    if (optionsDisabled || disabled || promptEffort || chatAway()) return;
    const next = steppedEffort(effort, effortValue, direction);
    if (next) chooseEffort(next);
  };
  useEffect(() => bridge.on(Events.stepEffort, (direction) => { if (direction === 1 || direction === -1) stepEffort.current(direction); }), []);
  const ultracode = ultracodeOption(model, selection);
  const pickerExtras = {
    reasoning: effort ? <div role="group" aria-label="Effort level" data-value={effortValue} title={effort.description ?? effort.label}><header>Reasoning</header>
      {effort.options.map((option) => <div className="model-row" key={option.id}><button className="model-choice" data-value={option.id} aria-pressed={option.id === effortValue} title={option.description} disabled={optionsDisabled} onClick={() => chooseEffort(option.id)}>
        <span>{effortOptionLabel(option)}</span>{option.id === effortValue ? <CheckIcon size={13} /> : null}</button></div>)}</div> : null,
    footer: <>
      {speed ? <label className={`speed-control${isPremiumSpeed(speed.current) ? " premium" : ""}`} title={isPremiumSpeed(speed.current) ? `${speed.current!.description ?? speed.current!.label}: costs more per request` : speed.label}>Speed{isPremiumSpeed(speed.current) ? <ZapIcon size={12} aria-hidden="true" /> : null}<select aria-label="Speed" value={speed.current?.id ?? ""} disabled={optionsDisabled} onChange={(event) => {
        const choice = speed.choices.find((item) => item.id === event.target.value); if (!choice) return;
        setBusy(true); void run("setModelOption", { ...target, optionId: speed.optionId, value: choice.value }).finally(() => setBusy(false));
      }}>{speed.current ? null : <option value="" disabled>{speed.explicit ? "Unavailable" : "Default"}</option>}{speed.choices.map((choice) => <option key={choice.id} value={choice.id} title={choice.description}>{speedChoiceLabel(choice)}</option>)}</select></label> : null}
      {ultracode ? <label title={ultracode.description ?? ultracode.label}>{ultracode.label}<select aria-label={ultracode.label} value={ultracode.value ? "on" : "off"} disabled={optionsDisabled} onChange={(event) => {
        setBusy(true); void run("setModelOption", { ...target, optionId: ultracode.id, value: event.target.value === "on" }).finally(() => setBusy(false));
      }}><option value="off">Off</option><option value="on">On</option></select></label> : null}
    </>,
  };
  const permissions = <PermissionPicker mode={runtimeMode} modes={provider?.supportedRuntimeModes?.length ? provider.supportedRuntimeModes : RuntimeMode.literals} denial={(mode) => managedRuntimeModeDenial(state.managedPolicy, mode)} narrow={compactControls}
    disabled={busy || thread?.providerNativeSubagent === true || !selection} onPick={(mode) => { void run("setModes", { ...target, runtimeMode: mode }); }} />;
  const worktree = state.remoteSession || state.fork ? null : <div className="composer-traits"><WorktreeSelector state={state} disabled={busy || state.sending || thread?.providerNativeSubagent === true} /></div>;
  // Beside the agent's turn this Stop ends the helpers and tasks too, unless the server lets them go on.
  const stopButton = canStop && thread ? <span className="stop-place"><StopButton className={stopping ? "stop-button stopping" : "stop-button"} stop={{ threadId: thread.id, ...(running ? {} : { everything: true as const }) }} hint={running ? "Still running. Click again to stop the agent." : "Still running. Click again to stop it."} aria-label={stopLabel(stop)} title={stopping ? "Stopping…" : "Stop generation"} disabled={stopping} onStop={stopAgent}><SquareIcon size={12} fill="currentColor" />{stopping ? <span>Stopping…</span> : null}</StopButton>
    {escapeStops ? <span className="harm-hint" role="status">Press Escape again to stop</span> : null}</span> : null;
  const requests = <PendingRequests key="requests" state={state} writing={recovery.ready ? !!(text.trim() || attachments.length || visibleContexts.length || keys.length) || Date.now() - typedAt.current < JUST_TYPED_MS : undefined} focusMessage={() => { if (asking) focusWhenBack.current = true; else field.current?.focus(); }} turns={questions} onAsking={setAsking} stop={stopButton} />;
  const drafts = keepsDrafts && state.drafts?.length ? <DraftsSection drafts={state.drafts} open={draftsOpen} onOpen={setDraftsOpen} busy={draftBusy || !!disabled} editBlocked={asking ? "Answer the question to edit a draft" : null}
    onAction={(draft, action, sendAt) => { void draftAction(draft.id, action, sendAt); }} onEdit={(draft) => { trackDraftOpening(editSavedDraft(draft.id)); }} /> : null;
  const otherUnsent = unsent.other === null ? null : <OtherUnsentText key={draftKey} threadId={state.activeThreadId!} other={unsent.other} onUseBoth={useBoth} blocked={asking ? "Answer the question first" : null} onUse={useOther} onKeepMine={unsent.keepMine} />;
  const activity = <ConversationActivity key={`activity:${draftKey}`} state={state} sendHeadNow={sendHeadNow} drafts={drafts || otherUnsent ? <>{otherUnsent}{drafts}</> : null} />;
  /** The window with the big field, for what a label says. */
  const openBox = (chip: MessageChip): void => {
    const at = chip.range()?.start, { attrs, type } = chip.node; if (at === undefined || inputDisabled || inFlight || restoring || picking) return;
    if (type.name === "composer-citation") onEditCitation({ type: "assistant", citation: attrs.citation as AssistantCitation }, (comment) => chip.edits.write(comment, true)); else activateInlineReference(at);
  };
  /** A click on a label opens what it stands for, and Ctrl/Cmd+click on a quote its comment. One on its words puts the cursor there, as anywhere in the text; a double click opens the window. */
  const openAt = (event: React.MouseEvent) => {
    const input = field.current, dom = event.target instanceof Element ? event.target.closest(".message-chip") : null; if (!input || !dom || event.shiftKey || event.altKey || !input.readOnly && !event.ctrlKey && !event.metaKey && labelWordsOf(event.target)) return;
    const chip = input.chipsShown().find((chip) => chip.dom === dom), at = chip?.range()?.start; if (!chip || at === undefined) return;
    if (chip.node.type.name === "composer-mention") void run("openLink", { href: String(chip.node.attrs.path) });
    else if (event.target instanceof Element && event.target.closest(".label-said") || chip.node.type.name === "composer-citation" && (event.ctrlKey || event.metaKey)) openBox(chip);
    else if (chip.node.type.name === "composer-citation") openQuote(chip.node.attrs.citation as AssistantCitation);
    else activateInlineReference(at, event.ctrlKey || event.metaKey);
  };
  const openBoxAt = (event: React.MouseEvent) => { const dom = event.target instanceof Element ? event.target.closest(".words-label")?.closest(".message-chip") : null, chip = dom && field.current?.chipsShown().find((chip) => chip.dom === dom); if (chip) openBox(chip); };
  // A key press draws none of the chips anew: only what they show does.
  const latest = useRef({ openBox, run }); latest.current = { openBox, run };
  const chipFiles = draft.attachments ?? NO_FILES;
  const drawChip = useMemo(() => {
    const shown: ChipDraft = { contexts, attachments: chipFiles, quoteNumbers, place: `${draftKey}:${machinesKey}`, locked: busy, modelName: (instanceId, model) => modelNamed(models, instanceId, model), openBox: (chip) => latest.current.openBox(chip) };
    return (chip: MessageChip) => <ChipLabel chip={chip} draft={shown} />;
  }, [contexts, chipFiles, quoteNumbers, draftKey, machinesKey, busy, models]);
  const drawLink = useCallback((link: ComposerLink, edit: () => void) => <LinkChip link={link} isMac={isMac} edit={edit} open={(href) => { void latest.current.run("openLink", { href }); }} />, []);
  const handlers: MessageHandlers = {
    listAssist: () => editingPreferences.listAssist,
    pictures: (edit) => picturesMovedBy(edit, readDraft(draftKey).attachments ?? [], cutTakes()),
    beside: (after) => { const draft = readDraft(draftKey); return besideChange(draft, withoutLostTime({ ...draft, text: after })); },
    comment: (contextId, words) => {
      const draft = readDraft(draftKey), at = draft.contexts.findIndex((context) => context.type === "assistant" && context.contextId === contextId), quote = draft.contexts[at];
      return quote?.type === "assistant" ? besideChange(draft, { ...draft, contexts: draft.contexts.with(at, { ...quote, citation: withAssistantCitationComment(quote.citation, words) }) }) : null;
    },
    change: ({ value, start, end, textChanged, by, moves, beside, names }: MessageChange) => {
      setCursor(start); onSelectionChange({ start, end }); if (!textChanged && !moves?.length && !beside) return;
      if (by !== "program") typedAt.current = Date.now();
      if (by === "history") historyText.current = value;
      setText(value, "keep-focus", moves, beside, names); setDismissedTrigger(null);
    },
    copy: copySelection,
    paste: (event) => {
      const data = event.clipboardData; if (!data) return { pictures: [], asText: true };
      // Our own HTML carries quotes, replies and files.
      const html = data.types.includes("text/html") ? data.getData("text/html") : "";
      const payload = html.includes("data-t3-composer=") ? parseComposerClipboardHtml(html, state.clipboardNonce) : undefined;
      if (payload) { pasteClipboard(payload, cutPictures(draftKey, data.getData("text/plain"))); return true; }
      const files = data.files.length ? [...data.files] : [...data.items].map((item) => item.kind === "file" ? item.getAsFile() : null).filter((file): file is File => file !== null);
      if (files.length) { addFiles(files); return true; }
      const asText = Date.now() < pasteAsTextUntil.current; pasteAsTextUntil.current = 0;
      const pasted = !asText && !disabled && !picking ? pastedKeyEdit(data.getData("text/plain"), inputSelection()) : null;
      // T3 0.1.17: one key alone fills an open secret request's empty field; the draft is untouched.
      if (pasted && thread && pasted.keys.length === 1 && !pasted.rest && fillPendingSecretRequest(thread.id, pasted.keys[0]!.value)) return true;
      if (!pasted || !state.pastedSecretFiles) return !asText && foldPaste(data.getData("text/plain").replace(/\r\n?/g, "\n")) || { pictures: cutPictures(draftKey, data.getData("text/plain")), asText };
      // Otherwise detected keys become chips and only the rest is pasted, as one step.
      markTouched(); setAttachmentError(null); addPendingKeys(draftKey, pasted.keys); if (pasted.edit) applyEdit(pasted.edit);
      return true;
    },
    key: (event) => {
      if (isPasteAsTextShortcut(event, isMac)) pasteAsTextUntil.current = Date.now() + 1000;
      const at = inputSelection();
      if (event.key === "Enter" && event.altKey && activateInlineReference(at.start)) return true;
      const intent = composerKeyIntent(event, { isMac, sendShortcut: state.sendShortcut, prompt: text, running, isNewChat: !thread, hasQueued: !!state.queue?.entries.length, composerEmpty: !text.trim() && !visibleContexts.length && !attachments.length, hasTab: hasTab() });
      if (suggestionsOpen) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { setSuggestionIndex(items.length ? (highlighted + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length : 0); return true; }
        if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && showsFilters && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) { filterMentions(mentionTabBeside(mention, scope.kinds, event.key === "ArrowRight" ? 1 : -1)); return true; }
        // Enter picks a suggestion whether it would send or start a new line; the opposite shortcut still sends.
        // With nothing to pick, the key keeps its usual meaning, as in T3 Code's composer.
        if (items[highlighted] && ((event.key === "Enter" && !event.shiftKey && (intent === "send" || intent === "newline")) || (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey))) { chooseSuggestion(items[highlighted]); return true; }
      }
      if (field.current?.tableKey(event)) return true;
      if ((event.key === "ArrowUp" || event.key === "ArrowDown") && thread && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) { const back = event.key === "ArrowUp"; if (canRecall() && field.current?.onEdgeLine(back ? "first" : "last") && recall(thread.id, back)) return true; }
      if (event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey) { const edit = indentMarkdown(text, at, event.shiftKey); if (edit) applyEdit(edit); return !!edit; }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && ["b", "i"].includes(event.key.toLowerCase())) { applyFormat(event.key.toLowerCase() === "b" ? "bold" : "italic"); return true; }
      if (intent === "sendQueuedNow") { sendHeadNow.current?.(event.repeat); return true; }
      if (intent === "send" || intent === "alternate" || intent === "next" || intent === "close") { void send(intent); return true; }
      return intent === "newline" && !!field.current?.newLine();
    },
  };
  const waits = !!state.fork && state.pending.userInputs.length > 0;
  return <div className={state.fork ? "composer-area with-row" : "composer-area"}><div className="composer-column">
    {state.fork ? null : requests}
    {recovery.error ? <p className="composer-attachment-error" role="alert">{recovery.error}</p> : null}
    {activity}
    {preparations.filter((item) => item.phase !== "ready" || item.backgroundRunning).map((preparation) => <WorktreePreparation key={preparation.id} preparation={preparation} />)}
    {thread?.archived ? <div className="archived-banner">This thread is archived.<button className="text-button" onClick={() => { void run("threadAction", { threadId: thread.id, action: "unarchive" }); }}>Restore thread</button></div> : null}
    {thread?.providerNativeSubagent ? <p className="subagent-readonly" role="status">This conversation is controlled by its provider. Send instructions in the parent conversation.</p> : null}
    {state.fork ? <CloneBanner state={state} /> : <MachineChip state={state} disabled={busy || state.sending} />}
    {/* Directly on the box, so that one line goes round both. */}
    {state.fork ? requests : null}
    <div className="composer-box" hidden={asking} data-away={asking || undefined} data-outlined={waits ? "message" : undefined} onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={(event) => { if (event.dataTransfer.files.length) { event.preventDefault(); addFiles([...event.dataTransfer.files]); } }}>
      <ComposerResize height={chosenHeight} measure={() => field.current?.dom.offsetHeight ?? MIN_COMPOSER_HEIGHT} onLive={setLiveHeight} onCommit={(height) => { setEditingPreferences({ height }); setLiveHeight(undefined); }} />
      <ComposerFormatting disabled={disabled || picking} listAssist={editingPreferences.listAssist} onListAssist={() => setEditingPreferences({ listAssist: !editingPreferences.listAssist })} onAttach={pickFiles} onTable={() => field.current?.insertTable()} table={inTable} onFormat={applyFormat} onIndent={(outdent) => applyEdit(indentMarkdown(text, inputSelection(), outdent, true))} assistIcon={Boolean(state.fork)} tabs={waits ? <AnswerTabs open="message" onOpen={() => questions.current?.open()} /> : undefined} />
      {promptSuggestion ? <div className="prompt-suggestion"><button type="button" className="prompt-suggestion-apply" title="Use this prompt" aria-label={`Use suggested prompt: ${promptSuggestion.text}`} onClick={() => {
        // Through applyEdit, so the insertion is a step of the message box's undo.
        applyEdit({ start: 0, end: text.length, text: promptSuggestion.text, selection: { start: promptSuggestion.text.length, end: promptSuggestion.text.length } });
        setDismissedSuggestionRun(promptSuggestion.runId);
      }}><WandSparklesIcon size={12} /><span>{promptSuggestion.text}</span></button>
        <button type="button" className="icon-button" aria-label="Dismiss suggested prompt" onClick={() => setDismissedSuggestionRun(promptSuggestion.runId)}><XIcon size={12} /></button></div> : null}
      {suggestionsOpen ? <ComposerSuggestions row={showsFilters ? <MentionFilterRow filter={mention} scope={scope} onQuery={filterMentions} onRefocus={() => field.current?.focus()} /> : undefined} items={items} selected={highlighted} pending={scopePending || suggestions.pending} error={filterBlock ?? suggestions.error} empty={noMatches(mention)} onSelect={chooseSuggestion} onHighlight={setSuggestionIndex} /> : null}
      {keys.length ? <PastedKeyChips keys={keys} savedNames={savedKeyNames} busy={securingKeys || busy} canSecure={state.pastedSecretFiles === true} onSecure={() => { void secureKeys(); }}
        onRemove={removeKey} onPlain={pastePlainKey} onRename={renameKey} onReplace={replaceKey} /> : null}
      {/* A draft from before the labels: its files have no place in the text. */}
      {looseFiles.length ? <div className="composer-chips" role="group" aria-label="Attached files" onContextMenu={openPictureMenu}>{looseFiles.map((file) => <div className="composer-chip composer-attachment" key={file.key} data-key={file.key} title={file.name}>
        {file.number === undefined ? null : <span className="picture-number">{file.number}</span>}{file.previewUrl ? <img className="attachment-thumb" src={file.previewUrl} alt="" /> : <FileIcon size={12} />}<span className="attachment-name">{file.name}</span>
        <button className="icon-button remove-attachment" aria-label={`Remove ${file.name}`} disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => { void removeDraftAttachment(draftKey, file.key).catch((cause) => setAttachmentError(String(cause))); }}><XIcon size={12} /></button></div>)}</div> : null}
      {pasteNote ? <div className="composer-note" role="status">{pasteNote}</div> : null}
      {attachmentError ? <div className="composer-attachment-error" role="alert">{attachmentError}</div> : null}
      <div className="composer-field" data-opening={opening || undefined} style={{ "--message-height": chosenHeight === null ? undefined : `${chosenHeight}px`, "--message-ceiling": `${AUTO_COMPOSER_CEILING}px` } as React.CSSProperties} onClick={openAt} onDoubleClick={openBoxAt} onContextMenu={openTextMenu}>
        <MessageEditor draftKey={draftKey} field={field} value={text} parts={parts} handlers={handlers} disabled={inputDisabled} readOnly={inFlight || restoring || picking} chip={drawChip} link={drawLink} attributes={{
          class: "message-text", role: "textbox", "aria-multiline": "true", "aria-label": "Message", title: shortcutHint, "aria-placeholder": running ? "Send a follow-up…" : "Ask anything, or describe a task…",
          "aria-readonly": inFlight || restoring || picking ? "true" : undefined, "aria-disabled": inputDisabled ? "true" : undefined,
          "aria-description": `${openModifier}+click a file reference to open its source, an image reference to describe it or a quote reference to edit its comment; Alt+Enter opens the reference at the cursor${hasTab() ? ", and elsewhere sends and closes the tab" : ""}.`,
          "aria-controls": suggestionsOpen ? "composer-suggestions" : undefined, "aria-expanded": String(suggestionsOpen), "aria-autocomplete": "list", "aria-activedescendant": suggestionsOpen && items.length ? `composer-suggestion-${highlighted}` : undefined }} /></div>
      {!selection && !draftMachineAway(state) ? <div className="composer-hint">No models available. Configure a provider in T3 Code.</div> : null}
      {/* The project is fixed by the window's folder or the chosen machine; the chip appears only with several folders, or none. */}
      {!thread && !state.draft.environmentId && state.workspaceRoots.length !== 1 ? <div className="composer-project"><button className="project-trigger" aria-label="Choose project" title={state.draft.workspaceRoot ?? projectLabel} disabled={busy || state.workspaceRoots.length === 1 || !!state.draft.environmentId} onClick={() => {
        setBusy(true); void run("chooseProject").finally(() => setBusy(false));
      }}><FolderIcon size={12} /><span>{projectLabel}</span><ChevronDownIcon size={11} /></button></div> : null}
      <div className="composer-bottom">
        <div ref={controls} className="composer-controls">
          <button ref={modelTrigger} className="model-trigger" title={triggerLabel} data-effort={effortValue || undefined} disabled={busy || thread?.providerNativeSubagent} onClick={() => setModelsOpen(!modelsOpen)} aria-expanded={modelsOpen} aria-label="Choose model">{isPremiumSpeed(speed?.current) ? <ZapIcon size={12} aria-hidden="true" /> : null}<span>{triggerLabel}</span><ChevronDownIcon size={12} /></button>
          {modelsOpen && modelTrigger.current ? <ModelPicker state={state} selection={selection} anchor={modelTrigger.current} onClose={closeModels} extras={pickerExtras} /> : null}
          {permissions}
          {compactControls && worktree ? <details ref={overflow} className="composer-options-overflow"><summary className="icon-button" aria-label="Worktree" title="Worktree"><MoreHorizontalIcon size={16} /></summary><div className="composer-options-popup">{worktree}</div></details> : worktree}
          <ContextMeter usage={state.contextUsage} />
        </div>
        <div className="composer-send-controls">
          {sendBlock ? <span className="composer-shortcuts" role="status"><span>{sendBlock === "Send when it reconnects" ? "Your draft is kept" : sendBlock}</span><span>{sendBlock === "Send when it reconnects" ? sendBlock : "Your draft is kept"}</span></span>
            : <span className="composer-shortcuts" aria-hidden="true"><span>{hints.primary}</span><span>{hints.secondary}</span></span>}
          {thread?.forceStopRunId ? <button className="stop-button" title="Agent not responding to Stop" onClick={() => { void run("forceStop", { threadId: thread.id, runId: thread.forceStopRunId }); }}>Force stop</button> : null}
          {stopButton}
          <span className="send-group"><button className="send-button" aria-label="Send message" title={policyBlock ?? shortcutHint} disabled={cannotSend} onClick={(event) => { void send(event.ctrlKey || event.metaKey ? "alternate" : "send"); }}><ArrowUpIcon size={17} /></button>
            {keepsDrafts ? <SendOptions key={draftKey} disabled={disabled || picking || placingPicked || !hasMessage} canSend={!cannotSend} queues={running} keptSendAt={hasMessage ? draft.sendAt : undefined} picking={pickingTime && hasMessage} onPicking={setPickingTime} onSend={() => { void send(); }} onSendAndClose={hasTab() ? () => { void send("close"); } : undefined} onSave={keepMessage} /> : null}</span>
        </div>
      </div>
    </div>
    {state.fork ? <ComposerRow state={state} disabled={busy || state.sending} locked={thread?.providerNativeSubagent === true}><ColumnsControl /></ComposerRow> : null}
    {askedNumber ? <ListNumberWindow number={askedNumber.number} anchor={askedNumber.box} onClose={closeNumber} onSet={(number) => { closeNumber(); field.current?.setNumber(askedNumber, number); }} /> : null}
    {pictureMenu ? <RowMenu {...pictureMenu} onClose={closePictureMenu} /> : null}
    {caption && captionFile ? <ImageCaptionEditor words={caption.words} name={captionFile.name} src={captionFile.previewUrl} anchor={caption.anchor} onClose={() => closeCaption(true)}
      onSave={(words) => { const start = renamePicture(caption, words); if (start === null) return false; closeCaption(); standBehind(start); return true; }} onReplace={(words) => replacePicture(caption, words)}
      onRemove={() => { closeCaption(); void removeDraftAttachment(draftKey, caption.key).catch((cause) => setAttachmentError(String(cause))); }} /> : null}
  </div></div>;
}
