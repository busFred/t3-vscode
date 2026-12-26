import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { type AttachmentCreateUploadUrlInput } from "@t3tools/contracts/assets";
import { collectComposerContextReferences, formatComposerContextReference, replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { attachmentUploadInput, insertAttachmentReferences, insertComposerReferenceText, type DraftAttachment, type TextSelection } from "./composerAttachments.js";
import { fileReferenceOccurrences, type ComposerContext, type FileReference } from "./composerContext.js";
import { collectAssistantCitations } from "./messageCitations.js";
import { afterMarked, isGiven, nextPictureNumber, pictureLabel, pictureLabels, toShortText, toWireText, withWords } from "./pictureLabels.js";
import { parseDraftTransfer } from "./viewDraft.js";

/**
 * What a copy from the composer carries. `text/plain` reads well anywhere; `text/html` shows text and images to rich editors and
 * hides the payload in a `data-t3-composer` attribute, because Chromium round-trips HTML intact between webviews while it neither
 * writes nor exposes custom formats to a paste event. Image bytes ride once, in the `<img>` tags, not in the payload.
 */
export interface ComposerClipboardPayload { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext>; readonly attachments: ReadonlyArray<DraftAttachment> }
export interface ComposerClipboard {
  /** The copied range, widened to whole references; a cut removes exactly this. */
  readonly range: TextSelection;
  readonly plain: string;
  readonly html: string;
  /** Set when the selection is one image and nothing else, so it can also be offered as a pasteable file. */
  readonly image?: { readonly dataUrl: string; readonly name: string };
}
export interface ComposerPastePlan {
  readonly text: string;
  readonly cursor: number;
  readonly contexts: ReadonlyArray<ComposerContext>;
  /** The draft's own files; one that was cut and comes back may have learned words. */
  readonly present: ReadonlyArray<DraftAttachment>;
  /** New pending slots, each with a matching entry in `uploads`. */
  readonly attachments: ReadonlyArray<DraftAttachment>;
  /** The picture whose marked label the pasted one took. */
  readonly replaced?: string;
  readonly uploads: ReadonlyArray<{ readonly key: string; readonly input: AttachmentCreateUploadUrlInput; readonly dataUrl: string }>;
}
type ClipboardDraft = { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext>; readonly attachments?: ReadonlyArray<DraftAttachment> };

/** Larger selections fall back to the browser's own paste. */
const MAX_PAYLOAD_TEXT = 200_000;
const IMAGE_DATA_URL = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+)(=*)$/;
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function encode(value: string): string {
  const bytes = new TextEncoder().encode(value); let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}
const decode = (value: string) => new TextDecoder().decode(Uint8Array.from(atob(value), (character) => character.charCodeAt(0)));
/** Decoded size is derived, never trusted from the payload. */
function imageData(dataUrl: string | undefined): { mimeType: string; sizeBytes: number } | undefined {
  const match = dataUrl && IMAGE_DATA_URL.exec(dataUrl); if (!match) return undefined;
  return { mimeType: match[1]!, sizeBytes: Math.floor(match[2]!.length * 3 / 4) - match[3]!.length };
}
const wholeReferences = ({ text, attachments }: ClipboardDraft, selection: TextSelection): TextSelection => {
  let { start, end } = selection;
  for (const reference of [...collectComposerContextReferences(text), ...collectAssistantCitations(text), ...pictureLabels(text, attachments)]) {
    if (reference.start < selection.start && selection.start < reference.end) start = reference.start;
    if (reference.start < selection.end && selection.end < reference.end) end = reference.end;
  }
  return { start, end };
};

/** Undefined when the selection holds no reference, so the browser's own copy stands. */
/** `nonce` is the host's per-session clipboard secret; only a payload carrying it may restore file, quote and reply contexts on paste. */
export function buildComposerClipboard(draft: ClipboardDraft, selection: TextSelection, nonce?: string): ComposerClipboard | undefined {
  if (selection.start >= selection.end) return undefined;
  const range = wholeReferences(draft, { start: Math.max(0, selection.start), end: Math.min(draft.text.length, selection.end) });
  // Other programs read links by their words. T3 gets the text as it is seen, and of a picture what is seen: not what it was called before.
  const seen = draft.text.slice(range.start, range.end), labels = pictureLabels(draft.text, draft.attachments).filter((label) => range.start <= label.start && label.end <= range.end);
  const text = toWireText(seen, draft.attachments), references = collectComposerContextReferences(text), files = fileReferenceOccurrences(text, draft.contexts);
  if (!references.length && !files.length) return undefined;
  const backed = (id: string) => draft.attachments?.find((file) => file.contextId === id && file.mimeType.startsWith("image/") && imageData(file.previewUrl));
  let html = "", at = 0;
  for (const reference of references) {
    const file = reference.kind === "image" ? backed(reference.contextId) : undefined;
    html += `${escapeHtml(text.slice(at, reference.start))}${file ? `<img data-t3-context-id="${escapeHtml(reference.contextId)}" src="${file.previewUrl}" alt="${escapeHtml(reference.label)}">` : escapeHtml(reference.label)}`;
    at = reference.end;
  }
  html = (html + escapeHtml(text.slice(at))).replace(/\n/g, "<br>");
  const ids = new Set<string>(references.map((reference) => reference.contextId));
  const payload = { v: 1, ...(nonce ? { nonce } : {}), text: seen,
    contexts: [...draft.contexts.filter((context) => context.type === "assistant" ? !!context.contextId && ids.has(context.contextId) : (context.type === "response" || context.type === "thread") && ids.has(context.record.contextId)), ...new Set(files.map((match) => match.context))],
    attachments: [...ids].flatMap((id) => { const file = backed(id); return file ? [{ key: file.key, name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes, contextId: id, ...(file.number === undefined ? {} : { number: file.number, words: [...new Set(labels.flatMap((label) => label.file === file ? [label.words] : []))] }) }] : []; }) };
  const only = references.length === 1 && references[0]!.source === text.trim() ? backed(references[0]!.contextId) : undefined;
  return { range, plain: replaceComposerContextReferences(text, (reference) => reference.label),
    html: `<span data-t3-composer="${encode(JSON.stringify(payload))}" style="white-space:pre-wrap">${html}</span>`,
    ...(only && references[0]!.kind === "image" ? { image: { dataUrl: only.previewUrl!, name: only.name } } : {}) };
}

