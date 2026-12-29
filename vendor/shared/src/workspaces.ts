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

const PinValue = Schema.Struct({
  item: Schema.String,
  orderKey: Schema.NullOr(Schema.String),
  /** Kept only while the main window's older pin would be copied again. */
  unpinned: Schema.optionalKey(Schema.Literal(true)),
});
const decodePin = Schema.decodeUnknownOption(PinValue);

/** Dark enough for white letters and icons on all of them. */
export const WORKSPACE_COLORS = {
  teal: "#1f6f73",
  plum: "#7a3b77",
  clay: "#96502f",
  olive: "#666a24",
  slate: "#4d5b6b",
  rose: "#a03a5e",
} as const;
export type WorkspaceColor = keyof typeof WORKSPACE_COLORS;
const COLOR_NAMES = Object.keys(WORKSPACE_COLORS) as ReadonlyArray<WorkspaceColor>;

const isColor = Schema.is(Schema.Literals(COLOR_NAMES));

export interface WorkspaceProjectRecord {
  /** `everywhereProjectKey` when it was added. */
  readonly key: string;
  readonly name: string;
  readonly copies: (typeof ProjectValue.Type)["copies"];
}

export interface WorkspacePin {
  readonly orderKey: string | null;
  readonly pinnedAt: string;
}

/** A workspace as the entries hold it. Threads are `<machine>/<thread>`. */
export interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  /** Only once somebody chose one; `workspaceMark` tells the color of any workspace. */
  readonly color?: WorkspaceColor;
  readonly projects: ReadonlyArray<WorkspaceProjectRecord>;
  readonly threads: ReadonlySet<string>;
  readonly hidden: ReadonlySet<string>;
  /** Its own pins. Null: unpinned here, though the main window's older pin still stands. */
  readonly pins: ReadonlyMap<string, WorkspacePin | null>;
  /**
   * Older pins of the main window are copied here. Null: none is. Absent on a workspace from
   * before workspaces had pins, until an app sets it.
   */
  readonly copiesPinsBefore?: string | null;
}

export type WorkspaceMember = "project" | "thread" | "hidden";

/** One fact at a time, so two computers that change different things both win. */
export type WorkspaceEntryChange =
  | { readonly kind: "name"; readonly name: string }
  | { readonly kind: "color"; readonly color: WorkspaceColor }
  | { readonly kind: "project"; readonly project: WorkspaceProjectRecord }
  | { readonly kind: "thread" | "hidden"; readonly item: string }
  | { readonly kind: "copiesPinsBefore"; readonly time: string | null }
  | {
      readonly kind: "pin";
      readonly item: string;
      readonly orderKey: string | null;
      /**
       * On a copy of the main window's pin: when that one was set. The copy is dated then, so it
       * loses against whatever a person did in the workspace since, on any computer.
       */
      readonly copiedFrom?: string;
    }
  | {
      readonly kind: "unpin";
      readonly item: string;
      /** The main window has it pinned from a time that is still copied. */
      readonly keepsNote: boolean;
    }
  | { readonly kind: "remove"; readonly member: WorkspaceMember; readonly item: string };

/** How many workspaces the tray window and the tray icon's menu show without a further click. */
export const TRAY_SQUARES = 8;

/** The app link that opens a workspace's window, such as `t3code://workspace/<id>`. */
export const workspaceAppLink = (scheme: string, id: string) => `${scheme}://workspace/${id}`;

/** The workspace an app link opens; null for any other link. */
export const readWorkspaceAppLink = (value: string): string | null =>
  /^t3code(?:-[a-z]+)?:\/\/workspace\/([a-zA-Z0-9-]{1,64})\/?$/i.exec(value)?.[1] ?? null;

/** The app link that opens a session, such as `t3code://session/<scoped thread key>`. */
export const sessionAppLink = (scheme: string, threadKey: string) =>
  `${scheme}://session/${encodeURIComponent(threadKey)}`;

