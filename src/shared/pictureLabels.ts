/**
 * The rule for all of this: what the user typed or marked never changes and never goes. Only a label that matches a picture of the draft is
 * a label; everything else is text.
 *
 * In the message box a picture stands as `[Image 2: words]`; its wire form, a Markdown link with an id, is made when it is sent.
 * On the clipboard it is the characters it is. The number names the picture for as long as the draft lives, so undo, redo, cut and paste and equal words all find it.
 * A label whose words the picture never had was edited by hand: it is ordinary text then.
 */
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { ASSISTANT_CITATION_MAX_COMMENT_LENGTH } from "@t3tools/contracts/assistantCitations";
import { collectComposerContextReferences, collectNamedContextReferences, formatComposerContextReference, isInsideMarkdownCode, replaceComposerContextReferences, sanitizeComposerContextLabel, sanitizeInlineContextLabel } from "@t3tools/shared/composerContextReferences";
import { assistantCitationCommentText } from "@t3tools/shared/assistantCitations";
import type { DraftPictureMove } from "@t3tools/client-runtime/composer-editor/draft-pictures";
import type { DraftAttachment } from "./composerAttachments.js";
import type { ComposerContext } from "./composerContext.js";
import { assistantCitationsToPlainText, collectAssistantCitations, withAssistantCitationComment } from "./messageCitations.js";
import { escapeBars, inTableRow, unescapeBars } from "./tableText.js";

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
export const fitsLabel = (words: string): boolean => words !== "" && sanitizeInlineContextLabel(words, "image") === words;
export const cleanWords = (words: string): string => words.trim() ? sanitizeInlineContextLabel(words, "image") : "";
/** The words a picture has from its file's name. They are ours, not the user's. */
export const namedWords = (name: string): string => UNNAMED.test(name) ? "" : cleanWords(name);
/** The number travels in the id, so a sent picture keeps it. */
export const pictureId = (number: number): string => `image_${number}_${crypto.randomUUID()}`;
export const pictureNumber = (contextId: string | undefined): number | undefined => { const number = /^image_(\d{1,3})_/.exec(contextId ?? "")?.[1]; return number === undefined ? undefined : Number(number); };

/** What only the draft knows about a file. An upload's answer, or an older copy of the file, must not take it away. */
export const draftFields = ({ contextId, number, words, given, aside, pastedText }: DraftAttachment) => ({ ...(pastedText ? { pastedText } : {}), ...(contextId ? { contextId } : {}), ...(number === undefined ? {} : { number }), ...(words ? { words } : {}), ...(given ? { given } : {}), ...(aside ? { aside } : {}) });

