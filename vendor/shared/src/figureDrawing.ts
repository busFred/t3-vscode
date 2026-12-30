/**
 * Draws a figure as a paper prints it: black on white, serif letters of 13px, dashes and marks
 * instead of colors. Pure: a figure and a width in, elements of an SVG out. A wider figure is drawn
 * anew, never scaled, so letters keep their size.
 */
import type {
  Figure,
  FigureColors,
  FigureSeries,
  FigureValue,
  FigureWorkState,
  PlotFigure,
  WorkFigure,
} from "./figure.ts";
import {
  bar,
  DASHES,
  drawGoal,
  drawSteps,
  drawXLabels,
  element,
  errorBar,
  estimateWidth,
  FIGURE_FONT,
  type FigureBox,
  type FigureElement,
  figureValueText,
  FILLED,
  GRAY,
  isNumeric,
  label,
  LETTER,
  LINE,
  mark,
  type MeasureFigureText,
  PALE,
  path,
  plotSamples,
  rangeText,
  round,
  SANS_FONT,
  SMALL,
  stepLabel,
  stepWidth,
  withMinus,
  withUnit,
  wrap,
} from "./figureElements.ts";
import { drawPanels, drawSingle, type FigureArea, type FigureReading } from "./figureLayout.ts";
import { logTicks } from "./figureNumbers.ts";

export { FIGURE_FONT, type FigureElement, type MeasureFigureText } from "./figureElements.ts";
export { figureLatex, figureTables } from "./figureText.ts";
export { drawReading, type FigureArea, figureColorsOf } from "./figureLayout.ts";

export interface FigureDrawing {
  readonly width: number;
  readonly height: number;
  readonly svg: FigureElement;
  /** Where the mouse finds a position, and where each one stands. */
  readonly plot: (FigureBox & { readonly at: ReadonlyArray<number> }) | null;
  /** Where the names stand that hide and show their values. */
  readonly names: ReadonlyArray<FigureBox & { readonly name: string }>;
  /** The parts whose values stand in a box beside the mouse, drawn by `drawReading`. */
  readonly areas: ReadonlyArray<FigureArea>;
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
  /** The colors of its maps; without, those of the block, else the ones that suit the numbers. */
  readonly colors?: FigureColors | null;
}

/** A panel has no names of its own and stands in line with its neighbors. */
export interface PlotPanel {
  readonly boxHeight: number;
}

