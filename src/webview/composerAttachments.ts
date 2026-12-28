import { afterComposing, borrowFocus } from "./borrowedFocus";
import { useSyncExternalStore } from "react";
import { getProviderAttachmentLimitError } from "@t3tools/contracts/chatAttachment";
import { type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { aroundLabels, attachmentUploadInput, insertAttachmentReferences, insertLocalFilePaths, type TextSelection, type DraftAttachment, type AttachmentInsertionOptions, type PickedPicture } from "../shared/composerAttachments";
import { planComposerPaste, type ComposerClipboardPayload } from "../shared/composerClipboard";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { draftFields, forgottenPictures, inText, withoutPicture, isGiven, isPicture, liveAttachments, namedWords, pictureId, pictureLabels, presentWords, withMoves, withWords } from "../shared/pictureLabels";
import { bridge } from "./bridge-client";
import { plannedFile, prepareFile } from "./pictures/preparePicture";
import { draftIsBeingSent, readDraft, takePictureNumber, updateDraft } from "./composerDrafts";

const pending = new Map<string, Set<Promise<unknown>>>();
const workListeners = new Set<() => void>();
export function trackAttachmentWork<T>(draftKey: string, work: Promise<T>): Promise<T> {
  const jobs = pending.get(draftKey) ?? new Set(); jobs.add(work); pending.set(draftKey, jobs); workListeners.forEach((listener) => listener());
  void work.finally(() => { jobs.delete(work); if (!jobs.size) pending.delete(draftKey); workListeners.forEach((listener) => listener()); }).catch(() => undefined);
  return work;
}
/** Re-renders while a draft's paste or drop work starts and finishes, so Send re-enables when it is done. */
/** A paste or drop still placing its reference (or uploading); sending now would drop it from the message. */
export function hasPendingAttachmentWork(draftKey: string): boolean { return (pending.get(draftKey)?.size ?? 0) > 0; }
export async function finishAttachmentWork(): Promise<void> { await Promise.allSettled([...pending.values()].flatMap(jobs => [...jobs])); }
export async function settleDraftAttachments(draftKey: string): Promise<void> { await Promise.allSettled([...(pending.get(draftKey) ?? [])]); }
/**
 * Wait for a draft's uploads, but not forever: a send holds the composer while it waits, so a
 * stalled upload would otherwise leave the field uneditable with nothing the user could do.
 * Resolves true when the work settled, false when the deadline passed first — the uploads keep
 * running either way, so a later send can still use them.
 */
export async function settleDraftAttachmentsWithin(draftKey: string, timeoutMs: number): Promise<boolean> {
  const work = [...(pending.get(draftKey) ?? [])];
  if (!work.length) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); });
  try { return await Promise.race([Promise.allSettled(work).then(() => true as const), deadline]); }
  finally { if (timer) clearTimeout(timer); }
}
/** `localPaths` are files too large to upload, inserted as local file links ahead of the references, in the same edit. */
export function addDraftAttachments(draftKey: string, attachments: ReadonlyArray<DraftAttachment>, selection?: TextSelection, options?: AttachmentInsertionOptions, localPaths: ReadonlyArray<string> = []): number | undefined {
  const numbered = attachments.map((file) => {
    if (!isPicture(file)) return { ...file, contextId: file.contextId ?? `file_${crypto.randomUUID()}` };
    const number = takePictureNumber(draftKey);
    const picture = { ...file, number, contextId: pictureId(number) }; return selection ? picture : withWords(picture, namedWords(file.name));
  });
  let cursor: number | undefined;
  // A paste, drop or picked file all insert their reference as a direct result of the action that produced it, so
  // the message box takes the focus with it, where the user goes on.
  updateDraft(draftKey, (draft) => {
    // Files never take the place of marked text; paths go after it.
    const after = selection && localPaths.length ? aroundLabels(draft, { start: selection.end, end: selection.end }) : undefined;
    const placed = after ? insertLocalFilePaths(draft.text, localPaths, after) : undefined;
    const at = placed ? { start: placed.cursor, end: placed.cursor } : selection;
    const placedFiles = at && numbered.length ? insertAttachmentReferences(placed?.text ?? draft.text, numbered, at, options, draft.attachments, draft.contexts) : undefined, inserted = placedFiles ?? placed;
    cursor = inserted?.cursor;
    return { ...draft, ...(inserted ? { text: inserted.text } : {}), attachments: [...(draft.attachments ?? []).map((file) => file.key === placedFiles?.replaced ? { ...file, aside: true } : file), ...(placedFiles?.files ?? numbered)] };
  }, "take-focus", true);
  forgetReplaced(draftKey);
  return cursor;
}
/** What is in a picture, by its key, and before it got smaller, so that the same one is known when it is cited again. Two can share name and size. */
const origins = new Map<string, string>(), contents = new WeakMap<File, string>();
const digest = async (bytes: BufferSource): Promise<string> => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).join();
async function learnContent(file: File): Promise<string> { const content = contents.get(file) ?? await digest(await file.arrayBuffer()); contents.set(file, content); return content; }
/** Before `citeHeldPicture`, which has no time to look into them. */
export async function compareHeldPictures(draftKey: string, file: File): Promise<void> {
  await learnContent(file);
  for (const { key, sizeBytes, previewUrl } of (readDraft(draftKey).attachments ?? []).filter(isPicture)) if (previewUrl && sizeBytes === file.size && !origins.has(key)) origins.set(key, await digest(Uint8Array.from(atob(previewUrl.slice(previewUrl.indexOf(",") + 1)), (letter) => letter.charCodeAt(0))));
}
/** A picture that is cited again gets its label once more, with the words it has. `named`: the text had it already. */
export function citeHeldPicture(draftKey: string, file: File, at: number): { readonly key: string; readonly cursor: number; readonly named: boolean } | null {
  const { text, attachments = [], contexts } = readDraft(draftKey), content = contents.get(file), held = content && attachments.find((entry) => isPicture(entry) && entry.number !== undefined && !entry.error && origins.get(entry.key) === content);
  if (!held) return null;
  const labels = pictureLabels(text, attachments), placed = insertAttachmentReferences(text, [held], { start: at, end: at }, { words: presentWords(held, labels) }, attachments, contexts);
  updateDraft(draftKey, (draft) => ({ ...draft, text: placed.text, attachments: (draft.attachments ?? []).map((entry) => entry.key === held.key ? placed.files[0]! : entry) }), "take-focus", true);
  return { key: held.key, cursor: placed.cursor, named: inText(text, attachments).has(held.key) };
}
/** A picture of this message gets its label once more, in the place of `selection`. Marked words become its description, `typed` ones only make room for it. */
export function nameDraftPicture(draftKey: string, key: string, selection: TextSelection, typed = false): number | null {
  const { text, attachments = [], contexts } = readDraft(draftKey), held = attachments.find((entry) => entry.key === key && isPicture(entry) && entry.number !== undefined); if (!held || draftIsBeingSent(draftKey)) return null;
  const room = typed ? text.slice(0, selection.start) + text.slice(selection.end) : text, at = typed ? { start: selection.start, end: selection.start } : selection;
  const placed = insertAttachmentReferences(room, [held], at, { words: presentWords(held, pictureLabels(text, attachments)), useSelectedTextAsImageDescription: true }, attachments, contexts), space = typed && !/^\s/.test(placed.text.slice(placed.cursor)) ? " " : "";
  updateDraft(draftKey, (draft) => ({ ...draft, text: placed.text.slice(0, placed.cursor) + space + placed.text.slice(placed.cursor), attachments: (draft.attachments ?? []).map((entry) => entry.key === key ? placed.files[0]! : entry.key === placed.replaced ? { ...entry, aside: true } : entry) }), "take-focus");
  forgetReplaced(draftKey); return placed.cursor + space.length;
}
/** Of these new files the pictures nobody has described yet. Words that were marked for one are its description already. */
export function undescribed(draftKey: string, keys: ReadonlyArray<string>): ReadonlyArray<string> {
  const { text, attachments } = readDraft(draftKey), labels = pictureLabels(text, attachments);
  return keys.filter((key) => { const label = labels.find(({ file }) => file.key === key); return label !== undefined && !isGiven(label.file, label.words); });
}
/** Only the last few replaced pictures wait for an undo; the others give their upload back. */
export function forgetReplaced(draftKey: string): void {
  const { text, attachments = [] } = readDraft(draftKey), gone = forgottenPictures(text, attachments); if (!gone.length) return;
  updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).filter(({ key }) => !gone.some((file) => file.key === key)) }), undefined, true);
  for (const { attachment } of gone) if (attachment) void bridge.request("releaseAttachment", { attachmentId: attachment.id }).catch(() => undefined);
}
export async function removeDraftAttachment(draftKey: string, key: string): Promise<void> {
  if (draftIsBeingSent(draftKey)) return;
  const { text, attachments = [] } = readDraft(draftKey), attachment = attachments.find((file) => file.key === key); if (!attachment) return;
  // A picture, and a file with a label, wait aside with their upload: the undo of this step brings both back.
  const returns = isPicture(attachment) || inText(text, attachments).has(key);
  updateDraft(draftKey, (draft) => ({ ...draft, text: attachment.contextId ? withoutPicture(replaceComposerContextReferences(draft.text, (ref) => ref.contextId === attachment.contextId ? "" : ref.source), attachment) : draft.text,
    attachments: (draft.attachments ?? []).flatMap((file) => file.key !== key ? [file] : returns ? [{ ...file, aside: true }] : []) }), "take-focus");
  if (returns) forgetReplaced(draftKey); else if (attachment.attachment) await bridge.request("releaseAttachment", { attachmentId: attachment.attachment.id });
}
const dataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
interface UploadSlot { readonly key: string; readonly input: AttachmentCreateUploadUrlInput; readonly file: File; readonly pastedText?: boolean | undefined }
const existingTypes = (draftKey: string) => liveAttachments(readDraft(draftKey).text, readDraft(draftKey).attachments).map((file) => ({ ...file, type: file.attachment?.type ?? (file.mimeType.startsWith("image/") ? "image" : "file") }));
async function uploadSlots(draftKey: string, slots: ReadonlyArray<UploadSlot>, threadId?: string): Promise<void> {
  for (const { key, input, file, pastedText } of slots) {
    try {
      const ready = await prepareFile(file), encoded = await dataUrl(ready), name = ready === file ? input.name : ready.name, mimeType = ready === file ? input.mimeType : ready.type;
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((attachment) => attachment.key === key && input.type === "image" ? { ...attachment, name, mimeType, sizeBytes: ready.size, previewUrl: encoded } : attachment) }), undefined, true);
      if (!readDraft(draftKey).attachments?.some((attachment) => attachment.key === key)) continue;
      const uploaded = await bridge.request<DraftAttachment>("uploadAttachment", { slotKey: key, name, mimeType, base64: encoded.slice(encoded.indexOf(",") + 1), ...(pastedText ? { pastedText } : {}), ...(threadId ? { threadId } : {}) }, 6 * 60_000);
      if (!readDraft(draftKey).attachments?.some((attachment) => attachment.key === key)) { if (uploaded.attachment) await bridge.request("releaseAttachment", { attachmentId: uploaded.attachment.id }); continue; }
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((attachment) => attachment.key === key ? { ...uploaded, key, ...draftFields(attachment) } : attachment) }), undefined, true);
    } catch (cause) {
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((attachment) => attachment.key === key ? { ...attachment, pending: false, error: cause instanceof Error ? cause.message : String(cause) } : attachment) }), undefined, true);
    }
  }
}
export function pasteAttachments(draftKey: string, files: ReadonlyArray<File>, threadId?: string, selection?: TextSelection, onInsert?: (cursor: number, keys: ReadonlyArray<string>) => void, options?: AttachmentInsertionOptions, /** It took its time: no paste runs any more, and the user may write elsewhere by now. What is marked then was not marked for it. */ late = false): Promise<void> {
  return trackAttachmentWork(draftKey, (async () => {
    // VS Code invokes paste through execCommand. A nested insertText is rejected;
    // wait for that native command to finish before replaying the captured selection.
    if (!late) await new Promise<void>(resolve => setTimeout(() => afterComposing(resolve), 0));
    const inputs = files.map((file) => { const { name, type, size } = plannedFile(file); return attachmentUploadInput(name, type, size); });
    const error = getProviderAttachmentLimitError([...existingTypes(draftKey), ...inputs.map((input) => ({ ...input, type: input.type ?? "image" }))]);
    if (error) throw new Error(error);
    const added = inputs.map((input) => ({ key: crypto.randomUUID(), name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes, pending: true, ...(options?.pastedText ? { pastedText: true } : {}) }));
    files.forEach((file, index) => {
      const { key } = added[index]!, content = contents.get(file); if (inputs[index]!.type !== "image") return;
      if (content) origins.set(key, content); else void learnContent(file).then((content) => origins.set(key, content), () => undefined);
    });
    // Insert the entire batch before reading/uploading so later typing cannot move image positions.
    const insert = () => addDraftAttachments(draftKey, added, late && selection ? { start: selection.end, end: selection.end } : selection, options), cursor = late ? borrowFocus(insert) : insert();
    if (cursor !== undefined) onInsert?.(cursor, added.map(({ key }) => key));
    await uploadSlots(draftKey, files.map((file, index) => ({ key: added[index]!.key, input: inputs[index]!, file, pastedText: options?.pastedText })), threadId);
  })());
}
export interface PickedFiles { readonly attachments: DraftAttachment[]; readonly errors: string[]; readonly paths: string[]; /** Prepares and uploads the pictures among them. They are in the draft before, so that they can be described meanwhile. */ readonly upload: (draftKey: string) => void }
/** Files the user chooses in a dialog. The extension uploads them, but gives pictures here first, where they can be made smaller. One that takes another's place is ready when this ends. */
export async function pickAttachments(params: { readonly localPathFallback?: boolean; readonly picture?: boolean }, threadId?: string): Promise<PickedFiles> {
  const picked = await bridge.request<{ attachments: Array<DraftAttachment | PickedPicture>; errors: string[]; paths?: string[] }>("pickAttachments", params, 10 * 60_000), attachments: DraftAttachment[] = [], slots: UploadSlot[] = [], errors = [...picked.errors];
  for (const entry of picked.attachments) {
    if (!("base64" in entry)) { attachments.push(entry); continue; }
    try {
      const chosen = new File([Uint8Array.from(atob(entry.base64), (letter) => letter.charCodeAt(0))], entry.name);
      if (!params.picture) {
        const { name, type, size } = plannedFile(chosen), input = attachmentUploadInput(name, type, size), key = crypto.randomUUID();
        attachments.push({ key, name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes, pending: true }); slots.push({ key, input, file: chosen }); continue;
      }
      const file = await prepareFile(chosen), encoded = await dataUrl(file);
      attachments.push(await bridge.request<DraftAttachment>("uploadAttachment", { name: file.name, mimeType: file.type, base64: encoded.slice(encoded.indexOf(",") + 1), ...(threadId ? { threadId } : {}) }, 6 * 60_000));
    } catch (cause) { errors.push(cause instanceof Error ? cause.message : String(cause)); }
  }
  return { attachments, errors, paths: picked.paths ?? [], upload: (draftKey) => { if (slots.length) void trackAttachmentWork(draftKey, uploadSlots(draftKey, slots, threadId)); } };
}
/** The last text that was cut whole, with the pictures without a label that it took. */
let lastCut: { readonly draftKey: string; readonly text: string; readonly pictures: ReadonlyArray<string> } | null = null;
export function noteCut(draftKey: string, text: string, pictures: ReadonlyArray<string>): void { lastCut = pictures.length ? { draftKey, text, pictures } : null; }
/** Those that come back with this pasted text. Another message does not have them. */
export function cutPictures(draftKey: string, pasted: string): ReadonlyArray<string> {
  if (lastCut?.draftKey !== draftKey || lastCut.text !== pasted.replace(/\r\n?/g, "\n")) return [];
  const away = new Set(readDraft(draftKey).attachments?.filter(({ aside }) => aside).map(({ key }) => key)); return lastCut.pictures.filter((key) => away.has(key));
}
/** Pastes the quotes, replies and files that a copy in another composer (or this one) carried. */
export function pasteComposerClipboard(draftKey: string, payload: ComposerClipboardPayload, selection: TextSelection, onInsert?: (cursor: number) => void, /** They come back with it. */ pictures: ReadonlyArray<string> = []): Promise<void> {
  return trackAttachmentWork(draftKey, (async () => {
    // The same native paste transaction as for files.
    await new Promise<void>(resolve => setTimeout(() => afterComposing(resolve), 0));
    const plan = planComposerPaste(payload, readDraft(draftKey), selection, () => crypto.randomUUID());
    // Like a typed paste, the insertion takes the focus.
    updateDraft(draftKey, (current) => ({ ...current, text: plan.text, contexts: plan.contexts, ...(pictures.length && current.attachments ? { attachments: withMoves(current.attachments, [{ pictureIds: pictures, joins: true }]) } : {}) }), "take-focus", true);
    onInsert?.(plan.cursor);
  })());
}
