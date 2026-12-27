import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { AuthSessionId, EnvironmentId } from "./baseSchemas.ts";

const MAX_ENTRIES = 4_000;
const MAX_KEY_LENGTH = 640;
const MAX_VALUE_BYTES = 64 * 1024;
const MAX_TOTAL_BYTES = 512 * 1024;
/** Workspaces have a share of their own, so hiding many threads never pushes out a setting. */
export const MAX_WORKSPACE_ENTRIES = 1_000;
const MAX_SMALL_VALUE_BYTES = 4 * 1024;
const MAX_WORKSPACE_BYTES = 256 * 1024;

const encoder = new TextEncoder();
const bytes = (value: unknown) => encoder.encode(JSON.stringify(value) ?? "").length;

const SetAt = Schema.String.check(
  Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
  Schema.makeFilter((value) => {
    const time = DateTime.make(value);
    return Option.isSome(time) && DateTime.formatIso(time.value) === value;
  }),
);

export const EverywhereEntry = Schema.Struct({
  /** The setting's JSON form. Absent on a machine or project: the same as everywhere again. */
  value: Schema.optionalKey(Schema.Json),
  setAt: SetAt,
  /**
   * Only on a value for everywhere: what counted as "everywhere" before anyone set it. A machine
   * that meets the setting for the first time follows when it holds this, else keeps its own value.
   */
  base: Schema.optionalKey(Schema.Json),
});
export type EverywhereEntry = typeof EverywhereEntry.Type;

/**
 * Settings by where they apply: `wordWrap` everywhere, `wordWrap@machine:<environment id>` and
 * `wordWrap@project:<project key>` for differences. `client.` marks an app's own setting. Every
 * server and app keeps a copy, and the newest `setAt` of each key wins.
 */
const Entries = Schema.Record(Schema.String, EverywhereEntry);

const KEY = /^[a-z][a-zA-Z0-9._-]{0,95}(@(machine|project):.+)?$/s;
/**
 * One entry for each fact, so two computers that change different things both win. An item is a
 * project's key, or `<machine>/<thread>`. A pin names its session in the value: versions that do not
 * know pins refuse a whole update with an unknown `@item:` in it, but keep any plain key.
 */
const WORKSPACE_KEY =
  /^workspace\.([a-zA-Z0-9-]{1,64})\.(?:(name|color|deleted|pins)|pin\.([a-z0-9]{1,16})|(project|thread|hidden)@item:(.+))$/s;

export type WorkspaceEntryKey =
  | { readonly workspaceId: string; readonly fact: "name" | "color" | "deleted" | "pins" }
  | { readonly workspaceId: string; readonly pin: string }
  | {
      readonly workspaceId: string;
      readonly member: "project" | "thread" | "hidden";
      readonly item: string;
    };

export function parseWorkspaceEntryKey(key: string): WorkspaceEntryKey | null {
  const match = WORKSPACE_KEY.exec(key);
  if (match === null) return null;
  const [, workspaceId = "", fact, pin, member, item = ""] = match;
  if (pin !== undefined) return { workspaceId, pin };
  return fact === undefined
    ? { workspaceId, member: member as "project" | "thread" | "hidden", item }
    : { workspaceId, fact: fact as "name" | "color" | "deleted" | "pins" };
}
export const isWorkspaceEntry = (key: string) => WORKSPACE_KEY.test(key);
/**
 * What the user's machines tell each other about one of them, by its id: `removed`, true until it
 * is added again, and `removing`, the note about a removal still going on.
 */
const MACHINE_KEY = /^machine\.(removed|removing)@item:(.+)$/s;

export interface MachineEntryKey {
  readonly fact: "removed" | "removing";
  readonly machineId: string;
}

export const machineEntryKey = ({ fact, machineId }: MachineEntryKey) =>
  `machine.${fact}@item:${machineId}`;

export function parseMachineEntryKey(key: string): MachineEntryKey | null {
  const [, fact, machineId] = MACHINE_KEY.exec(key) ?? [];
  return fact === undefined || machineId === undefined
    ? null
    : { fact: fact as MachineEntryKey["fact"], machineId };
}

const isEntry = Schema.is(EverywhereEntry);
const fits = (key: string, entry: EverywhereEntry) =>
  key.length <= MAX_KEY_LENGTH &&
  (kindOf(key) === "settings"
    ? KEY.test(key) && bytes(entry) <= MAX_VALUE_BYTES
    : bytes(entry) <= MAX_SMALL_VALUE_BYTES);

const kindOf = (key: string) =>
  isWorkspaceEntry(key)
    ? "workspaces"
    : parseMachineEntryKey(key) === null
      ? "settings"
      : "machines";

/**
 * What finds room first: values for everywhere, which are few, before differences, of which there
 * can be any number. What a workspace is, then its projects, then single threads. That a machine
 * is removed before the note about how far it is.
 */
