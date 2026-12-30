/** What a figure works out from its numbers: steps of an axis, bins, boxes and lines of equal value. */

export interface FigureTick {
  readonly value: number;
  /** As `2e-7` where it is too long to write out. */
  readonly text: string;
}

const shortNumber = (value: number) =>
  value.toLocaleString("en-US", { maximumSignificantDigits: 12, useGrouping: true });

/** Round steps from below `min` to above `max`; `slack` is the room, in steps, kept at the ends. */
function linearSteps(min: number, max: number, count: number, slack = 0) {
  const span = max > min ? max - min : Math.abs(max) || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((factor) => factor * power >= rough * (1 - 1e-9))! * power;
  const first = Math.floor(min / step - slack + 1e-9);
  const last = Math.max(first + 1, Math.ceil(max / step + slack - 1e-9));
  return { step, first, last };
}

export function linearTicks(min: number, max: number, count: number, slack = 0) {
  const { step, first, last } = linearSteps(min, max, count, slack);
  const digits = Math.min(12, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
  const size = Math.max(Math.abs(first), Math.abs(last)) * step;
  const isLong = size >= 1e6 || size < 1e-3;
  return {
    low: first * step,
    high: last * step,
    ticks: Array.from({ length: last - first + 1 }, (_, index): FigureTick => {
      const value = Number(((first + index) * step).toPrecision(12));
      return {
        value,
        text: isLong && value !== 0 ? value.toExponential() : value.toFixed(digits),
      };
    }).map((tick) => (isLong ? tick : { ...tick, text: grouped(tick.text) })),
  };
}

const grouped = (text: string) => {
  const [whole = "", part] = text.split(".");
  return whole.replace(/\B(?=(?:\d{3})+$)/g, ",") + (part === undefined ? "" : `.${part}`);
};

/** Steps of ten that hold all values, thinned to `count`; 1, 2 and 5 where they span little. */
export function logTicks(min: number, max: number, count: number) {
  const first = Math.floor(Math.log10(min) + 1e-9);
  const last = Math.max(first + 1, Math.ceil(Math.log10(max) - 1e-9));
  const tick = (value: number, power: number): FigureTick => ({
    value,
    text: power < -4 || power > 5 ? `1e${power}` : shortNumber(value),
  });
  if (last - first === 1) {
    const base = 10 ** first;
    const inside = [1, 2, 5, 10].map((factor) => factor * base);
    const low = inside.findLast((value) => value <= min * (1 + 1e-9)) ?? base;
    const high = inside.find((value) => value >= max * (1 - 1e-9)) ?? 10 * base;
    if (high > low && first >= -4 && last <= 6)
      return {
        low,
        high,
        ticks: inside
          .filter((value) => value >= low && value <= high)
          .map((value) => tick(value, 0)),
      };
  }
  const every = Math.max(1, Math.ceil((last - first) / Math.max(1, count)));
  const ticks: FigureTick[] = [];
  for (let power = first; power <= last; power += every)
    ticks.push(tick(Number(`1e${power}`), power));
  return { low: Number(`1e${first}`), high: Number(`1e${last}`), ticks };
}

/** The value below which this share of the sorted values lies, between two of them where needed. */
function quantile(sorted: ReadonlyArray<number>, share: number): number {
  const at = (sorted.length - 1) * share;
  const below = Math.floor(at);
  const [low, high] = [sorted[below]!, sorted[Math.min(sorted.length - 1, below + 1)]!];
  return low + (high - low) * (at - below);
}

const inOrder = (values: ReadonlyArray<number>) => [...values].sort((a, b) => a - b);

export interface FigureBoxValues {
  readonly low: number;
  readonly lower: number;
  readonly middle: number;
  readonly upper: number;
  readonly high: number;
}

/** The lowest and highest value, the middle one, and the ends of the middle half. */
export function boxValues(values: ReadonlyArray<number>): FigureBoxValues {
  const sorted = inOrder(values);
  return {
    low: sorted[0]!,
    lower: quantile(sorted, 0.25),
    middle: quantile(sorted, 0.5),
    upper: quantile(sorted, 0.75),
    high: sorted.at(-1)!,
  };
}

const MAX_BINS = 40;

/** Round and evenly wide bins; a value on an edge counts in the bin above, the highest in the last. */
export function binValues(values: ReadonlyArray<number>) {
  const sorted = inOrder(values);
  const [low, high] = [sorted[0]!, sorted.at(-1)!];
  const span = high - low;
  const middleHalf = quantile(sorted, 0.75) - quantile(sorted, 0.25);
  const width = (2 * middleHalf) / Math.cbrt(sorted.length);
  const wanted = Math.max(width > 0 ? span / width : 0, Math.log2(sorted.length) + 1);
  const { step, first, last } = linearSteps(low, high, Math.min(MAX_BINS / 2, Math.max(4, wanted)));
  const counts = Array.from({ length: last - first }, () => 0);
  for (const value of sorted) {
    const at = Math.floor(value / step + 1e-9) - first;
    counts[Math.min(counts.length - 1, Math.max(0, at))]! += 1;
  }
  return {
    step,
    middle: quantile(sorted, 0.5),
    bins: counts.map((count, index) => ({
      from: Number(((first + index) * step).toPrecision(12)),
      to: Number(((first + index + 1) * step).toPrecision(12)),
      count,
    })),
  };
}

export type FigurePoint = readonly [x: number, y: number];

/**
 * The lines where a grid has this value, each a run of points, counted in cells from the middle of
 * the first one. Between two cells the value changes evenly; beside a missing cell there is no line.
 * Null for more than `most` points: the values jump about, and lines would only cover them.
 */
export function contourLines(
  values: ArrayLike<number>,
  columns: number,
  rows: number,
  level: number,
  most: number,
): ReadonlyArray<ReadonlyArray<FigurePoint>> | null {
  const at = (column: number, row: number) => values[row * columns + column]!;
  // An edge between two cells: twice the place of its cell, plus one for the edge below it.
  const place = (edge: number): FigurePoint => {
    const cell = edge >> 1;
    const [column, row] = [cell % columns, Math.floor(cell / columns)];
    const isDown = (edge & 1) === 1;
    const from = at(column, row);
    const to = isDown ? at(column, row + 1) : at(column + 1, row);
    const share = (level - from) / (to - from);
    return isDown ? [column, row + share] : [column + share, row];
  };
  const next = new Map<number, number[]>();
  const join = (a: number, b: number) => {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const found = next.get(from);
      if (found === undefined) next.set(from, [to]);
      else found.push(to);
    }
  };
  for (let row = 0; row + 1 < rows; row += 1) {
    if (next.size > most) return null;
    for (let column = 0; column + 1 < columns; column += 1) {
      const corners = [
        at(column, row),
        at(column + 1, row),
        at(column + 1, row + 1),
        at(column, row + 1),
      ] as const;
      if (corners.some(Number.isNaN)) continue;
      const isAbove = corners.map((value) => value >= level);
      const cell = row * columns + column;
      const [top, right, bottom, left] = [
        cell * 2,
        (cell + 1) * 2 + 1,
        (cell + columns) * 2,
        cell * 2 + 1,
      ] as const;
      const edges = [
        ...(isAbove[0] === isAbove[1] ? [] : [top]),
        ...(isAbove[1] === isAbove[2] ? [] : [right]),
        ...(isAbove[2] === isAbove[3] ? [] : [bottom]),
        ...(isAbove[3] === isAbove[0] ? [] : [left]),
      ];
      if (edges.length === 2) join(edges[0]!, edges[1]!);
      else if (edges.length === 4) {
        // Two lines cross this square; the value in its middle tells which corners belong together.
        const middle = (corners[0] + corners[1] + corners[2] + corners[3]) / 4;
        if (middle >= level === isAbove[0]) {
          join(top, right);
          join(bottom, left);
        } else {
          join(top, left);
          join(right, bottom);
        }
      }
    }
  }
  const lines: Array<ReadonlyArray<FigurePoint>> = [];
  const follow = (start: number) => {
    const points = [place(start)];
    let from = start;
    for (let to = next.get(from)?.pop(); to !== undefined; to = next.get(from)?.pop()) {
      const back = next.get(to)!;
      back.splice(back.indexOf(from), 1);
      points.push(place(to));
      from = to;
    }
    if (points.length > 1) lines.push(points);
  };
  // Open lines first, from their ends; what is left are rings.
  for (const [edge, ends] of next) if (ends.length === 1) follow(edge);
  for (const [edge, ends] of next) if (ends.length > 0) follow(edge);
  return lines;
}
