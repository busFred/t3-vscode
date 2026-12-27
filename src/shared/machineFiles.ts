/**
 * A file of another machine in a message, written as T3 Code writes it: an `environment` record with a `file`. Its copy is an
 * ordinary attachment that the record names, so whoever shows the message leaves that attachment out.
 */
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { EnvironmentContextRecord, type FileContextRecord, type MachineFile, type OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { collectComposerContextReferences, sanitizeComposerContextLabel, toKindScopedComposerContextId } from "@t3tools/shared/composerContextReferences";
import { fileBasename, joinedPath } from "@t3tools/shared/path";
import * as Schema from "effect/Schema";

export { machineFileContextRecord, machineFileCopyIds } from "@t3tools/shared/composerContextReferences";

export type MachineFileRecord = EnvironmentContextRecord & { readonly file: MachineFile };
/** What the agent will get of a file: its content, or why only its path. */
export type MachineFileState = "copied" | "folder" | "large" | "empty" | "missing" | "denied" | "away";
/** A draft's record never has a copy: each message takes its own. */
export function parseMachineFileRecord(raw: unknown): MachineFileRecord {
  const { file, ...record } = Schema.decodeUnknownSync(EnvironmentContextRecord)(raw);
  if (!file) throw new Error("Invalid file of another machine.");
  // Only a place below the project's folder is meant.
  if (/^(?:[/\\~]|[a-z]:)/iu.test(file.path) || file.path.split(/[/\\]/u).includes("..")) throw new Error("Invalid path on another machine.");
  const { copy: _copy, ...rest } = file;
  return { ...record, file: rest };
}
export const machineFilePath = ({ cwd, path }: MachineFile): string => joinedPath(cwd, path);
export const machineFileName = ({ path }: MachineFile): string => fileBasename(path);
export const isPathOnly = (state: MachineFileState | undefined): boolean => state === "folder" || state === "large" || state === "empty";
/** What the chip of a file that is not sent yet says when pointed at. */
export function machineFileNote(state: MachineFileState | undefined, machine: string): string {
  switch (state) {
    case "folder": return "A folder is not copied. The agent gets its path.";
    case "large": return "Too large to copy. The agent gets its path.";
    case "empty": return "The file is empty. The agent gets its path.";
    case "missing": return `It is no longer on ${machine}.`;
    case "denied": return `This connection cannot read files on ${machine}.`;
    case "away": return `${machine} is not connected. It must be when you send the message.`;
    default: return "The agent gets a copy when you send the message.";
  }
}
/** Says which machine and folder it is from, so it stays apart from a file of the same name here. As T3 Code names it. */
export function machineFileCopyName({ machine, path }: MachineFile): string {
  const name = [machine, ...path.split("/")].join(" - ").replaceAll(/[\\/:*?"<>|]+/gu, " ");
  return name.length <= 255 ? name : name.slice(-255).trimStart();
}
/** The records the text still names, once each. */
export function machineFilesForMessage(text: string, records: ReadonlyArray<MachineFileRecord>): ReadonlyArray<MachineFileRecord> {
  const named = new Set<string>(collectComposerContextReferences(text).flatMap(({ kind, contextId }) => kind === "environment" ? [contextId] : []));
  return records.filter(({ contextId }) => named.delete(contextId));
}
export interface SentMachineFile { readonly record: MachineFileRecord; /** Missing when the agent gets only the path. */ readonly copy?: { readonly contextId: string; readonly attachment: ChatAttachment } }
export function messageContextWithMachineFiles(context: OrchestrationMessageContext | undefined, files: ReadonlyArray<SentMachineFile>): OrchestrationMessageContext | undefined {
  if (!files.length) return context;
  const records = files.map(({ record, copy }): EnvironmentContextRecord => copy ? { ...record, file: { ...record.file, copy: { contextId: toKindScopedComposerContextId("file", copy.contextId), name: copy.attachment.name } } } : record);
  const copies = files.flatMap(({ copy }): FileContextRecord[] => copy ? [{ version: 1, kind: "file", contextId: toKindScopedComposerContextId("file", copy.contextId), label: sanitizeComposerContextLabel(copy.attachment.name, "file"),
    attachmentId: copy.attachment.id, name: copy.attachment.name, mimeType: copy.attachment.mimeType, sizeBytes: copy.attachment.sizeBytes }] : []);
  return { ...(context ?? { version: 1 as const }), records: [...(context?.records ?? []), ...records, ...copies] };
}
/** After an edit of a waiting message: a file whose chip was taken out goes with its copy. */
export function withoutRemovedMachineFiles<File extends { readonly id: string }>(text: string, context: OrchestrationMessageContext, attachments: ReadonlyArray<File>): { readonly context: OrchestrationMessageContext; readonly attachments: ReadonlyArray<File> } {
  const named = new Set<string>(collectComposerContextReferences(text).map(({ contextId }) => contextId));
  const gone = new Set<string>(), copies = new Set<string>();
  for (const record of context.records) if (record.kind === "environment" && "file" in record && record.file && !named.has(record.contextId)) { gone.add(record.contextId); if (record.file.copy) copies.add(record.file.copy.contextId); }
  if (!gone.size) return { context, attachments };
  const dropped = new Set(context.records.flatMap((record) => copies.has(record.contextId) && "attachmentId" in record ? [record.attachmentId as string] : []));
  return { context: { ...context, records: context.records.filter(({ contextId }) => !gone.has(contextId) && !copies.has(contextId)) }, attachments: attachments.filter(({ id }) => !dropped.has(id)) };
}
