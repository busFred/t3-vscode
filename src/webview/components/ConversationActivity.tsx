import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon, CircleDotIcon, CircleIcon, CornerUpRightIcon, GripVerticalIcon, HourglassIcon, ListOrderedIcon, ListTodoIcon, PencilIcon, PlayIcon, TerminalIcon, UsersIcon, XIcon } from "lucide-react";
import { waitingSummary } from "../../shared/sessionTree";
import type { HostStateSnapshot } from "../../shared/bridge";
import { useActions } from "../actions";
import { HarmButton } from "../secondClick";
import { BackgroundWorkBar } from "./BackgroundWorkBar";
import { useDateTimeFormat } from "../timeFormat";
import { editableText, readableText } from "../../shared/pictureLabels";
import { keepsTypedKeys } from "../../shared/questionShortcuts";
import { sendQueuedNowKeys } from "../../shared/sendShortcut";

const isMac = navigator.userAgent.includes("Mac");
const sendNowKeys = sendQueuedNowKeys(isMac);

/** `sendHeadNow` receives Send now for the first queued message, so the composer's shortcut shares this list's guard. */
export function ConversationActivity({ state, sendHeadNow: composerSendHead, drafts }: { /** The list of saved messages, behind the queue. */ readonly drafts?: ReactNode; readonly state: HostStateSnapshot; readonly sendHeadNow?: MutableRefObject<((repeat: boolean) => void) | null> }) {
  const run = useActions(); const { dateTime } = useDateTimeFormat();
  const [editing, setEditing] = useState<{ id: string; text: string; restore: (edited: string) => string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(true);
  const [tasksOpen, setTasksOpen] = useState(false);
  const queue = state.queue; const tasks = state.tasks;
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  // T3 0.1.9 shows details for background work. The roster says what still holds the thread's
  // completion; the counts alone never said which command or monitor that was.
  // Rendered from partial snapshots too, so never assume the thread list is present.
  const thread = (state.threads ?? []).find((entry) => entry.id === state.activeThreadId);
  const background = thread?.backgroundWork;
  const backgroundItems = background?.items ?? [];
  // The roster carried on a snapshot is capped, so the badge must not contradict the summary's counts.
  const total = background ? background.subagents + background.monitors + background.commands + background.tasks : 0;
  const completed = tasks?.steps.filter((step) => step.status === "completed").length ?? 0;
  const current = tasks?.steps.find((step) => step.status === "running") ?? tasks?.steps.find((step) => step.status === "pending") ?? tasks?.steps.at(-1);
  const action = async (kind: string, id?: string, params?: object) => {
    setBusy(id ?? "queue");
    const ok = await run("queueAction", { threadId: state.activeThreadId, action: kind, ...(id ? { runId: id } : {}), ...params });
    setBusy(null); return ok;
  };
  // Outside text fields, Ctrl+Enter or Ctrl/Cmd+Shift+Enter is Send now for the first queued message (T3 Code
  // #49707); the composer resolves the same keys itself. A queued head keeps the chord even when it cannot send yet.
  const head = queue?.entries[0];
  const sendHeadNow = useRef<(event: KeyboardEvent) => void>(() => undefined);
  const sendHead = (repeat: boolean) => {
    if (!head || !queue || repeat || busy !== null || editing?.id === head.runId || !(queue.canSendNow || queue.canSteer)) return;
    void action(queue.canSendNow ? "start" : "steer", head.runId);
  };
  if (composerSendHead) composerSendHead.current = sendHead;
  sendHeadNow.current = (event) => {
    if (!head || !queue || event.defaultPrevented || event.key !== "Enter" || event.altKey || event.isComposing || keepsTypedKeys(event.target)) return;
    if (!(event.ctrlKey && !event.metaKey && !event.shiftKey) && !((event.ctrlKey || event.metaKey) && event.shiftKey)) return;
    event.preventDefault();
    sendHead(event.repeat);
  };
  const hasHead = !!head;
  useEffect(() => {
    if (!hasHead) return;
    const keys = (event: KeyboardEvent) => sendHeadNow.current(event);
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [hasHead]);
  if (!drafts && !queue?.entries.length && !tasks && !backgroundItems.length) return null;
  return <div className="conversation-activity">
    {state.fork && thread && backgroundItems.length ? <BackgroundWorkBar thread={thread} threads={state.threads} running={!!(thread.activeRunId || state.queue?.activeRunId || state.acknowledgedWorking)} /> : null}
    {queue?.entries.length ? <section className="queue-section">
      <button className="activity-summary" aria-label={`${queueOpen ? "Collapse" : "Expand"} queued messages`} aria-expanded={queueOpen} onClick={() => setQueueOpen(!queueOpen)}><ListOrderedIcon size={14} /><span>Queued{queue.held ? " · Paused" : queue.heldUntil ? ` · Waiting until ${dateTime(new Date(queue.heldUntil))}` : ""}</span><span className="activity-count">{queue.entries.length}</span><ChevronDownIcon size={13} className={queueOpen ? "expanded" : ""} /></button>
      {queue.held ? <button className="text-button queue-resume" disabled={busy !== null} onClick={() => { void action("resume"); }}><PlayIcon size={12} /> Resume queue</button> : null}
      {queueOpen ? <div className="queue-list" onDragOver={(event) => { if (dragging) event.preventDefault(); }} onDrop={(event) => { if (!dragging || event.target !== event.currentTarget) return; event.preventDefault(); void action("reorder", dragging, { beforeRunId: null }); setDragging(null); }}>
        {queue.entries.map((entry) => <div className={`queued-message${dragging === entry.runId ? " dragging" : ""}`} key={entry.runId} onDragOver={(event) => { if (dragging && dragging !== entry.runId) event.preventDefault(); }} onDrop={(event) => { if (!dragging || dragging === entry.runId) return; event.preventDefault(); event.stopPropagation(); void action("reorder", dragging, { beforeRunId: entry.runId }); setDragging(null); }}>
          <button className="queue-grip icon-button" title="Drag to reorder; use arrow keys to move" aria-label="Reorder queued message" disabled={!queue.canReorder || busy !== null} draggable={queue.canReorder && busy === null} onDragStart={(event) => { event.dataTransfer.setData("application/x-t3-queued-run", entry.runId); event.dataTransfer.effectAllowed = "move"; setDragging(entry.runId); }} onDragEnd={() => setDragging(null)} onKeyDown={(event) => {
            const index = queue.entries.indexOf(entry);
            if (event.key === "ArrowUp" && index > 0) { event.preventDefault(); void action("reorder", entry.runId, { beforeRunId: queue.entries[index - 1]!.runId }); }
            if (event.key === "ArrowDown" && index < queue.entries.length - 1) { event.preventDefault(); void action("reorder", entry.runId, { beforeRunId: queue.entries[index + 2]?.runId ?? null }); }
          }}><GripVerticalIcon size={13} /></button>
          {editing?.id === entry.runId ? <div className="queue-editor"><textarea aria-label="Edit queued message" value={editing.text} disabled={busy === entry.runId} onChange={(event) => setEditing({ ...editing, text: event.target.value })} /><div><button className="btn" onClick={() => setEditing(null)}>Cancel</button><button className="btn primary" disabled={busy !== null || !editing.text.trim()} onClick={() => { void action("edit", entry.runId, { text: editing.restore(editing.text) }).then((ok) => { if (ok) setEditing(null); }); }}>Save queued message</button></div></div>
            : <><span className="queued-preview" title={`${readableText(entry.text)}${entry.attachmentNames.length ? `\n${entry.attachmentNames.join(", ")}` : ""}`}>{entry.attachmentNames.length ? <small>{entry.attachmentNames.length} attachment{entry.attachmentNames.length > 1 ? "s" : ""} · </small> : null}{readableText(entry.text)}</span>
              <button className="icon-button" aria-label="Edit queued message" disabled={busy !== null} onClick={() => setEditing({ id: entry.runId, ...editableText(entry.text) })}><PencilIcon size={13} /></button>
              {queue.canSendNow || queue.canSteer ? <button className="queue-steer" aria-label="Send queued message now" title={`${queue.canSendNow ? "Start a turn with this message" : "Send into the current turn"}${entry === head ? " (Ctrl+Enter)" : ""}`} aria-keyshortcuts={entry === head ? `Control+Enter ${isMac ? "Meta" : "Control"}+Shift+Enter` : undefined} disabled={busy !== null} onClick={() => { void action(queue.canSendNow ? "start" : "steer", entry.runId); }}><CornerUpRightIcon size={13} /><span>Send now</span>{entry === head ? <span className="queue-keys" aria-hidden="true">{sendNowKeys.map((part) => <kbd key={part}>{part}</kbd>)}</span> : null}</button> : null}
              <HarmButton className="icon-button" target={entry.runId} hint="Still waiting. Click again to remove the message." aria-label="Cancel queued message" disabled={busy !== null} onConfirm={() => { void action("cancel", entry.runId); }}><XIcon size={13} /></HarmButton></>}
        </div>)}
      </div> : null}
    </section> : null}
    {drafts}
    {tasks && current ? <section className="tasks-section"><button className="activity-summary" aria-label={`${tasksOpen ? "Collapse" : "Expand"} to-do list: ${completed} of ${tasks.steps.length} complete`} aria-expanded={tasksOpen} onClick={() => setTasksOpen(!tasksOpen)}><ListTodoIcon size={14} /><span>To-do</span><strong title={current.text}>{current.text}</strong><span className="activity-count">{completed}/{tasks.steps.length}</span>{tasks.steps.length <= 10 ? <span className="task-segments" aria-hidden="true">{tasks.steps.map((step, index) => <i className={step.status} key={index} />)}</span> : null}<ChevronDownIcon size={13} className={tasksOpen ? "expanded" : ""} /></button>
      {tasksOpen ? <ol className="task-list">{tasks.steps.map((step, index) => <li key={index} className={step.status}>{step.status === "completed" ? <CheckIcon size={13} /> : step.status === "running" ? <CircleDotIcon size={13} /> : <CircleIcon size={13} />}<span>{step.text}</span><small>{step.status === "running" ? "Running" : step.status === "completed" ? "Completed" : "Pending"}</small></li>)}</ol> : null}
    </section> : null}
    {!state.fork && backgroundItems.length ? <section className="background-section"><button className="activity-summary" aria-label={`${backgroundOpen ? "Collapse" : "Expand"} background work: ${waitingSummary(background ? { backgroundWork: background } : {})}`} aria-expanded={backgroundOpen} onClick={() => setBackgroundOpen(!backgroundOpen)}><HourglassIcon size={14} /><span>Background</span><strong>{waitingSummary(background ? { backgroundWork: background } : {})}</strong><span className="activity-count" title={backgroundItems.length < total ? `Showing ${backgroundItems.length} of ${total}` : undefined}>{backgroundItems.length < total ? `${backgroundItems.length}/${total}` : total}</span><ChevronDownIcon size={13} className={backgroundOpen ? "expanded" : ""} /></button>
      {backgroundOpen ? <ul className="background-list">{backgroundItems.map((item, index) => <li key={index} className={item.kind}>{item.kind === "command" ? <TerminalIcon size={13} /> : item.kind === "subagent" ? <UsersIcon size={13} /> : <CircleDotIcon size={13} />}<span title={item.label}>{item.label}</span><small>{item.awaited ? "Awaited" : item.kind === "background_task" ? "Task" : item.kind}</small></li>)}</ul> : null}
    </section> : null}
  </div>;
}
