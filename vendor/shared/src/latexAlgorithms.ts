/**
 * LaTeX algorithms without a fence. Markdown would read `\begin{algorithm}` as a paragraph and eat
 * its backslashes, so the lines around one become a fence of the same length: every offset into
 * the text, and the split of a streamed reply, stays what it was.
 */

const FENCE = "~~~~~~~";
const BEGIN =
  /^( {0,3})\\begin\{(algorithm\*?|algorithm2e|algorithmic)\}(?=\s*(?:\[[^\]]*\]\s*)?(?:$|[%\\]))/;
// The marks before it must not overlap: this runs on every line, and again while a reply streams.
const CODE_FENCE = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])(?=[ \t])[ \t>]*)*(`{3,}(?![^`]*`)|~{3,})/;
const HTML_BLOCK = /^ {0,3}<[A-Za-z!?/]/;
const MASKED_BEGIN = /~{7}(algorithm\*?|algorithm2e|algorithmic) ([^\r\n]*)/y;

const isPseudocodeLanguage = (language: string) => /^(?:pseudocode|algorithm)$/i.test(language);
/** Pseudocode in plain words is an ordinary code block. */
const LATEX_COMMAND = /\\[A-Za-z;]/;

/** The line with its `\end`, or the first line that cannot be in it. */
function findEnd(lines: ReadonlyArray<string>, begin: number, indent: number, name: string) {
  const isEnd = new RegExp(String.raw`^ {0,3}\\end\{${name.replace("*", "\\*")}\}\s*(?:%.*)?$`);
  for (let line = begin + 1; line < lines.length; line += 1) {
    const text = lines[line]!;
    // Text further left ends a list item, and with it the fence.
    if (text.trim() !== "" && text.search(/\S/) < indent) return { line, state: "cut" };
    if (isEnd.test(text)) return { line, state: "closed" };
  }
  return { line: lines.length, state: "open" };
}

/** `text` with a fence around each algorithm. `isStreaming` also fences one that is still open. */
export function fenceLatexAlgorithms(text: string, isStreaming = false): string {
  if (!text.includes("\\begin{algorithm")) return text;
  const lines = text.split("\n");
  let fence: string | null = null;
  let inHtml = false;
  let changed = false;
  // Where the search for each name ended without one, so that no line is searched for each opening.
  const searched = new Map<string, { readonly line: number; readonly indent: number }>();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (fence !== null) {
      const rest = line.replace(/^[ \t>]+/, "").trimEnd();
      if (rest.startsWith(fence) && rest === fence[0]!.repeat(rest.length)) fence = null;
      continue;
    }
    fence = CODE_FENCE.exec(line)?.[1] ?? null;
    if (fence !== null) continue;
    // Raw HTML runs to the next blank line, and no fence can start in it.
    inHtml = line.trim() !== "" && (inHtml || HTML_BLOCK.test(line));
    if (inHtml) continue;
    const begin = BEGIN.exec(line);
    if (begin === null) continue;
    const [opening, indent = "", name = ""] = begin;
    const known = searched.get(name);
    if (known !== undefined && index < known.line && indent.length >= known.indent) continue;
    const end = findEnd(lines, index, indent.length, name);
    if (end.state === "cut" || (end.state === "open" && !isStreaming)) {
      searched.set(name, { line: end.line, indent: indent.length });
      continue;
    }
    lines[index] = `${indent}${FENCE}${name} ${line.slice(opening.length)}`;
    if (end.state === "closed") {
      const last = lines[end.line]!;
      const endIndent = last.slice(0, last.search(/\S/));
      const lineBreak = last.endsWith("\r") ? "\r" : "";
      lines[end.line] = (endIndent + FENCE).padEnd(last.length - lineBreak.length, " ") + lineBreak;
    }
    changed = true;
    index = end.line;
  }
  return changed ? lines.join("\n") : text;
}

/**
 * The LaTeX of a code block to draw as pseudocode, null for any other. `start` is where the block
 * starts in `text`: one that `fenceLatexAlgorithms` fenced gets its own first and last line back.
 */
export function pseudocodeSource({
  language,
  code,
  text,
  start,
  isClosed,
}: {
  readonly language: string;
  readonly code: string;
  readonly text: string;
  readonly start: number | undefined;
  readonly isClosed: boolean;
}): { readonly latex: string; readonly isFenced: boolean } | null {
  if (start !== undefined) {
    MASKED_BEGIN.lastIndex = start;
    const begin = MASKED_BEGIN.exec(text);
    if (begin !== null) {
      const [, name, rest = ""] = begin;
      const body = code === "" || code.endsWith("\n") ? code : `${code}\n`;
      const end = isClosed ? `\\end{${name}}\n` : "";
      return { latex: `\\begin{${name}}${rest.trimEnd()}\n${body}${end}`, isFenced: false };
    }
  }
  return isPseudocodeLanguage(language) && LATEX_COMMAND.test(code)
    ? { latex: code, isFenced: true }
    : null;
}

const ALGORITHM_OPENING =
  /^[ \t>]*(?:`{3,}|~{3,})[ \t]*(?:pseudocode|algorithm\*?|algorithm2e|algorithmic)(?![^ \t\r\n])/gim;

/** Where each algorithm of a text starts, for their numbers when the text is drawn in pieces. */
export const algorithmStarts = (text: string): ReadonlyArray<number> =>
  Array.from(text.matchAll(ALGORITHM_OPENING), (match) => match.index);
