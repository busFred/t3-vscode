import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useClosesWithAnchor } from "../closesWithAnchor";

export interface RowMenuItem { readonly label: string; readonly icon?: ReactNode; readonly run: () => void; readonly disabled?: boolean; readonly title?: string | undefined; readonly danger?: boolean; /** One of several, of which one is set. */ readonly checked?: boolean; /** Its meaning, below it. */ readonly about?: string; /** At its right edge. */ readonly detail?: string }
export interface RowMenuRequest { readonly label: string; readonly x: number; readonly y: number; readonly items: ReadonlyArray<RowMenuItem | "separator">; /** `y` is its lower edge. */ readonly above?: boolean }

/** Opens a row's menu for the right button, the menu key and Shift+F10. */
export function rowMenuHandlers(open: (at: { x: number; y: number }, row: HTMLButtonElement) => void) {
  return {
    onContextMenu: (event: MouseEvent<HTMLButtonElement>) => { event.preventDefault(); open({ x: event.clientX, y: event.clientY }, event.currentTarget); },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
      event.preventDefault(); const box = event.currentTarget.getBoundingClientRect(); open({ x: box.left + 16, y: box.bottom }, event.currentTarget);
    },
  };
}

/** The menu of a workspace or worktree row, looking like the session menu. */
export function RowMenu({ label, x, y, above, items, anchor, onClose }: RowMenuRequest & { /** The button it belongs to. */ readonly anchor?: RefObject<HTMLElement | null>; readonly onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null), [place, setPlace] = useState({ x, y });
  useLayoutEffect(() => {
    const previous = document.activeElement, element = menu.current!, box = element.getBoundingClientRect();
    setPlace({ x: Math.max(6, Math.min(x, innerWidth - box.width - 6)), y: Math.max(6, Math.min(above ? y - box.height : y, innerHeight - box.height - 6)) });
    (element.querySelector<HTMLButtonElement>("[aria-checked=true]:not(:disabled)") ?? element.querySelector<HTMLButtonElement>("button:not(:disabled)"))?.focus();
    return () => { if ((document.activeElement === document.body || element.contains(document.activeElement)) && previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, [x, y, above]);
  useClosesWithAnchor(() => anchor?.current, onClose);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) onClose(); };
    document.addEventListener("pointerdown", outside); window.addEventListener("resize", onClose); window.addEventListener("blur", onClose);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", onClose); window.removeEventListener("blur", onClose); };
  }, [onClose]);
  return createPortal(<div ref={menu} className="thread-actions-popup" role="menu" aria-label={label} style={{ left: place.x, top: place.y }} onKeyDown={(event) => {
    if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); onClose(); return; }
    const buttons = [...menu.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")], at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "ArrowDown" ? (at + 1) % buttons.length : event.key === "ArrowUp" ? (at - 1 + buttons.length) % buttons.length : event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : -1;
    if (next >= 0) { event.preventDefault(); buttons[next]?.focus(); }
  }}>{items.map((item, index) => item === "separator" ? <hr key={index} />
    : <button type="button" key={item.label} role={item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.checked} className={item.danger ? "danger" : undefined} disabled={item.disabled} title={item.title} onClick={() => { onClose(); item.run(); }}>{item.icon}{item.about ? <span className="menu-about">{item.label}<small>{item.about}</small></span> : item.label}{item.detail ? <span className="menu-detail">{item.detail}</span> : null}</button>)}</div>, document.body);
}
