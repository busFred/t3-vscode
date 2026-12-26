import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppWindowIcon, BotIcon, ChevronRightIcon, ColumnsIcon, CopyIcon, EyeOffIcon, FolderIcon, GitBranchIcon, MessageSquareIcon, MessagesSquareIcon, MoreHorizontalIcon, PlusIcon, RefreshCwIcon, RotateCcwIcon, SearchIcon, SettingsIcon, SlidersHorizontalIcon, SquareTerminalIcon, Trash2Icon, XIcon } from "lucide-react";
import type { HostStateSnapshot, ThreadSummary } from "../../shared/bridge";
import type { WorktreeChoice, WorktreeSummary } from "../../shared/worktrees";
import { checkoutPath, existingCheckoutChoice, type RepositoryCheckout } from "../../shared/worktreeGroups";
import { checkoutStatus, worktreeTree, type CheckoutStatus, type TreeMachine, type TreeProject } from "../../shared/worktreeTree";
import { sessionShelves, type SessionTreeNode } from "../../shared/sessionTree";
import { sessionActivityLabel } from "../../shared/sessionActivity";
import { projectOptionLabel } from "../projectLabels";
import { useActions } from "../actions";
import { useSavedSet } from "../savedSet";
import { useDateTimeFormat } from "../timeFormat";
import { RowMenu, rowMenuHandlers, type RowMenuItem, type RowMenuRequest } from "./RowMenu";
import { ThreadActionsMenu } from "./ThreadActionsMenu";
import { WorktreeChoiceFields, validWorktreeChoice } from "./WorktreeChoice";
import { WorktreeComparison, worktreeRunGroups, type WorktreeRunGroup } from "./WorktreeComparison";
import { defaultWorktreeBase } from "./WorktreeDefaults";
import { WorktreeInspector } from "./WorktreeInspector";
import { WorktreePopover } from "./WorktreePopover";
import { WorktreePreparation } from "./WorktreePreparation";
import { WorktreeSettings } from "./WorktreeSettings";
import "./worktrees.css";

const ICON = 14;
type MenuItems = RowMenuRequest["items"];
type OpenMenu = (at: { x: number; y: number }, label: string, items: MenuItems) => void;

/** One low row: an arrow where it opens, an icon, its name, and what matters at the right end. */
function TreeRow({ open, icon, label, strong, bold, note, end, status, title, menu, onMenu, onOpen, onDoubleClick, actions, children, data, gray, current, spoken }: {
  /** Undefined for a row with nothing beneath it. */
  readonly open?: boolean | undefined; readonly icon?: ReactNode; readonly label: string; readonly strong?: boolean; readonly bold?: boolean; readonly note?: string | undefined; readonly end?: string | undefined; readonly status?: CheckoutStatus | undefined; readonly title?: string | undefined;
  readonly menu?: ((row: HTMLButtonElement) => MenuItems) | undefined; readonly onMenu: OpenMenu; readonly onOpen?: ((keep: boolean) => void) | undefined; readonly onDoubleClick?: () => void;
  readonly actions?: ReactNode; readonly children?: ReactNode; readonly data?: Readonly<Record<`data-${string}`, string>>; readonly gray?: boolean; readonly current?: boolean; readonly spoken?: string;
}) {
  const row = useRef<HTMLButtonElement>(null);
  const showMenu = menu && ((at: { x: number; y: number }, button: HTMLButtonElement) => onMenu(at, `Actions for ${label}`, menu(button)));
  return <><div className={`tree-row${strong ? " project-row" : ""}${gray ? " gray" : ""}${current ? " active" : ""}`}>
    <button ref={row} type="button" className="tree-row-label" aria-expanded={open} aria-current={current ? "page" : undefined} aria-label={[label, spoken, status?.text ?? end].filter(Boolean).join(", ")} title={title ?? label} {...data} onClick={(event) => onOpen?.(event.detail > 1)} onDoubleClick={onDoubleClick} {...(showMenu ? rowMenuHandlers(showMenu) : {})}>
      {open === undefined ? <span className="tree-row-space" /> : <ChevronRightIcon size={ICON} className={open ? "rotate-90" : ""} />}{icon}
      {strong ? <strong>{label}</strong> : <span className={bold ? "tree-row-bold" : undefined}>{label}</span>}{note ? <small>{note}</small> : null}
      {status ? <small className={`tree-row-end tree-status ${status.tone}`}>{status.text}</small> : end ? <small className="tree-row-end">{end}</small> : null}</button>
    {actions}
    {showMenu && !strong ? <button type="button" className="icon-button tree-row-more" aria-label={`More actions for ${label}`} title="More actions" onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); showMenu({ x: box.left, y: box.bottom }, row.current!); }}><MoreHorizontalIcon size={ICON} /></button> : null}
  </div>{open ? <div className="tree-children">{children}</div> : null}</>;
}

