import type { BreakAfter, FittedLine, LinePlan, TextBox } from "./fitLines";
import type { DivideWord } from "./wordDivision";

/** The start and end of a stretch of a text node, or a whole element that never divides. */
interface Piece {
  readonly node: Text | Element;
  readonly start: number;
  readonly end: number;
}

interface BoxPlace extends Piece {
  readonly space: Piece | null;
}

export interface Paragraph {
  readonly block: HTMLElement;
  readonly boxes: readonly TextBox[];
  readonly places: readonly BoxPlace[];
  readonly column: number;
  /** The column's right edge, less the block's own left edge. */
  readonly edge: number;
}

interface FontStyle {
  readonly font: string;
  readonly space: number;
  readonly hyphen: number;
}

const MAX_KEPT_WIDTHS = 50_000;

/** Measures text as the page draws it. */
export class TextMeasure {
  readonly #context = document.createElement("canvas").getContext("2d");
  #widths = new Map<string, Map<string, number>>();
  #count = 0;

  width(text: string, font: string): number {
    let widths = this.#widths.get(font);
    if (!widths) this.#widths.set(font, (widths = new Map()));
    let width = widths.get(text);
    if (width === undefined) {
      if (!this.#context) return Number.NaN;
      if (this.#count >= MAX_KEPT_WIDTHS) {
        this.clear();
        this.#widths.set(font, (widths = new Map()));
      }
      // The browser writes a font back in its own form, so this cannot compare with the last one.
      this.#context.font = font;
      width = this.#context.measureText(text).width;
      widths.set(text, width);
      this.#count++;
    }
    return width;
  }

  clear() {
    this.#widths = new Map();
    this.#count = 0;
  }
}

// Scripts that break or join their words in other ways, and marks that say where to break.
const OTHER_TEXT =
  /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Common}\p{Script=Inherited}]|[\u00ad\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\u3000-\u303f\uff00-\uffef]/u;
const BLOCK_DISPLAY = /^(?:block|flex|grid|list-item|table|flow-root)$/;
const ATOM_DISPLAY = /^inline-(?:block|flex|grid|table)$/;
const REPLACED = new Set(["INPUT", "svg"]);
// A word may also end after its own hyphen or slash.
const AFTER_DASH = /(?<=[A-Za-z]{2}[-\u2013\u2014/])(?=[A-Za-z])|(?<=[a-z]\u2014)(?=.)/;
const WHOLE_CODE_SHARE = 0.5;

const px = (value: string) => Number.parseFloat(value) || 0;

/** A formula may stand on two lines before its paragraph is fitted. */
const formulaWidth = (formula: Element) =>
  [...formula.querySelectorAll(":scope > .katex-html > .base")].reduce(
    (sum, base) => sum + base.getBoundingClientRect().width,
    0,
  );

interface Run {
  readonly node: Text | Element;
  readonly start: number;
  readonly end: number;
  readonly text: string;
  readonly width: number;
  readonly font: FontStyle | null;
  /** The text node may be replaced: it stands alone in an element, and React sets it whole. */
  readonly free: boolean;
  readonly code: Element | null;
  readonly codePadding: number;
  space: (Piece & { readonly width: number; readonly moves: boolean }) | null;
}

