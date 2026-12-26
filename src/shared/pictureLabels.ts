/**
 * The rule for all of this: what the user typed or marked never changes and never goes. Only a label that matches a picture of the draft is
 * a label; everything else is text.
 *
 * In the message box a picture stands as `[Image 2: words]`; its wire form, a Markdown link with an id, is made when it is sent, copied or
 * shown elsewhere. The number names the picture for as long as the draft lives, so undo, redo, cut and paste and equal words all find it.
 * A label whose words the picture never had was edited by hand: it is ordinary text then.
 */
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { collectComposerContextReferences, formatComposerContextReference, isInsideMarkdownCode, replaceComposerContextReferences, sanitizeComposerContextLabel } from "@t3tools/shared/composerContextReferences";
import type { DraftAttachment, TextSelection } from "./composerAttachments.js";
import { assistantCitationsToPlainText, collectAssistantCitations } from "./messageCitations.js";

const LABEL = /\[Image (\d{1,3})(?:: ([^[\]\n]+))?\]/g, KEPT_WORDS = 20, KEPT_ASIDE = 10;
/** A saved draft with more files than this is refused. */
export const MAX_DRAFT_FILES = 100;
/** What a picture without words is called when it is sent. */
const NO_WORDS = "Picture";
/** What a file is called when nobody named it: a clipboard's `image.png`, or a long id. */
const UNNAMED = /^(?:image\.\w+|\{?[0-9a-f]{8}[0-9a-f_-]{8,}\}?\.\w+)$/i;
export const isPicture = (file: Pick<DraftAttachment, "mimeType">): boolean => file.mimeType.startsWith("image/");
export const pictureLabel = (number: number, words: string): string => words ? `[Image ${number}: ${words}]` : `[Image ${number}]`;
/** Words that a label can hold exactly as they are: one short line without brackets or backslashes. Others stay in the text. */
export const fitsLabel = (words: string): boolean => words !== "" && sanitizeComposerContextLabel(words, "image") === words;
export const cleanWords = (words: string): string => words.trim() ? sanitizeComposerContextLabel(words, "image") : "";
/** The words a picture has from its file's name. They are ours, not the user's. */
export const namedWords = (name: string): string => UNNAMED.test(name) ? "" : cleanWords(name);
/** The number travels in the id, so a sent picture keeps it. */
export const pictureId = (number: number): string => `image_${number}_${crypto.randomUUID()}`;
export const pictureNumber = (contextId: string | undefined): number | undefined => { const number = /^image_(\d{1,3})_/.exec(contextId ?? "")?.[1]; return number === undefined ? undefined : Number(number); };

/** What only the draft knows about a file. An upload's answer, or an older copy of the file, must not take it away. */
export const draftFields = ({ contextId, number, words, given, aside }: DraftAttachment) => ({ ...(contextId ? { contextId } : {}), ...(number === undefined ? {} : { number }), ...(words ? { words } : {}), ...(given ? { given } : {}), ...(aside ? { aside } : {}) });

