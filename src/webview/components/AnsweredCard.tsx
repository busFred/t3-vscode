/** Answered questions in the chat, as in T3 Code's `AnsweredCard.tsx`: a button where the answer stands, and the card as it was answered, only to read. */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, ChevronRightIcon, CopyIcon, SquareIcon } from "lucide-react";
import { answeredLines, answeredSegments, answeredText, answerFiles, isQuestionAnswered, type AnsweredPlace, type QuestionItem, type QuestionSource } from "../../shared/answeredQuestions";
import type { HostStateSnapshot, WireTurnItem } from "../../shared/bridge";
import { useActions } from "../actions";
import { putAway } from "../borrowedFocus";
import { bridge } from "../bridge-client";
import { JustifiedText } from "../justifiedText/JustifiedText";
import { useQuestionWindow } from "../questionWindow";
import { useDateTimeFormat } from "../timeFormat";
import { ChatMedia } from "./ChatMedia";
import { AttachedFile } from "./InlineAttachment";
import { CitableContent, Context } from "./QuestionCard";

export interface AnsweredActions {
  readonly open: (place: AnsweredPlace) => void;
  readonly goToRow: (key: string) => void;
  readonly nameOf: (threadId: string) => string | undefined;
}
export const AnsweredContext = createContext<AnsweredActions | null>(null);
/** While the chat is searched, everything a search counts stands on the button in full. */
export const FindActiveContext = createContext(false);

const Done = () => <span className="question-answered" aria-hidden="true"><CheckIcon size={11} /></span>;
function CopyAnswer({ text }: { readonly text: string }) {
  const run = useActions(), [copied, setCopied] = useState(false);
  return <button type="button" className="icon-button" title="Copy question and answer" aria-label="Copy question and answer" onClick={() => { void run("copyText", { text }).then(setCopied); }}>{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}</button>;
}
/** The session whose agent answered, for an answer that no person gave. */
function answeredBy({ item, message }: AnsweredPlace, nameOf: AnsweredActions["nameOf"] | undefined): string | null {
  const threadId = item?.answeredBy?.threadId ?? (message?.createdBy === "agent" ? message.linkedSender?.threadId ?? message.senderThreadId ?? "" : undefined);
  return threadId === undefined ? null : nameOf?.(threadId) ?? "Agent";
}

/** `actions`: what else can be done with the message that carried the answer. */
export function AnsweredButton({ place, actions }: { readonly place: AnsweredPlace; readonly actions?: ReactNode }) {
  const context = useContext(AnsweredContext), finding = useContext(FindActiveContext), { title, answer } = answeredLines(place), asked = place.as === "asked", by = asked ? null : answeredBy(place, context?.nameOf);
  return <div className={asked ? "answered-card asked" : "answered-card"}>
    {/* Over the whole row, so all of it is the button, and its own buttons lie above. */}
    <button type="button" className="answered-open" aria-label={`Open the answered question: ${title}`} title={asked ? "Asked here, answered later" : answer || title} onClick={() => context?.open(place)} />
    <Done />
    <div className="answered-lines">{finding ? <div className="markdown answered-full">{answeredSegments(place).map((text, index) => <p key={index}>{text}</p>)}</div>
      : <><strong dir="auto">{title}</strong>{asked ? null : <span dir="auto">{answer}</span>}</>}
      {asked ? <span className="subtle">{place.answerKey ? "Asked here, answered later" : "Answered, waits for the turn to end"}</span> : by === null ? null : <span className="subtle">Answered by {by}</span>}</div>
    {asked ? place.answerKey ? <button type="button" className="btn answered-jump" onClick={() => context?.goToRow(place.answerKey!)}>Go to the answer<ArrowDownIcon size={13} aria-hidden="true" /></button> : null
      : <div className="answered-end"><div className="answered-tools">{actions}<CopyAnswer text={answeredText(place)} /></div><span aria-hidden="true">Open<ChevronRightIcon size={13} /></span></div>}
  </div>;
}

