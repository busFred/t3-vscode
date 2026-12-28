/** A bundle of its own: chats without an algorithm do not load the reader. KaTeX comes from the page, which has it already. */
import { drawPseudocodeFormulas, readPseudocode, type Pseudocode } from "../../vendor/shared/src/pseudocode.ts";

export type DrawnAlgorithm = { readonly algorithm: Pseudocode; readonly formulas: ReadonlyMap<string, string> };
/** The algorithm with the markup of its formulas, or why it cannot be drawn. */
export function read(source: string, draw: (tex: string) => string): DrawnAlgorithm | string {
  try { const algorithm = readPseudocode(source, { math: true }); return { algorithm, formulas: drawPseudocodeFormulas(algorithm, draw) }; }
  catch (cause) { return cause instanceof Error ? cause.message : String(cause); }
}
