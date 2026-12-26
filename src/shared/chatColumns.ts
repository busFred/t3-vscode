/** How many message columns a chat shows and how wide its lines are. T3 Code's numbers, with VS Code's room. */
export interface ChatColumnsChoice { readonly columns: number; /** Characters; null takes the width there is, up to the reading width. */ readonly lineWidth: number | null }
export const ONE_COLUMN: ChatColumnsChoice = { columns: 1, lineWidth: null };
export const COLUMN_GAP = 24, MAX_COLUMNS = 4, MIN_LINE = 40, MAX_LINE = 160, LINE_STEP = 5;
/** Padding of a row, inside its column. */
const ROW_PADDING = 52, READING_WIDTH = 780;

export function parseChatColumns(value: unknown): ChatColumnsChoice | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { columns, lineWidth } = value as Record<string, unknown>;
  if (!Number.isInteger(columns) || Number(columns) < 1 || Number(columns) > MAX_COLUMNS || lineWidth !== null && (typeof lineWidth !== "number" || lineWidth < MIN_LINE || lineWidth > MAX_LINE)) return undefined;
  return { columns: Number(columns), lineWidth: lineWidth as number | null };
}
export interface ChatColumnsLayout {
  readonly count: number;
  /** Columns that fit with the shortest lines allowed. */
  readonly maxCount: number;
  readonly chars: number;
  /** One column's width, and from one to the next. */
  readonly width: number; readonly stride: number;
  /** Width of the text in it, with the padding of a row. */
  readonly line: number;
}
/** Shortens the lines before it drops a column; a narrow side bar has room for one. */
export function chatColumnsLayout(choice: ChatColumnsChoice, available: number, charWidth: number): ChatColumnsLayout {
  const widthOf = (count: number) => Math.floor((available - COLUMN_GAP * (count - 1)) / count);
  const shortest = MIN_LINE * charWidth + ROW_PADDING;
  let maxCount = 1;
  while (maxCount < MAX_COLUMNS && widthOf(maxCount + 1) >= shortest) maxCount += 1;
  const count = Math.min(choice.columns, maxCount), room = widthOf(count);
  const line = Math.min(room, choice.lineWidth === null ? READING_WIDTH : Math.ceil(choice.lineWidth * charWidth) + ROW_PADDING);
  return { count, maxCount, chars: Math.max(1, Math.round((line - ROW_PADDING) / charWidth)), width: room, stride: room + COLUMN_GAP, line };
}
