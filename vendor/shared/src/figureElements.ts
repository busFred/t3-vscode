/** The parts every figure is drawn with: letters, lines, marks and fills of a black and white print. */
import type { FigureNumber, FigureValue, PlotFigure } from "./figure.ts";
import type { FigureTick } from "./figureNumbers.ts";

export interface FigureElement {
  readonly tag: "svg" | "g" | "path" | "rect" | "circle" | "text" | "tspan" | "image";
  readonly attributes: Readonly<Record<string, string | number>>;
  readonly children: ReadonlyArray<FigureElement | string>;
}

export const FIGURE_FONT = '"Liberation Serif", "Times New Roman", serif';
export const SANS_FONT = "system-ui, sans-serif";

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

export const LETTER = 13;
export const SMALL = 12;
export const LINE = 17;
export const GRAY = "#555";
export const PALE = 0.22;
export const round = (value: number) => Math.round(value * 100) / 100;

export const element = (
  tag: FigureElement["tag"],
  attributes: FigureElement["attributes"],
  ...children: ReadonlyArray<FigureElement | string>
): FigureElement => ({ tag, attributes, children });

export const path = (d: string, attributes: FigureElement["attributes"] = {}) =>
  element("path", { d, fill: "none", stroke: "#000", "stroke-width": 0.8, ...attributes });

export const label = (
  text: string,
  x: number,
  y: number,
  attributes: FigureElement["attributes"] = {},
): FigureElement => element("text", { x: round(x), y: round(y), ...attributes }, text);

