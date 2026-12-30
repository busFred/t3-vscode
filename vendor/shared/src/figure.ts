/**
 * Reads the text of a ```figure block: a caption, a table of numbers and lines that name things.
 * It reads as that table where nobody draws it. The text is a stranger's, so everything is bounded.
 */

export const MAX_FIGURE_BYTES = 128 * 1024;
const MAX_FIGURE_ROWS = 2000;
/** More lines in one drawing cannot be told apart in black and white. */
const MAX_FIGURE_SERIES = 8;
const MAX_CAPTION = 1000;
const MAX_NAME = 80;
const MAX_MEANING = 240;
const MAX_FIGURE_FILE_BYTES = 1024 * 1024;
const MAX_FIGURE_PANELS = 12;
/** More cells than this are finer than the screen shows them. */
const MAX_MAP_SIDE = 512;
const MAX_CONTOURS = 8;
const MAX_MARK_NAMES = 4;
const MAX_MARKS = 200;
const MAX_PATH = 1024;

export interface FigureNumber {
  readonly value: number;
  /** As written, without the unit. */
  readonly text: string;
}

export interface FigureValue extends FigureNumber {
  readonly range: { readonly low: FigureNumber; readonly high: FigureNumber } | null;
  /** Written with ~: a guess, not a measurement. */
  readonly isEstimate: boolean;
}

export interface FigureSeries {
  readonly name: string;
  readonly meaning: string;
  /** One for each x; null where nothing was measured. */
  readonly values: ReadonlyArray<FigureValue | null>;
}

export interface PlotFigure {
  readonly kind: "lines" | "bars" | "points" | "histogram" | "boxes";
  readonly caption: string;
  /** The label of the values' axis, with its unit. */
  readonly axis: string;
  /** Short, for a value in a text: `s`, or empty for a count. */
  readonly unit: string;
  readonly xLabel: string;
  readonly x: ReadonlyArray<string>;
  readonly runs: string;
  readonly series: ReadonlyArray<FigureSeries>;
  /** `x` as places on an axis; null where they stand side by side. */
  readonly xValues: ReadonlyArray<number> | null;
  readonly log: { readonly x: boolean; readonly y: boolean };
  /** The ranges are a pale band, not bars. */
  readonly isBand: boolean;
  readonly goal: FigureValue | null;
}

export const FIGURE_COLORS = ["blue", "viridis", "gray", "blue to red"] as const;
export type FigureColors = (typeof FIGURE_COLORS)[number];

export interface FigureSide {
  readonly label: string;
  readonly names: ReadonlyArray<string> | null;
  readonly count: number;
  /** The numbers at the outer edges of the first and the last cell. */
  readonly from: number;
  readonly to: number;
}

export interface FigureMarks {
  readonly name: string;
  readonly meaning: string;
  readonly at: ReadonlyArray<{ readonly column: number; readonly row: number }>;
}

export interface MapFigure {
  readonly kind: "map";
  readonly caption: string;
  readonly axis: string;
  readonly unit: string;
  readonly rows: FigureSide;
  readonly columns: FigureSide;
  /** Line by line, the first one at the top; NaN where nothing was measured. */
  readonly values: Float64Array;
  readonly contours: ReadonlyArray<number>;
  readonly marks: ReadonlyArray<FigureMarks>;
  /** What the agent chose. */
  readonly colors: FigureColors | null;
  readonly file: string | null;
}

export interface FigurePanel {
  readonly letter: string;
  readonly title: string;
  readonly figure: PlotFigure | MapFigure;
}

export interface PanelsFigure {
  readonly kind: "panels";
  readonly caption: string;
  readonly panels: ReadonlyArray<FigurePanel>;
}

const FIGURE_WORK_STATES = ["done", "running", "waiting", "needs you", "failed", "paused"] as const;
export type FigureWorkState = (typeof FIGURE_WORK_STATES)[number];

export interface FigureWorkRow {
  readonly name: string;
  readonly meaning: string;
  readonly state: FigureWorkState;
  readonly done: { readonly count: number; readonly total: number } | null;
  readonly since: string;
}

export interface WorkFigure {
  readonly kind: "work";
  readonly caption: string;
  readonly rows: ReadonlyArray<FigureWorkRow>;
}

export type Figure = PlotFigure | WorkFigure | MapFigure | PanelsFigure;
/** Nothing is wrong so far, but the numbers stand in files that were not given. */
export interface WaitingFigure {
  readonly kind: "waiting";
  readonly files: ReadonlyArray<string>;
}
/** The text of a file, or a plain sentence that says why there is none. */
export type FigureFile = { readonly text: string } | { readonly problem: string };
/** One plain sentence that says what is missing. */
export interface RefusedFigure {
  readonly kind: "refused";
  readonly reason: string;
}

const REFUSED = Symbol("refused figure");
const refuse = (reason: string): never => {
  throw new Error(reason, { cause: REFUSED });
};

const isMissing = (cell: string) => /^(?:[-–—]|n\/a)?$/i.test(cell);

const NUMBER = String.raw`[-−+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[-−+]?\d{1,3})?`;
// No digits but a last one: "2 h 30 min" is not one number with a unit. No dash: the sign of the
// next number would be lost.
const UNIT = String.raw`(?:%|(?!to\b|of\b)[°$€£]?[^\s\d.,;:()[\]±~+\-−–/%][^\s\d,;:()[\]±~\-−–]{0,15}\d?|/[a-z]{1,8}|[°$€£])`;
const NUMBER_AND_UNIT = String.raw`(${NUMBER})(?:\s?(${UNIT}))?`;
const VALUE = new RegExp(
  String.raw`^([~≈]?)\s*([$€£]?)${NUMBER_AND_UNIT}(?:\s*(?:±|\+/-)\s*${NUMBER_AND_UNIT}|\s*[([]\s*(?:±\s*${NUMBER_AND_UNIT}|${NUMBER_AND_UNIT}\s*(?:[-–,]|to|\.\.)\s*${NUMBER_AND_UNIT})\s*[)\]])?$`,
  "i",
);

function toNumber(text: string): FigureNumber {
  const value = Number(text.replaceAll(",", "").replaceAll("−", "-"));
  const size = Math.abs(value);
  // Further out, the steps of an axis are no longer exact numbers.
  return size === 0 || (size < 1e100 && size > 1e-100)
    ? { value, text }
    : refuse(`${quoted(text)} is too large or too small to draw.`);
}

const quoted = (text: string) => `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`;
const decimals = (text: string) => /\.(\d+)$/.exec(text)?.[1]?.length ?? 0;

