/** Draws the kinds that show single values: points, a histogram, and boxes with points. */
import type { FigureValue, PlotFigure } from "./figure.ts";
import type { FigureDrawingOptions } from "./figureDrawing.ts";
import {
  drawGoal,
  drawSteps,
  drawXLabels,
  element,
  errorBar,
  type FigureBox,
  type FigureElement,
  type FigureSample,
  figureValueText,
  freePlace,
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
  stepLabel,
  stepWidth,
  withMinus,
  withUnit,
  wrap,
} from "./figureElements.ts";
import {
  type DrawnPart,
  drawLegendBelow,
  type FigureArea,
  type LegendEntry,
} from "./figureLayout.ts";
import { binValues, boxValues, type FigureTick, linearTicks, logTicks } from "./figureNumbers.ts";

const font = { size: LETTER };
const BLUE = "#257de0";

/** Drawn one by one, more marks than this are too much for the page. */
const MANY_MARKS = 600;

interface Axis {
  readonly low: number;
  readonly high: number;
  readonly ticks: ReadonlyArray<FigureTick>;
  readonly isLog: boolean;
}

function axisOf(values: ReadonlyArray<number>, isLog: boolean, count: number): Axis {
  let min = values.reduce((best, value) => Math.min(best, value), Infinity);
  let max = values.reduce((best, value) => Math.max(best, value), -Infinity);
  if (isLog) return { ...logTicks(min, max, count), isLog };
  if (min > 0 && min < max / 2) min = 0;
  if (max < 0 && max > min / 2) max = 0;
  const ticks = linearTicks(min, max, count, 0.12);
  // No room is needed where the axis starts at zero.
  if (min !== 0) return { ...ticks, isLog };
  return { ...ticks, low: 0, ticks: ticks.ticks.filter((tick) => tick.value >= 0), isLog };
}

const placeOn = ({ low, high, isLog }: Axis, value: number) =>
  isLog ? Math.log(value / low) / Math.log(high / low) : (value - low) / (high - low);

const plain = (value: number) => value.toLocaleString("en-US", { maximumSignificantDigits: 4 });

/** Everything around the values: the frame, the steps, and the names of both axes. */
function drawFrame(
  width: number,
  boxHeight: number,
  y: Axis,
  names: { readonly x: string; readonly y: string },
  most: number,
  measure: MeasureFigureText,
) {
  const titles = wrap(names.y, boxHeight + 20, font, measure).slice(0, 2);
  const beside = Math.max(...y.ticks.map((tick) => stepWidth(tick.text, measure)));
  const own = Math.max(38, titles.length * 15 + 9 + beside);
  const boxWidth = Math.min(most, width - own - 8);
  const left = own + (width - own - 8 - boxWidth) / 2;
  const box = { left, top: 8, width: boxWidth, height: boxHeight };
  const bottom = box.top + box.height;
  const yOf = (value: number) => bottom - placeOn(y, value) * boxHeight;
  const right = left + boxWidth;
  let ticks = "";
  const elements: FigureElement[] = [
    element("rect", {
      x: round(left),
      y: box.top,
      width: round(boxWidth),
      height: boxHeight,
      fill: "none",
      stroke: "#000",
      "stroke-width": 0.8,
    }),
  ];
  for (const { value, text } of y.ticks) {
    const at = yOf(value);
    if (at < bottom - 1 && at > box.top + 1)
      ticks += `M${round(left)} ${round(at)}h4M${round(right)} ${round(at)}h-4`;
    elements.push(stepLabel(text, left - 5, at + 4, { "text-anchor": "end" }));
  }
  if (y.low < 0 && y.high > 0) ticks += `M${round(left)} ${round(yOf(0))}H${round(right)}`;
  elements.push(path(ticks, { "stroke-width": 0.7 }));
  titles.forEach((line, index) =>
    elements.push(
      element(
        "text",
        {
          transform: `translate(${round(left - own + 12 + index * 15)} ${round(box.top + boxHeight / 2)}) rotate(-90)`,
          "text-anchor": "middle",
        },
        line,
      ),
    ),
  );
  const finish = (xNames: { elements: ReadonlyArray<FigureElement>; height: number }) => {
    elements.push(...xNames.elements);
    let height = bottom + xNames.height;
    if (names.x !== "")
      for (const line of wrap(names.x, boxWidth + 20, font, measure)) {
        height += 15;
        elements.push(label(line, left + boxWidth / 2, height, { "text-anchor": "middle" }));
      }
    return height + 5;
  };
  return { box, bottom, right, yOf, elements, finish };
}