/** From here on the names stand at the right of the drawing. */
const SIDE_LEGEND_FROM = 470;
const SAMPLE = 34;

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
  let min = figure.goal?.value ?? Infinity;
  let max = figure.goal?.value ?? -Infinity;
  for (const series of figure.series)
    for (const value of series.values) {
      if (value === null) continue;
      min = Math.min(min, value.value, value.range?.low.value ?? Infinity);
      max = Math.max(max, value.value, value.range?.high.value ?? -Infinity);
    }
  if (figure.log.y) return { ...logTicks(min, max, 6), exponent: 0 };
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
  panel: PlotPanel | null = null,
) {
  const { width } = options;
  const { series, x: names, kind } = figure;
  const font = { size: LETTER };
  const isBars = kind === "bars";
  const count = names.length;
  const hidden = options.hidden ?? new Set();
  const isPale = (one: FigureSeries) => options.focus != null && options.focus !== one.name;
  const hasEstimates = series.some((one) => one.values.some((value) => value?.isEstimate));
  const isSide =
    panel === null &&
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
    panel?.boxHeight ??
    Math.round(Math.min(options.maxHeight ?? 230, Math.max(176, plotWidth * 0.5))) - 48;
  const axisLines = wrap(figure.axis, boxHeight + 20, font, measure).slice(0, 3);
  const top = exponent === 0 ? 8 : 24;
  const bottom = top + boxHeight;
  const left = Math.max(
    44,
    axisLines.length * 15 + 9 + Math.max(...ticks.map((tick) => stepWidth(tick.text, measure))),
  );
  const right = plotWidth - 8;
  const slot = (right - left) / count;
  const inset = isBars ? 0 : count === 1 ? (right - left) / 2 : Math.min(26, slot / 2.4);
  const spacing = isBars
    ? slot
    : count === 1
      ? right - left
      : (right - left - 2 * inset) / (count - 1);
  const xLog =
    isBars || figure.xValues === null
      ? null
      : logTicks(figure.xValues[0]!, figure.xValues.at(-1)!, (right - left) / 50);
  const placeOf = (value: number, from: number, to: number, isLog: boolean) =>
    isLog ? Math.log(value / from) / Math.log(to / from) : (value - from) / (to - from);
  const xAt = (value: number) =>
    left + placeOf(value, xLog!.low, xLog!.high, true) * (right - left);
  const xOf = (index: number) =>
    xLog !== null
      ? xAt(figure.xValues![index]!)
      : isBars
        ? left + slot * (index + 0.5)
        : left + inset + spacing * index;
  const yOf = (value: number) => bottom - placeOf(value, low, high, figure.log.y) * boxHeight;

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
    elements.push(stepLabel(text, left - 5, y + 4, { "text-anchor": "end" }));
  }
  const labels =
    xLog === null
      ? drawXLabels(names, xOf, spacing, bottom, plotWidth, measure)
      : drawSteps(xLog.ticks, xAt, bottom, plotWidth, measure);
  if (!isBars)
    for (const x of labels.places) tickMarks += `M${round(x)} ${bottom}v-4M${round(x)} ${top}v4`;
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
  const isPlainBand = figure.isBand && series.length === 1 && !hasEstimates;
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
      if (figure.isBand && area !== "")
        parts.push(path(area, { stroke: "none", fill: "#257de0", "fill-opacity": 0.22 }));
      else if (isDense && area !== "") {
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
        if (
          !isDense &&
          !figure.isBand &&
          value.range !== null &&
          value.range.low.value < value.range.high.value
        )
          errors += errorBar(x, yOf(value.range.low.value), yOf(value.range.high.value));
        const isShown =
          (i + Math.floor((index * every) / series.length)) % every === 0 ||
          (spacing >= 3 && (isAlone || value.isEstimate));
        if (isShown && !(isPlainBand && !isAlone))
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
  const box = { left, top, width: right - left, height: boxHeight };
  const samples =
    figure.goal === null && panel === null ? [] : plotSamples(figure, hidden, xOf, yOf, isBars);
  const goal =
    figure.goal === null ? null : drawGoal(figure.goal, figure.unit, box, yOf, samples, measure);
  if (goal !== null) elements.push(...goal.elements);

  let height = bottom + labels.height;
  if (figure.xLabel !== "")
    for (const line of wrap(figure.xLabel, right - left + 20, font, measure)) {
      height += 15;
      elements.push(label(line, (left + right) / 2, height, { "text-anchor": "middle" }));
    }
  height += 5;
  if (panel !== null)
    return {
      elements,
      width,
      height,
      names: [],
      notes: plotNotes(),
      areas: [],
      plot: { ...box, at: names.map((_, index) => xOf(index)) },
      samples: [...samples, ...(goal?.samples ?? [])],
      reading,
    };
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

  return {
    elements,
    width,
    height,
    names: legend.names,
    plot: { ...box, at: names.map((_, index) => xOf(index)) },
    areas: [],
    notes: plotNotes(),
    samples,
    reading,
  };

  function reading(index: number): FigureReading {
    return {
      mark: path(`M${round(xOf(index))} ${top}V${bottom}`, { stroke: "#777" }),
      at: [xOf(index), top + 6],
      title: positionText(figure, index),
      lines: series.map((one) => {
        const value = one.values[index] ?? null;
        const range = value?.range ? ` (${rangeText(value.range, figure.unit)})` : "";
        return `${one.name} ${value === null ? "no value" : figureValueText(value, figure.unit)}${range}`;
      }),
    };
  }
  function plotNotes() {
    const estimatesShow = isBars ? !isThin : spacing >= 3;
    return [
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
      ...(figure.isBand ? ["Pale band: the ranges."] : []),
    ];
  }
}
export type DrawPlot = typeof drawPlot;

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

function drawAny(
  figure: Exclude<Figure, WorkFigure>,
  options: FigureDrawingOptions,
  measure: MeasureFigureText,
): Omit<FigureDrawing, "svg"> & { readonly elements: ReadonlyArray<FigureElement> } {
  if (figure.kind === "panels") return drawPanels(figure, options, measure, drawPlot);
  if (figure.kind === "lines" || figure.kind === "bars") return drawPlot(figure, options, measure);
  return drawSingle(figure, options, measure);
}

/** A figure for this width. With `number`, the caption stands below it as `Fig. n.` */
export function drawFigure(figure: Figure, options: FigureDrawingOptions): FigureDrawing {
  const measure = options.measure ?? estimateWidth;
  const width = Math.max(120, options.width);
  const isWork = figure.kind === "work";
  const drawn = isWork
    ? { ...drawWork(figure, width, measure), width, names: [], plot: null, areas: [], notes: [] }
    : drawAny(figure, { ...options, width }, measure);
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
    areas: drawn.areas,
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
