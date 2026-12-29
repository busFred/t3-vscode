/**
 * Broadcast mode (beta), ported from T3 Code 0.1.17's `useBroadcastMode` (#57681): while sharing a
 * screen, detected emails, IP addresses, API keys and money amounts are painted over with a CSS
 * highlight, and fields holding them show bullets. Only pixels change; the DOM, sent and copied
 * text stay as they are, so typing, paste and native undo in the composer are untouched.
 */
import { MASK, SENSITIVE } from "../shared/broadcastText";

const TITLE_MARK = "data-broadcast-title";
const TEXT_BLOCK = "p, .line, [data-line], .code-block-text, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, [data-justify]";

export { SENSITIVE };

// Upstream's broadcast.css, with VS Code's foreground for the caret.
const CSS = `
::selection { background-color: rgb(75 130 255 / 40%); }
::highlight(broadcast), [data-broadcast-highlight]::highlight(broadcast) { color: transparent; background-color: #808080; text-shadow: none; }
@media (forced-colors: active) {
  [data-broadcast-highlight] { forced-color-adjust: none; color: CanvasText; background-color: Canvas; }
  :where([data-broadcast-highlight]) > :not([data-broadcast-highlight]) { forced-color-adjust: auto; }
}
:is(input, textarea):is([data-broadcast-mask], [data-broadcast-field]) { -webkit-text-security: disc; caret-color: var(--vscode-foreground); }
[data-broadcast-private] { visibility: hidden; }
[data-broadcast-mask]:not(input, textarea) { clip-path: inset(50%); pointer-events: none; }
`;

const isElement = (node: unknown): node is Element => typeof node === "object" && node !== null && (node as Node).nodeType === Node.ELEMENT_NODE;

function inlineText(root: Node) {
  const block = isElement(root) && root.matches(TEXT_BLOCK);
  const parts: Array<{ node: Node; start: number; end: number }> = [];
  let text = "";
  const collect = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const start = text.length;
      text += node.nodeValue;
      parts.push({ node, start, end: text.length });
    } else if (node !== root && isElement(node) && (!block || node.matches(TEXT_BLOCK))) {
      // Outside rich text, join only adjacent text siblings. Nested blocks own their ranges.
      text += "\n";
    } else {
      for (let child = node.firstChild; child; child = child.nextSibling) collect(child);
    }
  };
  collect(root);
  return { text, parts };
}