const xTickMarks = (places: ReadonlyArray<number>, bottom: number) =>
  path(places.map((x) => `M${round(x)} ${round(bottom)}v-4`).join(""), { "stroke-width": 0.7 });

type SpreadOptions = Pick<FigureDrawingOptions, "hidden" | "focus">;
type DrawnSpread = DrawnPart & {
  readonly names: ReadonlyArray<FigureBox & { readonly name: string }>;
};

export function drawSpread(
  figure: PlotFigure,
  width: number,
  boxHeight: number,
  options: SpreadOptions & { readonly width: number },
  measure: MeasureFigureText,
  isAlone: boolean,
): DrawnSpread {
  if (figure.kind === "histogram")
    return drawHistogram(figure, width, boxHeight, measure, isAlone ? 460 : Infinity);
  if (figure.kind === "boxes")
    return drawBoxes(figure, width, boxHeight, measure, isAlone ? 130 : Infinity);
  return drawPoints(figure, width, boxHeight, isAlone ? options : {}, measure);
}

/** Circles, squares and so on, every second one blue; with estimates among them, hollow means one. */
const pointMark = (series: number, x: number, y: number, isFilled: boolean) => {
  const { tag, attributes } = mark(series, x, y, false);
  return element(tag, { ...attributes, fill: isFilled ? BLUE : "#fff", "stroke-width": 0.8 });
};

