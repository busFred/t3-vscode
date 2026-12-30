/** Draws points, histograms, boxes and maps, and sets panels side by side. */
import type { FigureColors, MapFigure, PanelsFigure, PlotFigure } from "./figure.ts";
import type { DrawPlot, FigureDrawing, FigureDrawingOptions } from "./figureDrawing.ts";
import {
  bar,
  DASHES,
  element,
  type FigureBox,
  type FigureElement,
  type FigureSample,
  FILLED,
  freePlace,
  label,
  LETTER,
  LINE,
  mark,
  type MeasureFigureText,
  path,
  round,
  withMinus,
  wrap,
} from "./figureElements.ts";
import {
  contoursOf,
  drawMap,
  drawMapMark,
  drawScaleBar,
  isSameMap,
  type MapScale,
  mapAspect,
  mapScale,
  rowNamesWidth,
  scaleBarWidth,
} from "./figureMap.ts";
import { drawSpread } from "./figureSpread.ts";

export interface FigureReading {
  /** Drawn over the place that is read. */
  readonly mark: FigureElement;
  readonly at: readonly [x: number, y: number];
  /** How far to the side the box with the values stays away from there. */
  readonly clear?: number;
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
}

/** A plot whose places are read one at a time. */
export interface FigureArea extends FigureBox {
  readonly name: string;
  readonly count: number;
  /** How far apart two places are that stand above each other; 0 where there is only one row. */
  readonly stride: number;
  readonly nearest: (x: number, y: number) => number;
  readonly reading: (index: number) => FigureReading;
}

export interface DrawnPart {
  readonly elements: ReadonlyArray<FigureElement>;
  readonly box: FigureBox;
  readonly height: number;
  readonly areas: ReadonlyArray<FigureArea>;
  readonly notes: ReadonlyArray<string>;
}

type Drawn = Omit<FigureDrawing, "svg"> & { readonly elements: ReadonlyArray<FigureElement> };

const font = { size: LETTER };

/** The box beside a place, with its values, always inside the drawing. */
export function drawReading(
  reading: FigureReading,
  drawing: { readonly width: number; readonly height: number },
  measure: MeasureFigureText,
): FigureElement {
  const room = Math.min(260, drawing.width - 16);
  const title =
    reading.title === "" ? [] : wrap(reading.title, room, { ...font, isBold: true }, measure);
  const lines = reading.lines.flatMap((line) => wrap(withMinus(line), room, font, measure));
  const width =
    14 +
    Math.max(
      ...title.map((line) => measure(line, { ...font, isBold: true })),
      ...lines.map((line) => measure(line, font)),
    );
  const height = 8 + (title.length + lines.length) * LINE;
  const [x, y] = reading.at;
  const clear = reading.clear ?? 12;
  const left = x + clear + width <= drawing.width ? x + clear : Math.max(1, x - clear - width);
  const top = Math.max(1, Math.min(drawing.height - height - 1, y + 10));
  return element(
    "g",
    {},
    reading.mark,
    element("rect", {
      x: round(left),
      y: round(top),
      width: round(width),
      height,
      fill: "#fff",
      stroke: "#000",
      "stroke-width": 0.8,
    }),
    ...[...title, ...lines].map((line, index) =>
      label(
        line,
        left + 7,
        top + 16 + index * LINE,
        index < title.length ? { "font-weight": 700 } : {},
      ),
    ),
  );
}

const moved = (x: number, y: number, elements: ReadonlyArray<FigureElement>) =>
  element("g", { transform: `translate(${round(x)} ${round(y)})` }, ...elements);

const movedArea = (area: FigureArea, dx: number, dy: number, name: string): FigureArea => ({
  ...area,
  name,
  left: area.left + dx,
  top: area.top + dy,
  nearest: (x, y) => area.nearest(x - dx, y - dy),
  reading: (index) => {
    const reading = area.reading(index);
    return {
      ...reading,
      title: name === "" ? reading.title : name,
      lines:
        name === "" || reading.title === "" ? reading.lines : [reading.title, ...reading.lines],
      mark: moved(dx, dy, [reading.mark]),
      at: [reading.at[0] + dx, reading.at[1] + dy],
    };
  },
});

