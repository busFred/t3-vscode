import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "lucide-react";
import type { ChatTab, ThreadSummary } from "../../shared/bridge";
import { useActions } from "../actions";

export function useMoveChatMenu() {
  const run = useActions();
  const [menu, setMenu] = useState<{ id?: string; left: number; top: number; origin: HTMLElement }>();
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const popup = element.current;
    if (!menu || !popup) return;
    popup.style.left = Math.max(4, Math.min(menu.left, innerWidth - popup.offsetWidth - 4)) + "px";
    popup.style.top = Math.max(4, Math.min(menu.top, innerHeight - popup.offsetHeight - 4)) + "px";
    popup.querySelector("button")?.focus();
    const dismiss = () => setMenu(undefined);
    const outside = (event: PointerEvent) => { if (!popup.contains(event.target as Node)) dismiss(); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); dismiss(); menu.origin.focus(); }
      else if (event.key === "Tab") dismiss();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("blur", dismiss);
    };
  }, [menu]);
  const open = (event: MouseEvent<HTMLElement>, id?: string) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ left: event.clientX, top: event.clientY, origin: event.currentTarget, ...(id ? { id } : {}) });
  };
  const popup = menu && createPortal(<div ref={element} className="selection-context-menu" role="menu">
    <button role="menuitem" onClick={() => {
      setMenu(undefined);
      void run("chatTab", menu.id ? { action: "editor", id: menu.id } : { action: "sidebar" });
    }}>{menu.id ? "Move to Editor" : "Move to Secondary Sidebar"}</button>
  </div>, document.body);
  return { open, popup };
}

export const ChatTabs = memo(function ChatTabs({ tabs, active, threads }: {
  readonly tabs: ReadonlyArray<ChatTab>;
  readonly active: string | undefined;
  readonly threads: ReadonlyArray<ThreadSummary>;
}) {
  const run = useActions();
  const menu = useMoveChatMenu();
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; x: number; target?: string | null } | null>(null);
  const [over, setOver] = useState<string>();
  const titles = useMemo(() => new Map(threads.map(thread => [thread.id, thread.title])), [threads]);
  const action = (action: string, id: string, target?: string) => void run("chatTab", { action, id, target });
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs]);
  if (!tabs.length) return null;
  return <><div role="tablist" className="chat-tabs" aria-label="Conversations" ref={list}
    onWheel={event => { if (event.deltaY && !event.deltaX) event.currentTarget.scrollLeft += event.deltaY; }}>
    {tabs.map(({ id, threadId }, index) => {
      const selected = id === active;
      const title = !threadId ? "New conversation" : !titles.has(threadId) ? "Unavailable conversation" : titles.get(threadId)?.trim() || "Untitled conversation";
      const target = over === id && drag.current && drag.current.id !== id;
      return <div className="chat-tab-slot" key={id} data-id={id} data-active={selected}
        data-drop={target ? (index > tabs.findIndex(tab => tab.id === drag.current?.id) ? "after" : "before") : undefined}>
        <button role="tab" id={id} aria-selected={selected} aria-controls={selected ? "chat-panel" : undefined}
          tabIndex={selected ? 0 : -1} className="chat-tab" title={title} aria-haspopup="menu"
          onContextMenu={event => menu.open(event, id)}
          onPointerDown={event => {
            if (event.button !== 0) return;
            drag.current = { id, x: event.clientX };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            const current = drag.current;
            if (!current || current.id !== id || (current.target === undefined && Math.abs(event.clientX - current.x) < 5)) return;
            const strip = list.current!;
            if (event.clientX < 15 || event.clientX > strip.clientWidth - 15) strip.scrollLeft += event.clientX < 15 ? -15 : 15;
            const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(".chat-tab-slot");
            current.target = slot?.dataset.id ?? null;
            setOver(current.target ?? undefined);
          }}
          onPointerCancel={() => { drag.current = null; setOver(undefined); }}
          onPointerUp={() => { setOver(undefined); }}
          onClick={event => {
            const drop = event.detail && drag.current?.target;
            drag.current = null;
            if (drop === null) return;
            if (drop && drop !== id) action("reorder", id, drop);
            else if (!selected) action("select", id);
          }}
          onAuxClick={event => { if (event.button === 1) action("close", id); }}
          onKeyDown={event => {
            if (event.key === "Delete") {
              event.preventDefault();
              const neighbor = tabs[index + 1] ?? tabs[index - 1];
              if (neighbor) document.getElementById(neighbor.id)?.focus();
              action("close", id);
              return;
            }
            const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
              : event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : -1;
            if (next < 0) return;
            event.preventDefault();
            const target = tabs[next]!.id;
            if (event.shiftKey) action("reorder", id, target);
            else { document.getElementById(target)?.focus(); action("select", target); }
          }}>{title}</button>
        <button className="icon-button chat-tab-close" aria-label={`Close ${title}`} title="Close" tabIndex={selected ? 0 : -1}
          onClick={() => action("close", id)}><XIcon size={13} /></button>
      </div>;
    })}
  </div>{menu.popup}</>;
});
