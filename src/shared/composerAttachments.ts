import { ComposerContextId, type OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { isProviderSendTurnSupportedImageMimeType, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES, PROVIDER_SEND_TURN_MAX_FILE_BYTES, type ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { mediaMimeType } from "@t3tools/shared/mediaPreview";
import { collectComposerContextReferences, formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { collectAssistantCitations } from "./messageCitations.js";
import { isPicture, labelShapes, namedWords, cleanWords, pictureLabel, pictureLabels, withWords } from "./pictureLabels.js";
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
  /** Another picture took its place. It is only there while an undo shows its label. */
  readonly aside?: boolean;
}
export interface AttachmentReference { readonly contextId: string; readonly attachmentId: string }
export interface TextSelection { readonly start: number; readonly end: number }
export interface AttachmentInsertionOptions { readonly useSelectedTextAsImageDescription?: boolean }
export function insertComposerReferenceText(text: string, referenceText: string, selection: TextSelection) {
  let start = Math.max(0, Math.min(text.length, selection.start));
  let end = Math.max(start, Math.min(text.length, selection.end));
  const existing = [...collectComposerContextReferences(text), ...collectAssistantCitations(text), ...labelShapes(text)];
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
 * Puts new files into the text. The words marked there become the first picture's; a marked label gives its words to the picture that takes
 * its place. `present` are the draft's own files.
 */
export function insertAttachmentReferences(text: string, attachments: ReadonlyArray<DraftAttachment>, selection: TextSelection, options: AttachmentInsertionOptions = {}, present: ReadonlyArray<DraftAttachment> = []) {
  const start = Math.max(0, Math.min(text.length, selection.start));
  const end = Math.max(start, Math.min(text.length, selection.end));
  const marked = text.slice(start, end), trimmed = marked.trim(), at = start + marked.indexOf(trimmed);
  const replaced = trimmed ? pictureLabels(text, present).find((label) => label.start === at && label.end === at + trimmed.length) : undefined;
  // Existing context links remain whole tokens, rather than becoming another image's description.
  const overlapsReference = [...collectComposerContextReferences(text), ...collectAssistantCitations(text), ...labelShapes(text)].some((reference) => reference.start < end && start < reference.end);
  // The old picture's own name was no word of the user's, so it does not stay.
  let words = replaced ? replaced.words === namedWords(replaced.file.name) ? "" : replaced.words : options.useSelectedTextAsImageDescription && !overlapsReference ? cleanWords(trimmed) : "";
  let took = false;
  const named = attachments.map((file) => {
    if (!isPicture(file)) return { file, label: file.name };
    const own = words || namedWords(file.name); words = ""; took = true;
    return { file: file.number === undefined ? file : withWords(file, own), label: file.number === undefined ? own || file.name : pictureLabel(file.number, own) };
  });
  const files = named.map(({ file }) => file);
  const references = named.filter(({ file }) => file.contextId).map(({ file, label }) => isPicture(file) && file.number !== undefined ? label
    : formatComposerContextReference({ kind: isPicture(file) ? "image" : "file", contextId: ComposerContextId.make(file.contextId!), label })).join(" ");
  return { ...insertComposerReferenceText(text, references, selection), files, ...(replaced && took ? { replaced: replaced.file.key } : {}) };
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
    const payload = { version: 1 as const, contextId: reference.contextId, label: kind === "image" ? reference.label : file.name, attachmentId: file.id, name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes };
    records.set(reference.contextId, kind === "image" ? { ...payload, kind: "image" } : { ...payload, kind: "file" });
  }
  return records.size ? { version: 1, records: [...records.values()] } : undefined;
}
const fileTypes: Record<string, string> = { pdf: "application/pdf", json: "application/json", csv: "text/csv", txt: "text/plain", md: "text/markdown", py: "text/x-python", js: "text/javascript", ts: "text/plain", html: "text/html", css: "text/css", zip: "application/zip" };
export function attachmentMimeType(name: string, reported = ""): string {
  return reported.trim().toLowerCase() || mediaMimeType(name) || fileTypes[name.split(".").at(-1)?.toLowerCase() ?? ""] || "application/octet-stream";
}
/** T3's upload limit for a file of this name and type: images have their own, smaller one. */
export function attachmentByteLimit(name: string, mimeType = ""): number {
  return isProviderSendTurnSupportedImageMimeType(attachmentMimeType(name, mimeType)) ? PROVIDER_SEND_TURN_MAX_IMAGE_BYTES : PROVIDER_SEND_TURN_MAX_FILE_BYTES;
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
  return insertComposerReferenceText(text, `${leading}${paths.map(serializeComposerFileLink).join(" ")} `, { start, end: end + (/[ \t]/.test(text[end] ?? "") ? 1 : 0) });
}
export function attachmentUploadInput(name: string, mimeType: string, sizeBytes: number): AttachmentCreateUploadUrlInput {
  const mime = attachmentMimeType(name, mimeType);
  const type = isProviderSendTurnSupportedImageMimeType(mime) ? "image" : "file";
  const max = type === "image" ? PROVIDER_SEND_TURN_MAX_IMAGE_BYTES : PROVIDER_SEND_TURN_MAX_FILE_BYTES;
  if (!name.trim() || name.length > 255 || mime.length > 100 || !Number.isInteger(sizeBytes) || sizeBytes < 1) throw new Error("Choose a nonempty file with a valid name and type.");
  if (sizeBytes > max) throw new Error(`'${name}' exceeds the ${max / 1024 / 1024} MB attachment limit.`);
  return { type, name, mimeType: mime, sizeBytes } as AttachmentCreateUploadUrlInput;
}