function drawPoints(
  figure: PlotFigure,
  width: number,
  boxHeight: number,
  options: SpreadOptions,
  measure: MeasureFigureText,
): DrawnSpread {
  const { series, unit } = figure;
  const places = figure.xValues!;
  const hidden = options.hidden ?? new Set<string>();
  const all = series.flatMap((one) => one.values).filter((value) => value !== null);
  const y = axisOf(
    [
      ...all.flatMap((value) => [
        value.value,
        ...(value.range === null ? [] : [value.range.low.value, value.range.high.value]),
      ]),
      ...(figure.goal === null ? [] : [figure.goal.value]),
    ],
    figure.log.y,
    Math.max(3, boxHeight / 36),
  );
  const x = axisOf(places, figure.log.x, Math.max(2, Math.min(6, width / 80)));
  const { box, bottom, right, yOf, elements, finish } = drawFrame(
    width,
    boxHeight,
    y,
    { x: figure.xLabel, y: figure.axis },
    Infinity,
    measure,
  );
  const xAt = (value: number) => box.left + placeOn(x, value) * box.width;
  const steps = drawSteps(x.ticks, xAt, bottom, width, measure);
  elements.push(
    xTickMarks(
      steps.places.filter((at) => at > box.left + 1 && at < right - 1),
      bottom,
    ),
  );
  const xOf = (index: number) => xAt(places[index]!);
  const samples = plotSamples(figure, hidden, xOf, yOf, true);
  const goal =
    figure.goal === null ? null : drawGoal(figure.goal, unit, box, yOf, samples, measure);
  if (goal !== null) elements.push(...goal.elements);

  const hasEstimates = all.some((value) => value.isEstimate);
  const isFilled = (index: number, value: FigureValue | null) =>
    hasEstimates ? value?.isEstimate !== true : index % 2 === 1;
  const isMany = all.length > MANY_MARKS;
  series.forEach((one, index) => {
    if (hidden.has(one.name)) return;
    const parts: FigureElement[] = [];
    let errors = "";
    let dots = "";
    one.values.forEach((value, at) => {
      if (value === null) return;
      if (value.range !== null)
        errors += errorBar(xOf(at), yOf(value.range.low.value), yOf(value.range.high.value));
      if (isMany) dots += `M${round(xOf(at))} ${round(yOf(value.value))}h0`;
      else parts.push(pointMark(index, xOf(at), yOf(value.value), isFilled(index, value)));
    });
    if (errors !== "") parts.unshift(path(errors, { "stroke-width": 0.9 }));
    if (dots !== "") {
      const look = { "stroke-width": 3, "stroke-linecap": index % 4 < 2 ? "round" : "square" };
      parts.push(
        path(dots, { ...look, stroke: ["#000", BLUE][index % 2]!, "stroke-opacity": 0.55 }),
      );
    }
    const isPale = options.focus != null && options.focus !== one.name;
    elements.push(element("g", isPale ? { opacity: PALE } : {}, ...parts));
  });
  let height = finish(steps);

  const entries = series.map((one, index): LegendEntry => ({
    name: one.name,
    width: 10,
    sample: (left, top) => {
      const isHidden = hidden.has(one.name);
      return [
        element(
          "g",
          isHidden ? { opacity: 0.35 } : {},
          isMany
            ? path(`M${round(left)} ${round(top)}h0`, {
                stroke: ["#000", BLUE][index % 2]!,
                "stroke-width": 5,
                "stroke-linecap": index % 4 < 2 ? "round" : "square",
              })
            : pointMark(index, left, top, hasEstimates || isFilled(index, null)),
        ),
      ];
    },
  }));
  let names: DrawnSpread["names"] = [];
  if (series.length > 1) {
    // Hiding a name must not move the names, so all points count here.
    const still = plotSamples(figure, new Set(), xOf, yOf, true);
    const size = {
      width: 18 + Math.max(...series.map((one) => measure(one.name, font))),
      height: series.length * LINE,
    };
    const corners = [
      { left: right - size.width - 8, top: box.top + 5 },
      { left: box.left + 8, top: box.top + 5 },
      { left: right - size.width - 8, top: bottom - size.height - 5 },
      { left: box.left + 8, top: bottom - size.height - 5 },
    ].map((corner) => ({ ...corner, ...size }));
    const inside = freePlace(corners, box, [...still, ...(goal?.samples ?? [])], 5);
    if (inside === undefined) {
      const legend = drawLegendBelow(entries, 0, height + 2, width, measure);
      elements.push(...legend.elements);
      names = legend.names;
      height += legend.height + 4;
    } else {
      names = entries.map((entry, index) => {
        const top = inside.top + index * LINE;
        elements.push(
          ...entry.sample(inside.left + 5, top + 8.5),
          label(entry.name, inside.left + 16, top + 13),
        );
        return { name: entry.name, left: inside.left, top, width: inside.width, height: LINE };
      });
    }
  }
  const points = series.flatMap((one, index) =>
    hidden.has(one.name)
      ? []
      : one.values.flatMap((value, at) => (value === null ? [] : [{ one, index, value, at }])),
  );
  // From left to right, for the arrow keys.
  points.sort((a, b) => places[a.at]! - places[b.at]!);
  const area: FigureArea = {
    ...box,
    name: "",
    count: points.length,
    stride: 0,
    nearest: (atX, atY) => {
      let best = 0;
      let nearest = Infinity;
      for (const [index, point] of points.entries()) {
        const away = Math.hypot(xOf(point.at) - atX, yOf(point.value.value) - atY);
        if (away < nearest) [best, nearest] = [index, away];
      }
      return best;
    },
    reading: (index) => {
      const { one, value, at } = points[index]!;
      const range = value.range === null ? "" : ` (${rangeText(value.range, unit)})`;
      const [left, top] = [xOf(at), yOf(value.value)];
      const xText = withUnitOf(figure.xLabel, figure.x[at]!);
      return {
        mark: element("circle", {
          cx: round(left),
          cy: round(top),
          r: 6,
          fill: "none",
          stroke: "#000",
          "stroke-width": 1.2,
        }),
        at: [left, top],
        title: series.length > 1 ? one.name : "",
        lines: [xText, `${bare(figure.axis)} ${figureValueText(value, unit)}${range}`],
      };
    },
  };
  return {
    elements,
    box,
    height,
    names,
    areas: points.length === 0 ? [] : [area],
    notes: hasEstimates
      ? [
          isMany
            ? "Some values are estimates; the table marks them with ~."
            : "Hollow marks: estimates.",
        ]
      : [],
  };
}

const bare = (axis: string) => axis.replace(/\s*[([][^()[\]]*[)\]]\s*$/, "") || axis;
const withUnitOf = (axis: string, text: string) => {
  const unit = /[([]([^()[\]]+)[)\]]\s*$/.exec(axis)?.[1] ?? "";
  return `${bare(axis)} ${withUnit(text, unit)}`.trim();
};

