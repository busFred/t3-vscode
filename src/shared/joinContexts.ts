/** Two messages become one. A label means what its own message says, so a label that means two things gets another name first. */
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { formatComposerContextReference, replaceComposerContextReferences, collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { freeFileToken, type ComposerContext, type FileReference } from "./composerContext.js";
import { renamePictures } from "./pictureLabels.js";
import { fileReferenceOccurrences } from "./references.js";
import type { ViewDraft } from "./viewDraft.js";

const stable = (value: unknown): string => JSON.stringify(value, (_key, entry: unknown) => entry && typeof entry === "object" && !Array.isArray(entry) ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a < b ? -1 : 1)) : entry);
/** All that a label stands for. */
function meaning(context: ComposerContext): string {
  if (context.type === "file") return stable([context.uri, context.range ?? null, context.pages ?? null, context.text ?? null]);
  if (context.type === "assistant") return stable(context.citation);
  if (context.type === "environment") return stable([context.record.environmentId, context.record.file.cwd, context.record.file.path]);
  return context.record.contextId;
}
const nameOf = (context: ComposerContext): string | undefined => context.type === "file" ? context.inlineText : context.type === "assistant" ? context.contextId : context.record.contextId;
const named = (context: ComposerContext, name: string): ComposerContext => context.type === "file" ? { ...context, inlineText: name } : context.type === "assistant" ? { ...context, contextId: name }
  : { ...context, record: { ...context.record, contextId: ComposerContextId.make(name) } } as ComposerContext;
const free = (id: string, taken: ReadonlySet<string>): string => { let next = id; for (let number = 2; taken.has(next); number += 1) next = `${id}_${number}`; return next; };

/**
 * `other` as it can stand in one message with `own`: no label of it is also one of `own`, but for what is the very same thing in both and cannot be changed in the message,
 * a file. A quote is always one of its own, as its comment can be changed. Its contexts are all that its text names, so one that both have is the very entry of `own`.
 */
export function besideDraft<D extends ViewDraft>(own: ViewDraft, other: D): D {
  const ids = new Map<string, string>(), tokens = new Map<FileReference, string>(), contexts: ComposerContext[] = [];
  const idsOf = ({ contexts, attachments }: ViewDraft) => [...contexts.flatMap((context) => context.type === "file" ? [] : [nameOf(context) ?? ""]), ...(attachments ?? []).map(({ contextId }) => contextId ?? "")];
  const here = new Set(idsOf(own)), taken = new Set([...here, ...idsOf(other)]);
  const rename = (id: string) => { const next = free(id, taken); taken.add(next); ids.set(id, next); return next; };
  const attachments = other.attachments?.map((file) => {
    if (!file.contextId) return file;
    const same = own.attachments?.find(({ key }) => key === file.key)?.contextId; if (same) ids.set(file.contextId, same);
    const next = same ?? (here.has(file.contextId) ? rename(file.contextId) : file.contextId); return next === file.contextId ? file : { ...file, contextId: next };
  });
  const files = own.contexts.filter((context): context is FileReference => context.type === "file");
  // A comment can name a picture, so it is compared with the names that count here.
  renamePictures(other.contexts, (id) => ids.get(id) ?? id).forEach((context, index) => {
    const name = nameOf(context); if (!name) { contexts.push(context); return; }
    const same = context.type === "assistant" ? undefined : own.contexts.find((known) => known.type === context.type && nameOf(known) && meaning(known) === meaning(context));
    if (same && !contexts.includes(same)) contexts.push(same);
    if (context.type !== "file") { if (same) ids.set(name, nameOf(same)!); else contexts.push(here.has(name) ? named(context, rename(name)) : context); return; }
    const original = other.contexts[index] as FileReference; if (same) { tokens.set(original, nameOf(same)!); return; }
    // Words of the own text that only look like this label must not become one.
    const token = freeFileToken(context, fileReferenceOccurrences(own.text, [context]).length ? [...files, context] : files, own.text); files.push({ ...context, inlineText: token }); tokens.set(original, token); contexts.push(named(context, token));
  });
  // Files first, by where they stand: the ids of the others are not part of any file's label.
  const text = fileReferenceOccurrences(other.text, other.contexts).reverse().reduce((text, { start, end, context }) => text.slice(0, start) + (tokens.get(context) ?? context.inlineText!) + text.slice(end), other.text);
  return { ...other, contexts, ...(attachments ? { attachments } : {}), text: replaceComposerContextReferences(text, (reference) => {
    const id = reference.kind === "image" ? undefined : ids.get(reference.contextId); return id === undefined || id === reference.contextId ? reference.source : formatComposerContextReference({ ...reference, contextId: ComposerContextId.make(id) });
  }) };
}
/**
 * `join` puts two texts together, of which the first stays whole and in front. It sees what each label stands for instead of its name, so what is the same in both is found, and
 * then every label is again the one of its own text. `contexts` are those of both, whose names must differ as after `besideDraft`.
 */
export function joinByMeaning(own: string, other: string, contexts: ReadonlyArray<ComposerContext>, join: (own: string, other: string) => string, /** What `join` adds. */ added = ""): string {
  let code = 0xE000; while (`${own}${other}${added}`.includes(String.fromCharCode(code))) code += 1;
  const mark = String.fromCharCode(code), numbers = new Map<string, number>(), byId = new Map(contexts.flatMap((context) => context.type === "file" || !nameOf(context) ? [] : [[nameOf(context)!, context] as const]));
  const marked = (text: string) => {
    const labels = [...fileReferenceOccurrences(text, contexts), ...collectComposerContextReferences(text).flatMap(({ start, end, contextId }) => { const context = byId.get(contextId); return context ? [{ start, end, context }] : []; })].sort((a, b) => a.start - b.start);
    let result = "", at = 0;
    for (const { start, end, context } of labels) { const what = `${context.type} ${meaning(context)}`; if (!numbers.has(what)) numbers.set(what, numbers.size); result += `${text.slice(at, start)}${mark}${numbers.get(what)}${mark}`; at = end; }
    return { text: result + text.slice(at), labels: labels.map(({ start, end }) => text.slice(start, end)) };
  };
  const first = marked(own), second = marked(other), joined = join(first.text, second.text).split(mark), left = first.labels.length + second.labels.length - (joined.length - 1) / 2;
  // Between the marks: words, a number, words, and so on. What is left out of the other text was at its beginning.
  return joined.map((part, index) => index % 2 === 0 ? part : [...first.labels, ...second.labels.slice(left)][(index - 1) / 2]!).join("");
}
/** One message out of two. What came later is `below`, and its labels make room. */
export const joinDrafts = <D extends ViewDraft>(above: D, below: D): D => { const next = besideDraft(above, below); return { ...below, ...above, text: [above.text, next.text].filter((text) => text.trim()).join("\n\n"), contexts: [...above.contexts, ...next.contexts.filter((context) => !above.contexts.includes(context))] }; };
