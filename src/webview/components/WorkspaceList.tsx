import { useCallback, useState } from "react";
import { AppWindowIcon, CloudDownloadIcon, LayoutGridIcon, ListFilterIcon, PencilIcon, PlusIcon, SearchIcon, SquareArrowOutUpRightIcon, Trash2Icon, XIcon } from "lucide-react";
import type { WorkspaceSummary } from "../../shared/projectGroups";
import { useActions } from "../actions";
import { useSavedSet } from "../savedSet";
import { RowMenu, rowMenuHandlers, type RowMenuRequest } from "./RowMenu";

const ICON = 14, COMPLETE = "complete";
const missingText = (count: number) => `${count} ${count === 1 ? "project" : "projects"} missing`;

/** The workspaces of T3 Code, one line each. The questions they lead to are VS Code's own. */
export function WorkspaceList({ workspaces }: { readonly workspaces: ReadonlyArray<WorkspaceSummary> | undefined }) {
  const run = useActions(), [search, setSearch] = useState(""), [filter, toggleFilter] = useSavedSet("workspaceFilter");
  const [menu, setMenu] = useState<RowMenuRequest | null>(null), closeMenu = useCallback(() => setMenu(null), []);
  const complete = filter.has(COMPLETE), query = search.trim().toLowerCase();
  const act = (action: string, id?: string) => { void run("workspaceAction", { action, ...(id === undefined ? {} : { id }) }); };
  const shown = workspaces?.filter((entry) => (!complete || !entry.missing.length || entry.here) && (!query || [entry.name, ...entry.projects].some((text) => text.toLowerCase().includes(query)))) ?? [];
  const filterLabel = "Only those complete on this computer";
  return <aside className="projects-sidebar dedicated-sessions low-rows" aria-label="Workspaces">
    <div className="sidebar-search-row"><label className="thread-search thread-search-with-clear"><SearchIcon size={14} /><input placeholder="Search workspaces…" aria-label="Search workspaces" value={search} onChange={(event) => setSearch(event.target.value)} /><button type="button" className="icon-button thread-search-clear" aria-label="Clear workspace search" disabled={!search} style={{ visibility: search ? "visible" : "hidden" }} onClick={() => setSearch("")}><XIcon size={13} /></button></label>
      <button type="button" className="icon-button sidebar-search-add" aria-label={filterLabel} title={filterLabel} aria-pressed={complete} onClick={() => toggleFilter(COMPLETE)}><ListFilterIcon size={15} /></button>
      <button type="button" className="icon-button sidebar-search-add" aria-label="New workspace" title="New workspace" disabled={!workspaces} onClick={() => act("new")}><PlusIcon size={15} /></button></div>
    <ul className="tree-list" aria-label="Workspaces">{shown.map((entry) => {
      const here = entry.projects.filter((name) => !entry.missing.includes(name));
      const hint = [entry.name, here.join(", "), entry.missing.length ? `Not on this computer: ${entry.missing.join(", ")}` : ""].filter(Boolean).join("\n");
      const items: RowMenuRequest["items"] = [
        { label: "Open", icon: <AppWindowIcon size={ICON} />, disabled: !!entry.here, title: entry.here ? "This window shows it" : undefined, run: () => act("open", entry.id) },
        { label: "Open in New Window", icon: <SquareArrowOutUpRightIcon size={ICON} />, disabled: !!entry.here, title: entry.here ? "This window shows it" : undefined, run: () => act("openNew", entry.id) },
        { label: "Edit", icon: <PencilIcon size={ICON} />, run: () => act("edit", entry.id) }, "separator",
        { label: "Delete", icon: <Trash2Icon size={ICON} />, danger: true, run: () => act("delete", entry.id) }];
      return <li className="tree-row" key={entry.id}><button type="button" className="tree-row-label" data-workspace-id={entry.id} aria-current={entry.here ? "true" : undefined} title={hint} aria-label={[entry.name, entry.here ? "Open here" : "", entry.missing.length ? missingText(entry.missing.length) : ""].filter(Boolean).join(", ")}
        onClick={() => act("ask", entry.id)} {...rowMenuHandlers((at) => setMenu({ ...at, label: `Actions for ${entry.name}`, items }))}>
        <LayoutGridIcon size={ICON} /><span>{entry.name}</span>{entry.here ? <small className="tree-row-here">Open here</small> : null}
        {entry.missing.length ? <small className="tree-row-end">{missingText(entry.missing.length)}<CloudDownloadIcon size={ICON} /></small> : null}</button></li>;
    })}</ul>
    {!workspaces ? <p className="empty-list">Workspaces need a T3 Code that keeps them. Update T3 Code on this computer.</p>
      : !workspaces.length ? <p className="empty-list">No workspaces yet. A workspace opens several projects together in one window.</p>
      : !shown.length ? <p className="empty-list">{query ? "No matching workspaces." : "No workspace has all its projects on this computer."}</p> : null}
    {menu ? <RowMenu {...menu} onClose={closeMenu} /> : null}
  </aside>;
}
