import { bridge, Events } from "../bridge-client";
import { useEffect, useRef, useState } from "react";
import type { HostStateSnapshot } from "../../shared/bridge";
import type { ScheduledTaskEditorRequest } from "../../shared/scheduledTasks";
import { ThreadList } from "./ThreadList";
import { WorktreeList } from "./WorktreeList";
import { WorktreeTree } from "./WorktreeTree";
import { WorkspaceList } from "./WorkspaceList";
import { sessionsTabName, sidebarTabs, type SidebarTab } from "../../shared/projectGroups";
import { AccountUsage } from "./AccountUsage";
import { ProviderSetupNotice } from "./ServerSetup";
import { MachineTaskList } from "./ScheduledTaskList";
import { ScheduledTaskEditor, taskDraft, type TaskDraft } from "./ScheduledTaskEditor";

export function SidebarView({ state, usageRequest, taskRequest, navigationRequest }: { readonly state: HostStateSnapshot; readonly usageRequest: { accountKey?: string } | null; readonly taskRequest: ScheduledTaskEditorRequest | null; readonly navigationRequest: number }) {
  const [chosen, setTab] = useState<SidebarTab>("sessions");
  // The tabs follow the window; a chosen one that is not there now comes back with it.
  const order = sidebarTabs(state.fork), tab = order.includes(chosen) ? chosen : "sessions", sessions = sessionsTabName(state);
  useEffect(() => bridge.on(Events.showTaskManager, () => { setEditing(null); setTab("tasks"); }), []);
  const [editing, setEditing] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, TaskDraft>>({});
  const latest = useRef(state); latest.current = state;
  const returnFocus = useRef<HTMLElement | null>(null); const tabs = useRef<HTMLDivElement>(null);
  const editKey = (request: ScheduledTaskEditorRequest) => JSON.stringify([state.environment?.environmentId, request.projectId, request.taskId ?? `new:${request.originThreadId ?? "project"}`]);
  useEffect(() => {
    if (!taskRequest) return;
    const draft = taskDraft(latest.current, taskRequest); if (!draft) return;
    const key = editKey(taskRequest);
    if (!editing) returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDrafts((previous) => previous[key] ? previous : { ...previous, [key]: draft }); setEditing(key);
  }, [taskRequest]);
  useEffect(() => { if (navigationRequest) { setEditing(null); setTab("sessions"); } }, [navigationRequest]);
  useEffect(() => { if (usageRequest) setEditing(null); }, [usageRequest]);
  const back = (discard: boolean) => {
    if (discard && editing) setDrafts((previous) => { const next = { ...previous }; delete next[editing]; return next; });
    setEditing(null);
    requestAnimationFrame(() => { const target = returnFocus.current; if (target?.isConnected && target !== document.body) target.focus(); else tabs.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus(); });
  };
  const draft = editing ? drafts[editing] : undefined;
  return <div className="sidebar-view">
    <div className="sidebar-front" style={{ display: draft ? "none" : "flex" }}>
      <AccountUsage state={state} request={usageRequest} />
      <ProviderSetupNotice state={state} />
      <div className="sidebar-tabs" ref={tabs} role="tablist" aria-label={state.fork ? order.map((name) => name === "sessions" ? sessions : name[0]!.toUpperCase() + name.slice(1)).join(", ") : "Session, worktree and task managers"} onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return; event.preventDefault();
        const index = order.indexOf(tab);
        const next = event.key === "Home" ? "sessions" : event.key === "End" ? "tasks" : order[(index + (event.key === "ArrowRight" ? 1 : order.length - 1)) % order.length]!; setTab(next);
        tabs.current?.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
      }}>
        <button role="tab" id="sessions-tab" data-tab="sessions" aria-controls="sessions-manager" aria-selected={tab === "sessions"} tabIndex={tab === "sessions" ? 0 : -1} title={sessions === "Projects" ? "Projects and their sessions" : "Sessions in this workspace's projects"} onClick={() => setTab("sessions")}>{sessions}</button>
        {order.includes("workspaces") ? <button role="tab" id="workspaces-tab" data-tab="workspaces" aria-controls="workspaces-manager" aria-selected={tab === "workspaces"} tabIndex={tab === "workspaces" ? 0 : -1} title="Projects that open together in one window" onClick={() => setTab("workspaces")}>Workspaces</button> : null}
        {order.includes("worktrees") ? <button role="tab" id="worktrees-tab" data-tab="worktrees" aria-controls="worktrees-manager" aria-selected={tab === "worktrees"} tabIndex={tab === "worktrees" ? 0 : -1} onClick={() => setTab("worktrees")}>Worktrees</button> : null}
        <button role="tab" id="tasks-tab" data-tab="tasks" aria-controls="tasks-manager" aria-selected={tab === "tasks"} tabIndex={tab === "tasks" ? 0 : -1} onClick={() => setTab("tasks")}>Scheduled <small>{state.scheduledTasks?.tasks.length ?? 0}</small></button>
      </div>
      <div id="sessions-manager" className="sidebar-manager" role="tabpanel" aria-labelledby="sessions-tab" style={{ display: tab === "sessions" ? "flex" : "none" }}><ThreadList state={state} /></div>
      {order.includes("workspaces") ? <div id="workspaces-manager" className="sidebar-manager" role="tabpanel" aria-labelledby="workspaces-tab" style={{ display: tab === "workspaces" ? "flex" : "none" }}><WorkspaceList workspaces={state.fork!.workspaces} /></div> : null}
      {order.includes("worktrees") ? <div id="worktrees-manager" className="sidebar-manager" role="tabpanel" aria-labelledby="worktrees-tab" style={{ display: tab === "worktrees" ? "flex" : "none" }}>{state.fork ? <WorktreeTree state={state} active={tab === "worktrees"} /> : <WorktreeList state={state} active={tab === "worktrees"} />}</div> : null}
      <div id="tasks-manager" className="sidebar-manager" role="tabpanel" aria-labelledby="tasks-tab" style={{ display: tab === "tasks" ? "flex" : "none" }}>
        <MachineTaskList state={state} />
      </div>
    </div>
    {draft && editing ? <ScheduledTaskEditor key={editing} state={state} draft={draft} returnLabel={tab === "sessions" ? sessions : "Scheduled"} onChange={(value) => setDrafts((previous) => ({ ...previous, [editing]: value }))} onReturn={back}
      onReload={() => { const value = taskDraft(state, { taskId: draft.id, projectId: draft.projectId }); if (value) setDrafts((previous) => ({ ...previous, [editing]: value })); }} /> : null}
  </div>;
}
