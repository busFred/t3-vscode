/** The process of `readPdfPages`. The legacy worker comes first: it brings what the other file needs in an older Node, whose own legacy build crashes VS Code's. */
import * as worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs";
import { readFile } from "node:fs/promises";
import { pagesWith, type PdfPagesRequest } from "./pdfPages.js";

process.once("message", async ({ pdf, words }: PdfPagesRequest) => {
  Object.assign(globalThis, { pdfjsWorker: worker });
  const { getDocument, VerbosityLevel } = await import("pdfjs-dist/build/pdf.min.mjs"), texts: string[] = [];
  const document = await getDocument({ data: new Uint8Array(await readFile(pdf)), verbosity: VerbosityLevel.ERRORS }).promise;
  for (let page = 1; page <= document.numPages; page += 1) texts.push((await (await document.getPage(page)).getTextContent()).items.map((item) => "str" in item ? item.str : "").join(" "));
  process.send!(pagesWith(texts, words));
});