/** Starts masking `doc` and returns the function that stops it. */
export function maskBroadcastText(doc: Document): () => void {
  const view = doc.defaultView!;
  const registry = view.CSS.highlights;
  const mask = registry && new view.Highlight();
  if (mask) { mask.priority = 2147483647; registry.set("broadcast", mask); }
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(CSS);
  const observers = new Map<Document | ShadowRoot, MutationObserver>();
  type MaskedRange = { range: StaticRange; owner: Element | null };
  const ranges = new Map<Node, MaskedRange[]>();
  // Rich text and syntax highlighting can split a single credential across inline spans.
  const dirty = new Set<Node>();
  const queue = (container: Node | null) => {
    if (!container) return;
    const block = isElement(container) && container.closest(TEXT_BLOCK);
    dirty.add(block || container);
  };
  const clearRanges = (root: Node) => {
    for (const { range, owner } of ranges.get(root) ?? []) { mask?.delete(range); owner?.removeAttribute("data-broadcast-highlight"); }
    ranges.delete(root);
  };
  const flush = () => {
    for (const root of dirty) clearRanges(root);
    for (const root of dirty) {
      if (!root.isConnected) continue;
      const { text, parts } = inlineText(root);
      if (!mask) {
        if (isElement(root) && !root.matches("input, textarea")) root.toggleAttribute("data-broadcast-mask", text.search(SENSITIVE) >= 0);
        continue;
      }
      const painted: MaskedRange[] = [];
      let index = 0;
      for (const match of text.matchAll(SENSITIVE)) {
        const end = match.index + match[0].length;
        while (index < parts.length) {
          const part = parts[index]!;
          if (part.start >= end) break;
          if (part.end > match.index && part.end > part.start) {
            const range = new view.StaticRange({ startContainer: part.node, startOffset: Math.max(0, match.index - part.start), endContainer: part.node, endOffset: Math.min(part.end, end) - part.start });
            mask.add(range);
            const owner = part.node.parentElement ?? (root instanceof view.ShadowRoot ? root.host : null);
            owner?.toggleAttribute("data-broadcast-highlight", true);
            painted.push({ range, owner });
          }
          if (part.end >= end) break;
          index++;
        }
      }
      if (painted.length) ranges.set(root, painted);
    }
    dirty.clear();
  };
  // Hover tooltips are drawn by the browser from `title`, beyond the highlight's reach, so a title holding a
  // detected detail shows a masked copy until broadcast mode ends; the page's own later writes are masked again.
  // Originals live in a WeakMap, so an element that leaves the page takes its title with it; the marker
  // attribute finds the elements still present when broadcast mode ends.
  const titles = new WeakMap<Element, { original: string; masked: string }>();
  const forget = (element: Element) => { titles.delete(element); element.removeAttribute(TITLE_MARK); };
  const scanTitle = (node: Node) => {
    if (!isElement(node)) return;
    const current = node.getAttribute("title");
    const known = titles.get(node);
    if (current === null) { forget(node); return; }
    if (known && current === known.masked) return;
    const masked = current.replace(SENSITIVE, MASK);
    if (masked === current) { forget(node); return; }
    titles.set(node, { original: current, masked });
    node.setAttribute(TITLE_MARK, "");
    node.setAttribute("title", masked);
  };
  const restoreTitles = (root: Document | ShadowRoot) => {
    for (const element of root.querySelectorAll(`[${TITLE_MARK}]`)) {
      const known = titles.get(element);
      if (known && element.getAttribute("title") === known.masked) element.setAttribute("title", known.original);
      forget(element);
    }
  };
  const scanField = (node: Node) => {
    if (isElement(node) && (node.localName === "input" || node.localName === "textarea") && "value" in node && typeof node.value === "string") {
      node.toggleAttribute("data-broadcast-mask", node.value.search(SENSITIVE) >= 0);
    }
  };
  const visit = (root: Node) => {
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let node: Node | null = root;
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) queue(node.parentNode);
      else if (isElement(node)) {
        if (ranges.has(node)) dirty.add(node);
        scanField(node); scanTitle(node);
        const shadow = node.shadowRoot;
        if (shadow && node.isConnected && !observers.has(shadow)) observe(shadow);
        if (shadow && !node.isConnected && observers.has(shadow)) { disconnect(shadow); visit(shadow); }
      }
      node = walker.nextNode();
    }
  };
  const input = (event: Event) => { if (isElement(event.target)) scanField(event.target); };
  const onChanges = (changes: MutationRecord[]) => {
    for (const change of changes) {
      if (change.type === "characterData") queue(change.target.parentNode);
      else if (change.type === "attributes") { scanField(change.target); scanTitle(change.target); }
      else { queue(change.target); change.removedNodes.forEach(visit); change.addedNodes.forEach(visit); scanField(change.target); }
    }
    flush();
  };
  function observe(root: Document | ShadowRoot) {
    const observer = new MutationObserver(onChanges);
    observers.set(root, observer);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    const container = root === doc ? doc.body : root;
    visit(container);
    observer.observe(container, { subtree: true, childList: true, characterData: true, attributeFilter: ["value", "type", "title"] });
    root.addEventListener("input", input, true);
    // React blur handlers may restore an uncontrolled input's value without an input event.
    root.addEventListener("focusout", input);
  }
  function disconnect(root: Document | ShadowRoot) {
    observers.get(root)?.disconnect();
    observers.delete(root);
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter((value) => value !== sheet);
    root.removeEventListener("input", input, true);
    root.removeEventListener("focusout", input);
    for (const field of root.querySelectorAll("[data-broadcast-mask]")) field.removeAttribute("data-broadcast-mask");
    restoreTitles(root);
  }
  observe(doc);
  flush();
  return () => {
    for (const root of [...observers.keys()]) disconnect(root);
    for (const root of [...ranges.keys()]) clearRanges(root);
    registry?.delete("broadcast");
  };
}