/** Reads a paragraph as it stands; null when it has to stay as it is. */
function readRuns(block: HTMLElement, measure: TextMeasure, column: number): Run[] | null {
  const view = block.ownerDocument.defaultView;
  if (!view) return null;
  const runs: Run[] = [];
  const fonts = new Map<string, FontStyle>();
  const fontOf = (style: CSSStyleDeclaration): FontStyle => {
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    let known = fonts.get(font);
    if (!known) {
      known = { font, space: measure.width(" ", font), hyphen: measure.width("-", font) };
      fonts.set(font, known);
    }
    return known;
  };
  const style = view.getComputedStyle(block);
  // A paragraph that shows its line breaks and typed spaces keeps them.
  const keepsSpaces = style.whiteSpace.startsWith("pre");
  /** A list item's own words end where a block nested in it starts. */
  let ended = false;

  const readText = (
    node: Text,
    font: FontStyle,
    code: Element | null,
    codePadding: number,
  ): boolean => {
    const { data, parentElement } = node;
    if (OTHER_TEXT.test(data)) return false;
    const free = parentElement?.childNodes.length === 1 && parentElement.localName !== "a";
    for (const match of data.matchAll(/[ \n\t\r\f]+|[^ \n\t\r\f]+/g)) {
      const start = match.index;
      const text = match[0];
      const end = start + text.length;
      if (text.trim() === "") {
        const last = runs.at(-1);
        if (keepsSpaces && (text !== " " || !last)) return false;
        if (last && !last.space) {
          last.space = { node, start, end, width: font.space, moves: free && !code };
        }
        continue;
      }
      if (ended) return false;
      const width = measure.width(text, font.font);
      runs.push({ node, start, end, text, width, font, free, code, codePadding, space: null });
    }
    return true;
  };

  const readElement = (
    element: Element,
    inherited: FontStyle,
    code: Element | null,
    codePadding: number,
  ): boolean => {
    // Text of our own has the look of what is around it.
    if (element.hasAttribute("data-justify-text")) {
      return readChildren(element, inherited, code, codePadding);
    }
    if (element.localName === "br" || element.localName === "img") return false;
    const style = view.getComputedStyle(element);
    if (style.display === "none") return true;
    if (BLOCK_DISPLAY.test(style.display)) {
      if (block.localName !== "li" || element.parentElement !== block) return false;
      ended = true;
      return true;
    }
    const margins = px(style.marginLeft) + px(style.marginRight);
    const formula = element.classList.contains("katex");
    if (
      formula ||
      REPLACED.has(element.nodeName) ||
      ATOM_DISPLAY.test(style.display) ||
      element.getAttribute("aria-hidden") === "true"
    ) {
      if (ended) return false;
      const width = (formula ? formulaWidth(element) : element.getBoundingClientRect().width) + margins;
      if (width > column) return false;
      runs.push({
        node: element,
        start: 0,
        end: 0,
        text: "\ufffc",
        width,
        font: null,
        free: false,
        code: null,
        codePadding: 0,
        space: null,
      });
      return true;
    }
    if (style.display !== "inline" || style.letterSpacing !== "normal") return false;
    const padding = px(style.paddingLeft) + px(style.borderLeftWidth);
    if (element.localName === "code") {
      return readChildren(element, fontOf(style), element, padding);
    }
    if (margins !== 0 || padding !== 0 || px(style.paddingRight) !== 0) return false;
    return readChildren(element, fontOf(style), code, codePadding);
  };

  const readChildren = (
    parent: Element,
    font: FontStyle,
    code: Element | null,
    codePadding: number,
  ): boolean => {
    for (const child of parent.childNodes) {
      if (child.nodeType === 3) {
        if (!readText(child as Text, font, code, codePadding)) return false;
      } else if (child.nodeType === 1) {
        if (!readElement(child as Element, font, code, codePadding)) return false;
      }
    }
    return true;
  };

  if (style.direction === "rtl" || style.letterSpacing !== "normal") return null;
  return readChildren(block, fontOf(style), null, 0) ? runs : null;
}

/** Whether a mark can go after the run and its space without dividing a text node of React's. */
const canMarkAfter = ({ node, end, free, space }: Run) =>
  free ||
  node.nodeType === 1 ||
  (space?.node === node ? space.end : end) === node.textContent?.length;

