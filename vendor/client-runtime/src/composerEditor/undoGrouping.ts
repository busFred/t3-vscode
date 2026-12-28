import { closeHistory, isHistoryTransaction, redoDepth } from "@tiptap/pm/history";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

// Whole-draft rewrites make all edits adjacent; explicit boundaries keep change kinds separate.
export const COMPOSER_UNDO_GROUP_DELAY = 1000;

export type ComposerChangeKind = "insert" | "delete" | "label" | "other";

/** Which way a change went through the undo history. */
export type ComposerHistoryStep = "undo" | "redo";

export function composerHistoryStep(
  tr: Transaction,
  before: EditorState,
  after: EditorState,
): ComposerHistoryStep | undefined {
  if (!isHistoryTransaction(tr)) return undefined;
  return redoDepth(after) > redoDepth(before) ? "undo" : "redo";
}

const CLIPBOARD_EDIT_META = "composerClipboardEdit";
const COMPOSITION_REPLACE_META = "composerCompositionReplace";
const CHANGE_KIND_META = "composerChangeKind";

/** Tag custom paste/cut dispatches; ProseMirror only tags its built-in paths. */
export function markAsClipboardEdit(tr: Transaction, event: "paste" | "cut"): Transaction {
  return tr.setMeta(CLIPBOARD_EDIT_META, event);
}

export function isPasteTransaction(tr: Transaction): boolean {
  return tr.getMeta("uiEvent") === "paste" || tr.getMeta(CLIPBOARD_EDIT_META) === "paste";
}

/** For changes whose steps look like typing: "label" for words in a label, "other" for one of its own. */
export function markChangeKind(tr: Transaction, kind: "label" | "other"): Transaction {
  return tr.setMeta(CHANGE_KIND_META, kind);
}

/** Start a replacement undo group, keeping the IME edits together and prior typing separate. */
export function markAsCompositionReplace(tr: Transaction): Transaction {
  return closeHistory(tr).setMeta(COMPOSITION_REPLACE_META, true);
}

function changeKindOf(tr: Transaction): ComposerChangeKind | null {
  if (!tr.docChanged) return null;
  const uiEvent = tr.getMeta("uiEvent");
  if (uiEvent === "paste" || uiEvent === "drop" || uiEvent === "cut") return "other";
  if (tr.getMeta(CLIPBOARD_EDIT_META) != null) return "other";
  const marked: ComposerChangeKind | undefined = tr.getMeta(CHANGE_KIND_META);
  if (marked) return marked;
  // IME input replaces its own range on each keystroke; it is still typing.
  if (tr.getMeta("composition") != null || tr.getMeta(COMPOSITION_REPLACE_META)) return "insert";
  // Multi-step edits (such as wrapping a selection) are distinct commands, not typing.
  if (tr.steps.length !== 1) return "other";
  const [step] = tr.steps;
  if (!(step instanceof ReplaceStep)) return "other";
  const inserts = step.slice.size > 0;
  const deletes = step.to > step.from;
  return inserts && !deletes ? "insert" : deletes && !inserts ? "delete" : "other";
}

/** Must run before the transaction is applied. */
export function groupUndoByChangeKind(
  tr: Transaction,
  previous: ComposerChangeKind | null,
): ComposerChangeKind | null {
  if (isHistoryTransaction(tr)) return "other";
  const kind = changeKindOf(tr);
  if (kind === null) return previous;
  if (previous !== null && (kind !== previous || kind === "other")) closeHistory(tr);
  return kind;
}