export interface PictureLabel { readonly start: number; readonly end: number; readonly file: DraftAttachment; readonly words: string }
export function pictureLabels(text: string, attachments: ReadonlyArray<DraftAttachment> = []): PictureLabel[] {
  if (!text.includes("[Image ")) return [];
  return [...text.matchAll(LABEL)].flatMap((match) => {
    const words = match[2] ?? "", file = attachments.find((entry) => entry.number === Number(match[1]) && entry.words?.includes(words));
    return file && !isInsideMarkdownCode(text, match.index + 1) ? [{ start: match.index, end: match.index + match[0].length, file, words }] : [];
  });
}
const lastly = (all: ReadonlyArray<string> | undefined, words: string) => [...(all ?? []).filter((entry) => entry !== words), words].slice(-KEPT_WORDS);
/** `given`: the words are the user's. Once they were, they stay so. */
export const withWords = (file: DraftAttachment, words: string, given = false): DraftAttachment => ({ ...file, words: lastly(file.words, words), ...(given && words ? { given: lastly(file.given, words) } : {}) });
export const isGiven = (file: DraftAttachment, words: string): boolean => file.given?.includes(words) ?? false;
/** The words a label has now; without a label, the last ones. */
export const presentWords = (file: DraftAttachment, labels: ReadonlyArray<PictureLabel>): string => labels.find((label) => label.file.key === file.key)?.words ?? file.words?.at(-1) ?? "";
/** Pictures that others took the place of, beyond the last few. An undo that far back shows their labels as text. */
export function forgottenPictures(text: string, attachments: ReadonlyArray<DraftAttachment>): ReadonlyArray<DraftAttachment> {
  const live = new Set(liveAttachments(text, attachments)); const waiting = attachments.filter((file) => !live.has(file));
  return waiting.slice(0, Math.max(0, waiting.length - Math.max(0, Math.min(KEPT_ASIDE, MAX_DRAFT_FILES - live.size))));
}
/** Behind what is marked, or behind the label the end is in, with a space where it would touch the marked text. */
export function afterMarked(text: string, selection: TextSelection, present: ReadonlyArray<DraftAttachment> = []): PicturePlace {
  const end = Math.max(selection.start, selection.end), whole = [...collectComposerContextReferences(text), ...collectAssistantCitations(text), ...pictureLabels(text, present)];
  const at = whole.find((entry) => entry.start < end && end < entry.end)?.end ?? end;
  return { start: at, end: at, gap: end > selection.start && !/\s$/.test(text.slice(0, at)) ? " " : "" };
}
export interface PicturePlace extends TextSelection { readonly gap: string; readonly words?: string; readonly replaced?: DraftAttachment }
/**
 * Where a picture goes: in the place of the one marked label, whose words it takes if they are the user's; in the place of marked words, as its
 * description; else after what is marked. `describes`: the picture has no words of the user's yet.
 */
