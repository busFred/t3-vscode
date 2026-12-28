import { useLayoutEffect, useRef, type RefObject } from "react";
import { AWAY, liftAway } from "./borrowedFocus";
import { noteEdit, stepHistory, type History, type PictureMove, type Shot } from "../shared/fieldHistory";

const MAX_FIELDS = 40, histories = new Map<string, History>(), fields = new Map<HTMLElement, { readonly step: (redo: boolean) => void; readonly asOne: (edit: () => void) => void; /** Takes back what the browser's undo did to the field. */ readonly takeBack: () => boolean }>();
type Field = HTMLTextAreaElement | HTMLInputElement;
const shotOf = (field: Field): Shot => ({ text: field.value, start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0, ...(field.selectionDirection === "backward" ? { backward: true } : {}) });
const select = (field: Field, { start, end, backward }: Omit<Shot, "text">): void => field.setSelectionRange(start, end, backward ? "backward" : "forward");
const fieldOf = new Map<string, HTMLTextAreaElement>();
const keep = (id: string, history: History): void => { histories.delete(id); histories.set(id, history); if (histories.size > MAX_FIELDS) histories.delete(histories.keys().next().value!); };
/** Pictures came into an answer, or left it by their ×: a step of its field, also when the field is not there now. */
export function notePictures(id: string, text: string, keys: ReadonlyArray<string>, joins = true): void {
  if (!keys.length) return;
  const field = fieldOf.get(id), shot = field ? shotOf(field) : { text, start: text.length, end: text.length }; keep(id, noteEdit(histories.get(id), shot, shot, "", { keys, joins }));
}
/** The pictures under a field. `taken`: those that leave when all of it is cut or deleted. */
export interface FieldPictures { readonly taken: () => ReadonlyArray<string>; readonly move: (move: PictureMove) => void }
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

/**
 * For the message box, whose document keeps its own history: undo and redo go to it by key, menu and VS Code's command alike, and the
 * browser's never do. The key stops here, or VS Code would send it back as a second step.
 */
