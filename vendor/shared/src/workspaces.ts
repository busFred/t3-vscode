import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  type EverywhereSettings,
  MAX_WORKSPACE_ENTRIES,
  parseWorkspaceEntryKey,
} from "@t3tools/contracts/everywhereSettings";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { EVERYWHERE, setEverywhereEntry } from "./everywhereSettings.ts";
import { withoutSpentWorkspaceEntries } from "./everywhereWorkspaceEntries.ts";

const MAX_NAME_LENGTH = 200;
const MAX_COPIES = 12;

const ProjectValue = Schema.Struct({
  name: Schema.String,
  copies: Schema.Array(
    Schema.Struct({ machine: EnvironmentId, label: Schema.String, projectId: ProjectId }),
  ),
});
const decodeProject = Schema.decodeUnknownOption(ProjectValue);

export interface WorkspaceProjectRecord {
  /** `everywhereProjectKey` when it was added. */
  readonly key: string;
  readonly name: string;
  readonly copies: (typeof ProjectValue.Type)["copies"];
}

/** A workspace as the entries hold it. Threads are `<machine>/<thread>`. */
export interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly projects: ReadonlyArray<WorkspaceProjectRecord>;
  readonly threads: ReadonlySet<string>;
  readonly hidden: ReadonlySet<string>;
}

export type WorkspaceMember = "project" | "thread" | "hidden";

/** One fact at a time, so two computers that change different things both win. */
export type WorkspaceEntryChange =
  | { readonly kind: "name"; readonly name: string }
  | { readonly kind: "project"; readonly project: WorkspaceProjectRecord }
  | { readonly kind: "thread" | "hidden"; readonly item: string }
  | { readonly kind: "remove"; readonly member: WorkspaceMember; readonly item: string };

/** The workspaces nobody deleted, by name. */
export function readWorkspaceRecords(entries: EverywhereSettings): ReadonlyArray<WorkspaceRecord> {
  const found = new Map<
    string,
    {
      name?: string;
      projects: Array<WorkspaceProjectRecord>;
      threads: Set<string>;
      hidden: Set<string>;
    }
  >();
  for (const [key, { value }] of Object.entries(entries)) {
    if (value === undefined) continue;
    const parsed = parseWorkspaceEntryKey(key);
    if (parsed === null || entries[`workspace.${parsed.workspaceId}.deleted`]?.value === true) {
      continue;
    }
    let workspace = found.get(parsed.workspaceId);
    if (workspace === undefined) {
      workspace = { projects: [], threads: new Set(), hidden: new Set() };
      found.set(parsed.workspaceId, workspace);
    }
    if ("fact" in parsed) {
      if (parsed.fact === "name" && typeof value === "string") workspace.name = value;
    } else if (parsed.member === "project") {
      const project = Option.getOrUndefined(decodeProject(value));
      if (project !== undefined) workspace.projects.push({ key: parsed.item, ...project });
    } else {
      (parsed.member === "thread" ? workspace.threads : workspace.hidden).add(parsed.item);
    }
  }
  return (
    [...found]
      // Members can arrive before the name, which every workspace has.
      .flatMap(([id, { name, ...members }]) =>
        name === undefined ? [] : [{ id, name, ...members }],
      )
      .map((workspace) => ({
        ...workspace,
        projects: [...workspace.projects].sort(
          (left, right) => left.name.localeCompare(right.name) || left.key.localeCompare(right.key),
        ),
      }))
      .sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id))
  );
}

export function changeWorkspace(
  entries: EverywhereSettings,
  id: string,
  change: WorkspaceEntryChange,
  now: number,
): EverywhereSettings {
  const set = (member: WorkspaceMember, item: string, value: Schema.Json | undefined) =>
    setEverywhereEntry(entries, `workspace.${id}.${member}`, { kind: "item", key: item }, value, {
      now,
    });
  switch (change.kind) {
    case "name":
      return setEverywhereEntry(
        entries,
        `workspace.${id}.name`,
        EVERYWHERE,
        change.name.slice(0, MAX_NAME_LENGTH),
        { now },
      );
    case "project": {
      const { key, name, copies } = change.project;
      return set("project", key, {
        name: name.slice(0, MAX_NAME_LENGTH),
        copies: copies.slice(0, MAX_COPIES).map((copy) => ({
          ...copy,
          label: copy.label.slice(0, MAX_NAME_LENGTH),
        })),
      });
    }
    case "remove":
      return set(change.member, change.item, undefined);
    default:
      return set(change.kind, change.item, true);
  }
}

/** Everything a workspace is, dated now: a new one, or one brought back after deleting it. */
export function writeWorkspace(
  entries: EverywhereSettings,
  workspace: WorkspaceRecord,
  now: number,
): EverywhereSettings {
  const { id } = workspace;
  const changes: ReadonlyArray<WorkspaceEntryChange> = [
    { kind: "name", name: workspace.name },
    ...workspace.projects.map((project) => ({ kind: "project" as const, project })),
    ...[...workspace.threads].map((item) => ({ kind: "thread" as const, item })),
    ...[...workspace.hidden].map((item) => ({ kind: "hidden" as const, item })),
  ];
  const deletedKey = `workspace.${id}.deleted`;
  const alive =
    entries[deletedKey] === undefined
      ? entries
      : setEverywhereEntry(entries, deletedKey, EVERYWHERE, undefined, { now });
  return changes.reduce((current, change) => changeWorkspace(current, id, change, now), alive);
}

export function removeWorkspace(
  entries: EverywhereSettings,
  id: string,
  now: number,
): EverywhereSettings {
  return withoutSpentWorkspaceEntries(
    setEverywhereEntry(entries, `workspace.${id}.deleted`, EVERYWHERE, true, { now }),
    now,
  );
}

/** A deleted thread is not a member of anything. */
export function forgetThread(
  entries: EverywhereSettings,
  item: string,
  now: number,
): EverywhereSettings {
  return Object.keys(entries).reduce((current, key) => {
    const parsed = parseWorkspaceEntryKey(key);
    return parsed !== null &&
      "member" in parsed &&
      parsed.member !== "project" &&
      parsed.item === item &&
      entries[key]?.value !== undefined
      ? changeWorkspace(
          current,
          parsed.workspaceId,
          { kind: "remove", member: parsed.member, item },
          now,
        )
      : current;
  }, entries);
}

/** The rest is kept for names and projects, which must always fit. */
export const MAX_WORKSPACE_THREADS = (MAX_WORKSPACE_ENTRIES * 3) / 4;

/** Whether that many more threads can be added or hidden. */
export const hasRoomForThreads = (entries: EverywhereSettings, count: number) =>
  Object.keys(entries).filter((key) => {
    const parsed = parseWorkspaceEntryKey(key);
    return parsed !== null && "member" in parsed && parsed.member !== "project";
  }).length +
    count <=
  MAX_WORKSPACE_THREADS;
