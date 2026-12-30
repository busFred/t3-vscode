/** Draws a map: a grid of numbers as colors, with its scale, marks and lines of equal value. */
import type { FigureColors, FigureSide, MapFigure } from "./figure.ts";
import { figureColor, gridPicture, isLight } from "./figureColors.ts";
import {
  drawXLabels,
  element,
  type FigureBox,
  type FigureElement,
  label,
  LETTER,
  mark,
  type MeasureFigureText,
  path,
  round,
  stepLabel,
  stepWidth,
  wrap,
} from "./figureElements.ts";
import type { FigureArea } from "./figureLayout.ts";
import { contourLines, type FigurePoint, type FigureTick, linearTicks } from "./figureNumbers.ts";

export interface MapScale {
  readonly low: number;
  readonly high: number;
  readonly ticks: ReadonlyArray<FigureTick>;
  readonly colors: FigureColors;
  readonly name: string;
}

const font = { size: LETTER };
export const extentOf = (values: Float64Array): readonly [low: number, high: number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const value of values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return [low, high];
};

/** One scale for all these maps. Below and above zero, both ends are as far from it. */
export function mapScale(maps: ReadonlyArray<MapFigure>, colors: FigureColors): MapScale {
  const extents = maps.map((map) => extentOf(map.values));
  let min = Math.min(...extents.map(([low]) => low));
  let max = Math.max(...extents.map(([, high]) => high));
  if (min < 0 && max > 0 && colors === "blue to red") {
    max = Math.max(-min, max);
    min = -max;
  } else if (min > 0 && min < max / 2) min = 0;
  // Ends close to the values keep the colors apart; the numbers beside them can be fewer.
  const { low, high } = linearTicks(min, max, 10);
  const slack = 1e-9 * (high - low);
  const ticks = linearTicks(low, high, 5).ticks.filter(
    ({ value }) => value >= low - slack && value <= high + slack,
  );
  return { low, high, ticks, colors, name: maps[0]!.axis };
}

const shareOf = (scale: MapScale, value: number) => (value - scale.low) / (scale.high - scale.low);

/** Square cells, unless the map would be too flat or too narrow for that. */
export const mapAspect = (figure: MapFigure) =>
  Math.min(2.5, Math.max(0.6, figure.columns.count / figure.rows.count));

export const isSameMap = (one: MapFigure, other: MapFigure) =>
  one.axis === other.axis &&
  JSON.stringify([one.rows, one.columns]) === JSON.stringify([other.rows, other.columns]);

/** The numbers beside a side: its ends and its middle where that is whole, else round steps. */
function sideTicks({ from, to }: FigureSide, room: number): ReadonlyArray<FigureTick> {
  const [low, high] = [Math.min(from, to), Math.max(from, to)];
  const span = high - low;
  if (Number.isInteger(low) && span % 8 === 0) {
    const values = room < 60 ? [low, high] : [low, low + span / 2, high];
    return values.map((value) => ({ value, text: value.toLocaleString("en-US") }));
  }
  const slack = 1e-9 * span;
  return linearTicks(low, high, Math.max(2, Math.min(5, room / 45))).ticks.filter(
    ({ value }) => value >= low - slack && value <= high + slack,
  );
}

export function rowNamesWidth(side: FigureSide, most: number, measure: MeasureFigureText): number {
  if (side.names === null)
    return Math.max(...sideTicks(side, 200).map((tick) => stepWidth(tick.text, measure)));
  return Math.min(most, Math.max(...side.names.map((name) => measure(name, font))));
}

/** The room a scale takes at the right of its map. */
export const scaleBarWidth = (scale: MapScale, measure: MeasureFigureText) =>
  10 + 12 + 5 + Math.max(...scale.ticks.map((tick) => stepWidth(tick.text, measure))) + 22;

