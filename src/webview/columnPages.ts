/**
 * An interactive page crosses the seam between two columns with its row, which is mounted in both then. The page itself
 * exists once: its frame moves to the copy that shows, with `moveBefore`, which keeps it running where `append` would
 * load it again.
 */
interface Page { readonly frame: HTMLIFrameElement; readonly url: string; readonly slots: Set<HTMLElement>; readonly loaded: Set<() => void> }
const pages = new Map<string, Page>();
const keyOf = new WeakMap<HTMLElement, string>();
type Movable = HTMLElement & { moveBefore?: (node: Node, before: Node | null) => void };
function place(page: Page, slot: Movable): void {
  if (page.frame.parentElement === slot) return;
  if (page.frame.isConnected && slot.isConnected && slot.moveBefore) slot.moveBefore(page.frame, null); else slot.append(page.frame);
}
/** Puts the page of `key` into `slot`, or shares it with the slot that has it. `create` makes a frame that loads `url`. */
export function attachPage(key: string, slot: HTMLElement, url: string, create: () => HTMLIFrameElement, onLoad: () => void): () => void {
  let page = pages.get(key);
  if (!page || page.url !== url) {
    page?.frame.remove();
    const next: Page = { frame: create(), url, slots: page?.slots ?? new Set(), loaded: page?.loaded ?? new Set() };
    next.frame.addEventListener("load", () => next.loaded.forEach((listener) => listener()));
    pages.set(key, page = next);
  }
  const own = page;
  keyOf.set(slot, key); own.slots.add(slot); own.loaded.add(onLoad);
  if (!own.frame.isConnected) place(own, slot);
  return () => {
    own.slots.delete(slot); own.loaded.delete(onLoad);
    if (own.frame.parentElement !== slot && own.frame.isConnected) return;
    // React runs this before it takes the slot out, so the page can still leave alive.
    const other = [...own.slots].find((entry) => entry.isConnected);
    if (other) place(own, other); else { own.frame.remove(); if (pages.get(key) === own) pages.delete(key); }
  };
}
export const pageIn = (slot: HTMLElement | null): HTMLIFrameElement | null => slot?.querySelector("iframe") ?? null;
/** After the columns moved: each page goes to the copy of its row that shows most of it. */
export function claimPages(list: HTMLElement): void {
  for (const page of pages.values()) {
    if (page.slots.size < 2) continue;
    const frame = list.getBoundingClientRect();
    let best: HTMLElement | undefined, most = 0;
    for (const slot of page.slots) {
      const box = slot.getBoundingClientRect(), column = slot.closest<HTMLElement>("[data-column]"), area = column?.getBoundingClientRect() ?? frame;
      const cut = /inset\(([\d.]+)px [^ ]+ ([\d.]+)px/.exec((column ?? slot.closest<HTMLElement>("[style*=clip-path]"))?.style.clipPath ?? "");
      const top = column ? area.top + Number(cut?.[1] ?? 0) : Math.max(area.top, slot.closest<HTMLElement>("[style*=clip-path]") && cut ? slot.closest<HTMLElement>("[style*=clip-path]")!.getBoundingClientRect().top + Number(cut[1]) : area.top);
      const shown = Math.min(box.bottom, area.bottom - (column ? Number(cut?.[2] ?? 0) : 0)) - Math.max(box.top, top);
      // The copy that has it keeps it while two show about the same.
      const weight = shown * (page.frame.parentElement === slot ? 1.5 : 1);
      if (weight > most) { most = weight; best = slot; }
    }
    if (best) place(page, best);
  }
}
