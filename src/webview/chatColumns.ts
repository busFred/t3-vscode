import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { chatColumnsLayout, ONE_COLUMN, parseChatColumns, type ChatColumnsChoice, type ChatColumnsLayout } from "../shared/chatColumns";
import { bridge } from "./bridge-client";

export interface ChatColumns {
  readonly choice: ChatColumnsChoice; readonly layout: ChatColumnsLayout;
  /** This tab has a choice of its own. */
  readonly own: boolean;
  readonly choose: (choice: ChatColumnsChoice | null) => void;
  /** Fills in `layout` for one column, which is not measured otherwise. */
  readonly measure: () => void;
}
export const ChatColumnsContext = createContext<ChatColumns | null>(null);
/** Columns before the list's own; 0 everywhere but in a chat with several. */
export const useLeadingColumns = () => (useContext(ChatColumnsContext)?.layout.count ?? 1) - 1;

const START: ChatColumnsLayout = { count: 1, maxCount: 1, chars: 0, width: 0, stride: 0, line: 0 };
let measured: { font: string; width: number } | undefined;
function charWidth(element: HTMLElement): number {
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(element), font = `${fontWeight} ${fontSize} ${fontFamily}`;
  if (measured?.font !== font) {
    const context = document.createElement("canvas").getContext("2d");
    if (context) context.font = font;
    measured = { font, width: context ? context.measureText("the quick brown fox jumps over the lazy dog, then on ").width / 53 : 7 };
  }
  return measured.width;
}
/** Null while fork features are off. The tab's own choice wins over the saved one. */
export function useChatColumns(conversation: HTMLElement | null, saved: ChatColumnsChoice | undefined, on: boolean): ChatColumns | null {
  const [own, setOwn] = useState(() => parseChatColumns(bridge.readViewState<Record<string, unknown>>()?.chatColumns));
  const choice = own ?? saved ?? ONE_COLUMN, [layout, setLayout] = useState<ChatColumnsLayout>(START);
  const measureNow = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    if (!on || !conversation) return;
    const measure = () => {
      // The message rail's strip and the scroll bar are no room for text.
      const next = chatColumnsLayout(choice, Math.max(0, conversation.clientWidth - 32), charWidth(conversation));
      // One column at its own width is laid out by CSS alone, so resizing the tab renders nothing.
      const { width: _, stride: __, line: ___, ...plain } = next, single = next.count === 1 && choice.lineWidth === null;
      const value = single ? { ...START, ...plain } : next;
      setLayout((previous) => Object.entries(value).every(([key, entry]) => previous[key as keyof ChatColumnsLayout] === entry) ? previous : value);
    };
    measureNow.current = measure;
    // One column at its own width is measured only when its control opens.
    if (choice.columns === 1 && choice.lineWidth === null) { setLayout(START); return; }
    measure(); const observer = new ResizeObserver(measure); observer.observe(conversation); return () => observer.disconnect();
  }, [on, conversation, choice.columns, choice.lineWidth]);
  const columns = useMemo((): ChatColumns => ({ choice, layout, own: own !== undefined, measure: () => measureNow.current(), choose: (next) => {
    setOwn(next ?? undefined);
    const { chatColumns: _, ...rest } = bridge.readViewState<Record<string, unknown>>() ?? {}; bridge.saveViewState({ ...rest, ...(next ? { chatColumns: next } : {}) });
  } }), [choice.columns, choice.lineWidth, layout, own]);
  // The composer stands under the last column, over the end of the list, which keeps that much free.
  useEffect(() => {
    const dock = on && layout.count > 1 ? conversation?.querySelector<HTMLElement>(".composer-area") : null;
    if (!dock || !conversation) return;
    const observer = new ResizeObserver(() => { const box = conversation.querySelector<HTMLElement>(".composer-dock"); conversation.style.setProperty("--dock-height", `${Math.ceil(box?.getClientRects().length ? box.getBoundingClientRect().height : dock.offsetHeight)}px`); });
    observer.observe(dock); return () => observer.disconnect();
  }, [on, conversation, layout.count > 1]);
  return on ? columns : null;
}
