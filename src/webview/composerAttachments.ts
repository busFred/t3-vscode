import { useSyncExternalStore } from "react";
import { getProviderAttachmentLimitError } from "@t3tools/contracts/chatAttachment";
import { type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { aroundLabels, attachmentUploadInput, insertAttachmentReferences, insertLocalFilePaths, type TextSelection, type DraftAttachment, type AttachmentInsertionOptions } from "../shared/composerAttachments";
import { planComposerPaste, type ComposerClipboardPayload } from "../shared/composerClipboard";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { draftFields, forgottenPictures, withoutPicture, isPicture, liveAttachments, namedWords, pictureId, withWords } from "../shared/pictureLabels";
import { bridge } from "./bridge-client";
import { readDraft, takePictureNumber, updateDraft } from "./composerDrafts";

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
  // taking focus (if the textarea does not already have it, e.g. a drop while focus was elsewhere, or a file picked
  // through a dialog that disabled the textarea while open) keeps the edit in the textarea's own undo history.
  updateDraft(draftKey, (draft) => {
    // Files never take the place of marked text; paths go after it.
    const after = selection && localPaths.length ? aroundLabels(draft, { start: selection.end, end: selection.end }) : undefined;
    const placed = after ? insertLocalFilePaths(draft.text, localPaths, after) : undefined;
    const at = placed ? { start: placed.cursor, end: placed.cursor } : selection;
    const placedFiles = at && numbered.length ? insertAttachmentReferences(placed?.text ?? draft.text, numbered, at, options, draft.attachments) : undefined, inserted = placedFiles ?? placed;
    cursor = inserted?.cursor;
    return { ...draft, ...(inserted ? { text: inserted.text } : {}), attachments: [...(draft.attachments ?? []).map((file) => file.key === placedFiles?.replaced ? { ...file, aside: true } : file), ...(placedFiles?.files ?? numbered)] };
  }, "take-focus");
  forgetReplaced(draftKey);
  return cursor;
}
/** Only the last few replaced pictures wait for an undo; the others give their upload back. */
function forgetReplaced(draftKey: string): void {
  const { text, attachments = [] } = readDraft(draftKey), gone = forgottenPictures(text, attachments); if (!gone.length) return;
  updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).filter(({ key }) => !gone.some((file) => file.key === key)) }));
  for (const { attachment } of gone) if (attachment) void bridge.request("releaseAttachment", { attachmentId: attachment.id }).catch(() => undefined);
}
export async function removeDraftAttachment(draftKey: string, key: string): Promise<void> {
  const attachment = readDraft(draftKey).attachments?.find((file) => file.key === key);
  updateDraft(draftKey, (draft) => ({ ...draft, text: attachment?.contextId ? withoutPicture(replaceComposerContextReferences(draft.text, (ref) => ref.contextId === attachment.contextId ? "" : ref.source), attachment) : draft.text, attachments: (draft.attachments ?? []).filter((file) => file.key !== key) }), "take-focus");
  if (attachment?.attachment) await bridge.request("releaseAttachment", { attachmentId: attachment.attachment.id });
}
const dataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
interface UploadSlot { readonly key: string; readonly input: AttachmentCreateUploadUrlInput; readonly encode: () => Promise<string> }
const existingTypes = (draftKey: string) => liveAttachments(readDraft(draftKey).text, readDraft(draftKey).attachments).map((file) => ({ ...file, type: file.attachment?.type ?? (file.mimeType.startsWith("image/") ? "image" : "file") }));
async function uploadSlots(draftKey: string, slots: ReadonlyArray<UploadSlot>, threadId?: string): Promise<void> {
  for (const { key, input, encode } of slots) {
    try {
      const encoded = await encode();
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((attachment) => attachment.key === key && input.type === "image" ? { ...attachment, previewUrl: encoded } : attachment) }));
      if (!readDraft(draftKey).attachments?.some((attachment) => attachment.key === key)) continue;
      const ready = await bridge.request<DraftAttachment>("uploadAttachment", { slotKey: key, name: input.name, mimeType: input.mimeType, base64: encoded.slice(encoded.indexOf(",") + 1), ...(threadId ? { threadId } : {}) }, 6 * 60_000);
      if (!readDraft(draftKey).attachments?.some((attachment) => attachment.key === key)) { if (ready.attachment) await bridge.request("releaseAttachment", { attachmentId: ready.attachment.id }); continue; }
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((attachment) => attachment.key === key ? { ...ready, key, ...draftFields(attachment) } : attachment) }));
    } catch (cause) {
      updateDraft(draftKey, (draft) => ({ ...draft, attachments: (draft.attachments ?? []).map((attachment) => attachment.key === key ? { ...attachment, pending: false, error: cause instanceof Error ? cause.message : String(cause) } : attachment) }));
    }
  }
}
export function pasteAttachments(draftKey: string, files: ReadonlyArray<File>, threadId?: string, selection?: TextSelection, onInsert?: (cursor: number) => void, options?: AttachmentInsertionOptions): Promise<void> {
  return trackAttachmentWork(draftKey, (async () => {
    // VS Code invokes paste through execCommand. A nested insertText is rejected;
    // wait for that native command to finish before replaying the captured selection.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    const inputs = files.map((file) => attachmentUploadInput(file.name || "image.png", file.type, file.size));
    const error = getProviderAttachmentLimitError([...existingTypes(draftKey), ...inputs.map((input) => ({ ...input, type: input.type ?? "image" }))]);
    if (error) throw new Error(error);
    const added = inputs.map((input) => ({ key: crypto.randomUUID(), name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes, pending: true }));
    // Insert the entire batch before reading/uploading so later typing cannot move image positions.
    const cursor = addDraftAttachments(draftKey, added, selection, options);
    if (cursor !== undefined) onInsert?.(cursor);
    await uploadSlots(draftKey, files.map((file, index) => ({ key: added[index]!.key, input: inputs[index]!, encode: () => dataUrl(file) })), threadId);
  })());
}
/** Pastes what a copy in another composer (or this one) carried. Over the attachment limit the text still lands, with the images as their names. */
export function pasteComposerClipboard(draftKey: string, payload: ComposerClipboardPayload, threadId: string | undefined, selection: TextSelection, onInsert?: (cursor: number) => void): Promise<void> {
  return trackAttachmentWork(draftKey, (async () => {
    // Rich clipboard references (quotes/files as well as images) use the same native paste transaction.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    const draft = readDraft(draftKey);
    let plan = planComposerPaste(payload, draft, selection, () => crypto.randomUUID(), true, () => takePictureNumber(draftKey));
    const error = plan.uploads.length ? getProviderAttachmentLimitError([...existingTypes(draftKey), ...plan.uploads.map(({ input }) => ({ ...input, type: input.type ?? "image" }))]) : undefined;
    if (error) plan = planComposerPaste(payload, draft, selection, () => crypto.randomUUID(), false);
    // Like a typed paste, the insertion takes focus so the textarea's own undo history records it.
    updateDraft(draftKey, (current) => ({ ...current, text: plan.text, contexts: plan.contexts, attachments: [...(current.attachments ?? []).map((file) => ({ ...(plan.present.find((entry) => entry.key === file.key) ? { ...file, ...draftFields(plan.present.find((entry) => entry.key === file.key)!) } : file), ...(file.key === plan.replaced ? { aside: true } : {}) })), ...plan.attachments] }), "take-focus");
    forgetReplaced(draftKey);
    onInsert?.(plan.cursor);
    await uploadSlots(draftKey, plan.uploads.map(({ key, input, dataUrl: source }) => ({ key, input, encode: async () => source })), threadId);
    if (error) throw new Error(error);
  })());
}
