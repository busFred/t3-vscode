import type { LegendListRef } from "@legendapp/list/react";
import {
  layOutColumns,
  LINE_LEADING_PX,
  MAX_BLOCK_SHARE,
  type RowBoxes,
  SEAM_OVERLAP_PX,
  type SeamBlock,
  type Span,
} from "./columnLayout";
import { claimPages } from "./columnPages";

// Ported from T3 Code's `timelineColumnsController.ts`, whose rules for lines, blocks and seams it keeps.
export interface ColumnRowData { readonly key: string }
const resized = new WeakMap<Element, (entries: readonly ResizeObserverEntry[]) => void>();
let observer: ResizeObserver | undefined;
/** One observer for all rows: many observers cost more than many targets. */
function observeResize(element: Element, changed: (entries: readonly ResizeObserverEntry[]) => void): () => void {
  observer ??= new ResizeObserver((entries) => { for (const entry of entries) resized.get(entry.target)?.([entry]); });
  resized.set(element, changed); observer.observe(element, { box: "border-box" });
  return () => { resized.delete(element); observer!.unobserve(element); };
}

/**
 * The columns before the timeline's own. The real list sits in the last column and owns scrolling;
 * these show the rows above its viewport, continuing upward from the seam where it starts. They
 * keep no scroll position of their own: one is derived from the list on every change.
 */

/** What stays in one column: it can't be read in two parts. Icons and emoji are below the height. */
const WHOLE_SELECTOR = "[data-column-whole],.html-visual,.mermaid-visual,img,video,iframe,canvas,object,embed";
const MIN_WHOLE_PX = 32;
/** Without a scroll for this long, the list rests. */
const REST_MS = 140;
/** Rows kept mounted past each end of a column, like the list's own draw distance. */
const DRAW_DISTANCE_PX = 250;
/** A column takes its next rows only once fewer pixels than this are left past its ends. */
const REDRAW_DISTANCE_PX = 60;
const ESTIMATED_ROW_HEIGHT_PX = 90;
/** How far around a seam a row's lines are measured, so scrolling measures again only this often. */
const LINES_REACH_PX = 400;
const BLOCK_EDGE_PX = 2;
/** Between a block and the edges of its column. */
const BLOCK_MARGIN_PX = 16;
const MIN_BLOCK_HEIGHT_PX = 160;
/** The message box may grow this much before the blocks are made lower for it. */
const COMPOSER_GROWTH_PX = 120;
/** How near the start the wheel is watched, so that it stops there without a jolt. */
const START_REACH_PX = 1000;
/** The list's own column; the ones before it count up from 0. */
export const LIST_COLUMN = -1;
/** Frames to wait for the list to mount the rows it scrolled to. */
const MAX_SEAM_RETRIES = 60;
/** How long a clicked disclosure stays put while the rows it opens load and measure. */
const DISCLOSURE_HOLD_MS = 1000;

export interface TimelineColumnRange {
  readonly first: number;
  /** Below `first` while the column has no rows. */
  readonly last: number;
}

interface TimelineColumnPlacement extends TimelineColumnRange {
  /** How far the column's last mounted row ends below the column's bottom edge. */
  readonly overhang: number;
}

