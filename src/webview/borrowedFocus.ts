/** The field an input method writes in. A focus that moves, even for an instant, would leave its word half written. */
let composing: Element | null = null, look: ReturnType<typeof setInterval> | undefined;
const waiting: Array<() => void> = [];
/** A field that is taken away says nothing about the end of it. */
export const isComposing = (): boolean => composing !== null && composing.isConnected && composing === composing.ownerDocument.activeElement;
const goOn = () => { while (waiting.length && !isComposing()) waiting.shift()!(); if (!waiting.length) { clearInterval(look); look = undefined; } };
export function installComposing(page: Document): void {
  page.addEventListener("compositionstart", (event) => { composing = event.target as Element; }, true);
  // After all that the field itself does with the word.
  page.addEventListener("compositionend", () => { composing = null; if (waiting.length) setTimeout(goOn); }, true);
  // Some input methods stop without a word, as when the window loses the keyboard. All who wait for the end, the undo of an answer too, hear of it now.
  const unsaid = () => { const field = composing; if (field) field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })); composing = null; };
  window.addEventListener("blur", (event) => { if (event.target === window) unsaid(); });
  page.addEventListener("keydown", (event) => { if (!event.isComposing && event.keyCode !== 229) unsaid(); }, true);
}
/** For all that comes in by itself and moves the focus or changes a text: at once, or in its turn when the word is written. */
export function afterComposing(run: () => void): void {
  if (!isComposing() && !waiting.length) { run(); return; }
  waiting.push(run); look ??= setInterval(goOn, 250);
}

/** `run` moves the focus for an instant. It goes back to where it was, and nobody hears of it: an empty note would close, for one. */
export function borrowFocus<T>(run: () => T): T {
  const held = document.activeElement, quiet = (event: Event) => { if (event.target !== window) event.stopImmediatePropagation(); }, types = ["focus", "blur", "focusin", "focusout"];
  for (const type of types) window.addEventListener(type, quiet, true);
  try { return run(); }
  finally {
    if (held instanceof HTMLElement && held !== document.body && held.isConnected) held.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    for (const type of types) window.removeEventListener(type, quiet, true);
  }
}
export const AWAY = "[hidden], [inert]";
export const isAway = (field: Element): boolean => field.closest(AWAY) !== null;
/** Makes a part inert, or usable again. `data-away` says so too, as beside every `hidden`: it still tells what is wanted while the part is lifted. */
export function putAway(part: HTMLElement, away: boolean): void { part.inert = away; part.toggleAttribute("data-away", away); }
/** Makes the fields reachable for an instant; nothing is drawn in between. The result puts back what is still meant to be away: it can have come back meanwhile. */
export function liftAway(fields: ReadonlyArray<Element>): () => void {
  const parts: Array<readonly [HTMLElement, "hidden" | "inert", boolean]> = [];
  for (const field of fields) for (let part = field.closest<HTMLElement>(AWAY); part; part = field.closest<HTMLElement>(AWAY)) { const how = part.hidden ? "hidden" : "inert"; parts.push([part, how, part.hasAttribute("data-away")]); part[how] = false; }
  return () => { for (const [part, how, told] of parts) part[how] = !told || part.hasAttribute("data-away"); };
}
/** A field behind a question, or under its window, takes no focus and so no native edit. It is there for `run` only. */
export function reachAway<T>(field: Element, run: () => T): T {
  const back = liftAway([field]);
  try { return borrowFocus(run); } finally { back(); }
}
/** The user writes in another field, which keeps the focus when something of `field` is done. */
export function writesElsewhere(field: Element | null): boolean {
  const used = document.activeElement; return used !== field && used instanceof HTMLElement && (used.isContentEditable || used.matches("textarea, input:not([type=checkbox], [type=radio], [type=button], [type=file])"));
}