function drawHistogram(
  figure: PlotFigure,
  width: number,
  boxHeight: number,
  measure: MeasureFigureText,
  most: number,
): DrawnSpread {
  const values = figure.series[0]!.values.filter((value) => value !== null);
  const { bins, middle, step } = binValues(values.map((value) => value.value));
  const highest = Math.max(...bins.map((bin) => bin.count));
  // The word for the middle value stands above the bars.
  const y = linearTicks(0, highest * 1.16, Math.max(1, Math.min(4, highest)));
  const word = figure.xLabel === "" ? "Count" : figure.xLabel;
  const { box, bottom, yOf, elements, finish } = drawFrame(
    width,
    boxHeight,
    { ...y, ticks: y.ticks.filter((tick) => Number.isInteger(tick.value)), isLog: false },
    { x: figure.axis, y: word },
    most,
    measure,
  );
  const [low, high] = [bins[0]!.from, bins.at(-1)!.to];
  const xAt = (value: number) => box.left + ((value - low) / (high - low)) * box.width;
  const every =
    [1, 2, 5, 10, 20].find((factor) => bins.length / factor <= box.width / 45) ?? bins.length;
  const steps = drawSteps(
    [...bins.map((bin) => bin.from), high]
      .filter((value) => Math.round(value / step) % every === 0)
      .map((value) => ({ value, text: plain(value) })),
    xAt,
    bottom,
    width,
    measure,
  );
  for (const bin of bins)
    if (bin.count > 0)
      elements.push(
        element("rect", {
          x: round(xAt(bin.from)),
          y: round(yOf(bin.count)),
          width: round(xAt(bin.to) - xAt(bin.from)),
          height: round(bottom - yOf(bin.count)),
          fill: "#d9d9d9",
          stroke: "#000",
          "stroke-width": 0.7,
        }),
      );
  const at = xAt(middle);
  const sides = [`Middle value ${withMinus(plain(middle))}`, `Middle ${withMinus(plain(middle))}`]
    .map((text) => ({ text, width: measure(text, font) }))
    .flatMap(({ text, width: wide }) => [
      { text, left: at + 6, isFree: at + 6 + wide < box.left + box.width - 3 },
      { text, left: at - 6 - wide, isFree: at - 6 - wide > box.left + 3 },
    ]);
  const named = sides.find((side) => side.isFree);
  elements.push(
    path(`M${round(at)} ${round(bottom)}V${box.top}`, { "stroke-dasharray": "5 3" }),
    ...(named === undefined ? [] : [label(named.text, named.left, box.top + 14)]),
  );
  const height = finish(steps);
  const area: FigureArea = {
    ...box,
    name: "",
    count: bins.length,
    stride: 0,
    nearest: (x) =>
      Math.max(
        0,
        Math.min(bins.length - 1, Math.floor(((x - box.left) / box.width) * bins.length)),
      ),
    reading: (index) => {
      const bin = bins[index]!;
      const left = xAt(bin.from);
      return {
        mark: element("rect", {
          x: round(left),
          y: round(yOf(bin.count)),
          width: round(xAt(bin.to) - left),
          height: round(bottom - yOf(bin.count)),
          fill: "none",
          stroke: "#000",
          "stroke-width": 2,
        }),
        at: [(left + xAt(bin.to)) / 2, yOf(bin.count)],
        title: `${plain(bin.from)} to ${withUnit(plain(bin.to), figure.unit)}`,
        lines: [`${word}: ${bin.count.toLocaleString("en-US")}`],
      };
    },
  };
  return {
    elements,
    box,
    height,
    names: [],
    areas: [area],
    notes: [
      `Each bar: ${withUnit(plain(step), figure.unit)} wide. Dashed line: the middle value${named === undefined ? `, ${withUnit(plain(middle), figure.unit)}` : ""}.`,
      ...(values.some((value) => value.isEstimate)
        ? ["Some values are estimates; the table marks them with ~."]
        : []),
    ],
  };
}

export const BOX_NOTE =
  "Box: the middle half of the values, with the middle value as a thick line; the ends reach the lowest and the highest.";

/** Fewer values than this have no middle half to speak of. */
export const BOX_FROM = 5;

