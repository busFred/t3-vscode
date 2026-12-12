/**
 * `t3-vscode.sendShortcut`, with T3 Code's `sendShortcut` values and default key map (apps/web
 * composer-logic.ts and DEFAULT_KEYBINDINGS). The extension keeps its own follow-up default: the
 * send key queues while an agent works and the opposite shortcut steers.
 */
export const SEND_SHORTCUTS = ["enter", "mod-enter-multiline", "mod-enter"] as const;
export type SendShortcut = typeof SEND_SHORTCUTS[number];
export function resolveSendShortcut(value: unknown): SendShortcut {
  return SEND_SHORTCUTS.includes(value as SendShortcut) ? value as SendShortcut : "enter";
}

/** Whether Enter alone inserts a new line, so sending needs Ctrl/Cmd. */
export function composerRequiresModifier(sendShortcut: SendShortcut | undefined, prompt: string): boolean {
  return sendShortcut === "mod-enter" || (sendShortcut === "mod-enter-multiline" && /[\r\n]/.test(prompt));
}

/**
 * - `send`: send now, or queue while an agent works.
 * - `alternate`: the opposite shortcut; steers while an agent works (queuing when the run cannot steer) and sends otherwise.
 * - `newline`: insert a new line (Markdown list continuation applies).
 */
export type ComposerKeyIntent = "send" | "alternate" | "newline";
export interface ComposerKeyEvent { readonly key: string; readonly shiftKey: boolean; readonly altKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean }
export interface ComposerKeyContext {
  readonly isMac: boolean;
  readonly sendShortcut: SendShortcut | undefined;
  readonly prompt: string;
}

/** What Enter with these modifiers does in the composer; null leaves the key to the textarea. */
export function composerKeyIntent(event: ComposerKeyEvent, context: ComposerKeyContext): ComposerKeyIntent | null {
  if (event.key !== "Enter" || event.altKey) return null;
  const requiresModifier = composerRequiresModifier(context.sendShortcut, context.prompt);
  // Either modifier counts on every platform, as the extension has always accepted both.
  const mod = event.ctrlKey || event.metaKey;
  // When sending needs Ctrl/Cmd, the opposite action moves to Ctrl/Cmd+Shift+Enter.
  if (mod && event.shiftKey) return requiresModifier ? "alternate" : null;
  if (mod) return requiresModifier ? "send" : "alternate";
  if (event.shiftKey) return "newline";
  return requiresModifier ? "newline" : "send";
}

export interface ComposerShortcutHints {
  /** First line of the hint beside Send. */
  readonly primary: string;
  /** Second line of the hint beside Send. */
  readonly secondary: string;
  /** The message box and Send button tooltip. */
  readonly title: string;
}
export function composerShortcutHints(context: { readonly isMac: boolean; readonly sendShortcut: SendShortcut | undefined; readonly prompt: string; readonly running: boolean; readonly canSteer: boolean }): ComposerShortcutHints {
  const mod = context.isMac ? "Cmd" : "Ctrl";
  const requiresModifier = composerRequiresModifier(context.sendShortcut, context.prompt);
  const primary = `${requiresModifier ? `${mod}+Enter` : "Enter"} to ${context.running ? "queue" : "send"}`;
  const newline = `${requiresModifier ? "Enter" : "Shift+Enter"} for a new line`;
  const steer = context.running && context.canSteer ? `${requiresModifier ? `${mod}+Shift+Enter` : `${mod}+Enter`} to steer` : null;
  return { primary, secondary: steer ?? newline, title: [primary, steer, newline].filter(Boolean).join(" · ") };
}

/** A question's own answer field: the send key submits it, the other Enter inserts a new line. */
export function answerKeySubmits(event: ComposerKeyEvent, isMac: boolean, sendShortcut: SendShortcut | undefined, answer: string): boolean {
  const intent = composerKeyIntent(event, { isMac, sendShortcut, prompt: answer });
  return intent === "send" || intent === "alternate";
}
