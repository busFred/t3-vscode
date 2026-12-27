import { EverywhereSettings, isWorkspaceEntry } from "@t3tools/contracts/everywhereSettings";
import { type ServerConfig } from "@t3tools/contracts/server";
import { mergeEverywhere, newerEntries } from "@t3tools/shared/everywhereSettings";
import { changeWorkspace, readWorkspaceRecords, removeWorkspace, writeWorkspace, type WorkspaceRecord } from "@t3tools/shared/workspaces";
import * as Schema from "effect/Schema";
import { randomUUID } from "node:crypto";
import type { WorkspaceSummary } from "../shared/projectGroups.js";
import { projectChanges, projectEntries, projectRows, type AwayProject, type MachineProject, type ProjectRow } from "../shared/workspaceProjects.js";

type Config = Partial<Pick<ServerConfig, "settings" | "environment">> | null | undefined;
export interface WorkspaceStorePort {
  /** This computer's own server; null while it is not connected. */
  readonly local: () => Config;
  /** The user's other connected machines, which keep the same entries. */
  readonly others: () => ReadonlyArray<{ readonly id: string; readonly config: Config }>;
  readonly projects: () => ReadonlyArray<MachineProject>;
  readonly connected: () => ReadonlySet<string>;
  readonly label: (machine: string) => string | undefined;
  /** Omit `machine` for this computer. */
  readonly save: (entries: EverywhereSettings, machine?: string) => Promise<unknown>;
}
export interface WorkspaceView {
  readonly id: string;
  readonly name: string;
  readonly rows: ReadonlyArray<ProjectRow>;
  /** Projects of it that no connected machine lists. */
  readonly away: ReadonlyArray<AwayProject>;
}
const isEverywhereSettings = Schema.is(EverywhereSettings);
const NO_ROOM = "There is no more room for workspaces. Delete one you no longer need, then try again.";

