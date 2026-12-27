import { memo, useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowDownIcon, ChevronUpIcon } from "lucide-react";
import { exchangeAtPointer, exchangeAtRow, exchangeTimeLabel, type MessageExchange, type MessageNavigationPlacement } from "../../shared/messageNavigation";
import { useEscapeCloses } from "../secondClick";
import { useDateTimeFormat, useTimeFormat } from "../timeFormat";

/** Where the rail is drawn: inside `host`, inset from its top and bottom edges. */
export interface RailFrame { readonly host: HTMLElement; readonly top: number; readonly bottom: number }

const compact = (text: string) => text.replace(/\s+/g, " ").trim();
/** Of its own, as a long chat has a thousand and scrolling changes two. */
const Tick = memo(function Tick({ id, index, exchange, top, current, previewed, selected }: { readonly id: string; readonly index: number; readonly exchange: MessageExchange; readonly top: number; readonly current: boolean; readonly previewed: boolean; readonly selected: boolean }) {
  return <span id={id} className={`message-nav-tick${current ? " current" : ""}${previewed ? " previewed" : ""}`}
    role="option" aria-selected={selected} aria-label={`Message ${index + 1}: ${compact(exchange.prompt.slice(0, 160))}`} data-message-key={exchange.key} style={{ top: `${top}%` }} />;
});

export function MessageNavigator({ exchanges, currentRow, placement, frame, atEnd, history, onJump, onLatest, onEarlier }: {
  exchanges: ReadonlyArray<MessageExchange>; currentRow: number; placement: MessageNavigationPlacement; frame?: RailFrame | null; atEnd: boolean;
  history: { hasMore: boolean; loading: boolean; error: string | null };
  onJump: (key: string) => void; onLatest: () => void; onEarlier: () => void;
}) {
  const prefix = useId(); const track = useRef<HTMLDivElement>(null); const dragging = useRef(false);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const { date, dateTime } = useDateTimeFormat(), timeOptions = useTimeFormat();
  const current = exchangeAtRow(exchanges, currentRow);
  const found = exchanges.findIndex((item) => item.key === previewKey);
  const selected = found < 0 ? current : found;
  const preview = found >= 0 ? exchanges[found] : null;
  // From the pointer or the focus, in the bar or in the preview itself.
  useEscapeCloses(preview ? () => setPreviewKey(null) : null);
  const percent = (index: number) => exchanges.length <= 1 ? 0 : index / (exchanges.length - 1) * 100;
  const active = useRef({ exchanges, selected, onJump }); active.current = { exchanges, selected, onJump };
  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY) return;
      event.preventDefault(); event.stopPropagation();
      const { exchanges, selected } = active.current;
      const next = Math.max(0, Math.min(exchanges.length - 1, selected + (event.deltaY > 0 ? 1 : -1)));
      setPreviewKey(exchanges[next]!.key);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [placement, exchanges.length >= 2, frame?.host]);
  if (placement === "off" || exchanges.length < 2) return null;
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const index = exchangeAtPointer(exchanges.length, bounds.top, bounds.height, event.clientY);
    const key = exchanges[index]!.key; setPreviewKey(key); return key;
  };
  const sent = preview ? exchangeTimeLabel(preview.sentAt, Date.now(), date, (value) => value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", ...timeOptions })) : "";
  const inset = frame ? { "--rail-top": `${frame.top}px`, "--rail-bottom": `${frame.bottom}px` } as CSSProperties : undefined;
  const rail = <div className={`message-navigator ${placement}`} style={inset} onPointerLeave={(event) => {
      if (!dragging.current && !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setPreviewKey(null);
    }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPreviewKey(null); }}>
      {history.hasMore || history.error ? <button className="icon-button message-nav-earlier" aria-label={history.error ? "Retry earlier messages" : "Load earlier messages"} title={history.error ?? "Load earlier messages"} disabled={history.loading} onClick={onEarlier}><ChevronUpIcon size={14} /></button> : null}
      <div className="message-nav-core" style={{ height: `min(${Math.max(24, (exchanges.length - 1) * 7)}px, 100%)` }}>
        <div ref={track} className="message-nav-track" role="listbox" aria-label="Past messages" aria-orientation="vertical" aria-activedescendant={`${prefix}-${selected}`} tabIndex={0}
          onFocus={() => setPreviewKey(exchanges[selected]!.key)}
          onPointerMove={(event) => { const key = point(event); if (dragging.current) onJump(key); }}
          onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); onJump(point(event)); }}
          onPointerUp={(event) => { dragging.current = false; event.currentTarget.releasePointerCapture(event.pointerId); }}
          onPointerCancel={() => { dragging.current = false; setPreviewKey(null); }}
          onKeyDown={(event) => {
            let next = selected;
            if (event.key === "ArrowUp") next--; else if (event.key === "ArrowDown") next++;
            else if (event.key === "Home") next = 0; else if (event.key === "End") next = exchanges.length - 1;
            else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onJump(exchanges[selected]!.key); return; }
            else return;
            event.preventDefault(); setPreviewKey(exchanges[Math.max(0, Math.min(exchanges.length - 1, next))]!.key);
          }}>
          {exchanges.map((exchange, index) => <Tick key={exchange.key} id={`${prefix}-${index}`} index={index} exchange={exchange} top={percent(index)} current={index === current} previewed={preview !== null && index === selected} selected={index === selected} />)}
        </div>
        {preview ? <button className="message-nav-preview" style={{ top: `clamp(0px, calc(${percent(selected)}% - 40px), max(0px, calc(100% - 100px)))` }} onClick={() => onJump(preview.key)} aria-label={`Jump to message ${selected + 1}`}>
          <span className="message-nav-head"><span className="message-nav-position">{selected + 1} / {exchanges.length}</span>{sent ? <time className="message-nav-time" dateTime={preview.sentAt!} title={dateTime(new Date(preview.sentAt!))}>{sent}</time> : null}</span>
          <strong>{compact(preview.prompt)}</strong>
          {preview.response ? <span className="message-nav-response">{compact(preview.response)}</span> : <span className="message-nav-response">Awaiting a response</span>}
        </button> : null}
      </div>
    </div>;
  return <>
    {frame ? createPortal(rail, frame.host) : rail}
    {!atEnd ? <button className="message-nav-latest btn" onClick={onLatest} aria-label="Jump to latest message"><ArrowDownIcon size={13} />Latest</button> : null}
  </>;
}
