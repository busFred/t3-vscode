import type { NodeViewRenderer } from "@tiptap/core";

const NAMES = { true: "Disable line wrap", false: "Wrap lines" };
/** Lucide's `text-wrap`, as on the chat's code blocks. */
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 16-3 3 3 3"/><path d="M3 12h14.5a1 1 0 0 1 0 7H13"/><path d="M3 19h6"/><path d="M3 5h18"/></svg>';

/** Code in the message box. Its button turns the line wrap off for this block, for as long as it is shown. The text knows nothing of it, so there is nothing to undo. */
export const codeBlock: NodeViewRenderer = ({ node }) => {
  const dom = document.createElement("div"), pre = document.createElement("pre"), contentDOM = document.createElement("code"), button = document.createElement("button"); dom.className = "message-code";
  button.type = "button"; button.className = "icon-button code-block-tool"; button.contentEditable = "false"; button.innerHTML = ICON;
  const show = (wrap: boolean) => { dom.dataset.wrap = String(wrap); button.setAttribute("aria-pressed", String(wrap)); button.title = button.ariaLabel = NAMES[`${wrap}`]; };
  show(true); pre.append(contentDOM); dom.append(pre, button);
  // The cursor stays in the text.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", () => show(dom.dataset.wrap !== "true"));
  return { dom, contentDOM, update: (next) => next.type === node.type, stopEvent: (event) => event.target instanceof globalThis.Node && button.contains(event.target), ignoreMutation: (mutation) => mutation.type !== "selection" && !contentDOM.contains(mutation.target) };
};
