import { useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import type { PictureLabel } from "../../shared/pictureLabels";
import { markdownMarks } from "../../shared/markdownMarks";

/**
 * Colors behind the message box's own text: this repeats the text invisibly, with the same font, width and line breaks, and only its
 * backgrounds show. The text field stays the browser's own, so its undo, cursor and spell check are not touched.
 */
export function ComposerMarks({ text, labels, field, layer }: { text: string; labels: ReadonlyArray<PictureLabel>; field: RefObject<HTMLTextAreaElement | null>; layer: RefObject<HTMLDivElement | null> }) {
  const parts = useMemo(() => {
    const ranges = [...labels.map((label) => ({ start: label.start, end: label.end, label: true })), ...markdownMarks(text, labels).map((mark) => ({ ...mark, label: false }))].sort((a, b) => a.start - b.start);
    const nodes: ReactNode[] = []; let at = 0;
    for (const range of ranges) {
      nodes.push(text.slice(at, range.start), <span key={range.start} {...(range.label ? { className: "picture-mark", "data-label-at": range.start } : { className: "markdown-mark" })}>{text.slice(range.start, range.end)}</span>);
      at = range.end;
    }
    return ranges.length ? [...nodes, text.slice(at)] : null;
  }, [text, labels]);
  const place = useRef(() => {
    const input = field.current, behind = layer.current; if (!input || !behind) return;
    // Without a scroll bar's width, so lines break where the field breaks them.
    behind.style.width = `${input.clientWidth}px`; behind.style.height = `${input.clientHeight}px`; behind.scrollTop = input.scrollTop;
  });
  useLayoutEffect(() => place.current());
  // Follows the field's size and scrolling, which React does not see.
  useLayoutEffect(() => {
    const input = field.current; if (!input) return;
    const follow = place.current, observer = new ResizeObserver(follow);
    observer.observe(input); input.addEventListener("scroll", follow, { passive: true });
    return () => { observer.disconnect(); input.removeEventListener("scroll", follow); };
  }, [field]);
  return <div ref={layer} className="composer-marks" aria-hidden="true">{parts}{parts ? "\u200b" : null}</div>;
}
/** The label drawn under a point. A narrow edge on either side belongs to the text beside it. */
export function labelAtPoint(layer: HTMLElement | null, x: number, y: number): number | undefined {
  for (const node of layer?.querySelectorAll<HTMLElement>("[data-label-at]") ?? []) {
    for (const box of node.getClientRects()) if (x > box.left + 3 && x < box.right - 3 && y >= box.top && y <= box.bottom) return Number(node.dataset.labelAt);
  }
  return undefined;
}