export function registerOwnUndo(field: HTMLElement, own: { readonly step: (redo: boolean) => void; readonly isComposing: () => boolean }): () => void {
  const key = (event: KeyboardEvent) => {
    if (!isHistoryKey(event) || own.isComposing()) return;
    event.preventDefault(); event.stopPropagation(); own.step(event.shiftKey || event.keyCode === 89);
  };
  fields.set(field, { step: own.step, asOne: (edit) => edit(), takeBack: () => false }); field.addEventListener("keydown", key, true);
  return () => { fields.delete(field); field.removeEventListener("keydown", key, true); };
}
/** By key code, as VS Code knows these keys: its own listener on the window makes them its undo. */
const isHistoryKey = (event: KeyboardEvent): boolean => (event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing && (event.keyCode === 90 || event.keyCode === 89 && !event.shiftKey);

/** Undo and redo that come without a key go to the field in use too, and the browser's own never reach a field with an undo of its own. */
export function installOwnUndo(page: Document): void {
  // A part of the message box that is typed in, as a label, has the box's undo.
  const own = (target: unknown) => { let field = target as HTMLElement | null; while (field && !fields.has(field)) field = field.parentElement; return field ? fields.get(field) : undefined; }, inUse = () => own(page.activeElement), native = page.execCommand;
  // The browser counts edits of these fields as steps too, before those of the others. It forgets them when the field leaves the page for a moment.
  const nativeStep = (command: string): boolean => {
    for (const field of fields.keys()) {
      const { parentNode, nextSibling, scrollTop } = field; if (!parentNode || field === page.activeElement) continue;
      field.remove(); parentNode.insertBefore(field, nextSibling); field.scrollTop = scrollTop;
    }
    const inUse = page.activeElement, away = [...page.querySelectorAll<Field>("textarea, input")].filter((field) => field.selectionStart !== null && !own(field) && field.closest(AWAY)); if (!away.length) return native.call(page, command);
    // The step can be one of a field that is away. The browser would use it up and change nothing, so it is made there unseen, and made good again.
    const shots = away.map(shotOf), back = liftAway(away); let hit = false;
    const unheard = (event: Event) => { if (!away.includes(event.target as Field)) return; hit = true; event.stopImmediatePropagation(); };
    window.addEventListener("input", unheard, true);
    try { const done = native.call(page, command); if (hit) { native.call(page, command === "undo" ? "redo" : "undo"); away.forEach((field, at) => select(field, shots[at]!)); } return done && !hit; }
    finally { window.removeEventListener("input", unheard, true); back(); if (hit && inUse instanceof HTMLElement) inUse.focus({ preventScroll: true }); }
  };
  // VS Code's own Undo and Redo call this and send no event before it. It would undo another field when this one has nothing.
  page.execCommand = function (command: string, ...rest: [boolean?, string?]) {
    const name = command.toLowerCase(); if (name !== "undo" && name !== "redo") return native.call(this, command, ...rest);
    const field = inUse(); if (!field) return nativeStep(name);
    field.step(name === "redo"); return true;
  };
  // The browser asks the field that its own last step was in, which can be another one than the one in use.
  page.addEventListener("beforeinput", (event) => {
    if (event.inputType !== "historyUndo" && event.inputType !== "historyRedo") return;
    const field = inUse(), redo = event.inputType === "historyRedo", theirs = own(event.target); if (!field && !theirs && !(event.target as Element).closest(AWAY)) return;
    event.preventDefault(); event.stopImmediatePropagation(); if (field) field.step(redo); else if (theirs) nativeStep(redo ? "redo" : "undo");
  }, true);
  // One that came without asking.
  page.addEventListener("input", (event) => { if (/^history/u.test((event as InputEvent).inputType) && own(event.target)?.takeBack()) event.stopImmediatePropagation(); }, true);
}

/**
 * An undo of its own for a text field that comes and goes. The browser has one undo order for the whole page: it forgets a field that is
 * taken out, and one that only hides takes the undo of the box in use. So such a field never uses it, and the message box keeps its own.
 */
export function useOwnUndo(id: string | undefined, ref: RefObject<HTMLTextAreaElement | null>, pictures?: FieldPictures): void {
  const latest = useRef(pictures); latest.current = pictures;
  useLayoutEffect(() => {
    const field = ref.current; if (!field || id === undefined) return;
    // `last`: as it was before an edit. Those of `execCommand`, as VS Code pastes, send no `beforeinput`.
    // Not taken on focus: the browser's undo puts the focus in the field that it changed before it tells of it.
    let last = shotOf(field), busy = false, composing: Shot | null = null, everything = false;
    /** All of the field is gone, and its pictures with it. They go once React has heard of the text: drawn before that, the field would get its old text back. */
    const take = (): PictureMove | undefined => { const own = latest.current, keys = own?.taken() ?? []; if (!own || !keys.length) return undefined; const move = { keys, joins: false }; setTimeout(() => own.move(move)); return move; };
    const note = (before: Shot, inputType?: string) => { last = shotOf(field); if (before.text !== last.text) keep(id, noteEdit(histories.get(id), before, last, inputType, last.text === "" && before.start === 0 && before.end === before.text.length ? take() : undefined)); };
    const step = (redo: boolean) => {
      if (busy || composing || field.disabled || field.readOnly) return;
      const next = stepHistory(histories.get(id), field.value, redo); if (!next) return;
      keep(id, next.history); busy = true; if (next.pictures) latest.current?.move(next.pictures);
      try { setText(field, next.shot.text); select(field, next.shot); field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: redo ? "historyRedo" : "historyUndo" })); }
      finally { busy = false; }
      select(field, next.shot); last = shotOf(field); showCaret(field);
    };
    const asOne = (edit: () => void) => { if (busy) { edit(); return; } const before = shotOf(field); busy = true; try { edit(); } finally { busy = false; note(before); } };
    const seen = () => { if (!busy && !composing) last = shotOf(field); };
    const input = (event: Event) => { if (!busy && !composing) note(last, (event as InputEvent).inputType); };
    const key = (event: KeyboardEvent) => {
      // An empty field has nothing marked to show for Ctrl+A, and nothing to delete but its pictures.
      const all = everything, empty = field.value === ""; everything = empty && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "a" || all && /^(?:Control|Meta)$/.test(event.key);
      if (all && empty && (event.key === "Delete" || event.key === "Backspace") && !field.disabled) { const move = take(); if (move) keep(id, noteEdit(histories.get(id), last = shotOf(field), last, "", move)); }
      if (!isHistoryKey(event)) return;
      event.preventDefault(); event.stopPropagation(); step(event.shiftKey || event.keyCode === 89);
    };
    const begin = () => { composing = shotOf(field); }, finish = () => { const before = composing; composing = null; if (before) note(before); };
    fieldOf.set(id, field); fields.set(field, { step, asOne, takeBack: () => { if (busy) return false; setText(field, last.text); select(field, last); return true; } });
    const on = { beforeinput: seen, selectionchange: seen, paste: seen, cut: seen, input, keydown: key as EventListener, compositionstart: begin, compositionend: finish };
    for (const [type, listener] of Object.entries(on)) field.addEventListener(type, listener);
    return () => { fields.delete(field); if (fieldOf.get(id) === field) fieldOf.delete(id); for (const [type, listener] of Object.entries(on)) field.removeEventListener(type, listener); };
  }, [id]);
}
