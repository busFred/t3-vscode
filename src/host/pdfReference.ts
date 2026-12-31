import { homedir } from "node:os";
import { basename, dirname, relative } from "node:path";
import * as NodePath from "node:path";
import { attachedFileUri, type FileReference } from "../shared/composerContext.js";
import type { AttachedPdf } from "./attachedPdf.js";
import { findLatexSource } from "@t3tools/shared/latexSource";
import type * as Path from "effect/Path";

const SEARCH_LIMIT_MS = 3_000;
const label = (path: string, workspaceRoot: string | undefined) => (workspaceRoot ? relative(workspaceRoot, path).replaceAll("\\", "/") : "") || basename(path);

const SHOWN_WORDS = 60;
/** Enough to know them again, on one line. */
export function shownWords(words: string): string { const line = words.trim().replace(/\s+/g, " "); return line.length <= SHOWN_WORDS ? line : `${line.slice(0, SHOWN_WORDS)}…`; }

/** The words of a PDF, as the LaTeX lines they come from when those lie near it. A PDF viewer hands over the words only, not its page or the text around them. */
export async function pdfReference(input: { readonly pdf: string; readonly words: string; readonly workspaceRoot?: string | undefined; readonly uriOf: (path: string) => string; readonly home?: string; readonly signal?: AbortSignal }): Promise<FileReference> {
  const { pdf, workspaceRoot, uriOf } = input, words = input.words.trim();
  const whole: FileReference = { type: "file", uri: uriOf(pdf), path: pdf, label: label(pdf, workspaceRoot) };
  if (!words) return whole;
  const source = await findLatexSource({ path: NodePath as unknown as Path.Path, startFolder: dirname(pdf), projectRoot: workspaceRoot ?? dirname(pdf), homeDirectory: input.home ?? homedir(),
    page: { before: "", marked: words, after: "" }, signal: input.signal ?? AbortSignal.timeout(SEARCH_LIMIT_MS) }).catch(() => null);
  if (!source) return { ...whole, text: words };
  const lines = source.text.split("\n"); lines[lines.length - 1] = lines.at(-1)!.slice(0, source.endColumn - 1); lines[0] = lines[0]!.slice(source.startColumn - 1);
  return { type: "file", uri: uriOf(source.path), path: source.path, label: label(source.path, workspaceRoot), text: lines.join("\n"),
    range: { start: { line: source.startLine, column: source.startColumn }, end: { line: source.endLine, column: source.endColumn } } };
}

/** A PDF of a message is known to the agent by its name; the id says which of two with one name. */
export const attachedPdfReference = ({ attachmentId, name }: AttachedPdf, words: string): FileReference => ({ type: "file", uri: attachedFileUri({ name, attachmentId }), path: name, label: name, ...(words.trim() ? { text: words.trim() } : {}) });

export interface Clipboard { readText(): PromiseLike<string>; writeText(text: string): PromiseLike<void> }
const COPY_LIMIT_MS = 400, LOOK_AGAIN_MS = 50;
/**
 * The words marked in the PDF that is open. Most viewers copy them on request, and a text that was in the clipboard comes back. LaTeX
 * Workshop's viewer copies only on the person's Ctrl+C, so a text copied since the PDF came to the front counts too (`byHand`); an older
 * one never does. The same words copied again look like the older ones (`unchanged`): VS Code tells an extension the text only, not when
 * it was copied.
 */
export class PdfWords {
  private opened: { readonly pdf: string; readonly clipboard: string | null } | null = null;
  private readonly clipboard: Clipboard; private readonly copy: () => PromiseLike<unknown>; private readonly wait: (ms: number) => Promise<void>;
  constructor(clipboard: Clipboard, copy: () => PromiseLike<unknown>, wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))) { this.clipboard = clipboard; this.copy = copy; this.wait = wait; }
  /** `anew`: the person comes back from another program, where they may have copied something else. */
  async noteOpen(pdf: string | null, anew = false): Promise<void> {
    if (!anew && this.opened?.pdf === pdf) return;
    const opened = pdf ? { pdf, clipboard: null } : null; this.opened = opened; if (!opened) return;
    const clipboard = await this.clipboard.readText();
    if (this.opened === opened) this.opened = { pdf: opened.pdf, clipboard };
  }
  async read(pdf: string): Promise<{ readonly words: string; readonly byHand: boolean; readonly unchanged?: boolean }> {
    const before = await this.clipboard.readText(); let marked = "";
    try {
      // Emptied, as the same words can be in it already. Without a text there may be a picture, which this interface cannot bring back.
      if (before) await this.clipboard.writeText("");
      await this.copy(); marked = await this.clipboard.readText();
      for (let waited = 0; !marked && waited < COPY_LIMIT_MS; waited += LOOK_AGAIN_MS) { await this.wait(LOOK_AGAIN_MS); marked = await this.clipboard.readText(); }
    } finally { if (before) await this.clipboard.writeText(before); }
    if (marked.trim()) return { words: marked, byHand: false };
    const { opened } = this; if (opened?.pdf !== pdf || opened.clipboard === null || !before.trim()) return { words: "", byHand: false };
    if (opened.clipboard === before) return { words: "", byHand: false, unchanged: true };
    // It counts once; the next words are copied anew.
    this.opened = { pdf, clipboard: before };
    return { words: before, byHand: true };
  }
}
