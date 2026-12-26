/**
 * Where each column starts and ends. The thread is one strip; positions on it count from where the
 * list's viewport would start by its scroll position alone, downward. The last column is the list's.
 */

/** Kept below each column's rows, to finish a line that the top of the next column cuts. */
export const SEAM_OVERLAP_PX = 40;
/** Room under a line's glyphs. */
export const LINE_LEADING_PX = 3;
const MAX_LINE_REST_PX = SEAM_OVERLAP_PX - LINE_LEADING_PX;
/** Of a column: how high a block may be beside other columns, and how high a gap it may leave. */
export const MAX_BLOCK_SHARE = 0.5;
export const MAX_GAP_SHARE = MAX_BLOCK_SHARE / 2;
/** How far past its middle a block goes before it changes its column. */
const BLOCK_SLACK_PX = 24;

/** The top and bottom of something. */
export type Span = readonly [top: number, bottom: number];

export interface RowBoxes {
  readonly lines: ReadonlyArray<Span>;
  /** What must not be split. */
  readonly blocks: ReadonlyArray<Span>;
}

/** A block that a seam would have split. */
export interface SeamBlock {
  readonly row: number;
  /** From the row's top. */
  readonly top: number;
  readonly bottom: number;
  /** Whether it stands in the column before the seam, and not in the one after. */
  readonly before: boolean;
  /** What scrolling by brings it to the other column. */
  readonly toOther: number;
}

/** The seam above the list or a column. */
export interface ColumnSeam {
  /** The row it lies in. */
  readonly row: number;
  /** What the column below it shows first, on the strip and from the row's top. */
  readonly start: number;
  readonly startInRow: number;
  /** Where the column above it stops. */
  readonly stop: number;
  readonly block: SeamBlock | null;
}

export interface ColumnsLayout {
  /** What stands at the top of the list's viewport. Anything before the first seam's start hides. */
  readonly listTop: number;
  /** By column, from the one beside the list: what stands at its foot, before the overlap. */
  readonly ends: ReadonlyArray<number>;
  /** By column: the seam at its foot, which is the top of the list or of the column after it. */
  readonly seams: ReadonlyArray<ColumnSeam>;
  /** What stands at the top of the first column. */
  readonly top: number;
}

const crosses = ([top, bottom]: Span, y: number) => top < y - 1 && bottom > y + 1;

/** How far past `y` the lines it cuts go, with lines beside them that this cuts in turn. */
function lineRest(lines: ReadonlyArray<Span>, y: number): number {
  let end = y;
  for (let grown = true; grown;) {
    grown = false;
    for (const line of lines) {
      if (!crosses(line, end) || line[1] - y > MAX_LINE_REST_PX) continue;
      end = line[1];
      grown = true;
    }
  }
  return end - y;
}

/** The block at `y` with what stands beside it, unless that is too high to stand in one piece. */
function blockAt({ lines, blocks }: RowBoxes, y: number, maxHeight: number): Span | null {
  const first = blocks.find((block) => crosses(block, y));
  if (!first) return null;
  let [top, bottom] = first;
  for (let grown = true; grown;) {
    grown = false;
    for (const span of [...blocks, ...lines]) {
      if (!crosses(span, top) && !crosses(span, bottom)) continue;
      top = Math.min(top, span[0]);
      bottom = Math.max(bottom, span[1]);
      grown = true;
    }
  }
  return bottom - top <= maxHeight ? [top, bottom] : null;
}

