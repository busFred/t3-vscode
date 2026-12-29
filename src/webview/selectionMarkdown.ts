import { collapseBlankLines, escapeMarkdownText } from "../shared/selectionMarkdown.js";

/** The drawn algorithm that holds the whole selection. */
function algorithmAround(range: Range): HTMLElement | null {
  const node = range.commonAncestorContainer; return (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-pseudocode]") ?? null;
}
const shownText = (node: Node): string => { const copy = document.createElement("div"); copy.append(node); for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove(); return copy.textContent ?? ""; };
const holdsAll = (range: Range, algorithm: HTMLElement): boolean => shownText(range.cloneContents()).trim() === shownText(algorithm.cloneNode(true)).trim();
/** A part of a drawn algorithm as its words, each formula as LaTeX, a line for each row. */
function algorithmWords(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node instanceof Element) {
    if (node.matches('[aria-hidden="true"],.katex-mathml')) return "";
    if (node.matches(".katex")) return `\\(${node.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? node.textContent ?? ""}\\)`;
    if (node.tagName === "BR") return "\n";
  }
  const words = [...node.childNodes].map(algorithmWords).join(""); return node instanceof Element && node.matches(".pseudocode-row,.pseudocode-title") ? `${words}\n` : words;
}
/** Whether only a part of one drawn figure is selected. */
export const isInFigure = ({ commonAncestorContainer: node }: Range): boolean => (node instanceof Element ? node : node.parentElement)?.closest(".figure-sheet") != null;
/** What Ctrl+C copies for a selection that touches a drawn algorithm, whose own text has every formula twice, or a drawn figure. */
export function algorithmSelection(range: Range, root: Element): string | null {
  const touched = algorithmAround(range) ?? [...root.querySelectorAll<HTMLElement>("[data-pseudocode],[data-figure]")].find((drawn) => range.intersectsNode(drawn));
  return touched && root instanceof HTMLElement ? selectionMarkdown(range, root) : null;
}
/** Serialize only the selected rendered fragment; no hidden controls or unrelated message text. */
export function selectionMarkdown(range: Range, source: HTMLElement): string {
  const inside = algorithmAround(range); if (inside) return holdsAll(range, inside) ? inside.dataset.pseudocode!.trim() : algorithmWords(range.cloneContents()).trim();
  let fragment: Node = range.cloneContents();
  // Indentation typed at a line start only shows; copied, it would turn lines into code.
  for (const indentation of (fragment as DocumentFragment).querySelectorAll("[data-leading-whitespace]")) indentation.remove();
  // Text set in even lines is cut where a line ends; copied, it is one text again.
  for (const part of (fragment as DocumentFragment).querySelectorAll("[data-justify-part],[data-justify-text]")) part.replaceWith(...part.childNodes);
  fragment.normalize();
  let ancestor = range.commonAncestorContainer.nodeType === Node.TEXT_NODE ? range.commonAncestorContainer.parentElement : range.commonAncestorContainer as Element;
  // cloneContents omits a partially selected enclosing bold/link/code element.
  while (ancestor && ancestor !== source && source.contains(ancestor)) {
    const wrapper = ancestor.cloneNode(false);
    // Words picked inside a figure are only those words.
    if (wrapper instanceof HTMLElement) delete wrapper.dataset.figure;
    // Items copied from inside a numbered list keep their numbers rather than restarting at 1 (T3 0.1.11).
    if (ancestor.tagName === "OL") {
      const first = [...ancestor.children].findIndex((child) => child.tagName === "LI" && range.intersectsNode(child));
      if (first > 0) (wrapper as Element).setAttribute("start", String(Number(ancestor.getAttribute("start") ?? 1) + first));
    }
    wrapper.appendChild(fragment); fragment = wrapper; ancestor = ancestor.parentElement;
  }
  // Tracks whether the next emitted character sits at the start of a markdown line, so `#`/`-`/`+`/`N.`
  // are only escaped where they would otherwise read as a block marker. Mutated in document order as
  // the traversal below walks depth-first, matching how the returned strings are concatenated.
  let lineStart = true;
  const emit = (value: string): string => {
    if (value !== "") lineStart = /\n$/.test(value) || (lineStart && /^[ \t]*$/.test(value));
    return value;
  };
  const text = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.textContent ?? "";
      if (node.parentElement?.closest("pre,code,.katex")) return emit(value);
      // A cell is never at column 0 (a `|` precedes it), so line-start markers need no escape there.
      const cell = !!node.parentElement?.closest("td,th");
      return emit(escapeMarkdownText(value, lineStart && !cell, cell));
    }
    if (!(node instanceof Element)) return [...node.childNodes].map(text).join("");
    if (node.matches('button,input,textarea,select,svg,script,style,[hidden],[aria-hidden="true"],.katex-mathml')) return "";
    // One the selection only starts or ends in is copied whole: half a LaTeX algorithm is none.
    if (node instanceof HTMLElement && node.dataset.pseudocode !== undefined) return emit(`\n\n${node.dataset.pseudocode.trim()}\n\n`);
    if (node instanceof HTMLElement && node.dataset.figure !== undefined) return emit(`\n\n${node.dataset.figure}\n\n`);
    if (node.matches(".visual-tools,.figure-spoken")) return "";
    const contents = () => [...node.childNodes].map(text).join("");
    if (node.matches(".katex")) return emit(`$${node.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? node.textContent ?? ""}$`);
    const value = contents();
    switch (node.tagName.toLowerCase()) {
      case "strong": case "b": return emit(`**${value}**`);
      case "em": case "i": return emit(`*${value}*`);
      case "del": case "s": return emit(`~~${value}~~`);
      case "u": return emit(`<u>${value}</u>`);
      case "a": return emit(node.getAttribute("href") ? `[${value}](${node.getAttribute("href")})` : value);
      case "img": return emit(`![${node.getAttribute("alt") ?? ""}](${node.getAttribute("src") ?? ""})`);
      case "br": return emit("\n");
      case "code": {
        if (node.parentElement?.tagName === "PRE") return value;
        const fence = "`".repeat(Math.max(0, ...[...value.matchAll(/`+/g)].map(match => match[0].length)) + 1);
        const pad = value.startsWith("`") || value.endsWith("`") ? " " : "";
        return emit(`${fence}${pad}${value}${pad}${fence}`);
      }
      case "pre": {
        const fence = "`".repeat(Math.max(2, ...[...value.matchAll(/`+/g)].map(match => match[0].length)) + 1);
        const language = node.querySelector("code")?.className.match(/language-([\w+-]+)/)?.[1] ?? "";
        return emit(`\n${fence}${language}\n${value.replace(/\n$/, "")}\n${fence}\n`);
      }
      case "blockquote": return emit(`\n${value.trim().split("\n").map(line => `> ${line}`).join("\n")}\n`);
      case "li": {
        const prefix = node.parentElement?.tagName === "OL" ? `${Number(node.parentElement.getAttribute("start") ?? 1) + [...node.parentElement.children].indexOf(node)}. ` : "- ";
        return emit(`${prefix}${value.trim().replaceAll("\n", `\n${" ".repeat(prefix.length)}`)}\n`);
      }
      case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": return emit(`\n${"#".repeat(Number(node.tagName[1]))} ${value}\n`);
      case "ul": case "ol": return emit(`\n${value.trimEnd()}\n`);
      // A paragraph inside a list item is already separated by the item's own line; a trailing blank there
      // would just inflate the list. Elsewhere it marks the end of a markdown block.
      case "p": return emit(node.parentElement?.tagName === "LI" ? `${value}\n` : `${value}\n\n`);
      // Sibling wrappers (file references, attachment names) must not run together; collapseBlankLines removes any excess.
      case "div": return emit(`${value}\n\n`);
      case "hr": return emit("\n---\n");
      case "td": case "th": return ` ${value.trim()} |`;
      case "tr": return emit(`|${value}\n${node.querySelector("th") ? `|${[...node.children].map(() => " --- |").join("")}\n` : ""}`);
      default: return value;
    }
  };
  return collapseBlankLines(text(fragment)).trim();
}