/** The value of a cell and its units, or null when it is not a number. */
function readValue(cell: string): { value: FigureValue; units: ReadonlyArray<string> } | null {
  const match = VALUE.exec(cell.replace(/—/g, "–"));
  if (match === null) return null;
  const [, tilde, currency, middle = "", unit, plus, plusUnit, inner, innerUnit] = match;
  const [low, lowUnit, high, highUnit] = match.slice(9);
  const main = toNumber(middle);
  const spread = plus ?? inner;
  const at = (difference: number): FigureNumber => {
    const value = main.value + difference;
    const text = /e/i.test(`${middle}${spread}`)
      ? String(Number(value.toPrecision(6)))
      : value.toFixed(Math.min(20, Math.max(decimals(middle), decimals(spread ?? ""))));
    return { value, text: withThousands(text) };
  };
  const ends =
    spread !== undefined
      ? [at(-Math.abs(toNumber(spread).value)), at(Math.abs(toNumber(spread).value))]
      : low !== undefined && high !== undefined
        ? [toNumber(low), toNumber(high)].sort((a, b) => a.value - b.value)
        : null;
  return {
    value: {
      ...main,
      range: ends === null ? null : { low: ends[0]!, high: ends[1]! },
      isEstimate: tilde !== "",
    },
    units: [currency, unit, plusUnit, innerUnit, lowUnit, highUnit].filter(
      (found): found is string => found !== undefined && found !== "",
    ),
  };
}

const withThousands = (text: string) => {
  const [whole = "", ...rest] = text.split(/(?=[.e])/);
  return whole.replace(/\B(?=(?:\d{3})+$)/g, ",") + rest.join("");
};

/** The line below the head of a table. Two regular expressions, or a long line takes minutes. */
const isRule = (line: string) =>
  /^[\s|:+=\-–—]+$/.test(line) && (/[-=–—]{2}/.test(line) || /^\s*\|/.test(line));

function splitCells(line: string): string[] {
  if (/(?<!\\)\|/.test(line)) {
    const inner = line
      .trim()
      .replace(/^\|/, "")
      .replace(/(?<!\\)\|$/, "");
    return inner.split(/(?<!\\)\|/).map((cell) => cell.replaceAll("\\|", "|").trim());
  }
  if (line.trim().includes("\t")) return line.split("\t").map((cell) => cell.trim());
  return line.trim().split(/ {2,}/);
}

/**
 * A long cell uses up the gap behind it, and agents then leave one space: "11.9 (11-13) 1.3", or
 * "Phone test needs you".
 */
const splitTight = (cells: string[]): string[] =>
  cells.flatMap((cell, index) => cell.split(index === 0 ? BEFORE_STATE : BEFORE_VALUE));
/**
 * Numbers with one space between them, "5.11 4.68", where the head says that they are two. The first
 * column stays whole, as "Model 3" is a name, and "1 000" can be one number.
 */
function splitNumbers(cells: string[], count: number): string[] {
  const all = cells.flatMap((cell, index) => {
    const parts = cell.split(" ");
    const isNumbers = parts.every((part) => readValue(part) !== null || isMissing(part));
    return index > 0 && isNumbers && !/\d \d{3}(?!\S)/.test(cell) ? parts : [cell];
  });
  return all.length === count ? all : cells;
}
const BEFORE_VALUE = /(?<=\d\)) (?=~?\d|-(?:\d|\s|$))/;
const BEFORE_STATE = new RegExp(` (?=(?:${FIGURE_WORK_STATES.join("|")})$)`, "i");

const SETTING = /^\s*(kind|axis|runs)\s*:\s*(.*)$/i;
const FIRST_SETTINGS: ReadonlySet<string> = new Set(["kind", "axis", "runs"]);
const LATER_SETTING = /^\s*(file|log|ranges|goal|rows|columns|contours|colors)\s*:\s*(.*)$/i;
const MARK = /^\s*mark\s+(\S[^:]*?)\s*:\s*(.*)$/i;
const FILE = /^\s*file\s*:\s*(.*)$/i;
const KIND = /^\s*kind\s*:\s*(.*)$/i;
const ONLY_MAP = /^\s*(?:(?:rows|columns|contours|colors)|mark\s+\S[^:]*?)\s*:/i;
const NEW_KIND = /^\s*kind\s*:\s*(?:points|histogram|boxes|map)\s*$/i;
/** A line that says what a name means, also with the texts lined up behind the names. */
const isNamed = (line: string, isNew = false) =>
  SETTING.test(line) ||
  (isNew && (LATER_SETTING.test(line) || MARK.test(line))) ||
  (!line.includes("|") && splitCells(line)[0]!.endsWith(":"));

/** A head that starts with a gap or a stroke: its first column has no name. */
const NAMELESS = /^(?:\s{2}|\s*\|)/;

/** The head of a table with one column of numbers, whose first column has no name. */
const isLoneName = (line: string, next: string | undefined) => {
  const below = next === undefined ? [] : splitCells(next);
  return NAMELESS.test(line) && below.length === 2 && isFigureCell(below[1]!);
};

interface TableLines {
  readonly first: number;
  readonly last: number;
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
  /** How many of its cells are numbers or states. */
  readonly score: number;
}

/** The run of lines with columns that holds the most numbers. */
function findTable(lines: ReadonlyArray<string>, isNew = false): TableLines | null {
  let best: TableLines | null = null;
  let bestScore = -1;
  for (let first = 0; first < lines.length; first += 1) {
    const rows: string[][] = [];
    let last = first;
    let names: ReadonlySet<string> = new Set();
    for (; last < lines.length; last += 1) {
      const line = lines[last]!;
      if (rows.length === 1 && isRule(line)) continue;
      const cells = splitCells(line);
      if (rows.length === 0 && cells.length === 1 && isLoneName(line, lines[last + 1]))
        cells.unshift("");
      const name = nameOf(line);
      if (cells.length < 2 || isNamed(line, isNew) || (name !== undefined && names.has(name)))
        break;
      if (rows.length === 0) names = new Set(cells.map(key));
      const isShort = rows.length > 0 && cells.length < rows[0]!.length;
      const tight = isShort ? splitTight(cells) : cells;
      rows.push(isShort ? splitNumbers(tight, rows[0]!.length) : tight);
    }
    if (rows.length === 0) continue;
    const head = rows[0]!;
    if (rows[1]?.length === head.length + 1 && NAMELESS.test(lines[first]!)) head.unshift("");
    const score = rows
      .slice(1)
      .reduce((sum, cells) => sum + cells.slice(1).filter(isFigureCell).length, 0);
    if (score > bestScore) {
      best = { first, last, rows, score };
      bestScore = score;
    }
    first = last;
  }
  return best;
}

/**
 * A line of the table that was read as something else: values would be missing without a word.
 * What a broken line looks like cannot be listed, so any other text needs an empty line.
 */
