// oxlint-disable effecttsgo/node-builtin-import -- the search walks folders and reads many small files, and gives up as a whole
import type * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import type * as Path from "effect/Path";

/** Words marked in a PDF, with the page text around them; that is empty where a viewer gives the words only. */
export interface MarkedPdfText {
  readonly before: string;
  readonly marked: string;
  readonly after: string;
}

export interface LatexLines {
  /** Share of the page text around the marked words that the source holds too, from 0 to 1. */
  readonly score: number;
  readonly startLine: number;
  readonly endLine: number;
  /** One-based, the end exclusive. Whole lines when only the place is sure, not the very words. */
  readonly startColumn: number;
  readonly endColumn: number;
}

// Pieces of ten letters are rarely shared by chance, and short enough to survive the markup.
const PIECE = 10;
const CONTEXT = 300;
const ANCHOR = 20;
const MIN_PIECES = 12;
// Without the text around them, fewer letters than this are taken only when they stand in one place.
const MIN_ALONE = 4;
const MIN_SCORE = 0.25;
// How far source and page may drift apart over one window: column widths, macros, footnotes.
const DRIFT = 128;

const HIDDEN_ARGUMENT =
  /^(?:begin|end|label|[a-z]*ref|[a-z]*cite[a-z]*|input|include|includegraphics|usepackage|documentclass|bibliography|bibliographystyle|hspace|vspace|setlength|addtolength|color|textcolor|cellcolor|rowcolor|href|hypertarget|hyperlink|pagestyle|thispagestyle)$/i;

const letters = (text: string): string =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

interface ReducedSource {
  readonly text: string;
  /** For each letter of `text`, its place in the source. */
  readonly places: Uint32Array;
}

/** Only the letters and digits a reader sees: no comments, commands, references or spaces. */
function reduceLatex(source: string): ReducedSource {
  const places = new Uint32Array(source.length * 2);
  const parts: string[] = [];
  let length = 0;
  const add = (text: string, place: number) => {
    parts.push(text);
    for (let index = 0; index < text.length && length < places.length; index += 1) {
      places[length] = place;
      length += 1;
    }
  };
  const skipGroup = (from: number, open: string, close: string): number => {
    if (source[from] !== open) return from;
    let depth = 0;
    for (let index = from; index < source.length && index < from + 2_000; index += 1) {
      if (source[index] === "\\") index += 1;
      else if (source[index] === open) depth += 1;
      else if (source[index] === close && (depth -= 1) === 0) return index + 1;
    }
    return from + 1;
  };
  for (let index = 0; index < source.length;) {
    const code = source.charCodeAt(index);
    if (code === 37) {
      const end = source.indexOf("\n", index);
      index = end === -1 ? source.length : end;
    } else if (code === 92) {
      const command = /^[a-z@]+\*?/i.exec(source.slice(index + 1, index + 41))?.[0];
      if (command === undefined) {
        index += 2;
        if (source[index - 1] === "\\") index = skipGroup(index, "[", "]");
        continue;
      }
      index += 1 + command.length;
      if (HIDDEN_ARGUMENT.test(command.replace("*", ""))) {
        index = skipGroup(skipGroup(index, "[", "]"), "{", "}");
      }
    } else if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57)) {
      add(source[index]!, index);
      index += 1;
    } else if (code >= 65 && code <= 90) {
      add(String.fromCharCode(code + 32), index);
      index += 1;
    } else if (code < 128) {
      index += 1;
    } else {
      const character = String.fromCodePoint(source.codePointAt(index)!);
      add(letters(character), index);
      index += character.length;
    }
  }
  return { text: parts.join("").slice(0, length), places };
}

interface PageWindow {
  readonly text: string;
  readonly pieces: ReadonlyMap<string, readonly number[]>;
  readonly starts: Uint8Array;
  readonly count: number;
}

// Four letters packed into twenty bits: most places of a source are ruled out by this alone.
const pack = (packed: number, code: number) => ((packed << 5) | (code & 31)) & 0xfffff;

function pageWindow(text: string): PageWindow {
  const pieces = new Map<string, number[]>();
  const starts = new Uint8Array(0x100000);
  for (let index = 0; index + PIECE <= text.length; index += 1) {
    const piece = text.slice(index, index + PIECE);
    const known = pieces.get(piece);
    if (known) known.push(index);
    else pieces.set(piece, [index]);
    let packed = 0;
    for (let offset = 0; offset < 4; offset += 1) packed = pack(packed, piece.charCodeAt(offset));
    starts[packed] = 1;
  }
  return { text, pieces, starts, count: Math.max(0, text.length - PIECE + 1) };
}

interface Place {
  readonly score: number;
  readonly hits: ReadonlyArray<readonly [page: number, source: number]>;
}

