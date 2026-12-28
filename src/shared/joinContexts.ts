/** Two messages become one. A label means what its own message says, so a label that means two things gets another name first. */
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { formatComposerContextReference, replaceComposerContextReferences, collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { freeFileToken, type ComposerContext, type FileReference } from "./composerContext.js";
import { renamePictures } from "./pictureLabels.js";
import { fileReferenceOccurrences } from "./references.js";
import type { ViewDraft } from "./viewDraft.js";

const stable = (value: unknown): string => JSON.stringify(value, (_key, entry: unknown) => entry && typeof entry === "object" && !Array.isArray(entry) ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a < b ? -1 : 1)) : entry);
/** All that a label stands for. Null for one that has no label, which the text cannot mix up. */
function meaning(context: ComposerContext): string | null {
  if (context.type === "file") return context.inlineText ? stable([context.uri, context.range ?? null, context.text ?? null]) : null;
  if (context.type === "assistant") return context.contextId ? stable(context.citation) : null;
  if (context.type === "environment") return stable([context.record.environmentId, context.record.file.cwd, context.record.file.path]);
  return context.record.contextId;
}
const nameOf = (context: ComposerContext): string | undefined => context.type === "file" ? context.inlineText : context.type === "assistant" ? context.contextId : context.record.contextId;
const named = (context: ComposerContext, name: string): ComposerContext => context.type === "file" ? { ...context, inlineText: name } : context.type === "assistant" ? { ...context, contextId: name }
  : { ...context, record: { ...context.record, contextId: ComposerContextId.make(name) } } as ComposerContext;
const free = (id: string, taken: ReadonlySet<string>): string => { let next = id; for (let number = 2; taken.has(next); number += 1) next = `${id}_${number}`; return next; };

/**
 * `other` as it can stand in one message with `own`. What both have is named as in `own` and is left out of the contexts; what only looks the same, as it has the same id or
 * the same label, gets a name of its own.
 */
export function besideDraft<D extends ViewDraft>(own: ViewDraft, other: D): D {
  const ids = new Map<string, string>(), tokens = new Map<FileReference, string>(), contexts: ComposerContext[] = [], met = new Set<ComposerContext>();
  const taken = new Set<string>([own, other].flatMap(({ contexts, attachments }) => [...contexts.flatMap((context) => context.type === "file" ? [] : [nameOf(context) ?? ""]), ...(attachments ?? []).map(({ contextId }) => contextId ?? "")]));
  const here = new Set<string>([...own.contexts.flatMap((context) => context.type === "file" ? [] : [nameOf(context) ?? ""]), ...(own.attachments ?? []).map(({ contextId }) => contextId ?? "")]);
  const rename = (id: string) => { const next = free(id, taken); taken.add(next); ids.set(id, next); return next; };
  const attachments = other.attachments?.map((file) => {
    const same = own.attachments?.find(({ key }) => key === file.key), next = !file.contextId ? undefined : same ? same.contextId : here.has(file.contextId) ? free(file.contextId, taken) : file.contextId;
    if (!next || next === file.contextId) return file;
    taken.add(next); ids.set(file.contextId!, next); return { ...file, contextId: next };
  });
  const files = own.contexts.filter((context): context is FileReference => context.type === "file");
  // A comment can name a picture, so it is compared with the names that count here.
  renamePictures(other.contexts, (id) => ids.get(id) ?? id).forEach((context, index) => {
    const original = other.contexts[index]!, name = nameOf(context), what = meaning(context);
    if (!name || what === null) { contexts.push(context); return; }
    const same = own.contexts.find((known) => known.type === context.type && !met.has(known) && nameOf(known) !== undefined && meaning(known) === what);
    if (same) { met.add(same); if (context.type === "file") tokens.set(original as FileReference, nameOf(same)!); else ids.set(name, nameOf(same)!); return; }
    if (context.type === "file") { const token = freeFileToken(context, files, own.text); files.push({ ...context, inlineText: token }); tokens.set(original as FileReference, token); contexts.push(named(context, token)); }
    else contexts.push(here.has(name) ? named(context, rename(name)) : context);
  });
  const labels = new Map<string, string>(collectComposerContextReferences(own.text).map(({ contextId, label }) => [contextId, label]));
  // Files first, by where they stand: the ids of the others are not part of any file's label.
  const text = fileReferenceOccurrences(other.text, other.contexts).reverse().reduce((text, { start, end, context }) => text.slice(0, start) + (tokens.get(context) ?? context.inlineText!) + text.slice(end), other.text);
  return { ...other, contexts, ...(attachments ? { attachments } : {}), text: replaceComposerContextReferences(text, (reference) => {
    const id = reference.kind === "image" ? undefined : ids.get(reference.contextId); if (id === undefined) return reference.source;
    return formatComposerContextReference({ ...reference, contextId: ComposerContextId.make(id), label: reference.kind === "assistant-quote" && here.has(id) ? labels.get(id) ?? reference.label : reference.label });
  }) };
}
/** One message out of two. What came later is `below`, and its labels make room. */
export const joinDrafts = <D extends ViewDraft>(above: D, below: D): D => { const next = besideDraft(above, below); return { ...below, ...above, text: [above.text, next.text].filter((text) => text.trim()).join("\n\n"), contexts: [...above.contexts, ...next.contexts] }; };