function tornLine(lines: ReadonlyArray<string>, { first, last }: TableLines, isNew: boolean) {
  const beside = (from: number, step: number) => {
    const found: string[] = [];
    for (let index = from; (lines[index] ?? "").trim() !== ""; index += step) {
      const line = lines[index]!;
      if (isNamed(line, isNew) || nameOf(line) !== undefined || isRule(line)) break;
      found.push(line);
    }
    return found;
  };
  // Above stands a caption as a rule. Only a head further up makes a line one of the table.
  const above = beside(first - 1, -1);
  const head = above.findLastIndex((line) => splitCells(line).length > 1);
  return above.slice(0, Math.max(0, head)).find((line) => /\d/.test(line)) ?? beside(last, 1)[0];
}

const key = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();
const nameEnd = (line: string) => line.search(/:(?=\s|$)/);
const nameOf = (line: string) => {
  const end = nameEnd(line);
  return end < 1 ? undefined : key(line.slice(0, end));
};
const isState = (cell: string): cell is FigureWorkState =>
  FIGURE_WORK_STATES.some((state) => state === key(cell));
const isFigureCell = (cell: string) => isState(cell) || readValue(cell) !== null;

const SHORT_UNITS: Readonly<Record<string, string>> = {
  seconds: "s",
  second: "s",
  sec: "s",
  milliseconds: "ms",
  microseconds: "µs",
  nanoseconds: "ns",
  minutes: "min",
  hours: "h",
  percent: "%",
};
/** Other ways to write a unit, only to compare with. */
const UNIT_ALIASES: Readonly<Record<string, string>> = {
  kilobytes: "kb",
  megabytes: "mb",
  gigabytes: "gb",
  degrees: "°",
  times: "x",
  secs: "s",
  msec: "ms",
  minute: "min",
  mins: "min",
  hour: "h",
  hrs: "h",
  req: "request",
  reqs: "request",
  tok: "token",
  op: "operation",
  ops: "operation",
  usd: "$",
  eur: "€",
};
const plainUnit = (unit: string) =>
  SHORT_UNITS[key(unit)] ?? UNIT_ALIASES[key(unit)] ?? key(unit).replace(/(?<=\p{L}{3})s$/u, "");
const perParts = (unit: string) => unit.split(/\s*\/\s*|\s+per\s+/i);
/** Whether "Time (seconds, average)" or "Load (requests per second)" speaks of the values' unit. */
const saysUnit = (bracket: string, unit: string) =>
  bracket.split(/[,;]/).some((text) => {
    const said = perParts(text.trim());
    return perParts(unit).every((part, index) =>
      (said[index] ?? "").split(/\s+/).some((word) => plainUnit(word) === plainUnit(part)),
    );
  });
const COUNT = /\b(?:count|counts|number of|no unit|unitless)\b/i;

function bounded(what: string, text: string, max: number): string {
  return text.length <= max
    ? text
    : refuse(`${what} is longer than ${max} letters: ${quoted(text)}.`);
}

/** The figure of a block's text, or why it is not drawn. `files` gives the text of a named file. */
export function readFigure(
  source: string,
  files: (path: string) => FigureFile | undefined = () => undefined,
): Figure | WaitingFigure | RefusedFigure {
  try {
    return read(source, files);
  } catch (error) {
    if (error instanceof Error && error.cause === REFUSED)
      return { kind: "refused", reason: error.message };
    throw error;
  }
}

function read(
  source: string,
  files: (path: string) => FigureFile | undefined,
): Figure | WaitingFigure {
  if (source.length > MAX_FIGURE_BYTES)
    return refuse(`The block is longer than ${MAX_FIGURE_BYTES / 1024} KB.`);
  const lines = source
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    .replaceAll("\u00a0", " ")
    // Control and invisible letters can make a name read as another one.
    .replace(/[^\P{C}\n\t]/gu, "")
    .split("\n");
  const waiting = new Set<string>();
  const textOf = (path: string) => {
    if (path.length > MAX_PATH) return refuse(`The path of the file is longer than ${MAX_PATH}.`);
    if (!/\.(?:csv|tsv|txt)$/i.test(path))
      return refuse(`The file ${quoted(path)} is not a .csv, .tsv or .txt file.`);
    const file = files(path);
    if (file === undefined) waiting.add(path);
    else if ("problem" in file) return refuse(file.problem);
    else if (file.text.length > MAX_FIGURE_FILE_BYTES)
      return refuse(`The file ${fileName(path)} is larger than 1 MB.`);
    return file?.text;
  };
  const parts = splitPanels(lines);
  if (parts === null) {
    const figure = readPart(lines, textOf, null);
    if (figure !== null) return figure;
    return { kind: "waiting", files: [...waiting] };
  }
  if (parts.panels.length > MAX_FIGURE_PANELS)
    return refuse(
      `The figure has ${parts.panels.length} panels; it shows at most ${MAX_FIGURE_PANELS}.`,
    );
  const shared = readWords([parts.shared], new Set(), true);
  const known = new Set<string>();
  const texts = [shared.caption];
  const panels: FigurePanel[] = [];
  for (const { letter, title, lines: own } of parts.panels) {
    try {
      const figure = readPart(own, textOf, { shared, known });
      if (figure === null) continue;
      if (figure.kind === "work")
        return refuse("A work list stands alone; give it a figure of its own.");
      if (figure.caption !== "") texts.push(`(${letter}) ${figure.caption}`);
      panels.push({ letter, title: bounded("A title", title, MAX_NAME), figure });
    } catch (error) {
      if (error instanceof Error && error.cause === REFUSED)
        return refuse(`Panel (${letter}): ${error.message}`);
      throw error;
    }
  }
  const caption = bounded("The caption", texts.join(" ").trim(), MAX_CAPTION);
  if (caption === "") return refuse(NO_CAPTION);
  if (waiting.size > 0) return { kind: "waiting", files: [...waiting] };
  const stranger = shared.unknown.find((name) => !known.has(key(name)));
  if (stranger !== undefined)
    return refuse(`${quoted(stranger)} is explained, but no panel has that name.`);
  return { kind: "panels", caption, panels };
}

const fileName = (path: string) => quoted(path.split(/[\\/]/).at(-1)!);

interface PanelLines {
  readonly letter: string;
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
}