export interface PictureLabel { readonly start: number; readonly end: number; readonly file: DraftAttachment; readonly words: string }
export function pictureLabels(text: string, attachments: ReadonlyArray<DraftAttachment> = []): PictureLabel[] {
  if (!text.includes("[Image ")) return [];
  return [...text.matchAll(LABEL)].flatMap((match) => {
    const written = match[2] ?? "", words = unescapeBars(written), file = attachments.find((entry) => entry.number === Number(match[1]) && entry.words?.includes(words));
    return file && !isInsideMarkdownCode(text, match.index + 1) ? [{ start: match.index, end: match.index + match[0].length, file, words }] : [];
  });
}
const lastly = (all: ReadonlyArray<string> | undefined, words: string) => [...(all ?? []).filter((entry) => entry !== words), words].slice(-KEPT_WORDS);
/** `given`: the words are the user's. Once they were, they stay so. */
export const withWords = (file: DraftAttachment, words: string, given = false): DraftAttachment => ({ ...file, words: lastly(file.words, words), ...(given && words ? { given: lastly(file.given, words) } : {}) });
export interface LabelName { readonly key: string; readonly words: string; /** What this edit had there before this key. */ readonly over?: string }
/** A label of the message box holds these words now, by typing in it or by an undo that is older than what the picture remembers. What a key typed over was never said, so it is not kept, unless another label says it. */
export const withNames = (text: string, attachments: ReadonlyArray<DraftAttachment>, names: ReadonlyArray<LabelName>): ReadonlyArray<DraftAttachment> => names.reduce((files, { key, words, over }) => files.map((file) => {
  if (file.key !== key || over === undefined && file.words?.includes(words)) return file;
  const next = withWords(file, words, words !== namedWords(file.name)); if (over === undefined || over === words || text.includes(pictureLabel(file.number!, over))) return next;
  const { given, ...rest } = next, kept = given?.filter((entry) => entry !== over); return { ...rest, words: next.words!.filter((entry) => entry !== over), ...(kept?.length ? { given: kept } : {}) };
}), attachments);
export const isGiven = (file: DraftAttachment, words: string): boolean => file.given?.includes(words) ?? false;
/** The words a label has now; without a label, the last ones. */
export const presentWords = (file: DraftAttachment, labels: ReadonlyArray<PictureLabel>): string => labels.find((label) => label.file.key === file.key)?.words ?? file.words?.at(-1) ?? "";
/** Which of these pictures of a message are meant by what is typed after `@`: by number, description or file name, the one with exactly that number first. */
export function matchPictures(text: string, attachments: ReadonlyArray<DraftAttachment>, query: string): ReadonlyArray<{ readonly file: DraftAttachment; readonly words: string }> {
  const sought = query.trim().toLowerCase(), labels = pictureLabels(text, attachments);
  return attachments.filter((file) => isPicture(file) && file.number !== undefined && !file.error).map((file) => ({ file, words: presentWords(file, labels) }))
    .filter(({ file, words }) => `picture ${file.number} ${words} ${file.name}`.toLowerCase().includes(sought))
    .sort((a, b) => Number(String(b.file.number) === sought) - Number(String(a.file.number) === sought) || a.file.number! - b.file.number!);
}
/** Pictures that others took the place of, beyond the last few. An undo that far back shows their labels as text. */
export function forgottenPictures(text: string, attachments: ReadonlyArray<DraftAttachment>): ReadonlyArray<DraftAttachment> {
  const live = new Set(liveAttachments(text, attachments)); const waiting = attachments.filter((file) => !live.has(file));
  return waiting.slice(0, Math.max(0, waiting.length - Math.max(0, Math.min(KEPT_ASIDE, MAX_DRAFT_FILES - live.size))));
}
export const nextPictureNumber = (attachments: ReadonlyArray<DraftAttachment> = [], used = 0): number => Math.max(used, ...attachments.map(({ number }) => number ?? 0)) + 1;
/** Without those set aside, unless an undo brought their label back. */
export function liveAttachments(text: string, attachments: ReadonlyArray<DraftAttachment> = []): ReadonlyArray<DraftAttachment> {
  if (!attachments.some(({ aside }) => aside)) return attachments;
  const shown = inText(text, attachments);
  return attachments.filter((file) => !file.aside || shown.has(file.key));
}
/** The files whose label the text has. */
export function inText(text: string, attachments: ReadonlyArray<DraftAttachment>): ReadonlySet<string> {
  const ids = new Set<string>(collectComposerContextReferences(text).map(({ contextId }) => contextId));
  return new Set([...pictureLabels(text, attachments).map(({ file }) => file.key), ...attachments.flatMap(({ key, contextId }) => contextId && ids.has(contextId) ? [key] : [])]);
}
/** A file is part of the message by its label. One whose label went out of the text waits aside, as an undo can bring it back. `pictures`: false when the message box says itself which of those went. */
export function asideWithLabel(attachments: ReadonlyArray<DraftAttachment>, before: string, after: string, pictures = true): ReadonlyArray<DraftAttachment> {
  const had = inText(before, attachments), has = inText(after, attachments), goes = (file: DraftAttachment) => !file.aside && had.has(file.key) && !has.has(file.key) && (pictures || !isPicture(file));
  return attachments.some(goes) ? attachments.map((file) => goes(file) ? { ...file, aside: true } : file) : attachments;
}

