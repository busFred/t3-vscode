import { pastedSecretReferenceFiles } from "@t3tools/client-runtime/secret-request";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import type { DraftAttachment, TextSelection } from "./composerAttachments.js";
import type { ComposerContext, FileReference } from "./composerContext.js";
import { collectAssistantCitations } from "./messageCitations.js";
import { fitsLabel, isGiven, pictureLabels } from "./pictureLabels.js";

export function fileReferenceOccurrences(text: string, contexts: ReadonlyArray<ComposerContext>) {
  const protectedRanges = [...collectComposerContextReferences(text), ...collectAssistantCitations(text)];
  const matches: Array<{ start: number; end: number; context: FileReference }> = [];
  // Longest token first: whole-file references end at a `.`, so `@.env` would otherwise claim `@.env.local`.
  for (const context of [...contexts].sort((a, b) => (b.type === "file" && b.inlineText ? b.inlineText.length : 0) - (a.type === "file" && a.inlineText ? a.inlineText.length : 0))) {
    if (context.type !== "file" || !context.inlineText) continue;
    for (let start = text.indexOf(context.inlineText); start >= 0; start = text.indexOf(context.inlineText, start + context.inlineText.length)) {
      const end = start + context.inlineText.length;
      if (/[\p{L}\p{N}_:/\\-]/u.test(text[end] ?? "") || protectedRanges.some(range => start < range.end && end > range.start) || matches.some(range => start < range.end && end > range.start)) continue;
      matches.push({ start, end, context });
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}
/**
 * Everything in a draft's text that stands for something else and works only whole. The one list of them: quotes, replies, side chats and
 * attached files; citations; pictures; files from the editor; mentions, local file links and skills; saved keys.
 */
export function references(text: string, contexts: ReadonlyArray<ComposerContext>, attachments: ReadonlyArray<DraftAttachment> = []): ReadonlyArray<{ readonly start: number; readonly end: number }> {
  return [...collectComposerContextReferences(text), ...collectAssistantCitations(text), ...pictureLabels(text, attachments), ...fileReferenceOccurrences(text, contexts), ...collectComposerInlineTokens(text), ...pastedSecretReferenceFiles(text)];
}
/** Behind what is marked, or behind the label the end is in, with a space where it would touch the marked text. */
export function afterMarked(text: string, selection: TextSelection, present: ReadonlyArray<DraftAttachment> = [], contexts: ReadonlyArray<ComposerContext> = []): PicturePlace {
  const end = Math.max(selection.start, selection.end), whole = references(text, contexts, present);
  const at = whole.find((entry) => entry.start < end && end < entry.end)?.end ?? end;
  return { start: at, end: at, gap: end > selection.start && !/\s$/.test(text.slice(0, at)) ? " " : "" };
}
export interface PicturePlace extends TextSelection { readonly gap: string; readonly words?: string; readonly replaced?: DraftAttachment }
/**
 * Where a picture goes: in the place of the one marked label, whose words it takes if they are the user's; in the place of marked words without
 * a reference, as its description; else after what is marked.
 */
export function picturePlace(text: string, selection: TextSelection, present: ReadonlyArray<DraftAttachment> = [], contexts: ReadonlyArray<ComposerContext> = [], describes = true): PicturePlace {
  const marked = text.slice(selection.start, selection.end), trimmed = marked.trim(), start = selection.start + marked.indexOf(trimmed), end = start + trimmed.length;
  const label = trimmed ? pictureLabels(text, present).find((entry) => entry.start === start && entry.end === end) : undefined;
  if (label) return { start, end, gap: "", replaced: label.file, ...(isGiven(label.file, label.words) ? { words: label.words } : {}) };
  // Next to a reference is too near as well: what follows it says where it ends.
  if (describes && fitsLabel(trimmed) && !references(text, contexts, present).some((entry) => entry.start <= end && start <= entry.end)) return { start, end, gap: "", words: trimmed };
  return afterMarked(text, selection, present, contexts);
}
