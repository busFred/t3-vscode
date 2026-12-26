import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CopyIcon, FileIcon, Maximize2Icon, QuoteIcon, XIcon } from "lucide-react";
import { seedUserInputDraftAnswers, type ThreadPendingUserInput } from "@t3tools/client-runtime/state/thread-requests";
import { isPendingUserInputOptionSelected, resolvePendingUserInputAnswer, setPendingUserInputCustomAnswer, togglePendingUserInputOptionSelection, type PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import type { HostStateSnapshot } from "../../shared/bridge";
import { keepsTypedKeys, questionOptionIndex } from "../../shared/questionShortcuts";
import { parseSideChatCommand } from "../../shared/sideChats";
import { useActions } from "../actions";
import { forgetQuestionAnswers, rememberQuestionAnswers } from "../questionAnswers";
import { addAnswerFiles, citeInAnswer, finishQuestionSaves, forgetQuestionCard, holdQuestionSaves, removeAnswerFile, setAnswerField, useQuestionCard, type AnswerFile } from "../questionCards";
import { HeldNote, useReconnecting } from "../reconnecting";
import { selectionMarkdown } from "../selectionMarkdown";
import { RowMenu, type RowMenuRequest } from "./RowMenu";
import { collapseOnEscape, CustomAnswer, QuestionContext, questionSummary, RequestHeading } from "./questionParts";

type Question = ThreadPendingUserInput["questions"][number];

/** Asks first: hiding a question keeps it, and this takes it from the agent. */
function DismissQuestion({ disabled, reopens, onDismiss }: { readonly disabled: boolean; readonly reopens: boolean; readonly onDismiss: () => void }) {
  const [asking, setAsking] = useState(false), root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!asking) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setAsking(false); };
    document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside);
  }, [asking]);
  // Above everything: the card scrolls, and would cut it off.
  const showAsk = useCallback((element: HTMLDivElement | null) => {
    const box = button.current?.getBoundingClientRect(); if (!element || !box) return;
    element.showPopover();
    const { width, height } = element.getBoundingClientRect(), below = box.bottom + 5;
    element.style.left = `${Math.max(8, box.right - width)}px`; element.style.top = `${below + height > innerHeight - 8 ? Math.max(8, box.top - 5 - height) : below}px`;
    element.querySelector("button")?.focus();
  }, []);
  return <div ref={root} className="question-dismiss" onKeyDown={(event) => { if (event.key !== "Escape" || !asking) return; event.stopPropagation(); setAsking(false); button.current?.focus(); }}>
    <button ref={button} type="button" className="btn danger" disabled={disabled} aria-expanded={asking} onClick={() => setAsking(!asking)}>Dismiss</button>
    {asking ? <div ref={showAsk} popover="manual" className="question-dismiss-ask" role="alertdialog" aria-label="Dismiss this question?"><p><strong>Dismiss this question?</strong>{reopens ? "You can still answer it later, from the chat." : "The agent gets no answer. What you wrote goes to the message box."}</p>
      <div><button type="button" className="btn" onClick={() => { setAsking(false); button.current?.focus(); }}>Keep</button><button type="button" className="btn danger" onClick={() => { setAsking(false); onDismiss(); }}>Dismiss</button></div></div> : null}
  </div>;
}

