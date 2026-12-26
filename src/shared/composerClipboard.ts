import { fileReferenceOccurrences } from "./references.js";
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { collectComposerContextReferences, formatComposerContextReference, replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { insertComposerReferenceText, type DraftAttachment, type TextSelection } from "./composerAttachments.js";
import { type ComposerContext, type FileReference } from "./composerContext.js";
import { collectAssistantCitations } from "./messageCitations.js";
import { parseDraftTransfer } from "./viewDraft.js";

/**
 * What a copy from the composer carries when quotes, replies or files are in it; anything else, also the label of a picture, is copied and
 * pasted by the browser as the characters it is. `text/plain` reads well anywhere; `text/html` hides the payload in a `data-t3-composer`
 * attribute, because Chromium round-trips HTML intact between webviews while it neither writes nor exposes custom formats to a paste event.
 */
export interface ComposerClipboardPayload { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext> }
export interface ComposerClipboard {
  /** The copied range, widened to whole references; a cut removes exactly this. */
  readonly range: TextSelection;
  readonly plain: string;
  readonly html: string;
}
export interface ComposerPastePlan { readonly text: string; readonly cursor: number; readonly contexts: ReadonlyArray<ComposerContext> }
type ClipboardDraft = { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext>; readonly attachments?: ReadonlyArray<DraftAttachment> };

/** Larger selections fall back to the browser's own paste. */
const MAX_PAYLOAD_TEXT = 200_000;
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function encode(value: string): string {
  const bytes = new TextEncoder().encode(value); let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}
const decode = (value: string) => new TextDecoder().decode(Uint8Array.from(atob(value), (character) => character.charCodeAt(0)));
type Reference = ReturnType<typeof collectComposerContextReferences>[number];
const wordsOf = ({ source }: Reference) => source.slice(source.indexOf("[") + 1, source.lastIndexOf("]("));
const wholeReferences = (text: string, selection: TextSelection): TextSelection => {
  let { start, end } = selection;
  for (const reference of [...collectComposerContextReferences(text), ...collectAssistantCitations(text)]) {
    if (reference.start < selection.start && selection.start < reference.end) start = reference.start;
    if (reference.start < selection.end && selection.end < reference.end) end = reference.end;
  }
  return { start, end };
};

/**
 * Undefined when the selection holds no quote, reply or file, so the browser's own copy stands. `nonce` is the host's per-session clipboard
 * secret; only a payload carrying it may restore file, quote and reply contexts on paste.
 */
export function buildComposerClipboard(draft: ClipboardDraft, selection: TextSelection, nonce?: string): ComposerClipboard | undefined {
  if (selection.start >= selection.end) return undefined;
  const range = wholeReferences(draft.text, { start: Math.max(0, selection.start), end: Math.min(draft.text.length, selection.end) });
  const text = draft.text.slice(range.start, range.end), references = collectComposerContextReferences(text).filter(({ kind }) => kind !== "image"), files = fileReferenceOccurrences(text, draft.contexts);
  if (!references.length && !files.length) return undefined;
  const plain = replaceComposerContextReferences(text, wordsOf), ids = new Set<string>(references.map((reference) => reference.contextId));
  const payload = { v: 1, ...(nonce ? { nonce } : {}), text,
    contexts: [...draft.contexts.filter((context) => context.type === "assistant" ? !!context.contextId && ids.has(context.contextId) : (context.type === "response" || context.type === "thread") && ids.has(context.record.contextId)), ...new Set(files.map((match) => match.context))] };
  return { range, plain, html: `<span data-t3-composer="${encode(JSON.stringify(payload))}" style="white-space:pre-wrap">${escapeHtml(plain).replace(/\n/g, "<br>")}</span>` };
}

/**
 * Anything from outside is untrusted: it passes the same checks as a draft handed to another tab. Any web page can put this
 * HTML on the clipboard, and file, quote and reply contexts reach the prompt while showing only as a chip, so they are kept only when
 * the payload carries `trustedNonce`; otherwise just the visible text is pasted. Pictures that earlier versions put there are not read.
 */
export function parseComposerClipboardHtml(html: string, trustedNonce?: string): ComposerClipboardPayload | undefined {
  const encoded = /data-t3-composer="([A-Za-z0-9+/=]+)"/.exec(html)?.[1]; if (!encoded) return undefined;
  try {
    const raw = JSON.parse(decode(encoded)) as { v?: unknown; nonce?: unknown; text?: unknown; contexts?: unknown };
    if (raw.v !== 1 || typeof raw.text !== "string" || raw.text.length > MAX_PAYLOAD_TEXT) return undefined;
    const contexts = trustedNonce && raw.nonce === trustedNonce ? raw.contexts : [];
    const draft = parseDraftTransfer({ draftKey: "clipboard", draft: { text: raw.text, contexts } }, "clipboard")?.draft;
    return draft && { text: draft.text, contexts: draft.contexts };
  } catch { return undefined; }
}

/**
 * Lands a payload in a draft, in the place of what is marked. A quote gets a fresh id when its own is still in use there (a second copy needs
 * its own chip). A link without anything behind it here, such as an earlier version's picture, stays as its words.
 */
export function planComposerPaste(payload: ComposerClipboardPayload, draft: ClipboardDraft, selection: TextSelection, newId: () => string): ComposerPastePlan {
  const used = new Set<string>(collectComposerContextReferences(draft.text.slice(0, selection.start) + draft.text.slice(selection.end)).map((reference) => reference.contextId));
  const contexts = [...draft.contexts], links = new Map<string, string | null>();
  const linkOf = ({ kind, contextId: id }: Reference): string | null => {
    if (kind === "response" || kind === "thread") {
      // A reply's id names its response, so a second copy shares the one record rather than taking a fresh id.
      const same = (item: ComposerContext) => (item.type === "response" || item.type === "thread") && item.type === kind && item.record.contextId === id, context = payload.contexts.find(same);
      if (context && !contexts.some(same)) contexts.push(context); return context ? id : null;
    }
    // Several links may name one file.
    if (kind !== "assistant-quote") return kind === "file" && draft.attachments?.some((file) => file.contextId === id && !file.error) ? id : null;
    const context = payload.contexts.find((item) => item.type === "assistant" && item.contextId === id), known = (other: string) => contexts.some((item) => item.type === "assistant" && item.contextId === other);
    if (context?.type !== "assistant") return null;
    if (known(id) && !used.has(id)) return id;
    // Short ids keep the text readable; a collision falls back to the whole uuid.
    const fresh = newId().replaceAll("-", ""), result = !known(id) ? id : known(`quote_${fresh.slice(0, 12)}`) ? `quote_${fresh}` : `quote_${fresh.slice(0, 12)}`;
    contexts.push({ ...context, contextId: result }); return result;
  };
  const pasted = replaceComposerContextReferences(payload.text, (reference) => {
    if (!links.has(reference.contextId)) links.set(reference.contextId, linkOf(reference));
    const id = links.get(reference.contextId)!; return id === null ? wordsOf(reference) : id === reference.contextId ? reference.source : formatComposerContextReference({ kind: reference.kind, contextId: ComposerContextId.make(id), label: reference.label });
  });
  // An `@` token binds to a context by its text, so a token the draft already owns for another file loses its binding rather than hijack that one.
  const sameFile = (a: FileReference, b: FileReference) => a.uri === b.uri && JSON.stringify(a.range) === JSON.stringify(b.range);
  for (const { context } of fileReferenceOccurrences(payload.text, payload.contexts)) {
    const owner = contexts.find((item): item is FileReference => item.type === "file" && item.inlineText === context.inlineText);
    if (!owner) contexts.push(context);
    else if (!sameFile(owner, context)) { const { inlineText: _token, ...chip } = context; contexts.push(chip); }
  }
  return { ...insertComposerReferenceText(draft.text, pasted, selection), contexts };
}
