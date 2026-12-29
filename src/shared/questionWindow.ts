export interface QuestionPlace { readonly threadId: string; readonly requestId: string }
/** Size and place of the large question, in CSS pixels of the editor tab. T3 Code's numbers. */
export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
/** `n`, `se` and so on, or `move` for the whole box. */
export type BoxHandle = "n" | "e" | "s" | "w" | "ne" | "nw" | "se" | "sw" | "move";
/** `box`: null is the standard size in the middle. `row` and `column`: the answers' part of the width beside the text, and of the height below it. */
export interface QuestionWindow { readonly box: Box | null; readonly row: number | null; readonly column: number | null; /** It fills the tab, and goes back to its box. */ readonly maximized?: boolean }
export const STANDARD_WINDOW: QuestionWindow = { box: null, row: null, column: null };
const MARGIN = 8, SMALLEST = { width: 480, height: 320 }, STANDARD = { width: 1152, height: 768 }, STANDARD_MARGIN = 16;
/** What each side of the line between text and answers keeps. T3 Code has 110 for `column`, too little for an option, the tools, a line of text and Submit. */
const SMALLEST_PART = { row: 200, column: 200 };
/** Narrower than this the question fills the tab. */
export const SHEET_BELOW = 640;
export const SIDE_BY_SIDE_FROM = 704;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
export const windowArea = (width: number, height: number): Box => ({ x: MARGIN, y: MARGIN, width: width - 2 * MARGIN, height: height - 2 * MARGIN });
/** The nearest box that is large enough and wholly in the area. A small area makes it smaller still. */
export function fitBox(box: Box, area: Box): Box {
  const width = clamp(box.width, Math.min(SMALLEST.width, area.width), area.width), height = clamp(box.height, Math.min(SMALLEST.height, area.height), area.height);
  return { x: clamp(box.x, area.x, area.x + area.width - width), y: clamp(box.y, area.y, area.y + area.height - height), width, height };
}
export function standardBox(area: Box): Box {
  const width = Math.min(STANDARD.width, area.width - 2 * (STANDARD_MARGIN - MARGIN)), height = Math.min(STANDARD.height, area.height - 2 * (STANDARD_MARGIN - MARGIN));
  return fitBox({ x: area.x + (area.width - width) / 2, y: area.y + (area.height - height) / 2, width, height }, area);
}
/** The box after its handle moved; the opposite edge stays where it is. */
export function dragBox(box: Box, handle: BoxHandle, dx: number, dy: number, area: Box): Box {
  if (handle === "move") return fitBox({ ...box, x: box.x + dx, y: box.y + dy }, area);
  const smallest = { width: Math.min(SMALLEST.width, area.width), height: Math.min(SMALLEST.height, area.height) }, right = box.x + box.width, bottom = box.y + box.height;
  const x = handle.includes("w") ? clamp(box.x + dx, area.x, right - smallest.width) : box.x, y = handle.includes("n") ? clamp(box.y + dy, area.y, bottom - smallest.height) : box.y;
  return { x, y, width: (handle.includes("e") ? clamp(right + dx, box.x + smallest.width, area.x + area.width) : right) - x, height: (handle.includes("s") ? clamp(bottom + dy, box.y + smallest.height, area.y + area.height) : bottom) - y };
}
/** So that neither side gets too small. */
export function fitAnswerShare(share: number, size: number, direction: keyof typeof SMALLEST_PART): number {
  const smallest = Math.min(0.5, SMALLEST_PART[direction] / size); return clamp(share, smallest, 1 - smallest);
}
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
export function parseQuestionWindow(value: unknown): QuestionWindow | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { box, row, column } = value as Record<string, unknown>, sides = box as Record<string, unknown> | null;
  if (![row, column].every((share) => share === null || isNumber(share)) || sides !== null && (typeof sides !== "object" || ![sides.x, sides.y, sides.width, sides.height].every(isNumber))) return undefined;
  return { box: sides && { x: sides.x as number, y: sides.y as number, width: sides.width as number, height: sides.height as number }, row: row as number | null, column: column as number | null, ...((value as { readonly maximized?: unknown }).maximized === true ? { maximized: true } : {}) };
}

/** How a new question shows itself (`t3-vscode.questionOpensAs`): one line above the message box, the card, or its own window. */
export type QuestionOpensAs = "row" | "card" | "window";
export const parseQuestionOpensAs = (value: unknown): QuestionOpensAs => value === "row" || value === "window" ? value : "card";
