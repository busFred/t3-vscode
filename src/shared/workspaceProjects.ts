/**
 * One row per project over all machines, and what a workspace holds of them. The rules are T3 Code's
 * (`apps/web/src/workspaces` there), so both show the same projects and save the same entries.
 */
import { repositoryGroupingDisplayNameOf, type RepositoryIdentity } from "@t3tools/contracts/environment";
import { type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import { derivePhysicalProjectKey, isRepositoryRootProject } from "@t3tools/client-runtime/state/project-grouping";
import { everywhereProjectKey } from "@t3tools/shared/everywhereSettings";
import type { WorkspaceEntryChange, WorkspaceProjectRecord, WorkspaceRecord } from "@t3tools/shared/workspaces";
import { repositoryProjectLabels } from "./projectNames.js";

export interface MachineProject {
  readonly environmentId: EnvironmentId;
  readonly id: ProjectId;
  readonly title: string;
  readonly workspaceRoot: string;
  readonly hasCustomTitle?: boolean | null | undefined;
  readonly repositoryIdentity?: RepositoryIdentity | null | undefined;
  readonly archivedAt?: unknown;
  /** "No project", which is in no workspace. */
  readonly isScratch?: boolean | undefined;
}
type Held = Pick<WorkspaceRecord, "projects">;

export const projectKeyOf = (project: MachineProject) => everywhereProjectKey({ ...project, projectId: project.id });
const listedId = (project: Pick<MachineProject, "environmentId" | "id">) => `project:${project.environmentId}:${project.id}`;
const entryId = (entry: Pick<WorkspaceProjectRecord, "key">) => `entry:${entry.key}`;
const lastSegment = (name: string) => name.slice(name.lastIndexOf("/") + 1);
const fold = (name: string) => name.trim().toLowerCase();

interface Candidate {
  readonly id: string;
  /** Null without a repository, also when its folder is gone and nobody can tell any more. */
  readonly repository: string | null;
  readonly names: ReadonlyArray<string>;
  readonly place?: { readonly machine: string; readonly folder: string };
}
function listedCandidate(project: MachineProject): Candidate {
  const identity = project.repositoryIdentity, key = projectKeyOf(project);
  const place = project.archivedAt == null ? { place: { machine: project.environmentId, folder: derivePhysicalProjectKey(project) } } : {};
  if (identity == null) return { id: listedId(project), repository: null, names: [project.title], ...place };
  // A folder inside a repository does not name it.
  const isSubfolder = projectKeyOf({ ...project, workspaceRoot: "" }) !== key, fullName = repositoryGroupingDisplayNameOf(identity);
  return { id: listedId(project), repository: key, ...place,
    names: isSubfolder ? [] : [project.title, ...(identity.name ? [identity.name] : []), ...(fullName ? [lastSegment(fullName)] : [])] };
}
function entryCandidate(entry: WorkspaceProjectRecord): Candidate {
  const isFolder = entry.key.startsWith("folder/");
  return { id: entryId(entry), repository: isFolder ? null : entry.key, names: isFolder ? [entry.name] : entry.key.includes("//") ? [] : [lastSegment(entry.name)] };
}
/**
 * Which of these are one project to the user. Copies of a repository share its key. One without a repository goes by its
 * name: with the only repository of that name, else with the folders of that name on other machines. Where a name could
 * mean two things, nothing is guessed.
 */
function sameProjects(projects: ReadonlyArray<MachineProject>, entries: ReadonlyArray<WorkspaceProjectRecord>): ReadonlyMap<string, string> {
  const candidates = [...projects.map(listedCandidate), ...entries.map(entryCandidate)];
  const repositories = new Map<string, Set<string>>(), folders = new Map<string, Candidate[]>(), result = new Map<string, string>();
  for (const candidate of candidates) for (const name of new Set(candidate.names.map(fold))) {
    if (candidate.repository === null) folders.set(name, [...folders.get(name) ?? [], candidate]);
    else repositories.set(name, (repositories.get(name) ?? new Set<string>()).add(candidate.repository));
  }
  for (const { id, repository } of candidates) if (repository !== null) result.set(id, repository);
  for (const [name, named] of folders) {
    const known = repositories.get(name), folderOf = new Map<string, string>();
    const clear = named.every(({ place }) => !place || (folderOf.get(place.machine) ?? folderOf.set(place.machine, place.folder).get(place.machine)) === place.folder);
    for (const { id } of named) result.set(id, known?.size === 1 ? [...known][0]! : clear ? `name/${name}` : id);
  }
  return result;
}

const isEntryOf = (entry: WorkspaceProjectRecord, project: MachineProject) => entry.key === projectKeyOf(project)
  || entry.copies.some(({ machine, projectId }) => machine === project.environmentId && projectId === project.id);

export interface ProjectRow {
  readonly id: string;
  readonly name: string;
  /** What tells it apart from another project of its name. */
  readonly difference?: string;
  /** Its copies on all machines that list it. */
  readonly projects: ReadonlyArray<MachineProject>;
  /** The workspace has it. */
  readonly held: boolean;
  /** Entries that are this project too, though no listed copy stands for them. */
  readonly away: ReadonlyArray<WorkspaceProjectRecord>;
}
export interface AwayProject {
  readonly name: string;
  readonly keys: ReadonlyArray<string>;
  /** Null when the machines it was on are connected and none has it any more. */
  readonly machine: { readonly id: EnvironmentId; readonly label: string } | null;
}

const differences = (project: MachineProject): string[] => {
  const identity = project.repositoryIdentity;
  if (identity == null) return ["no repository", project.workspaceRoot];
  const fullName = repositoryGroupingDisplayNameOf(identity), slash = fullName?.lastIndexOf("/") ?? -1;
  const owner = fullName !== undefined && slash > 0 ? fullName.slice(0, slash) : identity.owner;
  return [...(owner ? [owner] : []), identity.canonicalKey, project.workspaceRoot];
};

/** The listed projects as one row each, and the projects of the workspace that no listed one stands for. */
export function projectRows(all: ReadonlyArray<MachineProject>, workspace: Held = { projects: [] }, connected: ReadonlySet<string> = new Set()): { readonly rows: ReadonlyArray<ProjectRow>; readonly away: ReadonlyArray<AwayProject> } {
  const listed = all.filter((project) => !project.isScratch);
  const unmatched = workspace.projects.filter((entry) => !listed.some((project) => isEntryOf(entry, project)));
  const same = sameProjects(listed, unmatched), groups = new Map<string, MachineProject[]>();
  for (const project of listed) { const id = same.get(listedId(project))!; groups.set(id, [...groups.get(id) ?? [], project]); }
  const live = [...groups].filter(([, projects]) => projects.some((project) => project.archivedAt == null));
  const leads = live.map(([, projects]) => [...projects].sort((a, b) => Number(a.archivedAt != null) - Number(b.archivedAt != null)
    || Number(a.repositoryIdentity == null) - Number(b.repositoryIdentity == null) || Number(!isRepositoryRootProject(a)) - Number(!isRepositoryRootProject(b)))[0]!);
  // Two repositories of one name are told apart beside the name, as in T3 Code, not by an owner in front of it.
  const names = leads.map((lead) => repositoryProjectLabels([lead])[0]!);
  const rows = live.map(([id, projects], index): ProjectRow => {
    const taken = new Set(leads.flatMap((lead, other) => other !== index && fold(names[other]!) === fold(names[index]!) ? differences(lead).map(fold) : []));
    const difference = leads.some((_, other) => other !== index && fold(names[other]!) === fold(names[index]!)) ? differences(leads[index]!).find((text) => !taken.has(fold(text))) : undefined;
    const away = unmatched.filter((entry) => same.get(entryId(entry)) === id);
    return { id, name: names[index]!, ...(difference ? { difference } : {}), projects, away,
      held: away.length > 0 || projects.some((project) => workspace.projects.some((entry) => isEntryOf(entry, project))) };
  }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || (a.difference ?? "").localeCompare(b.difference ?? ""));
  const shown = new Set(rows.map((row) => row.id)), missing = new Map<string, AwayProject>();
  for (const entry of unmatched) {
    const id = same.get(entryId(entry)) ?? entry.key;
    if (shown.has(id)) continue;
    const copy = entry.copies.find(({ machine }) => !connected.has(machine)), known = missing.get(id);
    missing.set(id, { name: known?.name ?? entry.name, keys: [...known?.keys ?? [], entry.key], machine: known?.machine ?? (copy ? { id: copy.machine, label: copy.label } : null) });
  }
  return { rows, away: [...missing.values()] };
}

/** What to keep of a project: one entry per key, since it can have several folders. */
export function projectEntries(name: string, projects: ReadonlyArray<MachineProject>, label: (machine: string) => string | undefined): ReadonlyArray<WorkspaceProjectRecord> {
  const byKey = new Map<string, WorkspaceProjectRecord>();
  for (const project of projects) {
    if (project.isScratch) continue;
    const key = projectKeyOf(project), copy = { machine: project.environmentId, label: label(project.environmentId) ?? project.environmentId, projectId: project.id };
    byKey.set(key, { key, name, copies: [...byKey.get(key)?.copies ?? [], copy] });
  }
  return [...byKey.values()];
}

/**
 * What saving the edit changes, against the workspace as it is now. Only a tick the user changed adds or removes a project:
 * another window may have changed others since the list was shown. A project nobody can see here is in no row, so it stays.
 * One that stays is written again only when its key changed or it has other copies.
 */
export function projectChanges(workspace: Held, rows: ReadonlyArray<ProjectRow & { readonly ticked: boolean }>, label: (machine: string) => string | undefined): ReadonlyArray<WorkspaceEntryChange> {
  type Copy = WorkspaceProjectRecord["copies"][number];
  const same = (a: Copy, b: Copy) => a.machine === b.machine && a.projectId === b.projectId;
  const without = (copies: ReadonlyArray<Copy>, others: ReadonlyArray<Copy>) => copies.filter((copy) => !others.some((other) => same(copy, other)));
  const entriesOf = (row: ProjectRow) => workspace.projects.filter((entry) => row.projects.some((project) => isEntryOf(entry, project)) || row.away.some(({ key }) => key === entry.key));
  // Of the others the workspace says itself what they are now.
  const mine = rows.filter((row) => row.ticked ? !row.held || entriesOf(row).length > 0 : row.held);
  const now = new Map<string, WorkspaceProjectRecord>(), listed = mine.flatMap((row) => projectEntries(row.name, row.projects, label).flatMap(({ copies }) => copies));
  for (const row of mine) if (row.ticked) for (const entry of projectEntries(row.name, row.projects, label)) now.set(entry.key, { ...entry, name: now.get(entry.key)?.name ?? entry.name, copies: [...now.get(entry.key)?.copies ?? [], ...entry.copies] });
  // One change for each key, over all rows: an old one can have become several projects.
  return [...[...now.values()].flatMap((entry): WorkspaceEntryChange[] => {
    const known = workspace.projects.find(({ key }) => key === entry.key);
    const copies = [...entry.copies, ...without(known?.copies ?? [], listed)];
    return known && known.name === entry.name && !without(copies, known.copies).length && !without(known.copies, copies).length ? [] : [{ kind: "project", project: { ...entry, copies } }];
  }), ...workspace.projects.flatMap((entry): WorkspaceEntryChange[] => {
    const own = mine.filter((row) => entriesOf(row).includes(entry));
    if (!own.length || now.has(entry.key)) return [];
    // Of a copy on a machine that is away nobody knows, so it keeps its record.
    const rest = own.some((row) => row.ticked) ? without(entry.copies, listed) : [];
    return !rest.length ? [{ kind: "remove", member: "project", item: entry.key }] : rest.length === entry.copies.length ? [] : [{ kind: "project", project: { ...entry, copies: rest } }];
  })];
}