export function drawScaleBar(
  scale: MapScale,
  { left, top, height }: Pick<FigureBox, "left" | "top" | "height">,
  measure: MeasureFigureText,
): ReadonlyArray<FigureElement> {
  const steps = 200;
  const values = Float64Array.from(
    { length: steps },
    (_, index) => scale.high - ((index + 0.5) / steps) * (scale.high - scale.low),
  );
  const box = { x: round(left), y: round(top), width: 12, height: round(height) };
  const widest = Math.max(...scale.ticks.map((tick) => stepWidth(tick.text, measure)));
  const lines = wrap(scale.name, Math.max(80, height + 16), font, measure).slice(0, 2);
  return [
    element("image", {
      ...box,
      href: gridPicture(values, 1, steps, (value) => shareOf(scale, value), scale.colors),
      preserveAspectRatio: "none",
    }),
    element("rect", { ...box, fill: "none", stroke: "#000", "stroke-width": 0.8 }),
    ...scale.ticks.flatMap(({ value, text }) => {
      const y = top + height - shareOf(scale, value) * height;
      return [
        ...(y > top + 1 && y < top + height - 1
          ? [path(`M${round(left + 12)} ${round(y)}h-3`, { "stroke-width": 0.7 })]
          : []),
        stepLabel(text, left + 17, y + 4),
      ];
    }),
    ...lines.map((line, index) =>
      element(
        "text",
        {
          transform: `translate(${round(left + 17 + widest + 14 + (index - lines.length + 1) * 14)} ${round(top + height / 2)}) rotate(-90)`,
          "text-anchor": "middle",
        },
        line,
      ),
    ),
  ];
}

/** A mark that is seen on dark and on light cells. */
export function drawMapMark(index: number, x: number, y: number): FigureElement {
  if (index === 0)
    return element("circle", {
      cx: round(x),
      cy: round(y),
      r: 4,
      fill: "#fff",
      stroke: "#000",
      "stroke-width": 1.3,
    });
  if (index > 1) return mark(index === 2 ? 2 : 6, x, y, false);
  const square = (half: number, stroke: string, width: number) =>
    element("rect", {
      x: round(x - half),
      y: round(y - half),
      width: 2 * half,
      height: 2 * half,
      fill: "none",
      stroke,
      "stroke-width": width,
    });
  return element("g", {}, square(4.8, "#fff", 1), square(3.5, "#000", 1.6));
}

const MAX_CONTOUR_POINTS = 10_000;
interface Contour {
  readonly level: number;
  readonly lines: ReadonlyArray<ReadonlyArray<FigurePoint>>;
}
const contourCache = new WeakMap<MapFigure, ReadonlyArray<Contour>>();

/** The lines of a map; none for a level that crosses it nearly everywhere. */
export function contoursOf(figure: MapFigure): ReadonlyArray<Contour> {
  const known = contourCache.get(figure);
  if (known !== undefined) return known;
  const { values, columns, rows } = figure;
  let left = MAX_CONTOUR_POINTS;
  const found = figure.contours.flatMap((level): Contour[] => {
    const lines = contourLines(values, columns.count, rows.count, level, left);
    if (lines === null) return [];
    left -= lines.reduce((sum, line) => sum + line.length, 0);
    return [{ level, lines }];
  });
  contourCache.set(figure, found);
  return found;
}

function drawContours(
  figure: MapFigure,
  box: FigureBox,
  scale: MapScale,
  measure: MeasureFigureText,
): ReadonlyArray<FigureElement> {
  const { values, columns, rows } = figure;
  const ink = (value: number) =>
    Number.isNaN(value) || isLight(figureColor(scale.colors, shareOf(scale, value)))
      ? "#000"
      : "#fff";
  const toPage = ([column, row]: FigurePoint): FigurePoint => [
    box.left + ((column + 0.5) / columns.count) * box.width,
    box.top + ((row + 0.5) / rows.count) * box.height,
  ];
  const cellAt = (x: number, y: number) =>
    values[
      Math.min(rows.count - 1, Math.floor(((y - box.top) / box.height) * rows.count)) *
        columns.count +
        Math.min(columns.count - 1, Math.floor(((x - box.left) / box.width) * columns.count))
    ]!;
  const all = contoursOf(figure).map(({ level, lines }) => ({
    level,
    lines: lines.map((line) => line.map(toPage)),
  }));
  const taken: FigureBox[] = [];
  const isOver = (one: FigureBox, other: FigureBox) =>
    one.left < other.left + other.width + 2 &&
    other.left < one.left + one.width + 2 &&
    one.top < other.top + other.height + 1 &&
    other.top < one.top + one.height + 1;
  return [
    ...all.map(({ level, lines }) =>
      path(
        lines
          .map((line) => {
            const [start, end] = [line[0]!, line.at(-1)!];
            const isRing = line.length > 3 && start[0] === end[0] && start[1] === end[1];
            const points = (isRing ? line.slice(0, -1) : line).map(
              ([x, y]) => `${round(x)} ${round(y)}`,
            );
            return `M${points.join("L")}${isRing ? "Z" : ""}`;
          })
          .join(""),
        { stroke: ink(level), "stroke-width": 1, "stroke-linejoin": "round" },
      ),
    ),
    ...all.flatMap(({ level, lines }) => {
      const longest = lines.reduce<ReadonlyArray<FigurePoint>>(
        (best, line) => (line.length > best.length ? line : best),
        [],
      );
      if (longest.length === 0) return [];
      const text = String(level).replace("-", "−");
      const width = measure(text, font);
      const [top, bottom] = [
        longest.reduce((best, point) => (point[1] < best[1] ? point : best)),
        longest.reduce((best, point) => (point[1] > best[1] ? point : best)),
      ];
      const places = [
        { x: top[0], y: top[1] - 14 },
        { x: bottom[0], y: bottom[1] + 3 },
        { x: top[0], y: top[1] + 2 },
        { x: bottom[0], y: bottom[1] - 14 },
      ]
        .map(({ x, y }) => ({ left: x - width / 2, top: y, width, height: 12 }))
        .filter(
          (place) =>
            place.left > box.left + 2 &&
            place.top > box.top + 1 &&
            place.left + width < box.left + box.width - 2 &&
            place.top + 12 < box.top + box.height - 1 &&
            !taken.some((other) => isOver(place, other)),
        );
      const isOnLine = (place: FigureBox) =>
        all.some((other) =>
          other.lines.some((line) =>
            line.some(
              ([x, y]) =>
                x > place.left && x < place.left + width && y > place.top && y < place.top + 12,
            ),
          ),
        );
      const place = places.find((one) => !isOnLine(one)) ?? places[0];
      if (place === undefined) return [];
      taken.push(place);
      return [
        label(text, place.left, place.top + 10.5, {
          fill: ink(cellAt(place.left + width / 2, place.top + 6)),
        }),
      ];
    }),
  ];
}