const rankOf = (key: string) => {
  const machine = parseMachineEntryKey(key);
  if (machine !== null) return machine.fact === "removed" ? 0 : 1;
  const parsed = parseWorkspaceEntryKey(key);
  if (parsed === null) return key.includes("@") ? 1 : 0;
  if ("fact" in parsed) return 0;
  return "member" in parsed && parsed.member === "project" ? 1 : 2;
};
const byRankThenNewest = (
  [leftKey, left]: readonly [string, EverywhereEntry],
  [rightKey, right]: readonly [string, EverywhereEntry],
) => rankOf(leftKey) - rankOf(rightKey) || right.setAt.localeCompare(left.setAt);
const SHARES = [
  { of: "settings", entries: MAX_ENTRIES, bytes: MAX_TOTAL_BYTES },
  { of: "workspaces", entries: MAX_WORKSPACE_ENTRIES, bytes: MAX_WORKSPACE_BYTES },
  { of: "machines", entries: 500, bytes: 128 * 1024 },
] as const;
const shareOf = (entries: EverywhereSettings, share: (typeof SHARES)[number]) =>
  Object.entries(entries).filter(([key]) => kindOf(key) === share.of);

export const EverywhereSettings = Entries.check(
  Schema.makeFilter((entries) =>
    SHARES.every((share) => {
      const own = shareOf(entries, share);
      return (
        own.length <= share.entries &&
        own.every(([key, entry]) => fits(key, entry)) &&
        bytes(Object.fromEntries(own)) <= share.bytes
      );
    }),
  ),
);
export type EverywhereSettings = typeof Entries.Type;
const isEverywhereSettings: (entries: EverywhereSettings) => boolean =
  Schema.is(EverywhereSettings);

/** Of each share, what other copies may fill; the rest is for choices made on this copy. */
const INCOMING_PART = 7 / 8;
/** That the user removed a machine may use all of its share, also when another copy brings it. */
const partFor = (key: string, entry: EverywhereEntry) =>
  parseMachineEntryKey(key)?.fact === "removed" && entry.value === true ? 1 : INCOMING_PART;

/**
 * `current` with those of `incoming` that fit, the newest first. Nothing is ever dropped to make
 * room: a machine's own difference may be what keeps an everywhere value from applying to it.
 */
export function addEverywhereEntries(
  current: EverywhereSettings,
  incoming: EverywhereSettings,
): EverywhereSettings {
  const next: Record<string, EverywhereEntry> = { ...current };
  for (const share of SHARES) {
    const own = shareOf(current, share);
    let count = own.length;
    let total = own.reduce((sum, [key, entry]) => sum + bytes({ [key]: entry }), 2);
    for (const [key, entry] of shareOf(incoming, share).sort(byRankThenNewest)) {
      const before = current[key];
      const part = partFor(key, entry);
      const more = bytes({ [key]: entry }) - (before === undefined ? 0 : bytes({ [key]: before }));
      if (
        !fits(key, entry) ||
        (before === undefined && count >= share.entries * part) ||
        (more > 0 && total + more > share.bytes * part)
      ) {
        continue;
      }
      next[key] = entry;
      total += more;
      if (before === undefined) count += 1;
    }
  }
  return next;
}

/** Entries read from outside, within the limits: the oldest are dropped first. */
export function fitEverywhereSettings(entries: EverywhereSettings): EverywhereSettings {
  if (isEverywhereSettings(entries)) return entries;
  const kept: Record<string, EverywhereEntry> = {};
  for (const share of SHARES) {
    let count = 0;
    let total = 2;
    for (const [key, entry] of shareOf(entries, share).sort(byRankThenNewest)) {
      if (count === share.entries) break;
      const size = bytes({ [key]: entry });
      if (!fits(key, entry) || total + size > share.bytes) continue;
      kept[key] = entry;
      count += 1;
      total += size;
    }
  }
  return kept;
}

/** Drops an entry it cannot read, so a hand edit or a newer version cannot reset all settings. */
export const ReadableEverywhereSettings = Schema.Record(Schema.String, Schema.Unknown).pipe(
  Schema.decodeTo(
    Entries,
    SchemaTransformation.transform<EverywhereSettings, Readonly<Record<string, unknown>>>({
      decode: (raw) => {
        const readable: Record<string, EverywhereEntry> = {};
        for (const [key, entry] of Object.entries(raw)) if (isEntry(entry)) readable[key] = entry;
        return fitEverywhereSettings(readable);
      },
      encode: (entries) => entries,
    }),
  ),
);

/** Who asks, only for finding this machine's own link to it. */
export const PeerLinkEverywhereRequest = Schema.Struct({
  environmentId: Schema.optionalKey(EnvironmentId),
});

/** What a machine that links here fetches, to keep what is newer. */
export const PeerLinkEverywhereResponse = Schema.Struct({
  entries: ReadableEverywhereSettings,
  /** The session this machine's link to the asking one has there, which that one can look up. */
  linkSessionId: Schema.optionalKey(AuthSessionId),
});
export type PeerLinkEverywhereResponse = typeof PeerLinkEverywhereResponse.Type;
