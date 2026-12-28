import * as Schema from "effect/Schema";
import { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { ComposerContextId, ResponseContextRecord, ThreadContextRecord } from "@t3tools/contracts/composerContext";
import type { ComposerContext } from "./composerContext.js";
import { parseMachineFileRecord } from "./machineFiles.js";
import { isObject } from "./bridge.js";
import type { DraftAttachment } from "./composerAttachments.js";
import { MAX_DRAFT_FILES } from "./pictureLabels.js";

export interface ViewDraft {
  readonly text: string; readonly contexts: ReadonlyArray<ComposerContext>; readonly attachments?: ReadonlyArray<DraftAttachment>;
  /** A new conversation's chosen paired machine, kept by the host so a reopened draft returns to it. */
  readonly environmentId?: string;
  /** When it was to go out as a saved draft, before it came back here to be edited. */
  readonly sendAt?: string;
}
export interface DraftTransfer { readonly draftKey: string; readonly draft: ViewDraft; /** It goes above what is written there, instead of replacing it. */ readonly above?: boolean }
/** One message out of two, with its files. */
export const joinDrafts = <D extends ViewDraft>(above: D, below: D): D => ({ ...below, ...above, text: [above.text, below.text].filter((text) => text.trim()).join("\n\n"), contexts: [...above.contexts, ...below.contexts] });
export function parseDraftTransfer(raw: unknown, expectedKey: string, allowPending = false): DraftTransfer | undefined {
  if (!isObject(raw) || raw.draft === undefined) return undefined;
  if (raw.draftKey !== expectedKey) throw new Error("The conversation changed before its draft could be copied. Try opening it again.");
  if (!isObject(raw.draft) || typeof raw.draft.text !== "string" || !Array.isArray(raw.draft.contexts)) throw new Error("Invalid conversation draft.");
  const contexts = raw.draft.contexts.map((context): ComposerContext => {
    if (!isObject(context)) throw new Error("Invalid draft context.");
    // Decoded against the contract, so a draft cannot carry a reply the server would refuse or silently drop.
    if (context.type === "thread") return { type: "thread", record: Schema.decodeUnknownSync(ThreadContextRecord)(context.record) };
    if (context.type === "environment") return { type: "environment", record: parseMachineFileRecord(context.record) };
    if (context.type === "response") return { type: "response", record: Schema.decodeUnknownSync(ResponseContextRecord)(context.record) };
    if (context.type === "assistant") return { type: "assistant", citation: { ...Schema.decodeUnknownSync(AssistantCitation)(context.citation), ...(isObject(context.citation) && context.citation.author === "user" ? { author: "user" as const } : {}) }, ...(context.contextId !== undefined ? { contextId: Schema.decodeUnknownSync(ComposerContextId)(context.contextId) } : {}) };
    const position = (raw: unknown) => isObject(raw) && Number.isInteger(raw.line) && Number(raw.line) > 0 && Number.isInteger(raw.column) && Number(raw.column) > 0;
    // A reference picked from the `@` menu covers a whole file, so it carries neither a range nor a snapshot.
    const range = context.range === undefined ? undefined : isObject(context.range) && position(context.range.start) && position(context.range.end);
    if (context.type !== "file" || ![context.uri, context.path, context.label].every((value) => typeof value === "string") || range === false || context.text !== undefined && (typeof context.text !== "string" || range === undefined)) throw new Error("Invalid file reference in draft.");
    if (context.inlineText !== undefined && (typeof context.inlineText !== "string" || !context.inlineText.startsWith("@") || context.inlineText.length < 2)) throw new Error("Invalid inline file reference.");
    return context as unknown as ComposerContext;
  });
  const attachments = raw.draft.attachments;
  if (attachments !== undefined && (!Array.isArray(attachments) || attachments.length > MAX_DRAFT_FILES)) throw new Error("Invalid draft attachments.");
  const parsed = attachments?.map((value): DraftAttachment => {
    if (!isObject(value) || typeof value.key !== "string" || typeof value.name !== "string" || typeof value.mimeType !== "string" || !Number.isSafeInteger(value.sizeBytes) || Number(value.sizeBytes) < 1 || value.pending && !allowPending) throw new Error("Wait for attachments to finish uploading before opening this chat.");
    if (value.previewUrl !== undefined && (typeof value.previewUrl !== "string" || value.previewUrl.length > 14_000_000 || !/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(value.previewUrl))) throw new Error("Invalid attachment preview.");
    return { ...(allowPending && value.pending ? { pending: true } : {}), key: value.key, name: value.name, mimeType: value.mimeType, sizeBytes: Number(value.sizeBytes),
      ...(value.contextId !== undefined ? { contextId: Schema.decodeUnknownSync(ComposerContextId)(value.contextId) } : {}),
      ...(typeof value.previewUrl === "string" ? { previewUrl: value.previewUrl } : {}),
      ...(value.attachment ? { attachment: Schema.decodeUnknownSync(ChatAttachment)(value.attachment) } : {}),
      ...(typeof value.environmentId === "string" ? { environmentId: value.environmentId } : {}),
      ...(typeof value.error === "string" ? { error: value.error } : {}),
      ...(Number.isSafeInteger(value.number) && Number(value.number) > 0 && Number(value.number) < 1000 ? { number: Number(value.number) } : {}),
      ...(Array.isArray(value.words) && value.words.every((words) => typeof words === "string") ? { words: value.words.slice(-20) as string[] } : {}),
      ...(Array.isArray(value.given) && value.given.every((words) => typeof words === "string") ? { given: value.given.slice(-20) as string[] } : {}),
      ...(value.aside === true ? { aside: true } : {}), ...(value.pastedText === true ? { pastedText: true } : {}) };
  });
  return { draftKey: expectedKey, draft: { text: raw.draft.text, contexts, ...(parsed ? { attachments: parsed } : {}), ...(typeof raw.draft.environmentId === "string" ? { environmentId: raw.draft.environmentId } : {}), ...(typeof raw.draft.sendAt === "string" && !Number.isNaN(Date.parse(raw.draft.sendAt)) ? { sendAt: raw.draft.sendAt } : {}) } };
}