/** The user's choice: whether a picture goes with its label, and one without a label when everything is cut or deleted. */
export interface CutTakes { readonly named: boolean; readonly unnamed: boolean }
/** The pictures of the message that no label in the text names. */
export const unnamedPictures = (text: string, attachments: ReadonlyArray<DraftAttachment> = []): ReadonlyArray<string> => { const named = inText(text, attachments); return attachments.filter((file) => isPicture(file) && !file.aside && !named.has(file.key)).map(({ key }) => key); };
/**
 * Which pictures leave with an edit of the user's, or stay for good though they were only there by their label. This goes into the undo step
 * of that edit. An undo or redo moves just what its step says and never looks at labels: one put on a picture that was there before, and
 * taken back, leaves the picture.
 */
export function picturesMovedBy({ before, after, everything }: { readonly before: string; readonly after: string; /** All was marked, as with Ctrl+A. */ readonly everything: boolean }, attachments: ReadonlyArray<DraftAttachment>, takes: CutTakes): ReadonlyArray<DraftPictureMove> {
  const has = inText(after, attachments), lost = [...inText(before, attachments)].filter((key) => !has.has(key)).flatMap((key) => attachments.find((file) => file.key === key && isPicture(file)) ?? []);
  const leaving = [...takes.named ? lost.filter(({ aside }) => !aside).map(({ key }) => key) : [], ...takes.unnamed && everything && after === "" ? unnamedPictures(before, attachments) : []], staying = takes.named ? [] : lost.filter(({ aside }) => aside).map(({ key }) => key);
  return [...leaving.length ? [{ pictureIds: leaving, joins: false }] : [], ...staying.length ? [{ pictureIds: staying, joins: true }] : []];
}
export const withMoves = (attachments: ReadonlyArray<DraftAttachment>, moves: ReadonlyArray<DraftPictureMove>): ReadonlyArray<DraftAttachment> => moves.reduce((files, { pictureIds, joins }) => files.map((file) => {
  if (!pictureIds.includes(file.key) || joins !== !!file.aside) return file;
  const { aside: _, ...rest } = file; return joins ? rest : { ...rest, aside: true };
}), attachments);
/** The same for a change that did not come from the message box: what joined and left it, to be one step there with its text. */
export function movesBetween(before: ReadonlyArray<DraftAttachment> = [], after: ReadonlyArray<DraftAttachment> = []): ReadonlyArray<DraftPictureMove> {
  if (before === after) return [];
  const was = new Map(before.map((file) => [file.key, !file.aside])), pictures = after.filter(isPicture), keys = (files: ReadonlyArray<DraftAttachment>) => files.map(({ key }) => key);
  const joined = keys(pictures.filter((file) => !file.aside && !was.get(file.key))), left = keys(pictures.filter((file) => file.aside && was.get(file.key)));
  return [...left.length ? [{ pictureIds: left, joins: false }] : [], ...joined.length ? [{ pictureIds: joined, joins: true }] : []];
}

