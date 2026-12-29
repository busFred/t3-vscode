/**
 * Draws a figure as a paper prints it: black on white, serif letters of 13px, dashes and marks
 * instead of colors. Pure: a figure and a width in, elements of an SVG out. A wider figure is drawn
 * anew, never scaled, so letters keep their size.
 */
import type {
  Figure,
  FigureNumber,
  FigureSeries,
  FigureValue,
  FigureWorkState,
  PlotFigure,
  WorkFigure,
} from "./figure.ts";

export interface FigureElement {
  readonly tag: "svg" | "g" | "path" | "rect" | "circle" | "text" | "tspan";
  readonly attributes: Readonly<Record<string, string | number>>;
  readonly children: ReadonlyArray<FigureElement | string>;
}

export const FIGURE_FONT = '"Liberation Serif", "Times New Roman", serif';
const SANS_FONT = "system-ui, sans-serif";

export interface FigureFont {
  readonly size: number;
  readonly isBold?: boolean;
  /** The letters of a work list. */
  readonly isSans?: boolean;
}
export type MeasureFigureText = (text: string, font: FigureFont) => number;

export interface FigureBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface FigureDrawing {
  readonly width: number;
  readonly height: number;
  readonly svg: FigureElement;
  /** Where the mouse finds a position, and where each one stands. */
  readonly plot: (FigureBox & { readonly at: ReadonlyArray<number> }) | null;
  /** Where the names stand that hide and show their values. */
  readonly names: ReadonlyArray<FigureBox & { readonly name: string }>;
  /** What the drawing needs said in its caption. */
  readonly notes: ReadonlyArray<string>;
}

export interface FigureDrawingOptions {
  readonly width: number;
  /** Exact widths from the page that shows it; without, they are estimated. */
  readonly measure?: MeasureFigureText;
  readonly sansFont?: string;
  /** The caption below, drawn too, for a picture that leaves the page. */
  readonly number?: number;
  readonly hidden?: ReadonlySet<string>;
  /** The position whose values stand in the legend. */
  readonly at?: number | null;
  /** The name whose values stay dark while the others turn pale. */
  readonly focus?: string | null;
  readonly maxHeight?: number;
}

const LETTER = 13;
const SMALL = 12;
const LINE = 17;
const GRAY = "#555";
const PALE = 0.22;
/** From here on the names stand at the right of the drawing. */
const SIDE_LEGEND_FROM = 470;
const SAMPLE = 34;

const round = (value: number) => Math.round(value * 100) / 100;

const element = (
  tag: FigureElement["tag"],
  attributes: FigureElement["attributes"],
  ...children: ReadonlyArray<FigureElement | string>
): FigureElement => ({ tag, attributes, children });

const path = (d: string, attributes: FigureElement["attributes"] = {}) =>
  element("path", { d, fill: "none", stroke: "#000", "stroke-width": 0.8, ...attributes });

const label = (
  text: string,
  x: number,
  y: number,
  attributes: FigureElement["attributes"] = {},
): FigureElement => element("text", { x: round(x), y: round(y), ...attributes }, text);

