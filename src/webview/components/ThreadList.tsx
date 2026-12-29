import { pullRequestLabel } from "../../shared/pullRequests";
import "./pullRequests.css";
import { GripVerticalIcon } from "lucide-react";
import { filterThreadListTags } from "../../shared/threadListTags";
import { compareSessions } from "../../shared/sessionSort";
import { UserIcon } from "lucide-react";
import { useDateTimeFormat } from "../timeFormat";
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { ArchiveIcon, CheckIcon, PlusIcon, SearchIcon, MessagesSquareIcon, PinIcon, XIcon, MessageCircleQuestionIcon, CircleDashedIcon, HourglassIcon, LoaderCircleIcon, ChevronRightIcon, CircleXIcon, CircleStopIcon, BotIcon, ArrowDownUpIcon, ServerIcon, WandSparklesIcon, AlarmClockIcon, CircleCheckIcon, TagIcon, FolderIcon, FolderOpenIcon, CopyMinusIcon } from "lucide-react";
import { snoozeWakeLabel } from "@t3tools/client-runtime/state/thread-settled";
import type { HostStateSnapshot, ThreadSearchMatch, ThreadSummary } from "../../shared/bridge";
import { searchThreads } from "../../shared/composerSuggestions";
import { useActions } from "../actions";
import { StopButton, type EndStop } from "../stops";
import { bridge, Events } from "../bridge-client";
import { useBridgeQuery } from "../useBridgeQuery";
import { ThreadActionsMenu } from "./ThreadActionsMenu";
import { ScheduledTaskRows } from "./ScheduledTaskList";
import { UpdateMark } from "./UpdatePage";
import { SessionTagMenu } from "./SessionTagMenu";
import { SessionSortMenu } from "./SessionSortMenu";
import { useSessionSort } from "../sessionSortPreference";
import { SESSION_SORTS } from "../../shared/sessionSort";
import { ProviderIcon } from "./ProviderIcon";
import { providerBrand } from "../../shared/usage";
import { withRemoteSubagents } from "../../shared/remoteSubagents";
import { activeOrder, askLabel, groupByProject, holdsThread, sessionInbox, sessionShelves, threadIsWorking as working, threadIsWaiting as waiting, waitingSummary, type ProjectSessions, type SessionSection, type SessionTreeNode, type WaitingSession } from "../../shared/sessionTree";
import { sessionActivityLabel } from "../../shared/sessionActivity";
import { groupsSessions, sessionsTabName, type ProjectGroup } from "../../shared/projectGroups";
import { useSavedSet } from "../savedSet";
import { useKeptOpen } from "../keptOpen";