/** Column 0 is the one beside the list. */
function placeTimelineColumns({
  rowCount,
  heightOf,
  seamRow,
  seamOffset,
  ends,
  columnHeight,
  previous = [],
}: {
  readonly rowCount: number;
  readonly heightOf: (index: number) => number;
  /** The row at the top of the list's viewport, and how much of it is above that. */
  readonly seamRow: number;
  readonly seamOffset: number;
  /** Where each column ends, from the top of the list's viewport. */
  readonly ends: ReadonlyArray<number>;
  readonly columnHeight: number;
  /** The rows each column has now, kept while they still fill it. */
  readonly previous?: ReadonlyArray<TimelineColumnRange>;
}): TimelineColumnPlacement[] {
  const placements: TimelineColumnPlacement[] = [];
  // The thread starts in the list's own column, so nothing comes before it.
  if (rowCount === 0 || (seamRow === 0 && seamOffset <= 0))
    return ends.map(() => ({ first: 0, last: -1, overhang: 0 }));
  let index = seamRow;
  let bottom = heightOf(seamRow) - seamOffset;
  while (index < rowCount - 1 && bottom < (ends[0] ?? 0) + SEAM_OVERLAP_PX + DRAW_DISTANCE_PX) {
    index += 1;
    bottom += heightOf(index);
  }
  for (const [column, end] of ends.entries()) {
    const columnBottom = end + SEAM_OVERLAP_PX;
    while (index > 0 && bottom - heightOf(index) >= columnBottom + DRAW_DISTANCE_PX) {
      bottom -= heightOf(index);
      index -= 1;
    }
    let first = index;
    let top = bottom - heightOf(index);
    while (first > 0 && top > columnBottom - columnHeight - DRAW_DISTANCE_PX) {
      first -= 1;
      top -= heightOf(first);
    }
    const columnTop = columnBottom - columnHeight;
    const empty = bottom <= columnTop - DRAW_DISTANCE_PX;
    const kept = previous[column];
    if (!empty && kept && kept.first <= kept.last && kept.last < rowCount) {
      let keptBottom = bottom;
      for (let row = index; row < kept.last; row += 1) keptBottom += heightOf(row + 1);
      for (let row = index; row > kept.last; row -= 1) keptBottom -= heightOf(row);
      let keptTop = keptBottom;
      for (let row = kept.last; row >= kept.first; row -= 1) keptTop -= heightOf(row);
      if (
        (kept.first === 0 || keptTop <= columnTop - REDRAW_DISTANCE_PX) &&
        (kept.last === rowCount - 1 || keptBottom >= columnBottom + REDRAW_DISTANCE_PX) &&
        keptTop + heightOf(kept.first) >= columnTop - 2 * DRAW_DISTANCE_PX &&
        keptBottom - heightOf(kept.last) <= columnBottom + 2 * DRAW_DISTANCE_PX
      ) {
        placements.push({
          first: kept.first,
          last: kept.last,
          overhang: keptBottom - columnBottom,
        });
        continue;
      }
    }
    placements.push({
      first,
      last: empty ? first - 1 : index,
      overhang: bottom - columnBottom,
    });
  }
  return placements;
}

const NO_RANGES: ReadonlyArray<TimelineColumnRange> = [];

const sameRanges = (a: ReadonlyArray<TimelineColumnRange>, b: ReadonlyArray<TimelineColumnRange>) =>
  a.length === b.length &&
  a.every((range, index) => range.first === b[index]?.first && range.last === b[index]?.last);

/** A row in a column. The thread's header can stand before the first one, so it counts from the end. */
const columnRow = (columns: ReadonlyArray<HTMLElement>, column: number, range: { readonly last: number }, row: number) => {
  const shown = columns.find((entry) => Number(entry.dataset.column) === column)?.firstElementChild?.children;
  return shown?.[shown.length - 1 - (range.last - row)] as HTMLElement | undefined;
};

const NO_BOXES: RowBoxes = { lines: [], blocks: [] };

/** The lines between `from` and `to`. Reads past the rest, so a long reply costs no more. */
function measureLines(row: Element, from: number, to: number): RowBoxes {
  const range = row.ownerDocument.createRange();
  const rowTop = row.getBoundingClientRect().top;
  const lines = new Map<string, Span>();
  const blocks: Array<Span> = [];
  const visit = (parent: Element, start: number, end: number, inScroller: boolean) => {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const element = node as Element;
        const box = element.getBoundingClientRect();
        const [top, bottom] = [box.top - rowTop, box.bottom - rowTop];
        // A box without a height can still hold text that shows.
        if (box.height > 0 && (bottom < start || top > end)) continue;
        if (!inScroller && box.height >= MIN_WHOLE_PX && element.matches(WHOLE_SELECTOR)) {
          blocks.push([top, bottom]);
          continue;
        }
        const scrolls =
          element.clientHeight > 0 &&
          element.scrollHeight > element.clientHeight + 1 &&
          getComputedStyle(element).overflowY !== "visible";
        if (scrolls) visit(element, Math.max(start, top), Math.min(end, bottom), true);
        else visit(element, start, end, inScroller);
      } else if (node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim()) {
        // Text for screen readers only sits in a box of one pixel.
        const { offsetWidth, offsetHeight } = parent as HTMLElement;
        if (offsetWidth <= 1 && offsetHeight <= 1) continue;
        range.selectNodeContents(node);
        // Inline code draws a chip taller than its text.
        const chip = parent.closest("code:not(pre code)");
        for (const box of (chip ?? range).getClientRects()) {
          const line = [box.top - rowTop, box.bottom - rowTop] as const;
          if (line[1] < start || line[0] > end) continue;
          lines.set(`${Math.round(line[0])}:${Math.round(line[1])}`, line);
        }
      }
    }
  };
  visit(row, from, to, false);
  return { lines: [...lines.values()], blocks };
}

