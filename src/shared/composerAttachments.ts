import { ComposerContextId, type OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { isProviderSendTurnSupportedImageMimeType, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES, PROVIDER_SEND_TURN_MAX_FILE_BYTES, type ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { mediaMimeType } from "@t3tools/shared/mediaPreview";
import { collectComposerContextReferences, formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { collectAssistantCitations } from "./messageCitations.js";
import { afterMarked, isGiven, isPicture, namedWords, pictureLabel, pictureLabels, picturePlace, withWords } from "./pictureLabels.js";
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
  /** Another picture took its place. It is only there while an undo shows its label. */
  readonly aside?: boolean;
}
export interface AttachmentReference { readonly contextId: string; readonly attachmentId: string }
export interface TextSelection { readonly start: number; readonly end: number }
export interface AttachmentInsertionOptions { readonly useSelectedTextAsImageDescription?: boolean }
/** The selection with every picture label it touches whole, and a cursor inside one behind it. */
export function aroundLabels(draft: { readonly text: string; readonly attachments?: ReadonlyArray<DraftAttachment> | undefined }, { start, end }: TextSelection): TextSelection {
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
 * Puts files into the text: new ones, and pictures copied in T3. `picturePlace` says where; without a picture among them they go after what is
 * marked. `present` are the draft's own files, `spaces` what stands before, between and after the new ones.
 */
export function insertAttachmentReferences(text: string, attachments: ReadonlyArray<DraftAttachment>, selection: TextSelection, options: AttachmentInsertionOptions = {}, present: ReadonlyArray<DraftAttachment> = [], spaces?: ReadonlyArray<string>) {
  const start = Math.max(0, Math.min(text.length, selection.start)), marked = { start, end: Math.max(start, Math.min(text.length, selection.end)) };
  const lastWords = (file: DraftAttachment) => file.words?.at(-1) ?? namedWords(file.name), first = attachments.find(isPicture);
  const place = first ? picturePlace(text, marked, present, !!options.useSelectedTextAsImageDescription && !isGiven(first, lastWords(first))) : afterMarked(text, marked, present);
  const files = new Map<string, DraftAttachment>();
  const references = attachments.map((file) => {
    if (!isPicture(file)) { files.set(file.key, file); return formatComposerContextReference({ kind: "file", contextId: ComposerContextId.make(file.contextId!), label: file.name }); }
    const taken = file === first ? place.words : undefined, words = taken ?? lastWords(file), earlier = files.get(file.key);
    // Of a new picture only what its label says here is a name of it.
    const { words: _words, given: _given, ...fresh } = file, known = earlier ?? present.find((own) => own.key === file.key);
    files.set(file.key, withWords({ ...fresh, ...(known?.words ? { words: known.words } : {}), ...(known?.given ? { given: known.given } : {}) }, words, taken !== undefined || isGiven(file, words)));
    return file.number === undefined ? formatComposerContextReference({ kind: "image", contextId: ComposerContextId.make(file.contextId!), label: words || file.name }) : pictureLabel(file.number, words);
  });
  const inserted = place.gap + (spaces?.[0] ?? "") + references.map((reference, index) => reference + (spaces ? spaces[index + 1] : index < references.length - 1 ? " " : "")).join("");
  const replaced = place.replaced && !files.has(place.replaced.key) ? { replaced: place.replaced.key } : {};
  return { text: text.slice(0, place.start) + inserted + text.slice(place.end), cursor: place.start + inserted.length, files: [...files.values()], ...replaced };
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