/** The lines below "(a) Title", "(b) Title" and so on; null for a figure of one part. */
function splitPanels(
  lines: ReadonlyArray<string>,
): { readonly shared: ReadonlyArray<string>; readonly panels: ReadonlyArray<PanelLines> } | null {
  const starts: number[] = [];
  for (const [index, line] of lines.entries()) {
    const letter = String.fromCharCode(97 + starts.length);
    if (line.trimStart().startsWith(`(${letter})`) && splitCells(line).length === 1)
      starts.push(index);
  }
  if (starts.length < 2) return null;
  const panels = starts.map((start, index) => ({
    letter: String.fromCharCode(97 + index),
    title: lines[start]!.trim().slice(3).trim(),
    lines: lines.slice(start + 1, starts[index + 1]),
  }));
  // A caption can have such lines too, all above or all below the one table.
  const hasNumbers = (panel: PanelLines) =>
    panel.lines.some((line) => FILE.test(line)) || (findTable(panel.lines)?.rows.length ?? 0) > 1;
  if (!panels.slice(0, -1).some(hasNumbers)) return null;
  return { shared: lines.slice(0, starts[0]), panels };
}

interface Words {
  readonly caption: string;
  readonly settings: ReadonlyMap<string, string>;
  readonly meanings: ReadonlyMap<string, string>;
  /** The names in `meanings` that are not written in the table. */
  readonly unknown: ReadonlyArray<string>;
  readonly marks: ReadonlyArray<readonly [name: string, places: string]>;
}

const NO_CAPTION =
  "The caption is missing: a first paragraph that says what the figure shows and which direction is better.";

/** Everything around the table: the caption, the settings and what the names mean. */
function readWords(
  parts: ReadonlyArray<ReadonlyArray<string>>,
  written: ReadonlySet<string>,
  isNew: boolean,
): Words {
  const settings = new Map<string, string>();
  const meanings = new Map<string, string>();
  const unknown: string[] = [];
  const marks: Array<[string, string]> = [];
  const captions: string[] = [];
  const paragraphs = parts.flatMap((part) =>
    part
      .join("\n")
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.split("\n").filter((line) => line.trim() !== "")),
  );
  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) continue;
    let write: ((text: string) => void) | null = null;
    const caption: string[] = [];
    for (const line of paragraph) {
      const name = nameOf(line);
      const known = name !== undefined && written.has(name);
      const mayBeCaption = !known && write === null && captions.length === 0;
      const mark = isNew && !known ? MARK.exec(line) : null;
      if (mark !== null) {
        const entry: [string, string] = [mark[1]!, mark[2]!];
        marks.push(entry);
        write = (more) => (entry[1] += ` ${more}`);
        continue;
      }
      // The words of the first figures always count; the later ones never where a caption can stand.
      const setting =
        SETTING.exec(line) ??
        (!known && (isNew || !mayBeCaption) ? LATER_SETTING.exec(line) : null);
      if (setting === null && mayBeCaption) {
        caption.push(line.trim());
        continue;
      }
      const target = setting === null ? meanings : settings;
      const at = setting === null ? name : key(setting[1]!);
      if (at === undefined) {
        // A wrapped line goes on with the one before it, and a second paragraph with the caption.
        if (write === null) caption.push(line.trim());
        else write(line.trim());
        continue;
      }
      if (setting === null && !known) unknown.push(line.slice(0, nameEnd(line)).trim());
      const text = setting === null ? line.slice(nameEnd(line) + 1).trim() : setting[2]!.trim();
      target.set(at, text);
      // What follows a path is not a part of it.
      if (setting !== null && at === "file") write = null;
      else write = (more) => target.set(at, `${target.get(at)} ${more}`.trim());
    }
    if (caption.length > 0) captions.push(caption.join(" "));
  }
  return {
    caption: captions.join(" ").replace(/\s+/g, " ").trim(),
    settings,
    meanings,
    unknown,
    marks,
  };
}

const KINDS = ["lines", "bars", "points", "histogram", "boxes", "map", "work"] as const;
type Kind = (typeof KINDS)[number];
const KIND_NAMES: Readonly<Record<Kind, string>> = {
  lines: "A line figure",
  bars: "A bar figure",
  points: "A figure of points",
  histogram: "A histogram",
  boxes: "A figure of boxes",
  map: "A map",
  work: "A work list",
};
/** What each kind can use besides Kind, Axis and Runs, which the first kinds take without a word. */
const USED: Readonly<Record<Kind, ReadonlyArray<string>>> = {
  lines: ["file", "log", "ranges", "goal"],
  bars: ["file", "goal"],
  points: ["file", "log", "goal"],
  histogram: ["file"],
  boxes: ["file", "goal"],
  map: ["file", "rows", "columns", "contours", "colors"],
  work: [],
};

