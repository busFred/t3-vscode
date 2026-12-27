import { useEffect, useState } from "react";
import { ChevronRightIcon, CircleDashedIcon, SquareTerminalIcon, TerminalIcon } from "lucide-react";
import type { ThreadSummary } from "../../shared/bridge";
import { subagentElapsed } from "../../shared/sessionTree";
import { useActions } from "../actions";
import { HarmButton } from "../secondClick";

/** What the conversation waits for, as a bar on the message box. A click anywhere opens the list, and only then Stop is there. */
export function BackgroundWorkBar({ thread, threads, running }: { readonly thread: ThreadSummary; readonly threads: ReadonlyArray<ThreadSummary>; /** The agent's own turn, which has the Stop beside Send. */ readonly running: boolean }) {
  const run = useActions(), [open, setOpen] = useState(false), [stopping, setStopping] = useState<string | null>(null), [now, setNow] = useState(Date.now);
  const work = thread.backgroundWork!, items = work.items ?? [], total = work.subagents + work.monitors + work.commands + work.tasks;
  const rows = items.map((item, index) => {
    const child = item.threadId ? threads.find(({ id }) => id === item.threadId) : undefined, request = child?.pendingRuntimeRequest;
    return { ...item, index, child, asks: request ? request.kind === "user_input" ? "Open question" : "Open approval" : undefined };
  }).sort((a, b) => Number(b.kind === "subagent") - Number(a.kind === "subagent") || Number(!!b.asks) - Number(!!a.asks));
  const elapsed = (child: ThreadSummary | undefined) => subagentElapsed(child?.workingStartedAt ?? null, new Date(now).toISOString());
  const timed = rows.some(({ child }) => child?.workingStartedAt);
  // The one clock of this bar.
  useEffect(() => {
    if (!timed) return;
    setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 1_000); return () => clearInterval(timer);
  }, [timed]);
  const helpersOnly = rows.every(({ kind }) => kind === "subagent"), one = total === 1, left = thread.status === "interrupted";
  const title = left && helpersOnly ? `${total} ${one ? "helper is" : "helpers are"} still running` : work.title ?? "Background work";
  const names = one && !(left && helpersOnly) ? "" : rows.map(({ label }) => label).join(", "), Icon = helpersOnly ? CircleDashedIcon : TerminalIcon;
  // Stop acts on all of these, so what was clicked for one list never stops another.
  const listed = JSON.stringify([thread.id, total, ...items.map(({ kind, label, threadId }) => [kind, label, threadId ?? ""].join("\n")).sort()]);
  const stop = async (id: string, method: "interrupt" | "stopSubagent", params: object) => { setStopping(id); await run(method, params); setStopping(null); };
  return <section className="background-bar" aria-label="Background work">
    <div className="background-bar-row"><button type="button" className="activity-summary" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRightIcon size={13} className={open ? "rotate-90" : ""} /><Icon size={14} /><strong title={title}>{title}</strong>{open || !names ? null : <span className="background-bar-names">{names}</span>}<time>{one ? elapsed(rows[0]?.child) : ""}</time></button>
      {open ? <HarmButton className="background-stop" target={listed} hint={`Still running. Click again to stop ${one ? "it" : "them"}.`} disabled={running || stopping !== null} title={running ? "The agent works itself. Its Stop is beside Send." : undefined}
        onConfirm={() => { void stop(thread.id, "interrupt", { threadId: thread.id, everything: true }); }}>{stopping === thread.id ? "Stopping…" : left ? one ? "Stop it too" : "Stop them too" : "Stop"}</HarmButton> : null}</div>
    {open ? <ul className="background-bar-list">{rows.map(({ index, kind, label, child, asks }) => <li key={index}>
      {child ? <><button type="button" className="background-open" title={`Open ${label}`} onClick={() => { void run("selectThread", { threadId: child.id }); }}><i className={asks ? "asks" : ""} aria-hidden="true" /><span>{label}</span>{asks ? <strong>{asks}</strong> : <time>{elapsed(child)}</time>}</button>
        {child.stopSubagent ? <HarmButton className="background-stop" target={child.id} aria-label={`Stop ${label}`} hint="Still running. Click again to stop it." disabled={stopping !== null} onConfirm={() => { void stop(child.id, "stopSubagent", child.stopSubagent!); }}>{stopping === child.id ? "Stopping…" : "Stop"}</HarmButton> : null}</>
        : <div className="background-open">{kind === "subagent" ? <i aria-hidden="true" /> : <SquareTerminalIcon size={13} />}<span className={kind === "command" ? "command" : ""} title={label}>{label}</span><small>{kind === "monitor" ? "Monitor" : kind === "command" ? "Command" : kind === "subagent" ? "Helper" : "Task"}</small></div>}
    </li>)}{items.length < total ? <li className="background-more">{total - items.length} more</li> : null}</ul> : null}
  </section>;
}