export function picturePlace(text: string, selection: TextSelection, present: ReadonlyArray<DraftAttachment> = [], describes = true): PicturePlace {
  const marked = text.slice(selection.start, selection.end), trimmed = marked.trim(), start = selection.start + marked.indexOf(trimmed), end = start + trimmed.length;
  const labels = pictureLabels(text, present), label = trimmed ? labels.find((entry) => entry.start === start && entry.end === end) : undefined;
  if (label) return { start, end, gap: "", replaced: label.file, ...(isGiven(label.file, label.words) ? { words: label.words } : {}) };
  const whole = [...collectComposerContextReferences(text), ...collectAssistantCitations(text), ...labels];
  if (describes && fitsLabel(trimmed) && !whole.some((entry) => entry.start < end && start < entry.end)) return { start, end, gap: "", words: trimmed };
  return afterMarked(text, selection, present);
}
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
    result += text.slice(at, start) + formatComposerContextReference({ kind: "image", contextId: ComposerContextId.make(file.contextId), label: words || NO_WORDS }); at = end;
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
export const withoutPicture = (text: string, file: DraftAttachment): string => pictureLabels(text, [file]).reverse().reduce((rest, { start, end, words }) => rest.slice(0, start) + (isGiven(file, words) ? words : "") + rest.slice(end), text);
/** A draft from an earlier version, or a pasted part of one: its pictures get numbers and their labels. */
export function toShortText(text: string, attachments: ReadonlyArray<DraftAttachment> = [], used = 0): { readonly text: string; readonly attachments: ReadonlyArray<DraftAttachment> } {
  let files = attachments;
  const update = (key: string, change: (file: DraftAttachment) => DraftAttachment) => { files = files.map((file) => file.key === key ? change(file) : file); };
  const short = replaceComposerContextReferences(text, (reference) => {
    const file = reference.kind === "image" ? files.find((entry) => entry.contextId === reference.contextId) : undefined;
    // Its picture was not kept: the words stay.
    if (!file) return reference.kind === "image" ? reference.label : reference.source;
    // Ours are only the file's name, and what we send for a picture without words.
    const none = reference.label === NO_WORDS && !!file.words?.includes(""), given = isGiven(file, reference.label) || reference.label !== file.name && !none, words = given ? reference.label : none ? "" : namedWords(file.name), number = file.number ?? pictureNumber(file.contextId) ?? nextPictureNumber(files, used);
    update(file.key, (entry) => withWords({ ...entry, number }, words, given));
    return pictureLabel(number, words);
  });
  // One that only stands in the strip has a number too, for a label put there later.
  for (const file of files) if (isPicture(file) && file.number === undefined) update(file.key, (entry) => withWords({ ...entry, number: pictureNumber(entry.contextId) ?? nextPictureNumber(files, used) }, namedWords(file.name)));
  return { text: short, attachments: files };
}
/** Numbers of the pictures a sent text names, by id: their labels', else their order. */
export function sentPictures(text: string): ReadonlyMap<string, { readonly number: number; readonly words: string }> {
  const pictures = new Map<string, { number: number; words: string }>();
  for (const { kind, contextId, label } of collectComposerContextReferences(text)) if (kind === "image" && !pictures.has(contextId)) pictures.set(contextId, { number: pictureNumber(contextId) ?? pictures.size + 1, words: label });
  return pictures;
}
/** The same by attachment: a sent message's records say which file each id is. */
export function sentPicturesByFile(text: string, context: unknown): ReadonlyMap<string, { readonly number: number; readonly words: string }> {
  const pictures = sentPictures(text), records = (context as { records?: ReadonlyArray<{ contextId?: string; attachmentId?: string }> } | undefined)?.records;
  if (!pictures.size || !Array.isArray(records)) return new Map();
  return new Map(records.flatMap((record) => { const picture = pictures.get(record.contextId ?? ""); return picture && record.attachmentId ? [[record.attachmentId, picture] as const] : []; }));
}
/** A sent message that was edited: its pictures numbered anew in the order of the text, in the links and in the records the agent reads. */
export function renumberSent<Context extends { readonly records: ReadonlyArray<{ readonly kind: string; readonly contextId: string }> }>(text: string, context: Context): { readonly text: string; readonly context: Context } {
  const images = context.records.filter(({ kind }) => kind === "image"), known = new Map(images.map((record) => [record.contextId, record]));
  const named = [...new Set(collectComposerContextReferences(text).flatMap(({ kind, contextId }) => kind === "image" && known.has(contextId) ? [contextId as string] : []))];
  const order = [...named, ...[...known.keys()].filter((id) => !named.includes(id))];
  const next = new Map(order.map((id, index) => [id, id.replace(/^image_\d{1,3}_/, `image_${index + 1}_`)]));
  if (new Set(next.values()).size !== order.length) return { text, context };
  return { text: replaceComposerContextReferences(text, (reference) => reference.kind === "image" && next.has(reference.contextId) ? formatComposerContextReference({ kind: "image", contextId: ComposerContextId.make(next.get(reference.contextId)!), label: reference.label }) : reference.source),
    context: { ...context, records: [...order.map((id) => ({ ...known.get(id)!, contextId: next.get(id)! })), ...context.records.filter(({ kind }) => kind !== "image")] } };
}
/** The files of a sent message with its pictures in the order of the records, each at a picture's place. */
export function inPictureOrder<File extends { readonly id: string; readonly type: string }>(files: ReadonlyArray<File>, context: { readonly records: ReadonlyArray<object> }): ReadonlyArray<File> {
  const order = context.records.flatMap((record) => "attachmentId" in record ? [record.attachmentId] : []), place = ({ id }: File) => { const at = order.indexOf(id); return at < 0 ? order.length : at; };
  const pictures = files.filter(({ type }) => type === "image").sort((a, b) => place(a) - place(b)); let next = 0;
  return files.map((file) => file.type === "image" ? pictures[next++]! : file);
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
