import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useHoldsIncoming } from "../openFields";

/** Asks for the number a list goes on from, below its item. */
export function ListNumberWindow({ number, anchor, onSet, onClose }: { readonly number: number; readonly anchor: DOMRect; readonly onSet: (number: number) => void; readonly onClose: () => void }) {
  useHoldsIncoming();
  const id = useId(), panel = useRef<HTMLFormElement>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  useLayoutEffect(() => {
    const node = panel.current!, { width, height } = node.getBoundingClientRect(), below = anchor.bottom + 4;
    node.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - width - 8))}px`; node.style.top = `${Math.max(8, below + height <= innerHeight - 8 ? below : anchor.top - height - 4)}px`;
  }, [anchor]);
  // A click elsewhere closes it, as every menu here.
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node)) onClose(); };
    document.addEventListener("pointerdown", outside); window.addEventListener("resize", onClose); return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", onClose); };
  }, [onClose]);
  return createPortal(<form ref={panel} className="send-time list-number" role="dialog" aria-labelledby={id} onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); onClose(); } }}
    onSubmit={(event) => { event.preventDefault(); onSet(Number(input.current!.value)); }}>
    <div><label id={id} htmlFor={`${id}-number`}>Start at</label><input ref={input} id={`${id}-number`} type="number" min={0} max={999_999_999} required defaultValue={number} /><button type="submit" className="btn">Set</button></div>
  </form>, document.body);
}
