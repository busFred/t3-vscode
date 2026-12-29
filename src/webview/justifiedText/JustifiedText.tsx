import { createContext, type RefObject, useContext, useLayoutEffect, useRef } from "react";
import { justify, release, updateJustified } from "./justifiedText";

/** Longer text has even edges on both sides. */
export const JustifiedTextContext = createContext(false);

/** Fits the paragraphs that `justifiedTree` marked below `ref`, before the page is drawn. */
export function useJustifiedText(ref: RefObject<HTMLElement | null>, enabled: boolean, streamed: boolean) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!enabled) return release(element);
    return justify(element, streamed);
  }, [ref, enabled, streamed]);
  // New text is fitted in the frame it arrives in, before the list measures its row.
  useLayoutEffect(() => { if (enabled && ref.current) updateJustified(ref.current); });
}

/** Plain text of one paragraph, set like the paragraphs of Markdown. */
export function JustifiedText({ text }: { readonly text: string }) {
  const ref = useRef<HTMLSpanElement>(null), enabled = useContext(JustifiedTextContext);
  useJustifiedText(ref, enabled, false);
  return enabled ? <span ref={ref} className="justified-text"><span data-justify="">{text}</span></span> : text;
}