/** Copy and Cite for text selected in what a question shows. */
function CitableContent({ children, field }: { readonly children: ReactNode; readonly field: () => HTMLTextAreaElement | null }) {
  const run = useActions(), root = useRef<HTMLDivElement>(null), [menu, setMenu] = useState<RowMenuRequest | null>(null);
  return <div ref={root} data-select-all onContextMenu={(event) => {
    const selection = getSelection(), range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!range || range.collapsed || !root.current?.contains(range.commonAncestorContainer) || !range.intersectsNode(event.target as Node)) return;
    event.preventDefault(); event.stopPropagation();
    const text = selection!.toString(), markdown = selectionMarkdown(range, root.current);
    setMenu({ label: "Selected text", x: event.clientX, y: event.clientY, items: [{ label: "Copy", icon: <CopyIcon size={13} />, run: () => { void run("copyText", { text }); } }, { label: "Copy as Markdown", icon: <CopyIcon size={13} />, run: () => { void run("copyText", { text: markdown }); } },
      ...(field() && !field()!.disabled ? ["separator" as const, { label: "Cite in the answer", icon: <QuoteIcon size={13} />, run: () => { if (!citeInAnswer(text, field())) void run("copyText", { text }); } }] : [])] });
  }}>{children}{menu ? <RowMenu {...menu} onClose={() => setMenu(null)} /> : null}</div>;
}

const COUNTS = ["", "", "both", "all three", "all four", "all five"];
/** The question's own part first. What all of them share was read with the first one, so later ones have it folded. */
function Context({ prompt, question, index, threadId }: { readonly prompt: ThreadPendingUserInput; readonly question: Question; readonly index: number; readonly threadId: string }) {
  const own = question.context?.length ? <QuestionContext parts={question.context} threadId={threadId} requestId={prompt.requestId} /> : null;
  const shared = prompt.context?.length || prompt.replies?.length ? <><QuestionContext parts={prompt.context} threadId={threadId} requestId={prompt.requestId} />
    {prompt.replies?.map((reply) => <div key={reply.runId} className="question-history"><strong>You asked: {reply.question}</strong><QuestionContext parts={reply.answer} threadId={threadId} requestId={prompt.requestId} /></div>)}</> : null;
  if (!shared) return own;
  if (prompt.questions.length === 1) return <>{shared}{own}</>;
  return <>{own}{index > 0 && own ? <details className="question-shared"><summary>What {COUNTS[prompt.questions.length] ?? `all ${prompt.questions.length}`} questions are about</summary>{shared}</details> : <div className={own ? "question-shared" : undefined}>{shared}</div>}</>;
}

function Files({ files, onRemove, disabled }: { readonly files: ReadonlyArray<AnswerFile>; readonly onRemove: (key: string) => void; readonly disabled: boolean }) {
  return files.length ? <div className="answer-files" role="group" aria-label="Files of this answer">{files.map((entry) => <div key={entry.key} className={entry.error ? "composer-chip failed" : "composer-chip"} title={entry.error ?? entry.file.name}>
    {entry.preview ? <img src={entry.preview} alt="" /> : <FileIcon size={13} />}<span>{entry.file.name}{entry.error ? ` · ${entry.error}` : entry.id ? "" : " · Uploading…"}</span>
    <button type="button" className="icon-button" aria-label={`Remove ${entry.file.name}`} disabled={disabled} onClick={() => onRemove(entry.key)}><XIcon size={11} /></button></div>)}</div> : null;
}

/**
 * A question card with fork features: one question at a time, files in answers, a Dismiss that asks first, and a page
 * over the chat. Card and page are one component, so what was typed is the same in both.
 */
