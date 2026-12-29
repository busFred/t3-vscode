import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileReferenceLabel, formatComposerMessage, insertFileReference } from "../shared/composerContext.js";
import { splitMessageReferences } from "../shared/messageReferences.js";
import { parseDraftTransfer } from "../shared/viewDraft.js";
import { PdfWords, pdfReference } from "./pdfReference.js";

const uriOf = (path: string) => `file://${path}`;

test("Words of a PDF point to their place in the LaTeX source beside it, or stay words of the PDF", async (t) => {
  const home = await mkdtemp(join(tmpdir(), "pdf-reference-")); t.after(() => rm(home, { recursive: true, force: true }));
  const root = join(home, "paper"), pdf = join(root, "build", "paper.pdf"); await mkdir(join(root, "build"), { recursive: true });
  await writeFile(join(root, "main.tex"), "\\section{Start}\nThe \\emph{front thread} never works itself.\nIt hands the work on, and the work comes back.\n");
  const of = (words: string) => pdfReference({ pdf, words, workspaceRoot: root, uriOf, home });
  const found = await of("front thread never");
  assert.equal(fileReferenceLabel(found), "main.tex:2"); assert.equal(found.text, "front thread} never"); assert.deepEqual(found.range?.start, { line: 2, column: 11 });
  const twice = await of("the work");
  assert.equal(twice.range, undefined, "It stands there twice, so no line is sure"); assert.deepEqual([twice.label, twice.text], ["build/paper.pdf", "the work"]);
  assert.equal((await of("  ")).text, undefined);
  const first = insertFileReference("", [], twice, { start: 0, end: 0 }), second = insertFileReference(first.text, first.contexts, { ...twice, text: "comes back" }, { start: first.text.length, end: first.text.length });
  assert.equal(second.contexts.length, 2, "Two quotes of one PDF are two things");
  assert.deepEqual(splitMessageReferences(formatComposerMessage(second.text, second.contexts)).references.map(({ snapshot }) => snapshot), ["the work", "comes back"]);
});

test("Words of a PDF are saved with the draft and come back with it", () => {
  const { text, contexts } = insertFileReference("", [], { type: "file", uri: "file:///a.pdf", path: "/a.pdf", label: "a.pdf", text: "the work" }, { start: 0, end: 0 });
  assert.deepEqual(parseDraftTransfer({ draftKey: "new", draft: { text, contexts } }, "new")?.draft.contexts, contexts);
  assert.throws(() => parseDraftTransfer({ draftKey: "new", draft: { text, contexts: contexts.map((one) => ({ ...one, path: "/a.ts" })) } }, "new"), "Another file's words need their lines");
});

test("The clipboard keeps its text, and only what was copied from the open PDF counts as marked", async () => {
  let clipboard = "old", marked = "";
  const words = new PdfWords({ readText: async () => clipboard, writeText: async (text) => { clipboard = text; } }, async () => { if (marked) clipboard = marked; }, async () => {});
  const read = async () => (await words.read("a.pdf")).words;
  await words.noteOpen("a.pdf");
  assert.equal(await read(), "", "Older text is not from the PDF");
  marked = "from the viewer"; assert.deepEqual(await words.read("a.pdf"), { words: "from the viewer", byHand: false }); assert.equal(clipboard, "old");
  marked = "  "; assert.equal(await read(), ""); assert.equal(clipboard, "old", "Marked spaces do not take the text away either");
  marked = ""; clipboard = "copied by hand";
  assert.deepEqual(await words.read("a.pdf"), { words: "copied by hand", byHand: true }); assert.equal(await read(), "", "It counts once");
  clipboard = "from another tab"; await words.noteOpen(null); await words.noteOpen("a.pdf"); assert.equal(await read(), "");
  clipboard = "from another program"; await words.noteOpen("a.pdf", true); assert.equal(await read(), "");
});
