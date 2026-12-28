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
 * - `next`: the opposite shortcut in an idle session: send, then open the next session in the list (T3 Code #49032).
 * - `close`: Alt+Enter in an editor tab: send or queue, then close the tab (`composer.sendAndCloseTab` of T3 Code).
 * - `sendQueuedNow`: Send now on the first queued message (T3 Code #49707).
 * - `newline`: insert a new line (Markdown list continuation applies).
 */
export type ComposerKeyIntent = "send" | "alternate" | "next" | "close" | "sendQueuedNow" | "newline";
export interface ComposerKeyEvent { readonly key: string; readonly shiftKey: boolean; readonly altKey: boolean; readonly ctrlKey: boolean; readonly metaKey: boolean }
export interface ComposerKeyContext {
  readonly isMac: boolean;
  readonly sendShortcut: SendShortcut | undefined;
  readonly prompt: string;
  readonly running: boolean;
  /** A chat whose conversation starts with this message has no list position to advance from. */
  readonly isNewChat: boolean;
  readonly hasQueued: boolean;
  /** The chat is in an editor tab, which can close. */
  readonly hasTab?: boolean;
  /** No text, reference or attachment to send. */
  readonly composerEmpty: boolean;
}

/** What Enter with these modifiers does in the composer; null leaves the key to the textarea. */
export function composerKeyIntent(event: ComposerKeyEvent, context: ComposerKeyContext): ComposerKeyIntent | null {
  if (event.key !== "Enter") return null;
  if (event.altKey) return context.hasTab && !event.ctrlKey && !event.metaKey && !event.shiftKey ? "close" : null;
  const requiresModifier = composerRequiresModifier(context.sendShortcut, context.prompt);
  // Ctrl+Enter is Send now for the first queued message: on macOS always, since Cmd sends there;
  // elsewhere only with nothing to send, so a typed message keeps Ctrl+Enter.
  if (event.ctrlKey && !event.metaKey && !event.shiftKey && context.hasQueued && (context.isMac || context.composerEmpty)) return "sendQueuedNow";
  // Either modifier counts on every platform, as the extension has always accepted both.
  const mod = event.ctrlKey || event.metaKey;
  const opposite: ComposerKeyIntent = context.running || context.isNewChat ? "alternate" : "next";
  if (mod && event.shiftKey) {
    // Ctrl/Cmd+Shift+Enter is Send now for the queue, unless sending needs the modifier: then the opposite
    // action moves here and only an empty composer leaves the chord to the queue.
    if (!requiresModifier) return context.hasQueued ? "sendQueuedNow" : null;
    return context.composerEmpty && context.hasQueued ? "sendQueuedNow" : opposite;
  }
  if (mod) return requiresModifier ? "send" : opposite;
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
export function composerShortcutHints(context: { readonly isMac: boolean; readonly sendShortcut: SendShortcut | undefined; readonly prompt: string; readonly running: boolean; readonly canSteer: boolean; readonly isNewChat: boolean }): ComposerShortcutHints {
  const mod = context.isMac ? "Cmd" : "Ctrl";
  const requiresModifier = composerRequiresModifier(context.sendShortcut, context.prompt);
  const opposite = requiresModifier ? `${mod}+Shift+Enter` : `${mod}+Enter`;
  const primary = `${requiresModifier ? `${mod}+Enter` : "Enter"} to ${context.running ? "queue" : "send"}`;
  const newline = `${requiresModifier ? "Enter" : "Shift+Enter"} for a new line`;
  const steer = context.running && context.canSteer ? `${opposite} to steer` : null;
  const next = !context.running && !context.isNewChat ? `${opposite} to send and open the next session` : null;
  return { primary, secondary: steer ?? newline, title: [primary, steer, newline, next].filter(Boolean).join(" · ") };
}

/** Send now's key caps on the first queued message, as T3 Code shows them. */
export function sendQueuedNowKeys(isMac: boolean): readonly string[] { return [isMac ? "⌃" : "Ctrl", "↵"]; }

/** A question's own answer field: the send key submits it, the other Enter inserts a new line. */
export function answerKeySubmits(event: ComposerKeyEvent, isMac: boolean, sendShortcut: SendShortcut | undefined, answer: string): boolean {
  const intent = composerKeyIntent(event, { isMac, sendShortcut, prompt: answer, running: false, isNewChat: true, hasQueued: false, composerEmpty: !answer.trim() });
  return intent === "send" || intent === "alternate";
}
