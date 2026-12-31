import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { fileReferenceLabel, formatComposerMessage, insertFileReference } from "../shared/composerContext.js";
import { splitMessageReferences } from "../shared/messageReferences.js";
import { parseDraftTransfer } from "../shared/viewDraft.js";
import { fileURLToPath } from "node:url";
import { readFile, stat } from "node:fs/promises";
import { relabelWorktreeReferences } from "../shared/worktreeReferences.js";
import { recallMessage } from "../shared/messageHistory.js";
import { pagesWith, readPdfPages } from "./pdfPages.js";
import { AttachedPdfs, attachedPdfName, pdfFileName } from "./attachedPdf.js";
import { PdfWords, attachedPdfReference, pdfReference } from "./pdfReference.js";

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

test("Words of a PDF are found on their page, over line ends, ligatures and page ends", () => {
  const texts = ["The front thread never works it- self. Common words.", "", "Of\uFB01ce waffles are ef\uFB01cient. Common words. It goes on", "with the last page."];
  assert.deepEqual(pagesWith(texts, "never works\nitself"), [{ start: 1, end: 1 }]); assert.deepEqual(pagesWith(texts, "Office waffles are efficient."), [{ start: 3, end: 3 }]);
  assert.deepEqual(pagesWith(texts, "goes on\nwith the"), [{ start: 3, end: 4 }]);
  assert.deepEqual(pagesWith(texts, "common words"), [{ start: 1, end: 1 }, { start: 3, end: 3 }]); assert.deepEqual(pagesWith(texts, "not there"), []); assert.deepEqual(pagesWith(texts, " . "), []);
});

/** A PDF of one line on each page. */
function pdfOf(lines: ReadonlyArray<string>): string {
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${lines.map((_, at) => `${4 + at * 2} 0 R`).join(" ")}]/Count ${lines.length}>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...lines.flatMap((line, at) => { const content = `BT /F 12 Tf 72 700 Td (${line}) Tj ET`; return [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F 3 0 R>>>>/Contents ${5 + at * 2} 0 R>>`, `<</Length ${content.length}>>stream\n${content}\nendstream`]; })];
  let text = "%PDF-1.4\n"; const places = objects.map((object, at) => { const place = text.length; text += `${at + 1} 0 obj\n${object}\nendobj\n`; return place; }), start = text.length;
  return `${text}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
}
test("A process of its own reads the pages; a broken file or one that takes too long gives none", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "pdf-pages-")); t.after(() => rm(folder, { recursive: true, force: true }));
  const pdf = join(folder, "a.pdf"), broken = join(folder, "b.pdf"); await writeFile(pdf, pdfOf(["The first page", "A second one"])); await writeFile(broken, "no PDF");
  const reader = { file: fileURLToPath(new URL("./pdfPagesProcess.ts", import.meta.url)), execArgv: ["--import", import.meta.resolve("tsx")], limitMs: 60_000 };
  assert.deepEqual(await readPdfPages({ pdf, words: "second" }, reader), [{ start: 2, end: 2 }]);
  assert.deepEqual(await readPdfPages({ pdf: broken, words: "second" }, reader), []);
  assert.deepEqual(await readPdfPages({ pdf, words: "second" }, { ...reader, limitMs: 1 }), []); assert.deepEqual(await readPdfPages({ pdf, words: "second" }, { file: join(folder, "none.mjs") }), []);
});

test("A quote of an attached PDF names it with its page, in the message and when that is edited again", () => {
  const quote = { ...attachedPdfReference("my notes.pdf", " the work "), pages: { start: 3, end: 3 } };
  const first = insertFileReference("", [], quote, { start: 0, end: 0 }), second = insertFileReference(first.text, first.contexts, { ...quote, text: "comes back" }, { start: first.text.length, end: first.text.length });
  assert.equal(second.text, '@"my notes.pdf (page 3)" @"my notes.pdf (2) (page 3)" ');
  assert.equal(relabelWorktreeReferences(second.text, second.contexts, "/code/app"), null, "It has no place in a checkout");
  const sent = formatComposerMessage(second.text, second.contexts), split = splitMessageReferences(sent);
  assert.ok(sent.startsWith("[@my notes.pdf (page 3)](file:my%20notes.pdf)")); assert.deepEqual(split.references.map(({ href, snapshot }) => [href, snapshot]), [["file:my%20notes.pdf", "the work"], ["file:my%20notes.pdf", "comes back"]]);
  const again = recallMessage("m", sent); assert.equal(formatComposerMessage(again.text, again.contexts), sent);
  assert.deepEqual(parseDraftTransfer({ draftKey: "new", draft: { text: again.text, contexts: again.contexts } }, "new")?.draft.contexts, again.contexts);
  assert.equal(fileReferenceLabel({ ...quote, pages: { start: 3, end: 4 } }), "my notes.pdf (pages 3-4)");
});

test("An attached PDF opens from a copy with its own name, once loaded, and in the browser where nothing shows PDFs", async (t) => {
  let loads = 0, viewer = true; const shown: string[] = [];
  const pdfs = new AttachedPdfs(async (url) => { loads += 1; if (url.endsWith("gone")) throw new Error("404"); return { bytes: new TextEncoder().encode("%PDF"), type: "application/pdf" }; });
  const port = { hasViewer: () => viewer, open: async (path: string) => { shown.push(path); }, openExternal: async (url: string) => { shown.push(url); } };
  await pdfs.open({ attachmentId: "a", name: "../my: notes.PDF" }, "https://machine/a", port); await pdfs.open({ attachmentId: "a", name: "../my: notes.PDF" }, "https://machine/a", port);
  const file = shown[0]!; t.after(() => rm(join(file, "../.."), { recursive: true, force: true }));
  assert.deepEqual([shown[1], loads, attachedPdfName(file), pdfFileName("../my: notes.PDF")], [file, 1, "my- notes.pdf", "my- notes.pdf"]); assert.equal(await readFile(file, "utf8"), "%PDF");
  if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o600);
  await rm(file); await pdfs.open({ attachmentId: "a", name: "my: notes.pdf" }, "https://machine/a", port); assert.equal(loads, 2, "A copy that was cleaned away is loaded again"); assert.equal(await readFile(shown[2]!, "utf8"), "%PDF");
  await assert.rejects(pdfs.open({ attachmentId: "b", name: "b.pdf" }, "https://machine/gone", port), /b\.pdf could not be loaded/); assert.equal(attachedPdfName("/code/paper.pdf"), null);
  // VS Code writes a drive letter small, and Windows may write it large.
  for (const [drive, temp] of [["c", "C"], ["C", "c"], ["c", "c"]]) assert.equal(attachedPdfName(`${drive}:\\Users\\me\\Temp\\t3-vscode-pdf-Ab12\\file-Cd34\\paper.pdf`, `${temp}:\\Users\\me\\Temp`, win32), "paper.pdf");
  assert.equal(attachedPdfName("d:\\Users\\me\\Temp\\t3-vscode-pdf-Ab12\\file-Cd34\\paper.pdf", "C:\\Users\\me\\Temp", win32), null);
  viewer = false; await pdfs.open({ attachmentId: "a", name: "a.pdf" }, "https://machine/a", port); assert.equal(shown.at(-1), "https://machine/a");
});