/**
 * Anything from outside is untrusted: it passes the same checks as a draft handed to another tab. Any web page can put this
 * HTML on the clipboard, and file, quote and reply contexts reach the prompt while showing only as a chip, so they are kept only when
 * the payload carries `trustedNonce`; otherwise just the visible text and images are pasted.
 */
export function parseComposerClipboardHtml(html: string, trustedNonce?: string): ComposerClipboardPayload | undefined {
  const encoded = /data-t3-composer="([A-Za-z0-9+/=]+)"/.exec(html)?.[1]; if (!encoded) return undefined;
  try {
    const raw = JSON.parse(decode(encoded)) as { v?: unknown; nonce?: unknown; text?: unknown; contexts?: unknown; attachments?: unknown };
    if (raw.v !== 1 || !Array.isArray(raw.attachments) || typeof raw.text !== "string" || raw.text.length > MAX_PAYLOAD_TEXT) return undefined;
    if (!trustedNonce || raw.nonce !== trustedNonce) raw.contexts = [];
    const previews = new Map<string, string>();
    for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
      const id = /\sdata-t3-context-id="([^"]+)"/.exec(tag)?.[1], source = /\ssrc="(data:image\/[^"]+)"/.exec(tag)?.[1];
      if (id && source && !previews.has(id)) previews.set(id, source);
    }
    const attachments = raw.attachments.map((file: { contextId?: string }) => ({ ...file, ...(file.contextId && previews.has(file.contextId) ? { previewUrl: previews.get(file.contextId)! } : {}) }));
    const draft = parseDraftTransfer({ draftKey: "clipboard", draft: { text: raw.text, contexts: raw.contexts, attachments } }, "clipboard")?.draft;
    return draft && { text: draft.text, contexts: draft.contexts, attachments: draft.attachments ?? [] };
  } catch { return undefined; }
}

/**
 * Lands a payload in a draft, exactly as it was copied; only the pictures' numbers are new. Nothing but pictures and white space goes in as
 * pictures from outside do. With other text it is an ordinary paste, which replaces what is marked.
 *
 * A picture or quote that is still named in the draft gets a second copy with its own id; one that is there unnamed (it was just cut) is taken
 * back instead of uploaded again. What cannot be backed (a file without bytes, or `attach` off) stays as its words.
 */
