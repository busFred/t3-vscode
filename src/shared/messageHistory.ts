import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { ComposerContextId, type OrchestrationMessageContext, type ResponseContextRecord, type ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { answeredCardOfMessage } from "@t3tools/shared/agentText";
import { indexOfStandaloneTerminalLabel, legacyReviewCommentSpans } from "@t3tools/shared/composerContextLegacy";
import { ATTACHMENT_ONLY_BOOTSTRAP_PROMPT, collectComposerContextReferences, formatComposerContextReference, machineFileCopyIds, replaceComposerContextReferences, toKindScopedComposerContextId } from "@t3tools/shared/composerContextReferences";
import { collectComposerInlineTokens, restoreTrailingTokenSpace } from "@t3tools/shared/composerInlineTokens";
import { trimMessageText } from "@t3tools/shared/model";
import { stripRenderedAssistantQuotes } from "./assistantQuoteText.js";
import type { TranscriptItem } from "./bridge.js";
import { assistantQuoteLabel, fileReferenceLink, freeFileToken, syncAssistantQuoteLabels, type ComposerContext, type FileReference } from "./composerContext.js";
import type { MachineFileRecord } from "./machineFiles.js";
import { collectAssistantCitations } from "./messageCitations.js";
import { sentFileReferences, splitMessageReferences } from "./messageReferences.js";
import { fileReferenceOccurrences } from "./references.js";

/** A sent message as the message box can hold it. */
export interface RecalledMessage { readonly text: string; readonly contexts: ReadonlyArray<ComposerContext> }
export interface SentMessage extends RecalledMessage { readonly id: string }
/** Which one stands in the box. It is known again when an earlier page changed the list. */
export interface HistoryPosition { readonly id: string; readonly text: string }

const ULTRATHINK = "Ultrathink:\n", PLAN = "PLEASE IMPLEMENT THIS PLAN:\n", FILE_LINK = /\[@((?:[^[\]\\]|\\.)*)\]\((file:[^\s()]*)\)/g;
const LEGACY_TAGS = ["terminal_context", "element_context", "preview_annotation"] as const;
const trimmedEnd = (text: string, end: number): number => { while (end > 0 && /\s/.test(text[end - 1]!)) end -= 1; return end; };

/**
 * What T3 Code's own message box appended before 0.1.8: blocks of context at the end. Ported from T3 Code `recallableComposerPrompt`
 * (apps/web/src/components/chat/composerPromptHistory.ts, 0.1.18), which leaves a block the user wrote before them.
 */
function withoutLegacyContext(text: string): string {
  const reviews = legacyReviewCommentSpans(text), headers: string[] = []; let end = text.length;
  for (;;) {
    const review = reviews.at(-1);
    if (review && review.end >= end) { reviews.pop(); if (review.end === end) end = trimmedEnd(text, review.start); continue; }
    const tag = LEGACY_TAGS.find((tag) => text.endsWith(`\n</${tag}>`, end)); if (!tag) break;
    const open = `<${tag}>\n`, close = `\n</${tag}>`, closeAt = end - close.length, previous = closeAt > 0 ? text.lastIndexOf(close, closeAt - 1) : -1;
    const lineBreak = previous < 0 && text.startsWith(open) ? -1 : text.indexOf(`\n${open}`, Math.max(previous, 0)), start = lineBreak + 1;
    if (lineBreak < 0 && !(previous < 0 && text.startsWith(open)) || start + open.length > closeAt) break;
    const body = text.slice(start + open.length, closeAt), named = Array.from(body.matchAll(/^- (.+):$/gm), (match) => match[1]!);
    if (tag === "preview_annotation" ? /^<preview_annotation>\s*$/m.test(body) && !/^(?:Id|Page|Comment|Targets): /m.test(body) : !named.length) break;
    if (tag === "terminal_context") headers.push(...named);
    end = trimmedEnd(text, start);
  }
  let result = text.slice(0, end);
  for (const header of headers) {
    const match = /^(.+?) lines? (\d+(?:-\d+)?)$/.exec(header); if (!match) continue;
    const label = `@${match[1]!.trim().toLowerCase().replace(/\s+/g, "-")}:${match[2]}`, at = indexOfStandaloneTerminalLabel(result, label); if (at < 0) continue;
    const after = result[at + label.length] === " ";
    result = result.slice(0, !after && result[at - 1] === " " ? at - 1 : at) + result.slice(at + label.length + (after ? 1 : 0));
  }
  return result;
}

/** The inverse of `formatComposerMessage`: sending the result again gives the same text. As in T3 Code, files, pictures and replies do not come back, but for those whose id is `kept`. With those it was never sent: the user's own text, which stays as it is, with the space behind a last label that sending or saving cut off: the next word would undo the label. */
export function recallMessage(id: string, sent: string, records: ReadonlyArray<unknown> = [], kept?: ReadonlySet<string>): RecalledMessage {
  const text = kept ? sent : trimMessageText(sent), files = sentFileReferences(text), found: Array<{ readonly start: number; readonly context: ComposerContext }> = [];
  let body = stripRenderedAssistantQuotes(splitMessageReferences(text).text);
  if (!kept) { body = trimMessageText(body); if (body.startsWith(ULTRATHINK)) body = body.slice(ULTRATHINK.length); body = withoutLegacyContext(body); }
  const edits: Array<{ start: number; end: number; text: string }> = [];
  collectAssistantCitations(body).forEach(({ start, end, citation }, index) => {
    const contextId = toKindScopedComposerContextId("assistant-quote", `${id}_${index}`); found.push({ start, context: { type: "assistant", contextId, citation } });
    edits.push({ start, end, text: formatComposerContextReference({ kind: "assistant-quote", contextId, label: assistantQuoteLabel(citation, index + 1) }) });
  });
  const known: FileReference[] = [], met = new Map<string, FileReference[]>();
  for (const match of body.matchAll(FILE_LINK)) {
    // Two texts of one place in a file have the same link: the first stands for the first text below the message, and so on.
    const label = match[1]!.replace(/\\(.)/g, "$1"), before = met.get(match[0]) ?? [], file = files.filter((file) => fileReferenceLink(file) === match[0])[before.length] ?? before.at(-1) ?? { type: "file" as const, uri: match[2]!, path: label, label };
    if (fileReferenceLink(file) !== match[0]) continue;
    // Another file can have the same name. The text it had when it was marked must not go.
    if (!before.includes(file)) { const context = { ...file, inlineText: freeFileToken(file, known, body) }; known.push(context); met.set(match[0], [...before, context]); found.push({ start: match.index, context }); }
    edits.push({ start: match.index, end: match.index + match[0].length, text: met.get(match[0])!.at(-1)!.inlineText! });
  }
  for (const reference of collectComposerContextReferences(body)) {
    const record = (records as ReadonlyArray<{ readonly kind: string; readonly contextId: string }>).find(({ kind, contextId }) => kind === reference.kind && contextId === reference.contextId);
    if (kept?.has(reference.contextId)) {
      if (record?.kind === "response" && !found.some(({ context }) => context.type === "response")) found.push({ start: reference.start, context: { type: "response", record: record as ResponseContextRecord } });
      continue;
    }
    if (record?.kind === "thread" || record?.kind === "environment" && "file" in record) {
      if (!found.some(({ context }) => "record" in context && context.record.contextId === record.contextId)) found.push({ start: reference.start, context: record.kind === "thread" ? { type: "thread", record: record as ThreadContextRecord } : { type: "environment", record: record as MachineFileRecord } });
      continue;
    }
    // A label with nothing behind it would only say that it is gone.
    const { start, end } = reference, after = body[end] === " ";
    edits.push({ start: !after && body[start - 1] === " " ? start - 1 : start, end: after ? end + 1 : end, text: "" });
  }
  for (const edit of edits.sort((a, b) => b.start - a.start)) body = body.slice(0, edit.start) + edit.text + body.slice(edit.end);
  if (!kept) body = trimMessageText(body); if (!kept && (body === ATTACHMENT_ONLY_BOOTSTRAP_PROMPT || body.startsWith(PLAN))) return { text: "", contexts: [] };
  // In this order the formatter writes what it puts below the text.
  const contexts = found.sort((a, b) => a.start - b.start).map(({ context }) => context);
  body = syncAssistantQuoteLabels(body, contexts)?.text ?? body;
  const labels = (value: string) => [...collectComposerInlineTokens(value), ...fileReferenceOccurrences(value, contexts).filter(({ end }) => /\s/.test(value[end] ?? ""))];
  return { text: restoreTrailingTokenSpace(body, labels), contexts };
}
/** A file of a saved message, and the id its label in the text has. */
export interface KeptFile { readonly attachment: ChatAttachment; readonly contextId: string }
/**
 * A message that was saved for later, whole: its files and its reply come back too. Null when it holds what only T3 Code's own message box can, such as
 * terminal text or a comment on a page. `unreachable` are the files of other machines that cannot be copied again now: the copy the message has stands for them.
 */
export function reopenMessage(id: string, sent: { readonly text: string; readonly context?: OrchestrationMessageContext | undefined; readonly attachments: ReadonlyArray<ChatAttachment> }, unreachable: ReadonlySet<string> = new Set()): (RecalledMessage & { readonly files: ReadonlyArray<KeptFile> }) | null {
  const records = sent.context?.records ?? [], byId = new Map<string, typeof records[number]>(records.map((record) => [record.contextId, record]));
  const holds = (record: typeof records[number]) => record.kind === "image" || record.kind === "file" || record.kind === "thread" || record.kind === "response" || record.kind === "environment" && "file" in record;
  if (collectComposerContextReferences(sent.text).some(({ contextId }) => { const record = byId.get(contextId); return record && !holds(record); })) return null;
  const copies = machineFileCopyIds(records.filter(({ contextId }) => !unreachable.has(contextId)));
  const files = sent.attachments.filter((attachment) => !copies.has(attachment.id)).map((attachment): KeptFile => ({ attachment,
    contextId: records.find((record) => "attachmentId" in record && record.attachmentId === attachment.id)?.contextId ?? `${attachment.type === "image" ? "image" : "file"}_${attachment.id}` }));
  const label = ({ attachment, contextId }: KeptFile) => formatComposerContextReference({ kind: attachment.type === "image" ? "image" : "file", contextId: ComposerContextId.make(contextId), label: attachment.name });
  const text = !unreachable.size ? sent.text : replaceComposerContextReferences(sent.text, (reference) => {
    const record = unreachable.has(reference.contextId) ? byId.get(reference.contextId) : undefined, copy = record?.kind === "environment" && "file" in record ? files.find(({ contextId }) => contextId === record.file?.copy?.contextId) : undefined;
    return copy ? label(copy) : reference.source;
  });
  const recalled = recallMessage(id, text, records, new Set([...files.map(({ contextId }) => contextId), ...records.flatMap(({ kind, contextId }) => kind === "response" ? [contextId as string] : [])]));
  const named = new Set<string>(collectComposerContextReferences(recalled.text).map(({ contextId }) => contextId)), loose = files.filter(({ contextId }) => !named.has(contextId)).map(label).join(" ");
  return { text: [recalled.text, loose].filter(Boolean).join(/\s$/.test(recalled.text) ? "" : " "), contexts: recalled.contexts, files };
}
/** What the user wrote in this chat, oldest first. Messages of agents, tasks and guests are not theirs; of an answered question only their words are. */
export function sentMessages(rows: ReadonlyArray<TranscriptItem>): ReadonlyArray<SentMessage> {
  const sent: SentMessage[] = [];
  for (const { item, fromOther, key } of rows) {
    if (item.type !== "user_message" || fromOther) continue;
    const card = answeredCardOfMessage({ id: item.messageId, text: item.text });
    const recalled = recallMessage(item.messageId, card ? card.questions.map(({ words }) => words).filter(Boolean).join("\n\n") : item.text, item.context?.records);
    if (!recalled.text) continue;
    if (sent.at(-1)?.text === recalled.text) sent.pop();
    sent.push({ id: key, ...recalled });
  }
  return sent;
}
/** One press of a key. Null where it has nothing to do: at the oldest, and in a text that is not one of these any more. Below the newest is the empty box. */
export function stepHistory(sent: ReadonlyArray<SentMessage>, position: HistoryPosition | null, text: string, back: boolean): SentMessage | "empty" | null {
  let at = -1;
  if (position?.text === text) { at = sent.findIndex(({ id }) => id === position.id); if (at < 0) at = sent.findLastIndex((entry) => entry.text === text); }
  if (at < 0 && (!back || text)) return null;
  const next = back ? (at < 0 ? sent.length : at) - 1 : at + 1;
  return sent[next] ?? (back ? null : "empty");
}