export function WorktreeTree({ state, active }: { readonly state: HostStateSnapshot; readonly active: boolean }) {
  const run = useActions(), { dateTime } = useDateTimeFormat();
  const [search, setSearch] = useState(""), query = search.trim().toLowerCase();
  /** Rows the user opened or closed against their start: projects and machines start open, the rest closed. */
  const [turned, turn] = useSavedSet("worktreeRows");
  const [hidden, toggleHidden] = useSavedSet("hiddenWorktreeMachines");
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (!active) return; setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, [active]);
  const [menu, setMenu] = useState<RowMenuRequest | null>(null), closeMenu = useCallback(() => setMenu(null), []);
  const openMenu: OpenMenu = useCallback((at, label, items) => setMenu({ ...at, label, items }), []);
  const [threadMenu, setThreadMenu] = useState<{ threadId: string; x: number; y: number } | null>(null), closeThreadMenu = useCallback(() => setThreadMenu(null), []);
  const [managed, setManaged] = useState<{ readonly path: string; readonly anchor: HTMLButtonElement } | null>(null), closeManaged = useCallback(() => setManaged(null), []);
  const [comparison, setComparison] = useState<{ projectId: string; groupId: string } | null>(null), [settingsProject, setSettingsProject] = useState<string | null>(null);
  const [owner, setOwner] = useState("");
  const ready = state.phase === "ready", loading = !!state.worktrees?.loading || Object.values(state.machineCheckouts ?? {}).some((listing) => listing.loading);
  const refresh = () => { void run("refreshWorktrees", { cleanupEnvironments: true }); };
  // A machine that reconnects is listed again without a manual refresh.
  const connected = (state.environments?.rows ?? []).filter((row) => row.status === "connected" || row.status === "expiring").map((row) => row.environmentId).sort().join("\0");
  const projectScope = state.projects.map((project) => project.id).join("\0");
  useEffect(() => { if (active && ready) void run("refreshWorktrees", { cleanupEnvironments: true }); }, [active, ready, projectScope, connected, run]);

  const { groups, window: shows } = state.fork!, several = shows === "several";
  const tree = useMemo(() => worktreeTree(state, groups, hidden), [state.projects, state.threads, state.worktrees, state.environments, state.environment, state.machineCheckouts, groups, hidden]);
  const projects = several ? tree.filter((project) => project.count > 0 || project.machines.some((machine) => machine.loading)) : tree;

  // --- New worktree chat ---
  const [creating, setCreating] = useState<{ readonly anchor: HTMLButtonElement; readonly projectId: string } | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const closeCreating = useCallback(() => setCreating(null), []);
  const [choice, setChoice] = useState<WorktreeChoice>({ type: "new", baseRef: "main" });
  const choose = (anchor: HTMLButtonElement, projectId: string) => {
    if (creating?.anchor === anchor) { setCreating(null); return; }
    const defaults = state.worktrees?.settings.find((item) => item.projectId === projectId);
    setChoice({ type: "new", baseRef: defaultWorktreeBase(state, projectId), startFromOrigin: defaults?.startFromOrigin ?? false, copyEnv: defaults?.copyEnv ?? false }); setFailed(false); setCreating({ anchor, projectId });
  };
  const defaultProject = state.threads.find((thread) => thread.id === state.activeThreadId && state.projects.some((project) => project.id === thread.projectId))?.projectId ?? state.draft.projectId ?? state.projects[0]?.id;
  const create = async () => {
    if (!creating || busy || !validWorktreeChoice(choice)) return;
    setBusy(true); setFailed(false); const ok = await run("newWorktreeChat", { projectId: creating.projectId, choice }); setBusy(false);
    if (ok) closeCreating(); else setFailed(true);
  };

  const comparisonGroup = comparison ? worktreeRunGroups(state, comparison.projectId).find((group) => group.id === comparison.groupId) : undefined;
  if (comparisonGroup) return <WorktreeComparison key={comparisonGroup.id} state={state} group={comparisonGroup} onClose={() => setComparison(null)} />;
  const settings = state.worktrees?.settings.find((item) => item.projectId === settingsProject);
  if (settings) return <WorktreeSettings key={settings.projectId} state={state} settings={settings} onClose={() => setSettingsProject(null)} />;

  const isOpen = (id: string, start = false) => !!query || turned.has(id) !== start;
  const settingsOf = (ids: ReadonlyArray<string>) => ids.flatMap((id) => state.worktrees?.settings.some((item) => item.projectId === id) ? state.projects.find((project) => project.id === id) ?? [] : []);
  const labelOf = ({ item }: RepositoryCheckout) => item.branch || (item.root ? "Main checkout" : `Detached · ${item.head ? item.head.slice(0, 7) : item.path.split(/[\\/]/).at(-1)}`);
  const act = (item: WorktreeSummary, action: string) => { void run("worktreeAction", { projectId: item.projectId, path: item.path, action }); };

  const sessionRow = (node: SessionTreeNode, scope: string): ReactNode => {
    const { thread } = node, id = `${scope}:${thread.id}`, open = node.children.length ? isOpen(id) : undefined, status = checkoutStatus([thread]);
    const Icon = thread.relationshipToParent === "subagent" ? BotIcon : thread.relationshipToParent === "side-chat" ? MessagesSquareIcon : MessageSquareIcon;
    const activity = sessionActivityLabel(thread.lastActiveAt, now, dateTime);
    return <div key={thread.id} onContextMenu={thread.readOnlyHint ? undefined : (event) => { event.preventDefault(); event.stopPropagation(); setThreadMenu({ threadId: thread.id, x: event.clientX, y: event.clientY }); }}>
      <div className={`tree-row${thread.id === state.activeThreadId ? " active" : ""}`}>
        {open === undefined ? <span className="tree-row-space" /> : <button type="button" className="icon-button tree-row-toggle" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} session of ${thread.title || "Untitled"}`} onClick={() => turn(id)}><ChevronRightIcon size={ICON} className={open ? "rotate-90" : ""} /></button>}
        <button type="button" className="tree-row-label" data-thread-id={thread.id} disabled={!!thread.readOnlyHint} title={thread.readOnlyHint ?? (thread.title || "Untitled")} aria-label={thread.title || "Untitled"} aria-description={[status?.text, activity].filter(Boolean).join(" · ") || undefined} aria-current={thread.id === state.activeThreadId ? "page" : undefined}
          onClick={(event) => { void run("openSessionTab", { threadId: thread.id, preview: event.detail < 2 }); }} onDoubleClick={() => { void run("openSessionTab", { threadId: thread.id, preview: false }); }}
          onKeyDown={(event) => { if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return; event.preventDefault(); const box = event.currentTarget.getBoundingClientRect(); setThreadMenu({ threadId: thread.id, x: box.left + 16, y: box.bottom }); }}>
          <Icon size={ICON} /><span>{thread.title || "Untitled"}</span>{status ? <small className={`tree-row-end tree-status ${status.tone}`}>{status.text}</small> : activity ? <small className="tree-row-end">{activity}</small> : null}</button>
      </div>
      {open ? <div className="tree-children">{node.children.map((child) => sessionRow(child, scope))}</div> : null}</div>;
  };
  const sessionRows = (sessions: ReadonlyArray<ThreadSummary>, scope: string, needle: string) => {
    const shelves = sessionShelves(sessions, needle ? sessions.filter((thread) => thread.title.toLowerCase().includes(needle)) : sessions);
    const shelf = (name: string, nodes: SessionTreeNode[]) => nodes.length ? <TreeRow key={name} gray label={name} end={String(nodes.length)} open={isOpen(`${scope}:${name}`)} onOpen={() => turn(`${scope}:${name}`)} onMenu={openMenu}>{nodes.map((node) => sessionRow(node, scope))}</TreeRow> : null;
    return <>{[...shelves.active, ...shelves.snoozed].map((node) => sessionRow(node, scope))}{shelf("Settled", shelves.settled)}{shelf("Archive", shelves.archived)}
      {sessions.length ? null : <p className="empty-list">No sessions in this checkout.</p>}</>;
  };
  const checkoutRow = (machine: TreeMachine, checkout: RepositoryCheckout, needle: string): ReactNode => {
    const { item, sessions } = checkout, label = labelOf(checkout), id = `checkout:${machine.id}:${checkoutPath(item.path)}`, matches = !needle || `${label} ${item.path}`.toLowerCase().includes(needle);
    if (!matches && !sessions.some((thread) => thread.title.toLowerCase().includes(needle))) return null;
    const roots = sessionShelves(sessions), count = roots.active.length + roots.snoozed.length + roots.settled.length + roots.archived.length;
    const status = item.environment?.status === "preparing" ? { text: "Preparing", tone: "active" as const } : checkoutStatus(sessions), open = isOpen(id);
    const configurable = settingsOf(checkout.sources.map(({ projectId }) => projectId));
    const copyPath: RowMenuItem = { label: "Copy path", icon: <CopyIcon size={ICON} />, run: () => { void run("copyText", { text: item.path }); } };
    const items = (row: HTMLButtonElement): MenuItems => machine.remote ? [copyPath] : [
      ...(item.missing ? [] : [
        { label: "New chat here", icon: <PlusIcon size={ICON} />, disabled: !ready, run: () => { void run("newWorktreeChat", { projectId: item.projectId, choice: existingCheckoutChoice(item) }); } },
        { label: "Open in New Window", icon: <AppWindowIcon size={ICON} />, disabled: !ready, run: () => act(item, "open") },
        { label: "Open terminal", icon: <SquareTerminalIcon size={ICON} />, disabled: !ready, run: () => act(item, "terminal") }]),
      { label: "Manage…", icon: <SlidersHorizontalIcon size={ICON} />, title: "Environment, setup and its log, project actions, review and Git", run: () => { setOwner(""); setManaged({ path: item.path, anchor: row }); } },
      ...configurable.slice(0, 1).map((project): RowMenuItem => ({ label: "Worktree settings", icon: <SettingsIcon size={ICON} />, run: () => setSettingsProject(project.id) })), copyPath,
      ...(item.root ? [] : ["separator" as const, item.missing ? { label: "Restore…", icon: <RotateCcwIcon size={ICON} />, disabled: !ready, run: () => act(item, "restore") }
        : { label: "Remove…", icon: <Trash2Icon size={ICON} />, danger: true, disabled: !ready || !!item.locked, title: item.locked ? "Git has it locked" : undefined, run: () => act(item, "remove") }])];
    const about = [item.path, item.openInWindow ? "Open in this window" : "", item.imported ? "Imported" : "", item.locked ? "Locked" : ""].filter(Boolean).join("\n");
    return <TreeRow key={item.path} data={{ "data-checkout-path": item.path }} icon={item.root ? <FolderIcon size={ICON} /> : <GitBranchIcon size={ICON} />} label={label} gray={item.missing} title={about} {...(item.root ? { spoken: "main checkout" } : {})}
      end={`${count} ${count === 1 ? "session" : "sessions"}`} status={status} open={open} onOpen={() => turn(id)} menu={items} onMenu={openMenu}>{sessionRows(sessions, id, matches ? "" : needle)}</TreeRow>;
  };
  const runRow = (machine: TreeMachine, group: WorktreeRunGroup, checkouts: ReadonlyArray<RepositoryCheckout>, needle: string): ReactNode => {
    const id = `runs:${group.id}`, compare = () => setComparison({ projectId: group.projectId, groupId: group.id });
    const rows = checkouts.map((checkout) => checkoutRow(machine, checkout, group.title.toLowerCase().includes(needle) ? "" : needle));
    return rows.some(Boolean) ? <TreeRow key={id} icon={<ColumnsIcon size={ICON} />} label={group.title} end={`${group.runs.length} runs`} open={isOpen(id, true)} onOpen={() => turn(id)} onMenu={openMenu}
      menu={() => [{ label: "Compare runs", icon: <ColumnsIcon size={ICON} />, run: compare }]}>{rows}</TreeRow> : null;
  };
  const machineRows = (project: TreeProject, machine: TreeMachine, needle: string): ReactNode => {
    const { repository } = machine, ids = new Set(repository.projects.map(({ id }) => id)), claimed = new Set<string>();
    const runs = machine.remote ? [] : repository.projects.flatMap(({ id }) => worktreeRunGroups(state, id)).map((group) => ({ group, checkouts: machine.checkouts.filter(({ item }) => {
      const path = checkoutPath(item.path); if (claimed.has(path) || !group.runs.some((entry) => checkoutPath(entry.item.path) === path)) return false; claimed.add(path); return true; }) }));
    const preparations = machine.remote ? [] : state.worktrees?.preparations.filter((entry) => ids.has(entry.projectId) && (!entry.path || !repository.checkouts.some(({ item }) => checkoutPath(item.path) === checkoutPath(entry.path!))) && (!needle || entry.title?.toLowerCase().includes(needle))) ?? [];
    const gone = machine.gone.flatMap((checkout) => checkoutRow(machine, checkout, needle) ?? []), goneId = `gone:${project.id}:${machine.id}`;
    const cleanUp = () => { void run("cleanUpWorktrees", { projectId: repository.projects[0]!.id }); };
    return <>{machine.loading && !machine.checkouts.length ? <p className="empty-list" role="status">Loading worktrees on {machine.title}…</p> : null}{machine.error ? <p className="task-status" role="alert">{machine.title}: {machine.error}</p> : null}
      {machine.checkouts.filter(({ item }) => item.root).map((checkout) => checkoutRow(machine, checkout, needle))}
      {runs.map(({ group, checkouts }) => runRow(machine, group, checkouts, needle))}
      {machine.checkouts.filter(({ item }) => !item.root && !claimed.has(checkoutPath(item.path))).map((checkout) => checkoutRow(machine, checkout, needle))}
      {preparations.map((preparation) => <WorktreePreparation key={preparation.id} preparation={preparation} />)}
      {gone.length ? <TreeRow key="gone" gray label="Folder is gone" title="Worktrees whose folder was deleted" end={String(machine.gone.length)} open={isOpen(goneId)} onOpen={() => turn(goneId)} onMenu={openMenu}
        {...(machine.remote ? {} : { menu: () => [{ label: "Clean up…", icon: <Trash2Icon size={ICON} />, disabled: !ready, run: cleanUp }] })}>{gone}</TreeRow> : null}</>;
  };
  const projectRows = (project: TreeProject): ReactNode => {
    const needle = `${project.title} ${project.note ?? ""}`.toLowerCase().includes(query) ? "" : query;
    const matching = project.machines.filter((machine) => !needle || machine.title.toLowerCase().includes(needle) || [...machine.checkouts, ...machine.gone].some((checkout) => `${labelOf(checkout)} ${checkout.item.path}`.toLowerCase().includes(needle) || checkout.sessions.some((thread) => thread.title.toLowerCase().includes(needle))));
    if (!matching.length) return null;
    const body = project.byMachine ? matching.map((machine) => { const id = `machine:${project.id}:${machine.id}`; return <TreeRow key={machine.id} data={{ "data-machine-id": machine.id }} bold label={machine.title} open={isOpen(id, true)} onOpen={() => turn(id)} onMenu={openMenu} {...(machine.repository.path ? { title: machine.repository.path } : {})}
        menu={() => [{ label: "Hide this machine", icon: <EyeOffIcon size={ICON} />, run: () => toggleHidden(machine.id) }]}>{machineRows(project, machine, machine.title.toLowerCase().includes(needle) ? "" : needle)}</TreeRow>; })
      : matching.map((machine) => <div key={machine.id}>{machineRows(project, machine, needle)}</div>);
    if (!several) return <div key={project.id}>{body}</div>;
    const local = project.machines.find((machine) => !machine.remote), configurable = settingsOf(local?.repository.projects.map(({ id }) => id) ?? []), id = `project:${project.id}`;
    return <TreeRow key={project.id} strong icon={<FolderIcon size={ICON} />} label={project.title} note={[project.note, String(project.count)].filter(Boolean).join(" · ")} open={isOpen(id, true)} onOpen={() => turn(id)} onMenu={openMenu} data={{ "data-project-row": project.id }} actions={<>
      {configurable.length ? <button type="button" className="icon-button" aria-label={`Worktree settings for ${project.title}`} title="Worktree settings" onClick={(event) => {
        if (configurable.length === 1) { setSettingsProject(configurable[0]!.id); return; }
        const box = event.currentTarget.getBoundingClientRect(); openMenu({ x: box.left, y: box.bottom }, `Worktree settings for ${project.title}`, configurable.map((entry) => ({ label: `${entry.title} · ${entry.workspaceRoot}`, run: () => setSettingsProject(entry.id) })));
      }}><SettingsIcon size={ICON} /></button> : null}
      {local ? <button type="button" className="icon-button" aria-label={`New worktree chat in ${project.title}`} title="New worktree chat" disabled={!ready} onClick={(event) => choose(event.currentTarget, local.repository.projects[0]!.id)}><PlusIcon size={ICON} /></button> : null}</>}>{body}</TreeRow>;
  };
  const rows = projects.map(projectRows), managedCheckout = managed && tree.flatMap((project) => project.machines).filter((machine) => !machine.remote).flatMap((machine) => [...machine.checkouts, ...machine.gone]).find(({ item }) => item.path === managed.path);
  const managedSource = managedCheckout && (managedCheckout.sources.find(({ projectId }) => projectId === owner) ?? managedCheckout.item);
  const menuThread = threadMenu && state.threads.find((thread) => thread.id === threadMenu.threadId);
  return <aside className="projects-sidebar worktree-sidebar low-rows" aria-label="Worktrees">
    <div className="sidebar-search-row"><label className="thread-search thread-search-with-clear"><SearchIcon size={14} /><input aria-label="Search worktrees and sessions" placeholder="Search worktrees…" value={search} onChange={(event) => setSearch(event.target.value)} /><button type="button" className="icon-button thread-search-clear" disabled={!search} aria-label="Clear worktree search" style={{ visibility: search ? "visible" : "hidden" }} onClick={() => setSearch("")}><XIcon size={13} /></button></label>
      <button type="button" className="icon-button sidebar-search-add" aria-label="Refresh worktrees" title="Refresh" disabled={loading || !ready} onClick={refresh}><RefreshCwIcon size={15} className={loading ? "animate-spin" : undefined} /></button>
      <button type="button" className="icon-button sidebar-search-add" aria-label="New worktree chat" title="New worktree chat" aria-expanded={!!creating} disabled={!defaultProject || !ready} onClick={(event) => choose(event.currentTarget, defaultProject!)}><PlusIcon size={15} /></button></div>
    {state.worktrees?.error ? <p className="search-status turn-error" role="alert">{state.worktrees.error}</p> : null}
    <div className="tree-list" aria-busy={loading || undefined}>{rows}
      {!ready ? <p className="empty-list" role="status">Connect to T3 to manage worktrees.</p> : !rows.some(Boolean) ? <p className="empty-list" role="status">{query ? "No matching worktrees or sessions." : loading ? "Loading worktrees…" : "No worktrees yet."}</p> : null}
      {hidden.size ? <p className="empty-list">{hidden.size} {hidden.size === 1 ? "machine" : "machines"} hidden. <button type="button" className="text-button" onClick={() => { for (const id of hidden) toggleHidden(id); }}>Show</button></p> : null}</div>
    {menu ? <RowMenu {...menu} onClose={closeMenu} /> : null}
    {threadMenu && menuThread ? <ThreadActionsMenu thread={menuThread} workspaceRoot={state.projects.find((project) => project.id === menuThread.projectId)?.workspaceRoot} position={threadMenu} onClose={closeThreadMenu} /> : null}
    {managed && managedCheckout && managedSource ? <WorktreePopover anchor={managed.anchor} title="Checkout" onClose={closeManaged}><div className="task-editor-fields">{managedCheckout.sources.length > 1 ? <label>Project actions and setup<select aria-label="Checkout action project" value={managedSource.projectId} onChange={(event) => setOwner(event.target.value)}>{managedCheckout.sources.map((source) => { const project = state.projects.find((entry) => entry.id === source.projectId); return <option key={source.projectId} value={source.projectId}>{project?.title ?? source.projectId} · {project?.workspaceRoot ?? source.projectRoot}</option>; })}</select></label> : null}
      <fieldset><WorktreeInspector key={managedSource.projectId} state={state} item={{ ...managedSource, active: managedCheckout.item.active, missing: managedCheckout.item.missing, threadIds: managedCheckout.item.threadIds }} /></fieldset></div></WorktreePopover> : null}
    {creating ? <WorktreePopover anchor={creating.anchor} title="New worktree chat" onClose={closeCreating}><div className="task-editor-fields">{state.projects.length > 1 ? <label className="task-project-select">Project<select aria-label="New worktree project" value={creating.projectId} onChange={(event) => { const projectId = event.target.value; setCreating({ ...creating, projectId }); setChoice((previous) => ({ ...previous, baseRef: defaultWorktreeBase(state, projectId) })); }}>{state.projects.map((project) => <option value={project.id} key={project.id}>{projectOptionLabel(state, project)}</option>)}</select></label> : null}<WorktreeChoiceFields state={state} projectId={creating.projectId} choice={choice} onChange={setChoice} disabled={busy} />{failed ? <p className="task-status" role="alert">Could not open the chat. Your choices are kept.</p> : null}</div>
      <footer><button type="button" disabled={busy} onClick={closeCreating}>Cancel</button><button type="button" className="primary" disabled={busy || !validWorktreeChoice(choice) || !ready} onClick={() => { void create(); }}>{busy ? "Opening…" : "Open chat"}</button></footer></WorktreePopover> : null}
  </aside>;
}
