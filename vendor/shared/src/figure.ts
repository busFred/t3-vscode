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
  readonly kind: "lines" | "bars";
  readonly caption: string;
  /** The label of the values' axis, with its unit. */
  readonly axis: string;
  /** Short, for a value in a text: `s`, or empty for a count. */
  readonly unit: string;
  readonly xLabel: string;
  readonly x: ReadonlyArray<string>;
  readonly runs: string;
  readonly series: ReadonlyArray<FigureSeries>;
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

export type Figure = PlotFigure | WorkFigure;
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
const BEFORE_VALUE = /(?<=\d\)) (?=~?\d|-(?:\d|\s|$))/;
const BEFORE_STATE = new RegExp(` (?=(?:${FIGURE_WORK_STATES.join("|")})$)`, "i");

const SETTING = /^\s*(kind|axis|runs)\s*:\s*(.*)$/i;
/** A line that says what a name means, also with the texts lined up behind the names. */
const isNamed = (line: string) =>
  SETTING.test(line) || (!line.includes("|") && splitCells(line)[0]!.endsWith(":"));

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
}

/** The run of lines with columns that holds the most numbers. */
function findTable(lines: ReadonlyArray<string>): TableLines | null {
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
      if (cells.length < 2 || isNamed(line) || (name !== undefined && names.has(name))) break;
      if (rows.length === 0) names = new Set(cells.map(key));
      const isShort = rows.length > 0 && cells.length < rows[0]!.length;
      rows.push(isShort ? splitTight(cells) : cells);
    }
    if (rows.length === 0) continue;
    const head = rows[0]!;
    if (rows[1]?.length === head.length + 1 && NAMELESS.test(lines[first]!)) head.unshift("");
    const score = rows
      .slice(1)
      .reduce((sum, cells) => sum + cells.slice(1).filter(isFigureCell).length, 0);
    if (score > bestScore) {
      best = { first, last, rows };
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
function tornLine(lines: ReadonlyArray<string>, { first, last }: TableLines) {
  const beside = (from: number, step: number) => {
    const found: string[] = [];
    for (let index = from; (lines[index] ?? "").trim() !== ""; index += step) {
      const line = lines[index]!;
      if (isNamed(line) || nameOf(line) !== undefined || isRule(line)) break;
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

/** The figure of a block's text, or why it is not drawn. */
export function readFigure(source: string): Figure | RefusedFigure {
  try {
    return read(source);
  } catch (error) {
    if (error instanceof Error && error.cause === REFUSED)
      return { kind: "refused", reason: error.message };
    throw error;
  }
}

function read(source: string): Figure {
  if (source.length > MAX_FIGURE_BYTES)
    return refuse(`The block is longer than ${MAX_FIGURE_BYTES / 1024} KB.`);
  const lines = source
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    .replaceAll("\u00a0", " ")
    // Control and invisible letters can make a name read as another one.
    .replace(/[^\P{C}\n\t]/gu, "")
    .split("\n");
  const table = findTable(lines);
  if (table === null || table.rows.length < 2)
    return refuse(
      "The table is missing: a line with the names, then lines with numbers, its columns split by two or more spaces.",
    );
  const torn = tornLine(lines, table);
  if (torn !== undefined)
    return refuse(
      `The line ${quoted(torn.trim())} beside the table is not split like it; put two or more spaces between its columns, or an empty line around other text.`,
    );
  const head = table.rows[0]!;
  const rows = table.rows.slice(1);
  if (rows.length > MAX_FIGURE_ROWS)
    return refuse(`The table has more than ${MAX_FIGURE_ROWS} lines.`);
  const cells = (index: number) => rows.map((row) => row[index] ?? "");
  const written = new Set([...head, ...cells(0)].map(key));

  const settings = new Map<string, string>();
  const meanings = new Map<string, string>();
  const unknown: string[] = [];
  const captions: string[] = [];
  const paragraphs = [lines.slice(0, table.first), lines.slice(table.last)].flatMap((part) =>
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
      const setting = SETTING.exec(line);
      const name = nameOf(line);
      const known = name !== undefined && written.has(name);
      if (setting === null && !known && write === null && captions.length === 0) {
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
      write = (more) => target.set(at, `${target.get(at)} ${more}`.trim());
    }
    if (caption.length > 0) captions.push(caption.join(" "));
  }
  const caption = bounded("The caption", captions.join(" ").replace(/\s+/g, " "), MAX_CAPTION);
  if (caption === "")
    return refuse(
      "The caption is missing: a first paragraph that says what the figure shows and which direction is better.",
    );

  const states = head.findIndex((name) => key(name) === "state");
  const kind = key(settings.get("kind") ?? (states > 0 ? "work" : "lines"));
  if (kind !== "lines" && kind !== "bars" && kind !== "work")
    return refuse(`Kind is ${quoted(kind)}; it can be lines, bars or work.`);

  for (const [index, row] of rows.entries()) {
    const isSpaced = !/[|\t]/.test(lines[table.first]!);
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
    bounded("A name", name, MAX_NAME);
  }
  // The columns and states of a work list mean the same everywhere, so their text is left out.
  const isWorkWord = (name: string) =>
    kind === "work" && (isState(name) || head.some((column) => key(column) === key(name)));
  const stranger = [...unknown, ...meanings.keys()].find(
    (name) => !seen.has(name) && !isWorkWord(name),
  );
  if (stranger !== undefined)
    return refuse(
      `${quoted(stranger)} is explained, but ${kind === "work" ? "no line of the table" : "no column of values"} has that name.`,
    );
  const meaningOf = (name: string) =>
    bounded(`The meaning of ${quoted(name)}`, meanings.get(key(name)) ?? "", MAX_MEANING);

  if (kind === "work") {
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
      kind,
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
  const [unit = "", otherUnit] = units;
  if (otherUnit !== undefined || (unit !== "" && hasBareValue))
    return refuse(
      otherUnit === undefined
        ? `Some values have the unit ${quoted(unit)} and others have none; write all in one unit.`
        : `The values have different units, ${quoted(unit)} and ${quoted(otherUnit)}; write all in one unit.`,
    );
  const axis = bounded("Axis", settings.get("axis") ?? "", MAX_NAME);
  if (axis === "")
    return refuse(
      'The line "Axis:" is missing: what the values are, as in "Axis: Time (seconds)".',
    );
  const bracket = /[([]([^()[\]]+)[)\]]\s*$/.exec(axis)?.[1]?.trim();
  if (bracket === undefined && unit === "" && !COUNT.test(axis))
    return refuse(
      `Axis has no unit: write it in brackets, as in "${axis.slice(0, 40)} (seconds)", or "(count)".`,
    );
  if (bracket !== undefined && unit !== "" && !saysUnit(bracket, unit))
    return refuse(
      `The values have the unit ${quoted(unit)}, but Axis says ${quoted(bracket)}; write both in one unit.`,
    );
  const isCount = bracket === undefined || COUNT.test(bracket) || /\d/.test(bracket);
  return {
    kind,
    caption,
    axis: bracket === undefined && unit !== "" ? `${axis} (${unit})` : axis,
    unit: unit || (isCount ? "" : (SHORT_UNITS[key(bracket)] ?? bracket)),
    xLabel: bounded("The name of the first column", head[0]!, MAX_NAME),
    x: cells(0).map((name) => bounded("A name", name, MAX_NAME)),
    runs: bounded("Runs", settings.get("runs") ?? "", MAX_NAME),
    series,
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
