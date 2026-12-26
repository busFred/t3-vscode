import {
  addEverywhereEntries,
  type EverywhereEntry,
  type EverywhereSettings,
  isWorkspaceEntry,
  parseMachineEntryKey,
} from "@t3tools/contracts/everywhereSettings";
import { canonicalizeJson } from "@t3tools/contracts/canonicalDigest";
import {
  DEFAULT_SERVER_SETTINGS,
  isSharedDeviceSettingTimeAllowed,
  PROJECT_SCOPED_SERVER_SETTING_KEYS,
  type ProjectSettingsOverrides,
  ServerSettings,
  ServerSettingsPatch,
} from "@t3tools/contracts/settings";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import { type RepositoryIdentity, repositoryGroupingKeyOf } from "@t3tools/contracts/environment";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  ACCOUNT_SETTING_DEFAULTS,
  applyAccountSetting,
  changedAccountSetting,
  parseAccountSetting,
  readAccountSetting,
  isAccountNameEntry,
} from "./everywhereAccounts.ts";
import {
  ACCOUNT_SETTING_TRAVEL,
  CLIENT_SETTING_TRAVEL,
  SERVER_SETTING_TRAVEL,
  settingsThatTravel,
  type Travel,
} from "./everywhereSettingLists.ts";
import { withoutSpentWorkspaceEntries } from "./everywhereWorkspaceEntries.ts";
import { normalizeProjectPathForComparison } from "./path.ts";
import { resolveWorktreeCleanup } from "./projectSettings.ts";
import { applyServerSettingsPatch } from "./serverSettings.ts";
import { parseShortcutSetting } from "./shortcutSettings.ts";

type Json = Schema.Json;

const SERVER_SETTINGS: ReadonlySet<string> = new Set(settingsThatTravel(SERVER_SETTING_TRAVEL));

const PROJECT_SETTINGS: ReadonlySet<string> = new Set(
  PROJECT_SCOPED_SERVER_SETTING_KEYS.filter((key) => SERVER_SETTINGS.has(key)),
);

export type EverywhereScope =
  | { readonly kind: "everywhere" }
  | { readonly kind: "machine"; readonly id: string }
  | { readonly kind: "project"; readonly key: string }
  /** One member of a list, such as a project in a workspace. */
  | { readonly kind: "item"; readonly key: string };

export const EVERYWHERE: EverywhereScope = { kind: "everywhere" };

export const everywhereKey = (setting: string, scope: EverywhereScope): string =>
  scope.kind === "everywhere"
    ? setting
    : `${setting}@${scope.kind}:${scope.kind === "machine" ? scope.id : scope.key}`;

export function parseEverywhereKey(key: string): {
  readonly setting: string;
  readonly scope: EverywhereScope;
} {
  const at = key.indexOf("@");
  if (at === -1) return { setting: key, scope: EVERYWHERE };
  const setting = key.slice(0, at);
  const scope = key.slice(at + 1);
  if (scope.startsWith("item:")) {
    return { setting, scope: { kind: "item", key: scope.slice("item:".length) } };
  }
  return scope.startsWith("machine:")
    ? { setting, scope: { kind: "machine", id: scope.slice("machine:".length) } }
    : { setting, scope: { kind: "project", key: scope.slice("project:".length) } };
}

export const isClientSetting = (setting: string) => setting.startsWith("client.");

const travelOf = (setting: string): Travel | undefined => {
  if (isClientSetting(setting)) {
    return (CLIENT_SETTING_TRAVEL as Readonly<Record<string, Travel>>)[
      setting.slice("client.".length)
    ];
  }
  const account = parseAccountSetting(setting);
  return account === null
    ? (SERVER_SETTING_TRAVEL as Readonly<Record<string, Travel>>)[setting]
    : ACCOUNT_SETTING_TRAVEL[account.name];
};

