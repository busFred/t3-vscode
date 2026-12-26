import type { KeybindingPreset, KeybindingRule } from "@t3tools/contracts/keybindings";

import {
  compileResolvedKeybindingRule,
  DEFAULT_KEYBINDINGS,
  sameResolvedKeybindingRule,
} from "./keybindings.ts";

/**
 * Keys from https://code.visualstudio.com/docs/reference/default-keybindings, the terminal's from
 * https://code.visualstudio.com/docs/terminal/basics. Each command lists all its rules, and the app
 * shows the last. T3 Code's own key stays as a second one unless another command here takes it.
 */
const VSCODE_KEYBINDINGS: ReadonlyArray<KeybindingRule> = [
  // Browsers keep Ctrl+Shift+P or F1 for themselves here and there, so Ctrl+K stays too.
  { key: "mod+k", command: "commandPalette.toggle", when: "!terminalFocus" },
  { key: "f1", command: "commandPalette.toggle", when: "!terminalFocus" },
  { key: "mod+shift+p", command: "commandPalette.toggle" },
  { key: "mod+shift+p", command: "thread.pin", when: "false" },
  { key: "mod+j", command: "terminal.toggle" },
  { key: "ctrl+`", command: "terminal.toggle" },
  { key: "mod+n", command: "terminal.new", when: "terminalFocus" },
  { key: "ctrl+shift+`", command: "terminal.new", when: "terminalFocus" },
  { key: "mod+d", command: "terminal.split", when: "terminalFocus" },
  { key: "cmd+\\", command: "terminal.split", when: "terminalFocus && isMac" },
  { key: "ctrl+shift+5", command: "terminal.split", when: "terminalFocus && !isMac" },
  {
    key: "mod+alt+shift+o",
    command: "chatPane.openToSide",
    when: "vscodeLayout && !terminalFocus",
  },
  { key: "mod+\\", command: "chatPane.openToSide", when: "vscodeLayout && !terminalFocus" },
  { key: "mod+w", command: "rightPanel.close", when: "!terminalFocus" },
  { key: "ctrl+f4", command: "rightPanel.close", when: "!terminalFocus && isWindows" },
  { key: "mod+d", command: "diff.toggle", when: "!terminalFocus" },
  { key: "ctrl+shift+g", command: "diff.toggle", when: "!terminalFocus" },
  // On a Mac this is Cmd+Shift+G, which the changes above do not take.
  { key: "mod+shift+g", command: "composer.branch", when: "!terminalFocus && isMac" },
  { key: "mod+[", command: "navigation.back", when: "!terminalFocus" },
  { key: "ctrl+-", command: "navigation.back", when: "!terminalFocus && isMac" },
  { key: "ctrl+alt+-", command: "navigation.back", when: "!terminalFocus && isLinux" },
  { key: "alt+arrowleft", command: "navigation.back", when: "!terminalFocus && isWindows" },
  { key: "mod+]", command: "navigation.forward", when: "!terminalFocus" },
  { key: "ctrl+shift+-", command: "navigation.forward", when: "!terminalFocus && !isWindows" },
  { key: "alt+arrowright", command: "navigation.forward", when: "!terminalFocus && isWindows" },
  { key: "mod+shift+m", command: "modelPicker.toggle", when: "!terminalFocus" },
  { key: "mod+alt+.", command: "modelPicker.toggle", when: "!terminalFocus" },
  { key: "mod+shift+a", command: "composer.mode", when: "!terminalFocus" },
  { key: "mod+.", command: "composer.mode", when: "!terminalFocus" },
];

export interface KeybindingBase {
  readonly preset: KeybindingPreset;
  /** The rules saved as "My profile", if any were. */
  readonly profile: ReadonlyArray<KeybindingRule> | undefined;
}

