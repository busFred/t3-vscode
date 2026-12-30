import { keepRanges } from "../keepRanges";
import { type LinePlan, planKey, planLines } from "./fitLines";
import {
  type FittedParagraph,
  type Paragraph,
  readParagraph,
  removeLines,
  staysInColumn,
  TextMeasure,
  writeLines,
} from "./paragraphDom";
import { divideWord } from "./wordDivision";

const PARAGRAPH_SELECTOR = "[data-justify]";
/** How long a width has to stay before its lines are fitted. */
const REST_MS = 150;
/** A flexible box can be this much wider or narrower by its own text; the lines still fit. */
const SAME_WIDTH_PX = 0.1;
const MAX_KEPT_PLANS = 2_000;
const MAX_STREAMED_STARTS = 200;
const START_BOXES = 6;
const LOOK = [
  "--vscode-font-family",
  "--vscode-font-weight",
  "--vscode-editor-font-family",
  "--font-size-prompt",
  "--font-size-code",
];

interface ParagraphState {
  /** Null for one that stays plain, which is not read again until something changes. */
  readonly fitted: FittedParagraph | null;
  readonly round: number;
}

interface JustifiedRoot {
  readonly element: HTMLElement;
  readonly states: Map<HTMLElement, ParagraphState>;
  readonly mutations: MutationObserver;
  width: number;
  /** The text arrived while it was shown, so its lines stay where they were. */
  readonly streamed: boolean;
}

const contentWidth = (element: HTMLElement) => element.getBoundingClientRect().width;