/** One figure, or one panel; null while its file is not there yet. */
function readPart(
  lines: ReadonlyArray<string>,
  textOf: (path: string) => string | undefined,
  panel: { readonly shared: Words; readonly known: Set<string> } | null,
): Exclude<Figure, PanelsFigure> | null {
  const isNew =
    panel !== null ||
    lines.some((line) => NEW_KIND.test(line)) ||
    (lines.some((line) => FILE.test(line)) && (findTable(lines)?.rows.length ?? 0) < 2);
  const path = isNew
    ? lines
        .map((line) => FILE.exec(line)?.[1]?.trim())
        .find((found) => found !== undefined && found !== "")
    : undefined;
  const written = findTable(lines, isNew);
  if (path === undefined && (written === null || written.rows.length < 2))
    return refuse(
      `The table is missing: a line with the names, then lines with numbers, its columns split by two or more spaces${isNew ? "; or a line File: with the path of a CSV file" : ""}.`,
    );
  if (path !== undefined && written !== null && written.rows.length > 1 && written.score > 0)
    return refuse("There are both a table and a File; keep one.");
  const inBlock = path === undefined ? written : null;
  if (inBlock !== null) {
    const torn = tornLine(lines, inBlock, isNew);
    if (torn !== undefined)
      return refuse(
        `The line ${quoted(torn.trim())} beside the table is not split like it; put two or more spaces between its columns, or an empty line around other text.`,
      );
  }
  const text = path === undefined ? undefined : textOf(path);
  const around =
    inBlock === null ? [lines] : [lines.slice(0, inBlock.first), lines.slice(inBlock.last)];
  const wanted = key(
    lines.map((line) => KIND.exec(line)?.[1]).findLast((found) => found !== undefined) ??
      // No other kind uses these words, so a map that does not name its kind is still one.
      (path !== undefined && lines.some((line) => ONLY_MAP.test(line))
        ? "map"
        : panel?.shared.settings.get("kind")) ??
      "",
  );
  const isMap = wanted === "map";
  const fromFile = text === undefined || isMap ? [] : readCells(text);
  // A script writes a histogram's values as one column, without counting them.
  const isBare = wanted === "histogram" && fromFile.every((row) => row.length === 1);
  const table: ReadonlyArray<ReadonlyArray<string>> =
    inBlock?.rows ??
    (isBare ? fromFile.map((row, index) => [index === 0 ? "" : String(index), ...row]) : fromFile);
  if (text !== undefined && !isMap && table.length < 2)
    return refuse(
      `The file ${fileName(path!)} needs a line with the names, then lines of numbers.`,
    );
  const head = table[0] ?? [];
  const rows = table.slice(1);
  if (rows.length > MAX_FIGURE_ROWS)
    return refuse(`The table has more than ${MAX_FIGURE_ROWS} lines.`);
  const cells = (index: number) => rows.map((row) => row[index] ?? "");
  const words = readWords(around, new Set(isMap ? [] : [...head, ...cells(0)].map(key)), isNew);
  const caption = bounded("The caption", words.caption, MAX_CAPTION);
  if (caption === "" && panel === null) return refuse(NO_CAPTION);

  const states = head.findIndex((name) => key(name) === "state");
  const kind = (wanted || (states > 0 ? "work" : "lines")) as Kind;
  if (!KINDS.includes(kind))
    return refuse(
      `Kind is ${quoted(kind)}; it can be ${KINDS.slice(0, -1).join(", ")} or ${KINDS.at(-1)}.`,
    );
  if (kind === "work" && panel !== null)
    return refuse("A work list stands alone; give it a figure of its own.");
  const settings = new Map(
    [...(panel?.shared.settings ?? [])].filter(
      ([name]) => FIRST_SETTINGS.has(name) || USED[kind].includes(name),
    ),
  );
  for (const [name, value] of words.settings) {
    const isFirst = FIRST_SETTINGS.has(name);
    const isUsed = isFirst
      ? name !== "runs" || !["histogram", "boxes", "map"].includes(kind)
      : USED[kind].includes(name);
    if (!isUsed)
      return refuse(
        `${KIND_NAMES[kind]} does not use "${name[0]!.toUpperCase()}${name.slice(1)}:"${name === "runs" ? "; say it in the caption" : ""}.`,
      );
    settings.set(name, value);
  }
  if (kind !== "map" && words.marks.length > 0)
    return refuse(`${KIND_NAMES[kind]} does not use "Mark"; it is for maps.`);

  if (kind === "map") {
    const axis = readAxis(settings, NO_UNITS);
    const marks = [...(panel?.shared.marks ?? []), ...words.marks];
    const grid =
      inBlock === null
        ? text === undefined
          ? null
          : readGrid(readCells(text), false, `of ${fileName(path!)}`)
        : readGrid(inBlock.rows, true, "of the map");
    for (const [name] of marks) panel?.known.add(key(name));
    const meaningOf = meaningsOf(
      words,
      panel?.shared ?? null,
      marks.map(([name]) => name),
      "no mark",
    );
    if (grid === null) return null;
    return {
      kind,
      caption,
      ...axis,
      ...readMap(grid, settings, marks, meaningOf),
      file: path ?? null,
    };
  }
  if (path !== undefined && text === undefined) {
    readAxis(settings, NO_UNITS);
    return null;
  }

  for (const [index, row] of rows.entries()) {
    const isSpaced = inBlock === null || !/[|\t]/.test(lines[inBlock.first]!);
    if (row.length > head.length || (isSpaced && row.length < head.length))
      return refuse(
        `Line ${index + 1} of the table (${quoted(row[0]!)}) has ${row.length} columns, its head has ${head.length}; write - where a value is missing.`,
      );
  }
  const names = kind === "work" ? cells(0) : head.slice(1);
  const seen = new Set<string>();
  for (const name of names) {
    if (name === "")
      return refuse(kind === "work" ? "A line has no name." : "A column has no name.");
    if (seen.has(key(name))) return refuse(`The name ${quoted(name)} is there twice.`);
    seen.add(key(name));
    panel?.known.add(key(name));
    bounded("A name", name, MAX_NAME);
  }
  // The columns and states of a work list mean the same everywhere, so their text is left out.
  const isWorkWord = (name: string) =>
    kind === "work" && (isState(name) || head.some((column) => key(column) === key(name)));
  const meaningOf = meaningsOf(
    words,
    panel?.shared ?? null,
    names,
    kind === "work" ? "no line of the table" : "no column of values",
    isWorkWord,
  );

  if (kind === "work") return readWork(caption, head, rows, states, meaningOf);

  if (kind === "histogram" && names.length > 1)
    return refuse("A histogram shows one column of values; give each its own panel.");
  if (names.length > MAX_FIGURE_SERIES)
    return refuse(
      `The table has ${names.length} columns of values; a figure shows at most ${MAX_FIGURE_SERIES}.`,
    );
  const units = new Set<string>();
  let hasBareValue = false;
  let count = 0;
  const series = names.map((name, column): FigureSeries => ({
    name,
    meaning: meaningOf(name),
    values: cells(column + 1).map((cell, index) => {
      if (isMissing(cell)) return null;
      const found = readValue(cell);
      if (found === null)
        return refuse(
          `${quoted(cell)} in the column ${quoted(name)}, line ${index + 1}, is not a number; write 4.5, 4.5 (4.2-4.7) or -.`,
        );
      count += 1;
      for (const unit of found.units) units.add(unit);
      hasBareValue ||= found.units.length === 0 && found.value.value !== 0;
      return found.value;
    }),
  }));
  if (count === 0) return refuse("The table has no numbers.");
  const goal = settings.get("goal");
  const goalValue = goal === undefined ? null : readValue(goal);
  if (goal !== undefined && (goalValue === null || goalValue.value.range !== null))
    return refuse(`Goal is ${quoted(goal)}; write one number.`);
  for (const unit of goalValue?.units ?? []) units.add(unit);
  const [unit = "", otherUnit] = units;
  if (otherUnit !== undefined || (unit !== "" && hasBareValue))
    return refuse(
      otherUnit === undefined
        ? `Some values have the unit ${quoted(unit)} and others have none; write all in one unit.`
        : `The values have different units, ${quoted(unit)} and ${quoted(otherUnit)}; write all in one unit.`,
    );
  const { axis, unit: shortUnit } = readAxis(settings, units);
  if (kind === "histogram" || kind === "boxes") checkRuns(kind, cells(0), series);
  const log = readLog(settings.get("log"));
  const ranges = key(settings.get("ranges") ?? "bars");
  if (ranges !== "bars" && ranges !== "band")
    return refuse(`Ranges is ${quoted(ranges)}; it can be bars or band.`);
  const hasRange = series.some((one) => one.values.some((value) => value?.range != null));
  if (ranges === "band" && !hasRange)
    return refuse("A band needs ranges in the table, as in 4.5 (4.2-4.7).");
  if (log.y) checkAboveZero(series, goalValue?.value ?? null);
  const xValues = kind === "points" || log.x ? readPlaces(cells(0), kind, log.x) : null;
  return {
    kind,
    caption,
    axis,
    unit: shortUnit,
    xLabel: bounded("The name of the first column", head[0]!, MAX_NAME),
    x: cells(0).map((name) => bounded("A name", name, MAX_NAME)),
    runs: bounded("Runs", settings.get("runs") ?? "", MAX_NAME),
    series,
    xValues,
    log,
    isBand: ranges === "band",
    goal: goalValue?.value ?? null,
  };
}