/** Where a block went that a column would have shown a part of. */
export interface MovedBlock {
  /** The column without it. */
  readonly column: number;
  readonly edge: "top" | "foot";
  readonly kind: "page" | "picture" | "diagram" | "video" | "other";
  readonly name: string;
}

function describeBlock(element: Element | undefined): Pick<MovedBlock, "kind" | "name"> {
  const page = element?.closest(".html-visual"), diagram = element?.closest(".mermaid-visual");
  const video = element?.matches("video") ? element : element?.querySelector("video"), image = element?.matches("img") ? element : element?.querySelector("img");
  const kind = page ? "page" : diagram ? "diagram" : video ? "video" : image ? "picture" : "other";
  const name = page ? page.querySelector(".visual-actions > span")?.textContent : (video ?? image)?.getAttribute("title") ?? (video ?? image)?.getAttribute("alt") ?? (video ?? image)?.getAttribute("aria-label");
  return { kind, name: kind === "diagram" ? "" : (name ?? "").trim() };
}

interface TimelineColumnsLayout {
  readonly rows: ReadonlyArray<ColumnRowData>;
  readonly columnCount: number;
  readonly columnWidth: number;
  /** What the message box covers of the last column. */
  readonly composerInset: number;
}

/** Follows one mounted list, outside React: scrolling renders only when a column's rows change. */
export function createTranscriptColumns(onScrollBack: () => void) {
  let list: LegendListRef | null = null;
  let scrollNode: HTMLElement | null = null;
  let root: HTMLElement | null = null;
  let layout: TimelineColumnsLayout = {
    rows: [],
    columnCount: 0,
    columnWidth: 0,
    composerInset: 0,
  };
  /** How far the list's content is drawn above its place; below it when negative. */
  let lift = 0;
  /** The scroll position with the thread's start at the top of the first column. */
  let startScroll = 0;
  let blockHeight: { readonly viewport: number; readonly inset: number } | null = null;
  let ranges = NO_RANGES;
  let frame: number | null = null;
  let seamRetries = 0;
  let rendering = false;
  let hold: {
    readonly element: Element;
    readonly top: number;
    readonly until: number;
    /** What was left to move at the last try, to stop when scrolling does not move it. */
    left: number;
    stuck: number;
  } | null = null;
  let scrolledAt = 0;
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  /** The block at each seam, and whether it stood before it. */
  let seamBlocks: ReadonlyArray<{ readonly key: string; readonly before: boolean } | null> = [];
  let movedBlocks: ReadonlyArray<MovedBlock> = [];
  let notedBlocks = "";
  let toOther = new Map<string, number>();
  const strut = document.createElement("div");
  const heights = new Map<string, number>();
  /** By row, then by the column whose foot cuts it: a tall row can cross more than one seam. */
  const lineBoxes = new Map<
    string,
    Array<{ readonly height: number; readonly at: number; readonly boxes: RowBoxes } | undefined>
  >();
  /** Where the user scrolled boxes inside a row to, by row and then by element. */
  const innerScrolls = new Map<
    string,
    Map<number, { readonly className: string; readonly top: number; readonly left: number }>
  >();
  const rowIds = new WeakMap<Element, string>();
  const listeners = new Set<() => void>();

  const heightOf = (index: number) => {
    const row = layout.rows[index];
    if (!row) return 0;
    return heights.get(row.key) ?? list?.getState().sizeAtIndex(index) ?? ESTIMATED_ROW_HEIGHT_PX;
  };

  /** Where the list's viewport starts, in rows. The DOM leads the list's cached positions. */
  const findSeam = (viewportTop: number) => {
    const state = list?.getState();
    const { rows } = layout;
    if (!state || state.data !== rows || rows.length === 0) return null;
    const rectOf = (index: number) => {
      const element: HTMLElement | null | undefined = state.elementAtIndex(index);
      const shown = element?.querySelector<HTMLElement>("[data-message-key]");
      return element && shown?.dataset.messageKey === rows[index]?.key
        ? element.getBoundingClientRect()
        : null;
    };
    let index = Math.max(0, Math.min(state.start, rows.length - 1));
    let rect = rectOf(index);
    while (rect && rect.top > viewportTop && index > 0) rect = rectOf((index -= 1));
    while (rect && rect.bottom <= viewportTop && index < rows.length - 1)
      rect = rectOf((index += 1));
    if (rect) return { row: index, offset: viewportTop - rect.top };
    // The list's own bookkeeping can name a row it has not mounted, as after its window was hidden.
    for (const shown of scrollNode?.querySelectorAll<HTMLElement>("[data-message-key]") ?? []) {
      if (root?.contains(shown)) continue;
      const row = state.indexByKey(shown.dataset.messageKey!);
      const box = row === undefined ? null : rectOf(row);
      if (row !== undefined && box && box.top <= viewportTop && box.bottom > viewportTop)
        return { row, offset: viewportTop - box.top };
    }
    return null;
  };

  const setLift = (next: number, contentHeight = 0) => {
    const content = scrollNode?.firstElementChild;
    if (Math.abs(next - lift) >= 0.5 || next === 0) {
      lift = next;
      if (content instanceof HTMLElement)
        content.style.translate = next === 0 ? "" : `0 ${-next}px`;
    }
    // Content drawn higher shortens what can be scrolled, and the browser would move the position.
    if (next > 0 && scrollNode) {
      if (strut.parentElement !== scrollNode) {
        strut.style.cssText = "position:absolute;top:0;width:1px;visibility:hidden";
        scrollNode.append(strut);
      }
      strut.style.height = `${contentHeight}px`;
    } else strut.remove();
  };

  /** One height for every column, or a block would change it as it passes a seam. */
  const limitBlocks = (viewport: number) => {
    const { composerInset } = layout;
    if (
      blockHeight?.viewport === viewport &&
      blockHeight.inset > 0 &&
      Math.abs(blockHeight.inset - composerInset) <= COMPOSER_GROWTH_PX
    )
      return;
    blockHeight = { viewport, inset: composerInset };
    const room = Math.min(
      (viewport - 2 * SEAM_OVERLAP_PX) * MAX_BLOCK_SHARE,
      viewport - composerInset - BLOCK_MARGIN_PX,
    );
    scrollNode?.style.setProperty(
      "--column-block-height",
      `${Math.max(MIN_BLOCK_HEIGHT_PX, room)}px`,
    );
  };

  /** A row's lines and blocks around `y`, from the column that shows them, kept while its height stays. */
  const linesOf = (
    index: number,
    y: number,
    columns: ReadonlyArray<HTMLElement>,
    column: number,
  ) => {
    const rowId = layout.rows[index]?.key;
    const range = ranges[column];
    if (rowId === undefined || !range) return NO_BOXES;
    const element = columnRow(columns, column, range, index);
    if (!element) return NO_BOXES;
    // This copy's own height: it can still be waiting for what the other one shows already.
    const height = element.offsetHeight;
    const known = lineBoxes.get(rowId)?.[column];
    if (
      known &&
      known.height === height &&
      Math.abs(known.at - y) <= LINES_REACH_PX - SEAM_OVERLAP_PX
    )
      return known.boxes;
    const measured = measureLines(element, y - LINES_REACH_PX, y + LINES_REACH_PX);
    const boxes = lineBoxes.get(rowId) ?? [];
    boxes[column] = { height, at: y, boxes: measured };
    lineBoxes.set(rowId, boxes);
    return measured;
  };

  let clippedRow: HTMLElement | null = null;
  /** On what holds only the notes: on a parent of the rows, each step would restyle them all. */
  const setGaps = (column: number, top: number, foot: number) => {
    const notes = root?.querySelector<HTMLElement>(`[data-column-notes="${column}"]`);
    notes?.style.setProperty("--gap-top", `${top}px`);
    notes?.style.setProperty("--gap-foot", `${foot}px`);
  };

  /** Hides the top of the list's first row, where the column before it ends. */
  const clipSeamRow = (row: HTMLElement | null, height: number) => {
    if (clippedRow && clippedRow !== row) clippedRow.style.clipPath = "";
    clippedRow = row;
    // A page can run wider than its row, so only the top is hidden.
    if (row) row.style.clipPath = `inset(${height}px -100vw -100vh -100vw)`;
  };

  const movedBlock = (
    block: SeamBlock,
    seam: number,
    columns: ReadonlyArray<HTMLElement>,
  ): MovedBlock => {
    const range = ranges[seam];
    const row = range && columnRow(columns, seam, range, block.row);
    const rowTop = row?.getBoundingClientRect().top ?? 0;
    const element = [...(row?.querySelectorAll(WHOLE_SELECTOR) ?? [])].find(
      (candidate) =>
        Math.abs(candidate.getBoundingClientRect().top - rowTop - block.top) <
        block.bottom - block.top,
    );
    return {
      column: block.before ? seam - 1 : seam,
      edge: block.before ? "top" : "foot",
      ...describeBlock(element),
    };
  };

  /** A playing video goes on in the copy that shows, at the same place. */
  const handOverVideos = (
    seams: ReadonlyArray<{ readonly row: number; readonly block: SeamBlock | null }>,
    columns: ReadonlyArray<HTMLElement>,
  ) => {
    const videosIn = (column: number, row: number): ReadonlyArray<HTMLVideoElement> => {
      const range = ranges[column];
      const element: Element | null | undefined =
        column === LIST_COLUMN
          ? list?.getState().elementAtIndex(row)
          : range && columnRow(columns, column, range, row);
      return element ? [...element.querySelectorAll("video")] : [];
    };
    for (const [index, { row, block }] of seams.entries()) {
      if (!block) continue;
      const above = videosIn(index, row);
      for (const [at, below] of videosIn(index - 1, row).entries()) {
        const other = above[at];
        if (!other || below.paused === other.paused) continue;
        const [playing, quiet] = below.paused ? [other, below] : [below, other];
        if (block.before === (playing === other)) continue;
        quiet.currentTime = playing.currentTime;
        quiet.volume = playing.volume;
        quiet.muted = playing.muted;
        quiet.playbackRate = playing.playbackRate;
        playing.pause();
        void quiet.play().catch(() => {});
      }
    }
  };

  /** Also for rows that mount later, in a column or in the list. */
  const restoreInnerScrolls = (node: HTMLElement) => {
    if (innerScrolls.size === 0) return;
    for (const row of node.querySelectorAll<HTMLElement>("[data-message-key]")) {
      const scrolls = innerScrolls.get(row.dataset.messageKey!);
      if (!scrolls) continue;
      const elements = row.querySelectorAll("*");
      for (const [at, { className, top, left }] of scrolls) {
        const box = elements[at];
        if (box?.className !== className || (box.scrollTop === top && box.scrollLeft === left))
          continue;
        box.scrollTop = top;
        box.scrollLeft = left;
        lineBoxes.delete(row.dataset.messageKey!);
      }
    }
  };

  const sync = () => {
    if (!scrollNode || !root || layout.columnCount === 0 || layout.rows.length === 0) return;
    restoreInnerScrolls(scrollNode);
    const viewportHeight = scrollNode.clientHeight;
    root.style.setProperty("--column-height", `${viewportHeight}px`);
    limitBlocks(viewportHeight);
    const viewportTop = scrollNode.getBoundingClientRect().top;
    const seam = findSeam(viewportTop);
    // The list has not mounted the rows it scrolled to yet; its next layout calls back.
    if (!seam) {
      seamRetries += 1;
      if (seamRetries <= MAX_SEAM_RETRIES) schedule();
      return;
    }
    seamRetries = 0;
    const columns = [...root.querySelectorAll<HTMLElement>("[data-column]")];
    const columnHeight = columns[0]?.clientHeight ?? viewportHeight;
    const step = Math.max(1, columnHeight - SEAM_OVERLAP_PX);
    const content = scrollNode.firstElementChild;
    const contentHeight = content instanceof HTMLElement ? content.offsetHeight : 0;
    const { scrollTop } = scrollNode;
    // Where the row is by the scroll position alone.
    const rowTop = lift - seam.offset;
    const blockKey = (row: number, top: number) => `${layout.rows[row]?.key}:${Math.round(top)}`;
    const columnsLayout = layOutColumns({
      rowCount: layout.rows.length,
      heightOf,
      anchor: { row: seam.row, top: rowTop },
      boxesAt: (row, y, column) => linesOf(row, y, columns, column),
      columnCount: layout.columnCount,
      columnHeight: step,
      stripTop: -scrollTop,
      room: Math.max(0, contentHeight - viewportHeight - scrollTop),
      wasBefore: (row, top) => {
        const known = seamBlocks[0];
        return known && known.key === blockKey(row, top) ? known.before : null;
      },
    });
    const { seams, ends, listTop, missing } = columnsLayout;
    // Exact at the start; further down, what stands above the first column now.
    startScroll = Math.max(0, missing - columnsLayout.top);
    setLift(listTop, contentHeight);
    if (missing > 0 && performance.now() - scrolledAt >= REST_MS) {
      // Nothing moves: the scroll position catches up with what is drawn.
      setLift(listTop - missing, contentHeight);
      scrollNode.scrollTop = scrollTop + missing;
      return;
    }
    const placements = placeTimelineColumns({
      rowCount: layout.rows.length,
      heightOf,
      seamRow: seam.row,
      seamOffset: -rowTop,
      ends,
      columnHeight,
      previous: ranges,
    });
    watchWheel(startScroll > 0 && scrollNode.scrollTop < startScroll + START_REACH_PX);
    const nextBlocks = seams.map(({ block }) =>
      block ? { key: blockKey(block.row, block.top), before: block.before } : null,
    );
    seamBlocks = nextBlocks;
    if (!sameRanges(placements, ranges)) {
      ranges = placements.map(({ first, last }) => ({ first, last }));
      rendering = true;
      for (const listener of listeners) listener();
      return;
    }
    for (const column of columns) {
      const placement = placements[Number(column.dataset.column)];
      const stack = column.firstElementChild;
      if (placement && stack instanceof HTMLElement)
        stack.style.transform = `translateY(${placement.overhang}px)`;
    }
    // Where a line or a block is in the other column, it is hidden and not moved, so the rows still
    // scroll smoothly.
    for (const column of columns) {
      const index = Number(column.dataset.column);
      const end = ends[index];
      if (end === undefined) continue;
      const rest = seams[index]!.stop - end;
      const foot = SEAM_OVERLAP_PX - rest - (rest > 0 ? LINE_LEADING_PX : 0);
      const top = Math.max(0, (seams[index + 1]?.start ?? -Infinity) - (end - step));
      // The browser rounds, and would leave a hair of the block that moved.
      const topEdge = top > 0 && seams[index + 1]?.block?.before ? BLOCK_EDGE_PX : 0;
      const footEdge = seams[index]?.block?.before === false ? BLOCK_EDGE_PX : 0;
      column.style.clipPath = `inset(${top + topEdge}px 0 ${foot + footEdge}px 0)`;
      setGaps(index, top, Math.max(0, -rest));
    }
    const [listSeam] = seams;
    const hidden = Math.max(0, listSeam!.start - listTop);
    setGaps(LIST_COLUMN, hidden, 0);
    clipSeamRow(
      hidden > 0 ? (list?.getState().elementAtIndex(listSeam!.row) ?? null) : null,
      listSeam!.startInRow + (listSeam!.block?.before ? BLOCK_EDGE_PX : 0),
    );
    toOther = new Map();
    for (const [index, { block }] of seams.entries())
      if (block) toOther.set(block.before ? `${index - 1}:top` : `${index}:foot`, block.toOther);
    const blockNotes = JSON.stringify(nextBlocks);
    if (blockNotes !== notedBlocks) {
      notedBlocks = blockNotes;
      movedBlocks = seams.flatMap(({ block }, index) =>
        block ? [movedBlock(block, index, columns)] : [],
      );
      for (const listener of listeners) listener();
      handOverVideos(seams, columns);
    }
    claimPages(scrollNode);
    if (!hold) return;
    if (performance.now() > hold.until || !hold.element.isConnected) {
      hold = null;
      return;
    }
    const moved = hold.element.getBoundingClientRect().top - hold.top;
    if (Math.abs(moved) < 1) return;
    // A column that holds a block for the list stands still while that scrolls.
    if (Math.abs(moved) >= Math.abs(hold.left) - 1) hold.stuck += 1;
    hold.left = moved;
    if (hold.stuck > 3) {
      hold = null;
      return;
    }
    if (moved < 0) onScrollBack();
    const before = scrollNode.scrollTop;
    scrollNode.scrollTop += moved;
    if (scrollNode.scrollTop !== before) schedule();
  };
  const schedule = () => {
    frame ??= requestAnimationFrame(() => {
      frame = null;
      sync();
    });
  };
  const scrolled = () => {
    scrolledAt = performance.now();
    seamRetries = 0;
    clearTimeout(restTimer);
    // Past it, as a timer can fire a little early.
    restTimer = setTimeout(schedule, REST_MS + 20);
    schedule();
  };
  // Watched only near the start: a listener that can stop the wheel makes the browser wait for it.
  let watchesWheel = false;
  const stopAtStart = (event: WheelEvent) => {
    if (!scrollNode || event.ctrlKey || event.deltaY >= 0) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scrollNode.clientHeight : 1;
    if (scrollNode.scrollTop + event.deltaY * unit >= startScroll) return;
    // A box under the pointer that can still scroll up takes the wheel itself.
    for (let box = event.target instanceof Element ? event.target : null; box && box !== scrollNode; box = box.parentElement) if (box.scrollTop > 0 && box.scrollHeight > box.clientHeight + 1) return;
    event.preventDefault();
    if (scrollNode.scrollTop > startScroll) scrollNode.scrollTop = startScroll;
  };
  const watchWheel = (watch: boolean) => {
    if (watch === watchesWheel || !scrollNode) return;
    watchesWheel = watch;
    if (watch) scrollNode.addEventListener("wheel", stopAtStart, { passive: false });
    else scrollNode.removeEventListener("wheel", stopAtStart);
  };
  const releaseHold = () => {
    hold = null;
  };
  /** Remembers it for `restoreInnerScrolls`: a box shows the same part in every column. */
  const followInnerScroll = ({ target }: Event) => {
    if (layout.columnCount === 0 || !(target instanceof Element) || target === scrollNode) return;
    const row = target.closest<HTMLElement>("[data-message-key]");
    const rowId = row?.dataset.messageKey;
    if (!row || rowId === undefined) return;
    const { className, scrollTop: top, scrollLeft: left } = target;
    const scrolls = innerScrolls.get(rowId) ?? new Map();
    innerScrolls.set(
      rowId,
      scrolls.set([...row.querySelectorAll("*")].indexOf(target), { className, top, left }),
    );
    lineBoxes.delete(rowId);
    schedule();
  };
  let syncQueued = false;
  // Rows that resize together place the columns once, still before paint.
  const queueSync = () => {
    if (syncQueued) return;
    syncQueued = true;
    queueMicrotask(() => {
      syncQueued = false;
      sync();
    });
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    ranges: () => ranges,
    /** The blocks that stand in a column beside the one their place is in. */
    moved: () => movedBlocks,
    /** Brings such a block to the column without it. */
    bringBack: ({ column, edge }: MovedBlock) => {
      const by = toOther.get(`${column}:${edge}`);
      if (by === undefined || !scrollNode) return;
      onScrollBack();
      scrollNode.scrollTop += by;
    },
    /** Called as the list mounts; the cleanup runs as it goes away. */
    attachList: (nextList: LegendListRef, node: HTMLElement) => {
      list = nextList;
      scrollNode = node;
      const retry = () => {
        seamRetries = 0;
        schedule();
      };
      const stopSizes = nextList.getState().listen("totalSize", retry);
      // Rows of a new size make the list move its scroll position after this frame's `sync`, and before it is drawn.
      const stopMoves = nextList.getState().listen("scrollAdjust" as "totalSize", queueSync);
      const doc = node.ownerDocument;
      doc.addEventListener("visibilitychange", retry);
      const stopViewportSize = observeResize(node, queueSync);
      // Runs later in the same frame, once the list has laid out the rows this scroll reached.
      node.addEventListener("scroll", scrolled, { passive: true });
      node.addEventListener("scroll", followInnerScroll, { passive: true, capture: true });
      node.addEventListener("pointerdown", releaseHold, { passive: true });
      node.addEventListener("wheel", releaseHold, { passive: true });
      node.addEventListener("touchmove", releaseHold, { passive: true });
      return () => {
        stopSizes();
        stopMoves();
        doc.removeEventListener("visibilitychange", retry);
        watchWheel(false);
        stopViewportSize();
        node.removeEventListener("scroll", scrolled);
        clearTimeout(restTimer);
        node.removeEventListener("scroll", followInnerScroll, { capture: true });
        node.removeEventListener("pointerdown", releaseHold);
        node.removeEventListener("wheel", releaseHold);
        node.removeEventListener("touchmove", releaseHold);
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        if (list === nextList) list = scrollNode = null;
      };
    },
    /** Whether the thread's start is in sight, where scrolling up stops. */
    isAtStart: () => scrollNode !== null && scrollNode.scrollTop <= startScroll + 1,
    /** How much of the thread stands above the list's viewport, in the columns before it. */
    shownAbove: () =>
      layout.columnCount * Math.max(0, (scrollNode?.clientHeight ?? 0) - SEAM_OVERLAP_PX),
    attachRoot: (element: HTMLElement | null) => {
      root = element;
      // Only then the list's patch keeps a page running while it sorts its rows.
      scrollNode?.toggleAttribute("data-several-columns", element !== null);
      if (element) return;
      clipSeamRow(null, 0);
      watchWheel(false);
      setLift(0);
      startScroll = 0;
      blockHeight = null;
      scrollNode?.style.removeProperty("--column-block-height");
    },
    attachRow: (rowId: string) => (element: HTMLElement | null) => {
      if (!element) return;
      rowIds.set(element, rowId);
      return observeResize(element, ([entry]) => {
        const height = entry?.borderBoxSize[0]?.blockSize;
        // A detached row reports no size.
        if (height === undefined || !element.isConnected || heights.get(rowId) === height) return;
        heights.set(rowId, height);
        queueSync();
      });
    },
    /** After each commit, before paint: measures the rows it mounted and places the columns. */
    committed: (next: TimelineColumnsLayout) => {
      const previous = layout;
      layout = next;
      seamRetries = 0;
      if (next.columnWidth !== previous.columnWidth) {
        heights.clear();
        lineBoxes.clear();
      }
      let moved =
        rendering ||
        next.columnCount !== previous.columnCount ||
        // Rows came or went above a column, so its range now names other rows.
        ranges.some(
          ({ first, last }) =>
            next.rows[first]?.key !== previous.rows[first]?.key ||
            next.rows[last]?.key !== previous.rows[last]?.key,
        );
      rendering = false;
      for (const row of root?.querySelectorAll("[data-column-row]") ?? []) {
        const id = rowIds.get(row);
        if (id === undefined || heights.has(id)) continue;
        heights.set(id, row.getBoundingClientRect().height);
        moved = true;
      }
      // Text streaming into the last row must not force a layout on every chunk. What it moves, the list and the rows report.
      if (moved) sync();
      else if (next.rows.length !== previous.rows.length || next.composerInset !== previous.composerInset) schedule();
    },
    /**
     * Rows hang from the seam below them, so opening one would push its header up. Keeps a
     * disclosure clicked in one of these columns under the pointer instead.
     */
    holdDisclosure: (target: EventTarget) => {
      const element = target instanceof Element
        ? target.closest("[aria-expanded]:not([aria-haspopup])")
        : null;
      hold = element && {
        element,
        top: element.getBoundingClientRect().top,
        until: performance.now() + DISCLOSURE_HOLD_MS,
        left: Infinity,
        stuck: 0,
      };
    },
    isHoldingDisclosure: () => hold !== null && performance.now() <= hold.until,
  };
}
export type TranscriptColumnsController = ReturnType<typeof createTranscriptColumns>;