/** Close to the widths of Times, for a place without a page. */
const estimateWidth: MeasureFigureText = (text, { size, isBold, isSans }) => {
  let width = 0;
  for (const letter of text) {
    if (/[\s.,;:'|!iljtf()[\]/I-]/.test(letter)) width += 0.32;
    else if (/[mwMW%@]/.test(letter)) width += 0.86;
    else if (/[A-Z]/.test(letter)) width += 0.68;
    else if (/[a-z]/.test(letter)) width += 0.46;
    else if (letter < "\u0250") width += 0.5;
    else width += 1;
  }
  return width * size * (isBold ? 1.06 : 1) * (isSans ? 1.1 : 1);
};

/** Lines of at most `room`; a word that alone is wider is cut. */
function wrap(
  text: string,
  room: number,
  font: FigureFont,
  measure: MeasureFigureText,
  indent = 0,
): string[] {
  const lines: string[] = [];
  let line = "";
  const free = () => room - (lines.length === 0 ? indent : 0);
  for (let word of text.split(" ").filter((part) => part !== "")) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (measure(longer, font) <= free()) {
      line = longer;
      continue;
    }
    if (line !== "" || (indent > 0 && lines.length === 0)) lines.push(line);
    while (measure(word, font) > room && word.length > 1) {
      let cut = Math.max(1, Math.floor((word.length * room) / measure(word, font)));
      while (cut > 1 && measure(word.slice(0, cut), font) > room) cut -= 1;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line !== "" || lines.length === 0) lines.push(line);
  return lines;
}

const withMinus = (text: string) => text.replaceAll("-", "−");
const isCurrency = (unit: string) => /^[$€£]$/.test(unit);

function withUnit(text: string, unit: string): string {
  if (unit === "") return withMinus(text);
  if (isCurrency(unit)) return withMinus(unit + text);
  return `${withMinus(text)}${unit === "%" ? "" : " "}${unit}`;
}

const figureValueText = (value: FigureValue, unit: string) =>
  `${value.isEstimate ? "~" : ""}${withUnit(value.text, unit)}`;

const rangeText = (range: { low: FigureNumber; high: FigureNumber }, unit: string) =>
  `${isCurrency(unit) ? unit : ""}${withMinus(range.low.text)} to ${withUnit(range.high.text, unit)}`;

const isNumeric = (text: string) => /^[-−+]?[\d,]*\.?\d+$/.test(text);
const xNumber = (text: string) => Number(text.replaceAll(",", "").replace("−", "-"));

/** `At 3,000 sessions, 3 runs each`. */
function positionText(figure: PlotFigure, at: number): string {
  const x = figure.x[at] ?? "";
  const bracket = /[([]([^()[\]]+)[)\]]\s*$/.exec(figure.xLabel)?.[1];
  const plural = /^[A-Z][a-z]+(?:[^aiosu\W]s|es)\b/.exec(figure.xLabel)?.[0].toLowerCase();
  const unit = bracket ?? (plural === "years" ? undefined : plural);
  const place = !isNumeric(x)
    ? x
    : unit !== undefined
      ? `At ${withUnit(x, unit)}`
      : figure.xLabel === ""
        ? `At ${withMinus(x)}`
        : `${figure.xLabel}: ${withMinus(x)}`;
  const runs = /^\d+$/.test(figure.runs)
    ? `${figure.runs} ${figure.runs === "1" ? "run" : "runs"} each`
    : figure.runs;
  return [place, runs].filter((part) => part !== "").join(", ");
}

/** The values at a position as one sentence, for those who hear the figure. */
export function figureReading(figure: PlotFigure, at: number, hidden: ReadonlySet<string>): string {
  const values = figure.series
    .filter((series) => !hidden.has(series.name))
    .map((series) => {
      const value = series.values[at] ?? null;
      const text =
        value === null
          ? "no value"
          : [
              figureValueText(value, figure.unit),
              ...(value.range === null ? [] : [rangeText(value.range, figure.unit)]),
            ].join(", ");
      return `${series.name} ${text}`;
    });
  return `${positionText(figure, at)}: ${values.join("; ")}`;
}

interface Ticks {
  readonly low: number;
  readonly high: number;
  /** The labels are the values over ten to this. */
  readonly exponent: number;
  readonly ticks: ReadonlyArray<{ readonly value: number; readonly text: string }>;
}

function valueTicks(figure: PlotFigure): Ticks {
  let min = Infinity;
  let max = -Infinity;
  for (const series of figure.series)
    for (const value of series.values) {
      if (value === null) continue;
      min = Math.min(min, value.value, value.range?.low.value ?? Infinity);
      max = Math.max(max, value.value, value.range?.high.value ?? -Infinity);
    }
  const isFlat = max - min <= 1e-9 * Math.max(Math.abs(min), Math.abs(max));
  // Values far from zero and close together show their differences; the axis says where it starts.
  if (figure.kind === "bars" || isFlat || (min > 0 && min < max / 2)) min = Math.min(0, min);
  if (figure.kind === "bars" || isFlat || (max < 0 && max > min / 2)) max = Math.max(0, max);
  if (min === max) max = 1;
  const rough = (max - min) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((factor) => factor * power >= rough * (1 - 1e-9))! * power;
  // A value on the frame itself would hide in it, unless it is where the axis starts.
  const first = Math.floor(min / step - (min === 0 ? 0 : 0.03));
  const last = Math.ceil(max / step + (max === 0 ? 0 : 0.03));
  const size = Math.max(Math.abs(first), Math.abs(last)) * step;
  const exponent = size >= 1e6 || size < 1e-3 ? Math.floor(Math.log10(size) / 3 + 1e-9) * 3 : 0;
  const unit = 10 ** exponent;
  const digits = Math.min(12, Math.max(0, -Math.floor(Math.log10(step / unit) + 1e-9)));
  return {
    low: first * step,
    high: last * step,
    exponent,
    ticks: Array.from({ length: last - first + 1 }, (_, index) => ({
      value: (first + index) * step,
      text: withMinus(
        (((first + index) * step) / unit)
          .toFixed(digits)
          .replace(/\B(?=(?:\d{3})+(?:\.|$))/g, (_, at, all) =>
            String(all).indexOf(".") >= 0 && at > String(all).indexOf(".") ? "" : ",",
          ),
      ).replace(/^−(?=[0.]+$)/, ""),
    })),
  };
}

const DASHES = ["", "5 3", "1.5 2.5", "8 3 2 3", "11 4", "3 3", "8 3 2 3 2 3", "5 2.5 1.5 2.5"];
/** Whether a mark is filled; where a figure has estimates, hollow means one. */
const FILLED = [true, false, false, true, false, true, false, true];

function mark(series: number, x: number, y: number, isFilled: boolean): FigureElement {
  const look = {
    fill: isFilled ? "#000" : "#fff",
    stroke: "#000",
    "stroke-width": 1,
  };
  const shape = (d: string) => element("path", { d: `M${round(x)} ${round(y)}${d}z`, ...look });
  switch (series) {
    case 0:
      return element("circle", { cx: round(x), cy: round(y), r: isFilled ? 3.2 : 2.9, ...look });
    case 1:
      return shape("m-3.2 -3.2h6.4v6.4h-6.4");
    case 2:
      return shape("m0 -4l4 7.2h-8");
    case 3:
      return shape("m0 -4.4l4 4.4l-4 4.4l-4 -4.4");
    case 4:
      return shape("m0 4l4 -7.2h-8");
    case 5:
      return shape("m-4 -1.6h8v3.2h-8");
    case 6:
      return shape("m-1.6 -4h3.2v8h-3.2");
    default:
      return shape("m-3.6 -3.6h7.2l-7.2 7.2h7.2");
  }
}

/** Slanted lines cut to a box. A pattern would need an id, and those clash between figures. */
function hatch(box: FigureBox, slant: 1 | -1, step = 6): string {
  const { left, top, width, height } = box;
  const [right, bottom] = [left + width, top + height];
  const sums = slant === 1 ? [left + top, right + bottom] : [left - bottom, right - top];
  let d = "";
  for (let sum = Math.ceil(sums[0]! / step) * step; sum < sums[1]!; sum += step) {
    const from = Math.max(left, slant === 1 ? sum - bottom : sum + top);
    const to = Math.min(right, slant === 1 ? sum - top : sum + bottom);
    const y = (x: number) => round(slant === 1 ? sum - x : x - sum);
    if (to > from) d += `M${round(from)} ${y(from)}L${round(to)} ${y(to)}`;
  }
  return d;
}

function straightLines(box: FigureBox, isLevel: boolean, step = 4): string {
  const [from, length] = isLevel ? [box.top, box.height] : [box.left, box.width];
  let d = "";
  for (let at = Math.ceil((from + 0.5) / step) * step; at < from + length; at += step)
    d += isLevel
      ? `M${round(box.left)} ${at}h${round(box.width)}`
      : `M${at} ${round(box.top)}v${round(box.height)}`;
  return d;
}

const BAR_FILLS = ["#4a4a4a", "#fff", "#fff", "#c4c4c4", "#fff", "#fff", "#fff", "#fff"];

function bar(series: number, box: FigureBox, isEstimate: boolean): FigureElement[] {
  const outline = {
    x: round(box.left),
    y: round(box.top),
    width: round(box.width),
    height: round(box.height),
    stroke: "#000",
    "stroke-width": 0.8,
  };
  if (isEstimate) return [element("rect", { ...outline, fill: "#fff", "stroke-dasharray": "3 2" })];
  const lines =
    series === 1
      ? hatch(box, 1)
      : series === 4
        ? hatch(box, -1)
        : series === 5
          ? hatch(box, 1) + hatch(box, -1)
          : series === 6 || series === 7
            ? straightLines(box, series === 6)
            : "";
  return [
    element("rect", { ...outline, fill: BAR_FILLS[series] ?? "#fff" }),
    ...(lines === "" ? [] : [path(lines, { "stroke-width": 0.9 })]),
  ];
}

const errorBar = (x: number, low: number, high: number) =>
  `M${round(x)} ${round(low)}V${round(high)}M${round(x - 3)} ${round(low)}h6M${round(x - 3)} ${round(high)}h6`;

interface XLabels {
  readonly elements: ReadonlyArray<FigureElement>;
  readonly shown: ReadonlySet<number>;
  readonly height: number;
}

/** The names below the axis: on one or two lines, upright when they need more, or some of them. */
function drawXLabels(
  names: ReadonlyArray<string>,
  xOf: (index: number) => number,
  slot: number,
  bottom: number,
  right: number,
  measure: MeasureFigureText,
): XLabels {
  const font = { size: LETTER };
  const widest = Math.max(
    ...[...names]
      .sort((a, b) => b.length - a.length)
      .slice(0, 12)
      .map((name) => measure(name, font)),
  );
  const row = (shown: ReadonlyArray<number>, lines: (index: number) => ReadonlyArray<string>) => ({
    shown: new Set(shown),
    height: 14 * Math.max(...shown.map((index) => lines(index).length)) + 4,
    elements: shown.flatMap((index) =>
      lines(index).map((line, at) =>
        label(
          withMinus(line),
          Math.min(xOf(index), right - measure(line, font) / 2),
          bottom + 14 + at * 14,
          { "text-anchor": "middle" },
        ),
      ),
    ),
  });
  const all = names.map((_, index) => index);
  if (widest <= slot - 6) return row(all, (index) => [names[index]!]);
  const areNumbers = names.every(isNumeric);
  if (!areNumbers && slot >= 30) {
    const wrapped = names.map((name) => wrap(name, slot - 6, font, measure));
    const hasCutWord = names.some((name, index) => wrapped[index]!.join(" ") !== name);
    if (!hasCutWord && wrapped.every((lines) => lines.length <= 2))
      return row(all, (index) => wrapped[index]!);
  }
  if (!areNumbers && slot >= 16) {
    const wrapped = names.map((name) =>
      wrap(name, 110, font, measure).slice(0, Math.max(1, Math.floor(slot / 14))),
    );
    return {
      shown: new Set(all),
      height: 8 + Math.max(...wrapped.flat().map((line) => measure(line, font))),
      elements: wrapped.flatMap((lines, index) =>
        lines.map((line, at) => {
          const x = round(xOf(index) + 4 + (at - (lines.length - 1) / 2) * 14);
          return element(
            "text",
            { transform: `translate(${x} ${round(bottom + 7)}) rotate(-90)`, "text-anchor": "end" },
            line,
          );
        }),
      ),
    };
  }
  const every = Math.max(1, Math.ceil((widest + 12) / slot));
  let shown = all.filter((index) => index % every === 0);
  if (areNumbers) {
    const numbers = names.map(xNumber);
    const steps = [1, 2, 5].flatMap((factor) =>
      Array.from({ length: 12 }, (_, power) => factor * 10 ** (power - 3)),
    );
    // Round numbers read better than every seventh one, where they stand as evenly.
    for (const step of steps.sort((a, b) => a - b)) {
      const roundOnes = all.filter(
        (index) => Math.abs(numbers[index]! / step - Math.round(numbers[index]! / step)) < 1e-6,
      );
      const gaps = roundOnes.slice(1).map((index, at) => index - roundOnes[at]!);
      if (roundOnes.length < 3 || Math.min(...gaps) < every) continue;
      if (Math.max(...gaps) <= every * 5 && new Set(gaps).size === 1) shown = roundOnes;
      break;
    }
  }
  return row(shown, (index) => [names[index]!]);
}

interface Legend {
  readonly elements: ReadonlyArray<FigureElement>;
  readonly names: FigureDrawing["names"];
  readonly height: number;
}

function drawLegend(
  figure: PlotFigure,
  options: FigureDrawingOptions,
  measure: MeasureFigureText,
  box: { readonly left: number; readonly top: number; readonly width: number },
  isSide: boolean,
  hasEstimates: boolean,
): Legend {
  const { series, unit, kind } = figure;
  const at = options.at ?? null;
  const regular = { size: LETTER };
  const bold = { size: LETTER, isBold: true };
  const small = { size: SMALL };
  const hasMeanings = series.some((one) => one.meaning !== "");
  const longest = (texts: ReadonlyArray<string>) =>
    texts.reduce((best, text) => (text.length > best.length ? text : best), "");
  const columnGap = 16;

  const entries = series.map((one) => {
    const values = one.values.filter((value) => value !== null);
    const widestValue = longest(values.map((value) => figureValueText(value, unit)));
    const widestRange = longest(
      values.map((value) => (value.range === null ? "" : rangeText(value.range, unit))),
    );
    return { one, widestValue, widestRange, valueWidth: measure(widestValue, bold) };
  });
  // Without meanings a name and its values fit on one line; the names then share lines.
  const lineWidth = Math.max(
    ...entries.map(
      ({ one, valueWidth, widestRange }) =>
        SAMPLE +
        measure(one.name, regular) +
        5 +
        valueWidth +
        (widestRange === "" ? 0 : 7 + measure(widestRange, small)),
    ),
  );
  const isOneLine = !isSide && !hasMeanings && lineWidth <= box.width;
  const columns = isOneLine
    ? Math.min(
        series.length,
        Math.max(1, Math.floor((box.width + columnGap) / (lineWidth + columnGap))),
      )
    : 1;
  const columnWidth = isOneLine ? lineWidth + columnGap : box.width;
  const room = box.width - SAMPLE;

  const elements: FigureElement[] = [];
  const names: Array<FigureBox & { name: string }> = [];
  let top = box.top;
  for (const [index, { one, widestValue, widestRange, valueWidth }] of entries.entries()) {
    const column = index % columns;
    const left = box.left + column * columnWidth;
    const textLeft = left + SAMPLE;
    const isHidden = options.hidden?.has(one.name) === true;
    const isPale = isHidden || (options.focus != null && options.focus !== one.name);
    const nameLines = wrap(one.name, room, regular, measure);
    const lastWidth = measure(nameLines.at(-1)!, regular) + 5;
    const isValueBehind = lastWidth + valueWidth <= room;
    const meaningLines = one.meaning === "" ? [] : wrap(one.meaning, room, small, measure);
    const rangeLines = isOneLine || widestRange === "" ? 0 : 1;
    const height =
      nameLines.length * LINE +
      Math.max(meaningLines.length * 14, (isValueBehind || isOneLine ? 0 : LINE) + rangeLines * 14);
    const parts: FigureElement[] = [];
    const middle = top + 8.5;
    parts.push(
      ...(kind === "bars"
        ? bar(index, { left: left + 6, top: top + 4, width: 16, height: 9 }, false)
        : [
            path(`M${round(left)} ${round(middle)}h28`, {
              "stroke-width": 1.1,
              ...(DASHES[index] ? { "stroke-dasharray": DASHES[index] } : {}),
            }),
            mark(index, left + 14, middle, hasEstimates || FILLED[index]!),
          ]),
    );
    let y = top + 13;
    for (const line of nameLines) {
      parts.push(label(line, textLeft, y));
      y += LINE;
    }
    const value = at === null || isHidden ? undefined : (one.values[at] ?? null);
    if (value === undefined) {
      const text = isHidden ? ["hidden"] : meaningLines;
      if (isHidden && isOneLine)
        parts.push(
          label("hidden", textLeft + lastWidth, y - LINE, { fill: GRAY, "font-size": SMALL }),
        );
      else
        text.forEach((line, row) =>
          parts.push(label(line, textLeft, y - 2 + row * 14, { fill: GRAY, "font-size": SMALL })),
        );
    } else {
      const text = value === null ? "no value" : figureValueText(value, unit);
      const range = value?.range ? rangeText(value.range, unit) : "";
      const look: FigureElement["attributes"] =
        value === null ? { fill: GRAY } : { "font-weight": 700 };
      const isBehind = isValueBehind || isOneLine;
      const [valueLeft, valueTop] = isBehind ? [textLeft + lastWidth, y - LINE] : [textLeft, y];
      parts.push(label(text, valueLeft, valueTop, look));
      if (range !== "")
        parts.push(
          isOneLine
            ? label(range, valueLeft + measure(widestValue, bold) + 7, valueTop, {
                fill: GRAY,
                "font-size": SMALL,
              })
            : label(range, textLeft, valueTop + (isBehind ? 15 : 14), {
                fill: GRAY,
                "font-size": SMALL,
              }),
        );
    }
    elements.push(element("g", isPale ? { opacity: isHidden ? 0.5 : PALE } : {}, ...parts));
    names.push({
      name: one.name,
      left,
      top,
      width: isOneLine ? lineWidth : box.width,
      height,
    });
    if (column === columns - 1 || index === entries.length - 1)
      top += height + (isSide ? 8 : hasMeanings ? 3 : 1);
  }
  // Room for the position is kept while none is shown, so that nothing moves with the mouse.
  const widestX = figure.x.reduce(
    (best, x, index) => (x.length > figure.x[best]!.length ? index : best),
    0,
  );
  const positionLines = wrap(positionText(figure, widestX), box.width, regular, measure).length;
  if (at !== null && figure.x[at] !== undefined)
    wrap(positionText(figure, at), box.width, regular, measure)
      .slice(0, positionLines)
      .forEach((line, row) => elements.push(label(line, box.left, top + 13 + row * LINE)));
  return { elements, names, height: top + positionLines * LINE - box.top };
}

/** Without a legend: what the one name means, and in its place the values at a position. */
function drawSingleReading(
  figure: PlotFigure,
  at: number | null,
  measure: MeasureFigureText,
  box: { readonly left: number; readonly top: number; readonly width: number },
): Legend {
  const one = figure.series[0]!;
  const regular = { size: LETTER };
  const bold = { size: LETTER, isBold: true };
  const partsAt = (index: number) => {
    const value = one.values[index] ?? null;
    return {
      place: `${positionText(figure, index)}:`,
      value: value === null ? "no value" : figureValueText(value, figure.unit),
      range: value?.range ? rangeText(value.range, figure.unit) : "",
    };
  };
  const widthOf = ({ place, value, range }: ReturnType<typeof partsAt>) =>
    measure(place, regular) + 5 + measure(value, bold) + 7 + measure(range, regular);
  const lengthOf = ({ place, value, range }: ReturnType<typeof partsAt>) =>
    place.length + value.length + range.length;
  const longest = figure.x
    .map((_, index) => partsAt(index))
    .reduce((best, parts) => (lengthOf(parts) > lengthOf(best) ? parts : best));
  const isOneLine = widthOf(longest) <= box.width;
  const placeLines = isOneLine ? 1 : wrap(longest.place, box.width, regular, measure).length + 1;
  const meaning = one.meaning === "" ? [] : wrap(one.meaning, box.width, { size: SMALL }, measure);
  const elements: FigureElement[] = [];
  if (at === null || figure.x[at] === undefined) {
    meaning.forEach((line, row) =>
      elements.push(
        label(line, box.left, box.top + 13 + row * 14, { fill: GRAY, "font-size": SMALL }),
      ),
    );
  } else {
    const { place, value, range } = partsAt(at);
    const lines = isOneLine ? [place] : wrap(place, box.width, regular, measure);
    lines.forEach((line, row) => elements.push(label(line, box.left, box.top + 13 + row * LINE)));
    const y = box.top + 13 + (isOneLine ? 0 : lines.length * LINE);
    const left = box.left + (isOneLine ? measure(place, regular) + 5 : 0);
    elements.push(
      label(value, left, y, value === "no value" ? { fill: GRAY } : { "font-weight": 700 }),
    );
    if (range !== "")
      elements.push(label(range, left + measure(value, bold) + 7, y, { fill: GRAY }));
  }
  return { elements, names: [], height: Math.max(placeLines * LINE, meaning.length * 14 + 3) };
}

function drawPlot(
  figure: PlotFigure,
  options: FigureDrawingOptions,
  measure: MeasureFigureText,
): Omit<FigureDrawing, "svg"> & { readonly elements: ReadonlyArray<FigureElement> } {
  const { width } = options;
  const { series, x: names, kind } = figure;
  const font = { size: LETTER };
  const isBars = kind === "bars";
  const count = names.length;
  const hidden = options.hidden ?? new Set();
  const isPale = (one: FigureSeries) => options.focus != null && options.focus !== one.name;
  const hasEstimates = series.some((one) => one.values.some((value) => value?.isEstimate));
  const isSide =
    series.length > 1 &&
    width >= SIDE_LEGEND_FROM &&
    (!isBars || series.some((one) => one.meaning !== ""));

  const legendWidth = isSide
    ? Math.min(
        width * 0.36,
        Math.max(
          166,
          ...series.map((one) => SAMPLE + measure(`${one.name} 0.00 ${figure.unit}`, { size: 14 })),
        ),
      )
    : 0;
  const plotWidth = isSide ? width - legendWidth - 14 : width;
  const { low, high, ticks, exponent } = valueTicks(figure);
  const boxHeight =
    Math.round(Math.min(options.maxHeight ?? 230, Math.max(176, plotWidth * 0.5))) - 48;
  const axisLines = wrap(figure.axis, boxHeight + 20, font, measure).slice(0, 3);
  const top = exponent === 0 ? 8 : 24;
  const bottom = top + boxHeight;
  const left = Math.max(
    44,
    axisLines.length * 15 + 9 + Math.max(...ticks.map((tick) => measure(tick.text, font))),
  );
  const right = plotWidth - 8;
  const slot = (right - left) / count;
  const inset = isBars ? 0 : count === 1 ? (right - left) / 2 : Math.min(26, slot / 2.4);
  const spacing = isBars
    ? slot
    : count === 1
      ? right - left
      : (right - left - 2 * inset) / (count - 1);
  const xOf = (index: number) =>
    isBars ? left + slot * (index + 0.5) : left + inset + spacing * index;
  const yOf = (value: number) => bottom - ((value - low) / (high - low)) * boxHeight;

  const elements: FigureElement[] = [];
  const at = options.at ?? null;
  if (at !== null && at < count)
    elements.push(
      isBars
        ? element("rect", {
            x: round(xOf(at) - slot / 2),
            y: top,
            width: round(Math.max(1, slot)),
            height: boxHeight,
            fill: "#e6e8ea",
          })
        : path(`M${round(xOf(at))} ${top}V${bottom}`, { stroke: "#777" }),
    );
  elements.push(
    element("rect", {
      x: left,
      y: top,
      width: round(right - left),
      height: boxHeight,
      fill: "none",
      stroke: "#000",
      "stroke-width": 0.8,
    }),
  );
  let tickMarks = "";
  for (const { value, text } of ticks) {
    const y = round(yOf(value));
    if (y < bottom - 1 && y > top + 1) tickMarks += `M${left} ${y}h4M${round(right)} ${y}h-4`;
    elements.push(label(text, left - 5, y + 4, { "text-anchor": "end" }));
  }
  const labels = drawXLabels(names, xOf, spacing, bottom, plotWidth, measure);
  if (!isBars)
    for (const index of labels.shown)
      tickMarks += `M${round(xOf(index))} ${bottom}v-4M${round(xOf(index))} ${top}v4`;
  elements.push(path(tickMarks, { "stroke-width": 0.7 }), ...labels.elements);
  if (low < 0 && high > 0)
    elements.push(path(`M${left} ${round(yOf(0))}H${round(right)}`, { "stroke-width": 0.6 }));
  if (exponent !== 0)
    elements.push(
      element(
        "text",
        { x: left, y: top - 6 },
        "×10",
        element("tspan", { dy: -5, "font-size": 9 }, withMinus(String(exponent))),
      ),
    );
  axisLines.forEach((line, index) =>
    elements.push(
      element(
        "text",
        {
          transform: `translate(${12 + index * 15} ${round((top + bottom) / 2)}) rotate(-90)`,
          "text-anchor": "middle",
        },
        line,
      ),
    ),
  );

  // Marks closer than this run into each other, and their bars into a gray field.
  const isDense = !isBars && spacing < 7;
  const every = Math.max(1, Math.ceil(12 / spacing));
  const barWidth = Math.min(30, (slot * 0.66) / series.length);
  const isThin = isBars && barWidth < 4;
  let hasShading = false;
  series.forEach((one, index) => {
    if (hidden.has(one.name)) return;
    const parts: FigureElement[] = [];
    if (isBars) {
      const offset = (index - (series.length - 1) / 2) * barWidth;
      const zero = yOf(0);
      if (isThin) {
        const d = one.values
          .map((value, i) =>
            value === null
              ? ""
              : `M${round(xOf(i) + offset)} ${round(zero)}V${round(yOf(value.value))}`,
          )
          .join("");
        parts.push(
          path(d, {
            stroke: ["#4a4a4a", "#aaa", "#000", "#d0d0d0"][index % 4]!,
            "stroke-width": round(Math.max(0.6, barWidth * 0.9)),
          }),
        );
      } else {
        let errors = "";
        one.values.forEach((value, i) => {
          if (value === null) return;
          const y = yOf(value.value);
          const center = xOf(i) + offset;
          const box = {
            left: center - barWidth / 2 + 0.5,
            top: Math.min(y, zero),
            width: barWidth - 1,
            height: Math.abs(zero - y),
          };
          parts.push(...bar(index, box, value.isEstimate));
          if (value.range !== null && value.range.low.value < value.range.high.value)
            errors += errorBar(center, yOf(value.range.low.value), yOf(value.range.high.value));
        });
        if (errors !== "") parts.push(path(errors, { "stroke-width": 0.9 }));
      }
    } else {
      const { line, area } = linePaths(one.values, xOf, yOf, right - left);
      if (isDense && area !== "") {
        hasShading = true;
        parts.push(path(area, { stroke: "none", fill: "#000", "fill-opacity": 0.14 }));
      }
      if (line !== "")
        parts.push(
          path(line, {
            "stroke-width": 1.1,
            "stroke-linejoin": "round",
            ...(DASHES[index] ? { "stroke-dasharray": DASHES[index] } : {}),
          }),
        );
      let errors = "";
      let dots = "";
      const marks: FigureElement[] = [];
      one.values.forEach((value, i) => {
        if (value === null) return;
        const isAlone = one.values[i - 1] == null && one.values[i + 1] == null;
        const x = xOf(i);
        const y = yOf(value.value);
        if (!isDense && value.range !== null && value.range.low.value < value.range.high.value)
          errors += errorBar(x, yOf(value.range.low.value), yOf(value.range.high.value));
        const isShown =
          (i + Math.floor((index * every) / series.length)) % every === 0 ||
          (spacing >= 3 && (isAlone || value.isEstimate));
        if (isShown)
          marks.push(mark(index, x, y, hasEstimates ? !value.isEstimate : FILLED[index]!));
        // No line leads to it, so without a dot it could not be seen.
        else if (isAlone) dots += `M${round(x - 1)} ${round(y)}h2`;
      });
      if (dots !== "") parts.push(path(dots, { "stroke-width": 2 }));
      if (errors !== "") parts.push(path(errors, { "stroke-width": 0.9 }));
      parts.push(...marks);
    }
    elements.push(element("g", isPale(one) ? { opacity: PALE } : {}, ...parts));
  });

  let height = bottom + labels.height;
  if (figure.xLabel !== "")
    for (const line of wrap(figure.xLabel, right - left + 20, font, measure)) {
      height += 15;
      elements.push(label(line, (left + right) / 2, height, { "text-anchor": "middle" }));
    }
  height += 5;
  const below = { left, top: height + 2, width: width - left };
  const legend =
    series.length === 1
      ? drawSingleReading(figure, at, measure, below)
      : drawLegend(
          figure,
          options,
          measure,
          isSide ? { left: plotWidth + 6, top: 4, width: legendWidth + 6 } : below,
          isSide,
          hasEstimates,
        );
  elements.push(...legend.elements);
  height = isSide ? Math.max(height, legend.height + 4) : height + 2 + legend.height;

  const estimatesShow = isBars ? !isThin : spacing >= 3;
  return {
    elements,
    width,
    height,
    names: legend.names,
    plot: {
      left,
      top,
      width: right - left,
      height: boxHeight,
      at: names.map((_, index) => xOf(index)),
    },
    notes: [
      ...(hasEstimates
        ? [
            !estimatesShow
              ? "Some values are estimates; the table marks them with ~."
              : isBars
                ? "Dashed bars: estimates."
                : "Hollow marks: estimates.",
          ]
        : []),
      ...(hasShading ? ["The bars are drawn as shading."] : []),
    ],
  };
}

/**
 * The line through the values, broken where one is missing, and the area between their ranges.
 * Of the values on one column of pixels only the lowest and the highest can be seen.
 */
function linePaths(
  values: ReadonlyArray<FigureValue | null>,
  xOf: (index: number) => number,
  yOf: (value: number) => number,
  pixels: number,
): { readonly line: string; readonly area: string } {
  const perColumn = Math.max(1, Math.floor(values.length / pixels));
  let line = "";
  let area = "";
  let isOpen = false;
  let upper: string[] = [];
  let lower: string[] = [];
  const closeArea = () => {
    if (upper.length > 1) area += `M${upper.join("L")}L${lower.reverse().join("L")}Z`;
    upper = [];
    lower = [];
  };
  for (let start = 0; start < values.length; start += perColumn) {
    let lowest = -1;
    let highest = -1;
    let low = Infinity;
    let high = -Infinity;
    for (let index = start; index < Math.min(values.length, start + perColumn); index += 1) {
      const value = values[index];
      if (value == null) {
        isOpen = false;
        continue;
      }
      if (lowest < 0 || value.value < values[lowest]!.value) lowest = index;
      if (highest < 0 || value.value > values[highest]!.value) highest = index;
      low = Math.min(low, value.range?.low.value ?? value.value);
      high = Math.max(high, value.range?.high.value ?? value.value);
    }
    if (lowest < 0) {
      closeArea();
      continue;
    }
    const kept =
      lowest === highest ? [lowest] : [Math.min(lowest, highest), Math.max(lowest, highest)];
    for (const index of kept) {
      line += `${isOpen ? "L" : "M"}${round(xOf(index))} ${round(yOf(values[index]!.value))}`;
      isOpen = true;
    }
    const x = round(xOf(start));
    upper.push(`${x} ${round(yOf(high))}`);
    lower.push(`${x} ${round(yOf(low))}`);
  }
  closeArea();
  return { line, area: values.some((value) => value?.range != null) ? area : "" };
}

/** The solid dots of the session list. */
const STATE_COLORS: Record<FigureWorkState, string> = {
  done: "#10b981",
  running: "#3b82f6",
  waiting: "#fff",
  "needs you": "#facc15",
  failed: "#ef4444",
  paused: "#8a8f94",
};

function drawWork(
  figure: WorkFigure,
  width: number,
  measure: MeasureFigureText,
): { readonly elements: ReadonlyArray<FigureElement>; readonly height: number } {
  const text = { size: 13, isSans: true };
  const bold = { ...text, isBold: true };
  const small = { size: 12.5, isSans: true };
  const doneText = (row: WorkFigure["rows"][number]) =>
    row.done === null
      ? ""
      : `${row.done.count.toLocaleString("en-US")} of ${row.done.total.toLocaleString("en-US")}`;
  const widest = (texts: ReadonlyArray<string>) =>
    Math.max(0, ...texts.map((one) => (one === "" ? 0 : measure(one, text))));
  const barWidth = 70;
  const gap = 16;
  const stateWidth = 15 + widest(figure.rows.map((row) => row.state));
  const doneWidth = figure.rows.some((row) => row.done !== null)
    ? barWidth + 7 + widest(figure.rows.map(doneText))
    : 0;
  const sinceWidth = Math.min(150, widest(figure.rows.map((row) => row.since)));
  const factsWidth =
    stateWidth + (doneWidth ? gap + doneWidth : 0) + (sinceWidth ? gap + sinceWidth : 0);
  const isWide = width >= 440 && width - factsWidth - gap >= 150;
  const nameRoom = isWide ? width - factsWidth - gap : width;

  const elements: FigureElement[] = [];
  let y = 0;
  for (const row of figure.rows) {
    if (y > 0)
      elements.push(
        path(`M0 ${round(y + 0.5)}H${width}`, { stroke: "#c9cdd1", "stroke-width": 1 }),
      );
    let line = y + 20;
    for (const name of wrap(row.name, nameRoom, bold, measure)) {
      elements.push(label(name, 2, line, { "font-weight": 600, "font-size": 13 }));
      line += 17;
    }
    for (const meaning of row.meaning === "" ? [] : wrap(row.meaning, nameRoom, small, measure)) {
      elements.push(label(meaning, 2, line - 1, { fill: "#444", "font-size": 12.5 }));
      line += 16;
    }
    let facts = isWide ? y + 20 : line + 1;
    let left = isWide ? width - factsWidth : 2;
    elements.push(
      element("circle", {
        cx: round(left + 4.5),
        cy: facts - 4.5,
        r: 4.5,
        fill: STATE_COLORS[row.state],
        stroke: "#000",
        "stroke-width": 1,
      }),
      label(row.state, left + 15, facts, { "font-size": 13 }),
    );
    const isAligned = isWide || 2 + stateWidth + 12 + doneWidth <= width;
    left += (isAligned ? stateWidth : 15 + measure(row.state, text)) + (isWide ? gap : 12);
    if (row.done !== null) {
      const share = row.done.total === 0 ? 0 : row.done.count / row.done.total;
      elements.push(
        element("rect", {
          x: round(left + 0.5),
          y: facts - 8,
          width: barWidth - 1,
          height: 7,
          fill: "#fff",
          stroke: "#000",
        }),
        element("rect", {
          x: round(left + 0.5),
          y: facts - 8,
          width: round((barWidth - 1) * share),
          height: 7,
          fill: "#4a4a4a",
        }),
        label(doneText(row), left + barWidth + 7, facts, { "font-size": 13 }),
      );
      left += barWidth + 7 + measure(doneText(row), text) + 12;
    }
    if (row.since !== "") {
      const isBeside = isWide || left + measure(row.since, text) <= width;
      const lines = isBeside
        ? wrap(row.since, isWide ? sinceWidth + 1 : width, text, measure)
        : wrap(row.since, width - 15, text, measure);
      if (!isBeside) facts += 17;
      lines.forEach((since, index) =>
        elements.push(
          label(since, isBeside ? width - 2 : 17, facts + index * 17, {
            fill: "#444",
            "font-size": 13,
            "text-anchor": isBeside ? "end" : "start",
          }),
        ),
      );
      facts += (lines.length - 1) * 17;
    }
    y = Math.max(line - 17, facts) + 10;
  }
  return { elements, height: y };
}

/** A figure for this width. With `number`, the caption stands below it as `Fig. n.` */
export function drawFigure(figure: Figure, options: FigureDrawingOptions): FigureDrawing {
  const measure = options.measure ?? estimateWidth;
  const width = Math.max(120, options.width);
  const isWork = figure.kind === "work";
  const drawn = isWork
    ? { ...drawWork(figure, width, measure), width, names: [], plot: null, notes: [] }
    : drawPlot(figure, { ...options, width }, measure);
  const elements = isWork
    ? [element("g", { "font-family": options.sansFont ?? SANS_FONT }, ...drawn.elements)]
    : [...drawn.elements];
  let height = drawn.height;
  if (options.number !== undefined) {
    const head = `Fig. ${options.number}.`;
    const indent = measure(head, { size: LETTER, isBold: true }) + 4;
    const lines = wrap(
      [figure.caption, ...drawn.notes].join(" "),
      width - 4,
      { size: LETTER },
      measure,
      indent,
    );
    height += 7;
    elements.push(label(head, 2, height + 13, { "font-weight": 700 }));
    lines.forEach((line, index) =>
      elements.push(label(line, index === 0 ? 2 + indent : 2, height + 13 + index * LINE)),
    );
    height += lines.length * LINE + 2;
  }
  height = Math.ceil(height);
  return {
    width,
    height,
    names: drawn.names,
    plot: drawn.plot,
    notes: drawn.notes,
    svg: element(
      "svg",
      {
        xmlns: "http://www.w3.org/2000/svg",
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        "font-family": FIGURE_FONT,
        "font-size": LETTER,
        fill: "#000",
      },
      ...elements,
    ),
  };
}

const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** The drawing as the text of an SVG file. */
export function figureSvg(node: FigureElement | string): string {
  if (typeof node === "string") return escapeXml(node);
  const attributes = Object.entries(node.attributes)
    .map(([name, value]) => ` ${name}="${escapeXml(String(value))}"`)
    .join("");
  return `<${node.tag}${attributes}>${node.children.map(figureSvg).join("")}</${node.tag}>`;
}

/** The numbers as lines of cells; the first line is the head. */
export function figureTable(figure: Figure): ReadonlyArray<ReadonlyArray<string>> {
  if (figure.kind === "work")
    return [
      ["Work", "State", "Done", "Since"],
      ...figure.rows.map((row) => [
        row.meaning === "" ? row.name : `${row.name}: ${row.meaning}`,
        row.state,
        row.done === null ? "" : `${row.done.count} of ${row.done.total}`,
        row.since,
      ]),
    ];
  const cell = (value: FigureValue | null) =>
    value === null
      ? "–"
      : figureValueText(value, "") +
        (value.range === null
          ? ""
          : ` (${withMinus(value.range.low.text)} to ${withMinus(value.range.high.text)})`);
  return [
    [figure.xLabel, ...figure.series.map((series) => series.name)],
    ...figure.x.map((x, index) => [
      withMinus(isNumeric(x) ? x : "") || x,
      ...figure.series.map((series) => cell(series.values[index] ?? null)),
    ]),
  ];
}

const LATEX_LETTERS: Readonly<Record<string, string>> = {
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  "±": "$\\pm$",
  "×": "$\\times$",
  "°": "$^\\circ$",
  µ: "$\\mu$",
  μ: "$\\mu$",
  "−": "$-$",
};
const latex = (text: string) =>
  text.replace(/[\\~^±×°µμ−]|[&%$#_{}]/g, (letter) => LATEX_LETTERS[letter] ?? `\\${letter}`);

const LATEX_LINES = [
  "solid, mark=*",
  "dashed, mark=square*, mark options={solid, fill=white}",
  "dotted, mark=triangle*, mark options={solid, fill=white}",
  "dashdotted, mark=diamond*",
  "loosely dashed, mark=o, mark options={solid}",
  "densely dashed, mark=pentagon*, mark options={solid}",
  "dashdotdotted, mark=star, mark options={solid}",
  "densely dashdotted, mark=x, mark options={solid}",
];
const LATEX_BARS = [
  "fill=black!70",
  "pattern=north east lines",
  "fill=white",
  "fill=black!25",
  "pattern=north west lines",
  "pattern=crosshatch",
  "pattern=horizontal lines",
  "pattern=vertical lines",
];

/** The figure as pgfplots, for a paper. */
export function figureLatex(figure: PlotFigure): string {
  const isBars = figure.kind === "bars";
  const every = Math.ceil(figure.x.length / 8);
  const shown = figure.x.map((_, index) => index).filter((index) => index % every === 0);
  const hasEstimates = figure.series.some((one) => one.values.some((value) => value?.isEstimate));
  const plots = figure.series.flatMap((one, index) => {
    const rows = one.values.map((value, at) => {
      if (value === null) return `    ${at + 1} nan 0 0`;
      const low = value.range === null ? 0 : value.value - value.range.low.value;
      const high = value.range === null ? 0 : value.range.high.value - value.value;
      const short = (number: number) => String(Number(number.toPrecision(12)));
      return `    ${at + 1} ${short(value.value)} ${short(high)} ${short(low)}`;
    });
    return [
      `  \\addplot[black, ${(isBars ? LATEX_BARS : LATEX_LINES)[index]}, error bars/.cd, y dir=both, y explicit]`,
      "    table[x=x, y=y, y error plus=high, y error minus=low] {",
      "    x y high low",
      ...rows,
      "  };",
      ...(figure.series.length > 1 ? [`  \\addlegendentry{${latex(one.name)}}`] : []),
    ];
  });
  const caption = [
    figure.caption,
    ...(hasEstimates ? ["Some values are estimates."] : []),
    ...figure.series.flatMap((one) =>
      one.meaning === "" ? [] : [`${one.name}: ${one.meaning.replace(/\.$/, "")}.`],
    ),
  ].join(" ");
  return [
    `% \\usepackage{pgfplots} \\pgfplotsset{compat=1.17}${isBars ? " \\usetikzlibrary{patterns}" : ""}`,
    "\\begin{figure}",
    "\\centering",
    "\\begin{tikzpicture}",
    "\\begin{axis}[",
    "  width=\\columnwidth, height=0.62\\columnwidth,",
    ...(isBars
      ? ["  ybar, bar width=8pt, enlarge x limits=0.15, ymin=0,"].map((line) =>
          figure.series.some((one) =>
            one.values.some(
              (value) => value !== null && Math.min(value.value, value.range?.low.value ?? 0) < 0,
            ),
          )
            ? line.replace(" ymin=0,", "")
            : line,
        )
      : []),
    ...(figure.xLabel === "" ? [] : [`  xlabel={${latex(figure.xLabel)}},`]),
    `  ylabel={${latex(figure.axis)}},`,
    `  xtick={${shown.map((index) => index + 1).join(",")}},`,
    `  xticklabels={${shown.map((index) => `{${latex(figure.x[index]!)}}`).join(",")}},`,
    "  unbounded coords=jump, tick align=inside,",
    "  legend style={draw=none, font=\\small, at={(0.5,-0.3)}, anchor=north}, legend cell align=left,",
    `  legend columns=2,${isBars ? " area legend," : ""}`,
    "]",
    ...plots,
    "\\end{axis}",
    "\\end{tikzpicture}",
    `\\caption{${latex(caption)}}`,
    "\\end{figure}",
    "",
  ].join("\n");
}