export function QuestionCard({ state, prompt, threadId, open, onToggle }: { readonly state: HostStateSnapshot; readonly prompt: ThreadPendingUserInput; readonly threadId: string; readonly open: boolean; readonly onToggle: () => void }) {
  const run = useActions(), held = useReconnecting(), { requestId, questions } = prompt;
  const { card, set, answer, reload } = useQuestionCard(threadId, requestId, questions);
  const [seeds] = useState(() => seedUserInputDraftAnswers(questions, {})), drafts: Record<string, PendingUserInputDraftAnswer> = card.answers ?? seeds;
  const setDrafts = (next: (previous: Record<string, PendingUserInputDraftAnswer>) => Record<string, PendingUserInputDraftAnswer>) => answer((previous) => next(previous ?? seeds));
  const [busy, setBusy] = useState(false), [fileError, setFileError] = useState<string | null>(null), [dropping, setDropping] = useState(false);
  const index = Math.min(card.index, questions.length - 1), question = questions[index]!, several = questions.length > 1;
  const disabled = busy || card.loading || !!card.loadError || prompt.responseCapability === "not_resumable", takesText = question.allowCustomAnswer !== false || !question.options.length;
  const draftOf = ({ id }: Question): PendingUserInputDraftAnswer => { const files = card.files[id] ?? []; return { ...drafts[id], ...(files.length ? { attachmentCount: files.length, attachmentsBlocked: files.some((file) => !file.id) } : {}) }; };
  const answerOf = (entry: Question) => resolvePendingUserInputAnswer(entry, draftOf(entry));
  const answered = (entry: Question) => entry.required === false && !(card.files[entry.id]?.length) || answerOf(entry) !== null;
  const touched = (entry: Question) => { const draft = draftOf(entry); return answerOf(entry) !== null && !!(draft.customAnswer?.trim() || draft.selectedOptionValues?.length || draft.attachmentCount); };
  const thread = state.threads.find((entry) => entry.id === threadId);
  const sideQuestion = thread?.sideChatBlock === undefined ? questions.find((entry) => parseSideChatCommand(drafts[entry.id]?.customAnswer ?? "")) : undefined;
  // A side question takes its own files along.
  const sideFiles = sideQuestion ? card.files[sideQuestion.id] ?? [] : [];
  const valid = sideQuestion ? sideFiles.every((file) => file.id) : questions.every(answered);
  const submit = () => {
    if (!valid || disabled || held) return;
    setBusy(true);
    if (sideQuestion) {
      void run("sendMessage", { threadId, text: drafts[sideQuestion.id]?.customAnswer, fromQuestion: true, ...(sideFiles.length ? { attachmentIds: sideFiles.map((file) => file.id) } : {}) }).then((ok) => {
        if (!ok) return;
        for (const file of sideFiles) removeAnswerFile(threadId, requestId, sideQuestion.id, file.key, true);
        setDrafts((previous) => ({ ...previous, [sideQuestion.id]: setPendingUserInputCustomAnswer(sideQuestion, previous[sideQuestion.id], "") }));
      }).finally(() => setBusy(false));
      return;
    }
    const attachmentIds = Object.fromEntries(questions.flatMap(({ id }) => card.files[id]?.length ? [[id, card.files[id]!.flatMap((file) => file.id ?? [])]] : []));
    // The extension holds its copy back while the answer is in flight, so a Stop cannot also put it into the composer.
    forgetQuestionAnswers(threadId, requestId); holdQuestionSaves(threadId, requestId);
    void run("respondToRequest", { threadId, requestId, answers: Object.fromEntries(questions.map((entry) => [entry.id, answerOf(entry) ?? ""])), ...(Object.keys(attachmentIds).length ? { attachmentIds } : {}) })
      .then((ok) => { if (ok) forgetQuestionCard(threadId, requestId); else { rememberQuestionAnswers(threadId, requestId, drafts); setDrafts((previous) => previous); } }).finally(() => setBusy(false));
  };
  const dismiss = () => { setBusy(true); void run("dismissRequest", { threadId, requestId }).finally(() => setBusy(false)); };
  const addFiles = (files: ReadonlyArray<File>) => {
    setFileError(state.fork?.answerFiles ? null : "This T3 Code takes no files in answers. Send them as a message.");
    if (state.fork?.answerFiles) void addAnswerFiles(threadId, requestId, question.id, files);
  };

  const root = useRef<HTMLFormElement>(null), content = useRef<HTMLDivElement>(null), wasOpen = useRef(open);
  const answerField = () => root.current?.querySelector<HTMLTextAreaElement>("textarea.question-custom") ?? null;
  const focusAnswer = () => root.current?.querySelector<HTMLElement>(".question-option input, .question-custom")?.focus({ preventScroll: true });
  // Only opening the card or its page moves the focus; the first render keeps it where it was.
  useLayoutEffect(() => { if (open && !wasOpen.current) focusAnswer(); wasOpen.current = open; }, [open]);
  useLayoutEffect(() => {
    if (!card.large) return;
    const chat = document.querySelector<HTMLElement>(".chat-conversation");
    if (chat) chat.inert = true;
    focusAnswer();
    return () => { if (chat) chat.inert = false; requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("[data-question-large]")?.focus()); };
  }, [card.large]);
  // Each question starts at its top.
  useLayoutEffect(() => { if (content.current) content.current.scrollTop = 0; const list = root.current?.closest(".pending-requests"); if (list) list.scrollTop = 0; }, [index, card.large]);
  useEffect(() => () => setAnswerField(null), []);
  // Digits 1–9 pick an option of the question shown; picking only selects.
  const digits = (open || card.large) && !disabled && question.options.length > 0;
  useEffect(() => {
    if (!digits) return;
    const pick = (event: globalThis.KeyboardEvent) => {
      const at = questionOptionIndex(event, question.options.length);
      if (at === null || keepsTypedKeys(event.target)) return;
      event.preventDefault();
      if (event.repeat) return;
      const option = question.options[at]!;
      setDrafts((previous) => ({ ...previous, [question.id]: togglePendingUserInputOptionSelection(question, previous[question.id], option.value ?? option.label) }));
    };
    document.addEventListener("keydown", pick); return () => document.removeEventListener("keydown", pick);
  }, [digits, question]);

  const enlarge = () => {
    // The narrow side bar has no room for the page, so an editor tab shows it.
    if (document.body.dataset.secondaryChat === "true") void finishQuestionSaves().then(() => run("openInTab", { question: { threadId, requestId } }), () => undefined);
    else set({ large: true });
  };
  const tabs = <div className="question-tabs" role="tablist" aria-label="Questions" onKeyDown={(event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault(); const next = (index + (event.key === "ArrowRight" ? 1 : questions.length - 1)) % questions.length;
    set({ index: next }); event.currentTarget.querySelectorAll<HTMLElement>("button")[next]?.focus();
  }}>{questions.map((entry, at) => <button type="button" role="tab" key={entry.id} aria-selected={at === index} tabIndex={at === index ? 0 : -1} aria-label={touched(entry) ? `${entry.header || `Question ${at + 1}`}, answered` : undefined} onClick={() => set({ index: at })}>{touched(entry) ? <CheckIcon size={13} /> : null}{entry.header || `Question ${at + 1}`}</button>)}</div>;
  const drop = takesText ? {
    onDragOver: (event: DragEvent) => { if (!event.dataTransfer.types.includes("Files")) return; event.preventDefault(); event.stopPropagation(); if (!dropping) setDropping(true); },
    onDragLeave: (event: DragEvent<HTMLElement>) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropping(false); },
    onDrop: (event: DragEvent) => { setDropping(false); if (!event.dataTransfer.files.length) return; event.preventDefault(); event.stopPropagation(); addFiles([...event.dataTransfer.files]); },
  } : {};
  const fields = <fieldset key={`answer:${question.id}`} disabled={disabled}><legend>{question.question}</legend>
    <div className="question-options">{question.options.map((option, at) => {
      const value = option.value ?? option.label, selected = isPendingUserInputOptionSelected(question, drafts[question.id], value);
      return <label className={selected ? "question-option selected" : "question-option"} key={value}>
        <input type={question.multiSelect ? "checkbox" : "radio"} name={question.id} checked={selected} aria-keyshortcuts={at < 9 ? String(at + 1) : undefined} onChange={() => setDrafts((previous) => ({ ...previous, [question.id]: togglePendingUserInputOptionSelection(question, previous[question.id], value) }))} />
        <span><strong>{option.label}</strong><small>{option.description}</small>{option.preview ? <pre className="whitespace-pre-wrap">{option.preview}</pre> : null}</span>{at < 9 ? <kbd className="question-option-key" aria-hidden="true">{at + 1}</kbd> : null}</label>;
    })}</div>
    {takesText ? <CustomAnswer sendShortcut={state.sendShortcut} className={dropping ? "question-custom dropping" : "question-custom"} aria-label={`Answer: ${question.header}`} placeholder={question.options.length ? "Or write your own answer…" : "Your answer…"} value={drafts[question.id]?.customAnswer ?? ""} onFocus={(event) => setAnswerField(event.currentTarget)}
      onPaste={(event) => { if (!event.clipboardData.files.length) return; event.preventDefault(); addFiles([...event.clipboardData.files]); }}
      onChange={(event) => { const text = event.target.value; setDrafts((previous) => ({ ...previous, [question.id]: setPendingUserInputCustomAnswer(question, previous[question.id], text) })); }} /> : null}
    <Files files={card.files[question.id] ?? []} disabled={disabled} onRemove={(key) => removeAnswerFile(threadId, requestId, question.id, key)} />
    {card.loading ? <p className="subtle" role="status">Loading what you wrote before…</p> : card.loadError ? <p className="composer-attachment-error" role="alert">What you wrote before could not be loaded: {card.loadError} <button type="button" className="text-button" onClick={reload}>Try again</button></p> : null}
    {fileError ? <p className="composer-attachment-error" role="alert">{fileError}</p> : null}
  </fieldset>;
  const next = index < questions.length - 1;
  const foot = <>{prompt.responseCapability === "not_resumable" ? <p className="subtle">The provider process has ended. Restart the turn to respond.</p> : null}<HeldNote held={held} />
    <div className="request-actions">{next ? <button type="button" className={valid ? "btn" : "btn primary"} disabled={busy} onClick={() => { set({ index: index + 1 }); requestAnimationFrame(focusAnswer); }}>Next</button> : null}
      {!next || valid ? <button type="submit" className="btn primary" disabled={disabled || held || !valid} title={valid ? undefined : several ? "Answer every question first" : undefined}>{busy ? "Sending…" : several ? "Submit answers" : "Submit answer"}</button> : null}</div></>;
  const dismissButton = prompt.dismissible ? <DismissQuestion disabled={busy || held} reopens={!!state.fork?.questionReopen} onDismiss={dismiss} /> : null;
  const onSubmit = (event: { preventDefault: () => void }) => { event.preventDefault(); submit(); };
  const page = card.large ? document.querySelector(".chat-reading") : null;
  if (page) return createPortal(<form ref={root} className="question-page" aria-label="Question" onSubmit={onSubmit} {...drop} onKeyDown={(event) => { if (event.key === "Escape" && !event.nativeEvent.isComposing) { event.stopPropagation(); set({ large: false }); } }}>
    <div className="question-page-bar">{tabs}<button type="button" className="btn" onClick={() => set({ large: false })}>Back to the chat</button>{dismissButton}</div>
    <div className="question-page-body"><div className="question-page-content" ref={content}><h2>{question.header}</h2><CitableContent key={`context:${question.id}`} field={answerField}><Context prompt={prompt} question={question} index={index} threadId={threadId} /></CitableContent></div>
      <div className="question-page-answer">{fields}{foot}</div></div>
  </form>, page);
  return <form ref={root} className={open ? "question-card" : "question-card collapsed"} {...drop} onKeyDown={(event) => collapseOnEscape(event, open, onToggle)} onSubmit={onSubmit}>
    <div className="question-head"><RequestHeading open={open} summary={questionSummary(question)} onToggle={onToggle} />
      {open ? <><button type="button" className="icon-button" data-question-large aria-label="Open the question large" title="Open large" onClick={enlarge}><Maximize2Icon size={13} /></button>{dismissButton}</> : null}</div>
    {open ? <>{several ? tabs : null}<CitableContent key={`context:${question.id}`} field={answerField}><Context prompt={prompt} question={question} index={index} threadId={threadId} /></CitableContent>{fields}{foot}</> : null}
  </form>;
}
