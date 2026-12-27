import type { HostStateSnapshot } from "./bridge.js";
import { projectRows, type MachineProject } from "./workspaceProjects.js";

/** A project as the Sessions list shows it: one for all machines and checkouts that have it. */
export interface ProjectGroup {
  readonly id: string;
  readonly title: string;
  /** What tells it apart from another project of its name. */
  readonly note?: string;
  readonly projectIds: ReadonlyArray<string>;
  /** Chats without a project. */
  readonly noProject?: boolean;
  /** The project a new chat from its row starts in: this computer's copy where there is one. */
  readonly newChatIn?: string;
  /** Its folder on this computer. */
  readonly folder?: string;
}
/** What a window shows: no folder, one project (also several checkouts of it), or several projects. */
export type WindowProjects = "none" | "one" | "several";

export interface WorkspaceSummary {
  readonly id: string;
  readonly name: string;
  readonly projects: ReadonlyArray<string>;
  /** Projects without a copy on this computer. */
  readonly missing: ReadonlyArray<string>;
  /** This window shows it. */
  readonly here?: boolean;
}
/** Fork features only; its absence in a snapshot is what turns the grouped lists and Workspaces off. */
export interface ForkState {
  readonly window: WindowProjects;
  readonly groups: ReadonlyArray<ProjectGroup>;
  /** The sidebar only; absent while the local T3 Code does not keep workspaces. */
  readonly workspaces?: ReadonlyArray<WorkspaceSummary>;
  /** Names the user gave accounts in T3 Code, by a hash of the account. */
  readonly accountNames?: import("@t3tools/contracts/everywhereSettings").EverywhereSettings;
  /** Message columns of chats that have no choice of their own. */
  readonly columns?: import("./chatColumns.js").ChatColumnsChoice;
  /** Size and place the user gave the large question. */
  readonly questionWindow?: import("./questionWindow.js").QuestionWindow;
  /** Stop beside Send ends only the agent's own turn; older servers stop its helpers with it. */
  readonly stopKeepsHelpers?: true;
  /** Turned off in T3 Code's settings: what stops or removes does it at the first click. */
  readonly oneClickStops?: true;
}

export type SidebarTab = "sessions" | "workspaces" | "worktrees" | "tasks";
export function sidebarTabs(fork: ForkState | undefined): ReadonlyArray<SidebarTab> {
  if (!fork) return ["sessions", "worktrees", "tasks"];
  // Without `workspaces` this T3 Code keeps none; an empty list is one to fill.
  // A window that a workspace opened keeps the tab also when that workspace has one project.
  return ["sessions", ...(fork.workspaces && (fork.window !== "one" || fork.workspaces.some(({ here }) => here)) ? ["workspaces" as const] : []),
    ...(fork.window !== "none" ? ["worktrees" as const] : []), "tasks"];
}
export const groupsSessions = (fork: ForkState | undefined): boolean => fork !== undefined && fork.window !== "one";
/** The first tab is named for what it lists: projects with their sessions, or the sessions of one project. */
export const sessionsTabName = (state: Pick<HostStateSnapshot, "fork">): "Projects" | "Sessions" => groupsSessions(state.fork) ? "Projects" : "Sessions";

/** `localId` names this computer, whose copy comes first. */
export function projectGroups(projects: ReadonlyArray<MachineProject>, localId: string | undefined): ReadonlyArray<ProjectGroup> {
  const { rows } = projectRows(projects.map((project) => ({ ...project, archivedAt: null })));
  const archived = new Set(projects.flatMap((project) => project.archivedAt == null ? [] : [project.id]));
  const isLocal = (project: MachineProject) => project.environmentId === localId;
  const scratch = projects.filter((project) => project.isScratch);
  return [...rows.map((row): ProjectGroup => {
    const own = row.projects.filter((project) => !archived.has(project.id)), local = own.find(isLocal), first = local ?? own[0];
    return { id: row.id, title: row.name, ...(row.difference ? { note: row.difference } : {}), projectIds: row.projects.map(({ id }) => id),
      ...(first ? { newChatIn: first.id } : {}), ...(local ? { folder: local.workspaceRoot } : {}) };
  }), ...(scratch.length ? [{ id: "no-project", title: "No project", noProject: true, projectIds: scratch.map(({ id }) => id) }] : [])];
}
