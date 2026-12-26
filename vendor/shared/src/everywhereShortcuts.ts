import { canonicalizeJson } from "@t3tools/contracts/canonicalDigest";
import type { EverywhereSettings } from "@t3tools/contracts/everywhereSettings";
import {
  KeybindingCommand,
  type KeybindingRule,
  type KeybindingShortcut,
  KeybindingValue,
  KeybindingWhen,
  type KeybindingWhenNode,
  MAX_KEYBINDINGS_COUNT,
  type ResolvedKeybindingRule,
} from "@t3tools/contracts/keybindings";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  type EverywhereScope,
  everywhereKey,
  keepOwnValues,
  parseEverywhereKey,
  sameValue,
  setEverywhereEntry,
  valueOnMachine,
} from "./everywhereSettings.ts";
import {
  baseKeybindings,
  changedKeybindingCommands,
  type KeybindingBase,
  sameKeybindingRules,
  type SavedKeybinding,
} from "./keybindingPresets.ts";
import { compileResolvedKeybindingRule } from "./keybindings.ts";
import { parseShortcutSetting, type ShortcutOs, shortcutSetting } from "./shortcutSettings.ts";

export { parseShortcutSetting, type ShortcutOs, shortcutSetting };

type Json = Schema.Json;

/** One of a command's keys, in the spelling all machines and apps compare. */
const Shortcut = Schema.Struct({ key: KeybindingValue, when: Schema.optionalKey(KeybindingWhen) });
export type Shortcut = typeof Shortcut.Type;

/** All keys of a command the user changed; null while it follows the preset. */
export type ShortcutValue = ReadonlyArray<Shortcut> | null;

const decodeValue = Schema.decodeUnknownOption(
  Schema.NullOr(Schema.Array(Shortcut).check(Schema.isMaxLength(MAX_KEYBINDINGS_COUNT))),
);
const isWhen = Schema.is(KeybindingWhen);

/** Undefined for a value this version cannot use, such as a newer one's. */
export function readShortcutValue(
  value: Json | undefined,
  command: KeybindingCommand,
): ShortcutValue | undefined {
  const decoded = Option.getOrUndefined(decodeValue(value));
  return decoded?.every((rule) => compileResolvedKeybindingRule({ ...rule, command }) !== null) ===
    false
    ? undefined
    : decoded;
}

function keyText(shortcut: KeybindingShortcut): string {
  return [
    ...(shortcut.modKey ? ["mod"] : []),
    ...(shortcut.metaKey ? ["meta"] : []),
    ...(shortcut.ctrlKey ? ["ctrl"] : []),
    ...(shortcut.altKey ? ["alt"] : []),
    ...(shortcut.shiftKey ? ["shift"] : []),
    shortcut.key === " " ? "space" : shortcut.key,
  ].join("+");
}

function whenText(node: KeybindingWhenNode): string {
  switch (node.type) {
    case "identifier":
      return node.name;
    case "not":
      return `!(${whenText(node.node)})`;
    case "and":
      return `(${whenText(node.left)} && ${whenText(node.right)})`;
    case "or":
      return `(${whenText(node.left)} || ${whenText(node.right)})`;
  }
}

export function shortcutOf({ shortcut, whenAst }: ResolvedKeybindingRule): Shortcut {
  const key = keyText(shortcut);
  return whenAst === undefined ? { key } : { key, when: whenText(whenAst) };
}

/** `cmd+k` and `meta+k` are the same key. A condition too long in this spelling keeps its own. */
export function toShortcut({ key, command, when }: KeybindingRule): Shortcut {
  const resolved = compileResolvedKeybindingRule({ key, command, when });
  const own = when === undefined ? { key } : { key, when };
  if (resolved === null) return own;
  const shortcut = shortcutOf(resolved);
  return shortcut.when === undefined || isWhen(shortcut.when) ? shortcut : own;
}

const ofCommand = (rules: ReadonlyArray<KeybindingRule>, command: KeybindingCommand) =>
  rules.filter((rule) => rule.command === command);

/** What a command has whose keys are `shortcuts`; the preset's keys count as not changed. */
export function shortcutValue(
  shortcuts: ReadonlyArray<Shortcut>,
  command: KeybindingCommand,
  base: KeybindingBase,
): ShortcutValue {
  const rules = shortcuts.map((shortcut) => ({ ...shortcut, command }));
  return rules.length === 0 || sameKeybindingRules(rules, ofCommand(baseKeybindings(base), command))
    ? null
    : rules.map(toShortcut);
}