export interface LegendEntry {
  readonly name: string;
  /** Drawn around this place, with its width. */
  readonly sample: (x: number, y: number) => ReadonlyArray<FigureElement>;
  readonly width: number;
}

function legendLines(
  entries: ReadonlyArray<LegendEntry>,
  width: number,
  measure: MeasureFigureText,
) {
  const lines: Array<{ entries: Array<{ entry: LegendEntry; left: number }>; width: number }> = [];
  for (const entry of entries) {
    const own = entry.width + 6 + Math.min(width - entry.width - 6, measure(entry.name, font));
    let line = lines.at(-1);
    if (line === undefined || line.width + 22 + own > width)
      lines.push((line = { entries: [], width: -22 }));
    line.entries.push({ entry, left: line.width + 22 });
    line.width += 22 + own;
  }
  return lines;
}

/** The names in the middle below a plot, on as few lines as they need. */
export function drawLegendBelow(
  entries: ReadonlyArray<LegendEntry>,
  left: number,
  top: number,
  width: number,
  measure: MeasureFigureText,
) {
  const lines = legendLines(entries, width, measure);
  const names: Array<FigureBox & { name: string }> = [];
  const elements = lines.flatMap((line, row) =>
    line.entries.flatMap(({ entry, left: offset }) => {
      const x = left + (width - line.width) / 2 + offset;
      const y = top + row * LINE;
      names.push({
        name: entry.name,
        left: x,
        top: y,
        height: LINE,
        width: entry.width + 6 + measure(entry.name, font),
      });
      return [
        ...entry.sample(x + entry.width / 2, y + 8.5),
        label(entry.name, x + entry.width + 6, y + 13),
      ];
    }),
  );
  return { elements, names, height: lines.length * LINE };
}

const markEntries = (figures: ReadonlyArray<MapFigure>): ReadonlyArray<LegendEntry> => {
  const names = [...new Set(figures.flatMap((figure) => figure.marks.map((one) => one.name)))];
  return names.map((name, index) => ({
    name,
    width: 10,
    sample: (x, y) => [drawMapMark(index, x, y)],
  }));
};

const isCrossing = (figures: ReadonlyArray<MapFigure>) => {
  const { low, high } = mapScale(figures, "blue");
  return low < 0 && high > 0;
};
const colorsOf = (figures: ReadonlyArray<MapFigure>, chosen: FigureColors | null | undefined) =>
  chosen ??
  figures.find((figure) => figure.colors !== null)?.colors ??
  (isCrossing(figures) ? "blue to red" : "blue");

/** The colors a figure starts with, for the menu that changes them; null without a map. */
export function figureColorsOf(
  figure:
    | PanelsFigure
    | MapFigure
    | { readonly kind: "lines" | "bars" | "points" | "histogram" | "boxes" | "work" },
): FigureColors | null {
  if (figure.kind === "map") return colorsOf([figure], null);
  if (figure.kind !== "panels") return null;
  const maps = figure.panels.flatMap((panel) =>
    panel.figure.kind === "map" ? [panel.figure] : [],
  );
  return maps.length === 0 ? null : colorsOf(maps, null);
}

const meaningNotes = (
  named: ReadonlyArray<{ readonly name: string; readonly meaning: string }>,
) => {
  const told = new Map(
    named.filter((one) => one.meaning !== "").map((one) => [one.name, one.meaning]),
  );
  return [...told].map(([name, meaning]) => `${name}: ${meaning.replace(/\.$/, "")}.`);
};

const HATCH_NOTE = "Hatched: no value.";