/** Slanted lines over the cells without a value. */
function drawMissing(figure: MapFigure, box: FigureBox): ReadonlyArray<FigureElement> {
  const { values, columns, rows } = figure;
  if (!values.some(Number.isNaN)) return [];
  const isMissing = (x: number, y: number) =>
    Number.isNaN(
      values[
        Math.floor((y / box.height) * rows.count) * columns.count +
          Math.floor((x / box.width) * columns.count)
      ],
    );
  let d = "";
  for (let sum = 5; sum < box.width + box.height; sum += 5) {
    let start = -1;
    const first = Math.max(0, Math.ceil(sum - box.height + 0.5));
    const last = Math.min(box.width - 0.5, sum - 0.5);
    for (let x = first; x <= last + 1; x += 1) {
      const isInside = x <= last && isMissing(x, sum - x);
      if (isInside && start < 0) start = x;
      if (!isInside && start >= 0) {
        const end = Math.min(x, last);
        d += `M${round(box.left + start)} ${round(box.top + sum - start)}L${round(box.left + end)} ${round(box.top + sum - end)}`;
        start = -1;
      }
    }
  }
  return [path(d, { stroke: "#777", "stroke-width": 0.7 })];
}

export const plainNumber = (value: number) =>
  Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-4)
    ? String(Number(value.toPrecision(4)))
    : value.toLocaleString("en-US", { maximumSignificantDigits: 4 });

/** `Pixel row 20`: the counted cell, the name of it, or the number at its middle. */
function cellName(side: FigureSide, index: number, word: string): string {
  const name = side.label.replace(/\s*[([][^()[\]]*[)\]]\s*$/, "") || word;
  const named = side.names?.[index];
  if (named !== undefined) return side.label === "" ? named : `${name}: ${named}`;
  const step = (side.to - side.from) / side.count;
  if (Math.abs(step) === 1 && Number.isInteger(side.from))
    return `${name} ${plainNumber(Math.max(side.from + index * step, side.from + (index + 1) * step))}`;
  const unit = /[([]([^()[\]]*)[)\]]\s*$/.exec(side.label)?.[1];
  return `${name} ${plainNumber(side.from + (index + 0.5) * step)}${unit === undefined ? "" : ` ${unit}`}`;
}

export interface DrawnMap {
  readonly elements: ReadonlyArray<FigureElement>;
  /** What the names below the map take. */
  readonly namesHeight: number;
  readonly area: FigureArea;
}