/** Whether an entry of this key gives power; see `Travel`. */
export const isPowerEntry = (key: string) =>
  // One this version does not know may be. A workspace only says what a window shows, and what is
  // said about a machine only ever takes it off a list. An account's name is only shown.
  !isWorkspaceEntry(key) &&
  !isAccountNameEntry(key) &&
  parseMachineEntryKey(key) === null &&
  travelOf(parseEverywhereKey(key).setting) !== "shared";

export const canDifferPerProject = (setting: string) => PROJECT_SETTINGS.has(setting);

/**
 * One key for a project on every machine: its repository, and the folder inside it. A project
 * without a repository exists on one machine only.
 */
export function everywhereProjectKey(project: {
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
  readonly repositoryIdentity?: RepositoryIdentity | null | undefined;
}): string {
  const identity = project.repositoryIdentity;
  if (identity == null) return `folder/${project.projectId}`;
  const repository = repositoryGroupingKeyOf(identity);
  const root = normalizeProjectPathForComparison(identity.rootPath ?? "").replaceAll("\\", "/");
  const folder = normalizeProjectPathForComparison(project.workspaceRoot).replaceAll("\\", "/");
  const prefix = root.endsWith("/") ? root : `${root}/`;
  return root !== "" && folder.startsWith(prefix) && folder.length > prefix.length
    ? `${repository}//${folder.slice(prefix.length)}`
    : repository;
}

export const sameValue = (left: Json | undefined, right: Json | undefined) =>
  left === undefined || right === undefined
    ? left === right
    : canonicalizeJson(left) === canonicalizeJson(right);

/** Two machines never disagree on the winner: an equal time falls back to comparing the text. */
const isNewer = (candidate: EverywhereEntry, current: EverywhereEntry | undefined) =>
  current === undefined ||
  candidate.setAt > current.setAt ||
  (candidate.setAt === current.setAt && canonicalizeJson(candidate) > canonicalizeJson(current));

/** The entries of `from` that `than` lacks or has older. */
export function newerEntries(from: EverywhereSettings, than: EverywhereSettings) {
  return Object.fromEntries(
    Object.entries(from).filter(([key, entry]) => isNewer(entry, than[key])),
  ) as EverywhereSettings;
}

/** How long a dropped note about a removal stays known as dropped; older notes are ignored anyway. */
const NOTE_KEPT_MS = 30 * 24 * 60 * 60 * 1_000;

/** Without what no longer says anything. Every copy drops the same, so it does not come back. */
export function withoutSpentEntries(entries: EverywhereSettings, now: number): EverywhereSettings {
  const isSpent = ([key, entry]: readonly [string, EverywhereEntry]) =>
    entry.value === undefined &&
    parseMachineEntryKey(key)?.fact === "removing" &&
    now - Date.parse(entry.setAt) > NOTE_KEPT_MS;
  const all = Object.entries(entries);
  return withoutSpentWorkspaceEntries(
    all.some(isSpent) ? Object.fromEntries(all.filter((entry) => !isSpent(entry))) : entries,
    now,
  );
}

/**
 * `current` itself when `incoming` brings nothing new. A time over a day ahead waits. Settings
 * this version does not know are not kept: nobody checked who may write them.
 */
export function mergeEverywhere(
  current: EverywhereSettings,
  incoming: EverywhereSettings,
  now: number,
): EverywhereSettings {
  const newer = Object.fromEntries(
    Object.entries(newerEntries(incoming, current)).filter(
      ([key, entry]) => isKnownEntry(key) && isSharedDeviceSettingTimeAllowed(entry.setAt, now),
    ),
  );
  const incomingKeys = Object.keys(newer);
  if (incomingKeys.length === 0) return current;
  const wanted = withoutSpentEntries({ ...current, ...newer }, now);
  const merged = addEverywhereEntries(
    Object.fromEntries(Object.entries(current).filter(([key]) => wanted[key] !== undefined)),
    Object.fromEntries(Object.entries(newer).filter(([key]) => wanted[key] !== undefined)),
  );
  // Others keep sending what is spent here or did not fit.
  return incomingKeys.some((key) => merged[key] === newer[key]) ? merged : current;
}

