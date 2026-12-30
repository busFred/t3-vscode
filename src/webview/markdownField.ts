import type { ClipboardEvent, KeyboardEvent } from "react";
import { isPasteAsTextShortcut } from "@t3tools/client-runtime/text-paste";
import { continueMarkdownList, formatMarkdown, indentMarkdown, linkMarkdown, renumberMarkdownList, wrapMarkdownSelection, type MarkdownEdit, type MarkdownFormat } from "../shared/composerEditing";
import { asOneEdit } from "./ownUndo";

/** Native editing commands keep a programmatic change in the focused input's own undo stack; `setRangeText` is the last resort and does not. */
export function insertNatively(input: HTMLTextAreaElement, start: number, end: number, value: string): void {
  const before = input.value; input.setSelectionRange(start, end);
  if (!document.execCommand(value ? "insertText" : "delete", false, value) && input.value === before) input.setRangeText(value, start, end, "end");
}
const isMac = navigator.userAgent.includes("Mac");
/** When Ctrl/Cmd+Shift+V was pressed: its paste stays text. */
let asTextUntil = 0;
/** The message box's formatting for a plain field: every change is one undo step of that field. */
export function markdownField(field: () => HTMLTextAreaElement | null, listAssist: boolean) {
  const selected = (input: HTMLTextAreaElement) => ({ start: input.selectionStart, end: input.selectionEnd });
  const apply = (make: (input: HTMLTextAreaElement) => MarkdownEdit | null, structural = false, input = field()): boolean => {
    const edit = input && !input.disabled && !input.readOnly ? make(input) : null;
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
    if (isPasteAsTextShortcut(event, isMac)) asTextUntil = Date.now() + 1000;
    const plain = !event.altKey && !event.ctrlKey && !event.metaKey, letter = event.key.toLowerCase();
    if (!plain) return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (letter === "b" || letter === "i") && (format(letter === "b" ? "bold" : "italic"), true);
    return event.key === "Tab" ? apply((input) => indentMarkdown(input.value, selected(input), event.shiftKey), true)
      : event.key === "Enter" && listAssist && apply((input) => continueMarkdownList(input.value, selected(input)), true) || apply((input) => wrapMarkdownSelection(input.value, selected(input), event.key));
  };
  /** An address pasted over marked words makes them its link, as in the message box. What cannot be one is left to the browser. */
  const paste = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
    const input = event.currentTarget, address = event.clipboardData.getData("text/plain").trim(), asText = Date.now() < asTextUntil; asTextUntil = 0;
    if (asText || !linkMarkdown(input.value, selected(input), address)) return;
    event.preventDefault();
    // VS Code pastes through execCommand, which refuses another one inside it. A key that comes first may take the marked words.
    setTimeout(() => { if (input.isConnected) apply(() => linkMarkdown(input.value, selected(input), address) ?? { ...selected(input), text: address, selection: { start: input.selectionStart + address.length, end: input.selectionStart + address.length } }, false, input); }, 0);
  };
  return { format, indent, key, paste };
}