/** The one region of the source that shares the most pieces with the window, in the same order. */
function bestPlace(window: PageWindow, source: string, from: number): Place | null {
  const byShift = new Map<number, Array<readonly [number, number]>>();
  let packed = 0;
  for (let index = from; index < source.length; index += 1) {
    packed = pack(packed, source.charCodeAt(index));
    const start = index - 3;
    if (start < from || window.starts[packed] === 0) continue;
    for (const page of window.pieces.get(source.slice(start, start + PIECE)) ?? []) {
      const shift = Math.floor((start - page) / DRIFT);
      const hits = byShift.get(shift);
      if (hits) hits.push([page, start]);
      else byShift.set(shift, [[page, start]]);
    }
  }
  let best: Place | null = null;
  for (const [shift, own] of byShift) {
    const hits = [...own, ...(byShift.get(shift + 1) ?? [])];
    if (hits.length <= (best?.score ?? 0) * window.count) continue;
    const score = new Set(hits.map(([page]) => page)).size / window.count;
    if (score > (best?.score ?? 0)) best = { score, hits };
  }
  return best && best.score >= MIN_SCORE && best.score * window.count >= MIN_PIECES ? best : null;
}

/** Where `anchor`, which stands at `at` in the window, is in the source, and whether it is really there. */
function anchorPlace(
  place: Place,
  anchor: string,
  at: number,
  source: string,
): { readonly at: number; readonly isExact: boolean } {
  let nearest = place.hits[0]!;
  for (const hit of place.hits) {
    if (Math.abs(hit[0] - at) < Math.abs(nearest[0] - at)) nearest = hit;
  }
  const expected = Math.max(0, Math.min(source.length - 1, nearest[1] + at - nearest[0]));
  const behind = source.indexOf(anchor, expected);
  const before = source.lastIndexOf(anchor, expected);
  const found =
    before === -1 || (behind !== -1 && behind - expected < expected - before) ? behind : before;
  const isExact = found !== -1 && Math.abs(found - expected) <= DRIFT;
  return { at: isExact ? found : expected, isExact };
}

function lineAt(source: string, place: number): { readonly line: number; readonly start: number } {
  let line = 1;
  let start = 0;
  const breaks = /\r\n|\r|\n/g;
  for (let match = breaks.exec(source); match && match.index < place; match = breaks.exec(source)) {
    line += 1;
    start = match.index + match[0].length;
  }
  return { line, start };
}

function linesBetween(
  source: string,
  { from, to, isExact }: { readonly from: number; readonly to: number; readonly isExact: boolean },
): Omit<LatexLines, "score"> {
  const first = lineAt(source, from);
  const last = lineAt(source, Math.max(from, to));
  const rest = source.slice(last.start);
  const lineEnd = rest.search(/[\r\n]/);
  return {
    startLine: first.line,
    endLine: last.line,
    startColumn: isExact ? from - first.start + 1 : 1,
    endColumn: isExact
      ? Math.max(from, to) - last.start + 2
      : (lineEnd === -1 ? rest.length : lineEnd) + 1,
  };
}

/** Finds few words by themselves. With several places in one source the score says so. */
function wordsFinder(marked: string): (source: string) => LatexLines | null {
  return (source) => {
    const { text, places } = reduceLatex(source);
    const start = text.indexOf(marked);
    if (start === -1) return null;
    const isOnlyOne = text.indexOf(marked, start + 1) === -1;
    const to = places[start + marked.length - 1]!;
    return {
      score: isOnlyOne ? 1 : 0,
      ...linesBetween(source, { from: places[start]!, to, isExact: true }),
    };
  };
}

const isAlone = (page: MarkedPdfText) =>
  letters(page.before + page.after) === "" && letters(page.marked).length < PIECE + MIN_PIECES - 1;

/** Null when the page holds too little text to tell one place from another. */
export function latexLineFinder(
  page: MarkedPdfText,
): ((source: string) => LatexLines | null) | null {
  const marked = letters(page.marked);
  const before = letters(page.before).slice(-CONTEXT);
  const after = letters(page.after).slice(0, CONTEXT);
  if (isAlone(page)) return marked.length < MIN_ALONE ? null : wordsFinder(marked);
  if (marked === "") return null;
  const isShort = marked.length <= CONTEXT;
  const startWindow = pageWindow(before + (isShort ? marked + after : marked.slice(0, CONTEXT)));
  if (startWindow.count < MIN_PIECES) return null;
  const endWindow = isShort ? startWindow : pageWindow(marked.slice(-CONTEXT) + after);
  const head = marked.slice(0, ANCHOR);
  const tail = marked.slice(-ANCHOR);
  const tailAt = (isShort ? before.length + marked.length : CONTEXT) - tail.length;

  return (source) => {
    const { text, places } = reduceLatex(source);
    const startPlace = bestPlace(startWindow, text, 0);
    if (!startPlace) return null;
    const start = anchorPlace(startPlace, head, before.length, text);
    const endPlace = isShort ? startPlace : bestPlace(endWindow, text, start.at);
    const last = endPlace ? anchorPlace(endPlace, tail, tailAt, text) : null;
    const end = last ? last.at + tail.length - 1 : start.at + head.length - 1;
    return {
      score: startPlace.score,
      ...linesBetween(source, {
        from: places[start.at]!,
        to: places[Math.max(start.at, Math.min(end, text.length - 1))]!,
        isExact: start.isExact && last?.isExact === true,
      }),
    };
  };
}