export class EmptyWorkspace extends Error {}
/** T3 Code's workspaces: entries that its servers and apps keep in step, one fact each. */
export class WorkspaceStore {
  private readonly port: WorkspaceStorePort;
  private read: { inputs: ReadonlyArray<unknown>; entries: EverywhereSettings; records: ReadonlyArray<WorkspaceRecord> } | null = null;
  private listed: { inputs: ReadonlyArray<unknown>; value: ReadonlyArray<WorkspaceSummary> } | null = null;
  constructor(port: WorkspaceStorePort) { this.port = port; }
  /** Whether the local T3 Code keeps workspaces and has sent them. */
  get available(): boolean { const local = this.port.local(); return local?.environment?.capabilities?.everywhereSettings === true && local.settings !== undefined; }
  private current(): NonNullable<typeof this.read> {
    const local = this.port.local()?.settings?.everywhere ?? {}, others = this.port.others().flatMap(({ config }): EverywhereSettings[] => config?.settings ? [config.settings.everywhere] : []);
    const inputs = [local, ...others];
    if (!this.read || this.read.inputs.length !== inputs.length || inputs.some((input, index) => input !== this.read!.inputs[index])) {
      // A machine that was changed while this computer was off is a step ahead of it.
      const entries = others.reduce((all, more) => mergeEverywhere(all, onlyWorkspaces(more), Date.now()), local);
      this.read = { inputs, entries, records: readWorkspaceRecords(entries) };
    }
    return this.read;
  }
  records(): ReadonlyArray<WorkspaceRecord> { return this.available ? this.current().records : []; }
  view(id: string): WorkspaceView | undefined {
    const record = this.records().find((entry) => entry.id === id);
    return record && { id, name: record.name, ...projectRows(this.port.projects(), record, this.port.connected()) };
  }
  /** Every project, for a new workspace. */
  all(): Pick<WorkspaceView, "rows" | "away"> { return projectRows(this.port.projects()); }
  isHere(row: ProjectRow): boolean { const local = this.port.local()?.environment?.environmentId; return row.projects.some((project) => project.environmentId === local && project.archivedAt == null); }
  /** Its projects with their folder on this computer, and those without one. */
  places(id: string) {
    const view = this.view(id), local = this.port.local()?.environment?.environmentId;
    if (!view) return undefined;
    const held = view.rows.filter((row) => row.held);
    const here = held.map((row) => ({ row, project: row.projects.find((project) => project.environmentId === local && project.archivedAt == null) }));
    return { ...view, present: here.flatMap(({ row, project }) => project ? [{ name: row.name, folder: project.workspaceRoot }] : []),
      absent: here.flatMap(({ row, project }) => project ? [] : [row]) };
  }
  summaries(open?: string): ReadonlyArray<WorkspaceSummary> | undefined {
    if (!this.available) return undefined;
    const { records } = this.current(), inputs = [records, this.port.projects(), open, [...this.port.connected()].join("\n")];
    if (!this.listed || inputs.some((input, index) => input !== this.listed!.inputs[index])) {
      this.listed = { inputs, value: records.map(({ id, name }): WorkspaceSummary => {
        const { present, absent, away } = this.places(id)!, missing = [...absent, ...away].map((project) => project.name);
        return { id, name, projects: [...present.map((project) => project.name), ...missing].sort((a, b) => a.localeCompare(b)), missing, ...(id === open ? { here: true } : {}) };
      }) };
    }
    return this.listed.value;
  }
  private async change(edit: (entries: EverywhereSettings, now: number) => EverywhereSettings): Promise<void> {
    const local = this.port.local();
    if (!this.available || !local?.settings) throw new Error("Connect to a T3 Code that keeps workspaces, then try again.");
    const { entries } = this.current(), next = edit(entries, Date.now());
    if (!isEverywhereSettings(next) && isEverywhereSettings(entries)) throw new Error(NO_ROOM);
    const patch = (held: EverywhereSettings) => onlyWorkspaces(newerEntries(next, held));
    await this.port.save(patch(local.settings.everywhere));
    // This computer hands the change on as well; a machine that refuses it now gets it that way.
    await Promise.allSettled(this.port.others().map(({ id, config }) => this.port.save(patch(config?.settings?.everywhere ?? {}), id)));
  }
  async create(name: string, rows: ReadonlyArray<ProjectRow>): Promise<string> {
    const id = randomUUID(), projects = rows.flatMap((row) => projectEntries(row.name, row.projects, this.port.label));
    await this.change((entries, now) => writeWorkspace(entries, { id, name, projects, threads: new Set(), hidden: new Set(), pins: new Map(), copiesPinsBefore: null }, now));
    return id;
  }
  /** `name` only when the user changed it. `rows` are those the user saw, with what the workspace held then; a project that is not among them stays. `gone` are the keys taken out of the missing ones. */
  async edit(id: string, name: string | undefined, rows: ReadonlyArray<ProjectRow & { readonly ticked: boolean }>, gone: ReadonlyArray<string> = []): Promise<void> {
    await this.change((entries, now) => {
      const workspace = readWorkspaceRecords(entries).find((entry) => entry.id === id);
      if (!workspace) throw new Error("This workspace was deleted.");
      const next = [...(name === undefined || name === workspace.name ? [] : [{ kind: "name" as const, name }]), ...projectChanges(workspace, rows, this.port.label),
        ...gone.map((item) => ({ kind: "remove" as const, member: "project" as const, item }))]
        .reduce((current, change) => changeWorkspace(current, id, change, now), entries);
      const after = readWorkspaceRecords(next).find((entry) => entry.id === id);
      if (!after?.projects.length && !after?.threads.size) throw new EmptyWorkspace("Nothing would be left in this workspace: the other projects were taken out of it meanwhile.");
      return next;
    });
  }
  async delete(id: string): Promise<void> { await this.change((entries, now) => removeWorkspace(entries, id, now)); }
}
const onlyWorkspaces = (entries: EverywhereSettings): EverywhereSettings => Object.fromEntries(Object.entries(entries).filter(([key]) => isWorkspaceEntry(key)));
