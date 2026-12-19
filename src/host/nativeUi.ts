/**
 * VS Code's own surfaces for the extension, masked while broadcast mode (beta) is on: what the
 * webview paints over, native notifications, Quick Picks and input boxes show replaced. Callers
 * still get their own items and values back, so only what is drawn changes, and turning the
 * setting off shows everything again on the next draw.
 */
import * as vscode from "vscode";
import { maskSensitiveText } from "../shared/broadcastText.js";

export const broadcastOn = () => vscode.workspace.getConfiguration("t3-vscode").get<boolean>("broadcastMode", false) === true;
export const mask = (text: string) => broadcastOn() ? maskSensitiveText(text) : text;

const maskField = <K extends string>(item: Partial<Record<K, unknown>>, key: K) => typeof item[key] === "string" ? { [key]: maskSensitiveText(item[key] as string) } : {};
/** A display copy of a Quick Pick item; the caller's own object keeps its values. */
export function maskPick<T extends vscode.QuickPickItem>(item: T): T {
  return broadcastOn() ? { ...item, label: maskSensitiveText(item.label), ...maskField(item, "description"), ...maskField(item, "detail") } : item;
}

type Message = (message: string, ...rest: unknown[]) => Thenable<unknown>;
// Options carry `modal`/`detail`; buttons are fixed extension wording.
const maskRest = (rest: unknown[]) => rest.map((entry, index) => index === 0 && entry && typeof entry === "object" && !("title" in entry) && typeof (entry as vscode.MessageOptions).detail === "string"
  ? { ...entry, detail: maskSensitiveText((entry as vscode.MessageOptions).detail!) } : entry);
const message = (show: Message) => (text: string, ...rest: unknown[]) => broadcastOn() ? show(maskSensitiveText(text), ...maskRest(rest)) : show(text, ...rest);
export const showInformationMessage = message(vscode.window.showInformationMessage as Message) as typeof vscode.window.showInformationMessage;
export const showWarningMessage = message(vscode.window.showWarningMessage as Message) as typeof vscode.window.showWarningMessage;
export const showErrorMessage = message(vscode.window.showErrorMessage as Message) as typeof vscode.window.showErrorMessage;

type PickItem = string | vscode.QuickPickItem;
const maskOptions = <O extends { title?: string; placeHolder?: string; prompt?: string }>(options: O | undefined): O | undefined => options && {
  ...options, ...maskField(options, "title"), ...maskField(options, "placeHolder"), ...maskField(options, "prompt") };
async function pickMasked(items: readonly PickItem[] | Thenable<readonly PickItem[]>, options?: vscode.QuickPickOptions, token?: vscode.CancellationToken): Promise<unknown> {
  const originals = await items;
  const shown = originals.map((item) => typeof item === "string" ? { label: maskSensitiveText(item) } : maskPick(item));
  const back = new Map<vscode.QuickPickItem, PickItem>(shown.map((item, index) => [item, originals[index]!]));
  const picked = await vscode.window.showQuickPick(shown, { ...maskOptions(options), canPickMany: options?.canPickMany === true } as vscode.QuickPickOptions & { canPickMany: true }, token);
  return Array.isArray(picked) ? picked.map((item) => back.get(item)) : picked && back.get(picked as vscode.QuickPickItem);
}
export const showQuickPick = ((items: readonly PickItem[] | Thenable<readonly PickItem[]>, options?: vscode.QuickPickOptions, token?: vscode.CancellationToken) =>
  broadcastOn() ? pickMasked(items, options, token) : (vscode.window.showQuickPick as (...args: unknown[]) => Thenable<unknown>)(items, options, token)) as typeof vscode.window.showQuickPick;

/** A prefilled value that holds a detected detail is shown as dots while broadcasting. */
export const showInputBox = ((options?: vscode.InputBoxOptions, token?: vscode.CancellationToken) => {
  if (!options || !broadcastOn()) return vscode.window.showInputBox(options, token);
  const hidden = typeof options.value === "string" && maskSensitiveText(options.value) !== options.value;
  return vscode.window.showInputBox({ ...maskOptions(options), ...(hidden ? { password: true } : {}) }, token);
}) as typeof vscode.window.showInputBox;
