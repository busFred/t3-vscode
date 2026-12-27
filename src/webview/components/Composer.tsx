import { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { keepCursor } from "../keepCursor";
import { isManagedDriverAllowed, managedPolicyDeniedMessage, managedRuntimeModeDenial } from "@t3tools/contracts/managedPolicy";
import { ImageCaptionEditor } from "./ImageCaptionEditor";
import { ComposerMarks, labelAtPoint } from "./ComposerMarks";
import { cleanWords, isGiven, liveAttachments, namedWords, pictureId, pictureLabel, pictureLabels, presentWords, toSentMessage, toWireText, withWords } from "../../shared/pictureLabels";
import { bridge } from "../bridge-client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUpIcon, CheckIcon, SquareIcon, ChevronDownIcon, MoreHorizontalIcon, FolderIcon, XIcon, FileIcon, ImageIcon, WandSparklesIcon, ZapIcon, ReplyIcon, MessagesSquareIcon, PencilIcon } from "lucide-react";
import { Events, type ComposerSuggestion, type HostStateSnapshot } from "../../shared/bridge";
import { useActions } from "../actions";
import { PendingRequests, type QuestionTurns } from "./PendingRequests";
import { flushWaiting, holdDraft, useDraftIsBeingSent, clearDraft, draftReady, draftTextEditor, readDraft, readDraftSelection, registerDraftTextEditor, rememberDraftSelection, hasOutsideCursor, takeOutsideCursor, updateDraft, useDraftRecovery, useComposerDraft, type DraftTextEdit, type DraftTextEditor } from "../composerDrafts";
import { latestHostState } from "../latestHostState";
import { fileReferenceOccurrences, references } from "../../shared/references";
import { assistantQuoteLabel, assistantQuoteNumbers, contextIsReferenced, fileReferenceLabel, formatComposerMessage, insertFileReference, insertRecordReference, insertSideChatReference, removeContextReference, responseRecordsForMessage, sideChatRecordsForMessage, syncAssistantQuoteLabels, type AssistantQuoteContext, type FileReference } from "../../shared/composerContext";
import type { AssistantCitation } from "../../shared/messageCitations.js";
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
import { isPasteAsTextShortcut } from "@t3tools/client-runtime/text-paste";
import { replaceTextRange } from "@t3tools/shared/composerTrigger";
import { useBridgeQuery } from "../useBridgeQuery";
import { ComposerSuggestions } from "./ComposerSuggestions";
import { MentionFilterRow } from "./MentionFilterRow";
import { MachineFileChip } from "./MachineFileChip";
import { filterSuggestions, mentionBlock, noMatches, parseMentionFilter, type MentionScope } from "../../shared/mentionFilter";
import { machineFilesForMessage } from "../../shared/machineFiles";
import { useEscapeCloses } from "../secondClick";
import { StopButton, useEscapeStop, type EndStop } from "../stops";
import { insertNatively } from "../markdownField";
import { AnswerTabs } from "./AnswerTabs";
import { ConversationActivity } from "./ConversationActivity";
import { idleStop, isStopDisabled, reconcileStop, STOP_PENDING_MAX_MS, stopClicked, stopKey, stopLabel, stopTimedOut } from "../../shared/stopPending";
import { resolveComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";
import { addDraftAttachments, hasPendingAttachmentWork, pasteAttachments, pasteComposerClipboard, removeDraftAttachment, settleDraftAttachmentsWithin, trackAttachmentWork } from "../composerAttachments";
import { buildComposerClipboard, parseComposerClipboardHtml, type ComposerClipboardPayload } from "../../shared/composerClipboard";
import { writeComposerClipboard } from "../composerClipboard";
import { canInsertLocalFilePaths, type DraftAttachment, type TextSelection } from "../../shared/composerAttachments";
import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import { openVisual } from "./ChatMedia";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { collectAssistantCitations } from "../../shared/messageCitations.js";
import { changesListStructure, continueMarkdownList, formatMarkdown, indentMarkdown, protectMarkdownSelection, renumberMarkdownList, textReplacement, wrapMarkdownSelection, type MarkdownEdit, type MarkdownFormat } from "../../shared/composerEditing";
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
import { afterComposing, borrowFocus, isAway, isComposing, reachAway, writesElsewhere } from "../borrowedFocus";
import { nextActiveSession } from "../../shared/sessionTree";
import { groupsSessions } from "../../shared/projectGroups";
import { useSessionSort } from "../sessionSortPreference";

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
const DROPPED_PATHS = "Files over the upload limit were not added: the chat moved to another machine or left Full access.";
const openModifier = isMac ? "Cmd" : "Ctrl";
/** After this without a key the user is not writing, as in T3 Code. */
const JUST_TYPED_MS = 1500;
const DESCRIBED = { useSelectedTextAsImageDescription: true };
export function Composer({ state, onEditCitation, onUsage, onSelectionChange: notifySelection }: { readonly state: HostStateSnapshot; readonly onEditCitation: (quote: AssistantQuoteContext) => void; readonly onUsage: () => void; readonly onSelectionChange: (selection: TextSelection) => void }) {
  const draftKey = state.activeThreadId ?? "new";
  const [editingPreferences, setEditingPreferences] = useComposerPreferences();
  const onSelectionChange = useCallback((selection: TextSelection) => { rememberDraftSelection(draftKey, selection); notifySelection(selection); }, [draftKey, notifySelection]);
  const recovery = useDraftRecovery(draftKey);
  const draft = useComposerDraft(draftKey), { text, contexts } = draft;
  const labels = useMemo(() => pictureLabels(text, draft.attachments), [text, draft.attachments]);
  const attachments = useMemo(() => liveAttachments(text, draft.attachments), [text, draft.attachments]);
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
  const quoteNumbers = useMemo(() => assistantQuoteNumbers(text, contexts), [text, contexts]);
  const typedAt = useRef(-Infinity);
  const marks = useRef<HTMLDivElement>(null), pressedAt = useRef<{ x: number; y: number } | null>(null);
  const [caption, setCaption] = useState<{ readonly key: string; readonly start: number; readonly words: string; readonly anchor: DOMRect } | null>(null);
  const captionFile = caption ? attachments.find((file) => file.key === caption.key) : undefined;
  const [peekDismissed, setPeekDismissed] = useState<string | null>(null);
  const touched = useRef(false);
  const markTouched = () => {
    if (touched.current || !state.activeThreadId) return;
    touched.current = true; void bridge.request("composerState", { threadId: state.activeThreadId, touched: true }).catch(() => undefined);
  };
  const setText = (value: string, edit: DraftTextEdit = "keep-focus") => { if (value.length) markTouched(); updateDraft(draftKey, (draft) => ({ ...draft, text: value }), edit, true); };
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
  // Picked files wait here until the commit that re-enables the textarea, so their insertion replays into its undo history.
  // The replay runs a frame later: inside React's effect flush, the controlled textarea would be reset after the input event.
  const pickedFiles = useRef<{ draftKey: string; attachments: DraftAttachment[]; paths: string[]; selection: { start: number; end: number }; destination: string } | null>(null);
  // The host allowed the paths when it answered, but placing them waits for a commit and a frame. Just before the edit,
  // the paths still need this very input for their draft, a restored draft, and the same destination in Full access by
  // the newest host state received (not yet rendered, perhaps); otherwise only the uploaded files are added.
  const pathsStillPlaceable = (picked: { draftKey: string; destination: string }) => {
    const live = latestHostState(), target = live ? localPathTarget(live) : null, input = textarea.current;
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
    if (picked) { addDraftAttachments(picked.draftKey, picked.attachments, picked.selection, DESCRIBED, []); if (picked.paths.length) reportDroppedPaths(); }
  }; }, []);
  useEffect(() => {
    const picked = pickedFiles.current;
    if (picking || !picked) return;
    pickedFiles.current = null;
    requestAnimationFrame(() => afterComposing(() => {
      const paths = picked.paths.length && pathsStillPlaceable(picked) ? picked.paths : [];
      if (picked.paths.length && !paths.length) reportDroppedPaths();
      const cursor = addDraftAttachments(picked.draftKey, picked.attachments, picked.selection, DESCRIBED, paths);
      if (cursor !== undefined) { setCursor(cursor); placeCursor(cursor); }
      setPlacingPicked(false);
    }));
  }, [picking]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [cursor, setCursor] = useState(text.length);
  const [dismissedTrigger, setDismissedTrigger] = useState<string | null>(null);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const closeModels = useCallback(() => setModelsOpen(false), []);
  const textarea = useRef<HTMLTextAreaElement>(null);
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
   * A message in flight must not toggle the textarea's `disabled` attribute: doing so clears the
   * element's native undo stack, so a send that then failed silently cost the user their history.
   * `readOnly` blocks edits the same way while leaving that stack — and the caret — intact, and it
   * still prevents typing during the send, so a successful clear cannot discard text typed meanwhile.
   */
  const inFlight = busy || state.sending;
  // Restoring a draft holds the field read-only for the same reason. The first send in a new chat
  // moves the draft key from "new" to the thread's id, and the new key starts out restoring; as a
  // `disabled` toggle that wiped the undo stack on every first send. Insertions still refuse while
  // restoring: paste and files check `disabled`, and no editor is registered.
  const restoring = !recovery.ready;
  const inputDisabled = thread?.archived === true || thread?.providerNativeSubagent === true;
  const inputSelection = (): TextSelection => ({ start: textarea.current?.selectionStart ?? text.length, end: textarea.current?.selectionEnd ?? text.length });
  const editing = useRef(false);
  /** A question has the place of the message box. The box stays there unseen, with its text, cursor and undo. */
  const [asking, setAsking] = useState(false), questions = useRef<QuestionTurns | null>(null);
  // Before the next key can come: a frame later one could be lost between the two boxes.
  const focusWhenBack = useRef(false);
  useLayoutEffect(() => { if (asking || !focusWhenBack.current) return; focusWhenBack.current = false; textarea.current?.focus(); }, [asking]);
  const showMessage = useRef(() => {}); showMessage.current = () => { if (asking) questions.current?.fold(); };
  const numberingUndo = useRef<{ before: string; after: string; selection: TextSelection } | null>(null);
  const historyText = useRef<string | null>(null);
  const repairNumbering = () => {
    const input = textarea.current;
    if (!input || !editingPreferences.listAssist) return;
    const selection = inputSelection(), edit = renumberMarkdownList(input.value, selection);
    if (edit) { numberingUndo.current = { before: input.value, after: input.value.slice(0, edit.start) + edit.text + input.value.slice(edit.end), selection }; applyEdit(edit); }
  };
  const applyEdit = (edit: MarkdownEdit | null, structural = false) => {
    const input = textarea.current;
    if (!edit || !input || disabled || picking) return;
    if (isAway(input)) { reachAway(input, () => applyEdit(edit, structural)); return; }
    input.focus(); editing.current = true;
    insertNatively(input, edit.start, edit.end, edit.text);
    setText(input.value); setCursor(edit.selection.start); setDismissedTrigger(null);
    input.setSelectionRange(edit.selection.start, edit.selection.end); onSelectionChange(edit.selection);
    editing.current = false;
    if (structural) repairNumbering();
  };
  // A draft write React applies by assigning `value` discards the undo history of this textarea, so every
  // programmatic change is replayed into it as an edit instead. Unfocused or unmounted, the store write still stands.
  const editText: DraftTextEditor = useCallback((previous: string, next: string, mode: DraftTextEdit) => {
    const input = textarea.current;
    if (!input || input.disabled || !input.isConnected || input.value !== previous) return;
    // A field that is away behind a question, or under its window, takes no focus, and so no native edit; nothing is drawn in between.
    if (isAway(input)) return reachAway(input, () => editText(previous, next, mode));
    const borrowing = mode === "borrow-focus" && document.activeElement !== input;
    if (document.activeElement !== input) {
      // Focusing an input in a webview the person is not using could pull keystrokes away from their editor, so a
      // background carry-over is then a plain draft write: the text still lands, without a native undo step.
      if (mode === "keep-focus" || (mode === "borrow-focus" && !document.hasFocus())) return;
      // "borrow-focus" edits an unfocused field natively too, then hands focus back to whatever held it.
      if (borrowing) return borrowFocus(() => { input.focus({ preventScroll: true }); if (document.activeElement === input) editText(previous, next, "take-focus"); });
      input.focus(); if (document.activeElement !== input) return;
    }
    const edit = textReplacement(previous, next), { selectionStart, selectionEnd } = input;
    // During a send the box is locked for the user only: assigning the text would cost every undo step, also when nothing is sent after all.
    const locked = input.readOnly; input.readOnly = false; editing.current = true;
    insertNatively(input, edit.start, edit.end, edit.text);
    editing.current = false; input.readOnly = locked;
    // Text that comes in by itself while the user is writing leaves the cursor where they write.
    if (mode === "borrow-focus") {
      const kept = (at: number) => at <= edit.start ? at : Math.max(edit.start, at - edit.end + edit.start) + edit.text.length;
      input.setSelectionRange(kept(selectionStart), kept(selectionEnd));
    }
  }, []);
  // Draft recovery can finish before React commits the restored value and clears readOnly.
  // Advertise an editor only after that commit, while the field can record native edits.
  const editable = recovery.ready && !inputDisabled && !picking;
  useLayoutEffect(() => {
    if (editable) return registerDraftTextEditor(draftKey, editText);
  }, [draftKey, editText, editable]);
  const applyFormat = (format: MarkdownFormat) => {
    const protectedSelection = protectMarkdownSelection(text, inputSelection(), wholeRanges());
    applyEdit(formatMarkdown(text, protectedSelection, format));
  };
  const trigger = detectComposerTrigger(text, cursor);
  const queryKind = trigger?.kind;
  const canSuggest = queryKind === "path" || queryKind === "slash-command" || queryKind === "skill";
  const triggerKey = canSuggest && trigger ? `${draftKey}:${state.draft.projectId ?? state.draft.workspaceRoot}:${selection?.instanceId}:${trigger.kind}:${trigger.rangeStart}:${trigger.query}` : null;
  const suggestionsOpen = triggerKey !== null && triggerKey !== dismissedTrigger && !disabled && !asking;
  // What stands behind `@` is the menu's whole state: the filter row and the keys both only write it there.
  const mention = trigger?.kind === "path" ? parseMentionFilter(trigger.query) : null;
  /** Which machines are there, and which one runs the chat. */
  const machinesKey = `${state.draft.environmentId}:${state.phase}:${state.environments?.rows.map(({ environmentId, label, status }) => `${environmentId}:${label}:${status}`).join()}`;
  const scopeQuery = useBridgeQuery<MentionScope>("mentionScope", {}, mention && suggestionsOpen ? `${draftKey}:${state.draft.projectId ?? state.draft.workspaceRoot}:${machinesKey}` : null, 0);
  const lastScope = useRef<MentionScope | undefined>(undefined); if (scopeQuery.data) lastScope.current = scopeQuery.data; else if (!mention) lastScope.current = undefined;
  const scope = scopeQuery.data ?? (scopeQuery.pending ? lastScope.current : undefined);
  const filters = mention && scope ? filterSuggestions(mention, scope) : undefined, filterBlock = mention && scope && !filters?.length ? mentionBlock(mention, scope) : undefined;
  // An unfiltered search waits for nothing.
  const scopePending = !!mention && !scope && scopeQuery.pending && (mention.stage !== "search" || mention.kind !== null);
  const suggestions = useBridgeQuery<ReadonlyArray<ComposerSuggestion>>("composerSuggestions", { kind: queryKind, query: trigger?.query ?? "", atPromptStart: trigger !== null && trigger.rangeStart === promptStart(text) }, filters || filterBlock || scopePending ? null : triggerKey);
  const items = filters ?? suggestions.data ?? [];
  // Wherever the focus is: Shift+Tab goes from the text into the list, and on from there.
  useEscapeCloses(suggestionsOpen ? () => { if (document.activeElement?.closest(".composer-menu")) textarea.current?.focus(); setDismissedTrigger(triggerKey); } : null);
  // A picture shown from its chip, by the pointer or the focus.
  useEscapeCloses(attachments.some((file) => file.previewUrl) ? () => { const key = [...document.querySelectorAll<HTMLElement>(".composer-attachment:is(:hover, :focus-within)")].find((chip) => chip.dataset.peek !== "off" && chip.querySelector(".attachment-peek"))?.dataset.key; if (key === undefined) return false; setPeekDismissed(key); } : null);
  // And the options of the narrow box.
  useEscapeCloses(compactControls ? () => { const options = overflow.current; if (!options?.open) return false; if (options.contains(document.activeElement)) options.querySelector("summary")?.focus(); options.open = false; } : null);
  const highlighted = Math.min(suggestionIndex, Math.max(0, items.length - 1));
  useEffect(() => setSuggestionIndex(0), [triggerKey]);
  useEffect(() => { if (suggestionsOpen) document.getElementById(`composer-suggestion-${highlighted}`)?.scrollIntoView({ block: "nearest" }); }, [highlighted, suggestionsOpen]);
  // Committing a new value drops the textarea's selection. Restoring it before the browser paints,
  // rather than a frame later, keeps a keystroke in that frame from landing back at the old caret.
  const pendingCaret = useRef<{ position: number; end?: number; focus: boolean } | null>(null);
  useLayoutEffect(() => {
    const pending = pendingCaret.current; const input = textarea.current;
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
    const input = textarea.current;
    const caret = { start: synced.map(input?.selectionStart ?? text.length), end: synced.map(input?.selectionEnd ?? text.length) };
    updateDraft(draftKey, (draft) => draft.text === text ? { ...draft, text: synced.text } : draft, "keep-focus");
    pendingCaret.current = { position: caret.start, end: caret.end, focus: false };
    setCursor(caret.start); onSelectionChange(caret);
  }, [text, contexts, recovery.ready, draftKey, onSelectionChange, settled]);
  useLayoutEffect(() => {
    if (!recovery.ready || isComposing()) { if (recovery.ready) afterComposing(() => settle({})); return; }
    const synced = relabelWorktreeReferences(text, contexts, referenceCheckoutRoot);
    if (!synced) return;
    const input = textarea.current;
    const caret = { start: synced.map(input?.selectionStart ?? text.length), end: synced.map(input?.selectionEnd ?? text.length) };
    updateDraft(draftKey, (draft) => draft.text === text ? { ...draft, text: synced.text, contexts: synced.contexts } : draft, "keep-focus");
    pendingCaret.current = { position: caret.start, end: caret.end, focus: false };
    setCursor(caret.start); onSelectionChange(caret);
  }, [text, contexts, referenceCheckoutRoot, recovery.ready, draftKey, onSelectionChange, settled]);
  const placeCursor = (position: number, focus = false) => { pendingCaret.current = { position, focus }; };
  const focusCursor = (position: number) => placeCursor(position, true);
  const namePicture = (file: DraftAttachment) => {
    if (file.number === undefined) return;
    const { start, end } = inputSelection(), before = text.slice(0, start), after = text.slice(end);
    const label = `${before && !/\s$/.test(before) ? " " : ""}${pictureLabel(file.number, presentWords(file, labels))}${/^\s/.test(after) ? "" : " "}`, at = start + label.length;
    applyEdit({ start, end, text: label, selection: { start: at, end: at } });
  };
  /** Puts another filter behind the `@`, as one step of the field's own undo; the menu stays open. */
  const filterMentions = (query: string) => {
    if (!trigger) return;
    const end = query.endsWith(" ") && text[trigger.rangeEnd] === " " ? trigger.rangeEnd + 1 : trigger.rangeEnd, at = trigger.rangeStart + 1 + query.length;
    applyEdit({ start: trigger.rangeStart, end, text: `@${query}`, selection: { start: at, end: at } });
  };
  const chooseSuggestion = (item: ComposerSuggestion) => {
    if (!trigger) return;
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
    if (item.kind === "file" || item.kind === "directory") {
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
      const input = textarea.current;
      showMessage.current();
      endWish?.(); endWish = outside !== undefined && document.body.dataset.secondaryChat !== "true" && input ? keepCursor(input) : undefined;
      requestAnimationFrame(() => {
        if (!input || input !== textarea.current) return;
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
  useEffect(() => {
    if (!textarea.current) return;
    if (chosenHeight !== null) {
      textarea.current.style.maxHeight = textarea.current.style.height = `${chosenHeight}px`;
      return;
    }
    textarea.current.style.maxHeight = "";
    textarea.current.style.height = "auto";
    textarea.current.style.height = `${Math.min(textarea.current.scrollHeight, AUTO_COMPOSER_CEILING)}px`;
  }, [text, state.appearance.fontSizePrompt, chosenHeight]);
  useEffect(() => { setModelsOpen(false); }, [draftKey]);
  useEffect(() => { if (recovery.ready && textarea.current) { const selection = readDraftSelection(draftKey); if (selection) { textarea.current.setSelectionRange(selection.start, selection.end); setCursor(selection.start); } } }, [draftKey, recovery.ready]);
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
  const focusBack = () => { if (!writesElsewhere(textarea.current)) textarea.current?.focus(); };
  /** A composer that is gone cannot show what went wrong with a send or a picked file, so the view's banner does. */
  const showError = (message: string) => {
    if (mounted.current) setAttachmentError(message || null);
    else if (message) window.dispatchEvent(new CustomEvent("t3-composer-error", { detail: message }));
  };
  const send = async (intent: "send" | "alternate" | "next" = "send") => {
    if (keys.length && !disabled) { setAttachmentError(pendingKeysBlock(keys, savedKeyNames)); textarea.current?.focus(); return; }
    if ((!message() && !attachments.length) || disabled || setupBlocked || !selection || picking || placingPicked) return;
    const settle = holdDraft(draftKey); let to: string | undefined;
    try { to = await deliver(intent); } finally { settle(to); }
  };
  /** Says in which chat this view goes on after a first message. */
  const deliver = async (intent: "send" | "alternate" | "next"): Promise<string | undefined> => {
    // T3 0.1.9 sends while attachments upload. The server still needs every attachment id, so the
    // send waits out the in-flight uploads instead of the button refusing the click. The draft and
    // its text stay put meanwhile, so a failure below leaves the message recoverable.
    if (hasPendingAttachmentWork(draftKey) || attachments.some((file) => file.pending)) {
      setAttachmentError(null);
      // Bounded: the composer is read-only while this send owns it, so a stalled upload must not
      // hold it indefinitely. The uploads continue regardless, so sending again later still works.
      if (!await settleDraftAttachmentsWithin(draftKey, UPLOAD_WAIT_MS)) {
        showError("Still uploading. Send again once the attachments finish, or remove them.");
        focusBack(); return;
      }
    }
    // Read after settling: files that were on their way have their place and their id only now.
    const draft = readDraft(draftKey);
    const settled = liveAttachments(draft.text, draft.attachments);
    const outgoing = toSentMessage(draft.text, settled), value = formatComposerMessage(outgoing.text, draft.contexts ?? contexts);
    // T3 0.1.17 `/fork`: a new chat from the last completed reply, through the Response forks path. With a picture it is a message.
    if (thread && !settled.length && isForkComposerCommand(value)) {
      if (await run("forkLatest", { threadId: thread.id })) clearDraft(draftKey);
      focusBack(); return;
    }
    const unusable = settled.filter((file) => file.pending || !file.attachment);
    if (unusable.length) {
      // Never send a message that silently drops the files it refers to.
      const failed = unusable.find((file) => file.error);
      showError(failed?.error ?? `Could not upload ${unusable.map((file) => file.name).join(", ")}.`);
      focusBack(); return;
    }
    // Read before sending: the send makes this session the most recent, which can move it in the list.
    const advance = intent === "next" && thread ? nextActiveSession(state.threads, thread.id, sessionSort, groupsSessions(state.fork) ? state.fork!.groups : undefined) : undefined;
    const mode = resolveComposerDispatchMode({ running, activeTurnDefault: "queue", alternateModifier: intent === "alternate" && state.queue?.canSteer === true });
    const machineFiles = machineFilesForMessage(value, (draft.contexts ?? contexts).flatMap((context) => context.type === "environment" ? [context.record] : []));
    const sent = await run("sendMessage", { text: value, mode, attachmentIds: outgoing.attachments.map((file) => file.attachment!.id), attachmentReferences: outgoing.attachments.flatMap((file) => file.contextId ? [{ contextId: file.contextId, attachmentId: file.attachment!.id }] : []), responseRecords: responseRecordsForMessage(value, draft.contexts ?? contexts), threadRecords: sideChatRecordsForMessage(value, draft.contexts ?? contexts), ...(machineFiles.length ? { machineFiles } : {}), ...(state.activeThreadId ? { threadId: state.activeThreadId } : {}) });
    if (sent) { clearDraft(draftKey); typedAt.current = -Infinity; }
    // Past the last session T3 Code opens a new conversation rather than wrapping to the top.
    if (sent && advance !== undefined && mounted.current) { void run(advance ? "selectThread" : "newChatTab", advance ? { threadId: advance } : undefined); return undefined; }
    focusBack(); return sent && !state.activeThreadId ? latestHostState()?.startedThreadId : undefined;
  };
  const removeKey = (id: number) => updatePendingKeys(draftKey, (current) => current.filter((key) => key.id !== id));
  const renameKey = (id: number, name: string) => updatePendingKeys(draftKey, (current) => current.map((key) => key.id === id ? { ...key, name } : key));
  const pastePlainKey = (id: number) => {
    const item = keys.find((key) => key.id === id);
    if (!item) return;
    applyEdit(appendEdit(textarea.current?.value ?? text, item.text, "\n")); removeKey(id);
  };
  // A duplicate replaces the saved reference of that name, or the earlier pending key.
  const replaceKey = (id: number) => {
    const item = keys.find((key) => key.id === id);
    if (!item) return;
    const saved = pastedSecretReferenceFiles(textarea.current?.value ?? text).find((ref) => ref.name === item.name);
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
    const { edit, inserted } = savedKeyReferences(textarea.current?.value ?? text, saved);
    if (!edit) return;
    if (writesElsewhere(textarea.current)) borrowFocus(() => applyEdit(edit)); else applyEdit(edit);
    updatePendingKeys(owner, (current) => current.filter((key) => !inserted.includes(key)));
  };
  const addFiles = (files: ReadonlyArray<File>) => {
    if (disabled || !files.length) return;
    markTouched(); setAttachmentError(null);
    const selection = { start: textarea.current?.selectionStart ?? text.length, end: textarea.current?.selectionEnd ?? text.length };
    void pasteAttachments(draftKey, files, state.activeThreadId, selection, (cursor) => {
      setCursor(cursor); placeCursor(cursor);
    }, DESCRIBED).catch((cause) => setAttachmentError(cause instanceof Error ? cause.message : String(cause)));
  };
  const pasteClipboard = (payload: ComposerClipboardPayload) => {
    if (disabled) return;
    markTouched(); setAttachmentError(null);
    void pasteComposerClipboard(draftKey, payload, inputSelection(), (cursor) => {
      setCursor(cursor); placeCursor(cursor);
    }).catch((cause) => setAttachmentError(cause instanceof Error ? cause.message : String(cause)));
  };
  // A selection holding references is copied with what backs them; anything else is left to the browser.
  const copySelection = (event: React.ClipboardEvent<HTMLTextAreaElement>, cut: boolean) => {
    const input = event.currentTarget;
    const clip = buildComposerClipboard({ text: input.value, contexts }, { start: input.selectionStart, end: input.selectionEnd }, state.clipboardNonce);
    if (!clip || !writeComposerClipboard(event.nativeEvent, clip)) return;
    if (cut) applyEdit({ start: clip.range.start, end: clip.range.end, text: "", selection: { start: clip.range.start, end: clip.range.start } });
  };
  const pickFiles = () => {
    const selection = { start: textarea.current?.selectionStart ?? text.length, end: textarea.current?.selectionEnd ?? text.length };
    setPicking(true); setAttachmentError(null);
    // In Full access, as in T3 Code, a file over the upload limit is inserted as its local path instead.
    const { allowed: localPathFallback, destination } = localPathTarget(latestHostState() ?? state);
    void trackAttachmentWork(draftKey, bridge.request<{ attachments: DraftAttachment[]; errors: string[]; paths?: string[] }>("pickAttachments", { localPathFallback }, 10 * 60_000).then((result) => {
      const paths = result.paths ?? [];
      if (result.attachments.length || paths.length) {
        markTouched();
        if (mounted.current) { pickedFiles.current = { draftKey, attachments: result.attachments, paths, selection, destination }; setPlacingPicked(true); }
        // This composer is gone (a reconnect or thread switch remounted it), so nothing here can re-check the draft's
        // machine and permissions; the uploaded files still go to the draft, the local paths do not.
        else { addDraftAttachments(draftKey, result.attachments, selection, DESCRIBED, []); if (paths.length) reportDroppedPaths(); }
      }
      showError(result.errors.join("\n"));
    })).catch((cause) => showError(cause instanceof Error ? cause.message : String(cause))).finally(() => { setPicking(false); focusBack(); });
  };
  const openQuote = (citation: AssistantCitation) => window.dispatchEvent(new CustomEvent("t3-open-citation", { detail: citation }));
  // "Add to chat" on a picture: into this draft, wherever the user is once the picture is ready. An open question takes it into its answer instead.
  const addPicture = useRef((_: Promise<File>): boolean => false); addPicture.current = (coming) => {
    if (disabled) return false;
    const { activeThreadId } = state, clicked = inputSelection();
    showMessage.current(); textarea.current?.focus(); markTouched(); setAttachmentError(null);
    void trackAttachmentWork(draftKey, coming.then((file) => new Promise<void>((done) => afterComposing(() => {
      const shown = mounted.current && liveDraftKey.current === draftKey, input = shown ? textarea.current : null;
      done(pasteAttachments(draftKey, [file], activeThreadId, input ? { start: input.selectionStart, end: input.selectionEnd } : readDraftSelection(draftKey) ?? clicked, (cursor) => {
        if (shown && liveDraftKey.current === draftKey) { setCursor(cursor); placeCursor(cursor); }
      }, DESCRIBED, true).catch((cause: unknown) => showError(cause instanceof Error ? cause.message : String(cause))));
    })), () => undefined));
    return true;
  };
  useEffect(() => { const add = (event: Event) => { if (addPicture.current((event as CustomEvent<Promise<File>>).detail)) event.preventDefault(); }; window.addEventListener("t3-add-to-message", add); return () => window.removeEventListener("t3-add-to-message", add); }, []);
  // A whole-file reference has no position to carry, so it opens the file as-is.
  const openFileReference = (context: FileReference) => run("openLink", { href: context.range ? `${context.uri}:${context.range.start.line}:${context.range.start.column}` : context.uri });
  const activateInlineReference = (position: number): boolean => {
    const fileContext = fileReferenceOccurrences(text, contexts).find(ref => ref.start <= position && position < ref.end)?.context;
    if (fileContext) { void openFileReference(fileContext); return true; }
    const reference = collectComposerContextReferences(text).find((ref) => ref.start <= position && position < ref.end);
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
      if (context?.type === "assistant") { if (state.fork) openQuote(context.citation); else onEditCitation(context); return true; }
    }
    const label = labels.find((label) => label.start <= position && position < label.end);
    return label ? openCaption(label.start) : false;
  };
  const openCaption = (start: number): boolean => {
    const label = labels.find((label) => label.start === start), node = marks.current?.querySelector(`[data-label-at="${start}"]`);
    if (!label || !node || disabled || picking) return false;
    setCaption({ key: label.file.key, start, words: label.words, anchor: node.getBoundingClientRect() }); return true;
  };
  const closeCaption = () => { setCaption(null); textarea.current?.focus(); };
  /** New words for one label, as one step of the field's own undo. The picture learns them first, so the label is its own at once. */
  const renamePicture = (at: { readonly key: string; readonly start: number }, value: string, given = true): void => {
    const words = cleanWords(value), current = readDraft(draftKey), label = pictureLabels(current.text, current.attachments).find((label) => label.start === at.start && label.file.key === at.key);
    if (!label || label.words === words) return;
    updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((file) => file.key === at.key ? withWords(file, words, given) : file) }));
    const next = pictureLabel(label.file.number!, words), end = label.start + next.length;
    applyEdit({ start: label.start, end: label.end, text: next, selection: { start: end, end } });
  };
  /** The label stays as it is, so there is nothing in the text to undo; words that were only the old file's name go with it. */
  const replacePicture = async (at: NonNullable<typeof caption>, value: string): Promise<void> => {
    setAttachmentError(null);
    try {
      const result = await trackAttachmentWork(draftKey, bridge.request<{ attachments: DraftAttachment[]; errors: string[] }>("pickAttachments", { picture: true }, 10 * 60_000));
      const next = result.attachments[0];
      if (result.errors.length) setAttachmentError(result.errors.join("\n"));
      if (!next?.attachment) return;
      const old = readDraft(draftKey).attachments?.find((file) => file.key === at.key);
      if (!old) { await bridge.request("releaseAttachment", { attachmentId: next.attachment.id }); return; }
      const named = !isGiven(old, at.words) && value === at.words, words = named ? namedWords(next.name) : value;
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((file) => file.key === at.key ? { ...next, key: next.key, ...(file.number === undefined ? {} : { number: file.number, contextId: pictureId(file.number) }), ...(file.words ? { words: file.words } : {}), ...(file.given ? { given: file.given } : {}) } : file) }), undefined, true);
      if (old.attachment) void bridge.request("releaseAttachment", { attachmentId: old.attachment.id }).catch(() => undefined);
      setCaption((open) => open?.key === at.key ? { ...open, key: next.key, words } : open);
      if (named) renamePicture({ key: next.key, start: at.start }, words, false);
    } catch (cause) { setAttachmentError(cause instanceof Error ? cause.message : String(cause)); }
  };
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
    if (optionsDisabled || disabled || promptEffort) return;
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
  const requests = <PendingRequests key="requests" state={state} writing={recovery.ready ? !!(text.trim() || attachments.length || visibleContexts.length || keys.length) || Date.now() - typedAt.current < JUST_TYPED_MS : undefined} focusMessage={() => { if (asking) focusWhenBack.current = true; else textarea.current?.focus(); }} turns={questions} onAsking={setAsking} stop={stopButton} />;
  const activity = <ConversationActivity key={`activity:${draftKey}`} state={state} sendHeadNow={sendHeadNow} />;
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
      <ComposerResize height={chosenHeight} measure={() => textarea.current?.offsetHeight ?? MIN_COMPOSER_HEIGHT} onLive={setLiveHeight} onCommit={(height) => { setEditingPreferences({ height }); setLiveHeight(undefined); }} />
      <ComposerFormatting disabled={disabled || picking} listAssist={editingPreferences.listAssist} onListAssist={() => setEditingPreferences({ listAssist: !editingPreferences.listAssist })} onAttach={pickFiles} onFormat={applyFormat} onIndent={(outdent) => applyEdit(indentMarkdown(text, inputSelection(), outdent, true), true)} assistIcon={Boolean(state.fork)} tabs={waits ? <AnswerTabs open="message" onOpen={() => questions.current?.open()} /> : undefined} />
      {promptSuggestion ? <div className="prompt-suggestion"><button type="button" className="prompt-suggestion-apply" title="Use this prompt" aria-label={`Use suggested prompt: ${promptSuggestion.text}`} onClick={() => {
        // Through applyEdit, so the insertion joins the textarea's own undo history.
        applyEdit({ start: 0, end: text.length, text: promptSuggestion.text, selection: { start: promptSuggestion.text.length, end: promptSuggestion.text.length } });
        setDismissedSuggestionRun(promptSuggestion.runId);
      }}><WandSparklesIcon size={12} /><span>{promptSuggestion.text}</span></button>
        <button type="button" className="icon-button" aria-label="Dismiss suggested prompt" onClick={() => setDismissedSuggestionRun(promptSuggestion.runId)}><XIcon size={12} /></button></div> : null}
      {suggestionsOpen ? <ComposerSuggestions row={state.fork && mention && scope && (scope.kinds.length > 1 || scope.machines.length) ? <MentionFilterRow filter={mention} scope={scope} onQuery={filterMentions} onRefocus={() => textarea.current?.focus()} /> : undefined} items={items} selected={highlighted} pending={scopePending || suggestions.pending} error={filterBlock ?? suggestions.error} empty={noMatches(mention)} onSelect={chooseSuggestion} onHighlight={setSuggestionIndex} /> : null}
      {keys.length ? <PastedKeyChips keys={keys} savedNames={savedKeyNames} busy={securingKeys || busy} canSecure={state.pastedSecretFiles === true} onSecure={() => { void secureKeys(); }}
        onRemove={removeKey} onPlain={pastePlainKey} onRename={renameKey} onReplace={replaceKey} /> : null}
      {attachments.length || visibleContexts.length ? <div className="composer-chips" role="group" aria-label="Message attachments and references">
        {attachments.map((file) => {
          const lead = <>{file.previewUrl ? <img className="attachment-thumb" src={file.previewUrl} alt="" /> : file.mimeType.startsWith("image/") ? <ImageIcon size={12} /> : <FileIcon size={12} />}<span className="attachment-name">{file.number === undefined ? file.name : presentWords(file, labels) || "Picture"}</span></>;
          return <div className={`composer-chip composer-attachment${file.error ? " attachment-failed" : ""}`} key={file.key} data-peek={peekDismissed === file.key ? "off" : undefined} title={`${file.name} · ${formatAttachmentSize(file.sizeBytes, undefined, "en")}${file.error ? `\n${file.error}` : ""}`}
            data-key={file.key} onMouseLeave={() => setPeekDismissed(null)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPeekDismissed(null); }}>
            {file.number === undefined ? null : <button type="button" className="name-picture" aria-label={`Name picture ${file.number} in the text`} title="Name it in the text, where the cursor is" disabled={disabled} /* The cursor stays where it is. */ onMouseDown={(event) => event.preventDefault()} onClick={() => namePicture(file)}><span className="picture-number">{file.number}</span></button>}
            {file.previewUrl ? <button className="attachment-preview" aria-label={`Preview ${file.name}`} onClick={() => openVisual({ title: file.name, src: file.previewUrl!, draft: true })}>{lead}</button> : <span className="attachment-preview">{lead}</span>}
            <span className="attachment-state">{file.pending ? "Uploading…" : file.error ? "Upload failed" : formatAttachmentSize(file.sizeBytes, undefined, "en")}</span>
            {file.previewUrl ? <span className="attachment-peek" aria-hidden="true"><img src={file.previewUrl} alt="" /></span> : null}
            <button className="icon-button remove-attachment" aria-label={`Remove ${file.name}`} disabled={busy} onClick={() => { void removeDraftAttachment(draftKey, file.key).catch((cause) => setAttachmentError(String(cause))); }}><XIcon size={12} /></button>
          </div>;
        })}
        {visibleContexts.map(({ context, index }) => context.type === "environment" ? <MachineFileChip key={index} record={context.record} where={`${draftKey}:${machinesKey}`} disabled={busy} onRemove={() => updateDraft(draftKey, (draft) => ({ ...draft, text: removeContextReference(draft.text, context) }), "take-focus")} />
          : context.type === "thread" ? <div className="composer-chip context-chip reply-chip" key={index}>
          <button className="context-label" title={context.record.title} onClick={() => { void run("openSessionTab", { threadId: context.record.threadId, environmentId: context.record.environmentId }); }}><MessagesSquareIcon size={12} aria-hidden="true" /><span className="context-label-text">Side chat: {context.record.title}</span></button>
          <button className="icon-button" aria-label="Remove side chat reference" disabled={busy} onClick={() => updateDraft(draftKey, draft => ({ ...draft, text: removeContextReference(draft.text, context) }), "take-focus")}><XIcon size={12} /></button>
        </div> : context.type === "response" ? <div className="composer-chip context-chip reply-chip" key={index}>
          {/* Opens the response it replies to, like the source button on a quote. */}
          <button className="context-label" title={context.record.citation.text} onClick={() => window.dispatchEvent(new CustomEvent("t3-open-citation", { detail: context.record.citation }))}><ReplyIcon size={12} aria-hidden="true" /><span className="context-label-text">{context.record.from === "user" ? "Replying to you: " : context.record.subagents?.length ? `Replying to ${context.record.subagents.map((subagent) => subagent.title).join(", ")}: ` : "Replying to: "}{context.record.label}</span></button>
          <button className="icon-button" aria-label="Cancel reply" disabled={busy} onClick={() => updateDraft(draftKey, (draft) => ({ ...draft, text: removeContextReference(draft.text, context) }), "take-focus")}><XIcon size={12} /></button>
        </div> : <div className="composer-chip context-chip" key={index}>
          <button className="context-label" data-quoted={context.type === "assistant" && context.citation.comment === undefined} title={context.type === "file" ? context.text || context.path : `${context.citation.text}${context.citation.comment ? `\nComment: ${context.citation.comment}` : ""}`} onClick={() => {
            if (context.type === "assistant") { if (state.fork) openQuote(context.citation); else onEditCitation(context); }
            else void openFileReference(context);
          }}>{context.type === "file" ? `@${fileReferenceLabel(context)}` : assistantQuoteLabel(context.citation, quoteNumbers[index] ?? index + 1)}</button>
          {state.fork && context.type === "assistant" ? <button className="icon-button" aria-label={context.citation.comment === undefined ? "Comment on this quote" : "Edit the comment"} title={context.citation.comment === undefined ? "Comment on this quote" : "Edit the comment"} disabled={busy} onClick={() => onEditCitation(context)}><PencilIcon size={12} /></button> : null}
          {/* Disabled while a send owns the draft, like the attachment control: removing a chip mid-send
              would drop it from the draft while the message still carries its marker. */}
          <button className="icon-button" aria-label={`Remove reference ${index + 1}`} disabled={busy} onClick={() => updateDraft(draftKey, (draft) => ({ ...draft, text: removeContextReference(draft.text, context), contexts: draft.contexts.filter((_, position) => position !== index) }), "take-focus")}><XIcon size={12} /></button>
        </div>)}
      </div> : null}
      {attachmentError ? <div className="composer-attachment-error" role="alert">{attachmentError}</div> : null}
      <div className="composer-field"><textarea ref={textarea} data-opening={opening || undefined} value={text} placeholder={running ? "Send a follow-up…" : "Ask anything, or describe a task…"} aria-label="Message" title={shortcutHint} aria-description={`${openModifier}+click a file reference to open its source, an image reference to describe it or a quote reference to edit its comment; Alt+Enter opens the reference at the cursor. A click on an image label opens its description; elsewhere a plain click only moves the caret, so a reference can be edited by hand.`} disabled={inputDisabled || picking} readOnly={inFlight || restoring} rows={2}
        onBlur={(event) => onSelectionChange({ start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd })}
        onMouseDown={(event) => { pressedAt.current = { x: event.clientX, y: event.clientY }; }}
        onMouseMove={(event) => { event.currentTarget.style.cursor = labels.length && labelAtPoint(marks.current, event.clientX, event.clientY) !== undefined ? "pointer" : ""; }}
        onClick={(event) => {
          // Opening a reference moves the focus away, so the caret it was opened from is remembered here rather than on blur.
          onSelectionChange({ start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd });
          // A click on a label opens it, also while text is still marked from before; a drag that marks text does not.
          if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && pressedAt.current && Math.hypot(event.clientX - pressedAt.current.x, event.clientY - pressedAt.current.y) < 4) {
            const start = labelAtPoint(marks.current, event.clientX, event.clientY);
            if (start !== undefined && openCaption(start)) return;
          }
          if (event.currentTarget.selectionStart !== event.currentTarget.selectionEnd) return;
          // Elsewhere a plain click only places the caret, so a path can be retyped by hand — a file the suggestion
          // list will never offer, such as one that is gitignored. Ctrl/Cmd+click opens it instead.
          if (event.ctrlKey || event.metaKey) activateInlineReference(event.currentTarget.selectionStart);
        }}
        onCopy={(event) => copySelection(event, false)} onCut={(event) => copySelection(event, true)}
        onPaste={(event) => {
          // Our own HTML carries quotes, replies and files.
          const html = event.clipboardData.types.includes("text/html") ? event.clipboardData.getData("text/html") : "";
          const payload = html.includes("data-t3-composer=") ? parseComposerClipboardHtml(html, state.clipboardNonce) : undefined;
          if (payload) { event.preventDefault(); pasteClipboard(payload); return; }
          const files = event.clipboardData.files.length ? [...event.clipboardData.files] : [...event.clipboardData.items].map((item) => item.kind === "file" ? item.getAsFile() : null).filter((file): file is File => file !== null);
          if (files.length) { event.preventDefault(); addFiles(files); return; }
          const asText = Date.now() < pasteAsTextUntil.current; pasteAsTextUntil.current = 0;
          const pasted = !asText && !disabled && !picking
            ? pastedKeyEdit(event.clipboardData.getData("text/plain"), { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }) : null;
          // T3 0.1.17: one key alone fills an open secret request's empty field; the draft is untouched.
          if (pasted && thread && pasted.keys.length === 1 && !pasted.rest && fillPendingSecretRequest(thread.id, pasted.keys[0]!.value)) { event.preventDefault(); return; }
          // Otherwise detected keys become chips and only the rest is pasted, as one native edit.
          if (pasted && state.pastedSecretFiles) {
            event.preventDefault(); markTouched(); setAttachmentError(null); addPendingKeys(draftKey, pasted.keys);
            // VS Code delivers paste through execCommand('paste') and rejects a nested insertText, so the rest lands
            // once that command returns, as the image paste path does; otherwise it would miss the undo history.
            const rest = pasted.edit;
            if (rest) setTimeout(() => applyEdit(rest), 0);
          }
        }}
        aria-controls={suggestionsOpen ? "composer-suggestions" : undefined} aria-expanded={suggestionsOpen} aria-autocomplete="list" aria-activedescendant={suggestionsOpen && items.length ? `composer-suggestion-${highlighted}` : undefined}
        onSelect={(event) => { setCursor(event.currentTarget.selectionStart); onSelectionChange({ start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }); }} onChange={(event) => {
          typedAt.current = Date.now();
          const value = event.target.value, type = (event.nativeEvent as InputEvent).inputType ?? "";
          const repair = !editing.current && editingPreferences.listAssist && changesListStructure(text, value, type);
          const automatic = numberingUndo.current;
          if (automatic && (type === "historyUndo" && value === automatic.before || type === "historyRedo" && value === automatic.after)) event.target.setSelectionRange(automatic.selection.start, automatic.selection.end);
          if (type === "historyUndo" || type === "historyRedo") historyText.current = value;
          setText(value); setCursor(event.target.selectionStart); onSelectionChange({ start: event.target.selectionStart, end: event.target.selectionEnd }); setDismissedTrigger(null);
          if (repair) requestAnimationFrame(() => { if (textarea.current?.value === value) repairNumbering(); });
        }} onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (isPasteAsTextShortcut(event, isMac)) pasteAsTextUntil.current = Date.now() + 1000;
        if (event.key === "Enter" && event.altKey) {
          if (activateInlineReference(event.currentTarget.selectionStart)) { event.preventDefault(); return; }
        }
        const intent = composerKeyIntent(event, { isMac, sendShortcut: state.sendShortcut, prompt: text, running, isNewChat: !thread, hasQueued: !!state.queue?.entries.length, composerEmpty: !text.trim() && !visibleContexts.length && !attachments.length });
        if (suggestionsOpen && !event.nativeEvent.isComposing) {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setSuggestionIndex(items.length ? (highlighted + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length : 0); return; }
          // Enter picks a suggestion whether it would send or start a new line; the opposite shortcut still sends.
          // With nothing to pick, the key keeps its usual meaning, as in T3 Code's composer.
          if (items[highlighted] && ((event.key === "Enter" && !event.shiftKey && (intent === "send" || intent === "newline")) || (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey))) { event.preventDefault(); chooseSuggestion(items[highlighted]); return; }
        }
        if (!event.altKey && !event.ctrlKey && !event.metaKey) {
          const selection = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd };
          const edit = event.key === "Tab" ? indentMarkdown(text, selection, event.shiftKey)
            : intent === "newline" && editingPreferences.listAssist ? continueMarkdownList(text, selection) : null;
          if (edit) { event.preventDefault(); applyEdit(edit, true); return; }
          const protectedSelection = protectMarkdownSelection(text, selection, wholeRanges());
          const wrapped = wrapMarkdownSelection(text, protectedSelection, event.key);
          if (wrapped) { event.preventDefault(); applyEdit(wrapped); return; }
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && ["b", "i"].includes(event.key.toLowerCase())) {
          event.preventDefault(); applyFormat(event.key.toLowerCase() === "b" ? "bold" : "italic"); return;
        }
        if (intent === "sendQueuedNow") { event.preventDefault(); sendHeadNow.current?.(event.repeat); return; }
        if (intent === "send" || intent === "alternate" || intent === "next") { event.preventDefault(); void send(intent); }
      }} />
        {/* After the field, whose element it needs when it starts. */}
        <ComposerMarks text={text} labels={labels} field={textarea} layer={marks} /></div>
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
          <button className="send-button" aria-label="Send message" title={policyBlock ?? shortcutHint} disabled={disabled || setupBlocked || picking || placingPicked || !selection || attachments.some((file) => !file.pending && !file.attachment) || (!text.trim() && !visibleContexts.length && !attachments.length)} onClick={(event) => { void send(event.ctrlKey || event.metaKey ? "alternate" : "send"); }}><ArrowUpIcon size={17} /></button>
        </div>
      </div>
    </div>
    {state.fork ? <ComposerRow state={state} disabled={busy || state.sending} locked={thread?.providerNativeSubagent === true}><ColumnsControl /></ComposerRow> : null}
    {caption && captionFile ? <ImageCaptionEditor words={caption.words} name={captionFile.name} src={captionFile.previewUrl} anchor={caption.anchor} onClose={closeCaption}
      onSave={(words) => { renamePicture(caption, words); closeCaption(); }} onReplace={(words) => replacePicture(caption, words)}
      onRemove={() => { closeCaption(); void removeDraftAttachment(draftKey, caption.key).catch((cause) => setAttachmentError(String(cause))); }} /> : null}
  </div></div>;
}