function makeBoxes(
  runs: readonly Run[],
  measure: TextMeasure,
  divideWord: DivideWord,
  column: number,
) {
  const boxes: TextBox[] = [];
  const places: BoxPlace[] = [];
  const codeWidths = new Map<Element, number>();
  for (const { code, width, space } of runs) {
    if (code) codeWidths.set(code, (codeWidths.get(code) ?? 0) + width + (space?.width ?? 0));
  }
  const push = (
    run: Run,
    start: number,
    end: number,
    width: number,
    breakAfter: BreakAfter,
    space: Run["space"],
    codeContinues = false,
  ) => {
    boxes.push({
      text: run.text.slice(start - run.start, end - run.start) || run.text,
      width,
      letters: run.free && !run.code ? end - start : 0,
      space: space?.width ?? 0,
      spaceMoves: space?.moves ?? false,
      breakAfter,
      hyphen: run.font?.hyphen ?? 0,
      codePadding: run.codePadding,
      codeContinues,
    });
    places.push({ node: run.node, start, end, space });
  };

  let first = 0;
  while (first < runs.length) {
    // The runs up to the next space are one word on screen.
    let last = first;
    while (last < runs.length - 1 && !runs[last]!.space) last++;
    const isLastWord = last === runs.length - 1;
    const word = runs.slice(first, last + 1);
    const withLetters = word.filter((run) => !run.font || /[\p{L}\p{N}]/u.test(run.text));
    for (const [index, run] of word.entries()) {
      const before = runs[first + index - 1];
      const after = runs[first + index + 1];
      let { width } = run;
      if (run.code && before?.code !== run.code) width += run.codePadding;
      if (run.code && after?.code !== run.code) width += run.codePadding;
      const codeContinues = run.code !== null && after?.code === run.code;
      const staysWhole = codeContinues && codeWidths.get(run.code!)! <= column * WHOLE_CODE_SHARE;
      const breakAfter = run.space && !staysWhole && canMarkAfter(run) ? "space" : "none";
      if (!run.free || run.code || !run.font) {
        push(run, run.start, run.end, width, breakAfter, run.space, codeContinues);
        continue;
      }
      const { font } = run.font;
      const alone = withLetters.length === 1 && withLetters[0] === run && !isLastWord;
      let at = run.start;
      const segments = run.text.split(AFTER_DASH);
      for (const [place, segment] of segments.entries()) {
        const isSegmentEnd = place === segments.length - 1;
        const letters = /^([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$/.exec(segment);
        const parts =
          alone && letters && !/[@:\\_\p{N}]/u.test(segment) ? [...divideWord(letters[2]!)] : [];
        if (parts.length > 1) {
          parts[0] = letters![1]! + parts[0]!;
          parts.push(parts.pop()! + letters![3]!);
        } else {
          parts.splice(0, parts.length, segment);
        }
        let shown = "";
        let shownWidth = 0;
        for (const [index, part] of parts.entries()) {
          shown += part;
          const nextWidth = measure.width(shown, font);
          const isPartEnd = index === parts.length - 1;
          push(
            run,
            at,
            at + part.length,
            nextWidth - shownWidth,
            !isPartEnd ? "hyphen" : !isSegmentEnd ? "dash" : breakAfter,
            isPartEnd && isSegmentEnd ? run.space : null,
          );
          at += part.length;
          shownWidth = nextWidth;
        }
      }
    }
    first = last + 1;
  }
  return { boxes, places };
}

/** Reads the words of a plain paragraph; null when it has to stay plain or is not on screen. */
export function readParagraph(
  block: HTMLElement,
  measure: TextMeasure,
  divideWord: DivideWord,
): Paragraph | null {
  const view = block.ownerDocument.defaultView;
  if (!view) return null;
  const style = view.getComputedStyle(block);
  const paddingLeft = px(style.paddingLeft) + px(style.borderLeftWidth);
  const outside = paddingLeft + px(style.paddingRight) + px(style.borderRightWidth);
  const column = px(style.width) - (style.boxSizing === "border-box" ? outside : 0);
  if (column <= 0) return null;
  const runs = readRuns(block, measure, column);
  if (!runs || runs.length < 2) return null;
  const natural = runs.reduce((sum, run) => sum + run.width + (run.space?.width ?? 0), 0);
  // One line has nothing to fill.
  if (natural <= column - 1) return null;
  const { boxes, places } = makeBoxes(runs, measure, divideWord, column);
  if (boxes.some((box) => !Number.isFinite(box.width))) return null;
  return { block, boxes, places, column, edge: paddingLeft + column };
}

interface Replaced {
  readonly original: Text;
  readonly parts: readonly ChildNode[];
}

/** What a fitted paragraph has of ours, to take out again. */
export interface FittedParagraph {
  readonly block: HTMLElement;
  readonly replaced: readonly Replaced[];
  readonly added: readonly ChildNode[];
}

type Step = { readonly end: number; readonly line: FittedLine } | { readonly mark: ChildNode };

/** Writes the lines of a plan into the page: a mark where a line ends, and a span with its spacing. */
export function writeLines(paragraph: Paragraph, plan: LinePlan): FittedParagraph {
  const { block, boxes, places } = paragraph;
  const doc = block.ownerDocument;
  const steps = new Map<Text, Step[]>();
  const added: ChildNode[] = [];
  const part = (name: string) => {
    const element = doc.createElement(name);
    element.setAttribute("data-justify-part", "");
    return element;
  };
  const isFree = (node: Text | Element): node is Text =>
    node.nodeType === 3 &&
    node.parentElement?.childNodes.length === 1 &&
    node.parentElement.localName !== "a";
  const stepsOf = (node: Text) => {
    let list = steps.get(node);
    if (!list) steps.set(node, (list = []));
    return list;
  };
  const addPiece = (piece: Piece, line: FittedLine) => {
    if (isFree(piece.node)) stepsOf(piece.node).push({ end: piece.end, line });
  };
  const addMark = (after: Piece, mark: ChildNode) => {
    if (isFree(after.node)) {
      stepsOf(after.node).push({ mark });
      return;
    }
    const previous = added.at(-1);
    (previous?.previousSibling === after.node ? previous : after.node).after(mark);
    added.push(mark);
  };

  for (const line of plan.lines) {
    for (let index = line.start; index < line.end; index++) {
      const place = places[index]!;
      addPiece(place, line);
      if (index < line.end - 1) {
        if (place.space) addPiece(place.space, line);
        continue;
      }
      if (line.end === boxes.length) continue;
      const { breakAfter } = boxes[index]!;
      if (breakAfter === "hyphen") {
        // Drawn by the style sheet, so no search, copy or voice meets it.
        const hyphen = part("span");
        hyphen.setAttribute("data-justify-part", "hyphen");
        if (line.short > 0) hyphen.style.marginInlineEnd = `${line.short.toFixed(2)}px`;
        addMark(place, hyphen);
        continue;
      }
      if (line.short > 0) {
        const gap = part("span");
        gap.style.marginInlineEnd = `${Math.max(0, line.short - 0.05).toFixed(2)}px`;
        addMark(place, gap);
      }
      if (place.space) addPiece(place.space, line);
      addMark(place.space ?? place, part("wbr"));
    }
  }

  const replaced: Replaced[] = [];
  for (const [original, list] of steps) {
    const { data } = original;
    const parts: ChildNode[] = [];
    const lastText = list.findLastIndex((step) => "end" in step);
    let at = 0;
    for (let index = 0; index < list.length; index++) {
      const step = list[index]!;
      if ("mark" in step) {
        parts.push(step.mark);
        continue;
      }
      let { end } = step;
      for (let next = list[index + 1]; next && "end" in next; next = list[index + 1]) {
        if (next.line !== step.line) break;
        end = next.end;
        index++;
      }
      if (index >= lastText) end = data.length;
      const text = data.slice(at, end);
      at = end;
      const { letterSpacing, wordSpacing } = step.line;
      const moves = !original.parentElement?.closest("code");
      if (moves && (letterSpacing !== 0 || wordSpacing !== 0)) {
        const span = part("span");
        if (letterSpacing !== 0) span.style.letterSpacing = `${letterSpacing.toFixed(4)}px`;
        if (wordSpacing !== 0) span.style.wordSpacing = `${wordSpacing.toFixed(4)}px`;
        span.textContent = text;
        parts.push(span);
      } else {
        parts.push(doc.createTextNode(text));
      }
    }
    if (parts.length === 1 && parts[0]!.nodeType === 3) continue;
    original.replaceWith(...parts);
    replaced.push({ original, parts });
  }
  block.setAttribute("data-justified", "");
  return { block, replaced, added };
}

/** Whether every line stays in its column. */
export function staysInColumn({ block, edge }: Paragraph): boolean {
  const range = block.ownerDocument.createRange();
  range.selectNodeContents(block);
  const nested =
    block.localName === "li"
      ? [...block.children].find(
          (child) => !child.matches("a, code, del, em, img, input, span, strong, sub, sup, wbr"),
        )
      : undefined;
  if (nested) range.setEndBefore(nested);
  return range.getBoundingClientRect().right <= block.getBoundingClientRect().left + edge + 1;
}

/** Puts back the text nodes that were there, as far as React has not already replaced them. */
export function removeLines({ block, replaced, added }: FittedParagraph) {
  for (const { original, parts } of replaced) {
    const first = parts[0]!;
    if (first.parentNode?.firstChild === first) first.before(original);
    for (const node of parts) node.remove();
  }
  for (const node of added) node.remove();
  block.removeAttribute("data-justified");
}
