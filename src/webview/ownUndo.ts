import { useLayoutEffect, type RefObject } from "react";
import { noteEdit, stepHistory, type History, type Shot } from "../shared/fieldHistory";

const MAX_FIELDS = 40, histories = new Map<string, History>(), fields = new WeakMap<Element, { readonly step: (redo: boolean) => void; readonly asOne: (edit: () => void) => void }>();
const shotOf = (field: HTMLTextAreaElement): Shot => ({ text: field.value, start: field.selectionStart, end: field.selectionEnd });
/** Past React, which then hears of it as of typing. */
const setText = (field: HTMLTextAreaElement, text: string): void => Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);

/** All that `edit` does to the field is one undo step. A field without an undo of its own keeps the browser's. */
export function asOneEdit(field: HTMLTextAreaElement, edit: () => void): void { const own = fields.get(field); if (own) own.asOne(edit); else edit(); }

/** Setting a text scrolls nowhere, so the caret is brought into view by the height of the text before it. */
function showCaret(field: HTMLTextAreaElement): void {
  if (field.scrollHeight <= field.clientHeight) return;
  const ruler = field.cloneNode() as HTMLTextAreaElement, line = Number.parseFloat(getComputedStyle(field).lineHeight) || 20;
  ruler.removeAttribute("id"); ruler.setAttribute("aria-hidden", "true"); ruler.style.cssText = `position:absolute;visibility:hidden;flex:none;min-height:0;height:0;width:${field.offsetWidth}px;overflow-y:scroll`;
  ruler.value = field.value.slice(0, field.selectionEnd); field.after(ruler); const bottom = ruler.scrollHeight; ruler.remove();
  if (bottom > field.scrollTop + field.clientHeight) field.scrollTop = bottom - field.clientHeight; else if (bottom - 2 * line < field.scrollTop) field.scrollTop = bottom - 2 * line;
}

/** Undo and redo that come without a key go to the field in use too. */
export function installOwnUndo(page: Document): void {
  const inUse = () => page.activeElement ? fields.get(page.activeElement) : undefined, native = page.execCommand;
  // VS Code's own Undo and Redo call this and send no event before it. It would undo another field when this one has nothing.
  page.execCommand = function (command: string, ...rest: [boolean?, string?]) {
    const name = command.toLowerCase(), own = name === "undo" || name === "redo" ? inUse() : undefined;
    if (!own) return native.call(this, command, ...rest);
    own.step(name === "redo"); return true;
  };
  // The browser asks the field that its own last step was in, which can be another one than the one in use.
  page.addEventListener("beforeinput", (event) => {
    if (event.inputType !== "historyUndo" && event.inputType !== "historyRedo") return;
    const own = inUse(); if (!own) return;
    event.preventDefault(); event.stopImmediatePropagation(); own.step(event.inputType === "historyRedo");
  }, true);
}

/**
 * An undo of its own for a text field that comes and goes. The browser has one undo order for the whole page: it forgets a field that is
 * taken out, and one that only hides takes the undo of the box in use. So such a field never uses it, and the message box keeps its own.
 */
export function useOwnUndo(id: string | undefined, ref: RefObject<HTMLTextAreaElement | null>): void {
  useLayoutEffect(() => {
    const field = ref.current; if (!field || id === undefined) return;
    // `last`: as it was before an edit. Those of `execCommand`, as VS Code pastes, send no `beforeinput`.
    let last = shotOf(field), busy = false, composing: Shot | null = null;
    const keep = (history: History) => { histories.delete(id); histories.set(id, history); if (histories.size > MAX_FIELDS) histories.delete(histories.keys().next().value!); };
    const note = (before: Shot, inputType?: string) => { last = shotOf(field); if (before.text !== last.text) keep(noteEdit(histories.get(id), before, last, inputType)); };
    const step = (redo: boolean) => {
      if (busy || composing || field.disabled || field.readOnly) return;
      const next = stepHistory(histories.get(id), field.value, redo); if (!next) return;
      const { text, start, end } = next.shot; keep(next.history); busy = true;
      try { setText(field, text); field.setSelectionRange(start, end); field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: redo ? "historyRedo" : "historyUndo" })); }
      finally { busy = false; }
      field.setSelectionRange(start, end); last = shotOf(field); showCaret(field);
    };
    const asOne = (edit: () => void) => { if (busy) { edit(); return; } const before = shotOf(field); busy = true; try { edit(); } finally { busy = false; note(before); } };
    const seen = () => { if (!busy && !composing) last = shotOf(field); };
    const input = (event: Event) => { if (!busy && !composing) note(last, (event as InputEvent).inputType); };
    const key = (event: KeyboardEvent) => {
      // By key code, as VS Code knows these keys: its own listener on the window makes them its undo.
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.keyCode !== 90 && event.keyCode !== 89 || event.isComposing) return;
      event.preventDefault(); event.stopPropagation(); step(event.shiftKey || event.keyCode === 89);
    };
    const begin = () => { composing = shotOf(field); }, finish = () => { const before = composing; composing = null; if (before) note(before); };
    fields.set(field, { step, asOne });
    const on = { beforeinput: seen, selectionchange: seen, focus: seen, paste: seen, cut: seen, input, keydown: key as EventListener, compositionstart: begin, compositionend: finish };
    for (const [type, listener] of Object.entries(on)) field.addEventListener(type, listener);
    return () => { fields.delete(field); for (const [type, listener] of Object.entries(on)) field.removeEventListener(type, listener); };
  }, [id]);
}