/** The text with each label as the reference that is sent. */
export function toWireText(text: string, attachments: ReadonlyArray<DraftAttachment> = [], sentAs: (file: DraftAttachment) => DraftAttachment = (file) => file): string {
  let result = "", at = 0;
  for (const { start, end, file: own, words } of pictureLabels(text, attachments)) {
    const file = sentAs(own); if (!file.contextId) continue;
    const link = formatComposerContextReference({ kind: "image", contextId: ComposerContextId.make(file.contextId), label: words || NO_WORDS });
    result += text.slice(at, start) + (words.includes("|") && inTableRow(text, start) ? escapeBars(link) : link); at = end;
  }
  return result + text.slice(at);
}
const pictureLink = (contextId: string, label: string): string => formatComposerContextReference({ kind: "image", contextId: ComposerContextId.make(contextId), label });
/** The comment on a quote keeps the links of the pictures it names. `next` is the new id of one, or null for a picture that is gone: its words stay. */
export const renamePictures = <Context extends ComposerContext>(contexts: ReadonlyArray<Context>, next: (contextId: string) => string | null): ReadonlyArray<Context> => contexts.map((context) => {
  if (context.type !== "assistant" || !context.citation.comment?.includes("](t3-context:")) return context;
  const comment = replaceComposerContextReferences(context.citation.comment, (reference) => { if (reference.kind !== "image") return reference.source; const id = next(reference.contextId); return id === null ? reference.label : pictureLink(id, reference.label); });
  return comment === context.citation.comment || comment.length > ASSISTANT_CITATION_MAX_COMMENT_LENGTH ? context : { ...context, citation: withAssistantCitationComment(context.citation, comment) };
});
/** A comment for a plain text field, with its pictures as the message box names them. `restore` gives the links back, with the words they have by then. */
export function editableComment(comment: string, attachments: ReadonlyArray<DraftAttachment> = []): { readonly text: string; readonly restore: (edited: string) => string } {
  const ids = new Map<number, string>(), text = replaceComposerContextReferences(comment, ({ kind, contextId, label, source }) => {
    const number = kind === "image" ? attachments.find((file) => file.contextId === contextId)?.number : undefined; if (number === undefined) return kind === "image" ? label : source;
    ids.set(number, contextId); return pictureLabel(number, label === NO_WORDS ? "" : label);
  });
  return { text, restore: (edited) => edited.replace(LABEL, (label, number: string, words: string = "") => { const id = ids.get(Number(number)); return id ? pictureLink(id, cleanWords(words) || NO_WORDS) : label; }) };
}
/** The pictures that a message names, in the order in which the agent reads their labels and the comments on its quotes. */
function namedPictures(text: string, attachments: ReadonlyArray<DraftAttachment>, contexts: ReadonlyArray<ComposerContext>): ReadonlyArray<DraftAttachment> {
  const byId = (id: string) => attachments.find((file) => file.contextId === id && isPicture(file)), inComment = (comment = "") => collectComposerContextReferences(comment).map(({ contextId }) => byId(contextId));
  const named = collectNamedContextReferences(text).map((reference) => ({ start: reference.start, files: reference.kind === "image" ? [byId(reference.contextId)]
    : contexts.flatMap((context) => context.type === "assistant" && context.contextId === reference.contextId ? inComment(context.citation.comment) : []) }));
  const all = [...pictureLabels(text, attachments).map(({ start, file }) => ({ start, files: [file] })), ...named].sort((a, b) => a.start - b.start).flatMap(({ files }) => files);
  return [...new Set(all.filter((file) => file !== undefined))];
}
/** What is sent: pictures are numbered 1, 2, … as the text names them, and those only in the strip after them. The draft keeps its own numbers. */
export function toSentMessage(text: string, attachments: ReadonlyArray<DraftAttachment>, contexts: ReadonlyArray<ComposerContext> = []): { readonly text: string; readonly attachments: ReadonlyArray<DraftAttachment>; readonly contexts: ReadonlyArray<ComposerContext> } {
  const named = namedPictures(text, attachments, contexts), pictures = [...named, ...attachments.filter((file) => file.number !== undefined && !named.includes(file))];
  const sent = new Map(pictures.map((file, index) => [file.key, { ...file, number: index + 1, ...(file.contextId ? { contextId: file.contextId.replace(/^image_\d{1,3}_/, `image_${index + 1}_`) } : {}) }]));
  return { text: toWireText(text, attachments, (file) => sent.get(file.key) ?? file), attachments: [...sent.values(), ...attachments.filter(({ key }) => !sent.has(key))],
    contexts: renamePictures(contexts, (id) => { const file = attachments.find(({ contextId }) => contextId === id); return (file && sent.get(file.key)?.contextId) ?? null; }) };
}
/** The text once a picture is gone: words the user gave it stay as text; its file's name goes with it. */
export const withoutPicture = (text: string, file: DraftAttachment): string => pictureLabels(text, [file]).reverse().reduce((rest, { start, end, words }) => rest.slice(0, start) + (!isGiven(file, words) ? "" : words.includes("|") && inTableRow(rest, start) ? escapeBars(words) : words) + rest.slice(end), text);
/** A draft from an earlier version: its pictures get numbers and their labels. */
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
    // A comment on a quote keeps its links: it is not in the text.
  }, false);
  // One that only stands in the strip has a number too, for a label put there later.
  for (const file of files) if (isPicture(file) && file.number === undefined) update(file.key, (entry) => withWords({ ...entry, number: pictureNumber(entry.contextId) ?? nextPictureNumber(files, used) }, namedWords(file.name)));
  return { text: short, attachments: files };
}
/** Numbers of the pictures a sent text names, by id: their labels', else their order. */
export interface SentPicture { readonly number: number; /** Of its first label. */ readonly words: string; /** Of all its labels. */ readonly labels: ReadonlyArray<string> }
export function sentPictures(text: string): ReadonlyMap<string, SentPicture> {
  const pictures = new Map<string, SentPicture>();
  for (const { kind, contextId, label } of collectComposerContextReferences(text)) if (kind === "image") {
    const known = pictures.get(contextId); pictures.set(contextId, { ...known ?? { number: pictureNumber(contextId) ?? pictures.size + 1, words: label }, labels: [...new Set([...known?.labels ?? [], label])] });
  }
  return pictures;
}
/** The same by attachment: a sent message's records say which file each id is. */
export function sentPicturesByFile(text: string, context: unknown): ReadonlyMap<string, SentPicture> {
  const pictures = sentPictures(text), records = (context as { records?: ReadonlyArray<{ contextId?: string; attachmentId?: string }> } | undefined)?.records;
  if (!pictures.size || !Array.isArray(records)) return new Map();
  return new Map(records.flatMap((record) => { const picture = pictures.get(record.contextId ?? ""); return picture && record.attachmentId ? [[record.attachmentId, picture] as const] : []; }));
}
/** A sent message that was edited: its pictures numbered anew in the order of the text, in the links and in the records the agent reads. */
export function renumberSent<Context extends { readonly records: ReadonlyArray<{ readonly kind: string; readonly contextId: string }> }>(text: string, context: Context): { readonly text: string; readonly context: Context } {
  const images = context.records.filter(({ kind }) => kind === "image"), known = new Map(images.map((record) => [record.contextId, record]));
  const named = [...new Set(collectNamedContextReferences(text).flatMap(({ kind, contextId }) => kind === "image" && known.has(contextId) ? [contextId as string] : []))];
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
  return assistantCitationsToPlainText(replaceComposerContextReferences(text, (reference) => { const picture = pictures.get(reference.contextId); return picture ? pictureLabel(picture.number, reference.label) : reference.label; }));
}
/** A picture's words are searched with the picture, not in the text, where a button shows them; other links by their label. */
export const searchablePictureText = (text: string): string => replaceComposerContextReferences(text, (reference) => reference.kind === "image" ? "" : reference.label);
/** The same for a text field: `restore` puts the links back where their labels still stand. Equal labels are taken in their order. */
export function editableText(source: string): { readonly text: string; readonly restore: (edited: string) => string } {
  const pictures = sentPictures(source), tokens: Array<{ label: string; source: string }> = [];
  const parts = [...collectComposerContextReferences(source).map(({ start, end, contextId, label }) => { const picture = pictures.get(contextId); return { start, end, label: picture ? pictureLabel(picture.number, label) : `[${label}]` }; }),
    ...collectAssistantCitations(source).map(({ start, end, citation }) => ({ start, end, label: `[❝ ${sanitizeComposerContextLabel((assistantCitationCommentText(citation.comment ?? "") || citation.text).slice(0, 60), "assistant-quote")}]` }))].sort((a, b) => a.start - b.start);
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
