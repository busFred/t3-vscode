import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const REST_MS = 700, MARGIN = 14, TARGET = "img.chat-media, .mermaid-svg, .answer-files img, .composer-chip img";
interface Preview { readonly source: Element; readonly src?: string; readonly svg?: string; readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/** How large it can be shown: never above its real size, and only if that is clearly more than what the chat shows. */
function previewOf(source: Element): Preview | null {
  const box = source.getBoundingClientRect(), svg = source instanceof HTMLImageElement ? null : source.querySelector("svg");
  if (!(source instanceof HTMLImageElement) && !svg) return null;
  const [, , vw = 0, vh = 0] = svg?.getAttribute("viewBox")?.split(/[\s,]+/).map(Number) ?? [];
  // A drawing has no size of its own beyond its box; twice as large is where its text gets easy to read.
  const real = source instanceof HTMLImageElement ? { width: source.naturalWidth, height: source.naturalHeight } : { width: Math.max(vw, box.width) * 2, height: Math.max(vh, box.height) * 2 };
  if (!real.width || !real.height) return null;
  const scale = Math.min(1, (innerWidth - 2 * MARGIN) / real.width, (innerHeight - 2 * MARGIN) / real.height), width = real.width * scale, height = real.height * scale;
  const fit = source instanceof HTMLImageElement ? Math.min(box.width / real.width, box.height / real.height) * real.width : box.width;
  if (width < fit * 1.15) return null;
  const clamp = (middle: number, size: number, room: number) => Math.max(MARGIN, Math.min(middle - size / 2, room - size - MARGIN));
  return { source, ...(source instanceof HTMLImageElement ? { src: source.currentSrc || source.src } : { svg: svg!.outerHTML }), left: clamp(box.left + box.width / 2, width, innerWidth), top: clamp(box.top + box.height / 2, height, innerHeight), width, height };
}

/** Resting the pointer on a picture or diagram shows it larger. A page does it itself (`largePage.ts`), as it must keep running. */
export function HoverPreview() {
  const [preview, setPreview] = useState<Preview | null>(null), shown = useRef(preview); shown.current = preview;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, over: Element | null = null;
    const close = () => { clearTimeout(timer); over = null; setPreview(null); };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.buttons) { close(); return; }
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(".hover-preview")) return;
      const next = target?.closest(TARGET) ?? (target?.closest("[data-label-words], .chip-comment") ? null : target?.closest(".picture-mark")?.querySelector("img")) ?? null;
      if (next === over) return;
      close(); over = next;
      if (next && !next.closest("dialog, .image-viewer")) timer = setTimeout(() => { if (next.isConnected) setPreview(previewOf(next)); }, REST_MS);
    };
    // Escape closes only this, never also what lies below it.
    const key = (event: KeyboardEvent) => { if (event.key !== "Escape") return; if (shown.current) { event.preventDefault(); event.stopPropagation(); } close(); };
    document.addEventListener("pointermove", move, { passive: true }); document.addEventListener("pointerdown", close); document.addEventListener("scroll", close, { capture: true, passive: true });
    document.addEventListener("wheel", close, { passive: true }); window.addEventListener("keydown", key, true); document.documentElement.addEventListener("pointerleave", close); window.addEventListener("blur", close); window.addEventListener("resize", close);
    return () => { clearTimeout(timer); document.removeEventListener("pointermove", move); document.removeEventListener("pointerdown", close); document.removeEventListener("scroll", close, { capture: true }); document.removeEventListener("wheel", close); window.removeEventListener("keydown", key, true); document.documentElement.removeEventListener("pointerleave", close); window.removeEventListener("blur", close); window.removeEventListener("resize", close); };
  }, []);
  if (!preview) return null;
  // A click goes on to the viewer, where the picture has one: its own button, or a diagram's. Never another button nearby.
  const open = () => { const source = preview.source, opener = source.closest<HTMLElement>("button.image-preview-button, button.inline-attachment, button.picture-mark") ?? (source.matches(".mermaid-svg") ? source.parentElement?.querySelector<HTMLElement>(":scope > .expand-visual") : null); setPreview(null); opener?.click(); };
  return createPortal(<div className="hover-preview" aria-hidden="true" style={{ left: preview.left, top: preview.top, width: preview.width, height: preview.height }} onPointerLeave={() => setPreview(null)}
    onPointerDown={open}>
    {preview.src ? <img src={preview.src} alt="" /> : <div dangerouslySetInnerHTML={{ __html: preview.svg! }} />}</div>, document.body);
}