/** The label of the values, with their unit in it, and the short unit for a value in a text. */
function readAxis(
  settings: ReadonlyMap<string, string>,
  units: ReadonlySet<string>,
): { readonly axis: string; readonly unit: string } {
  const [unit = ""] = units;
  const axis = bounded("Axis", settings.get("axis") ?? "", MAX_NAME);
  if (axis === "")
    return refuse(
      'The line "Axis:" is missing: what the values are, as in "Axis: Time (seconds)"; a map needs it too.',
    );
  const bracket = /[([]([^()[\]]+)[)\]]\s*$/.exec(axis)?.[1]?.trim();
  if (bracket === undefined && unit === "" && !COUNT.test(axis))
    return refuse(
      `Axis has no unit: write it in brackets, as in "${axis.slice(0, 40)} (seconds)", or "(no unit)".`,
    );
  if (bracket !== undefined && unit !== "" && !saysUnit(bracket, unit))
    return refuse(
      `The values have the unit ${quoted(unit)}, but Axis says ${quoted(bracket)}; write both in one unit.`,
    );
  const isCount = bracket === undefined || COUNT.test(bracket) || /\d/.test(bracket);
  return {
    axis: bracket === undefined && unit !== "" ? `${axis} (${unit})` : axis,
    unit: unit || (isCount ? "" : (SHORT_UNITS[key(bracket)] ?? bracket)),
  };
}
const NO_UNITS: ReadonlySet<string> = new Set();

/** What the names mean, once it is sure that each explained name is there. */
function meaningsOf(
  words: Words,
  shared: Words | null,
  names: ReadonlyArray<string>,
  missing: string,
  isKnownWord: (name: string) => boolean = () => false,
): (name: string) => string {
  const seen = new Set(names.map(key));
  const stranger = [...words.unknown, ...words.meanings.keys()].find(
    (name) => !seen.has(key(name)) && !isKnownWord(name),
  );
  if (stranger !== undefined)
    return refuse(`${quoted(stranger)} is explained, but ${missing} has that name.`);
  return (name) =>
    bounded(
      `The meaning of ${quoted(name)}`,
      words.meanings.get(key(name)) ?? shared?.meanings.get(key(name)) ?? "",
      MAX_MEANING,
    );
}

/** A first column of measured values would be lost as names, without a word. */
function checkRuns(
  kind: "histogram" | "boxes",
  names: ReadonlyArray<string>,
  series: ReadonlyArray<FigureSeries>,
) {
  const numbers = names.map((name) => readValue(name)?.value.value ?? null);
  if (
    numbers.every((value) => value !== null) &&
    numbers.some(
      (value, index) => !Number.isInteger(value) || (index > 0 && value! <= numbers[index - 1]!),
    )
  )
    return refuse(
      `The first column of ${kind === "histogram" ? "a histogram" : "boxes"} counts the runs: 1, 2, 3; it cannot hold values.`,
    );
  if (series.some((one) => one.values.some((value) => value?.range != null)))
    return refuse(`${KIND_NAMES[kind]} needs each value alone, without a range.`);
}

function readLog(text: string | undefined): PlotFigure["log"] {
  if (text === undefined) return { x: false, y: false };
  const sides = key(text);
  if (!/^(?:x|y|x(?: |, ?| and )y|both)$/.test(sides))
    return refuse(`Log is ${quoted(text)}; it can be x, y or x and y.`);
  return { x: sides !== "y", y: sides !== "x" };
}

function checkAboveZero(series: ReadonlyArray<FigureSeries>, goal: FigureNumber | null) {
  const low = (value: FigureValue | null) =>
    value === null
      ? null
      : value.range !== null && value.range.low.value < value.value
        ? value.range.low
        : value;
  const found = [goal, ...series.flatMap((one) => one.values.map(low))].find(
    (value) => value !== null && value.value <= 0,
  );
  if (found) refuse(`Log: y needs values above zero, and ${quoted(found.text)} is not.`);
}

/** The first column as places on an axis. */
function readPlaces(names: ReadonlyArray<string>, kind: Kind, isLog: boolean) {
  const places = names.map((name) => {
    const found = readValue(name);
    if (found === null || found.value.range !== null)
      return refuse(
        `${quoted(name)} in the first column is not a number; ${kind === "points" ? "points need" : "Log: x needs"} one there.`,
      );
    if (isLog && found.value.value <= 0)
      return refuse(`Log: x needs numbers above zero, and ${quoted(name)} is not.`);
    return found.value.value;
  });
  if (kind !== "points" && places.some((place, index) => index > 0 && place <= places[index - 1]!))
    return refuse("Log: x needs the first column in rising order.");
  return places;
}

/** The side of a map from "Pixel row, 32 to 0", its cells counted where no numbers are given. */
function readSide(
  what: string,
  text: string,
  names: ReadonlyArray<string> | null,
  count: number,
): FigureSide {
  const numbers = new RegExp(String.raw`^(.*?),?\s*(${NUMBER}) to (${NUMBER})$`, "i").exec(text);
  const label = bounded(what, (numbers?.[1] ?? text).trim(), MAX_NAME);
  if (numbers === null) return { label, names, count, from: 0, to: count };
  if (names !== null) return refuse(`${what} has both names and numbers; keep one.`);
  const [from, to] = [toNumber(numbers[2]!).value, toNumber(numbers[3]!).value];
  return from === to
    ? refuse(`${what} goes from ${quoted(numbers[2]!)} to the same number.`)
    : { label, names, count, from, to };
}

const numbersIn = (text: string) =>
  text
    .split(/[\s,;]+/)
    .filter((part) => part !== "")
    .map((part) =>
      PLAIN_NUMBER.test(part)
        ? toNumber(part).value
        : refuse(`${quoted(part)} is not a plain number.`),
    );

