import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDownIcon, MonitorIcon, ServerIcon } from "lucide-react";
import { formatMentionFilter, machineNamed, machineNote, MENTION_KIND_LABELS, type MentionFilter, type MentionKind, type MentionScope } from "../../shared/mentionFilter";

/** What the `@` menu lists and from which machine. It only rewrites the filter in the text, so choosing here and typing `@:file{…}` are one thing. */
export function MentionFilterRow({ filter, scope, onQuery, onRefocus }: { readonly filter: MentionFilter; readonly scope: MentionScope; readonly onQuery: (query: string) => void; readonly onRefocus: () => void }) {
  const { kinds, machines } = scope, query = filter.stage === "search" ? filter.query : "";
  const machine = filter.machine === null ? undefined : machineNamed(machines, filter.machine), shown = machine ?? machines[0], elsewhere = !!machine && !machine.here;
  const anchor = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), [place, setPlace] = useState<{ right: number; bottom: number } | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useLayoutEffect(() => {
    if (!open || !anchor.current) { setPlace(null); return; }
    const box = anchor.current.getBoundingClientRect();
    setPlace({ right: Math.max(6, innerWidth - box.right), bottom: innerHeight - box.top + 4 });
  }, [open]);
  // A hidden menu cannot take focus, so it moves in once the menu is placed.
  useLayoutEffect(() => { if (place) menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"], button')?.focus(); }, [place]);
  // A press or a resize outside closes it, as the other menus do.
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !anchor.current?.contains(event.target as Node)) close(); };
    document.addEventListener("pointerdown", dismiss); window.addEventListener("resize", close);
    return () => { document.removeEventListener("pointerdown", dismiss); window.removeEventListener("resize", close); };
  }, [open, close]);
  const tab = (kind: MentionKind | null, label: string, hint: string) => <button key={kind} type="button" role="tab" tabIndex={-1} aria-selected={filter.kind === kind} title={hint} onClick={() => onQuery(formatMentionFilter({ kind, machine: null, query }))}>{label}</button>;
  // Pressing it leaves the focus and the cursor in the text.
  return <div className="mention-filter-row" onMouseDown={(event) => event.preventDefault()}>
    <div role="tablist" aria-label="What the list shows">
      {tab(null, "All", "Everything")}
      {kinds.map((kind) => tab(kind, MENTION_KIND_LABELS[kind], kind === "session" ? "This chat's side chats. Or type @:session" : `Or type @:${kind}`))}
    </div>
    {shown ? <button ref={anchor} type="button" tabIndex={-1} className="mention-machine" aria-haspopup="menu" aria-expanded={open} aria-pressed={elsewhere} aria-label={`Machine: ${shown.name}`} title="Search the files of another machine, or type @:file{" onClick={() => setOpen(!open)}>
      {shown.local ? <MonitorIcon size={12} /> : <ServerIcon size={12} />}<span>{shown.name}</span><ChevronDownIcon size={11} />
    </button> : null}
    {open && shown ? createPortal(<div ref={menu} className="thread-actions-popup machine-menu mention-machines" role="menu" aria-label="Machine" style={place ?? { visibility: "hidden" }} onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); close(); onRefocus(); return; }
      const buttons = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])], index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "ArrowDown" ? (index + 1) % buttons.length : event.key === "ArrowUp" ? (index - 1 + buttons.length) % buttons.length : null;
      if (next !== null) { event.preventDefault(); buttons[next]?.focus(); }
    }}>
      {/* One that is not connected stays focusable, so a screen reader says why it cannot be chosen. */}
      {machines.map((item) => <button key={item.environmentId} type="button" role="menuitemradio" aria-checked={item.environmentId === shown.environmentId} aria-disabled={!item.connected} className={item.connected ? undefined : "unavailable"}
        onClick={() => { if (!item.connected) return; close(); onQuery(formatMentionFilter({ kind: "file", machine: item.here ? null : item.name, query })); }}>
        {item.local ? <MonitorIcon size={12} /> : <ServerIcon size={12} />}<span>{item.name}</span><span className="menu-detail">{machineNote(item)}</span>
      </button>)}
    </div>, document.body) : null}
  </div>;
}