/** Close to the widths of Times, for a place without a page. */
export const estimateWidth: MeasureFigureText = (text, { size, isBold, isSans }) => {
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
export function wrap(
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

export const withMinus = (text: string) => text.replaceAll("-", "−");
const isCurrency = (unit: string) => /^[$€£]$/.test(unit);

export function withUnit(text: string, unit: string): string {
  if (unit === "") return withMinus(text);
  if (isCurrency(unit)) return withMinus(unit + text);
  return `${withMinus(text)}${unit === "%" ? "" : " "}${unit}`;
}

export const figureValueText = (value: FigureValue, unit: string) =>
  `${value.isEstimate ? "~" : ""}${withUnit(value.text, unit)}`;

export const rangeText = (range: { low: FigureNumber; high: FigureNumber }, unit: string) =>
  `${isCurrency(unit) ? unit : ""}${withMinus(range.low.text)} to ${withUnit(range.high.text, unit)}`;

export const isNumeric = (text: string) => /^[-−+]?[\d,]*\.?\d+$/.test(text);
const xNumber = (text: string) => Number(text.replaceAll(",", "").replace("−", "-"));

export const DASHES = [
  "",
  "5 3",
  "1.5 2.5",
  "8 3 2 3",
  "11 4",
  "3 3",
  "8 3 2 3 2 3",
  "5 2.5 1.5 2.5",
];
/** Whether a mark is filled; where a figure has estimates, hollow means one. */
export const FILLED = [true, false, false, true, false, true, false, true];

export function mark(series: number, x: number, y: number, isFilled: boolean): FigureElement {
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

export function bar(series: number, box: FigureBox, isEstimate: boolean): FigureElement[] {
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

/** The label of a step; `2e-7` is written as 2×10 with a raised −7. */
export function stepLabel(
  text: string,
  x: number,
  y: number,
  attributes: FigureElement["attributes"] = {},
): FigureElement {
  const match = /^(-?[\d.]+)e([-+]?\d+)$/.exec(text);
  if (match === null) return label(withMinus(text), x, y, attributes);
  const factor = match[1] === "1" ? "10" : `${withMinus(match[1]!)}×10`;
  return element(
    "text",
    { x: round(x), y: round(y), ...attributes },
    factor,
    element("tspan", { dy: -5, "font-size": 9 }, withMinus(match[2]!.replace("+", ""))),
  );
}

export const stepWidth = (text: string, measure: MeasureFigureText) => {
  const match = /^(-?[\d.]+)e([-+]?\d+)$/.exec(text);
  if (match === null) return measure(withMinus(text), { size: LETTER });
  return (
    measure(match[1] === "1" ? "10" : `${match[1]}×10`, { size: LETTER }) +
    measure(match[2]!, { size: 9 })
  );
};

export const errorBar = (x: number, low: number, high: number) =>
  `M${round(x)} ${round(low)}V${round(high)}M${round(x - 3)} ${round(low)}h6M${round(x - 3)} ${round(high)}h6`;

interface XLabels {
  readonly elements: ReadonlyArray<FigureElement>;
  /** Where a name or a step stands. */
  readonly places: ReadonlyArray<number>;
  readonly height: number;
}

/** The names below the axis: on one or two lines, upright when they need more, or some of them. */
export function drawXLabels(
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
    places: shown.map(xOf),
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
      places: all.map(xOf),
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

/** The steps of an axis of numbers, without those that would run into the one before. */
export function drawSteps(
  ticks: ReadonlyArray<FigureTick>,
  xOf: (value: number) => number,
  bottom: number,
  right: number,
  measure: MeasureFigureText,
): XLabels {
  const elements: FigureElement[] = [];
  const places: number[] = [];
  let end = -Infinity;
  for (const { value, text } of ticks) {
    const half = stepWidth(text, measure) / 2;
    const x = Math.min(xOf(value), right - half);
    if (x - half < end + 6) continue;
    end = x + half;
    places.push(xOf(value));
    elements.push(stepLabel(text, x, bottom + 14, { "text-anchor": "middle" }));
  }
  return { elements, places, height: 18 };
}

export type FigureSample = readonly [x: number, y: number, series: number];

const isFree = (box: FigureBox, samples: ReadonlyArray<FigureSample>, room: number) =>
  samples.every(
    ([x, y]) =>
      x < box.left - room ||
      x > box.left + box.width + room ||
      y < box.top - room ||
      y > box.top + box.height + room,
  );

/** The first of these places where a text or a list covers nothing, inside the frame. */
export const freePlace = <Place extends FigureBox>(
  places: ReadonlyArray<Place>,
  frame: FigureBox,
  samples: ReadonlyArray<FigureSample>,
  room = 3,
): Place | undefined =>
  places.find(
    (place) =>
      place.left >= frame.left + 3 &&
      place.top >= frame.top + 2 &&
      place.left + place.width <= frame.left + frame.width - 3 &&
      place.top + place.height <= frame.top + frame.height - 2 &&
      isFree(place, samples, room),
  );

/** A dashed line at the goal, and its word where it covers nothing. */
export function drawGoal(
  goal: FigureValue,
  unit: string,
  box: FigureBox,
  yOf: (value: number) => number,
  samples: ReadonlyArray<FigureSample>,
  measure: MeasureFigureText,
): {
  readonly elements: ReadonlyArray<FigureElement>;
  readonly samples: ReadonlyArray<FigureSample>;
} {
  const y = yOf(goal.value);
  const text = `Goal ${figureValueText(goal, /^\S{1,4}$/.test(unit) ? unit : "")}`;
  const width = measure(text, { size: LETTER });
  const places = [0, 0.33, 0.66, 1].flatMap((share) => {
    const left = box.left + 7 + share * (box.width - width - 14);
    return [y - 17, y + 3].map((top) => ({ left, top, width, height: 14 }));
  });
  const place = freePlace(places, box, samples, 1) ?? places[0]!;
  const along = (left: number, room: number, at: number) =>
    Array.from({ length: 80 }, (_, step): FigureSample => [left + (step / 79) * room, at, -1]);
  return {
    elements: [
      path(`M${round(box.left)} ${round(y)}h${round(box.width)}`, { "stroke-dasharray": "5 3" }),
      label(text, place.left, place.top + 12),
    ],
    samples: [...along(box.left, box.width, y), ...along(place.left, width, place.top + 7)],
  };
}

/** Points all along the lines and marks of a plot, to keep words off them. */
export function plotSamples(
  figure: PlotFigure,
  hidden: ReadonlySet<string>,
  xOf: (index: number) => number,
  yOf: (value: number) => number,
  isBars: boolean,
): ReadonlyArray<FigureSample> {
  return figure.series.flatMap((one, series) => {
    if (hidden.has(one.name)) return [];
    const samples: FigureSample[] = [];
    let last: FigureSample | null = null;
    one.values.forEach((value, index) => {
      if (value === null) {
        last = null;
        return;
      }
      const at: FigureSample = [xOf(index), yOf(value.value), series];
      if (last !== null && !isBars) {
        const steps = Math.min(200, Math.ceil(Math.hypot(at[0] - last[0], at[1] - last[1]) / 4));
        for (let step = 1; step < steps; step += 1)
          samples.push([
            last[0] + ((at[0] - last[0]) * step) / steps,
            last[1] + ((at[1] - last[1]) * step) / steps,
            series,
          ]);
      }
      samples.push(at);
      if (value.range !== null)
        samples.push(
          [at[0], yOf(value.range.low.value), series],
          [at[0], yOf(value.range.high.value), series],
        );
      last = at;
    });
    return samples;
  });
}