const overDefaults = (rules: ReadonlyArray<KeybindingRule>) => {
  const commands = new Set(rules.map(({ command }) => command));
  return [...DEFAULT_KEYBINDINGS.filter(({ command }) => !commands.has(command)), ...rules];
};

const VSCODE_BASE = overDefaults(VSCODE_KEYBINDINGS);

/** Every shortcut someone has who changed none. */
export function baseKeybindings({
  preset,
  profile,
}: KeybindingBase): ReadonlyArray<KeybindingRule> {
  if (preset === "t3") return DEFAULT_KEYBINDINGS;
  return preset === "profile" && profile ? overDefaults(profile) : VSCODE_BASE;
}

export function sameKeybindingRules(
  left: ReadonlyArray<KeybindingRule>,
  right: ReadonlyArray<KeybindingRule>,
): boolean {
  const compile = (rules: ReadonlyArray<KeybindingRule>) =>
    rules.flatMap((rule) => compileResolvedKeybindingRule(rule) ?? []);
  const [first, second] = [compile(left), compile(right)];
  return (
    first.length === second.length &&
    first.every((rule) => second.some((other) => sameResolvedKeybindingRule(rule, other)))
  );
}

/** A rule of the keybindings file. */
export interface SavedKeybinding {
  readonly rule: KeybindingRule;
  /** Marks a command the user set to T3 Code's own default, which otherwise means "not changed". */
  readonly own?: boolean;
}

/**
 * The commands whose shortcuts the user changed. The file also holds T3 Code's defaults, written
 * there on the first start, so only a difference from those counts, or the mark.
 */
export function changedKeybindingCommands(
  saved: ReadonlyArray<SavedKeybinding>,
): ReadonlySet<KeybindingRule["command"]> {
  const byCommand = new Map<KeybindingRule["command"], SavedKeybinding[]>();
  for (const entry of saved) {
    const entries = byCommand.get(entry.rule.command);
    if (entries) entries.push(entry);
    else byCommand.set(entry.rule.command, [entry]);
  }
  return new Set(
    [...byCommand]
      .filter(
        ([command, entries]) =>
          entries.some(({ own }) => own === true) ||
          !sameKeybindingRules(
            entries.map(({ rule }) => rule),
            DEFAULT_KEYBINDINGS.filter((rule) => rule.command === command),
          ),
      )
      .map(([command]) => command),
  );
}

/**
 * The user's changes over the preset. Later rules win a key, and the file's order is the user's, so
 * what the file has stays in place, and what the preset brings gives way to it.
 */
export function applyKeybindingPreset(
  saved: ReadonlyArray<SavedKeybinding>,
  base: KeybindingBase,
): ReadonlyArray<KeybindingRule> {
  const rules = saved.map(({ rule }) => rule);
  // The file is T3 Code's preset with the changes in place.
  if (base.preset === "t3") return rules;
  const presetRules = baseKeybindings(base);
  const changed = changedKeybindingCommands(saved);
  const inFile = new Set(rules.map(({ command }) => command));
  const ofCommand = (all: ReadonlyArray<KeybindingRule>, command: KeybindingRule["command"]) =>
    all.filter((rule) => rule.command === command);
  const brought = new Set(
    presetRules.flatMap(({ command }) =>
      !changed.has(command) &&
      (!inFile.has(command) ||
        !sameKeybindingRules(
          ofCommand(presetRules, command),
          ofCommand(DEFAULT_KEYBINDINGS, command),
        ))
        ? [command]
        : [],
    ),
  );
  const kept = rules.filter(({ command }) => !brought.has(command));
  // A profile can reuse a key of a default it left alone, so it comes after those. The changes made
  // in the app still follow it, as they are at the end of the file.
  const at =
    base.preset === "profile" ? kept.findLastIndex(({ command }) => !changed.has(command)) + 1 : 0;
  return [
    ...kept.slice(0, at),
    ...presetRules.filter(({ command }) => brought.has(command)),
    ...kept.slice(at),
  ];
}