function mapNotes(figures: ReadonlyArray<MapFigure>): ReadonlyArray<string> {
  const drawn = figures.map((figure) => contoursOf(figure).map((contour) => contour.level));
  const levels = [...new Set(drawn.flat())].sort((a, b) => a - b);
  const isLeftOut = figures.some((figure, index) => figure.contours.length > drawn[index]!.length);
  return [
    ...(figures.some((figure) => figure.values.some(Number.isNaN)) ? [HATCH_NOTE] : []),
    ...(levels.length === 0
      ? []
      : [`Lines of equal value: ${levels.map((level) => withMinus(String(level))).join(", ")}.`]),
    ...(isLeftOut ? ["Some lines are left out; they would cover the map."] : []),
    ...meaningNotes(figures.flatMap((figure) => figure.marks)),
  ];
}

const upright = (text: string, x: number, y: number) =>
  element(
    "text",
    { transform: `translate(${round(x)} ${round(y)}) rotate(-90)`, "text-anchor": "middle" },
    text,
  );

/** A map with the names of its sides and its own scale, in the middle of this width. */
function drawOwnMap(
  figure: MapFigure,
  width: number,
  maxHeight: number,
  scale: MapScale,
  names: ReadonlyArray<string>,
  measure: MeasureFigureText,
): DrawnPart {
  const barWidth = scaleBarWidth(scale, measure);
  const rowTitle = figure.rows.label === "" ? 0 : 19;
  const left = rowTitle + rowNamesWidth(figure.rows, width * 0.3, measure) + 6;
  const aspect = mapAspect(figure);
  const mapWidth = Math.max(40, Math.min(width - left - barWidth, maxHeight * aspect));
  const box = {
    left: left + Math.max(0, (width - left - barWidth - mapWidth) / 2),
    top: 8,
    width: mapWidth,
    height: Math.max(40, Math.min(maxHeight, mapWidth / aspect)),
  };
  const map = drawMap(figure, box, scale, { rows: true, columns: true }, names, measure);
  const elements = [
    ...map.elements,
    ...drawScaleBar(
      scale,
      { left: box.left + box.width + 10, top: box.top, height: box.height },
      measure,
    ),
  ];
  if (rowTitle > 0)
    elements.push(upright(figure.rows.label, box.left - left + 12, box.top + box.height / 2));
  let height = box.top + box.height + map.namesHeight;
  if (figure.columns.label !== "")
    for (const line of wrap(figure.columns.label, box.width + 60, font, measure)) {
      height += 15;
      elements.push(label(line, box.left + box.width / 2, height, { "text-anchor": "middle" }));
    }
  return { elements, box, height: height + 5, areas: [map.area], notes: [] };
}

export function drawSingle(
  figure: PlotFigure | MapFigure,
  options: FigureDrawingOptions,
  measure: MeasureFigureText,
): Drawn {
  const { width } = options;
  const maxHeight = Math.round(Math.min(options.maxHeight ?? 230, Math.max(176, width * 0.5)));
  if (figure.kind !== "map") {
    const boxHeight = maxHeight - 48;
    const drawn = drawSpread(figure, width, boxHeight, options, measure, true);
    return { ...drawn, width, plot: null, notes: [...drawn.notes, ...meaningNotes(figure.series)] };
  }
  const scale = mapScale([figure], colorsOf([figure], options.colors));
  const entries = markEntries([figure]);
  const drawn = drawOwnMap(
    figure,
    width,
    options.maxHeight ?? 260,
    scale,
    entries.map((entry) => entry.name),
    measure,
  );
  const legend = drawLegendBelow(entries, 0, drawn.height + 2, width, measure);
  return {
    elements: [...drawn.elements, ...legend.elements],
    width,
    height: drawn.height + (entries.length === 0 ? 0 : legend.height + 4),
    names: [],
    plot: null,
    areas: drawn.areas,
    notes: mapNotes([figure]),
  };
}

/** As few rows as fit, and of those with as few empty places as can be. */
function columnsFor(count: number, most: number): number {
  let best = Math.max(1, Math.min(count, most));
  const rows = Math.ceil(count / best);
  while (best > 1 && Math.ceil(count / (best - 1)) === rows) best -= 1;
  return best;
}

export const titleOf = ({ letter, title }: { readonly letter: string; readonly title: string }) =>
  `(${letter})${title === "" ? "" : ` ${title}`}`;