export function layOutColumns(input: {
  readonly rowCount: number;
  readonly heightOf: (row: number) => number;
  /** A row, and where its top is on the strip. */
  readonly anchor: { readonly row: number; readonly top: number };
  /** What a row has around `y` from its top; `column` is the one whose foot it is. */
  readonly boxesAt: (row: number, y: number, column: number) => RowBoxes;
  readonly columnCount: number;
  /** What a column shows, without the overlap. */
  readonly columnHeight: number;
  /** Where the strip begins, above its first row, and how far the list can still scroll. */
  readonly stripTop: number;
  readonly room: number;
  /** Whether a block stood before the list's seam the last time; null if it was not there. */
  readonly wasBefore: (row: number, top: number) => boolean | null;
}): ColumnsLayout & {
  /** How far the list must scroll on for the strip to begin at the top of the first column. */
  readonly missing: number;
} {
  const { rowCount, heightOf, boxesAt, columnHeight, stripTop, room } = input;
  const maxBlock = columnHeight * MAX_BLOCK_SHARE + 1;
  const maxGap = columnHeight * MAX_GAP_SHARE;

  const layOutFrom = (origin: number): ColumnsLayout => {
    let { row, top: rowTop } = input.anchor;
    const find = (y: number) => {
      while (row > 0 && rowTop > y) rowTop -= heightOf((row -= 1));
      while (row < rowCount - 1 && rowTop + heightOf(row) <= y) {
        rowTop += heightOf(row);
        row += 1;
      }
      return y - rowTop;
    };
    const seamAt = (y: number, column: number) => {
      const inRow = find(y);
      const boxes = boxesAt(row, inRow, column);
      const span = blockAt(boxes, inRow, maxBlock);
      const rest = span ? 0 : lineRest(boxes.lines, inRow);
      return { row, rowTop, inRow, span, rest };
    };
    const seamOf = (found: ReturnType<typeof seamAt>, y: number, before: boolean): ColumnSeam => {
      const { row, rowTop, inRow, span, rest } = found;
      if (!span)
        return { row, start: y + rest, startInRow: inRow + rest, stop: y + rest, block: null };
      const [top, bottom] = span;
      const startInRow = before ? bottom : top;
      return {
        row,
        start: rowTop + startInRow,
        startInRow,
        stop: rowTop + startInRow,
        block: { row, top, bottom, before, toOther: before ? top - inRow : bottom - inRow },
      };
    };

    const first = seamAt(origin, 0);
    let before = true;
    if (first.span) {
      const [top, bottom] = first.span;
      const was = input.wasBefore(first.row, top);
      const middle =
        (top + bottom) / 2 + (was === null ? 0 : was ? -BLOCK_SLACK_PX : BLOCK_SLACK_PX);
      // Drawn lower for a block, the list could not reach its last lines at its end.
      before = first.inRow >= middle || room - origin < first.inRow - top;
    }
    const seams = [seamOf(first, origin, before)];
    const listTop = first.span
      ? before
        ? Math.max(origin, seams[0]!.start - maxGap)
        : seams[0]!.start
      : origin;

    const ends: number[] = [];
    // Where the next column's foot is, and how much of it stays empty.
    let foot = first.span ? seams[0]!.stop : origin;
    let gap = 0;
    if (first.span && !before) {
      gap = Math.min(maxGap, origin - seams[0]!.stop);
      foot += gap;
    }
    let top = foot;
    for (let column = 0; column < input.columnCount; column += 1) {
      top = foot - columnHeight;
      if (column === input.columnCount - 1) {
        ends.push(foot);
        break;
      }
      const found = seamAt(top, column + 1);
      if (!found.span) {
        ends.push(foot);
        seams.push(seamOf(found, top, true));
        foot = top;
        gap = 0;
        continue;
      }
      const above = found.inRow - found.span[0];
      if (above <= gap) {
        // Its own empty foot has the room to show the block from its beginning.
        ends.push(foot - above);
        const seam = seamOf(found, top, false);
        seams.push(seam);
        foot = seam.stop;
      } else {
        const below = found.span[1] - found.inRow;
        ends.push(foot + Math.max(0, Math.min(below - maxGap, maxGap - gap)));
        const seam = seamOf(found, top, true);
        seams.push(seam);
        foot = seam.stop;
      }
      gap = 0;
    }
    return { listTop, ends, seams, top };
  };

  let origin = 0;
  let layout = layOutFrom(origin);
  for (let tries = 0; tries < 6 && layout.top < stripTop - 0.5 && origin < room; tries += 1) {
    origin = Math.min(room, origin + stripTop - layout.top);
    layout = layOutFrom(origin);
  }
  return { ...layout, missing: origin };
}
