import type { Element, ElementContent, Root, RootContent } from "hast";

/** Elements whose text is never justified, also inside a list item. */
const PLAIN_ELEMENTS = new Set(
  "details h1 h2 h3 h4 h5 h6 math pre svg table textarea select button".split(" "),
);
const BLOCK_ELEMENTS = new Set(
  "blockquote details div dl h1 h2 h3 h4 h5 h6 hr li ol p pre section table ul".split(" "),
);

/** What KaTeX made, or the source it could not read. */
const isFormula = ({ properties: { className } }: Element) =>
  Array.isArray(className) && className.some((name) => /^katex(?:-|$)/.test(String(name)));

const isInline = (node: ElementContent | undefined) =>
  node !== undefined &&
  (node.type === "text" || (node.type === "element" && !BLOCK_ELEMENTS.has(node.tagName)));

/**
 * React keeps the text nodes it made among other nodes, and in links, and fails or shows old text
 * when they are replaced. Text with an element of its own can be: React then sets the whole content.
 */
function ownText(node: Element): Element {
  const { children } = node;
  const next = children.map((child, index): ElementContent => {
    if (child.type === "element") {
      return PLAIN_ELEMENTS.has(child.tagName) || isFormula(child)
        ? child
        : BLOCK_ELEMENTS.has(child.tagName)
          ? withParagraphs(child)
          : ownText(child);
    }
    if (child.type !== "text" || (children.length === 1 && node.tagName !== "a")) return child;
    // The line breaks between a list item's blocks show nothing.
    if (!child.value.trim() && !(isInline(children[index - 1]) && isInline(children[index + 1]))) {
      return child;
    }
    return {
      type: "element",
      tagName: "span",
      properties: { dataJustifyText: "" },
      children: [child],
    };
  });
  return next.some((child, index) => child !== children[index])
    ? { ...node, children: next }
    : node;
}

function withParagraphs(node: Element): Element {
  if (PLAIN_ELEMENTS.has(node.tagName)) return node;
  if (node.tagName === "p" || node.tagName === "li") {
    return { ...ownText(node), properties: { ...node.properties, dataJustify: "" } };
  }
  const children = node.children.map((child) =>
    child.type === "element" ? withParagraphs(child) : child,
  );
  return children.some((child, index) => child !== node.children[index])
    ? { ...node, children }
    : node;
}

/** The same tree with its paragraphs and list items marked, and their text free to be divided. */
export const justifiedTree = (tree: Root): Root => ({
  ...tree,
  children: tree.children.map((child): RootContent =>
    child.type === "element" ? withParagraphs(child) : child,
  ),
});
