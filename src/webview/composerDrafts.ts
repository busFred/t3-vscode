import { retryDelay } from "./renderScheduling";
/** Renderer-local drafts are independent in each webview, including contexts for inactive conversations. */
import { useEffect, useSyncExternalStore } from "react";
import { bridge } from "./bridge-client";
import type { ComposerContext } from "../shared/composerContext";
import type { ViewDraft } from "../shared/viewDraft";
import { insertFileReference, insertResponseReply, insertSideChatReference, type FileReference } from "../shared/composerContext";
import type { ResponseContextRecord, ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { aroundLabels, type TextSelection } from "../shared/composerAttachments";
import { draftFields, nextPictureNumber, toShortText } from "../shared/pictureLabels";

export interface ComposerDraft extends ViewDraft { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext> }
const EMPTY: ComposerDraft = { text: "", contexts: [] };
const drafts = new Map<string, ComposerDraft>();
const selections = new Map<string, TextSelection>();
/** Where the cursor goes for text that came into a draft from outside its view, until the message box takes it. */
const outsideCursor = new Map<string, number>();
/** The highest picture number a draft gave out here. A removed picture's is not given again: an undo can bring its label back. */
const pictureNumbers = new Map<string, number>();
export function takePictureNumber(key: string): number { const number = nextPictureNumber(readDraft(key).attachments, pictureNumbers.get(key)); pictureNumbers.set(key, number); return number; }
const listeners = new Map<string, Set<() => void>>();
export const readDraft = (key: string): ComposerDraft => drafts.get(key) ?? EMPTY;
export const readDraftSelection = (key: string): TextSelection | undefined => selections.get(key);
export function rememberDraftSelection(key: string, selection: TextSelection): void { const previous = selections.get(key); selections.set(key, selection); if (previous?.start !== selection.start || previous?.end !== selection.end) persist(key); }
export const hasOutsideCursor = (key: string): boolean => outsideCursor.has(key);
export function takeOutsideCursor(key: string): number | undefined { const cursor = outsideCursor.get(key); outsideCursor.delete(key); return cursor; }
// A newly revealed secondary view can receive references before the native input has restored its draft.
const pendingReferences = new Map<string, FileReference[]>();
export function deferSidebarReference(key: string, reference: FileReference): boolean {
  if (!pendingReferences.has(key) && draftReady(key) && draftTextEditor(key)) return false;
  const queue = pendingReferences.get(key) ?? [];
  queue.push(reference);
  pendingReferences.set(key, queue);
  return true;
}
export function flushSidebarReferences(key: string): void {
  const queue = pendingReferences.get(key);
  if (!queue) return;
  pendingReferences.delete(key);
  for (const reference of queue) addEditorReference(key, reference);
  window.dispatchEvent(new CustomEvent("t3-focus-composer", { detail: { draftKey: key } }));
}
export function addEditorReference(key: string, reference: FileReference): number {
  let cursor = 0;
  // The caller focuses the composer for this reference, so the insertion may take the focus it needs to stay undoable.
  updateDraft(key, draft => {
    const inserted = insertFileReference(draft.text, draft.contexts, reference, aroundLabels(draft, selections.get(key) ?? { start: draft.text.length, end: draft.text.length }));
    cursor = inserted.cursor; rememberDraftSelection(key, { start: cursor, end: cursor });
    outsideCursor.set(key, cursor);
    return { ...draft, text: inserted.text, contexts: inserted.contexts };
  }, "take-focus");
  return cursor;
}
const sideChatInsertions = new Map<string, ThreadContextRecord[]>();
export function queueSideChatReference(key: string, record: ThreadContextRecord): void {
  const pending = sideChatInsertions.get(key) ?? [];
  pending.push(record);
  sideChatInsertions.set(key, pending);
  window.dispatchEvent(new CustomEvent("t3-insert-side-chat", { detail: key }));
}
export function applySideChatReferences(key: string): number | undefined {
  const pending = sideChatInsertions.get(key);
  if (!pending?.length) return;
  sideChatInsertions.delete(key);
  let cursor: number | undefined;
  for (const record of pending) {
    updateDraft(key, draft => {
      const inserted = insertSideChatReference(draft.text, draft.contexts, record, aroundLabels(draft, selections.get(key) ?? { start: draft.text.length, end: draft.text.length }));
      cursor = inserted.cursor;
      selections.set(key, { start: cursor, end: cursor }); outsideCursor.set(key, cursor);
      return { ...draft, text: inserted.text, contexts: inserted.contexts };
    }, "take-focus");
  }
  return cursor;
}
/** Leads the draft with a reply to a response. The Reply button moves focus into the composer, so the insertion takes it and stays one undo step. */
export function addResponseReply(key: string, record: ResponseContextRecord): number {
  let cursor = 0;
  updateDraft(key, draft => {
    const inserted = insertResponseReply(draft.text, draft.contexts, record);
    cursor = inserted.cursor; rememberDraftSelection(key, { start: cursor, end: cursor });
    return { ...draft, text: inserted.text, contexts: inserted.contexts };
  }, "take-focus");
  return cursor;
}
/**
 * How a programmatic text change reaches the live input, which owns its own undo stack: `keep-focus` edits it only
 * while it already has focus, `take-focus` also for an action that moves focus into it anyway, and `borrow-focus` for
 * a change nobody asked for in the moment (a carried-over answer): the input takes focus for the edit and gives it
 * straight back. Without a mode React assigns the new value, which discards the input's undo and redo history.
 */
export type DraftTextEdit = "keep-focus" | "take-focus" | "borrow-focus";
export type DraftTextEditor = (previous: string, next: string, mode: DraftTextEdit) => void;
const editors = new Map<string, DraftTextEditor>();
export function registerDraftTextEditor(key: string, editor: DraftTextEditor): () => void {
  editors.set(key, editor); return () => { if (editors.get(key) === editor) editors.delete(key); };
}
/** The input an edit to this draft would replay into, if one is registered. */
export function draftTextEditor(key: string): DraftTextEditor | undefined { return editors.get(key); }
/** Whether the draft is restored, so an edit applies now instead of being queued and replayed later. */
export function draftReady(key: string): boolean { return recovery.get(key)?.ready === true; }
export function updateDraft(key: string, update: (draft: ComposerDraft) => ComposerDraft, edit?: DraftTextEdit): void {
  if (!recovery.get(key)?.ready) { const queued = mutations.get(key) ?? []; queued.push(update); mutations.set(key, queued); }
  const previous = readDraft(key), next = update(previous);
  // Store first: replaying the change into the input notifies React, which must already see the text it will read back.
  drafts.set(key, next);
  if (edit && next.text !== previous.text) editors.get(key)?.(previous.text, next.text, edit);
  notify(key); persist(key);
}
export function addDraftContext(key: string, context: ComposerContext): void {
  updateDraft(key, (draft) => ({ ...draft, contexts: [...draft.contexts, context] }));
}
export function discardRendererSideChatDraft(key: string): void {
  selections.delete(key); outsideCursor.delete(key); sideChatInsertions.delete(key); pendingReferences.delete(key);
  mutations.delete(key); failedSaves.delete(key); recovery.delete(key);
  saveVersions.set(key, (saveVersions.get(key) ?? 0) + 1);
  drafts.delete(key); notify(key);
}
/** A draft from elsewhere as the message box shows it, never with a picture's link: a label for each picture it has, the words of one that is gone. */
const asShown = (draft: ComposerDraft): ComposerDraft => { const { text, attachments } = toShortText(draft.text, draft.attachments); return { ...draft, text, ...(draft.attachments ? { attachments } : {}) }; };
/** The draft of a chat that moved here, or a message that was taken back: that one goes `above` what is written by now. */
export function initializeDraft(key: string, draft: ComposerDraft, above = false): void {
  const shown = asShown(draft); updateDraft(key, (current) => above ? { ...current, text: [shown.text, current.text].filter((text) => text.trim()).join("\n\n") } : shown, above ? "borrow-focus" : undefined);
}
export function clearDraft(key: string): void { selections.delete(key); outsideCursor.delete(key); pictureNumbers.delete(key); updateDraft(key, () => EMPTY); }
interface DraftRecovery { readonly ready: boolean; readonly recovered: boolean; readonly error?: string }
const RESTORING: DraftRecovery = { ready: false, recovered: false };
const recovery = new Map<string, DraftRecovery>();
const restores = new Map<string, Promise<void>>();
const mutations = new Map<string, Array<(draft: ComposerDraft) => ComposerDraft>>();
const notify = (key: string) => listeners.get(key)?.forEach(listener => listener());
function subscribe(key: string, listener: () => void) {
  let subscribers = listeners.get(key); if (!subscribers) { subscribers = new Set(); listeners.set(key, subscribers); }
  subscribers.add(listener); return () => { subscribers!.delete(listener); if (!subscribers!.size) listeners.delete(key); };
}
const failedSaves = new Set<string>();
const saving = new Set<Promise<void>>();
let generation = 0;
export async function finishDraftSaves(): Promise<void> {
  await Promise.all([...restores.values()]);
  await Promise.all([...saving]);
  if (failedSaves.size || mutations.size || pendingReferences.size || sideChatInsertions.size)
    throw new Error("Wait for draft recovery to finish before changing tabs.");
}
/** A sidebar webview is reused. Even two unbound drafts named "new" belong to different host views. */
export function resetDraftCache(): void {
  generation++;
  drafts.clear(); recovery.clear(); selections.clear(); outsideCursor.clear(); pictureNumbers.clear();
  restores.clear(); mutations.clear(); failedSaves.clear(); saveVersions.clear();
  pendingReferences.clear(); sideChatInsertions.clear();
}
const saveVersions = new Map<string, number>();
let saveRetry: ReturnType<typeof setTimeout> | undefined;
function retryFailedSaves(): void {
  if (saveRetry || !failedSaves.size) return;
  saveRetry = setTimeout(() => { saveRetry = undefined; for (const key of failedSaves) persist(key); }, 1500);
}
function persist(key: string): void {
  if (!recovery.get(key)?.ready) return;
  // Post immediately: closing a tab must not discard a renderer-side debounce timer.
  const draft = readDraft(key);
  const saved = { ...draft, attachments: (draft.attachments ?? []).map(file => { if (!file.attachment) return file; const { previewUrl: _preview, ...metadata } = file; return metadata; }) };
  const version = (saveVersions.get(key) ?? 0) + 1; saveVersions.set(key, version);
  const save = bridge.request("saveComposerDraft", { draftKey: key, draft: saved, selection: selections.get(key) }).then(() => {
    if (saveVersions.get(key) !== version) return;
    failedSaves.delete(key);
    const status = recovery.get(key);
    if (status?.error?.startsWith("Draft could not be saved:")) { recovery.set(key, { ready: status.ready, recovered: status.recovered }); notify(key); }
  }).catch(cause => {
    if (saveVersions.get(key) !== version) return;
    failedSaves.add(key); retryFailedSaves();
    recovery.set(key, { ...recovery.get(key)!, error: `Draft could not be saved: ${String(cause)}` }); notify(key);
  });
  saving.add(save); void save.finally(() => saving.delete(save));
}
function restore(key: string): Promise<void> {
  if (restores.has(key)) return restores.get(key)!;
  const scope = generation;
  const work = bridge.request<{ draft: ComposerDraft; selection?: TextSelection }>("restoreComposerDraft", { draftKey: key }).then(saved => {
    if (scope !== generation) return;
    if (recovery.get(key)?.ready) {
      // Only merge uploads completed by the host while this tab was closed; never replace ongoing typing.
      const current = readDraft(key);
      drafts.set(key, { ...current, attachments: (current.attachments ?? []).map(file => file.pending ? { ...(saved.draft.attachments?.find(next => next.key === file.key) ?? file), ...draftFields(file) } : file) });
    } else {
      const pending = mutations.get(key) ?? []; mutations.delete(key);
      const restored = asShown(saved.draft);
      drafts.set(key, pending.reduce((draft, update) => update(draft), restored));
      if (!selections.has(key) && saved.selection) selections.set(key, restored.text === saved.draft.text ? saved.selection : { start: restored.text.length, end: restored.text.length });
      recovery.set(key, { ready: true, recovered: !!(saved.draft.text || saved.draft.attachments?.length) });
      if (pending.length) persist(key);
    }
    notify(key);
  }).catch(cause => { if (scope !== generation) return; recovery.set(key, { ready: false, recovered: false, error: `Draft recovery unavailable: ${String(cause)}` }); notify(key); }).finally(() => { if (scope === generation) restores.delete(key); });
  restores.set(key, work); return work;
}
export function useDraftRecovery(key: string): DraftRecovery {
  const status = useSyncExternalStore(listener => subscribe(key, listener), () => recovery.get(key) ?? RESTORING);
  useEffect(() => { if (status.ready) return; let cancelled = false, failures = 0; let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async () => { await restore(key); if (cancelled) return; if (recovery.get(key)?.ready) { failures = 0; return; } timer = setTimeout(() => { void attempt(); }, retryDelay(failures++)); };
    void attempt(); return () => { cancelled = true; clearTimeout(timer); }; }, [key, status.ready]);
  const pending = readDraft(key).attachments?.some(file => file.pending);
  useEffect(() => { if (!status.ready || !pending) return; const timer = setInterval(() => { void restore(key); }, 750); return () => clearInterval(timer); }, [key, status.ready, pending]);
  return status;
}
export function useComposerDraft(key: string): ComposerDraft {
  return useSyncExternalStore(listener => subscribe(key, listener), () => readDraft(key));
}