export function drawPanels(
  figure: PanelsFigure,
  options: FigureDrawingOptions,
  measure: MeasureFigureText,
  drawPlot: DrawPlot,
): Drawn {
  const maps = figure.panels.flatMap((panel) =>
    panel.figure.kind === "map" ? [panel.figure] : [],
  );
  const colors = maps.length === 0 ? "blue" : colorsOf(maps, options.colors);
  const isAlike =
    maps.length === figure.panels.length && maps.every((map) => isSameMap(map, maps[0]!));
  const drawn = isAlike
    ? drawAlikeMaps(figure, maps, options, mapScale(maps, colors), measure)
    : drawMixed(figure, maps, options, colors, measure, drawPlot);
  const isLastTwice = (note: string, index: number, all: ReadonlyArray<string>) =>
    all.indexOf(note) === index;
  return {
    ...drawn,
    names: [],
    plot: null,
    notes: [
      ...drawn.notes,
      ...mapNotes(maps),
      ...meaningNotes(
        figure.panels.flatMap((panel) => (panel.figure.kind === "map" ? [] : panel.figure.series)),
      ),
    ].filter(isLastTwice),
  };
}

type DrawnPanels = Pick<Drawn, "elements" | "width" | "height" | "areas" | "notes">;

/** Maps of the same grid share the names of their sides and one scale. */
function drawAlikeMaps(
  figure: PanelsFigure,
  maps: ReadonlyArray<MapFigure>,
  options: FigureDrawingOptions,
  scale: MapScale,
  measure: MeasureFigureText,
): DrawnPanels {
  const { width } = options;
  const [first] = maps as [MapFigure];
  const gap = 12;
  const barWidth = scaleBarWidth(scale, measure);
  const rowTitle = first.rows.label === "" ? 0 : 19;
  const left = rowTitle + rowNamesWidth(first.rows, width * 0.25, measure) + 6;
  const room = width - left - barWidth;
  const count = figure.panels.length;
  const across = columnsFor(count, Math.min(4, Math.floor((room + gap) / (96 + gap))));
  const aspect = mapAspect(first);
  const mapWidth = Math.min(
    (room - gap * (across - 1)) / across,
    (options.maxHeight ?? 230) * aspect,
  );
  const mapHeight = mapWidth / aspect;
  const start = (width - left - barWidth - across * mapWidth - gap * (across - 1)) / 2;
  const entries = markEntries(maps);
  const elements: FigureElement[] = [];
  const areas: FigureArea[] = [];
  let y = 0;
  let namesEnd = 0;
  let firstTop = 0;
  for (let from = 0; from < count; from += across) {
    const row = figure.panels.slice(from, from + across);
    const titles = row.map((panel) => wrap(titleOf(panel), mapWidth, font, measure).slice(0, 3));
    const top = y + Math.max(...titles.map((lines) => lines.length)) * 15 + 5;
    if (from === 0) firstTop = top;
    row.forEach((panel, index) => {
      const box = {
        left: start + left + index * (mapWidth + gap),
        top,
        width: mapWidth,
        height: mapHeight,
      };
      titles[index]!.forEach((line, at, all) =>
        elements.push(
          label(line, box.left + mapWidth / 2, top - 6 - (all.length - 1 - at) * 15, {
            "text-anchor": "middle",
          }),
        ),
      );
      const isLast = from + index + across >= count;
      const map = drawMap(
        maps[from + index]!,
        box,
        scale,
        { rows: index === 0, columns: isLast },
        entries.map((entry) => entry.name),
        measure,
      );
      elements.push(...map.elements);
      areas.push(movedArea(map.area, 0, 0, titleOf(panel)));
      if (isLast) namesEnd = Math.max(namesEnd, box.top + box.height + map.namesHeight);
    });
    y = top + mapHeight + 6;
  }
  const lastBottom = y - 6;
  elements.push(
    ...drawScaleBar(
      scale,
      {
        left: start + left + across * mapWidth + gap * (across - 1) + 10,
        top: firstTop,
        height: lastBottom - firstTop,
      },
      measure,
    ),
  );
  if (rowTitle > 0)
    elements.push(upright(first.rows.label, start + 12, (firstTop + lastBottom) / 2));
  let height = namesEnd;
  const middle = start + left + (across * mapWidth + gap * (across - 1)) / 2;
  if (first.columns.label !== "") {
    height += 15;
    elements.push(label(first.columns.label, middle, height, { "text-anchor": "middle" }));
  }
  height += 5;
  if (entries.length > 0) {
    const legend = drawLegendBelow(entries, middle - room / 2, height + 2, room, measure);
    elements.push(...legend.elements);
    height += legend.height + 4;
  }
  return { elements, width, height, areas, notes: [] };
}