/** Fits the paragraphs of the page. */
class JustifiedPage {
  readonly #measure = new TextMeasure();
  readonly #roots = new Map<HTMLElement, JustifiedRoot>();
  /** The same plan when a paragraph scrolls back, or stands in two columns. */
  readonly #plans = new Map<string, LinePlan | null>();
  readonly #streamed = new Map<string, LinePlan>();
  readonly #resting = new Set<JustifiedRoot>();
  #restTimer: number | null = null;
  /** Counts what changes all widths, such as another font. */
  #round = 0;
  #look = "";
  #pixelRatio = 0;
  #stop: (() => void) | null = null;
  readonly #sizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const root = this.#roots.get(target as HTMLElement);
      if (root) this.#resized(root);
    }
  });

  add(element: HTMLElement, streamed: boolean): () => void {
    release(element);
    if (this.#roots.size === 0) this.#start();
    const root: JustifiedRoot = {
      element,
      states: new Map(),
      mutations: new MutationObserver((records) => {
        this.#forgetChanged(root, records);
        this.#fit([root]);
      }),
      width: contentWidth(element),
      streamed,
    };
    this.#roots.set(element, root);
    justifiedRoots.set(element, root);
    root.mutations.observe(element, { childList: true, characterData: true, subtree: true });
    this.#sizes.observe(element);
    this.#fit([root]);
    return () => {
      this.#sizes.unobserve(element);
      root.mutations.disconnect();
      this.#resting.delete(root);
      this.#roots.delete(element);
      if (this.#roots.size === 0) {
        this.#stop?.();
        this.#stop = null;
      }
    };
  }

  /** Fits what React has just changed, before the page is drawn. */
  update(element: HTMLElement) {
    const root = this.#roots.get(element);
    const records = root?.mutations.takeRecords() ?? [];
    if (!root || records.length === 0) return;
    this.#forgetChanged(root, records);
    this.#fit([root]);
  }

  #start() {
    const { documentElement, fonts } = document;
    const look = this.#readLook();
    if (look !== this.#look || window.devicePixelRatio !== this.#pixelRatio) {
      this.#look = look;
      this.#pixelRatio = window.devicePixelRatio;
      this.#remeasure();
    }
    const onFonts = () => this.#remeasure();
    // A zoom changes the letters' widths a little, and may leave the column's as it is.
    const onResize = () => {
      if (window.devicePixelRatio === this.#pixelRatio) return;
      this.#pixelRatio = window.devicePixelRatio;
      this.#remeasure();
    };
    const attributes = new MutationObserver(() => {
      const look = this.#readLook();
      if (look === this.#look) return;
      this.#look = look;
      this.#remeasure();
    });
    fonts.addEventListener("loadingdone", onFonts);
    window.addEventListener("resize", onResize);
    attributes.observe(documentElement, { attributeFilter: ["style"] });
    this.#stop = () => {
      fonts.removeEventListener("loadingdone", onFonts);
      window.removeEventListener("resize", onResize);
      attributes.disconnect();
      if (this.#restTimer !== null) window.clearTimeout(this.#restTimer);
      this.#restTimer = null;
    };
  }

  /** The fonts and sizes of the settings, all of which VS Code and the page put on the root. */
  #readLook(): string {
    const { style } = document.documentElement;
    return [style.fontSize, ...LOOK.map((name) => style.getPropertyValue(name))].join("|");
  }

  #remeasure() {
    this.#measure.clear();
    this.#plans.clear();
    this.#streamed.clear();
    this.#round++;
    this.#fit([...this.#roots.values()]);
  }

  #resized(root: JustifiedRoot) {
    const width = contentWidth(root.element);
    // A hidden tab has no width, and shows the same lines when it comes back.
    if (width === 0) return;
    if (Math.abs(width - root.width) < SAME_WIDTH_PX) {
      if (!this.#resting.has(root)) this.#fit([root]);
      return;
    }
    root.width = width;
    keepRanges([root.element], () => removeAll(root));
    this.#resting.add(root);
    if (this.#restTimer !== null) window.clearTimeout(this.#restTimer);
    this.#restTimer = window.setTimeout(() => {
      this.#restTimer = null;
      const roots = [...this.#resting];
      this.#resting.clear();
      this.#fit(roots);
    }, REST_MS);
  }

  #forgetChanged(root: JustifiedRoot, records: readonly MutationRecord[]) {
    for (const { target } of records) {
      const element = target.nodeType === 1 ? (target as Element) : target.parentElement;
      const block = element?.closest<HTMLElement>(PARAGRAPH_SELECTOR);
      const state = block && root.states.get(block);
      if (state) root.states.set(block, { ...state, round: -1 });
    }
  }

  #fit(roots: readonly JustifiedRoot[]) {
    const due: Array<{ root: JustifiedRoot; blocks: HTMLElement[] }> = [];
    for (const root of roots) {
      if (this.#resting.has(root) || !root.element.isConnected) continue;
      this.#forgetChanged(root, root.mutations.takeRecords());
      const blocks: HTMLElement[] = [];
      for (const block of root.element.querySelectorAll<HTMLElement>(PARAGRAPH_SELECTOR)) {
        if (root.states.get(block)?.round !== this.#round) blocks.push(block);
      }
      for (const block of root.states.keys()) {
        if (!root.element.contains(block)) root.states.delete(block);
      }
      if (blocks.length > 0) due.push({ root, blocks });
    }
    if (due.length === 0) return;
    keepRanges(
      due.flatMap(({ blocks }) => blocks),
      () => this.#fitBlocks(due),
    );
    for (const { root } of due) root.mutations.takeRecords();
  }

  /** Reads, then writes, then checks all at once, so the browser lays the page out only twice. */
  #fitBlocks(due: ReadonlyArray<{ root: JustifiedRoot; blocks: readonly HTMLElement[] }>) {
    for (const { root, blocks } of due) {
      for (const block of blocks) {
        const fitted = root.states.get(block)?.fitted;
        if (fitted) removeLines(fitted);
      }
    }
    const planned: Array<{ root: JustifiedRoot; paragraph: Paragraph; plan: LinePlan }> = [];
    for (const { root, blocks } of due) {
      for (const block of blocks) {
        const paragraph = readParagraph(block, this.#measure, divideWord);
        const plan = paragraph && this.#plan(paragraph, root.streamed);
        root.states.set(block, {
          fitted: null,
          // One that is not on screen has no width yet.
          round: paragraph || block.getClientRects().length > 0 ? this.#round : -1,
        });
        if (paragraph && plan) planned.push({ root, paragraph, plan });
      }
    }
    const written = planned.map(({ root, paragraph, plan }) => ({
      root,
      paragraph,
      fitted: writeLines(paragraph, plan),
    }));
    for (const { root, paragraph, fitted } of written) {
      root.states.set(paragraph.block, { fitted, round: this.#round });
    }
    for (const { root, paragraph, fitted } of written.filter(
      ({ paragraph }) => !staysInColumn(paragraph),
    )) {
      removeLines(fitted);
      root.states.set(paragraph.block, { fitted: null, round: this.#round });
    }
  }

  #plan({ boxes, column }: Paragraph, streamed: boolean): LinePlan | null {
    const width = `${column.toFixed(2)}\u0003`;
    const text = planKey(boxes);
    const key = width + text;
    const start = width + planKey(boxes.slice(0, START_BOXES));
    let plan = this.#plans.get(key);
    if (plan === undefined) {
      const shown = streamed ? (this.#streamed.get(start) ?? null) : null;
      plan = planLines(boxes, column, shown, text);
    } else {
      this.#plans.delete(key);
    }
    keep(this.#plans, key, plan, MAX_KEPT_PLANS);
    if (streamed && plan) {
      this.#streamed.delete(start);
      keep(this.#streamed, start, plan, MAX_STREAMED_STARTS);
    }
    return plan;
  }
}

/** Adds an entry as the newest and lets the oldest go. */
function keep<T>(map: Map<string, T>, key: string, value: T, limit: number) {
  map.set(key, value);
  if (map.size <= limit) return;
  const oldest = map.keys().next();
  if (!oldest.done) map.delete(oldest.value);
}

function removeAll(root: JustifiedRoot) {
  for (const { fitted } of root.states.values()) if (fitted) removeLines(fitted);
  root.states.clear();
  root.mutations.takeRecords();
}

/** Only Chromium is known to break lines at our marks alone; VS Code in a browser can be another. */
export const canJustify = /Chrom(?:e|ium)\//.test(navigator.userAgent);

let page: JustifiedPage | null = null;
const justifiedRoots = new WeakMap<HTMLElement, JustifiedRoot>();

/** Makes the text of `element` plain again, as far as React has not already done it. */
export function release(element: HTMLElement) {
  const root = justifiedRoots.get(element);
  if (!root) return;
  justifiedRoots.delete(element);
  removeAll(root);
}

/** Fits the marked paragraphs in `element` and keeps them fitted, until the function it returns is called. */
export function justify(element: HTMLElement, streamed: boolean): () => void {
  page ??= new JustifiedPage();
  return page.add(element, streamed);
}

export const updateJustified = (element: HTMLElement) => page?.update(element);