/** The keys behind a value. */
export const shownShortcuts = (
  value: ShortcutValue,
  command: KeybindingCommand,
  base: KeybindingBase,
): ReadonlyArray<Shortcut> =>
  value ?? ofCommand(baseKeybindings(base), command).map((rule) => toShortcut(rule));

/** The entries about the shortcuts of one machine: its operating system's, and its own. */
export function shortcutEntries(
  entries: EverywhereSettings,
  os: ShortcutOs,
  machineId: string,
): EverywhereSettings {
  return Object.fromEntries(
    Object.entries(entries).filter(([key]) => {
      const { setting, scope } = parseEverywhereKey(key);
      return (
        parseShortcutSetting(setting)?.os === os &&
        (scope.kind === "everywhere" || (scope.kind === "machine" && scope.id === machineId))
      );
    }),
  );
}

/** How a command was when the keybindings file and the entries last agreed. */
export interface SyncedShortcut {
  /** The command's rules in the file, to notice an edit. */
  readonly inFile: string;
  readonly value: Json;
}

export const shortcutsInFile = (
  saved: ReadonlyArray<SavedKeybinding>,
  command: KeybindingCommand,
): string =>
  canonicalizeJson(
    saved
      .filter(({ rule }) => rule.command === command)
      .map(({ rule, own }) => [rule.key, rule.when ?? null, own === true]),
  );

/**
 * Brings the keybindings file and the entries together. An edit of the file since the last time is
 * this machine's own change; else a changed entry goes into the file. The first time, a machine
 * whose keys differ from what everybody had keeps them as its own.
 */
export function syncShortcuts(input: {
  /** From `shortcutEntries`. */
  readonly entries: EverywhereSettings;
  readonly synced: Readonly<Record<string, SyncedShortcut>>;
  readonly saved: ReadonlyArray<SavedKeybinding>;
  readonly base: KeybindingBase;
  readonly os: ShortcutOs;
  readonly machineId: string;
  /** For an installation that never knew a time without `everywhere`. */
  readonly isNew: boolean;
  readonly now: number;
}): {
  readonly entries: EverywhereSettings;
  /** What every command with an entry has now. */
  readonly values: ReadonlyMap<KeybindingCommand, ShortcutValue>;
  /** Those of them the file does not hold yet. */
  readonly toWrite: ReadonlySet<KeybindingCommand>;
} {
  const { synced, saved, base, machineId, now } = input;
  const scope: EverywhereScope = { kind: "machine", id: machineId };
  const changed = changedKeybindingCommands(saved);
  const own = (command: KeybindingCommand): ShortcutValue =>
    changed.has(command)
      ? shortcutValue(
          ofCommand(
            saved.map(({ rule }) => rule),
            command,
          ).map(toShortcut),
          command,
          base,
        )
      : null;
  const commandOf = (key: string) => parseShortcutSetting(parseEverywhereKey(key).setting)?.command;
  const usable = Object.fromEntries(
    Object.entries(input.entries).filter(([key, { value }]) => {
      const command = commandOf(key);
      return (
        command !== undefined &&
        (value === undefined || readShortcutValue(value, command) !== undefined)
      );
    }),
  );
  const known = Object.fromEntries(
    Object.entries(usable).filter(([key]) => Object.hasOwn(synced, commandOf(key) ?? "")),
  );
  let entries = keepOwnValues({
    known,
    entries: usable,
    machineId,
    read: (setting) => {
      const command = commandOf(setting);
      return command === undefined ? undefined : own(command);
    },
    defaultOf: input.isNew ? () => null : undefined,
  });

  const values = new Map<KeybindingCommand, ShortcutValue>();
  const toWrite = new Set<KeybindingCommand>();
  for (const command of new Set(Object.keys(usable).flatMap((key) => commandOf(key) ?? []))) {
    const setting = shortcutSetting(input.os, command);
    let value = readShortcutValue(valueOnMachine(entries, setting, machineId), command);
    if (value === undefined) continue;
    const before = synced[command];
    const inFile = own(command);
    if (!sameValue(inFile, value)) {
      if (before !== undefined && before.inFile !== shortcutsInFile(saved, command)) {
        const everywhere = entries[everywhereKey(setting, { kind: "everywhere" })]?.value;
        entries = setEverywhereEntry(
          entries,
          setting,
          scope,
          sameValue(inFile, everywhere) ? undefined : inFile,
          { now },
        );
        value = inFile;
      } else if (before === undefined || !sameValue(before.value, value)) {
        toWrite.add(command);
      }
    }
    values.set(command, value);
  }
  return { entries: { ...input.entries, ...entries }, values, toWrite };
}