/** Panels of any kind, each with its own axes, their frames in line with each other. */
function drawMixed(
  figure: PanelsFigure,
  maps: ReadonlyArray<MapFigure>,
  options: FigureDrawingOptions,
  colors: FigureColors,
  measure: MeasureFigureText,
  drawPlot: DrawPlot,
): DrawnPanels {
  const { width } = options;
  const gap = 20;
  const count = figure.panels.length;
  const across = columnsFor(count, Math.min(4, Math.floor((width + gap) / (208 + gap))));
  const isMapColumn = Array.from({ length: across }, (_, column) =>
    figure.panels.some((panel, index) => index % across === column && panel.figure.kind === "map"),
  );
  // A map needs room for its scale too.
  const extra = across > 1 && isMapColumn.includes(false) ? 44 : 0;
  const base = (width - gap * (across - 1) - extra * isMapColumn.filter(Boolean).length) / across;
  const widths = isMapColumn.map((isMap) => base + (isMap ? extra : 0));
  const lefts = widths.map((_, column) =>
    widths.slice(0, column).reduce((sum, one) => sum + one + gap, 0),
  );
  const entries = markEntries(maps);
  const scales = new Map(
    maps.map((map) => [
      map.axis,
      mapScale(
        maps.filter((one) => one.axis === map.axis),
        colors,
      ),
    ]),
  );
  const elements: FigureElement[] = [];
  const areas: FigureArea[] = [];
  const notes: string[] = [];
  let y = 0;
  for (let from = 0; from < count; from += across) {
    const row = figure.panels.slice(from, from + across);
    const most = Math.max(120, Math.min(options.maxHeight ?? 175, base * 0.75));
    const boxHeight = Math.round(
      Math.max(
        100,
        Math.min(
          most,
          ...row.map((panel, column) => {
            if (panel.figure.kind !== "map") return most;
            const map = panel.figure;
            const taken =
              scaleBarWidth(scales.get(map.axis)!, measure) +
              (map.rows.label === "" ? 6 : 25) +
              rowNamesWidth(map.rows, widths[column]! * 0.3, measure);
            return (widths[column]! - taken) / mapAspect(map);
          }),
        ),
      ),
    );
    const parts = row.map((panel, column): DrawnPart => {
      const own = widths[column]!;
      const one = panel.figure;
      if (one.kind === "map")
        return drawOwnMap(
          one,
          own,
          boxHeight,
          scales.get(one.axis)!,
          entries.map((entry) => entry.name),
          measure,
        );
      if (one.kind !== "lines" && one.kind !== "bars")
        return drawSpread(one, own, boxHeight, { width: own }, measure, false);
      return drawPlotPanel(one, own, boxHeight, measure, drawPlot);
    });
    const titles = row.map((panel, column) =>
      wrap(titleOf(panel), widths[column]!, font, measure).slice(0, 3),
    );
    const top =
      y +
      Math.max(...titles.map((lines) => lines.length)) * 15 +
      5 +
      Math.max(0, ...parts.map((part) => part.box.top - 8));
    let end = top;
    parts.forEach((part, column) => {
      const dx = lefts[column]!;
      const dy = top - part.box.top;
      titles[column]!.forEach((line, at, all) => {
        const half = measure(line, font) / 2;
        const middle = dx + part.box.left + part.box.width / 2;
        elements.push(
          label(
            line,
            Math.max(half, Math.min(width - half, middle)),
            top - 6 - (part.box.top > 20 ? 16 : 0) - (all.length - 1 - at) * 15,
            { "text-anchor": "middle" },
          ),
        );
      });
      elements.push(moved(dx, dy, part.elements));
      areas.push(...part.areas.map((area) => movedArea(area, dx, dy, titleOf(row[column]!))));
      notes.push(...part.notes);
      end = Math.max(end, dy + part.height);
    });
    y = end + 10;
  }
  let height = y - 10;
  if (entries.length > 0) {
    const legend = drawLegendBelow(entries, 0, height + 2, width, measure);
    elements.push(...legend.elements);
    height += legend.height + 4;
  }
  return { elements, width, height, areas, notes };
}

