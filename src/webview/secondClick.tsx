import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { chatAway } from "./borrowedFocus";

/** Whether a button that stops or removes asks first: with Fork Features on, and not turned off in T3 Code's settings. */
export const SecondClicks = createContext(false);
const ARMED_MS = 4_000, isPressKey = ({ key }: KeyboardEvent) => key === "Enter" || key === " ";

/** A button that stops or removes: the first click only asks, the second within four seconds does it. `target` names what it acts on, so an armed button never acts on what took its place. */
export function HarmButton({ target, hint, onAsk, onConfirm, className = "", children, ...props }: Omit<ComponentProps<"button">, "onClick" | "className"> & {
  readonly target: string; readonly hint: string; readonly onAsk?: () => void; readonly onConfirm: () => void; readonly className?: string; readonly children: ReactNode;
}) {
  const asks = useContext(SecondClicks), [asked, setAsked] = useState<{ readonly target: string; readonly button: HTMLElement } | null>(null);
  // A key that went down on another button comes up, or repeats, here after the focus moved.
  const keyBeganHere = useRef(false);
  if (asked && (!asks || props.disabled || asked.target !== target)) setAsked(null);
  const button = asked?.button;
  useEffect(() => {
    if (!button) return;
    const forget = () => setAsked(null), timer = setTimeout(forget, ARMED_MS);
    const press = (event: PointerEvent) => { if (!button.contains(event.target as Node)) forget(); };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key !== "Escape") return; event.preventDefault(); event.stopPropagation(); forget(); };
    window.addEventListener("pointerdown", press, true); window.addEventListener("keydown", escape, true);
    return () => { clearTimeout(timer); window.removeEventListener("pointerdown", press, true); window.removeEventListener("keydown", escape, true); };
  }, [button]);
  const box = button?.getBoundingClientRect();
  return <>
    <button type="button" {...props} title={asked ? undefined : props.title} className={asked ? `${className} harm-armed` : className} {...(asks ? {
      onKeyDown: (event: KeyboardEvent) => { if (!isPressKey(event)) return; if (!event.repeat) keyBeganHere.current = true; else if (event.key === "Enter" || !keyBeganHere.current) event.preventDefault(); },
      onKeyUp: (event: KeyboardEvent) => { if (!isPressKey(event)) return; if (!keyBeganHere.current) event.preventDefault(); keyBeganHere.current = false; },
      onBlur: () => { keyBeganHere.current = false; setAsked(null); },
    } : {})} onClick={(event: MouseEvent<HTMLElement>) => {
      if (!asks) onConfirm();
      else if (asked) { setAsked(null); onConfirm(); }
      // The later clicks of a double click were meant for what stood here before.
      else if (event.detail <= 1) { event.currentTarget.focus(); onAsk?.(); setAsked({ target, button: event.currentTarget }); }
    }}>{children}</button>
    {box ? createPortal(<div className="harm-hint" role="status" style={{ right: Math.max(4, window.innerWidth - box.right), ...(box.top > 40 ? { bottom: window.innerHeight - box.top + 4 } : { top: box.bottom + 4 }) }}>{hint}</div>, document.body) : null}
  </>;
}

/** Something stands over the chat and is closed first, also when the focus is not in it. */
export const overChat = () => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open]') !== null || chatAway();
/**
 * What shows over the chat without the focus in it, as after hovering, closes on Escape from wherever the focus is, before what lies below.
 * `close` says false when there was nothing. One press closes one thing.
 */
export function useEscapeCloses(close: (() => boolean | void) | null): void {
  const latest = useRef(close); latest.current = close; const shown = close !== null;
  useEffect(() => {
    if (!shown) return;
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229 || overChat() || latest.current?.() === false) return;
      event.preventDefault(); event.stopPropagation();
    };
    window.addEventListener("keydown", press, true); return () => window.removeEventListener("keydown", press, true);
  }, [shown]);
}
