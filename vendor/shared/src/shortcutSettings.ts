import type { ExecutionEnvironmentDescriptor } from "@t3tools/contracts/environment";
import { KeybindingCommand } from "@t3tools/contracts/keybindings";
import * as Schema from "effect/Schema";

export type ShortcutOs = ExecutionEnvironmentDescriptor["platform"]["os"];

const SETTING = /^shortcut\.(darwin|linux|windows|unknown)\.(.+)$/;
const isCommand = Schema.is(KeybindingCommand);

/** Each operating system has its own shortcuts, one setting per command. */
export const shortcutSetting = (os: ShortcutOs, command: KeybindingCommand) =>
  `shortcut.${os}.${command}`;

export function parseShortcutSetting(
  setting: string,
): { readonly os: ShortcutOs; readonly command: KeybindingCommand } | null {
  const [, os, command] = SETTING.exec(setting) ?? [];
  return os !== undefined && isCommand(command) ? { os: os as ShortcutOs, command } : null;
}
