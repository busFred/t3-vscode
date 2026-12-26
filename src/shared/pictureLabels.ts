/**
 * In the message box a picture stands as `[Image 2: words]`; its wire form, a Markdown link with an id, is made when it is sent, copied or
 * shown elsewhere. The number names the picture for as long as the draft lives, so undo, redo, cut and paste and equal words all find it.
 * A label whose words the picture never had was edited by hand: it is ordinary text then.
 */
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { collectComposerContextReferences, formatComposerContextReference, isInsideMarkdownCode, replaceComposerContextReferences, sanitizeComposerContextLabel } from "@t3tools/shared/composerContextReferences";
import type { DraftAttachment } from "./composerAttachments.js";
import { assistantCitationsToPlainText, collectAssistantCitations } from "./messageCitations.js";

const LABEL = /\[Image (\d{1,3})(?:: ([^[\]\n]+))?\]/g, KEPT_WORDS = 20;
/** What a file is called when nobody named it: a clipboard's `image.png`, or a long id. */
const UNNAMED = /^(?:image\.\w+|\{?[0-9a-f]{8}[0-9a-f_-]{8,}\}?\.\w+)$/i;
export const isPicture = (file: Pick<DraftAttachment, "mimeType">): boolean => file.mimeType.startsWith("image/");
export const pictureLabel = (number: number, words: string): string => words ? `[Image ${number}: ${words}]` : `[Image ${number}]`;
export const cleanWords = (words: string): string => words.trim() ? sanitizeComposerContextLabel(words, "image") : "";
export const namedWords = (name: string): string => UNNAMED.test(name) ? "" : cleanWords(name);
/** The number travels in the id, so a sent picture keeps it. */
export const pictureId = (number: number): string => `image_${number}_${crypto.randomUUID()}`;
export const pictureNumber = (contextId: string | undefined): number | undefined => { const number = /^image_(\d{1,3})_/.exec(contextId ?? "")?.[1]; return number === undefined ? undefined : Number(number); };

/** What only the draft knows about a file. An upload's answer, or an older copy of the file, must not take it away. */
export const draftFields = ({ contextId, number, words, aside }: DraftAttachment) => ({ ...(contextId ? { contextId } : {}), ...(number === undefined ? {} : { number }), ...(words ? { words } : {}), ...(aside ? { aside } : {}) });

export interface PictureLabel { readonly start: number; readonly end: number; readonly file: DraftAttachment; readonly words: string }
/** Anything of a label's shape, for edits that must not land inside one. */
export const labelShapes = (text: string): ReadonlyArray<{ readonly start: number; readonly end: number }> => text.includes("[Image ") ? [...text.matchAll(LABEL)].map((match) => ({ start: match.index, end: match.index + match[0].length })) : [];
export function pictureLabels(text: string, attachments: ReadonlyArray<DraftAttachment> = []): PictureLabel[] {
  if (!text.includes("[Image ")) return [];
  return [...text.matchAll(LABEL)].flatMap((match) => {
    const words = match[2] ?? "", file = attachments.find((entry) => entry.number === Number(match[1]) && entry.words?.includes(words));
    return file && !isInsideMarkdownCode(text, match.index + 1) ? [{ start: match.index, end: match.index + match[0].length, file, words }] : [];
  });
}
export const withWords = (file: DraftAttachment, words: string): DraftAttachment => ({ ...file, words: [...(file.words ?? []).filter((entry) => entry !== words), words].slice(-KEPT_WORDS) });
export const nextPictureNumber = (attachments: ReadonlyArray<DraftAttachment> = [], used = 0): number => Math.max(used, ...attachments.map(({ number }) => number ?? 0)) + 1;
/** Without the pictures that another one took the place of, unless an undo brought their label back. */
export function liveAttachments(text: string, attachments: ReadonlyArray<DraftAttachment> = []): ReadonlyArray<DraftAttachment> {
  if (!attachments.some(({ aside }) => aside)) return attachments;
  const shown = new Set(pictureLabels(text, attachments).map(({ file }) => file.key));
  return attachments.filter((file) => !file.aside || shown.has(file.key));
}