function drawPlotPanel(
  figure: PlotFigure,
  width: number,
  boxHeight: number,
  measure: MeasureFigureText,
  drawPlot: DrawPlot,
): DrawnPart {
  const { elements, plot, height, samples, reading, notes } = drawPlot(figure, { width }, measure, {
    boxHeight,
  });
  const isBars = figure.kind === "bars";
  const hasEstimates = figure.series.some((one) => one.values.some((value) => value?.isEstimate));
  const entries = figure.series.map((one, index): LegendEntry => ({
    name: one.name,
    width: isBars ? 16 : 28,
    sample: (x, y) =>
      isBars
        ? bar(index, { left: x - 8, top: y - 4.5, width: 16, height: 9 }, false)
        : [
            path(`M${round(x - 14)} ${round(y)}h28`, {
              "stroke-width": 1.1,
              ...(DASHES[index] ? { "stroke-dasharray": DASHES[index] } : {}),
            }),
            mark(index, x, y, hasEstimates || FILLED[index]!),
          ],
  }));
  const beside =
    entries.length === 1 ? [] : isBars ? null : nameLines(figure, plot, samples, measure);
  const below = beside === null ? drawLegendBelow(entries, 0, height + 2, width, measure) : null;
  const last = plot.at.length - 1;
  const area: FigureArea = {
    ...plot,
    name: "",
    count: last + 1,
    stride: 0,
    nearest: (x) => {
      let nearest = 0;
      for (const [index, place] of plot.at.entries())
        if (Math.abs(place - x) < Math.abs(plot.at[nearest]! - x)) nearest = index;
      return nearest;
    },
    reading,
  };
  return {
    elements: [...elements, ...(beside ?? []), ...(below?.elements ?? [])],
    box: plot,
    height: height + (below === null ? 0 : below.height + 4),
    areas: [area],
    notes,
  };
}

/** Each name beside its own line, or null where one finds no place that is clearly its own. */
function nameLines(
  figure: PlotFigure,
  box: FigureBox,
  samples: ReadonlyArray<FigureSample>,
  measure: MeasureFigureText,
): ReadonlyArray<FigureElement> | null {
  const taken: FigureSample[] = [];
  const elements: FigureElement[] = [];
  const fromBest = (place: FigureBox) =>
    Math.abs(place.left + place.width / 2 - box.left - box.width * 0.6);
  for (const [index, one] of figure.series.entries()) {
    const width = measure(one.name, font);
    const own = samples.filter(([, , series]) => series === index);
    const others = [...samples.filter(([, , series]) => series !== index), ...taken];
    const every = Math.max(1, Math.floor(own.length / 60));
    const places = own
      .filter((_, at) => at % every === 0)
      .flatMap(([x, y]) =>
        [y - 22, y + 8].flatMap((top) =>
          [x - width / 2, x + 4, x - width - 4].map((left) => ({ left, top, width, height: 13 })),
        ),
      )
      .filter((place) => freePlace([place], box, others, 16) !== undefined)
      // Right of the middle the lines of most figures have drawn apart.
      .sort((a, b) => fromBest(a) - fromBest(b));
    const place = freePlace(places, box, own, 3);
    if (place === undefined) return null;
    elements.push(label(one.name, place.left, place.top + 11));
    for (let step = 0; step <= 4; step += 1)
      taken.push([place.left + (width * step) / 4, place.top + 6, index]);
  }
  return elements;
}