/** The scoped thread key of the session an app link opens; null for any other link. */
export function readSessionAppLink(value: string): string | null {
  const key = /^t3code(?:-[a-z]+)?:\/\/session\/([^/?#]{1,600})\/?$/i.exec(value)?.[1];
  try {
    return key === undefined ? null : decodeURIComponent(key);
  } catch {
    return null;
  }
}

/** The app link that opens Usage on its Limits. */
export const usageLimitsAppLink = (scheme: string) => `${scheme}://usage/limits`;

export const isUsageLimitsAppLink = (value: string): boolean =>
  /^t3code(?:-[a-z]+)?:\/\/usage\/limits\/?$/i.test(value);

/** How a workspace is told apart at a glance: its color, and two letters to put on it. */
export function workspaceMark({
  id,
  name,
  color,
}: Pick<WorkspaceRecord, "id" | "name" | "color">): {
  readonly color: string;
  readonly letters: string;
} {
  let index = 0;
  for (const letter of id) {
    index = (index * 31 + (letter.codePointAt(0) ?? 0)) % COLOR_NAMES.length;
  }
  return {
    color: WORKSPACE_COLORS[color ?? COLOR_NAMES[index] ?? "slate"],
    letters: (name.match(/[\p{L}\p{N}]\p{M}*/gu) ?? []).slice(0, 2).join("").toUpperCase(),
  };
}

/** The workspaces nobody deleted, by name. */
export function readWorkspaceRecords(entries: EverywhereSettings): ReadonlyArray<WorkspaceRecord> {
  const found = new Map<
    string,
    {
      name?: string;
      color?: WorkspaceColor;
      projects: Array<WorkspaceProjectRecord>;
      threads: Set<string>;
      hidden: Set<string>;
      pins: Map<string, WorkspacePin | null>;
      copiesPinsBefore?: string | null;
    }
  >();
  for (const [key, { value, setAt }] of Object.entries(entries)) {
    if (value === undefined) continue;
    const parsed = parseWorkspaceEntryKey(key);
    if (parsed === null || entries[`workspace.${parsed.workspaceId}.deleted`]?.value === true) {
      continue;
    }
    let workspace = found.get(parsed.workspaceId);
    if (workspace === undefined) {
      workspace = { projects: [], threads: new Set(), hidden: new Set(), pins: new Map() };
      found.set(parsed.workspaceId, workspace);
    }
    if ("fact" in parsed) {
      if (parsed.fact === "name" && typeof value === "string") workspace.name = value;
      if (parsed.fact === "color" && isColor(value)) workspace.color = value;
      if (parsed.fact === "pins") {
        workspace.copiesPinsBefore = typeof value === "string" ? value : null;
      }
    } else if ("pin" in parsed) {
      const pin = Option.getOrUndefined(decodePin(value));
      if (pin !== undefined) {
        const { item, orderKey, unpinned } = pin;
        workspace.pins.set(item, unpinned ? null : { orderKey, pinnedAt: setAt });
      }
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

/** Pinned in a workspace that shows them, by thread id, whatever machine they are on. */
export const threadsPinnedInWorkspaces = (entries: EverywhereSettings): ReadonlySet<string> =>
  new Set(
    readWorkspaceRecords(entries).flatMap(({ pins, hidden }) =>
      [...pins].flatMap(([item, pin]) =>
        pin === null || hidden.has(item) ? [] : [item.slice(item.indexOf("/") + 1)],
      ),
    ),
  );

/** 64-bit FNV-1a: only told apart within one workspace, and the value names the session. */
function pinToken(item: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(item)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(36);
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
    case "color":
      return setEverywhereEntry(entries, `workspace.${id}.color`, EVERYWHERE, change.color, {
        now,
      });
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
    case "copiesPinsBefore":
      return setEverywhereEntry(entries, `workspace.${id}.pins`, EVERYWHERE, change.time ?? false, {
        now,
      });
    case "pin":
    case "unpin": {
      const { item } = change;
      const key = `workspace.${id}.pin.${pinToken(item)}`;
      const copiedFrom = change.kind === "pin" ? change.copiedFrom : undefined;
      if (copiedFrom !== undefined && entries[key] !== undefined) return entries;
      const value =
        change.kind === "pin"
          ? { item, orderKey: change.orderKey }
          : change.keepsNote
            ? { item, orderKey: null, unpinned: true }
            : undefined;
      return setEverywhereEntry(entries, key, EVERYWHERE, value, {
        now: copiedFrom === undefined ? now : Math.min(now, Date.parse(copiedFrom)),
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
    ...(workspace.color === undefined ? [] : [{ kind: "color" as const, color: workspace.color }]),
    ...workspace.projects.map((project) => ({ kind: "project" as const, project })),
    ...[...workspace.threads].map((item) => ({ kind: "thread" as const, item })),
    ...[...workspace.hidden].map((item) => ({ kind: "hidden" as const, item })),
    ...(workspace.copiesPinsBefore === undefined
      ? []
      : [{ kind: "copiesPinsBefore" as const, time: workspace.copiesPinsBefore }]),
    ...[...workspace.pins].map(([item, pin]) =>
      pin === null
        ? { kind: "unpin" as const, item, keepsNote: true }
        : { kind: "pin" as const, item, orderKey: pin.orderKey },
    ),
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
  const token = pinToken(item);
  return Object.keys(entries).reduce((current, key) => {
    const parsed = parseWorkspaceEntryKey(key);
    if (parsed === null || "fact" in parsed || entries[key]?.value === undefined) return current;
    if ("pin" in parsed) {
      return parsed.pin === token
        ? changeWorkspace(
            current,
            parsed.workspaceId,
            { kind: "unpin", item, keepsNote: false },
            now,
          )
        : current;
    }
    return parsed.member !== "project" && parsed.item === item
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

/** Whether that many more threads can be added, hidden or pinned. */
export const hasRoomForThreads = (entries: EverywhereSettings, count: number) =>
  Object.keys(entries).filter((key) => {
    const parsed = parseWorkspaceEntryKey(key);
    return (
      parsed !== null && !("fact" in parsed) && !("member" in parsed && parsed.member === "project")
    );
  }).length +
    count <=
  MAX_WORKSPACE_THREADS;
