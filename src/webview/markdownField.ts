import type { KeyboardEvent } from "react";
import { continueMarkdownList, formatMarkdown, indentMarkdown, renumberMarkdownList, wrapMarkdownSelection, type MarkdownEdit, type MarkdownFormat } from "../shared/composerEditing";
import { asOneEdit } from "./ownUndo";

/** Native editing commands keep a programmatic change in the focused input's own undo stack; `setRangeText` is the last resort and does not. */
export function insertNatively(input: HTMLTextAreaElement, start: number, end: number, value: string): void {
  const before = input.value; input.setSelectionRange(start, end);
  if (!document.execCommand(value ? "insertText" : "delete", false, value) && input.value === before) input.setRangeText(value, start, end, "end");
}
/** The message box's formatting for a plain field: every change is one undo step of that field. */
export function markdownField(field: () => HTMLTextAreaElement | null, listAssist: boolean) {
  const selected = (input: HTMLTextAreaElement) => ({ start: input.selectionStart, end: input.selectionEnd });
  const apply = (make: (input: HTMLTextAreaElement) => MarkdownEdit | null, structural = false): boolean => {
    const input = field(), edit = input && !input.disabled && !input.readOnly ? make(input) : null;
    if (!input || !edit) return false;
    input.focus();
    asOneEdit(input, () => {
      insertNatively(input, edit.start, edit.end, edit.text); input.setSelectionRange(edit.selection.start, edit.selection.end);
      if (structural && listAssist) apply(() => renumberMarkdownList(input.value, selected(input)));
    });
    return true;
  };
  const format = (kind: MarkdownFormat) => apply((input) => formatMarkdown(input.value, selected(input), kind));
  const indent = (outdent: boolean) => apply((input) => indentMarkdown(input.value, selected(input), outdent, true), true);
  /** Whether the key was one of the message box's editing keys. */
  const key = (event: KeyboardEvent): boolean => {
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey, letter = event.key.toLowerCase();
    if (!plain) return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (letter === "b" || letter === "i") && (format(letter === "b" ? "bold" : "italic"), true);
    return event.key === "Tab" ? apply((input) => indentMarkdown(input.value, selected(input), event.shiftKey), true)
      : event.key === "Enter" && listAssist && apply((input) => continueMarkdownList(input.value, selected(input)), true) || apply((input) => wrapMarkdownSelection(input.value, selected(input), event.key));
  };
  return { format, indent, key };
}