/** One change on this copy, dated after everything it replaces even when this clock is behind. */
export function setEverywhereEntry(
  entries: EverywhereSettings,
  setting: string,
  scope: EverywhereScope,
  value: Json | undefined,
  options: {
    readonly now: number;
    /** What "everywhere" meant before; kept from the first time it is set. */
    readonly base?: Json | undefined;
  },
): EverywhereSettings {
  const key = everywhereKey(setting, scope);
  const known = [entries[setting], entries[key]].flatMap((entry) =>
    entry !== undefined && isSharedDeviceSettingTimeAllowed(entry.setAt, options.now)
      ? [Date.parse(entry.setAt) + 1]
      : [],
  );
  // Null is a value here too.
  const first = entries[setting]?.base;
  const base = scope.kind !== "everywhere" ? undefined : first === undefined ? options.base : first;
  return {
    ...entries,
    [key]: {
      ...(value === undefined ? {} : { value }),
      setAt: DateTime.formatIso(DateTime.makeUnsafe(Math.max(options.now, ...known))),
      ...(base === undefined ? {} : { base }),
    },
  };
}

/** What applies on a machine, before projects. Undefined while nobody has set it anywhere. */
export const valueOnMachine = (
  entries: EverywhereSettings,
  setting: string,
  machineId: string | null,
): Json | undefined => {
  const own =
    machineId === null
      ? undefined
      : entries[everywhereKey(setting, { kind: "machine", id: machineId })]?.value;
  // Null is a value, such as no fallback model.
  return own === undefined ? entries[setting]?.value : own;
};

/**
 * Keeps a machine's own value the first time it meets a setting others already set everywhere,
 * unless it had what everybody had. The difference is as old as the value it answers, so a choice
 * someone made for this machine since then wins.
 */
export function keepOwnValues(input: {
  readonly known: EverywhereSettings;
  readonly entries: EverywhereSettings;
  readonly machineId: string;
  readonly read: (setting: string) => Json | undefined;
  /** For an installation that never knew a time without `everywhere`. */
  readonly defaultOf?: ((setting: string) => Json | undefined) | undefined;
}): EverywhereSettings {
  const kept: Record<string, EverywhereEntry> = {};
  for (const [setting, entry] of Object.entries(input.entries)) {
    if (entry.value === undefined || setting.includes("@") || isWorkspaceEntry(setting)) continue;
    if (input.known[setting] !== undefined) continue;
    const key = everywhereKey(setting, { kind: "machine", id: input.machineId });
    if (input.entries[key] !== undefined) continue;
    const own = input.read(setting);
    if (
      own === undefined ||
      sameValue(own, entry.value) ||
      sameValue(own, entry.base) ||
      (input.defaultOf !== undefined && sameValue(own, input.defaultOf(setting)))
    ) {
      continue;
    }
    kept[key] = { value: own, setAt: entry.setAt };
  }
  return Object.keys(kept).length === 0 ? input.entries : { ...input.entries, ...kept };
}

type EncodedSettings = { readonly [key: string]: Json | undefined };
const encodeSettingsJson = Schema.encodeSync(Schema.toCodecJson(ServerSettings));
// A settings window reads dozens of settings from the same few objects.
const encodedSettings = new WeakMap<ServerSettings, EncodedSettings>();
function encodeSettings(settings: ServerSettings): EncodedSettings {
  const known = encodedSettings.get(settings);
  if (known !== undefined) return known;
  const encoded = encodeSettingsJson(settings) as EncodedSettings;
  encodedSettings.set(settings, encoded);
  return encoded;
}
const encodeOverrides = (settings: ServerSettings) =>
  (encodeSettings(settings).projectSettingsOverrides ?? {}) as Readonly<Record<string, Json>>;