const MAX_FILES = 400;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 8 * MAX_FILE_BYTES;
const MAX_ENTRIES = 20_000;
const MAX_DEPTH = 6;
const MAX_PARENTS = 2;
// Below this the page may stem from a source that lies higher up, so the search goes on.
const SURE_SCORE = 0.6;

export interface LatexSource extends LatexLines {
  readonly path: string;
  readonly text: string;
}

/**
 * Looks for the lines behind marked PDF text in `startFolder` and then in the folders
 * above it, up to the project. The person's home folder is never searched as a whole.
 */
export async function findLatexSource(input: {
  readonly path: Path.Path;
  readonly startFolder: string;
  readonly projectRoot: string;
  readonly homeDirectory: string;
  readonly page: MarkedPdfText;
  readonly signal: AbortSignal;
}): Promise<LatexSource | null> {
  const { path, signal } = input;
  const find = latexLineFinder(input.page);
  if (!find) return null;
  const needsOnlyOne = isAlone(input.page);
  const holds = (folder: string, item: string) => {
    const relative = path.relative(folder, item);
    return (
      relative === "" ||
      (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
    );
  };
  const visited = new Set<string>();
  let files = 0;
  let bytes = 0;
  let entries = 0;
  let places = 0;
  let best: (LatexSource & { readonly depth: number; readonly changedAt: number }) | null = null;

  const readSource = async (file: string, depth: number) => {
    const stat = await NodeFSP.stat(file).catch(() => null);
    if (!stat?.isFile() || stat.size > MAX_FILE_BYTES || bytes + stat.size > MAX_TOTAL_BYTES)
      return;
    files += 1;
    bytes += stat.size;
    const source = await NodeFSP.readFile(file, "utf8").catch(() => null);
    const lines = source === null ? null : find(source);
    if (source === null || !lines) return;
    places += lines.score === 0 ? 2 : 1;
    const isBetter =
      !best ||
      lines.score > best.score ||
      (lines.score === best.score &&
        (depth < best.depth || (depth === best.depth && stat.mtimeMs > best.changedAt)));
    if (!isBetter) return;
    const text = source
      .split(/\r\n|\r|\n/, lines.endLine)
      .slice(lines.startLine - 1)
      .join("\n");
    best = { ...lines, path: file, text, depth, changedAt: stat.mtimeMs };
  };

  const search = async (root: string, maxDepth: number) => {
    let level = [root];
    for (let depth = 0; depth <= maxDepth && level.length > 0; depth += 1) {
      const next: string[] = [];
      for (const folder of level) {
        if (signal.aborted || files >= MAX_FILES || entries >= MAX_ENTRIES) return;
        if (visited.has(folder)) continue;
        visited.add(folder);
        const children: NodeFS.Dirent[] = await NodeFSP.readdir(folder, {
          withFileTypes: true,
        }).catch(() => []);
        entries += children.length;
        for (const child of children) {
          if (child.name.startsWith(".") || child.name === "node_modules") continue;
          const childPath = path.join(folder, child.name);
          if (child.isDirectory()) next.push(childPath);
          else if (child.isFile() && /\.(?:tex|ltx)$/i.test(child.name) && files < MAX_FILES) {
            await readSource(childPath, depth);
          }
        }
      }
      level = next;
    }
  };

  let folder = input.startFolder;
  const isInProject = holds(input.projectRoot, folder);
  for (let parents = 0; !signal.aborted; parents += 1) {
    const isHomeOrAbove = holds(folder, input.homeDirectory);
    await search(folder, isHomeOrAbove ? 0 : MAX_DEPTH);
    const found = best as LatexSource | null;
    if ((found && found.score >= SURE_SCORE) || isHomeOrAbove) break;
    const isTop = isInProject
      ? folder === input.projectRoot
      : parents >= MAX_PARENTS ||
        (await NodeFSP.lstat(path.join(folder, ".git")).then(
          () => true,
          () => false,
        ));
    const parent = path.dirname(folder);
    if (isTop || parent === folder || holds(parent, input.homeDirectory)) break;
    folder = parent;
  }
  const found = best as LatexSource | null;
  if (!found || (needsOnlyOne && places !== 1)) return null;
  return {
    score: found.score,
    path: found.path,
    startLine: found.startLine,
    endLine: found.endLine,
    startColumn: found.startColumn,
    endColumn: found.endColumn,
    text: found.text,
  };
}