function readMap(
  grid: FigureGrid,
  settings: ReadonlyMap<string, string>,
  marks: Words["marks"],
  meaningOf: (name: string) => string,
): Pick<MapFigure, "rows" | "columns" | "values" | "contours" | "marks" | "colors"> {
  const rows = readSide("Rows", settings.get("rows") ?? grid.corner, grid.rowNames, grid.rows);
  const columns = readSide(
    "Columns",
    settings.get("columns") ?? "",
    grid.columnNames,
    grid.columns,
  );
  const contours = [...new Set(numbersIn(settings.get("contours") ?? ""))].sort((a, b) => a - b);
  if (contours.length > MAX_CONTOURS)
    return refuse(`Contours names ${contours.length} values; a map shows at most ${MAX_CONTOURS}.`);
  const colors = settings.get("colors");
  const found = FIGURE_COLORS.find((name) => name === key(colors ?? ""));
  if (colors !== undefined && found === undefined)
    return refuse(
      `Colors is ${quoted(colors)}; it can be ${FIGURE_COLORS.slice(0, -1).join(", ")} or ${FIGURE_COLORS.at(-1)}.`,
    );
  const isInside = (side: FigureSide, at: number) =>
    at >= Math.min(side.from, side.to) && at <= Math.max(side.from, side.to);
  const names = new Map<string, FigureMarks>();
  for (const [name, places] of marks) {
    bounded("A name", name, MAX_NAME);
    if (rows.names !== null || columns.names !== null)
      return refuse("Marks need a map whose rows and columns are counted, not named.");
    const numbers = numbersIn(places);
    if (numbers.length === 0 || numbers.length % 2 === 1)
      return refuse(`Mark ${name} needs pairs of numbers, column then row, as in 10 21, 23 11.`);
    if (numbers.length > 2 * MAX_MARKS)
      return refuse(`Mark ${name} has more than ${MAX_MARKS} places.`);
    const at = Array.from({ length: numbers.length / 2 }, (_, index) => {
      const place = { column: numbers[2 * index]!, row: numbers[2 * index + 1]! };
      return isInside(columns, place.column) && isInside(rows, place.row)
        ? place
        : refuse(`Mark ${name} at ${place.column} ${place.row} is outside the map.`);
    });
    if (names.has(key(name))) return refuse(`The name ${quoted(name)} is there twice.`);
    names.set(key(name), { name, meaning: meaningOf(name), at });
  }
  if (names.size > MAX_MARK_NAMES)
    return refuse(`The map has more than ${MAX_MARK_NAMES} kinds of marks.`);
  return {
    rows,
    columns,
    values: grid.values,
    contours,
    marks: [...names.values()],
    colors: found ?? null,
  };
}

function readWork(
  caption: string,
  head: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
  states: number,
  meaningOf: (name: string) => string,
): WorkFigure {
  const columns = new Map(head.map((name, index) => [key(name), index]));
  if (states < 0)
    return refuse("The column State is missing; a work list has Work, State, Done and Since.");
  const extra = head.find(
    (name, index) => index > 0 && !["state", "done", "since"].includes(key(name)),
  );
  if (extra !== undefined)
    return refuse(
      `The column ${quoted(extra)} is not part of a work list; it has Work, State, Done and Since.`,
    );
  const cell = (row: ReadonlyArray<string>, name: string) => {
    const index = columns.get(name);
    const text = index === undefined ? "" : (row[index] ?? "");
    return isMissing(text) ? "" : text;
  };
  return {
    kind: "work",
    caption,
    rows: rows.map((row): FigureWorkRow => {
      const name = row[0]!;
      const state = key(cell(row, "state"));
      const done = cell(row, "done");
      const count = /^(\d{1,9}) ?(?:of|\/) ?(\d{1,9})$/i.exec(done.replaceAll(",", ""));
      if (!isState(state))
        return refuse(
          `The state of ${quoted(name)} is ${quoted(state)}; it can be ${FIGURE_WORK_STATES.slice(0, -1).join(", ")} or ${FIGURE_WORK_STATES.at(-1)}.`,
        );
      if (done !== "" && (count === null || Number(count[1]) > Number(count[2])))
        return refuse(`Done of ${quoted(name)} is ${quoted(done)}; write it as 5 of 8.`);
      return {
        name,
        meaning: meaningOf(name),
        state,
        done: count === null ? null : { count: Number(count[1]), total: Number(count[2]) },
        since: bounded(`Since of ${quoted(name)}`, cell(row, "since"), MAX_NAME),
      };
    }),
  };
}

interface FigureGrid {
  readonly rows: number;
  readonly columns: number;
  readonly rowNames: ReadonlyArray<string> | null;
  readonly columnNames: ReadonlyArray<string> | null;
  readonly corner: string;
  readonly values: Float64Array;
}

/** The cells of a file: split by commas, semicolons, tabs or spaces, whichever its first line has. */
function readCells(text: string): ReadonlyArray<ReadonlyArray<string>> {
  const lines = text
    .toWellFormed()
    .replace(/[^\P{C}\n\r\t]/gu, "")
    .split(/\r\n?|\n/)
    .filter((line) => line.trim() !== "" && !line.startsWith("#"));
  const first = lines[0] ?? "";
  const mark = [",", ";", "\t"].find((found) => first.includes(found));
  if (mark === undefined) return lines.map((line) => line.trim().split(/\s+/));
  return lines.map((line) =>
    (line.includes('"') ? splitQuoted(line, mark) : line.split(mark)).map((cell) => cell.trim()),
  );
}

function splitQuoted(line: string, mark: string): string[] {
  const cells = [""];
  let isQuoted = false;
  for (const letter of line)
    if (letter === '"') isQuoted = !isQuoted;
    else if (letter === mark && !isQuoted) cells.push("");
    else cells[cells.length - 1] += letter;
  return cells;
}

