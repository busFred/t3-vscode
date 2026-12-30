import { chatAway } from "./borrowedFocus";

/**
 * VS Code puts its own Cut, Copy and Paste on every spot of a webview, and its Select All takes the whole view. While
 * this is on, that menu opens only where it does something: in a text field and on selected text.
 */
const FIELD = 'textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]), [contenteditable=""], [contenteditable=true], [contenteditable=plaintext-only]';
const isField = (target: EventTarget | null) => target instanceof Element && target.closest(FIELD) !== null;

export function limitNativeMenu(): () => void {
  // VS Code reads this from the clicked element upwards, right after these listeners.
  const allow = (menu: boolean) => { document.body.dataset.vscodeContext = JSON.stringify({ preventDefaultContextMenuItems: !menu }); };
  const onMenu = (event: MouseEvent) => {
    const selection = getSelection();
    allow(isField(event.target) || !!selection && !selection.isCollapsed && event.target instanceof Node && selection.containsNode(event.target, true));
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== "a" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || isField(event.target)) return;
    // VS Code would run its own Select All for a key it hears of.
    event.preventDefault(); event.stopImmediatePropagation();
    const content = (event.target instanceof Element ? event.target.closest("[data-select-all]") : null) ?? (chatAway() ? document.querySelector(".question-page [data-select-all], .question-page .question-page-body") : document.querySelector("[data-select-all]") ?? document.querySelector(".transcript-list"));
    if (content) getSelection()?.selectAllChildren(content);
  };
  allow(false);
  window.addEventListener("contextmenu", onMenu, true); window.addEventListener("keydown", onKey, true);
  return () => { delete document.body.dataset.vscodeContext; window.removeEventListener("contextmenu", onMenu, true); window.removeEventListener("keydown", onKey, true); };
}
