import { ComposerContextId, type OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { isProviderSendTurnSupportedImageMimeType, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES, PROVIDER_SEND_TURN_MAX_FILE_BYTES, type ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { mediaMimeType } from "@t3tools/shared/mediaPreview";
import { collectComposerContextReferences, formatComposerContextReference, sanitizeComposerContextLabel } from "@t3tools/shared/composerContextReferences";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { collectAssistantCitations } from "./messageCitations.js";
import { isPicture, namedWords, pictureLabel, pictureLabels, withWords } from "./pictureLabels.js";
import { afterMarked, picturePlace } from "./references.js";
import type { ComposerContext } from "./composerContext.js";
import * as Schema from "effect/Schema";

export interface DraftAttachment {
  readonly key: string;
  readonly contextId?: string;
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly previewUrl?: string;
  readonly attachment?: ChatAttachment;
  readonly environmentId?: string;
  readonly pending?: boolean;
  readonly error?: string;
  /** A picture's number in this draft, which its label names it by; it is never given to another one. */
  readonly number?: number;
  /** Every words its label ever had, the present ones last: an undo can bring any of them back. */
  readonly words?: ReadonlyArray<string>;
  /** Those of them that the user gave; the others are the file's name. */
  readonly given?: ReadonlyArray<string>;
  /** Its label was taken out of the text, or another picture took its place. It is only there while an undo shows its label. */
  readonly aside?: boolean;
  /** Text that was pasted and too long for the message. The server gives it to the agent as the text it is. */
  readonly pastedText?: boolean;
}
/** The uploaded file as the message names it. */
export const uploadedAs = (attachment: ChatAttachment, pastedText: boolean | undefined): ChatAttachment => pastedText && attachment.type === "file" ? { ...attachment, source: { _tag: "pasted-text" } } as ChatAttachment : attachment;
/** A picture from the file dialog, before the page made it smaller. */
export interface PickedPicture { readonly name: string; readonly base64: string }
export interface AttachmentReference { readonly contextId: string; readonly attachmentId: string }
export interface TextSelection { readonly start: number; readonly end: number }
export interface AttachmentInsertionOptions { readonly useSelectedTextAsImageDescription?: boolean; readonly pastedText?: boolean; /** What a picture is called without marked text; else its file's name. */ readonly words?: string }
/** The selection with every picture label it touches whole, and a cursor inside one behind it. */
export function aroundLabels(draft: { readonly text: string; readonly attachments?: ReadonlyArray<DraftAttachment> | undefined }, { start, end }: TextSelection): TextSelection {
  // Read before the text got shorter, as when it was sent.
  start = Math.min(start, draft.text.length); end = Math.min(end, draft.text.length);
  for (const label of pictureLabels(draft.text, draft.attachments)) {
    if (start === end) { if (label.start < start && start < label.end) return { start: label.end, end: label.end }; continue; }
    if (label.start < start && start < label.end) start = label.start;
    if (label.start < end && end < label.end) end = label.end;
  }
  return { start, end };
}
export function insertComposerReferenceText(text: string, referenceText: string, selection: TextSelection) {
  let start = Math.max(0, Math.min(text.length, selection.start));
  let end = Math.max(start, Math.min(text.length, selection.end));
  const existing = [...collectComposerContextReferences(text), ...collectAssistantCitations(text)];
  if (start === end) {
    const inside = existing.find((reference) => reference.start < start && start < reference.end);
    if (inside) start = end = inside.end;
  } else {
    for (const reference of existing) {
      if (reference.start < start && start < reference.end) start = reference.start;
      if (reference.start < end && end < reference.end) end = reference.end;
    }
  }
  return { text: text.slice(0, start) + referenceText + text.slice(end), cursor: start + referenceText.length };
}
/**
 * Puts new files into the text. `picturePlace` says where; without a picture among them they go after what is marked. `present` are the draft's
 * own files, `contexts` its quotes, replies and editor references.
 */
export function insertAttachmentReferences(text: string, attachments: ReadonlyArray<DraftAttachment>, selection: TextSelection, options: AttachmentInsertionOptions = {}, present: ReadonlyArray<DraftAttachment> = [], contexts: ReadonlyArray<ComposerContext> = []) {
  const start = Math.max(0, Math.min(text.length, selection.start)), marked = { start, end: Math.max(start, Math.min(text.length, selection.end)) }, first = attachments.find(isPicture);
  const place = first ? picturePlace(text, marked, present, contexts, !!options.useSelectedTextAsImageDescription) : afterMarked(text, marked, present, contexts), references: string[] = [];
  const files = attachments.map((file) => {
    const picture = isPicture(file), taken = file === first ? place.words : undefined, words = picture ? taken ?? options.words ?? namedWords(file.name) : file.name;
    references.push(picture && file.number !== undefined ? pictureLabel(file.number, words) : formatComposerContextReference({ kind: picture ? "image" : "file", contextId: ComposerContextId.make(file.contextId!), label: words || file.name }));
    return picture ? withWords(file, words, taken !== undefined) : file;
  });
  // A label written again stands apart from the word or label before it.
  const gap = place.gap || (options.words !== undefined && /\S$/.test(text.slice(0, place.start)) ? " " : ""), inserted = gap + references.join(" ");
  return { text: text.slice(0, place.start) + inserted + text.slice(place.end), cursor: place.start + inserted.length, files, ...(place.replaced ? { replaced: place.replaced.key } : {}) };
}
/** Bind inline positions to host-owned uploads, rather than trusting filenames from the renderer. */
export function attachmentMessageContext(text: string, attachments: ReadonlyArray<ChatAttachment>, bindings: ReadonlyArray<AttachmentReference>): OrchestrationMessageContext | undefined {
  const byId = new Map<string, ChatAttachment>();
  for (const binding of bindings) {
    const id = Schema.decodeUnknownSync(ComposerContextId)(binding.contextId);
    const file = attachments.find((file) => file.id === binding.attachmentId);
    if (!file || byId.has(id)) throw new Error("Invalid inline attachment reference.");
    byId.set(id, file);
  }
  const records = new Map<string, OrchestrationMessageContext["records"][number]>();
  for (const reference of collectComposerContextReferences(text)) {
    const file = byId.get(reference.contextId);
    if (!file) continue;
    const kind = file.type === "image" ? "image" : "file";
    if (reference.kind !== kind) throw new Error("This inline reference does not match its attachment.");
    const payload = { version: 1 as const, contextId: reference.contextId, /* The whole description stands in the text; a record holds less. */ label: kind === "image" ? sanitizeComposerContextLabel(reference.label, kind) : file.name, attachmentId: file.id, name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes };
    records.set(reference.contextId, kind === "image" ? { ...payload, kind: "image" } : { ...payload, kind: "file" });
  }
  return records.size ? { version: 1, records: [...records.values()] } : undefined;
}
const fileTypes: Record<string, string> = { pdf: "application/pdf", json: "application/json", csv: "text/csv", txt: "text/plain", md: "text/markdown", py: "text/x-python", js: "text/javascript", ts: "text/plain", html: "text/html", css: "text/css", zip: "application/zip" };
export function attachmentMimeType(name: string, reported = ""): string {
  return reported.trim().toLowerCase() || mediaMimeType(name) || fileTypes[name.split(".").at(-1)?.toLowerCase() ?? ""] || "application/octet-stream";
}
/**
 * T3 Code inserts a too-large file's local path instead of failing, but only where the agent can open it:
 * in Full access, on the machine the file is on, and not where a managed policy denies Full access.
 */
export function canInsertLocalFilePaths(input: { readonly runtimeMode: string; readonly fullAccessDenied: boolean; readonly local: boolean }): boolean {
  return input.local && input.runtimeMode === "full-access" && !input.fullAccessDenied;
}
/** Local file links as T3 Code's composer writes them, separated from the text before and after. */
export function insertLocalFilePaths(text: string, paths: ReadonlyArray<string>, selection: TextSelection) {
  const start = Math.max(0, Math.min(text.length, selection.start));
  const end = Math.max(start, Math.min(text.length, selection.end));
  const leading = start > 0 && !/\s/.test(text[start - 1] ?? "") ? " " : "";
  // The links end with a space, so one already following the cursor is taken over rather than doubled.
  return insertComposerReferenceText(text, `${leading}${paths.map(serializeComposerFileLink).join(" ")} `, { start, end: end + (text[end] === " " ? 1 : 0) });
}
export function attachmentUploadInput(name: string, mimeType: string, sizeBytes: number): AttachmentCreateUploadUrlInput {
  const mime = attachmentMimeType(name, mimeType);
  const type = isProviderSendTurnSupportedImageMimeType(mime) ? "image" : "file";
  const max = type === "image" ? PROVIDER_SEND_TURN_MAX_IMAGE_BYTES : PROVIDER_SEND_TURN_MAX_FILE_BYTES;
  if (!name.trim() || name.length > 255 || mime.length > 100 || !Number.isInteger(sizeBytes) || sizeBytes < 1) throw new Error("Choose a nonempty file with a valid name and type.");
  if (sizeBytes > max) throw new Error(`'${name}' exceeds the ${max / 1024 / 1024} MB attachment limit.`);
  return { type, name, mimeType: mime, sizeBytes } as AttachmentCreateUploadUrlInput;
}
