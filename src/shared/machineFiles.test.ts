import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import { buildComposerClipboard, parseComposerClipboardHtml, planComposerPaste } from "./composerClipboard.js";
import { contextIsReferenced, formatComposerMessage, insertRecordReference } from "./composerContext.js";
import { machineFileContextRecord, machineFileCopyIds, machineFileCopyName, machineFilesForMessage, messageContextWithMachineFiles, parseMachineFileRecord, withoutRemovedMachineFiles, type MachineFileRecord } from "./machineFiles.js";
import { parseDraftTransfer } from "./viewDraft.js";
import { removeContextReference } from "./testing/removeContextReference.js";

const record = (path: string, kind: "file" | "directory" = "file") => machineFileContextRecord(EnvironmentId.make("work"), { cwd: "/srv/app", path, kind, machine: "Work server" }) as MachineFileRecord;
const file = record("logs/build.log"), folder = record("logs", "directory");
const token = (item: MachineFileRecord) => formatComposerContextReference({ kind: "environment", contextId: item.contextId, label: item.label });
const attachment = { type: "file" as const, id: "copy-1", name: machineFileCopyName(file.file), mimeType: "text/plain", sizeBytes: 3 };

test("A chosen file goes into the text as T3 Code writes it, and out again with its chip", () => {
  const inserted = insertRecordReference("Read @build", [], { type: "environment", record: file }, { start: 5, end: 11 });
  assert.equal(inserted.text, `Read ${token(file)} `); assert.equal(contextIsReferenced(inserted.text, inserted.contexts[0]!), true);
  assert.equal(formatComposerMessage(inserted.text, inserted.contexts).trim(), `Read ${token(file)}`);
  assert.equal(removeContextReference(inserted.text, inserted.contexts[0]!).trim(), "Read");
  assert.deepEqual(machineFilesForMessage(`${token(file)} ${token(file)}`, [file, folder]), [file]);
});
test("A record names a place below its folder and brings no copy of its own", () => {
  for (const path of ["/etc/passwd", "../secret", "a/../../b", "~/.ssh/id", "C:\\x", "..\\x"]) assert.throws(() => parseMachineFileRecord({ ...file, file: { ...file.file, path } }), /Invalid path/, path);
  assert.throws(() => parseMachineFileRecord({ ...file, file: undefined }), /Invalid file/);
  assert.deepEqual(parseMachineFileRecord({ ...file, file: { ...file.file, copy: { contextId: "file_x", name: "x" } } }), file);
});
test("A draft and a copied selection keep the file", () => {
  const text = `See ${token(file)}`, contexts = [{ type: "environment" as const, record: file }];
  assert.deepEqual(parseDraftTransfer({ draftKey: "one", draft: { text, contexts } }, "one")?.draft.contexts, contexts);
  const payload = parseComposerClipboardHtml(buildComposerClipboard({ text, contexts }, { start: 0, end: text.length }, "n")!.html, "n")!;
  const pasted = planComposerPaste(payload, { text: "", contexts: [] }, { start: 0, end: 0 }, () => "new");
  assert.equal(pasted.text, text); assert.deepEqual(pasted.contexts, contexts);
});
test("The message names its copies, which are left out of its files; a chip taken out of a waiting message takes its copy along", () => {
  const context = messageContextWithMachineFiles(undefined, [{ record: file, copy: { contextId: "abc", attachment } }, { record: folder }])!;
  assert.deepEqual(context.records.map(({ kind }) => kind), ["environment", "environment", "file"]);
  assert.deepEqual([...machineFileCopyIds(context.records)], ["copy-1"]);
  const other = { ...attachment, id: "own" }, text = `${token(file)} ${token(folder)}`;
  assert.deepEqual(withoutRemovedMachineFiles(text, context, [other, attachment]), { context, attachments: [other, attachment] });
  const edited = withoutRemovedMachineFiles(token(folder), context, [other, attachment]);
  assert.deepEqual(edited.context.records.map(({ contextId }) => contextId), [folder.contextId]); assert.deepEqual(edited.attachments, [other]);
});