const decodePatch = Schema.decodeUnknownOption(Schema.toCodecJson(ServerSettingsPatch));

const field = (tree: unknown, path: string): Json | undefined =>
  path
    .split(".")
    .reduce<unknown>(
      (value, key) =>
        value !== null && typeof value === "object"
          ? (value as Record<string, unknown>)[key]
          : undefined,
      tree,
    ) as Json | undefined;

/** Reads settings in the JSON form entries hold. */
function settingReader(settings: ServerSettings) {
  const encoded = encodeSettings(settings);
  const read = (setting: string): Json | undefined =>
    // Unset, the machine follows its older worktree rules; two machines compare by those.
    setting === "worktreeCleanup" && settings.worktreeCleanup === null
      ? ({ mode: "custom", rules: { ...resolveWorktreeCleanup(settings, null) } } as Json)
      : // The encoder leaves out `defaultThreadEnvMode` while it is null.
        (field(encoded, setting) ?? null);
  return (setting: string): Json | undefined => {
    const account = parseAccountSetting(setting);
    return account === null ? read(setting) : readAccountSetting(settings, account);
  };
}

const readDefaultSetting = settingReader(DEFAULT_SERVER_SETTINGS);
/** The value of T3 Code itself. */
export const readDefault = (setting: string): Json | undefined => {
  const account = parseAccountSetting(setting);
  return account === null ? readDefaultSetting(setting) : ACCOUNT_SETTING_DEFAULTS[account.name];
};

const isServerSetting = (setting: string) =>
  SERVER_SETTINGS.has(setting) || parseAccountSetting(setting) !== null;

/** The server's settings, and those of each account the entries name. */
const serverSettingsIn = (entries: EverywhereSettings): ReadonlySet<string> =>
  new Set([
    ...SERVER_SETTINGS,
    ...Object.keys(entries)
      .map((key) => parseEverywhereKey(key).setting)
      .filter((setting) => parseAccountSetting(setting) !== null),
  ]);

/** A server setting's JSON form, for comparing machines. */
export const readServerSetting = (settings: ServerSettings, setting: string): Json | undefined =>
  isServerSetting(setting) ? settingReader(settings)(setting) : undefined;

/** The settings that differ between two states of one server, with their new values. */
export function changedServerSettings(
  before: ServerSettings,
  after: ServerSettings,
): ReadonlyArray<{ readonly setting: string; readonly value: Json }> {
  const was = settingReader(before);
  const is = settingReader(after);
  return [...SERVER_SETTINGS].flatMap((setting) => {
    const value = is(setting);
    return value === undefined || sameValue(was(setting), value) ? [] : [{ setting, value }];
  });
}

/** `settings` as a machine would have them that holds `valueOf` each setting. */
export function withServerSettings(
  settings: ServerSettings,
  valueOf: (setting: string) => Json | undefined,
): ServerSettings {
  let current = settings;
  for (const setting of SERVER_SETTINGS) {
    const value = valueOf(setting);
    if (value === undefined || sameValue(value, settingReader(current)(setting))) continue;
    const patch = serverSettingPatch(setting, value);
    if (patch !== null) current = applyServerSettingsPatch(current, patch);
  }
  return current;
}

/** What a project on this server holds of its own, in the same form. */
export const readProjectSetting = (
  settings: ServerSettings,
  projectId: ProjectId,
  setting: string,
): Json | undefined =>
  PROJECT_SETTINGS.has(setting) && settings.projectSettingsOverrides[projectId] !== undefined
    ? field(encodeOverrides(settings)[projectId], setting)
    : undefined;

/** The ordinary patch for one setting, as a server without `everywhere` takes it. */
export function serverSettingPatch(setting: string, value: Json): ServerSettingsPatch | null {
  if (!SERVER_SETTINGS.has(setting)) return null;
  const patch = setting.split(".").reduceRight<unknown>((inner, key) => ({ [key]: inner }), value);
  return Option.getOrNull(decodePatch(patch));
}

