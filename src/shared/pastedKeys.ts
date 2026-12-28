/**
 * T3 Code 0.1.17's pasted API keys (#57906, #58912) for the extension's raw-text composer: keys
 * detected in a paste wait as chips outside the draft and its undo history until the user secures,
 * removes or pastes them, so a key never lands in the draft unless the user asks for that.
 */
import { detectPastedSecret, detectPastedSecrets, pastedSecretReference, pastedSecretReferenceFiles } from "@t3tools/client-runtime/secret-request";
import type { MarkdownEdit } from "./composerEditing.js";
import type { TextSelection } from "./composerAttachments.js";

export { pastedSecretReference, pastedSecretReferenceFiles };
export interface PastedKey { readonly id: number; readonly name: string; readonly value: string; readonly text: string }
type PastedKeyInput = Omit<PastedKey, "id">;

/** The keys a plain-text paste carries, and the edit that pastes the rest; null leaves the paste to the browser. */
export function pastedKeyEdit(plain: string, selection: TextSelection): { keys: ReadonlyArray<PastedKeyInput>; rest: string; edit: MarkdownEdit | null } | null {
  const paste = detectPastedSecrets(plain);
  if (!paste) return null;
  const end = selection.start + paste.text.length;
  // Nothing left to paste over a collapsed caret is no edit at all, so no empty undo step.
  const edit = paste.text || selection.start !== selection.end ? { start: selection.start, end: selection.end, text: paste.text, selection: { start: end, end } } : null;
  return { keys: paste.secrets.map(({ name, value, text: line }) => ({ name, value, text: line })), rest: paste.text, edit };
}

/**
 * Whether anything in a message has a key: its text, a comment, what was selected in a file, a file's name. For what leaves this computer without a click, so a key counts wherever it stands:
 * in quotes or in code, escaped by the message box, or in the address of a quote.
 */
export function holdsKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(holdsKey);
  if (value && typeof value === "object") return Object.values(value).some(holdsKey);
  if (typeof value !== "string") return false;
  const readable = value.replace(/(?:%[0-9a-f]{2})+/gi, (run) => { try { return decodeURIComponent(run); } catch { return " "; } }).replace(/\\([_*~=-])/g, "$1");
  // A key can have dots and dashes in it, and a sentence can end right behind it.
  const words = [/[^\w.-]+/, /[^\w-]+/].flatMap((between) => readable.split(between)).flatMap((word) => [word, word.replace(/^[._]+|[._]+$/g, "")]).filter((word) => word.length >= 20);
  return detectPastedSecrets([readable, ...new Set(words)].join("\n")) !== null;
}

/** Pending keys whose name a saved reference or an earlier pending key already uses. */
export function duplicateKeyIds(keys: ReadonlyArray<PastedKey>, savedNames: ReadonlyArray<string>): ReadonlySet<number> {
  const seen = new Set(savedNames), duplicates = new Set<number>();
  for (const key of keys) { if (seen.has(key.name)) duplicates.add(key.id); seen.add(key.name); }
  return duplicates;
}

export function keyRenameAllowed(name: string, key: PastedKey, keys: ReadonlyArray<PastedKey>, savedNames: ReadonlyArray<string>): boolean {
  return name !== key.name && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name) && !detectPastedSecret(name)
    && !savedNames.includes(name) && !keys.some((other) => other.name === name);
}

/** Why the draft cannot be sent while keys wait, in T3's words. */
export function pendingKeysBlock(keys: ReadonlyArray<PastedKey>, savedNames: ReadonlyArray<string>): string | null {
  if (!keys.length) return null;
  return duplicateKeyIds(keys, savedNames).size ? "Resolve duplicate key names before sending." : "Secure or remove pending keys before sending.";
}

/** Appends `insertion` at the end of the draft, after a separator when the draft does not end in one. */
export function appendEdit(text: string, insertion: string, separator = " "): MarkdownEdit {
  const lead = text && !/\s$/.test(text) ? separator : "";
  const end = text.length + lead.length + insertion.length;
  return { start: text.length, end: text.length, text: lead + insertion, selection: { start: end, end } };
}

/** References for the keys just stored, skipping names the draft already references. */
export function savedKeyReferences(text: string, saved: ReadonlyArray<{ key: PastedKey; file: string }>): { edit: MarkdownEdit | null; inserted: ReadonlyArray<PastedKey> } {
  const live = new Set(pastedSecretReferenceFiles(text).map((ref) => ref.name));
  const ready = saved.filter(({ key }) => !live.has(key.name));
  if (!ready.length) return { edit: null, inserted: [] };
  return { edit: appendEdit(text, ready.map(({ key, file }) => pastedSecretReference(key.name, file)).join(" ") + " "), inserted: ready.map(({ key }) => key) };
}
