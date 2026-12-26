import { useContext, useEffect, useRef, useState } from "react";
import { Columns2Icon, MinusIcon, PlusIcon } from "lucide-react";
import { LINE_STEP, MAX_LINE, MIN_LINE, type ChatColumnsChoice } from "../../shared/chatColumns";
import { useActions } from "../actions";
import { ChatColumnsContext } from "../chatColumns";

/** Message columns and line width of this tab, at the right end of the row below the message box. */
export function ColumnsControl() {
  const columns = useContext(ChatColumnsContext), run = useActions(), root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  if (!columns) return null;
  const { choice, layout: { count, maxCount, chars }, own, choose } = columns;
  const change = (next: Partial<ChatColumnsChoice>) => choose({ ...choice, ...next });
  const line = (next: number) => change({ lineWidth: Math.max(MIN_LINE, Math.min(MAX_LINE, next)) });
  const size = chars ? `${count} × ${chars}` : `${count}`;
  const hint = choice.columns > count ? `${choice.columns} columns, ${count} ${count === 1 ? "fits" : "fit"} here` : "Columns and line width";
  const step = (label: string, disabled: boolean, act: () => void, icon: React.ReactNode) => <button type="button" className="icon-button" aria-label={label} title={label} disabled={disabled} onClick={act}>{icon}</button>;
  return <div ref={root} className="columns-control" onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); button.current?.focus(); } }}>
    <button ref={button} type="button" className="composer-row-item" aria-label={`${hint}: ${size}`} title={hint} aria-expanded={open} onClick={() => { columns.measure(); setOpen(!open); }}><Columns2Icon size={12} /><span>{size}</span></button>
    {open ? <div className="columns-popup" role="dialog" aria-label="Columns and line width">
      <div><span>Columns</span>{step("Fewer columns", count <= 1, () => change({ columns: count - 1 }), <MinusIcon size={13} />)}<output>{count}</output>{step("More columns", count >= maxCount, () => change({ columns: count + 1 }), <PlusIcon size={13} />)}</div>
      <div><span>Characters per line</span>{step("Narrower lines", chars <= MIN_LINE, () => line(Math.ceil(chars / LINE_STEP - 1) * LINE_STEP), <MinusIcon size={13} />)}<output>{chars}</output>{step("Wider lines", chars >= MAX_LINE, () => line(Math.floor(chars / LINE_STEP + 1) * LINE_STEP), <PlusIcon size={13} />)}</div>
      {choice.columns > count ? <p role="status">{hint}.</p> : maxCount === 1 ? <p>A second column needs a wider tab.</p> : null}
      <footer><button type="button" className="btn" title="New tabs and those without a choice of their own use this" onClick={() => { void run("saveChatColumns", { choice }).then((ok) => { if (ok) choose(null); }); setOpen(false); }}>Use for all chats</button>{own ? <button type="button" className="text-button" onClick={() => choose(null)}>Reset this tab</button> : null}</footer></div> : null}
  </div>;
}