function drawBoxes(
  figure: PlotFigure,
  width: number,
  boxHeight: number,
  measure: MeasureFigureText,
  slotMost: number,
): DrawnSpread {
  const { series, unit } = figure;
  const values = series.map((one) =>
    one.values.filter((value) => value !== null).map((value) => value.value),
  );
  const y = axisOf(
    [...values.flat(), ...(figure.goal === null ? [] : [figure.goal.value])],
    false,
    Math.max(3, boxHeight / 36),
  );
  const { box, bottom, yOf, elements, finish } = drawFrame(
    width,
    boxHeight,
    y,
    { x: "", y: figure.axis },
    slotMost * series.length,
    measure,
  );
  const slot = box.width / series.length;
  const xOf = (index: number) => box.left + slot * (index + 0.5);
  const boxWidth = Math.min(34, slot * 0.34);
  const spread = Math.min(8, slot * 0.12);
  const names = drawXLabels(
    series.map((one) => one.name),
    xOf,
    slot,
    bottom,
    width,
    measure,
  );
  elements.push(xTickMarks(names.places, bottom));
  const samples: FigureSample[] = [];
  const boxes = values.map((own) => (own.length === 0 ? null : boxValues(own)));
  boxes.forEach((found, index) => {
    if (found === null) return;
    const x = xOf(index);
    const half = boxWidth / 2;
    if (values[index]!.length >= BOX_FROM) {
      const cap = half / 2;
      elements.push(
        path(
          `M${round(x)} ${round(yOf(found.low))}V${round(yOf(found.lower))}M${round(x)} ${round(yOf(found.upper))}V${round(yOf(found.high))}` +
            `M${round(x - cap)} ${round(yOf(found.low))}h${round(2 * cap)}M${round(x - cap)} ${round(yOf(found.high))}h${round(2 * cap)}`,
          { "stroke-width": 1 },
        ),
        element("rect", {
          x: round(x - half),
          y: round(yOf(found.upper)),
          width: round(boxWidth),
          height: round(yOf(found.lower) - yOf(found.upper)),
          fill: "#fff",
          stroke: "#000",
          "stroke-width": 1,
        }),
      );
    }
    elements.push(
      path(`M${round(x - half)} ${round(yOf(found.middle))}h${round(boxWidth)}`, {
        "stroke-width": 2,
      }),
    );
    // Beside each other as evenly as a sunflower's seeds, the same each time it is drawn.
    const dots = values[index]!.map((value, at) => {
      const place = x + half + 5 + ((at * 0.618034) % 1) * spread;
      samples.push([place, yOf(value), index]);
      return `M${round(place)} ${round(yOf(value))}h0`;
    });
    elements.push(
      path(dots.join(""), { stroke: BLUE, "stroke-width": 3.6, "stroke-linecap": "round" }),
    );
    for (let step = 0; step <= 10; step += 1)
      samples.push([x, yOf(found.low + ((found.high - found.low) * step) / 10), index]);
  });
  const goal =
    figure.goal === null ? null : drawGoal(figure.goal, unit, box, yOf, samples, measure);
  if (goal !== null) elements.push(...goal.elements);
  const height = finish(names);
  const area: FigureArea = {
    ...box,
    name: "",
    count: series.length,
    stride: 0,
    nearest: (x) => Math.max(0, Math.min(series.length - 1, Math.floor((x - box.left) / slot))),
    reading: (index) => {
      const found = boxes[index]!;
      const x = xOf(index);
      const said = (value: number) => withUnit(plain(value), unit);
      return {
        mark: element("rect", {
          x: round(x - slot / 2),
          y: box.top,
          width: round(slot),
          height: boxHeight,
          fill: "#000",
          "fill-opacity": 0.07,
        }),
        at: [x, box.top + 6],
        clear: slot / 2 + 2,
        title: series[index]!.name,
        lines:
          found === null
            ? ["no value"]
            : [
                `Highest ${said(found.high)}`,
                ...(values[index]!.length < BOX_FROM
                  ? []
                  : [`Middle half ${plain(found.lower)} to ${said(found.upper)}`]),
                `Middle ${said(found.middle)}`,
                `Lowest ${said(found.low)}`,
                `${values[index]!.length} values`,
              ],
      };
    },
  };
  const counts = values.map((own) => own.length);
  return {
    elements,
    box,
    height,
    names: [],
    areas: [area],
    notes: [
      ...(counts.some((count) => count >= BOX_FROM)
        ? [BOX_NOTE]
        : ["Thick line: the middle value."]),
      ...(counts.some((count) => count > 0 && count < BOX_FROM)
        ? [`No box below ${BOX_FROM} values.`]
        : []),
      ...(series.some((one) => one.values.some((value) => value?.isEstimate))
        ? ["Some values are estimates; the table marks them with ~."]
        : []),
    ],
  };
}