export function drawMap(
  figure: MapFigure,
  box: FigureBox,
  scale: MapScale,
  shows: { readonly rows: boolean; readonly columns: boolean },
  /** The names of the marks of the whole figure, for one look in all of its maps. */
  names: ReadonlyArray<string>,
  measure: MeasureFigureText,
): DrawnMap {
  const { rows, columns, values } = figure;
  const { left, top, width, height } = box;
  const [right, bottom] = [left + width, top + height];
  const cell = { width: width / columns.count, height: height / rows.count };
  const xOf = (value: number) =>
    left + ((value - columns.from) / (columns.to - columns.from)) * width;
  const yOf = (value: number) => top + ((value - rows.from) / (rows.to - rows.from)) * height;
  const frame = { x: round(left), y: round(top), width: round(width), height: round(height) };
  const elements: FigureElement[] = [
    element("image", {
      ...frame,
      href: gridPicture(
        values,
        columns.count,
        rows.count,
        (value) => shareOf(scale, value),
        scale.colors,
      ),
      preserveAspectRatio: "none",
      // Cells finer than the screen are averaged, or whole lines of them would be left out.
      ...(Math.min(cell.width, cell.height) >= 1 ? { "image-rendering": "pixelated" } : {}),
    }),
    ...drawMissing(figure, box),
    ...drawContours(figure, box, scale, measure),
  ];
  let ticks = "";
  let namesHeight = 0;
  if (columns.names === null) {
    for (const { value, text } of sideTicks(columns, width)) {
      const x = xOf(value);
      if (x > left + 1 && x < right - 1) ticks += `M${round(x)} ${round(bottom)}v-4`;
      const anchor = x < left + 8 ? "start" : x > right - 8 ? "end" : "middle";
      if (shows.columns) elements.push(stepLabel(text, x, bottom + 14, { "text-anchor": anchor }));
    }
    namesHeight = 18;
  } else if (shows.columns) {
    const drawn = drawXLabels(
      columns.names,
      (index) => left + (index + 0.5) * cell.width,
      cell.width,
      bottom,
      right + 10,
      measure,
    );
    elements.push(...drawn.elements);
    namesHeight = drawn.height;
  }
  if (rows.names === null)
    for (const { value, text } of sideTicks(rows, height)) {
      const y = yOf(value);
      if (y > top + 1 && y < bottom - 1) ticks += `M${round(left)} ${round(y)}h4`;
      if (shows.rows) elements.push(stepLabel(text, left - 5, y + 4, { "text-anchor": "end" }));
    }
  else if (shows.rows) {
    const every = Math.max(1, Math.ceil(13 / cell.height));
    const room = rowNamesWidth(rows, left - 5, measure) + 1;
    const most = Math.max(1, Math.floor((cell.height * every) / 14));
    rows.names.forEach((name, index) => {
      if (index % every !== 0) return;
      const lines = wrap(name, room, font, measure).slice(0, most);
      lines.forEach((line, at) =>
        elements.push(
          label(
            line,
            left - 5,
            top + (index + 0.5) * cell.height + 4 + (at - (lines.length - 1) / 2) * 14,
            { "text-anchor": "end" },
          ),
        ),
      );
    });
  }
  if (ticks !== "") elements.push(path(ticks, { "stroke-width": 0.7 }));
  elements.push(element("rect", { ...frame, fill: "none", stroke: "#000", "stroke-width": 0.8 }));
  for (const one of figure.marks)
    for (const { column, row } of one.at)
      elements.push(drawMapMark(names.indexOf(one.name), xOf(column), yOf(row)));

  const name = scale.name.replace(/\s*[([][^()[\]]*[)\]]\s*$/, "");
  return {
    elements,
    namesHeight,
    area: {
      ...box,
      name: "",
      count: values.length,
      stride: columns.count,
      nearest: (x, y) => {
        const at = (share: number, count: number) =>
          Math.max(0, Math.min(count - 1, Math.floor(share * count)));
        return (
          at((y - top) / height, rows.count) * columns.count + at((x - left) / width, columns.count)
        );
      },
      reading: (index) => {
        const [column, row] = [index % columns.count, Math.floor(index / columns.count)];
        const value = values[index]!;
        const unit = /^\S{1,4}$/.test(figure.unit) ? ` ${figure.unit}`.replace(" %", "%") : "";
        const second = cellName(rows, row, "Row");
        const x = left + (column + 0.5) * cell.width;
        const y = top + (row + 0.5) * cell.height;
        const size = { width: Math.max(5, cell.width + 2), height: Math.max(5, cell.height + 2) };
        return {
          mark: element("rect", {
            x: round(x - size.width / 2),
            y: round(y - size.height / 2),
            width: round(size.width),
            height: round(size.height),
            fill: "none",
            stroke: "#000",
            "stroke-width": 2,
          }),
          at: [x, y],
          title: "",
          lines: [
            `${cellName(columns, column, "Column")}, ${/^[A-Z][a-z]/.test(second) && rows.names === null ? second[0]!.toLowerCase() + second.slice(1) : second}`,
            `${name} ${Number.isNaN(value) ? "no value" : plainNumber(value) + unit}`,
          ],
        };
      },
    },
  };
}