export function projectOverridePatch(
  setting: string,
  value: Json,
): ProjectSettingsOverrides | null {
  const id = "project" as ProjectId;
  const patch = decodePatch({ projectSettingsOverrides: { [id]: { [setting]: value } } });
  return Option.getOrNull(patch)?.projectSettingsOverrides?.[id] ?? null;
}

const isKnownEntry = (key: string) => {
  if (isWorkspaceEntry(key) || isAccountNameEntry(key) || parseMachineEntryKey(key) !== null) {
    return true;
  }
  const { setting, scope } = parseEverywhereKey(key);
  if (scope.kind === "project") return PROJECT_SETTINGS.has(setting);
  return (
    (isClientSetting(setting) && ["shared", "power"].includes(travelOf(setting) ?? "")) ||
    isServerSetting(setting) ||
    parseShortcutSetting(setting) !== null
  );
};

export interface EverywhereHost {
  /** Null until the server has its id; then nothing machine-specific is kept or read. */
  readonly machineId: string | null;
  readonly projects: ReadonlyMap<ProjectId, string>;
  readonly now: number;
  /** False where an administrator's policy decides; the entry is kept but not used here. */
  readonly accepts?: ((setting: string) => boolean) | undefined;
}

/**
 * Settles one write to a server's settings. `after` is `before` with the ordinary part of the
 * patch. A change there to a setting that has an everywhere value, such as from the phone app,
 * becomes this machine's (or project's) difference. Then `incoming` is merged, the newest winning,
 * and every setting takes the value its entries give it here.
 */
export function settleEverywhere(
  before: ServerSettings,
  after: ServerSettings,
  incoming: EverywhereSettings | undefined,
  host: EverywhereHost,
): ServerSettings {
  const known = before.everywhere;
  if (incoming === undefined && Object.keys(known).length === 0) return after;
  let entries = recordOwnChanges(before, after, host);
  if (incoming !== undefined) {
    entries = mergeEverywhere(entries, incoming, host.now);
  }
  if (host.machineId !== null && entries !== known) {
    entries = keepOwnValues({
      known,
      entries,
      machineId: host.machineId,
      // An app's setting is not the server's to answer for.
      read: (setting) => readServerSetting(after, setting),
      defaultOf: after.joinedEverywhereNew ? readDefault : undefined,
    });
  }
  const settled = applyProjectValues(applyMachineValues(after, entries, host), entries, host);
  return settled.everywhere === entries ? settled : { ...settled, everywhere: entries };
}

function recordOwnChanges(
  before: ServerSettings,
  after: ServerSettings,
  host: EverywhereHost,
): EverywhereSettings {
  let entries = before.everywhere;
  if (before === after) return entries;
  const { machineId, now } = host;
  if (machineId !== null) {
    const was = settingReader(before);
    const is = settingReader(after);
    for (const setting of serverSettingsIn(entries)) {
      const account = parseAccountSetting(setting);
      if (account !== null && !changedAccountSetting(before, after, account)) continue;
      const everywhere = valueOnMachine(entries, setting, null);
      if (valueOnMachine(entries, setting, machineId) === undefined) continue;
      const value = is(setting);
      const old = was(setting);
      if (value === undefined || old === undefined || sameValue(old, value)) continue;
      entries = setEverywhereEntry(
        entries,
        setting,
        { kind: "machine", id: machineId },
        sameValue(value, everywhere) ? undefined : value,
        { now },
      );
    }
  }
  for (const { setting, scope, value } of sharedProjectChanges(before, after, host.projects)) {
    entries = setEverywhereEntry(entries, setting, scope, value, { now });
  }
  return entries;
}

