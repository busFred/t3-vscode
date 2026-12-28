/** The user's own words in a label, edited where they stand. Adapted from T3 Code `apps/web/src/components/chat/LabelWords.tsx`. */
import { useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { splitsSurrogatePair } from "@t3tools/shared/assistantCitations";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { assistantCitationsToPlainText } from "../../shared/messageCitations";

export interface LabelEdits {
  readonly editable: () => boolean;
  /** The words change with each key, so the draft always holds them. False when the label is not there any more, or cannot change now. */
  readonly write: (words: string, isPaste: boolean) => boolean;
  /** Tells the message box that its cursor is here now. */
  readonly enter: () => void;
  /** `skipsSpace` also passes the space that a new label brings along, to go on writing. */
  readonly leave: (to: "before" | "behind", skipsSpace?: boolean) => void;
  /** Goes to the line of text above or below, when `y` is in one. */
  readonly leaveToLine: (x: number, y: number, otherwise: "before" | "behind") => void;
  /** Keys that belong to the message, not to these words, such as the one that sends it. */
  readonly pass: (event: globalThis.KeyboardEvent) => boolean;
}
/** Keeps the pencil of a label on the line of its last word. */
export const NO_BREAK = "\u2060";
/** What a copied label shows. Its picture or quote can't stand in the words of another one. */
export const shownWords = (copied: string): string => assistantCitationsToPlainText(replaceComposerContextReferences(copied, ({ label }) => label, false));
/** The same for a text field of its own, whose undo goes on. */
export function pasteShownWords(event: ClipboardEvent<HTMLTextAreaElement>): void {
  const text = event.clipboardData.getData("text/plain"), shown = shownWords(text); if (shown === text) return;
  const field = event.currentTarget; event.preventDefault();
  // VS Code pastes through execCommand, which refuses another one inside it.
  setTimeout(() => { if (!field.isConnected) return; field.focus(); field.ownerDocument.execCommand("insertText", false, shown); }, 0);
}
const ONE_LINE = /\s*[\r\n]+\s*/g, WORDS = "[data-label-words]", isMac = navigator.userAgent.includes("Mac");
export const labelWordsOf = (target: EventTarget | null): HTMLElement | null => target instanceof Element ? target.closest<HTMLElement>(WORDS) : null;

function readCaret(field: HTMLElement): { readonly start: number; readonly end: number } | null {
  const selection = field.ownerDocument.getSelection(); if (!selection?.rangeCount || !field.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0), before = range.cloneRange(); before.selectNodeContents(field); before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length; return { start, end: start + range.toString().length };
}
function placeCaret(field: HTMLElement, offset: number): void {
  const text = field.firstChild; field.ownerDocument.getSelection()?.collapse(text ?? field, text ? Math.min(offset, text.textContent?.length ?? 0) : 0);
}
interface CaretMove { readonly isBack: boolean; readonly granularity: "character" | "word" | "line" | "lineboundary" | "documentboundary" }
function moveOf({ key, ctrlKey, metaKey, altKey, currentTarget: field }: KeyboardEvent<HTMLElement>): CaretMove | null {
  if (key === "Home" || key === "End") return { isBack: key === "Home", granularity: ctrlKey && !isMac ? "documentboundary" : "lineboundary" };
  if (key === "ArrowUp" || key === "ArrowDown") return { isBack: key === "ArrowUp", granularity: isMac && metaKey ? "documentboundary" : "line" };
  if (key !== "ArrowLeft" && key !== "ArrowRight" || !isMac && altKey) return null;
  return { isBack: key === (getComputedStyle(field).direction === "rtl" ? "ArrowRight" : "ArrowLeft"), granularity: isMac && metaKey ? "lineboundary" : (isMac ? altKey : ctrlKey) ? "word" : "character" };
}
/** Chromium takes this field for a part of the text around it, so its own keys run out of it. */
function moveCaretInside(field: HTMLElement, { isBack, granularity }: CaretMove, extend: boolean): void {
  const selection = field.ownerDocument.getSelection()!, { anchorNode, anchorOffset } = selection;
  selection.modify(extend ? "extend" : "move", isBack ? "backward" : "forward", granularity); if (field.contains(selection.focusNode)) return;
  field.focus({ preventScroll: true }); placeCaret(field, isBack ? 0 : field.textContent.length);
  if (extend && anchorNode && selection.focusNode) selection.setBaseAndExtent(anchorNode, anchorOffset, selection.focusNode, selection.focusOffset);
}
/** Puts the cursor into the words of a label. False when it has none to edit in place. */
export function focusLabelWords(label: Node | null, at: "start" | "end"): boolean {
  const field = label instanceof Element ? label.querySelector<HTMLElement>(WORDS) : null; if (!field) return false;
  field.focus({ preventScroll: true }); placeCaret(field, at === "start" ? 0 : field.textContent.length); field.scrollIntoView({ block: "nearest" }); return true;
}

/** The label is one unit of the message's text, so its words are a plain text field of their own, which wraps with the lines around it. */
export function LabelWords({ words, asStored, maxLength, label, edits, onEditing }: {
  readonly words: string; /** What the label can hold of typed words. */ readonly asStored: (words: string) => string; readonly maxLength: number;
  readonly label: string; readonly edits: LabelEdits; readonly onEditing: (editing: boolean) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null), moving = useRef(false), latest = useRef(edits); latest.current = edits;
  // The browser owns the text of an editable element, so words that changed elsewhere, as with undo, are written into it.
  useLayoutEffect(() => {
    const field = ref.current!, shown = field.textContent;
    // A space at the end is not a part of the words yet, and stays while more is typed.
    if (shown === words || shown && asStored(shown) === words) return;
    field.textContent = words; if (field.ownerDocument.activeElement !== field) return;
    let same = 0; while (same < Math.min(shown.length, words.length) && shown.at(-1 - same) === words.at(-1 - same)) same += 1;
    placeCaret(field, words.length - same);
  }, [asStored, words]);
  const replaceMarked = (text: string) => {
    const field = ref.current!, caret = readCaret(field); if (!caret || !edits.editable()) return;
    const shown = field.textContent, room = Math.max(0, maxLength - (shown.length - (caret.end - caret.start))), words = text.replace(ONE_LINE, " "), added = words.slice(0, splitsSurrogatePair(words, room) ? room - 1 : room);
    field.textContent = shown.slice(0, caret.start) + added + shown.slice(caret.end); placeCaret(field, caret.start + added.length); edits.write(field.textContent, true);
  };
  // React has no event for the browser's own, which names line breaks and text that would be too long.
  useLayoutEffect(() => {
    const field = ref.current!;
    const ask = (event: InputEvent) => {
      event.stopPropagation(); const { inputType, data } = event;
      if (inputType === "insertParagraph" || inputType === "insertLineBreak") { event.preventDefault(); latest.current.leave("behind", true); return; }
      const caret = readCaret(field), marked = caret ? caret.end - caret.start : 0;
      if (!latest.current.editable() || data !== null && !event.isComposing && field.textContent.length - marked + data.length > maxLength) event.preventDefault();
    };
    field.addEventListener("beforeinput", ask); return () => field.removeEventListener("beforeinput", ask);
  }, [maxLength]);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { key, shiftKey, currentTarget: field } = event, command = event.metaKey || event.ctrlKey; if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const take = () => { event.preventDefault(); event.stopPropagation(); };
    if (edits.pass(event.nativeEvent)) { take(); return; }
    if (key === "Enter" || key === "Escape") { take(); edits.leave("behind", true); return; }
    const caret = readCaret(field), isAt = (offset: number) => caret?.start === offset && caret.end === offset;
    if (key === "Backspace" || key === "Delete") { event.stopPropagation(); if (isAt(key === "Backspace" ? 0 : field.textContent.length)) event.preventDefault(); return; }
    if (command && key.toLowerCase() === "a") { take(); field.ownerDocument.getSelection()!.selectAllChildren(field); return; }
    const move = moveOf(event); if (!move || !caret) return;
    take();
    if (caret.start === caret.end && !shiftKey && move.granularity === "line") {
      const lines = field.getClientRects(), line = lines[move.isBack ? 0 : lines.length - 1], place = field.ownerDocument.getSelection()!.getRangeAt(0).getClientRects()[0] ?? line; if (!line || !place) return;
      const middle = (place.top + place.bottom) / 2;
      if (middle >= line.top && middle <= line.bottom) { edits.leaveToLine(place.left, move.isBack ? line.top - line.height / 2 : line.bottom + line.height / 2, move.isBack ? "before" : "behind"); return; }
    } else if (!shiftKey && move.granularity !== "lineboundary" && isAt(move.isBack ? 0 : field.textContent.length)) { edits.leave(move.isBack ? "before" : "behind"); return; }
    moving.current = true; moveCaretInside(field, move, shiftKey); moving.current = false;
  };
  const onCopy = (event: ClipboardEvent<HTMLElement>, cut: boolean) => {
    event.preventDefault(); event.stopPropagation(); const caret = readCaret(event.currentTarget); if (!caret || caret.start === caret.end) return;
    event.clipboardData.setData("text/plain", event.currentTarget.textContent.slice(caret.start, caret.end)); if (cut) replaceMarked("");
  };
  return <span ref={ref} contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" aria-label={label} aria-multiline="false" dir="auto" spellCheck className="label-words" data-label-words=""
    onFocus={() => { if (moving.current) return; onEditing(true); edits.enter(); }}
    onBlur={({ currentTarget: field }) => { if (moving.current) return; const stored = asStored(field.textContent); if (field.textContent !== stored) field.textContent = stored; onEditing(false); }}
    onInput={(event) => {
      event.stopPropagation(); const field = event.currentTarget;
      // Chromium leaves a line break behind in an emptied field.
      if (!field.textContent) field.replaceChildren();
      edits.write(field.textContent.replace(ONE_LINE, " "), false);
    }}
    onKeyDown={onKeyDown} onCopy={(event) => onCopy(event, false)} onCut={(event) => onCopy(event, true)}
    onPaste={(event) => {
      // A picture alone goes to the message, as from the text around the label.
      const text = event.clipboardData.getData("text/plain"); if (!text && event.clipboardData.files.length) return;
      event.preventDefault(); event.stopPropagation(); if (text) replaceMarked(shownWords(text));
    }} />;
}
/** How much of the limit is used, once most of it is. */
export function WordsCount({ length, max }: { readonly length: number; readonly max: number }) {
  return length < max * .8 ? null : <span className="label-count" data-level={length >= max ? "full" : length >= max * .9 ? "near" : undefined}>{length.toLocaleString("en-US")} / {max.toLocaleString("en-US")}</span>;
}
