/** A bundle of its own: chats without a figure load neither the reader nor the drawing. */
import { readFigure, type Figure } from "../../vendor/shared/src/figure.ts";
import { drawFigure } from "../../vendor/shared/src/figureDrawing.ts";
export { drawReading, FIGURE_FONT, figureReading, figureTables } from "../../vendor/shared/src/figureDrawing.ts";
export { drawFigure };

/** The figure, or why it cannot be drawn. One that breaks the drawing is shown as its text too. */
export function read(source: string): Figure | string {
  try { const figure = readFigure(source); if (figure.kind === "refused") return figure.reason; if (figure.kind === "waiting") return "Its numbers are in a file, which T3 VSCode does not read."; drawFigure(figure, { width: 320 }); return figure; }
  catch (cause) { return cause instanceof Error ? cause.message : String(cause); }
}