const PLAIN_NUMBER = /^[-−+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
const isNoValue = (cell: string) => isMissing(cell) || /^[-+]?(?:nan|null|none)$/i.test(cell);
const isRising = (cells: ReadonlyArray<string>) =>
  cells.every(
    (cell, index) =>
      PLAIN_NUMBER.test(cell) && (index === 0 || Number(cell) > Number(cells[index - 1])),
  );

/** A grid of numbers. In a block its first line and column are names, in a file they can be. */
function readGrid(
  lines: ReadonlyArray<ReadonlyArray<string>>,
  isNamed: boolean,
  where: string,
): FigureGrid {
  const [head = []] = lines;
  const isName = (cell: string) => !PLAIN_NUMBER.test(cell) && !isNoValue(cell);
  const firsts = lines.slice(1).map((line) => line[0] ?? "");
  // What a table library writes: an empty corner, and counted lines and columns.
  const isCounted = head[0] === "" && isRising(head.slice(1)) && isRising(firsts);
  if (!isNamed && isName(head[0] ?? "") && !head.slice(1).some(isName) && firsts.some(isName))
    return refuse(
      `The first line ${where} can be names or numbers; name the columns in words, or leave out all names.`,
    );
  const hasHead = isNamed || isCounted || head.some(isName);
  const hasFirst = isNamed || isCounted || firsts.some(isName);
  const body = hasHead ? lines.slice(1) : lines;
  const skip = hasFirst ? 1 : 0;
  const columns = (body[0]?.length ?? 0) - skip;
  if (body.length === 0 || columns < 1) return refuse(`The numbers ${where} are missing.`);
  if (body.length > MAX_MAP_SIDE || columns > MAX_MAP_SIDE)
    return refuse(
      `The grid ${where} has ${body.length} lines and ${columns} columns; a map shows at most ${MAX_MAP_SIDE} of each.`,
    );
  if (hasHead && head.length !== columns + skip && head.length !== columns)
    return refuse(`The first line ${where} has ${head.length} names for ${columns} columns.`);
  const values = new Float64Array(body.length * columns);
  let count = 0;
  for (const [row, line] of body.entries()) {
    const at = `Line ${row + 1 + (hasHead ? 1 : 0)} ${where}`;
    if (line.length !== columns + skip)
      return refuse(`${at} has ${line.length} columns, the first one has ${columns + skip}.`);
    for (let column = 0; column < columns; column += 1) {
      const cell = line[column + skip]!;
      const isEmpty = isNoValue(cell);
      if (!isEmpty && !PLAIN_NUMBER.test(cell))
        return refuse(`${at} holds ${quoted(cell)}, which is not a plain number.`);
      values[row * columns + column] = isEmpty ? NaN : toNumber(cell).value;
      if (!isEmpty) count += 1;
    }
  }
  if (count === 0) return refuse(`The numbers ${where} are missing.`);
  const named = (name: string) => bounded("A name", name, MAX_NAME);
  return {
    rows: body.length,
    columns,
    rowNames: hasFirst ? firsts.slice(0, body.length).map(named) : null,
    columnNames: hasHead ? head.slice(-columns).map(named) : null,
    corner: hasHead && head.length > columns ? head[0]! : "",
    values,
  };
}

const isFigureLanguage = (language: string) => language.toLowerCase() === "figure";
/** What can stand before a fence in a quote or a list. */
const INDENT = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*/;
const MAY_HOLD_FIGURE = /(?:`{3}|~{3})[ \t]*figure(?![^\s])/i;

function openingFence(line: string) {
  const indent = INDENT.exec(line)![0];
  const bare = line.slice(indent.length);
  const mark = /^(?:`{3,}|~{3,})/.exec(bare)?.[0];
  if (mark === undefined) return null;
  const rest = bare.slice(mark.length);
  if (mark.startsWith("`") && rest.includes("`")) return null;
  return { mark, indent: indent.length, isFigure: isFigureLanguage(/\S*/.exec(rest.trim())![0]) };
}

interface FigureBlock {
  readonly source: string;
  /** Where its first line starts in the text. */
  readonly start: number;
  /** The lines of words around it, without those of other blocks. */
  readonly before: ReadonlyArray<string>;
  /** Of those, the ones since the figure before it. */
  readonly since: ReadonlyArray<string>;
  readonly after: ReadonlyArray<string>;
}

function figureBlocks(markdown: string): ReadonlyArray<FigureBlock> {
  const lines = markdown.split("\n");
  const blocks: { source: string; start: number; first: number; last: number }[] = [];
  const isWords = lines.map((line) => line.trim() !== "");
  let offset = 0;
  let open:
    | (NonNullable<ReturnType<typeof openingFence>> & { first: number; start: number })
    | null = null;
  const close = (last: number) => {
    if (open?.isFigure !== true) return;
    const { indent, first, start } = open;
    const source = lines
      .slice(first + 1, last)
      .map((line) => line.slice(/^[ \t>]*/.exec(line.slice(0, indent))![0].length))
      .join("\n");
    blocks.push({ source, start, first, last });
  };
  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const fence = openingFence(line);
      if (fence !== null) open = { ...fence, first: index, start: offset };
      isWords[index] &&= fence === null;
    } else {
      isWords[index] = false;
      const bare = line.replace(/^[ \t>]+/, "").trimEnd();
      if (bare.startsWith(open.mark) && bare === open.mark[0]!.repeat(bare.length)) {
        close(index);
        open = null;
      }
    }
    offset += line.length + 1;
  }
  // A fence without an end runs to the end of the text.
  close(lines.length);
  const words = (from: number, to: number) =>
    lines.slice(from, to).filter((_, index) => isWords[from + index]);
  return blocks.map(({ source, start, first, last }, index) => ({
    source,
    start,
    before: words(0, first),
    since: words((blocks[index - 1]?.last ?? -1) + 1, first),
    after: words(last + 1, lines.length),
  }));
}

/** Where each figure of a text starts, for their numbers when the text is drawn in pieces. */
export const figureStarts = (markdown: string): ReadonlyArray<number> =>
  MAY_HOLD_FIGURE.test(markdown) ? figureBlocks(markdown).map((block) => block.start) : [];

export interface FigureProblem {
  /** Counted from 1, as the app counts them. */
  readonly figure: number;
  /** "refused": it shows as its text. "alone": it is drawn, but the words around it are missing. */
  readonly kind: "refused" | "alone";
  /** A plain sentence. */
  readonly reason: string;
}

const HEADLINE = /^\s*(?:#{1,6}\s+\S|\*\*\S|__\S|<h[1-6][\s>])/;
const isSentence = (line: string) =>
  !/^\s*#{1,6}\s/.test(line) && (line.match(/\p{L}+/gu)?.length ?? 0) >= 3;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

/** What is wrong with the figures of a finished Markdown text: an answer, or a page. */
export function figureProblems(markdown: string): ReadonlyArray<FigureProblem> {
  if (!MAY_HOLD_FIGURE.test(markdown)) return [];
  return figureBlocks(markdown).flatMap((block, index): FigureProblem[] => {
    const read = readFigure(block.source);
    const figure = index + 1;
    if (read.kind === "refused") return [{ figure, kind: "refused", reason: read.reason }];
    const hasHeadline = block.before.some((line) => HEADLINE.test(line));
    const near = block.since.slice(block.since.findLastIndex((line) => HEADLINE.test(line)) + 1);
    const isTold =
      block.after.some(isSentence) ||
      (hasHeadline && near.some((line) => isSentence(line) && !LIST_ITEM.test(line)));
    const missing = [
      ...(hasHeadline ? [] : ["a heading or a bold first line above it"]),
      ...(isTold ? [] : ["a sentence below it that says what it means"]),
    ];
    return missing.length === 0
      ? []
      : [{ figure, kind: "alone", reason: `It needs ${missing.join(" and ")}.` }];
  });
}

/** What the agent is told about the figures of its last answer; empty when they are fine. */
export function figureProblemsNote(problems: ReadonlyArray<FigureProblem>): string {
  return problems
    .slice(0, 8)
    .map(({ figure, kind, reason }) =>
      kind === "refused"
        ? `Figure ${figure} of your last answer was not drawn: ${reason}`
        : `Figure ${figure} of your last answer stands alone. ${reason}`,
    )
    .join("\n");
}