/** The files of an answer: pictures as such, the rest by name. */
function AnswerFiles({ files, place, threadId }: { readonly files: ReturnType<typeof answerFiles>; readonly place: AnsweredPlace; readonly threadId: string }) {
  const source = { sourceThreadId: place.question.sourceThreadId, itemId: place.question.itemId }, own = place.message ? { ...source, itemId: place.message.id } : source;
  const of = (id: string) => place.message?.attachments.some((file) => file.id === id) ? own : source;
  return files.length ? <div className="answered-files">{files.map((file) => file.mimeType.startsWith("image/")
    ? <ChatMedia key={file.id} src={file.name} alt={file.name} threadId={threadId} source={of(file.id)} attachmentId={file.id} kind="image" />
    : <AttachedFile key={file.id} file={file} threadId={threadId} source={of(file.id)} className="composer-chip" />)}</div> : null;
}

/** What a click in the queue opens, which stands beside the chat. */
export const openAnswered = (place: AnsweredPlace): void => { window.dispatchEvent(new CustomEvent("t3-open-answered", { detail: place })); };

/** The questions as they were asked, and by what the answer tells where the question is not loaded or does not have them. */
const questionsOf = ({ item, card }: AnsweredPlace): ReadonlyArray<Pick<QuestionItem["questions"][number], "id" | "header" | "question" | "context" | "multiSelect"> & { readonly options: ReadonlyArray<{ readonly label: string; readonly description?: string | undefined; readonly preview?: string | undefined }> }> => {
  const asked = item?.questions.some(({ id }) => card.questions.some((question) => question.id === id)) ? item.questions : [];
  return [...asked, ...card.questions.flatMap(({ id, header, question, options }, index) => asked.some((entry) => entry.id === id) ? [] : [{ id, header: header ?? `Question ${index + 1}`, question, options, multiSelect: options.filter(({ picked }) => picked).length > 1 }])];
};