/** The text with each label as the reference that is sent. */
export function toWireText(text: string, attachments: ReadonlyArray<DraftAttachment> = [], sentAs: (file: DraftAttachment) => DraftAttachment = (file) => file): string {
  let result = "", at = 0;
  for (const { start, end, file: own, words } of pictureLabels(text, attachments)) {
    const file = sentAs(own); if (!file.contextId) continue;
    result += text.slice(at, start) + formatComposerContextReference({ kind: "image", contextId: ComposerContextId.make(file.contextId), label: words || `Picture ${file.number}` }); at = end;
  }
  return result + text.slice(at);
}
/** What is sent: pictures are numbered 1, 2, … as the text names them, and those only in the strip after them. The draft keeps its own numbers. */
export function toSentMessage(text: string, attachments: ReadonlyArray<DraftAttachment>): { readonly text: string; readonly attachments: ReadonlyArray<DraftAttachment> } {
  const named = [...new Set(pictureLabels(text, attachments).map(({ file }) => file))], pictures = [...named, ...attachments.filter((file) => file.number !== undefined && !named.includes(file))];
  const sent = new Map(pictures.map((file, index) => [file.key, { ...file, number: index + 1, ...(file.contextId ? { contextId: file.contextId.replace(/^image_\d{1,3}_/, `image_${index + 1}_`) } : {}) }]));
  return { text: toWireText(text, attachments, (file) => sent.get(file.key) ?? file), attachments: [...sent.values(), ...attachments.filter(({ key }) => !sent.has(key))] };
}
/** The text once a picture is gone: words the user gave it stay as text; its file's name goes with it. */
export const withoutPicture = (text: string, file: DraftAttachment): string => pictureLabels(text, [file]).reverse().reduce((rest, { start, end, words }) => rest.slice(0, start) + (words === namedWords(file.name) ? "" : words) + rest.slice(end), text);
/** A draft from an earlier version, or a pasted part of one: its pictures get numbers and their labels. */
export function toShortText(text: string, attachments: ReadonlyArray<DraftAttachment> = [], used = 0): { readonly text: string; readonly attachments: ReadonlyArray<DraftAttachment> } {
  let files = attachments;
  const update = (key: string, change: (file: DraftAttachment) => DraftAttachment) => { files = files.map((file) => file.key === key ? change(file) : file); };
  const short = replaceComposerContextReferences(text, (reference) => {
    const file = reference.kind === "image" ? files.find((entry) => entry.contextId === reference.contextId) : undefined;
    // Its picture was not kept: the words are the user's.
    if (!file) return reference.kind === "image" ? shownWords(reference.label) : reference.source;
    const words = shownWords(reference.label, file.name), number = file.number ?? pictureNumber(file.contextId) ?? nextPictureNumber(files, used);
    update(file.key, (entry) => withWords({ ...entry, number }, words));
    return pictureLabel(number, words);
  });
  // One that only stands in the strip has a number too, for a label put there later.
  for (const file of files) if (isPicture(file) && file.number === undefined) update(file.key, (entry) => withWords({ ...entry, number: pictureNumber(entry.contextId) ?? nextPictureNumber(files, used) }, namedWords(file.name)));
  return { text: short, attachments: files };
}
/** The words of a sent picture; none for one that only has the name it was made with. */
export const shownWords = (label: string, name = ""): string => /^Picture \d{1,3}$|^image$/.test(label) || UNNAMED.test(label) && (!name || label === name) ? "" : label;

/** Numbers of the pictures a sent text names, by id: their labels', else their order. */
export function sentPictures(text: string): ReadonlyMap<string, { readonly number: number; readonly words: string }> {
  const pictures = new Map<string, { number: number; words: string }>();
  for (const { kind, contextId, label } of collectComposerContextReferences(text)) if (kind === "image" && !pictures.has(contextId)) pictures.set(contextId, { number: pictureNumber(contextId) ?? pictures.size + 1, words: shownWords(label) });
  return pictures;
}
/** The same by attachment: a sent message's records say which file each id is. */
export function sentPicturesByFile(text: string, context: unknown): ReadonlyMap<string, { readonly number: number; readonly words: string }> {
  const pictures = sentPictures(text), records = (context as { records?: ReadonlyArray<{ contextId?: string; attachmentId?: string }> } | undefined)?.records;
  if (!pictures.size || !Array.isArray(records)) return new Map();
  return new Map(records.flatMap((record) => { const picture = pictures.get(record.contextId ?? ""); return picture && record.attachmentId ? [[record.attachmentId, picture] as const] : []; }));
}
/** A sent message to read outside its row, such as the queue and the overview: labels, never links. */
export function readableText(text: string): string {
  if (!text.includes("](t3-c")) return text;
  const pictures = sentPictures(text);
  return assistantCitationsToPlainText(replaceComposerContextReferences(text, (reference) => { const picture = pictures.get(reference.contextId); return picture ? pictureLabel(picture.number, picture.words) : reference.label; }));
}
/** A picture's words are searched with the picture, not in the text, where a button shows them; other links by their label. */
export const searchablePictureText = (text: string): string => replaceComposerContextReferences(text, (reference) => reference.kind === "image" ? "" : reference.label);
/** The same for a text field: `restore` puts the links back where their labels still stand. Equal labels are taken in their order. */
export function editableText(source: string): { readonly text: string; readonly restore: (edited: string) => string } {
  const pictures = sentPictures(source), tokens: Array<{ label: string; source: string }> = [];
  const parts = [...collectComposerContextReferences(source).map(({ start, end, contextId, label }) => { const picture = pictures.get(contextId); return { start, end, label: picture ? pictureLabel(picture.number, picture.words) : `[${label}]` }; }),
    ...collectAssistantCitations(source).map(({ start, end, citation }) => ({ start, end, label: `[❝ ${sanitizeComposerContextLabel((citation.comment || citation.text).slice(0, 60), "assistant-quote")}]` }))].sort((a, b) => a.start - b.start);
  let text = "", at = 0;
  for (const part of parts) { text += source.slice(at, part.start) + part.label; tokens.push({ label: part.label, source: source.slice(part.start, part.end) }); at = part.end; }
  return { text: text + source.slice(at), restore: (edited) => {
    const left = [...tokens]; let result = "", from = 0;
    for (;;) {
      const next = left.map((token, index) => ({ token, index, at: edited.indexOf(token.label, from) })).filter((entry) => entry.at >= 0).sort((a, b) => a.at - b.at || a.index - b.index)[0];
      if (!next) return result + edited.slice(from);
      result += edited.slice(from, next.at) + next.token.source; from = next.at + next.token.label.length;
      // A picture named twice keeps its label for both; other labels stand for one link each.
      if (!left.some((token, index) => index !== next.index && token.label === next.token.label) && next.token.label.startsWith("[Image ")) continue;
      left.splice(next.index, 1);
    }
  } };
}
