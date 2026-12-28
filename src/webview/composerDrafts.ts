import { retryDelay } from "./renderScheduling";
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { formatComposerContextReference, replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
/** Renderer-local drafts are independent in each webview, including contexts for inactive conversations. */
import { useEffect, useSyncExternalStore } from "react";
import { bridge } from "./bridge-client";
import { hasPendingKeys } from "./pendingKeys";
import { latestHostState } from "./latestHostState";
import type { ComposerContext } from "../shared/composerContext";
import { besideDraft, joinDrafts } from "../shared/joinContexts";
import type { ViewDraft } from "../shared/viewDraft";
import { insertFileReference, insertResponseReply, insertSideChatReference, type FileReference } from "../shared/composerContext";
import type { ResponseContextRecord, ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { aroundLabels, type TextSelection } from "../shared/composerAttachments";
import { textReplacement } from "../shared/composerEditing";
import { afterComposing, writesElsewhere } from "./borrowedFocus";
import { fieldIsOpen, onOpenFields } from "./openFields";
import { dropKeptFields, messageField } from "./messageEditor/fieldInPage";
import { besideChange, withoutLostTime, type BesideChange } from "./messageEditor/draftBeside";
import type { DraftPictureMove } from "@t3tools/client-runtime/composer-editor/draft-pictures";
import { asideWithLabel, draftFields, isPicture, movesBetween, nextPictureNumber, pictureId, renamePictures, toShortText } from "../shared/pictureLabels";

export interface ComposerDraft extends ViewDraft { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext> }
const EMPTY: ComposerDraft = { text: "", contexts: [] };
const drafts = new Map<string, ComposerDraft>();
const selections = new Map<string, TextSelection>();
/** Where the cursor goes for text that came into a draft from outside its view, until the message box takes it. */
const outsideCursor = new Map<string, number>();
/** The highest picture number a draft gave out here. A removed picture's is not given again: an undo can bring its label back. */
const pictureNumbers = new Map<string, number>();
export function takePictureNumber(key: string): number { const number = nextPictureNumber(readDraft(key).attachments, pictureNumbers.get(key)); pictureNumbers.set(key, number); return number; }
/** Drafts as another computer's text made them, until the extension has them: it knows by the revision that both are the same. */
const filled = new Map<string, Filling & { readonly draft: ComposerDraft }>();
interface Filling { readonly revision: number; /** Beside the own text, so the two together are new to all computers. */ readonly both: boolean }
let filling: Filling | undefined;
/** All changes that `change` makes put the text of that revision into the box. */
export function fillFromElsewhere(revision: number, change: () => void, both = false): void { filling = { revision, both }; try { change(); } finally { filling = undefined; } }
const listeners = new Map<string, Set<() => void>>();
export const readDraft = (key: string): ComposerDraft => drafts.get(key) ?? EMPTY;
export const readDraftSelection = (key: string): TextSelection | undefined => selections.get(key);
export function rememberDraftSelection(key: string, selection: TextSelection): void { const previous = selections.get(key); selections.set(key, selection); if (previous?.start !== selection.start || previous?.end !== selection.end) persist(key); }
export const hasOutsideCursor = (key: string): boolean => outsideCursor.has(key);
export function takeOutsideCursor(key: string): number | undefined { const cursor = outsideCursor.get(key); outsideCursor.delete(key); return cursor; }
type DraftChange = (draft: ComposerDraft, /** The end of what went in just before, when several waited. */ after?: TextSelection) => ComposerDraft;
/**
 * What comes for a draft while it is being sent, or from outside before its message box can take it, waits here. Each goes in as an edit of
 * its own: into the next message, or into this one when it was not sent.
 */
const waiting = new Map<string, Array<{ readonly update: DraftChange; readonly edit: DraftTextEdit | undefined; readonly outside: boolean }>>();
const beingSent = new Set<string>();
export const draftIsBeingSent = (key: string): boolean => beingSent.has(key);
/** The same for what is drawn. A message box that is drawn anew meanwhile knows it, too. */
export const useDraftIsBeingSent = (key: string): boolean => useSyncExternalStore(listener => subscribe(key, listener), () => beingSent.has(key));
function wait(key: string, update: DraftChange, edit: DraftTextEdit | undefined, outside = false): void {
  waiting.set(key, [...(waiting.get(key) ?? []), { update, edit, outside }]); persist(key);
}
/** Lets in what waits. Only the message box can make it an edit that undo knows, so it goes without one only where none shows this draft. */
export function flushWaiting(key: string, boxless = false): void {
  const queue = waiting.get(key);
  if (!queue || beingSent.has(key) || !draftReady(key) || !(boxless || draftTextEditor(key) && !fieldIsOpen())) return;
  waiting.delete(key);
  // The user may write in an answer or in Find by now.
  const elsewhere = writesElsewhere(messageField()?.dom ?? null);
  let after: TextSelection | undefined;
  for (const { update, edit, outside } of queue) {
    const before = readDraft(key).text; updateDraft(key, draft => update(draft, after), edit === "take-focus" && elsewhere && !outside ? "borrow-focus" : edit);
    const { start, text } = textReplacement(before, readDraft(key).text); after = { start: start + text.length, end: start + text.length };
  }
  if (queue.some(({ outside }) => outside)) window.dispatchEvent(new CustomEvent("t3-focus-composer", { detail: { draftKey: key } }));
}
onOpenFields(() => { if (!fieldIsOpen()) queueMicrotask(() => afterComposing(() => { for (const key of [...waiting.keys()]) flushWaiting(key); })); });
/** From the click on Send the draft stays as it is sent, but for what the send itself does. The result ends that; `to` is the chat in which this view goes on after a first message. */
export function holdDraft(key: string): (to?: string) => void {
  beingSent.add(key); notify(key);
  return (to = key) => { beingSent.delete(key); notify(key); handOver(key, to); };
}
function handOver(from: string, to: string): void {
  if (to !== from) {
    const queue = [...(mutations.get(from) ?? []).map(update => ({ update, edit: undefined, outside: false })), ...(waiting.get(from) ?? [])];
    mutations.delete(from); waiting.delete(from); if (queue.length) { waiting.set(to, [...(waiting.get(to) ?? []), ...queue]); persist(from); }
    afterComposing(() => flushWaiting(to));
  }
  // The box that sent it takes it as soon as it has drawn the end of the send.
  if (waiting.has(to)) seek(to);
}
const seeking = new Map<string, ReturnType<typeof setTimeout>>();
/**
 * What no message box here takes goes into its draft without one. That is tried until it is done, as the connection may be gone. The chat
 * itself may be gone, too: then it goes to the one that is shown.
 */
function seek(key: string, after = 1_000, failures = 0): void {
  clearTimeout(seeking.get(key));
  seeking.set(key, setTimeout(async () => {
    if (beingSent.has(key) || !(waiting.has(key) || mutations.has(key))) return;
    if (!listeners.has(key)) {
      if (!draftReady(key)) await restore(key);
      const state = latestHostState();
      if (failures > 4 && key !== "new" && !draftReady(key) && state && !state.threads.some(({ id }) => id === key)) { handOver(key, state.activeThreadId ?? "new"); return; }
    }
    afterComposing(() => flushWaiting(key, !listeners.has(key)));
    seek(key, retryDelay(failures), failures + 1);
  }, after));
}
/** What waits, as a message of its own. The host keeps it in case this view closes first. */
function waitingDraft(key: string): ComposerDraft | undefined {
  const queue = waiting.get(key); if (!queue) return undefined;
  const selection = selections.get(key), cursor = outsideCursor.get(key); selections.delete(key);
  const { text, contexts } = queue.reduce((draft, { update }) => update(draft, { start: draft.text.length, end: draft.text.length }), EMPTY);
  if (selection) selections.set(key, selection); else selections.delete(key); if (cursor === undefined) outsideCursor.delete(key); else outsideCursor.set(key, cursor);
  return { text, contexts };
}
function insertFromOutside(key: string, insert: (draft: ComposerDraft, at: TextSelection) => { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext>; readonly cursor: number }): void {
  // The caller shows this chat for it, so the insertion may take the focus it needs to stay undoable.
  wait(key, (draft, after) => {
    const { text, contexts, cursor } = insert(draft, aroundLabels(draft, after ?? selections.get(key) ?? { start: draft.text.length, end: draft.text.length }));
    selections.set(key, { start: cursor, end: cursor }); outsideCursor.set(key, cursor);
    return { ...draft, text, contexts };
  }, "take-focus", true);
  // The box of this chat may still be on its way, and with it this is a step that undo knows.
  afterComposing(() => flushWaiting(key)); seek(key, 10_000);
}
export const addEditorReference = (key: string, reference: FileReference): void => insertFromOutside(key, (draft, at) => insertFileReference(draft.text, draft.contexts, reference, at));
export const addSideChatReference = (key: string, record: ThreadContextRecord): void => insertFromOutside(key, (draft, at) => insertSideChatReference(draft.text, draft.contexts, record, at));
/** Leads the draft with a reply to a response. The Reply button moves focus into the composer, so the insertion takes it and stays one undo step. */
export function addResponseReply(key: string, record: ResponseContextRecord): number | undefined {
  let cursor: number | undefined;
  updateDraft(key, draft => {
    const inserted = insertResponseReply(draft.text, draft.contexts, record);
    cursor = inserted.cursor; selections.set(key, { start: cursor, end: cursor });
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
export type DraftTextEditor = (previous: string, next: string, mode: DraftTextEdit, /** Pictures that joined or left with it. */ moves: ReadonlyArray<DraftPictureMove>, /** What its labels stand for, and its time, when that changed. */ beside: BesideChange | null) => void;
const editors = new Map<string, DraftTextEditor>();
export function registerDraftTextEditor(key: string, editor: DraftTextEditor): () => void {
  editors.set(key, editor); return () => { if (editors.get(key) === editor) editors.delete(key); };
}
/** The input an edit to this draft would replay into, if one is registered. */
export function draftTextEditor(key: string): DraftTextEditor | undefined { return editors.get(key); }
/** Whether the draft is restored, so an edit applies now instead of being queued and replayed later. */
export function draftReady(key: string): boolean { return recovery.get(key)?.ready === true; }
/** `own` is for what belongs to a message that is being sent: its files, its text and its end. All else waits. `fromBox`: the message box made this change, and says itself which pictures left. */
export function updateDraft(key: string, update: DraftChange, edit?: DraftTextEdit, own = false, fromBox = false): void {
  if (!own && beingSent.has(key)) { wait(key, update, edit); return; }
  if (!recovery.get(key)?.ready) { const queued = mutations.get(key) ?? []; queued.push(update); mutations.set(key, queued); seek(key, 10_000); }
  const previous = readDraft(key), changed = update(previous);
  const next: ComposerDraft = withoutLostTime(changed.attachments?.length && changed.text !== previous.text ? { ...changed, attachments: asideWithLabel(changed.attachments, previous.text, changed.text, !fromBox) } : changed);
  // Store first: replaying the change into the input notifies React, which must already see the text it will read back.
  drafts.set(key, next); if (filling !== undefined) filled.set(key, { ...filling, draft: next });
  if (edit && !fromBox) {
    const moves = movesBetween(previous.attachments, next.attachments), beside = besideChange(previous, next);
    if (next.text !== previous.text || moves.length || beside) editors.get(key)?.(previous.text, next.text, edit, moves, beside);
  }
  notify(key); persist(key);
}
export function addDraftContext(key: string, context: ComposerContext): void {
  updateDraft(key, (draft) => ({ ...draft, contexts: [...draft.contexts, context] }));
}
export function discardRendererSideChatDraft(key: string): void {
  selections.delete(key); outsideCursor.delete(key); waiting.delete(key);
  mutations.delete(key); failedSaves.delete(key); recovery.delete(key);
  saveVersions.set(key, (saveVersions.get(key) ?? 0) + 1);
  drafts.delete(key); notify(key);
}
/** A draft from elsewhere as the message box shows it, never with a picture's link: a label for each picture it has, the words of one that is gone. */
const asShown = (draft: ComposerDraft): ComposerDraft => { const { text, attachments } = toShortText(draft.text, draft.attachments); return { ...draft, text, ...(draft.attachments ? { attachments } : {}) }; };
/** The draft of a chat that moved here, or a message that was taken back: that one goes `above` what is written by now. */
export function initializeDraft(key: string, draft: ComposerDraft, above = false): void {
  const shown = asShown(draft);
  const join: DraftChange = (current) => joinDrafts(besideDraft(current, shown), current);
  if (above) { if (fieldIsOpen()) { wait(key, join, "borrow-focus"); seek(key, 10_000); } else updateDraft(key, join, "borrow-focus"); }
  // Another draft altogether: the labels of the one before say nothing about its pictures.
  else updateDraft(key, () => shown, undefined, false, true);
}
/** A message from the server, with its pictures under numbers of this draft. One that is here already keeps its number. */
export function withOwnNumbers(key: string, saved: ViewDraft): ComposerDraft {
  const ids = new Map<string, string>(), attachments = (saved.attachments ?? []).map((file) => {
    if (!isPicture(file)) return file;
    const number = file.number ?? takePictureNumber(key), contextId = pictureId(number); ids.set(file.contextId!, contextId); return { ...file, number, contextId };
  });
  const text = replaceComposerContextReferences(saved.text, (reference) => ids.has(reference.contextId) ? formatComposerContextReference({ ...reference, contextId: ComposerContextId.make(ids.get(reference.contextId)!) }) : reference.source);
  return asShown({ ...saved, text, attachments, contexts: renamePictures(saved.contexts, (id) => ids.get(id) ?? null) });
}
const savedIds = new Map<string, { readonly id: string; readonly text: string; readonly files: string }>();
/** The id a message is kept under. A save whose answer got lost may be on the list: the same message again keeps its id. */
export function draftIdFor(key: string, { text, attachments = [] }: ComposerDraft): string {
  const files = JSON.stringify(attachments.map((file) => file.key)), last = savedIds.get(key);
  const id = last?.text === text && last.files === files ? last.id : crypto.randomUUID();
  savedIds.set(key, { id, text, files }); return id;
}
export const forgetDraftId = (key: string): void => { savedIds.delete(key); };
const opening = new Set<Promise<void>>();
/** Until a saved message is in the box and off the list, the side bar does not go to another chat. */
export function trackDraftOpening(work: Promise<void>): void { opening.add(work); void work.finally(() => opening.delete(work)); }
/** A saved message comes back to be edited, below what is written by now. Its pictures get numbers of this draft. Resolves once the host keeps it, false when that failed. */
export async function reopenDraft(key: string, saved: ViewDraft): Promise<boolean> {
  const scope = generation, shown = withOwnNumbers(key, saved);
  updateDraft(key, (current) => {
    // One reply for each message: the one in the box was chosen later.
    const contexts = current.contexts.some(({ type }) => type === "response") ? shown.contexts.filter(({ type }) => type !== "response") : shown.contexts, joined = joinDrafts(current, { ...shown, contexts });
    selections.set(key, { start: joined.text.length, end: joined.text.length });
    return { ...joined, attachments: [...(current.attachments ?? []), ...(shown.attachments ?? [])] };
  }, "take-focus");
  await Promise.all([...saving]);
  return scope === generation && draftReady(key) && !failedSaves.has(key);
}
export function clearDraft(key: string): void { selections.delete(key); outsideCursor.delete(key); pictureNumbers.delete(key); updateDraft(key, () => EMPTY, undefined, true); }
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
  if (beingSent.size) throw new Error("Wait for the message to send before changing tabs.");
  await Promise.allSettled([...opening]);
  await Promise.all([...restores.values()]);
  await Promise.all([...saving]);
  // What waits in a restored draft is saved with it.
  if (failedSaves.size || mutations.size || [...waiting.keys()].some(key => !draftReady(key)))
    throw new Error("Wait for draft recovery to finish before changing tabs.");
}
/** A sidebar webview is reused. Even two unbound drafts named "new" belong to different host views. */
export function resetDraftCache(): void {
  generation++;
  drafts.clear(); filled.clear(); recovery.clear(); selections.clear(); outsideCursor.clear(); pictureNumbers.clear();
  restores.clear(); mutations.clear(); failedSaves.clear(); saveVersions.clear();
  dropKeptFields(); waiting.clear(); for (const timer of seeking.values()) clearTimeout(timer);
}
const saveVersions = new Map<string, number>();
let saveRetry: ReturnType<typeof setTimeout> | undefined;
function retryFailedSaves(): void {
  if (saveRetry || !failedSaves.size) return;
  saveRetry = setTimeout(() => { saveRetry = undefined; for (const key of failedSaves) persist(key); }, 1500);
}
/** What waits beside the box changed: a pasted key keeps its text on this computer. */
export const noteKeys = (key: string): void => persist(key);
function persist(key: string): void {
  if (!recovery.get(key)?.ready) return;
  // Post immediately: closing a tab must not discard a renderer-side debounce timer.
  const draft = readDraft(key);
  const saved = { ...draft, attachments: (draft.attachments ?? []).map(file => { if (!file.attachment) return file; const { previewUrl: _preview, ...metadata } = file; return metadata; }) };
  const version = (saveVersions.get(key) ?? 0) + 1, next = waitingDraft(key), from = filled.get(key), taken = from?.draft === draft ? { unsent: from.revision, ...(from.both ? { both: true } : {}) } : {}; saveVersions.set(key, version);
  const save = bridge.request("saveComposerDraft", { draftKey: key, draft: saved, selection: selections.get(key), ...(next ? { next } : {}), ...taken, ...(hasPendingKeys(key) ? { hasKeys: true } : {}) }).then(() => {
    if (from && filled.get(key) === from) filled.delete(key);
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
  const work = bridge.request<{ draft: ComposerDraft; selection?: TextSelection }>("restoreComposerDraft", { draftKey: key, ...(hasPendingKeys(key) ? { hasKeys: true } : {}) }).then(saved => {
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
