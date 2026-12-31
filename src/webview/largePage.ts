/**
 * A page that shows larger while the pointer rests on it, as T3 Code does it. The page itself grows: it goes to the top layer from where
 * it stands and is scaled there, so it neither loads again nor lays out anew, and what was typed is in both sizes.
 */
// The margin and the least gain are those of a picture (`HoverPreview`).
const MARGIN = 14, MIN_GAIN = 1.15, PAGE_WIDTH = 1144;
/** Asks the server for the script that says when the pointer rests, as nothing outside a frame sees it; it is quiet once someone clicks, types or scrolls, until the pointer has left. An older server sends none. `HTML_RENDER_POINTER_PARAM` in T3 Code. */
export const reportingPointer = (url: string): string => { const page = new URL(url, location.href); page.searchParams.set("t3-pointer", ""); return page.href; };
/** `rest`: the pointer rests on the page. `wheel`: a wheel turned there and nothing scrolled. `escape`: the key, which a focused page keeps to itself. */
export function pageSignal(data: { readonly method?: unknown; readonly params?: unknown }): "rest" | "wheel" | "escape" | null {
  const params = typeof data.params === "object" && data.params !== null ? data.params as { readonly state?: unknown; readonly key?: unknown } : {};
  if (data.method === "t3/notifications/pointer") return params.state === "rest" || params.state === "wheel" ? params.state : null;
  return data.method === "t3/notifications/keydown" && params.key === "Escape" ? "escape" : null;
}

let row: string | null = null, large = false, wheeled = false;
const watchers = new Set<() => void>();
const say = () => { for (const watcher of watchers) watcher(); };
export const watchLargeRow = (watcher: () => void) => { watchers.add(watcher); return () => { watchers.delete(watcher); }; };
/** The row whose page was large or clicked into last. The list keeps it mounted, also afterwards, or what was typed there would go once the chat has moved on. */
export const keptRow = (): string | null => row;
/** The row whose page is large now: the chat stands still under it. */
export const largeRow = (): string | null => large ? row : null;
/** A wheel closed the last one: the reader goes on from there. */
export const leftByWheel = (): boolean => wheeled;
/** Somebody works in `page` at its size in the chat. */
export function keepRow(page: Element): void {
  const own = page.closest<HTMLElement>("[data-message-key]")?.dataset.messageKey; if (own !== undefined && own !== row && !large) { row = own; say(); }
}
/** Call the result when `page` is no longer large. A page outside the chat's rows, as in a question, holds nothing. */
export function holdRow(page: Element): () => void {
  const own = page.closest<HTMLElement>("[data-message-key]")?.dataset.messageKey; if (own === undefined) return () => {};
  row = own; large = true; wheeled = false; say();
  return () => { if (row === own && large) { large = false; say(); } };
}

let shown: { readonly page: HTMLElement; readonly close: () => void } | null = null;
/** With a page only when it is that one. True when something was closed. */
export function closeLargePage(page?: HTMLElement | null): boolean {
  if (!shown || page !== undefined && shown.page !== page) return false;
  const { close } = shown; shown = null; close(); return true;
}
/** Part of it can be cut off by a column or the edge of the chat. */
function middleOf(element: Element) {
  let { left, top, right, bottom } = element.getBoundingClientRect();
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflow === "visible") continue;
    const box = parent.getBoundingClientRect(); left = Math.max(left, box.left); top = Math.max(top, box.top); right = Math.min(right, box.right); bottom = Math.min(bottom, box.bottom);
  }
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}
/** `page` holds only the frame, inside an element that keeps its place in the chat. Who takes it out of the document closes it first. */
export function enlargePage(page: HTMLElement): void {
  const frame = page.querySelector("iframe"), { offsetWidth, offsetHeight } = page;
  if (shown?.page === page || !frame || !offsetWidth || !page.matches(":hover") || page.closest("dialog, .image-viewer, .html-visual[popover]")) return;
  const wide = Math.min(PAGE_WIDTH, innerWidth - 2 * MARGIN) / offsetWidth, room = innerHeight - 2 * MARGIN, whole = Math.min(wide, room / offsetHeight);
  // One too tall to grow whole is cut at the window's height and scrolls.
  const scale = whole < MIN_GAIN ? wide : whole; if (scale < MIN_GAIN) return;
  closeLargePage();
  const middle = middleOf(page), inPage = middle.y - page.getBoundingClientRect().top, height = Math.min(offsetHeight, room / scale);
  frame.style.minHeight = `${offsetHeight}px`; page.popover = "manual";
  Object.assign(page.style, { width: `${offsetWidth}px`, height: `${height}px`, overflow: height < offsetHeight ? "hidden auto" : "hidden", transform: `scale(${scale})` });
  page.showPopover();
  // The scroll bar goes beside the page, not over it: a narrower page would lay out anew.
  const width = 2 * offsetWidth - page.clientWidth, place = (at: number, size: number, limit: number) => `${Math.max(MARGIN, Math.min(at - size / 2, limit - size - MARGIN))}px`;
  Object.assign(page.style, { width: `${width}px`, left: place(middle.x, width * scale, innerWidth), top: place(middle.y, height * scale, innerHeight) }); page.scrollTop = inPage - height / 2;

  const done = new AbortController(), options = { capture: true, passive: true, signal: done.signal };
  const close = () => { closeLargePage(page); }, outside = ({ target, type }: Event) => { if (target instanceof Node && page.contains(target)) return; wheeled = type === "wheel"; close(); };
  // Not `scroll`: the chat does that itself when a message above grows.
  for (const type of ["pointermove", "pointerdown", "wheel", "contextmenu", "dragstart", "resize"]) window.addEventListener(type, outside, options);
  // Leaving the window sends no move, and a click in the page takes the focus out of the chat.
  window.addEventListener("pointerout", (event) => { if (event.relatedTarget === null) close(); }, options);
  window.addEventListener("blur", (event) => { if (event.target === window && !page.contains(document.activeElement)) close(); }, options);
  // Escape closes only this, never also what lies below it.
  window.addEventListener("keydown", (event) => { if (event.key !== "Escape") return; event.preventDefault(); event.stopPropagation(); close(); }, { capture: true, signal: done.signal });
  const release = holdRow(page);
  shown = { page, close: () => { done.abort(); release(); if (page.matches(":popover-open")) page.hidePopover(); page.removeAttribute("popover"); page.removeAttribute("style"); frame.style.minHeight = ""; } };
}
/** A wheel closes a larger picture; on a page that scrolls it is for reading on. */
export const wheelOnPage = (page: HTMLElement): void => { if (shown?.page !== page || page.scrollHeight > page.clientHeight) return; wheeled = true; closeLargePage(page); };
