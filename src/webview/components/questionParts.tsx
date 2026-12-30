import { type ComponentProps, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { ChevronDownIcon, ChevronRightIcon, CircleHelpIcon } from "lucide-react";
import { readHtmlRenderReference } from "@t3tools/shared/htmlRender";
import type { ThreadPendingUserInput } from "@t3tools/client-runtime/state/thread-requests";
import { answerKeySubmits, type SendShortcut } from "../../shared/sendShortcut";
import { keyBesideAnswer } from "../../shared/questionShortcuts";
import { ChatMarkdown } from "./ChatMarkdown";
import { HtmlVisual } from "./HtmlVisual";
import { isAway } from "../borrowedFocus";
import { useOwnUndo, type FieldPictures } from "../ownUndo";

const isMac = navigator.userAgent.includes("Mac");
/** Grows with the answer like the composer, then scrolls; the send shortcut submits and the other Enter inserts a newline. */
export function CustomAnswer({ sendShortcut, onEditingKey, undoId, pictures, ...props }: ComponentProps<"textarea"> & { /** Whose undo it goes on with, when it comes back. Without one it has the browser's. */ readonly undoId?: string; readonly pictures?: FieldPictures; readonly sendShortcut: SendShortcut | undefined; /** Gets every key that does not submit, and says whether it was its own. */ readonly onEditingKey?: (event: KeyboardEvent) => boolean }) {
  const field = useRef<HTMLTextAreaElement>(null); useOwnUndo(undoId, field, pictures);
  useLayoutEffect(() => {
    if (!field.current) return;
    field.current.style.height = "auto";
    field.current.style.height = `${Math.min(field.current.scrollHeight, 220)}px`;
  }, [props.value]);
  return <textarea ref={field} rows={1} className="question-custom" onKeyDown={(event) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (!answerKeySubmits(event, isMac, sendShortcut, event.currentTarget.value)) { if (onEditingKey?.(event)) event.preventDefault(); return; }
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }} {...props} />;
}

/** Letters pressed beside the answer field go into it, and digits pick an option. */
export function useAnswerKeys(active: boolean, optionCount: number, field: () => HTMLTextAreaElement | null, within: () => HTMLElement | null, pick: (index: number) => void): void {
  useEffect(() => {
    if (!active) return;
    const press = (event: globalThis.KeyboardEvent) => {
      const place = within(); if (place && isAway(place)) return;
      const box = field(), result = keyBesideAnswer(event, optionCount, box && !box.disabled ? box.value : null);
      if (result === null) return;
      if (result === "type") {
        if (!place?.contains(event.target as Node)) return;
        // The key itself lands where the focus is once this returns.
        box!.focus(); box!.setSelectionRange(box!.value.length, box!.value.length); return;
      }
      event.preventDefault();
      if (!event.repeat) pick(result.pick);
    };
    document.addEventListener("keydown", press); return () => document.removeEventListener("keydown", press);
  });
}

export const clip = (text: string) => text.length > 60 ? `${text.slice(0, 59)}…` : text;

/** Collapsed summary: the question header, plus how many choices it offers. */
export function questionSummary(question: ThreadPendingUserInput["questions"][number] | undefined) {
  if (!question) return "Input needed";
  const label = question.header || clip(question.question);
  return question.options.length ? `${label} · ${question.options.length} option${question.options.length === 1 ? "" : "s"}` : label;
}

/** Opens or closes a card. It is told which, as the card may have been turned since it was drawn. */
export type Turn = (open: boolean) => void;

/** The card's heading doubles as its collapse toggle; when collapsed it is the only row left. */
export function RequestHeading({ open, summary, question, onTurn }: { open: boolean; summary: string; question?: ThreadPendingUserInput["questions"][number] | undefined; onTurn: Turn }) {
  if (question && !open) return <button type="button" className="request-heading" aria-expanded={false} aria-label={`Agent needs your input: ${question.header}. ${question.question}`} title="Answer" onClick={() => onTurn(true)}>
    <CircleHelpIcon size={14} aria-hidden="true" /><strong>{question.header}</strong><span className="request-question">{question.question}</span><span className="request-answer">Answer</span>
  </button>;
  return <button type="button" className="request-heading" aria-expanded={open} title={question ? "Back to my message" : open ? "Collapse" : "Expand"} onClick={() => onTurn(!open)}>
    {open ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
    <span>Agent needs your input</span>
    {open ? null : <span className="request-summary">{summary}</span>}
  </button>;
}

/** Escape collapses an open card and moves focus to its heading so focus is not lost with the hidden controls. */
export function collapseOnEscape(event: KeyboardEvent<HTMLElement>, open: boolean, onTurn: Turn) {
  if (event.key !== "Escape" || event.nativeEvent.isComposing || !open) return;
  event.stopPropagation();
  event.currentTarget.querySelector<HTMLElement>(".request-heading")?.focus();
  onTurn(false);
}

/** What the agent put on the card for the reader to decide by, and what they asked meanwhile (fork 0.1.17-rev.4). */
export function QuestionContext({ parts, threadId, requestId, sourceThreadId = threadId }: { readonly parts: ThreadPendingUserInput["context"]; readonly threadId: string; readonly requestId: string; /** Where it was asked, when that is another session. */ readonly sourceThreadId?: string }) {
  const source = useMemo(() => ({ sourceThreadId, itemId: requestId }), [sourceThreadId, requestId]);
  return parts?.map((part, index) => {
    if (part.type === "markdown") return <ChatMarkdown key={index} text={part.markdown} threadId={threadId} assetSource={source} />;
    const page = readHtmlRenderReference(part);
    return page ? <HtmlVisual key={page.attachmentId} visual={page} threadId={threadId} source={source} ofQuestion /> : null;
  });
}