export function FrozenCard({ place: shown, state, threadId, readPlace, onGoToQuestion, onClose }: {
  readonly place: AnsweredPlace; readonly state: HostStateSnapshot; readonly threadId: string;
  /** The place again, with the whole question instead of what the chat had of it. */
  readonly readPlace: (place: AnsweredPlace, item: QuestionItem) => AnsweredPlace;
  /** Set when it was asked elsewhere in the chat. */
  readonly onGoToQuestion: ((question: QuestionSource) => void) | undefined; readonly onClose: () => void;
}) {
  const run = useActions(), context = useContext(AnsweredContext), { dateTime } = useDateTimeFormat(), root = useRef<HTMLDivElement>(null), [opener] = useState(() => document.activeElement);
  const [whole, setWhole] = useState<QuestionItem | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0), [index, setIndex] = useState(0);
  const { sourceThreadId, itemId } = shown.question;
  // The question's texts and pictures are only on its machine.
  useEffect(() => {
    let gone = false; setFailed(false);
    void bridge.request<WireTurnItem>("answeredQuestion", { threadId, sourceThreadId, itemId }).then((item) => { if (!gone && item?.type === "user_input_request") setWhole(item); }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [threadId, sourceThreadId, itemId, attempt]);
  // The chat behind it is out of reach meanwhile, and gets the keyboard back.
  useLayoutEffect(() => {
    const chat = document.getElementById("root"); if (chat) putAway(chat, true); root.current?.focus({ preventScroll: true });
    return () => { if (chat) putAway(chat, false); if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }); };
  }, []);
  useLayoutEffect(() => { for (const part of root.current?.querySelectorAll(".question-scroll, .question-page-content") ?? []) part.scrollTop = 0; }, [index]);
  const frame = useQuestionWindow(state.fork?.questionWindow, (value) => { void run("saveQuestionWindow", { value }); }, false);
  const place = whole ? readPlace(shown, whole) : shown, { item, card, message } = place, questions = questionsOf(place), question = questions[Math.min(index, questions.length - 1)]!, answer = card.questions.find(({ id }) => id === question.id);
  const files = answer ? answerFiles(place, answer) : [], at = item?.completedAt && place.as === "answer" && !message ? item.completedAt : message?.startedAt ?? item?.completedAt, by = answeredBy(place, context?.nameOf);
  const explained = !!(question.context?.length || item?.context?.length);
  const tabs = questions.length > 1 ? <div className="question-page-dismiss"><div className="question-tabs" role="tablist" aria-label="Questions" onKeyDown={(event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault(); const next = (index + (event.key === "ArrowRight" ? 1 : questions.length - 1)) % questions.length;
    setIndex(next); event.currentTarget.querySelectorAll<HTMLElement>("button")[next]?.focus();
  }}>{questions.map((entry, each) => { const done = isQuestionAnswered(card.questions.find(({ id }) => id === entry.id)); return <button type="button" role="tab" key={entry.id} aria-selected={each === index} tabIndex={each === index ? 0 : -1} aria-label={done ? `${entry.header}, answered` : undefined} onClick={() => setIndex(each)}>{done ? <span className="question-answered" aria-hidden="true"><CheckIcon size={9} /></span> : null}{entry.header}</button>; })}</div></div> : null;
  return createPortal(<><div className="question-page-behind" onClick={onClose} /><div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Answered question: ${question.header}`} className={`${frame.className} answered`} style={frame.style} onKeyDown={(event) => { if (event.key !== "Escape" || event.defaultPrevented) return; event.stopPropagation(); onClose(); }}>
    <div className="question-page-bar" {...frame.topRow}><Done /><strong>{question.header}</strong><span className="question-asked">answered{at ? ` ${dateTime(new Date(at))}` : ""}{by === null ? "" : ` by ${by}`}</span>
      {onGoToQuestion ? <button type="button" className="btn" onClick={() => onGoToQuestion(place.question)}>Go to the question<ArrowUpIcon size={13} aria-hidden="true" /></button> : null}
      <button type="button" className="btn" onClick={onClose}>Close</button>
      {frame.onToggleMaximized ? <button type="button" className="icon-button" aria-label={frame.maximized ? "Restore" : "Maximize"} title={frame.maximized ? "Restore" : "Maximize"} onClick={frame.onToggleMaximized}>{frame.maximized ? <CopyIcon size={13} style={{ transform: "scaleX(-1)" }} /> : <SquareIcon size={13} />}</button> : null}</div>
    {failed && !whole ? <p className="answered-partly" role="status">The texts and pictures beside this question could not be loaded. <button type="button" className="text-button" onClick={() => setAttempt(attempt + 1)}>Retry</button></p> : null}
    <div className="question-page-body" data-select-all>{explained && item ? <div className="question-page-content"><h2>{question.header}</h2><CitableContent field={() => null}><Context prompt={item} question={question} index={index} threadId={threadId} sourceThreadId={sourceThreadId} /></CitableContent></div> : null}
      <div className={explained ? "question-page-answer" : "question-page-answer alone"} style={explained ? frame.answersStyle : undefined}>{explained ? frame.line : null}
        <div className="question-scroll"><p className="answered-question"><JustifiedText text={question.question} /></p>
          <div className="question-options" role="list">{question.options.map((option, each) => { const given = answer?.options[each]; return <div key={each} role="listitem">
            <div className="question-option-row"><div className={given?.picked ? "question-option selected" : "question-option"}><input type={question.multiSelect ? "checkbox" : "radio"} checked={given?.picked === true} tabIndex={-1} aria-disabled="true" aria-label={option.label} readOnly /><span><strong>{option.label}</strong>{option.description ? <small><JustifiedText text={option.description} /></small> : null}{option.preview ? <pre className="whitespace-pre-wrap">{option.preview}</pre> : null}</span></div></div>
            {given?.note === undefined ? null : <div className="question-note-box"><p className="question-note answered-words" aria-label={`Note on ${option.label}`}>{given.note}</p></div>}</div>; })}</div>
          {answer?.noneSelected ? <p className="subtle">None selected</p> : null}
          {answer && (answer.words || files.length) ? <div className="answered-own"><span className="subtle">{answer.words ? "Your words" : "Files"}</span><div className="question-note">{answer.words ? <p className="answered-words" dir="auto">{answer.words}</p> : null}<AnswerFiles files={files} place={place} threadId={threadId} /></div></div> : null}
        </div>{tabs}</div></div>
    {frame.edges}</div></>, document.body);
}
