import { closeLargePage } from "./largePage";

/**
 * An interactive page crosses the seam between two columns with its row, which is mounted in both then. The page itself
 * exists once, also when the number of columns changes: it moves to the copy that shows, with `moveBefore`, which keeps it running, and large if it is
 * (`largePage.ts`), where `append` would load it again.
 */
interface Page { ready: boolean; readonly element: HTMLElement; readonly url: string; readonly slots: Set<HTMLElement>; readonly loaded: Set<() => void> }
const pages = new Map<string, Page>();
const keyOf = new WeakMap<HTMLElement, string>();
type Movable = HTMLElement & { moveBefore?: (node: Node, before: Node | null) => void };
function place(page: Page, slot: Movable): void {
  if (page.element.parentElement === slot) return;
  if (page.element.isConnected && slot.isConnected && slot.moveBefore) slot.moveBefore(page.element, null); else { closeLargePage(page.element); slot.append(page.element); }
}
function remove(page: Page): void { closeLargePage(page.element); page.element.remove(); }
/** Puts the page of `key` into `slot`, or shares it with the slot that has it. `create` makes a frame that loads `url`. */
export function attachPage(key: string, slot: HTMLElement, url: string, create: () => HTMLIFrameElement, onLoad: () => void): () => void {
  let page = pages.get(key);
  if (!page || page.url !== url) {
    if (page) remove(page);
    const element = document.createElement("div"); element.className = "html-visual-page"; element.append(create());
    const next: Page = { ready: false, element, url, slots: page?.slots ?? new Set(), loaded: page?.loaded ?? new Set() };
    // The load of a frame does not bubble.
    element.addEventListener("load", () => { next.ready = true; next.loaded.forEach((listener) => listener()); }, true);
    pages.set(key, page = next);
  }
  const own = page;
  keyOf.set(slot, key); own.slots.add(slot); own.loaded.add(onLoad);
  if (!own.element.isConnected) place(own, slot);
  if (own.ready) onLoad();
  return () => {
    own.slots.delete(slot); own.loaded.delete(onLoad);
    if (own.element.parentElement !== slot && own.element.isConnected) return;
    // React runs this before it takes the slot out, so the page can still leave alive.
    const other = [...own.slots].find((entry) => entry.isConnected);
    if (other) place(own, other); else { remove(own); if (pages.get(key) === own) pages.delete(key); }
  };
}
export const pageIn = (slot: HTMLElement | null): HTMLIFrameElement | null => slot?.querySelector("iframe") ?? null;
/** After the columns moved: each page goes to the copy of its row that shows most of it. */
export function claimPages(list: HTMLElement): void {
  for (const page of pages.values()) {
    // Opened with its button, it fills the view together with its slot.
    if (page.slots.size < 2 || page.element.closest(".html-visual[popover]")) continue;
    const frame = list.getBoundingClientRect();
    let best: HTMLElement | undefined, most = 0;
    for (const slot of page.slots) {
      const box = slot.getBoundingClientRect(), column = slot.closest<HTMLElement>("[data-column]"), area = column?.getBoundingClientRect() ?? frame;
      const cut = /inset\(([\d.]+)px [^ ]+ ([\d.]+)px/.exec((column ?? slot.closest<HTMLElement>("[style*=clip-path]"))?.style.clipPath ?? "");
      const top = column ? area.top + Number(cut?.[1] ?? 0) : Math.max(area.top, slot.closest<HTMLElement>("[style*=clip-path]") && cut ? slot.closest<HTMLElement>("[style*=clip-path]")!.getBoundingClientRect().top + Number(cut[1]) : area.top);
      const shown = Math.min(box.bottom, area.bottom - (column ? Number(cut?.[2] ?? 0) : 0)) - Math.max(box.top, top);
      // The copy that has it keeps it while two show about the same.
      const weight = shown * (page.element.parentElement === slot ? 1.5 : 1);
      if (weight > most) { most = weight; best = slot; }
    }
    if (best) place(page, best);
  }
}
