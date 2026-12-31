import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PdfPages } from "../shared/composerContext.js";

export interface PdfPagesRequest { readonly pdf: string; readonly words: string }

const letters = (text: string): string => text.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** Every place that has these words, as pages; a line break, a hyphen or a ligature does not matter. */
export function pagesWith(texts: ReadonlyArray<string>, words: string): ReadonlyArray<PdfPages> {
  const wanted = letters(words), found = new Map<string, PdfPages>(); if (!wanted) return [];
  const starts: number[] = []; let all = "";
  for (const text of texts) { starts.push(all.length); all += letters(text); }
  // The last page that begins at or before it: a page without text begins where the next one does.
  const pageAt = (place: number) => starts.findLastIndex((start) => start <= place) + 1;
  for (let at = all.indexOf(wanted); at >= 0; at = all.indexOf(wanted, at + 1)) { const pages = { start: pageAt(at), end: pageAt(at + wanted.length - 1) }; found.set(`${pages.start}-${pages.end}`, pages); }
  return [...found.values()];
}

const READ_LIMIT_MS = 6_000, bundled = fileURLToPath(new URL("./extension-pdf-pages.mjs", import.meta.url));
/**
 * pdf.js runs in a process of its own: its start alone has crashed VS Code's runtime (43.8, legacy build), it changes built-in objects
 * that all extensions share, and a large file would hold them up. Nothing found is also the answer when it fails or takes too long.
 */
export function readPdfPages(request: PdfPagesRequest, reader: { readonly file?: string; readonly execArgv?: string[]; readonly limitMs?: number } = {}): Promise<ReadonlyArray<PdfPages>> {
  const file = reader.file ?? bundled;
  return new Promise((resolve) => {
    if (!existsSync(file)) { resolve([]); return; }
    const child = fork(file, [], { stdio: "ignore", execArgv: reader.execArgv ?? [] });
    const finish = (pages: ReadonlyArray<PdfPages>) => { clearTimeout(timer); child.kill(); resolve(pages); };
    const timer = setTimeout(() => finish([]), reader.limitMs ?? READ_LIMIT_MS);
    child.once("message", (pages) => finish(pages as ReadonlyArray<PdfPages>)); child.once("error", () => finish([])); child.once("exit", () => finish([]));
    child.send(request, () => undefined);
  });
}