function elapsedLabel(start: string | null | undefined, now: number): string {
  if (!start || !Number.isFinite(Date.parse(start))) return "";
  const seconds = Math.max(0, Math.floor((now - Date.parse(start)) / 1000));
  return seconds < 60 ? "<1m" : seconds < 3600 ? `${Math.floor(seconds / 60)}m` : `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
}

/** The list gets shorter by what a click closes and could scroll away under the mouse, so it keeps its height until the mouse leaves the row. */
function keepUnderPointer(event: MouseEvent<HTMLElement>): void {
  const list = event.currentTarget.closest<HTMLElement>(".thread-sections > *"), row = event.currentTarget.closest(".project-row");
  if (!list || !row || !event.detail) return;
  list.style.minHeight = `${list.offsetHeight}px`;
  row.addEventListener("pointerleave", () => list.style.removeProperty("min-height"), { once: true });
}

/** A project above its sessions, as low as VS Code's own tree rows. */
const ProjectRow = memo(function ProjectRow({ group, count, open, buttons, folderButton, sessionsOpen, onToggle, onCollapse, run }: {
  readonly group: ProjectGroup; readonly count: number; readonly open: boolean; readonly buttons: boolean; readonly folderButton: boolean; readonly sessionsOpen: boolean; readonly onToggle: () => void; readonly onCollapse: () => void; readonly run: ReturnType<typeof useActions>;
}) {
  return <div className="tree-row project-row">
    <button type="button" className="tree-row-label" aria-expanded={open} aria-label={`${group.title}, ${count} ${count === 1 ? "session" : "sessions"}`} title={[group.title, group.note, group.folder].filter(Boolean).join("\n")} onClick={onToggle}>
      <ChevronRightIcon size={14} className={open ? "rotate-90" : ""} /><FolderIcon size={14} /><strong>{group.title}</strong>{group.note ? <small>{group.note}</small> : null}<small>{count}</small></button>
    {sessionsOpen ? <button type="button" className="icon-button project-collapse" aria-label={`Collapse sessions of ${group.title}`} title="Collapse sessions" onClick={(event) => { keepUnderPointer(event); onCollapse(); }}><CopyMinusIcon size={13} /></button> : null}
    {buttons && folderButton && group.folder ? <button type="button" className="icon-button" aria-label={`Open the folder of ${group.title}`} title="Open folder" onClick={() => { void run("openProjectFolder", { groupId: group.id }); }}><FolderOpenIcon size={14} /></button> : null}
    {buttons && (group.newChatIn || group.noProject) ? <button type="button" className="icon-button" aria-label={`New chat in ${group.title}`} title="New chat" onClick={() => { void run("newChatTab", group.noProject ? { noProject: true } : { projectId: group.newChatIn }); }}><PlusIcon size={14} /></button> : null}
  </div>;
});

export function ThreadList({ state, onSelect, compact = false }: {
  readonly state: HostStateSnapshot;
  readonly onSelect?: (threadId: string) => void;
  readonly compact?: boolean;
}) {
  const [sort, setSort] = useSessionSort();
  const [sortOpen, setSortOpen] = useState(false);
  const sortAnchor = useRef<HTMLButtonElement>(null);
  const closeSort = useCallback(() => setSortOpen(false), []);
  const [tagFilter, setTagFilter] = useState<ReadonlySet<string>>(new Set());
  const [tagOpen, setTagOpen] = useState(false);
  const tagAnchor = useRef<HTMLButtonElement>(null);
  const closeTags = useCallback(() => setTagOpen(false), []);
  const tags = [...new Set(state.threads.flatMap(thread => thread.tags ?? []))].sort();
  // A tag removed from every thread leaves the filter, so it cannot hide the whole list with no row to uncheck.
  useEffect(() => { if ([...tagFilter].some(tag => !tags.includes(tag))) setTagFilter(new Set([...tagFilter].filter(tag => tags.includes(tag)))); }, [tags.join("\n"), tagFilter]);
  const hiddenEnvironments = [...new Map(state.threads.filter(thread => thread.hiddenThreadTags?.length).map(thread => [thread.environmentId ?? "local", thread])).values()];
  const tagLabel = tagFilter.size ? `Filter by tag: ${[...tagFilter].sort().join(", ")}` : "Filter by tag";
  /** The grouped, low list of fork features; the history picker keeps its own. */
  const fork = compact ? undefined : state.fork, groups = groupsSessions(fork) ? fork!.groups : undefined;
  const [closedProjects, toggleProject, closeProjects] = useSavedSet("closedProjects");
  const [dropPin, setDropPin] = useState<{ readonly id: string; readonly after: boolean } | null>(null);
  const [draggingPin, setDraggingPin] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [stopping, setStopping] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const { kept, isOpen, turn, close } = useKeptOpen(state.threads);
  const [settledOpen, setSettledOpen] = useState(false), [snoozedOpen, setSnoozedOpen] = useState(false);
  const run = useActions();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [menu, setMenu] = useState<{ threadId: string; x: number; y: number } | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);
  const menuThread = state.threads.find((thread) => thread.id === menu?.threadId);
  const query = search.trim();
  const hits = useBridgeQuery<ReadonlyArray<ThreadSearchMatch>>("searchThreads", { query }, query.length >= 2 ? `${state.environment?.environmentId}:${state.archiveLoaded}:${state.workspaceRoots.join("\0")}:${query}` : null);
  const sessionThreads = useMemo(() => filterThreadListTags(withRemoteSubagents(state.threads), tagFilter), [state.threads, tagFilter]);
  const reorderPin = async (threadId: string, beforeThreadId: string | null) => {
    if (pinBusy) return;
    setPinBusy(true); await run("reorderPins", { threadId, beforeThreadId }); setPinBusy(false); setDraggingPin(null); setDropPin(null);
  };
  const stopAgent = async (id: string, end: EndStop) => {
    if (stopping) return;
    setStopping(id); await end(); setStopping(null);
  };
  const matching = useMemo(() => searchThreads(sessionThreads, query, new Set(hits.data?.map((hit) => hit.threadId))), [sessionThreads, query, hits.data]);
  // The history picker keeps its flat list; without fork features both give the same shelves.
  const { needsYou, sections, active, snoozed, settled, archived } = useMemo(() => compact ? { ...sessionShelves(sessionThreads, matching, sort), needsYou: NO_WAITING, sections: NO_SECTIONS } : sessionInbox(sessionThreads, matching, sort, !!query), [sessionThreads, matching, sort, compact, !!query]);
  const order = useMemo(() => activeOrder({ needsYou, active }, groups), [needsYou, active, groups]);
  // The projects inside the shelves close too; the shelves themselves and what is chosen inside a session stay as they are.
  const collapseAll = useRef(() => {}); collapseAll.current = () => {
    if (!fork) return;
    if (groups) closeProjects(Object.entries({ active: order.rest, snoozed, settled, archive: archived }).flatMap(([section, nodes]) => groupByProject(nodes, groups).map(({ group }) => `${section}:${group.id}`)));
    close(sessionThreads.filter(thread => isOpen(thread.id)).map(thread => thread.id));
  };
  useEffect(() => compact ? undefined : bridge.on(Events.collapseSessions, () => collapseAll.current()), [compact]);
  const projectNames = useMemo(() => new Map(groups?.flatMap(group => group.projectIds.map(id => [id, group.title] as const))), [groups]);
  // Rows that stand on top because they wait, or in a section have no place among the pins.
  const placedIds = useMemo(() => new Set([...needsYou.map(({ node }) => node), ...[...sections.values()].flatMap(list => list.flatMap(({ open, settled }) => [...open, ...settled]))].map(node => node.thread.id)), [needsYou, sections]);
  const pins = sessionThreads.filter(thread => thread.pinned && !placedIds.has(thread.id) && thread.relationshipToParent !== "side-chat" && !thread.archived && !thread.readOnlyHint).sort((a, b) => compareSessions(a, b, sort));
  if (draggingPin !== null && placedIds.has(draggingPin)) setDraggingPin(null);
  // Remote tasks have no local child shell; expanded parents must load their roster to discover them.
  const watchedKey = useMemo(() => {
    const parents = new Set(state.threads.filter(thread => !thread.readOnlyHint).map(thread => thread.id));
    // The choice is kept for long, so a session in a closed shelf is not followed. The ones turned last come first.
    const shut = new Set([...settledOpen ? [] : settled, ...snoozedOpen ? [] : snoozed, ...archiveOpen ? [] : archived].map(node => node.thread.id));
    return Object.keys(kept).filter((id) => kept[id]!.rows[""] && parents.has(id) && !shut.has(id)).slice(-50).join("\n");
  }, [kept, settled, snoozed, archived, settledOpen, snoozedOpen, archiveOpen, state.threads]);
  const watchedSent = useRef<string | null>(null);
  useEffect(() => {
    if (watchedSent.current === watchedKey) return;
    watchedSent.current = watchedKey;
    void run("watchSessions", { threadIds: watchedKey ? watchedKey.split("\n") : [] });
  }, [watchedKey, run]);
  // The chat tab's history popover unmounts when closed; its watched sessions must not stay subscribed.
  useEffect(() => () => { watchedSent.current = null; void run("watchSessions", { threadIds: [] }); }, [run]);
  const matchesById = useMemo(() => new Map<string, ThreadSearchMatch>(hits.data?.map(hit => [hit.threadId, hit])), [hits.data]);
  const brandsById = useMemo(() => new Map<string, ReturnType<typeof providerBrand>>(state.providers.map(provider => [provider.instanceId, providerBrand(provider.driver, provider.displayName)])), [state.providers]);
  const tasksByThread = useMemo(() => {
    const groups = new Map<string, NonNullable<HostStateSnapshot["scheduledTasks"]>["tasks"][number][]>();
    for (const task of state.scheduledTasks?.tasks ?? []) { const key = JSON.stringify([task.originThreadId, task.projectId]); const group = groups.get(key) ?? []; group.push(task); groups.set(key, group); }
    return groups;
  }, [state.scheduledTasks?.tasks]);
  const selectRef = useRef(onSelect); selectRef.current = onSelect;
  const openThread = useCallback((threadId: string, preview: boolean) => { if (selectRef.current) selectRef.current(threadId); else void run("openSessionTab", { threadId, preview }); }, [run]);
  const movePin = (index: number, step: -1 | 1) => {
    const node = order.pinned[index], to = step < 0 ? order.pinned[index - 1] : order.pinned[index + 1];
    if (node && to) void reorderPin(node.thread.id, step < 0 ? to.thread.id : order.pinned[index + 2]?.thread.id ?? null);
  };
  /** A pinned row has no grip: press it and drag, or use Alt with the arrow keys. */
  const pinHandlers = (node: SessionTreeNode) => {
    const index = order.pinned.indexOf(node), id = node.thread.id;
    const half = (event: DragEvent<HTMLElement>) => { const box = event.currentTarget.getBoundingClientRect(); return event.clientY > box.top + box.height / 2; };
    return { draggable: !pinBusy,
      onDragStart: (event: DragEvent<HTMLElement>) => { event.dataTransfer.setData("application/x-t3-pinned-thread", id); event.dataTransfer.effectAllowed = "move"; setDraggingPin(id); },
      onDragEnd: () => { setDraggingPin(null); setDropPin(null); },
      onDragOver: (event: DragEvent<HTMLElement>) => { if (!draggingPin || draggingPin === id) return; event.preventDefault(); const after = half(event); if (dropPin?.id !== id || dropPin.after !== after) setDropPin({ id, after }); },
      onDragLeave: (event: DragEvent<HTMLElement>) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropPin(null); },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!draggingPin || draggingPin === id) return;
        event.preventDefault();
        const next = order.pinned.filter(entry => entry.thread.id !== draggingPin), at = next.indexOf(node) + (half(event) ? 1 : 0);
        void reorderPin(draggingPin, next[at]?.thread.id ?? null);
      },
      onKeyDown: (event: React.KeyboardEvent) => {
        if (!event.altKey || event.ctrlKey || event.metaKey || event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault(); movePin(index, event.key === "ArrowUp" ? -1 : 1);
      } };
  };
  const treeRow = (node: SessionTreeNode, section: string, depth = 0, asks?: string, place?: "waiting" | "pinned" | "project"): ReactNode => {
    const named = depth === 0 ? sections.get(node.thread.id) : undefined;
    // Hits inside are shown without touching what the user chose. Below a session everything passes the tag filter with it.
    const found = query ? !!named || node.children.length > 0 : tagFilter.size > 0 && !!named, id = node.thread.id;
    const open = found || isOpen(id), holdsActive = !open && holdsThread(node, state.activeThreadId, depth === 0 ? sections : undefined);
    const pinned = node.thread.pinned && !placedIds.has(node.thread.id);
    const tasks = tasksByThread.get(JSON.stringify([node.thread.id, node.thread.projectId])) ?? EMPTY_TASKS;
    const group = (name: string, count: number, children: ReactNode, nested = false, defaultOpen = true, scope = "") => {
      const row = `${scope}:${name}`, shown = found && (scope.startsWith("section") || !!query && count > 0), isShown = shown || isOpen(id, row, defaultOpen);
      // Not `onToggle`: it also reports what a search opened.
      return <details className={`session-task-group${nested ? " nested" : ""}`} open={isShown}><summary onClick={(event) => { event.preventDefault(); if (!shown) turn(id, row, !isShown); }}>{name}<small>{count}</small></summary>{children}</details>;
    };
    const sideChats = node.children.filter(child => child.thread.relationshipToParent === "side-chat");
    const subagents = node.children.filter(child => child.thread.relationshipToParent !== "side-chat");
    const isRunning = (child: SessionTreeNode) => working(child.thread) || waiting(child.thread) || !!child.thread.pendingRuntimeRequest;
    const childRows = (name: string, children: SessionTreeNode[]) => {
      const running = children.filter(isRunning), past = children.filter(child => !isRunning(child));
      const rows = (entries: SessionTreeNode[]) => <div className="session-tree-children">{entries.map(child => treeRow(child, section, depth + 1))}</div>;
      return <div className="session-tree-children" aria-label={`${name} of ${node.thread.title || "Untitled"}`}>
        {running.length && past.length ? <>{group("Running", running.length, rows(running), true, true, name)}{group("Past", past.length, rows(past), true, false, name)}</>
          : children.length ? children.map(child => treeRow(child, section, depth + 1)) : <p className="empty-list">No subagents.</p>}
      </div>;
    };
    const sectionRows = ({ name, open, settled }: SessionSection) => <div className="session-tree-children" aria-label={`${name} of ${node.thread.title || "Untitled"}`}>
      {open.map(member => treeRow(member, section, depth + 1, askLabel(member)))}
      {settled.length ? group("Settled", settled.length, <div className="session-tree-children">{settled.map(member => treeRow(member, section, depth + 1))}</div>, true, false, `section:${name}`) : null}
    </div>;
    const updates = state.updates?.[id] ?? EMPTY_UPDATES, openPages = updates.filter(row => !row.isSettled), settledPages = updates.filter(row => row.isSettled);
    const updateRows = (rows: typeof updates) => <div className="session-tree-children">{rows.map(row => <button key={row.id} type="button" className="update-row" data-marked={row.mark ? "" : undefined} onClick={() => { void run("openUpdatePage", { threadId: id, pageId: row.id }); }}><span>{row.name}</span>{row.mark ? <UpdateMark mark={row.mark} /> : null}</button>)}</div>;
    const onTop = place === "waiting" || place === "pinned";
    return <div className={place ? `session-tree-node ${place}` : "session-tree-node"} key={node.thread.id} data-session-depth={depth}>
      <div className={`session-tree-row${dropPin?.id === node.thread.id ? ` drop-${dropPin.after ? "after" : "before"}` : ""}${holdsActive ? " holds-active" : ""}`} {...(place === "pinned" ? pinHandlers(node) : fork ? {} : { onDragOver: (event: DragEvent) => { if (draggingPin && pinned && draggingPin !== node.thread.id) event.preventDefault(); }, onDrop: (event: DragEvent) => { if (!draggingPin || !pinned || draggingPin === node.thread.id) return; event.preventDefault(); event.stopPropagation(); void reorderPin(draggingPin, node.thread.id); } })}>
        {!compact && !fork && pinned && node.thread.relationshipToParent !== "side-chat" && !node.thread.archived && !node.thread.readOnlyHint ? <button className="icon-button pin-grip" aria-label={`Reorder pinned thread ${node.thread.title}`} title="Drag to reorder; use arrow keys to move" disabled={pinBusy} draggable={!pinBusy} onDragStart={(event) => { event.dataTransfer.setData("application/x-t3-pinned-thread", node.thread.id); event.dataTransfer.effectAllowed = "move"; setDraggingPin(node.thread.id); }} onDragEnd={() => setDraggingPin(null)} onKeyDown={(event) => {
          const index = pins.findIndex(thread => thread.id === node.thread.id);
          if (event.key === "ArrowUp" && index > 0) { event.preventDefault(); void reorderPin(node.thread.id, pins[index - 1]!.id); }
          if (event.key === "ArrowDown" && index < pins.length - 1) { event.preventDefault(); void reorderPin(node.thread.id, pins[index + 2]?.id ?? null); }
        }}><GripVerticalIcon size={12} /></button> : null}{!compact || node.children.length || !state.archiveLoaded ? <button className="session-tree-toggle icon-button" aria-label={`${open ? "Collapse" : "Expand"} ${compact && !sideChats.length ? "subagents" : "session"} of ${node.thread.title || "Untitled"}`} aria-expanded={open} onClick={() => { if (found) return; if (!open && !state.archiveLoaded) void run("loadArchive"); turn(id, "", !open); }}><ChevronRightIcon size={12} className={open ? "rotate-90" : ""} /></button> : <span className="session-tree-spacer" />}<ThreadRow thread={node.thread} match={matchesById.get(node.thread.id)} brand={brandsById.get(node.thread.modelSelection.instanceId) ?? FALLBACK_BRAND} asks={asks} low={!!fork} movable={place === "pinned"} project={onTop && groups ? projectNames.get(node.thread.projectId) : undefined} selected={node.thread.id === state.activeThreadId} holdsActive={holdsActive} compact={compact} now={now} selectionOnly={!!onSelect} openThread={openThread} setMenu={setMenu} />{!compact && node.thread.stopSubagent ? <StopButton className="icon-button subagent-stop" stop={node.thread.stopSubagent} hint="Still running. Click again to stop it." aria-label={`Stop subagent ${node.thread.title}`} title="Stop subagent" disabled={stopping !== null} onStop={(end) => { void stopAgent(node.thread.id, end); }}><CircleStopIcon size={13} /></StopButton> : null}</div>
      {open ? compact ? node.children.length ? <div className="session-tree-children" aria-label={`${sideChats.length ? "Related chats" : "Subagents"} of ${node.thread.title || "Untitled"}`}>{node.children.map((child) => treeRow(child, section, depth + 1))}</div> : null
        : <div className="session-expanded-groups">{updates.length ? group("Updates", openPages.length, <>{updateRows(openPages)}{settledPages.length ? group("Settled", settledPages.length, updateRows(settledPages), true, false, "updates") : null}</>, false, !named) : null}{named?.map(entry => <Fragment key={entry.name}>{group(entry.name, entry.open.length, sectionRows(entry), false, true, "section")}</Fragment>)}{sideChats.length ? group("Side chats", sideChats.length, childRows("Side chats", sideChats), false, !named) : null}{group("Subagents", subagents.length, childRows("Subagents", subagents), false, !named)}{group("Scheduled tasks", tasks.length, <ScheduledTaskRows state={state} tasks={tasks} />, false, !named)}</div> : null}
    </div>;
  };
  const projectSessions = (projects: ReadonlyArray<ProjectSessions>, section: string): ReactNode[] => projects.flatMap(({ group, nodes }) => {
    const key = `${section}:${group.id}`, open = !!query || !closedProjects.has(key);
    return [<ProjectRow key={`project:${group.id}`} group={group} count={nodes.length} open={open} buttons={section === "active"} folderButton={fork?.window === "none"} sessionsOpen={!query && open && nodes.some(node => isOpen(node.thread.id))} onCollapse={() => close(nodes.map(node => node.thread.id))} onToggle={() => toggleProject(key)} run={run} />,
      ...(open ? nodes.map(node => treeRow(node, section, 0, undefined, "project")) : [])];
  });
  const shelf = (nodes: SessionTreeNode[], section: string) => groups ? projectSessions(groupByProject(nodes, groups), section) : nodes.map(node => treeRow(node, section));
  const pinIndex = fork && menu ? order.pinned.findIndex(node => node.thread.id === menu.threadId) : -1;
  return <aside className={compact ? "compact-history" : `projects-sidebar dedicated-sessions${fork ? " low-rows" : ""}`} aria-label={compact ? "Conversation history" : sessionsTabName(state)}>
    {compact ? <div className="history-heading"><strong>History</strong><span>Current workspace</span></div> : null}
    <div className="sidebar-search-row"><label className="thread-search thread-search-with-clear"><SearchIcon size={14} /><input placeholder="Search conversations…" aria-label="Search threads" value={search} onChange={(event) => setSearch(event.target.value)} /><button className="icon-button thread-search-clear" aria-label="Clear search" disabled={!search} style={{ visibility: search ? "visible" : "hidden" }} onClick={() => setSearch("")}><XIcon size={13} /></button></label>
      {fork ? <button className="icon-button sidebar-search-add" aria-label="Collapse all" title="Collapse all" disabled={!!query} onClick={() => collapseAll.current()}><CopyMinusIcon size={15} /></button> : null}
      {compact ? null : <button ref={tagAnchor} className="icon-button sidebar-search-add" aria-label={tagLabel} title={tagLabel} aria-pressed={tagFilter.size > 0} aria-haspopup="menu" aria-expanded={tagOpen} onClick={() => { setTagOpen(!tagOpen); setSortOpen(false); setMenu(null); }}><TagIcon size={15} /></button>}
      {compact ? null : <button ref={sortAnchor} className="icon-button sidebar-search-add" aria-label="Sort sessions" aria-haspopup="menu" aria-expanded={sortOpen} title={`Sort sessions: ${SESSION_SORTS.find(option => option.value === sort)!.label} (date uses last activity)`} onClick={() => { setSortOpen(!sortOpen); setTagOpen(false); setMenu(null); }}><ArrowDownUpIcon size={15} /></button>}
      {/* Each tab renders its own +, so the name follows the visible list instead of a shared button mutating behind it. */}
      {compact ? null : <button className="icon-button sidebar-search-add" aria-label="New thread" title="New chat" onClick={() => { void run("newChatTab"); }}><PlusIcon size={15} /></button>}</div>
    {hits.pending ? <p className="search-status" role="status">Searching messages…</p> : hits.error ? <p className="search-status turn-error" role="status">{hits.error}</p> : null}
    <div className="thread-sections"><nav className="session-list" aria-label="Active conversations">
      {/* One keyed list, so a session that starts or stops waiting moves without losing the focus. */}
      {fork ? [...order.waiting.map(({ node, asks }) => treeRow(node, "active", 0, asks, "waiting")), ...order.pinned.map(node => treeRow(node, "active", 0, undefined, "pinned")),
        ...(order.projects ? projectSessions(order.projects, "active") : order.rest.map(node => treeRow(node, "active")))] : active.map((node) => treeRow(node, "active"))}
      {draggingPin && !fork ? <div className="pin-drop-end" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void reorderPin(draggingPin, null); }}>Move pinned thread to end</div> : null}
      {query && !active.length && !settled.length && !archived.length && !hits.pending && !hits.error ? <p className="empty-list">No matching threads.</p> : null}
      {!query && !active.length && !needsYou.length ? <p className="empty-list">No active conversations in this workspace.</p> : null}
    </nav>
    <div className="history-shelves">
      {snoozed.length ? <details className="history-shelf" open={!!query || snoozedOpen} onToggle={(event) => { if (!query) setSnoozedOpen(event.currentTarget.open); }}><summary><AlarmClockIcon size={13} /><span>Snoozed</span><span className="shelf-count">{snoozed.length}</span></summary><div>{shelf(snoozed, "snoozed")}</div></details> : null}
      <details className="history-shelf" open={query ? settled.length > 0 : settledOpen} onToggle={(event) => { if (!query) setSettledOpen(event.currentTarget.open); }}><summary><CheckIcon size={13} /><span>Settled</span><span className="shelf-count">{settled.length}</span></summary><div>{shelf(settled, "settled")}{!settled.length ? <p className="empty-list">No settled threads.</p> : null}</div></details>
      <details className="history-shelf" open={archiveOpen} onToggle={(event) => { const open = event.currentTarget.open; setArchiveOpen(open); if (open && !state.archiveLoaded) void run("loadArchive"); }}><summary><ArchiveIcon size={13} /><span>Archive</span><span className="shelf-count">{state.archiveLoading ? <LoaderCircleIcon size={12} className="animate-spin" aria-label="Loading archive" /> : state.archiveLoaded ? archived.length : null}</span></summary><div>{state.archiveError ? <p className="empty-list" role="status">Could not load archive. <button className="text-button" onClick={() => { void run("loadArchive"); }}>Retry</button></p> : null}{shelf(archived, "archive")}{state.archiveLoaded && !state.archiveLoading && !state.archiveError && !archived.length ? <p className="empty-list">No archived threads.</p> : null}</div></details>
    </div></div>
    {compact ? <div className="history-picker-hint">Switch this tab · drafts stay with each conversation</div> : null}
    {tagOpen && tagAnchor.current ? <SessionTagMenu anchor={tagAnchor.current} tags={tags} selected={tagFilter} onChange={setTagFilter} environments={hiddenEnvironments} onToggle={threadId => { void run("threadAction", { threadId, action: "toggle-tag-hiding" }); }} onClose={closeTags} /> : null}
    {sortOpen && sortAnchor.current ? <SessionSortMenu anchor={sortAnchor.current} value={sort} onChange={setSort} onClose={closeSort} /> : null}
    {menu && menuThread ? <ThreadActionsMenu thread={menuThread} workspaceRoot={state.projects.find((project) => project.id === menuThread.projectId)?.workspaceRoot} position={menu} onClose={closeMenu} {...(pinIndex >= 0 ? { pinMoves: { up: pinIndex > 0, down: pinIndex < order.pinned.length - 1 }, onMovePin: (step: -1 | 1) => movePin(pinIndex, step) } : {})} /> : null}
  </aside>;
}

const FALLBACK_BRAND = providerBrand("");
const NO_WAITING: WaitingSession[] = [];
const NO_SECTIONS: ReadonlyMap<string, ReadonlyArray<SessionSection>> = new Map();
const EMPTY_UPDATES: NonNullable<HostStateSnapshot["updates"]>[string] = [];
const EMPTY_TASKS: NonNullable<HostStateSnapshot["scheduledTasks"]>["tasks"] = [];
const ThreadRow = memo(function ThreadRow({ thread, asks, low, movable, project, match, brand, selected, holdsActive, compact, now, selectionOnly, openThread, setMenu }: {
  thread: ThreadSummary; asks: string | undefined;
  /** Two lines at most, with the tags in the second. */
  low: boolean; movable: boolean;
  /** Named in the second line where the row stands outside its project. */
  project: string | undefined; match: ThreadSearchMatch | undefined; brand: ReturnType<typeof providerBrand>; selected: boolean; /** The chat shown is inside, and the session is closed. */ holdsActive: boolean; compact: boolean; now: number; selectionOnly: boolean;
  openThread: (threadId: string, preview: boolean) => void;
  setMenu: (menu: { threadId: string; x: number; y: number }) => void;
}) {
  const { dateTime } = useDateTimeFormat();
  const activity = sessionActivityLabel(thread.lastActiveAt, now, dateTime);
  const exactActivity = activity ? dateTime(new Date(thread.lastActiveAt!)) : "";
  const isWorking = working(thread);
  const isWaiting = !isWorking && waiting(thread);
  const elapsedStart = thread.backgroundWork?.startedAt ?? thread.workingStartedAt;
  const subagents = thread.runningSubagentCount ?? 0;
  const subagentsLabel = subagents > 0 ? `${subagents} subagent${subagents === 1 ? "" : "s"} running` : undefined;
  // What needs the person, most urgent first; a coloured dot marks it beside the title.
  const sideChatAttention = thread.sideChatAttention ? `Side chat needs ${thread.sideChatAttention}` : asks;
  const ownAttention = thread.pendingRuntimeRequest ? thread.pendingRuntimeRequest.kind === "user_input" ? "Input needed" : "Approval needed" : undefined;
  const attention = ownAttention || sideChatAttention ? "input" : isWorking || isWaiting ? null : thread.unseen === "failed" ? "failed" : thread.woke ? "woke" : thread.unseen === "done" ? "done" : null;
  const attentionLabel = { input: "Input needed", failed: "Unread: failed", woke: "Unread: woke from snooze", done: "Unread: finished" };
  const statusDescription = ownAttention ?? sideChatAttention ?? (isWorking ? "Working" : isWaiting ? waitingSummary(thread)
    : thread.subagentOutcome === "failed" ? "Subagent failed" : thread.subagentOutcome === "stopped" ? "Subagent stopped"
    : attention ? attentionLabel[attention] : undefined);
  const description = [project, statusDescription, subagentsLabel, holdsActive ? "The open chat is inside" : undefined].filter(Boolean).join(" · ") || undefined;
  return <button key={thread.id} data-thread-id={thread.id} disabled={!!thread.readOnlyHint} title={thread.readOnlyHint} className={`thread${selected ? " active" : ""}`} onClick={(event) => { openThread(thread.id, event.detail < 2); }} onDoubleClick={selectionOnly ? undefined : () => openThread(thread.id, false)} onContextMenu={compact || thread.readOnlyHint ? undefined : (event) => { event.preventDefault(); setMenu({ threadId: thread.id, x: event.clientX, y: event.clientY }); }} onKeyDown={(event) => {
    if (!compact && !thread.readOnlyHint && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) { event.preventDefault(); const box = event.currentTarget.getBoundingClientRect(); setMenu({ threadId: thread.id, x: box.left + 16, y: box.bottom }); }
  }} aria-label={thread.title || "Untitled"} aria-description={description} aria-current={selected ? "page" : undefined} aria-keyshortcuts={movable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}>
    <span className="thread-title-line">{thread.guestShare ? <span title="Shared with guest" aria-label="Shared with guest"><UserIcon size={12} /></span> : null}{thread.pendingGuestMessageCount ? <span className="guest-message-badge" title="Guest messages waiting" aria-label={`${thread.pendingGuestMessageCount} guest messages waiting`}>{thread.pendingGuestMessageCount}</span> : null}{attention ? <span className={`thread-dot ${attention}`} aria-hidden="true" /> : null}<span className="thread-title" title={thread.title || "Untitled"}>{thread.title || "Untitled"}</span>{thread.titleRegenerating ? <span className="thread-retitling" title="Generating a new title…" aria-label="Generating a new title"><WandSparklesIcon size={12} /></span> : null}</span>{!low && thread.tags?.length ? <span className="thread-tags">{thread.tags.map(tag => <small className="thread-tag" key={tag}>{tag}</small>)}</span> : null}
    {!low && thread.readOnlyHint ? <small className="subtle">Machine not paired · read-only · {thread.status}</small> : null}<span className="thread-meta">{thread.pendingRuntimeRequest ? <span className="thread-input" title={thread.pendingRuntimeRequest.kind === "user_input" ? "Input needed" : "Approval needed"} aria-label={ownAttention}><MessageCircleQuestionIcon size={13} /><span>{thread.pendingRuntimeRequest.kind === "user_input" ? "Input" : "Approval"}</span></span> : sideChatAttention ? <span className="thread-input" title={sideChatAttention}><MessagesSquareIcon size={13} /><span>{sideChatAttention}</span></span> : isWorking ? <span className="thread-working" aria-label="Working"><CircleDashedIcon size={13} /><span>Working</span><time title={thread.workingStartedAt ?? undefined}>{elapsedLabel(thread.workingStartedAt, now)}</time></span> : isWaiting ? <span className="thread-waiting" title={waitingSummary(thread)} aria-label={waitingSummary(thread)}><HourglassIcon size={13} /><span>Waiting</span><time title={elapsedStart ?? undefined}>{elapsedLabel(elapsedStart, now)}</time></span> : thread.subagentOutcome === "failed" ? <span className="thread-outcome failed" title="Subagent failed" aria-label="Subagent failed"><CircleXIcon size={13} /><span>Failed</span></span> : thread.subagentOutcome === "stopped" ? <span className="thread-outcome stopped" title="Subagent stopped" aria-label="Subagent stopped"><CircleStopIcon size={13} /><span>Stopped</span></span>
      : attention === "failed" ? <span className="thread-outcome failed" title="Failed since you last looked"><CircleXIcon size={13} /><span>Failed</span></span>
      : attention === "woke" ? <span className="thread-outcome woke" title="Woke from snooze"><AlarmClockIcon size={13} /><span>Woke</span></span>
      : attention === "done" ? <span className="thread-outcome done" title="Finished since you last looked"><CircleCheckIcon size={13} /><span>Done</span></span>
      : thread.snoozedUntil ? <span className="thread-snoozed" title={`Snoozed until ${dateTime(new Date(thread.snoozedUntil))}`}><AlarmClockIcon size={13} /><span>wakes in {snoozeWakeLabel(thread.snoozedUntil, { now: new Date(Math.max(now, Date.now())).toISOString() })}</span></span> : null}{pullRequestLabel(thread) ? <span className="thread-pr" title={pullRequestLabel(thread) ?? undefined}>{pullRequestLabel(thread)}</span> : null}{thread.environmentLabel ? <span className="thread-machine" title={`Runs on ${thread.environmentLabel}`}><ServerIcon size={12} /><span>{thread.environmentLabel}</span></span> : null}{match ? <small className="thread-match">{match.source === "user" ? "You" : "Assistant"}: {match.snippet}</small> : project ? <small className="thread-branch" title={thread.branch ? `Branch: ${thread.branch}` : undefined}>{project}</small> : <small className="thread-branch">{low && thread.readOnlyHint ? `Machine not paired · read-only · ${thread.status}` : thread.branch}</small>}{low ? thread.tags?.map(tag => <small className="thread-tag" key={tag}>{tag}</small>) : null}{activity ? <time className="thread-age" dateTime={thread.lastActiveAt!} title={`Last active: ${exactActivity}`} aria-label={`Last active: ${exactActivity}`}>{activity}</time> : null}{thread.pinned ? <PinIcon size={12} /> : thread.relationshipToParent === "subagent" ? <BotIcon size={12} /> : thread.relationshipToParent === "side-chat" ? <MessagesSquareIcon size={12} /> : null}
      {subagentsLabel ? <span className="thread-subagents" title={subagentsLabel} aria-hidden="true"><BotIcon size={13} />{subagents}</span> : null}
      <ProviderIcon brand={brand} /></span>
  </button>;
});