export function planComposerPaste(payload: ComposerClipboardPayload, draft: ClipboardDraft, selection: TextSelection, newId: () => string, attach = true, nextNumber?: () => number): ComposerPastePlan {
  const present = draft.attachments ?? [], { text: copied, attachments: theirs } = toShortText(payload.text, payload.attachments), labels = pictureLabels(copied, theirs);
  const upload = (file: DraftAttachment) => { const data = imageData(file.previewUrl); try { return data && attachmentUploadInput(file.name, data.mimeType, data.sizeBytes); } catch { return undefined; } };
  const pieces = labels.map((label, index) => copied.slice(labels[index - 1]?.end ?? 0, label.start)); pieces.push(copied.slice(labels.at(-1)?.end ?? 0));
  const only = labels.length > 0 && pieces.every((piece) => !piece.trim()), marked = draft.text.slice(selection.start, selection.end), over = pictureLabels(draft.text, present).find((label) => label.start === selection.start + marked.indexOf(marked.trim()) && draft.text.slice(label.start, label.end) === marked.trim());
  const asPictures = only && labels.every(({ file }) => present.some((own) => own.contextId === file.contextId) || attach && upload(file));
  // What goes away is no longer named.
  const gone = !only ? selection : asPictures && attach && over ? over : { start: 0, end: 0 };
  const used = new Set<string>(collectComposerContextReferences(toWireText(draft.text.slice(0, gone.start) + draft.text.slice(gone.end), present)).map((reference) => reference.contextId));
  const contexts = [...draft.contexts], uploads: Array<ComposerPastePlan["uploads"][number]> = [], added: DraftAttachment[] = [];
  const taken = (id: string) => used.has(id) || contexts.some((context) => context.type === "assistant" && context.contextId === id) || [...present, ...added].some((file) => file.contextId === id);
  // Short ids keep the text readable; a collision falls back to the whole uuid.
  const fresh = (prefix: string) => { const id = newId().replaceAll("-", ""); return taken(`${prefix}_${id.slice(0, 12)}`) ? `${prefix}_${id}` : `${prefix}_${id.slice(0, 12)}`; };
  const pictures = new Map<string, DraftAttachment | undefined>();
  const pictureOf = (file: DraftAttachment): DraftAttachment | undefined => {
    if (pictures.has(file.key)) return pictures.get(file.key);
    const own = present.find((entry) => entry.contextId === file.contextId && !entry.error), input = attach ? upload(file) : undefined;
    let result = own && !used.has(own.contextId!) ? { ...own, number: own.number ?? nextNumber?.() ?? nextPictureNumber(present) } : undefined;
    if (!result && input) {
      const key = newId(), number = nextNumber?.() ?? nextPictureNumber([...present, ...added]);
      result = { key, number, contextId: fresh(`image_${number}`), name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes, previewUrl: file.previewUrl!, pending: true };
      added.push(result); uploads.push({ key, input, dataUrl: file.previewUrl! });
    }
    pictures.set(file.key, result); return result;
  };
  /** The draft knows whose words its own picture has; other words are the user's. */
  const called = labels.map(({ file, words }) => { const own = present.find((entry) => entry.contextId === file.contextId && entry.words?.includes(words)), picture = pictureOf(file); return picture && withWords(picture, words, own ? isGiven(own, words) : true); });
  const merge = (files: ReadonlyArray<DraftAttachment>) => { const all = [...present, ...added].map((file) => files.find(({ key }) => key === file.key) ?? file); return { present: all.slice(0, present.length), attachments: all.slice(present.length) }; };
  if (only && called.every((file) => file !== undefined)) {
    const { files, ...inserted } = insertAttachmentReferences(draft.text, called, selection, { useSelectedTextAsImageDescription: true }, present, pieces);
    return { ...inserted, contexts, uploads, ...merge(files) };
  }
  const links = new Map<string, string | null>();
  const linked = (text: string) => replaceComposerContextReferences(text, (reference) => {
    if (!links.has(reference.contextId)) links.set(reference.contextId, linkOf(reference));
    const id = links.get(reference.contextId)!; return id === null ? reference.source.slice(reference.source.indexOf("[") + 1, reference.source.lastIndexOf("](")) : id === reference.contextId ? reference.source : formatComposerContextReference({ kind: reference.kind, contextId: ComposerContextId.make(id), label: reference.label });
  });
  const linkOf = ({ kind, contextId: id }: ReturnType<typeof collectComposerContextReferences>[number]): string | null => {
    if (kind === "response" || kind === "thread") {
      // A reply's id names its response, so a second copy shares the one record rather than taking a fresh id.
      const same = (item: ComposerContext) => (item.type === "response" || item.type === "thread") && item.type === kind && item.record.contextId === id, context = payload.contexts.find(same);
      if (context && !contexts.some(same)) contexts.push(context); return context ? id : null;
    }
    if (kind === "assistant-quote") {
      const context = payload.contexts.find((item) => item.type === "assistant" && item.contextId === id), existing = draft.contexts.some((item) => item.type === "assistant" && item.contextId === id);
      if (context?.type !== "assistant") return null;
      const result = existing && used.has(id) ? fresh("quote") : id; if (!existing || result !== id) contexts.push({ ...context, contextId: result }); return result;
    }
    // Several links may name one file.
    return present.some((file) => file.contextId === id && !file.error) ? id : null;
  };
  const text = labels.reduce((result, { words }, index) => { const file = called[index]; return `${result}${file ? pictureLabel(file.number!, words) : words || "Picture"}${linked(pieces[index + 1]!)}`; }, linked(pieces[0]!));
  // An `@` token binds to a context by its text, so a token the draft already owns for another file loses its binding rather than hijack that one.
  const sameFile = (a: FileReference, b: FileReference) => a.uri === b.uri && JSON.stringify(a.range) === JSON.stringify(b.range);
  for (const { context } of fileReferenceOccurrences(payload.text, payload.contexts)) {
    const owner = contexts.find((item): item is FileReference => item.type === "file" && item.inlineText === context.inlineText);
    if (!owner) contexts.push(context);
    else if (!sameFile(owner, context)) { const { inlineText: _token, ...chip } = context; contexts.push(chip); }
  }
  const files = new Map<string, DraftAttachment>();
  called.forEach((file, index) => { if (file) files.set(file.key, withWords(files.get(file.key) ?? file, labels[index]!.words, isGiven(file, labels[index]!.words))); });
  const at = only ? afterMarked(draft.text, selection, present) : { ...selection, gap: "" };
  return { ...insertComposerReferenceText(draft.text, at.gap + text, at), contexts, uploads, ...merge([...files.values()]) };
}