/** What an ordinary write changes of a project's differences, which its other copies share. */
export function sharedProjectChanges(
  before: ServerSettings,
  after: ServerSettings,
  projects: EverywhereHost["projects"],
): ReadonlyArray<{
  readonly setting: string;
  readonly scope: EverywhereScope;
  readonly value: Json | undefined;
}> {
  if (before.projectSettingsOverrides === after.projectSettingsOverrides) return [];
  const was = encodeOverrides(before);
  const is = encodeOverrides(after);
  return [...projects].flatMap(([projectId, key]) =>
    [...PROJECT_SETTINGS].flatMap((setting) => {
      const scope: EverywhereScope = { kind: "project", key };
      if (before.everywhere[everywhereKey(setting, scope)] === undefined) return [];
      const value = field(is[projectId], setting);
      return sameValue(field(was[projectId], setting), value) ? [] : [{ setting, scope, value }];
    }),
  );
}

function applyMachineValues(
  settings: ServerSettings,
  entries: EverywhereSettings,
  host: EverywhereHost,
): ServerSettings {
  let current = settings;
  let read = settingReader(current);
  for (const setting of serverSettingsIn(entries)) {
    const value = valueOnMachine(entries, setting, host.machineId);
    if (value === undefined || sameValue(value, read(setting))) continue;
    if (host.accepts?.(setting) === false) continue;
    const account = parseAccountSetting(setting);
    if (account !== null) {
      // The machine does not have this account; its entry waits.
      if (read(setting) === undefined) continue;
      current = applyAccountSetting(current, account, value);
    } else {
      const patch = serverSettingPatch(setting, value);
      if (patch === null) continue;
      current = applyServerSettingsPatch(current, patch);
    }
    read = settingReader(current);
  }
  return current;
}

function applyProjectValues(
  settings: ServerSettings,
  entries: EverywhereSettings,
  host: EverywhereHost,
): ServerSettings {
  const changed: Record<ProjectId, ProjectSettingsOverrides> = {};
  let encoded: Readonly<Record<string, Json>> | undefined;
  for (const [projectId, key] of host.projects) {
    for (const setting of PROJECT_SETTINGS) {
      const entry = entries[everywhereKey(setting, { kind: "project", key })];
      if (entry === undefined || host.accepts?.(setting) === false) continue;
      encoded ??= encodeOverrides(settings);
      if (sameValue(field(encoded[projectId], setting), entry.value)) continue;
      const own: Record<string, unknown> = {
        ...(changed[projectId] ?? settings.projectSettingsOverrides[projectId]),
      };
      if (entry.value === undefined) delete own[setting];
      else {
        const override = projectOverridePatch(setting, entry.value);
        if (override === null) continue;
        Object.assign(own, override);
      }
      changed[projectId] = own;
    }
  }
  return Object.keys(changed).length === 0
    ? settings
    : applyServerSettingsPatch(settings, { projectSettingsOverrides: changed });
}

/** An edit made to the settings file by hand is this machine's own value, like any other change. */
export function keepFileEdits(settings: ServerSettings, host: EverywhereHost): ServerSettings {
  const { machineId, now } = host;
  if (machineId === null || Object.keys(settings.everywhere).length === 0) return settings;
  // What the file should hold, had nobody touched it.
  const expected = applyMachineValues(settings, settings.everywhere, host);
  if (expected === settings) return settings;
  const is = settingReader(settings);
  const should = settingReader(expected);
  let entries = settings.everywhere;
  for (const setting of serverSettingsIn(entries)) {
    const value = is(setting);
    if (value === undefined || sameValue(value, should(setting))) continue;
    if (valueOnMachine(entries, setting, machineId) === undefined) continue;
    const difference = sameValue(value, valueOnMachine(entries, setting, null)) ? undefined : value;
    entries = setEverywhereEntry(entries, setting, { kind: "machine", id: machineId }, difference, {
      now,
    });
  }
  return entries === settings.everywhere ? settings : { ...settings, everywhere: entries };
}
