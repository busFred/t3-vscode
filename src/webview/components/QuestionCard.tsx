import { JustifiedText } from "../justifiedText/JustifiedText";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AppWindowIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, CircleHelpIcon, CopyIcon, FileIcon, Maximize2Icon, Minimize2Icon, MinusIcon, QuoteIcon, SquareIcon, Trash2Icon, XIcon } from "lucide-react";
import { seedUserInputDraftAnswers, type ThreadPendingUserInput } from "@t3tools/client-runtime/state/thread-requests";
import { type PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import type { HostStateSnapshot } from "../../shared/bridge";
import { OptionNote } from "./OptionNote";
import { answerToSend, isOptionPicked, noteOption, pickOption, takesNotes, typeWords } from "../../shared/questionChoice";
import { firstRequestId } from "../../shared/reopenedQuestions";
import { parseSideChatCommand } from "../../shared/sideChats";
import { useActions } from "../actions";
import { own } from "../../shared/optionNotes";
import { forgetQuestionAnswers, recalledQuestionAnswers } from "../questionAnswers";
import { citeInAnswer, setAnswerField, useAnswerPicture, useHeldAnswer, useOpensLarge, usedAnswerField, useQuestionPage } from "../questionCards";
import { noteFiles, type HeldAnswer, type HeldChoice } from "../../shared/heldAnswers";
import { HeldNote, useReconnecting } from "../reconnecting";
import { selectionMarkdown } from "../selectionMarkdown";
import { RowMenu, type RowMenuRequest } from "./RowMenu";
import { AnswerTabs } from "./AnswerTabs";
import { ComposerFormatting } from "./ComposerFormatting";
import { useComposerPreferences } from "../composerPreferences";
import { markdownField } from "../markdownField";
import { useQuestionWindow } from "../questionWindow";
import { useDateTimeFormat } from "../timeFormat";
import { putAway, writesElsewhere } from "../borrowedFocus";
import { messageField } from "../messageEditor/fieldInPage";
import { notePictures, type FieldPictures } from "../ownUndo";
import { answeredCardShown, ownQuestion, questionPageShown, untilNextChoice } from "../questionPlaces";
import { collapseOnEscape, CustomAnswer, QuestionContext, RequestHeading, useAnswerKeys, type Turn } from "./questionParts";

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
    <button ref={button} type="button" className="btn danger" disabled={disabled} aria-label="Dismiss" title="Dismiss the question" aria-expanded={asking} onClick={() => setAsking(!asking)}><Trash2Icon size={13} aria-hidden="true" /><span>Dismiss</span></button>
    {asking ? <div ref={showAsk} popover="manual" className="question-dismiss-ask" role="alertdialog" aria-label="Dismiss this question?"><p><strong>Dismiss this question?</strong>{reopens ? "You can still answer it later, from the chat." : "The agent gets no answer."}</p>
      <div><button type="button" className="btn" onClick={() => { setAsking(false); button.current?.focus(); }}>Keep</button><button type="button" className="btn danger" onClick={() => { setAsking(false); onDismiss(); }}>Dismiss</button></div></div> : null}
  </div>;
}

/** Copy and Cite for text selected in what a question shows. */
export function CitableContent({ children, field }: { readonly children: ReactNode; readonly field: () => HTMLTextAreaElement | null }) {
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
export function Context({ prompt, question, index, threadId, sourceThreadId = threadId }: { readonly prompt: Pick<ThreadPendingUserInput, "context"> & { readonly requestId: string; readonly questions: ReadonlyArray<Pick<Question, "context">> }; readonly question: Pick<Question, "context">; readonly index: number; readonly threadId: string; readonly sourceThreadId?: string }) {
  const own = question.context?.length ? <QuestionContext parts={question.context} threadId={threadId} sourceThreadId={sourceThreadId} requestId={prompt.requestId} /> : null;
  const shared = prompt.context?.length ? <QuestionContext parts={prompt.context} threadId={threadId} sourceThreadId={sourceThreadId} requestId={prompt.requestId} /> : null;
  if (!shared) return own;
  if (prompt.questions.length === 1) return <>{shared}{own}</>;
  return <>{own}{index > 0 && own ? <details className="question-shared"><summary>What {COUNTS[prompt.questions.length] ?? `all ${prompt.questions.length}`} questions are about</summary>{shared}</details> : <div className={own ? "question-shared" : undefined}>{shared}</div>}</>;
}

function AnswerFile({ file, machine, threadId, requestId, disabled, onRemove }: { readonly file: HeldAnswer["files"][number]; readonly machine: string; readonly threadId: string; readonly requestId: string; readonly disabled: boolean; readonly onRemove: (key: string) => void }) {
  const picture = useAnswerPicture(machine, threadId, requestId, file);
  return <div className={file.missing ? "composer-chip failed" : "composer-chip"} title={file.name}>{picture && !file.missing ? <img src={picture} alt="" /> : <FileIcon size={13} />}<span>{file.missing ? `${file.name} was not kept. Attach it again.` : file.name}</span>
    <button type="button" className="icon-button" aria-label={`Remove ${file.name}`} disabled={disabled} /* The cursor stays in the answer, so undo works right after. */ onMouseDown={(event) => event.preventDefault()} onClick={() => onRemove(file.key)}><XIcon size={11} /></button></div>;
}

/**
 * A question card with fork features: one question at a time, files in answers, a Dismiss that asks first, and a page
 * over the chat. Card and page are one component, so what was typed is the same in both. With fork features off again it
 * shows an answer that was begun with them, without what they add.
 */
export function QuestionCard({ state, machine, prompt, threadId, open, folded, stop, onTurn }: { /** The user put it away, instead of not having opened it yet. */ readonly folded: boolean; readonly stop: ReactNode; readonly state: HostStateSnapshot; readonly machine: string; readonly prompt: ThreadPendingUserInput; readonly threadId: string; readonly open: boolean; readonly onTurn: Turn }) {
  const run = useActions(), held = useReconnecting(), { requestId, questions } = prompt;
  const [seeds] = useState(() => seedUserInputDraftAnswers(questions, {})), answer = useHeldAnswer(state, machine, threadId, requestId, seeds, (id) => questions.some((entry) => entry.id === id && entry.multiSelect === true)), { held: mine } = answer, [large, setLarge] = useQuestionPage(threadId, requestId);
  const [shownIndex, setIndex] = useState(mine?.index ?? 0);
  // Typed while fork features were off, when nothing holds an answer; the page shown last is none.
  useEffect(() => {
    const typed = recalledQuestionAnswers(threadId, requestId), own = questions.filter(({ id }) => typed?.[id] && JSON.stringify(typed[id]) !== JSON.stringify(seeds[id]));
    if (typed && !(mine && (mine.files.length || Object.keys(mine.answers).length))) void Promise.all(own.map(({ id }) => answer.set(id, typed[id]!))).then(() => forgetQuestionAnswers(threadId, requestId), () => undefined);
  }, []);
  const fork = !!state.fork, undoId = (...option: ReadonlyArray<string>) => JSON.stringify([machine, threadId, firstRequestId(requestId), question.id, ...option]);
  const change = (next: PendingUserInputDraftAnswer) => { void answer.set(question.id, next).catch(() => undefined); };
  const [busy, setBusy] = useState(false), [fileError, setFileError] = useState<string | null>(null), [dropping, setDropping] = useState(false);
  const index = Math.min(shownIndex, questions.length - 1), question = questions[index]!, several = questions.length > 1;
  const show = (next: number) => { setIndex(next); answer.show(next); };
  const disabled = busy || !!mine?.sending || prompt.responseCapability === "not_resumable", takesText = question.allowCustomAnswer !== false || !question.options.length;
  const filesOf = (id: string) => answer.files.filter((file) => file.question === id), filesReady = (id: string) => filesOf(id).filter((file) => !file.missing).length;
  const draftOf = ({ id }: Question): HeldChoice & PendingUserInputDraftAnswer => { const files = filesReady(id); return { ...(answer.choice(id) ?? seeds[id]), ...noteFiles(answer.files, id), ...(files ? { attachmentCount: files } : {}) }; };
  const answered = (entry: Question) => entry.required === false || answerToSend(entry, draftOf(entry)) !== null;
  const touched = (entry: Question) => { const draft = draftOf(entry); return answerToSend(entry, draft) !== null && !!(draft.customAnswer?.trim() || draft.selectedOptionValues?.length || draft.notes || draft.attachmentCount); };
  const thread = state.threads.find((entry) => entry.id === threadId);
  const sideQuestion = thread?.sideChatBlock === undefined ? questions.find((entry) => parseSideChatCommand(draftOf(entry).customAnswer ?? "")) : undefined;
  const valid = !!sideQuestion || questions.every(answered);
  const submit = () => {
    if (!valid || disabled || held) return;
    setBusy(true);
    void answer.submit(sideQuestion?.id).finally(() => setBusy(false));
  };
  const dismiss = () => { setBusy(true); void answer.settle().then(() => run("dismissRequest", { threadId, requestId }), () => undefined).finally(() => setBusy(false)); };
  const addFiles = (files: ReadonlyArray<File | Promise<File>>, option?: string) => {
    setFileError(state.answering?.files ? null : "This T3 Code takes no files in answers. Send them as a message.");
    if (state.answering?.files) notePictures(undoId(...option === undefined ? [] : [option]), (option === undefined ? answer.choice(question.id)?.customAnswer : own(answer.choice(question.id)?.notes, option)) ?? "", answer.add(question.id, files, option));
  };
  /** A picture comes back with the undo of the field it stood under. */
  const removeFile = (key: string) => {
    const file = answer.files.find((entry) => entry.key === key); if (!file) return;
    if (!fork || file.missing || !file.type.startsWith("image/")) { answer.remove(key); return; }
    const { option } = file; notePictures(undoId(...option === undefined ? [] : [option]), (option === undefined ? answer.choice(question.id)?.customAnswer : own(answer.choice(question.id)?.notes, option)) ?? "", [key], false); answer.move({ keys: [key], joins: false });
  };
  /** The pictures under a field go and come back with its text, as in the message box. */
  const picturesOf = (option?: string): FieldPictures => ({ taken: () => fork && (state.cutTakes?.unnamed ?? true) ? answer.pictures(question.id, option) : [], move: answer.move });

  // An option's note: the one just opened or in use, and the option that a file dialog was opened for.
  const [noting, setNoting] = useState<string | null>(null), pickedFor = useRef<string | undefined>(undefined), notes = takesNotes(question);
  const noteField = () => { const field = document.activeElement; return field instanceof HTMLTextAreaElement && field.matches(".question-note") && root.current?.contains(field) ? field : null; };
  const addPicture = useRef(addFiles); addPicture.current = addFiles;
  useEffect(() => {
    if (!open && !large || disabled || !takesText || !state.answering?.files) return;
    // One answer takes it: that of the large question, which is on top, else that of the open card.
    const add = (event: Event) => { if (event.defaultPrevented || !large && questionPageShown()) return; event.preventDefault(); addPicture.current([(event as CustomEvent<Promise<File>>).detail]); };
    window.addEventListener("t3-add-to-answer", add); return () => window.removeEventListener("t3-add-to-answer", add);
  }, [open, large, disabled, takesText, !!state.answering?.files]);
  const root = useRef<HTMLFormElement>(null), content = useRef<HTMLDivElement>(null), wasOpen = useRef(false);
  const [preferences, setPreferences] = useComposerPreferences(), picker = useRef<HTMLInputElement>(null), { dateTime } = useDateTimeFormat();
  const answerField = () => root.current?.querySelector<HTMLTextAreaElement>("textarea.question-custom") ?? null;
  const focusAnswer = () => { const box = answerField(); if (!box || box.disabled) { if (!root.current?.contains(document.activeElement?.closest(".question-option") ?? null)) root.current?.querySelector<HTMLElement>(".question-option input")?.focus({ preventScroll: true }); return; } box.focus({ preventScroll: true }); box.setSelectionRange(box.value.length, box.value.length); };
  // A click on an option or a tab goes on in the field: typing is what comes next, and Space on an option would take it back.
  // One that comes by itself takes over from the message box it stands in for, and else leaves the focus where it was.
  const first = useRef(true);
  useLayoutEffect(() => {
    const inMessage = !!document.activeElement?.closest(".composer-box");
    if (open && !wasOpen.current && (first.current ? inMessage && document.hasFocus() : true)) focusAnswer();
    wasOpen.current = open; first.current = false;
  }, [open]);
  useLayoutEffect(() => {
    if (!large) return;
    const chat = document.getElementById("root");
    if (chat) putAway(chat, true);
    // At most one is open, and the one that is large counts as that, also when an editor tab was opened for it over another.
    if (!open) onTurn(true);
    focusAnswer();
    // What comes from the editor reveals this tab for the message box, which is out of reach now, so the writing goes on here.
    const goOn = () => { requestAnimationFrame(() => { if (document.activeElement !== root.current && root.current?.contains(document.activeElement)) return; const used = usedAnswerField(); if (used && root.current?.contains(used)) used.focus({ preventScroll: true }); else focusAnswer(); }); };
    window.addEventListener("t3-focus-composer", goOn);
    return () => { window.removeEventListener("t3-focus-composer", goOn); if (chat) putAway(chat, false); requestAnimationFrame(() => { if (writesElsewhere(null)) return; const button = root.current?.querySelector<HTMLElement>("[data-question-large]"), message = messageField(); if (button) button.focus(); else if (message && !message.dom.closest("[hidden]")) message.focus(); }); };
  }, [large]);
  // Each question starts at its top.
  useLayoutEffect(() => { for (const part of root.current?.querySelectorAll(".question-scroll, .question-page-content") ?? []) part.scrollTop = 0; }, [index, large]);
  useEffect(() => () => setAnswerField(null), []);
  const choose = (value: string) => change(pickOption(question, answer.choice(question.id) ?? seeds[question.id], value));
  // Digits 1–9 pick an option of the question shown; picking only selects. In the page every letter goes into the answer.
  useAnswerKeys((open || large) && !disabled, question.options.length, answerField, () => large ? document.body : root.current, (at) => { const option = question.options[at]!; choose(option.value ?? option.label); });

  const enlarge = () => {
    // The narrow side bar has no room for the page, so an editor tab shows it.
    if (document.body.dataset.secondaryChat === "true") { const wanted = untilNextChoice(); void answer.settle().then(() => wanted() && run("openInTab", { question: { threadId, requestId } }), () => undefined); }
    else setLarge(true);
  };
  /** A note or words of the user's own in this card. The field counts also while the keyboard is out of the window, as when the setting is changed. */
  const writesHere = () => { const used = usedAnswerField(); return !!used && !!root.current?.contains(used) && (used.matches(".question-note") || used.value !== (seeds[question.id]?.customAnswer ?? "")); };
  useOpensLarge(fork && (open || large) && state.questionOpensAs === "window", large, { machine, threadId, requestId }, () => writesHere() || answeredCardShown() || writesElsewhere(null) && !document.activeElement?.closest(".composer-box") && !root.current?.contains(document.activeElement), enlarge);
  const tabs = <div className="question-tabs" role="tablist" aria-label="Questions" onKeyDown={(event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault(); const next = (index + (event.key === "ArrowRight" ? 1 : questions.length - 1)) % questions.length;
    show(next); event.currentTarget.querySelectorAll<HTMLElement>("button")[next]?.focus();
  }}>{questions.map((entry, at) => <button type="button" role="tab" key={entry.id} aria-selected={at === index} tabIndex={at === index ? 0 : -1} aria-label={touched(entry) ? `${entry.header || `Question ${at + 1}`}, answered` : undefined} onClick={(event) => { show(at); if (event.detail) requestAnimationFrame(focusAnswer); }}>{touched(entry) ? <span className="question-answered" aria-hidden="true"><CheckIcon size={9} /></span> : null}{entry.header || `Question ${at + 1}`}</button>)}</div>;
  const drop = takesText ? {
    onDragOver: (event: DragEvent) => { if (!event.dataTransfer.types.includes("Files")) return; event.preventDefault(); event.stopPropagation(); if (!dropping) setDropping(true); },
    onDragLeave: (event: DragEvent<HTMLElement>) => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropping(false); },
    onDrop: (event: DragEvent) => { setDropping(false); if (!event.dataTransfer.files.length) return; event.preventDefault(); event.stopPropagation(); addFiles([...event.dataTransfer.files]); },
  } : {};
  const editor = markdownField(() => noteField() ?? answerField(), preferences.listAssist), onEditingKey = fork ? editor.key : () => false, onEditingPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => { if (fork) editor.paste(event); }, next = index < questions.length - 1;
  const fileList = (files: typeof answer.files) => files.length ? <div className="answer-files" role="group" aria-label="Files of this answer">{files.map((file) => <AnswerFile key={file.key} file={file} machine={machine} threadId={threadId} requestId={requestId} disabled={disabled} onRemove={removeFile} />)}</div> : null;
  const fields = <fieldset key={`answer:${question.id}`} disabled={disabled}><legend><JustifiedText text={question.question} /></legend>
    <div className="question-options">{question.options.map((option, at) => {
      const value = option.value ?? option.label, selected = isOptionPicked(question, draftOf(question), value), id = `${question.id}:${value}`;
      const note = own(answer.choice(question.id)?.notes, value) ?? "", files = filesOf(question.id).filter((file) => file.option === value), noted = notes && (note !== "" || files.length > 0 || noting === id);
      const row = <label className={selected ? "question-option selected" : "question-option"} key={value}>
        <input type={question.multiSelect ? "checkbox" : "radio"} name={question.id} checked={selected} aria-keyshortcuts={at < 9 ? `${at + 1} Alt+${at + 1}` : undefined} onClick={(event) => { choose(value); if (event.detail) focusAnswer(); }} readOnly />
        <span><strong>{option.label}</strong><small><JustifiedText text={option.description} /></small>{option.preview ? <pre className="whitespace-pre-wrap">{option.preview}</pre> : null}</span>{at < 9 ? <kbd className="question-option-key" aria-hidden="true">{large ? `Alt+${at + 1}` : at + 1}</kbd> : null}</label>;
      return notes ? <div key={value}><div className="question-option-row">{row}{fork ? <button type="button" className="note-add" style={noted ? { visibility: "hidden" } : undefined} aria-label={`Add a note to ${option.label}`} onClick={() => setNoting(id)}>+ note</button> : null}</div>
        {noted ? <OptionNote undoId={undoId(value)} pictures={picturesOf(value)} label={option.label} text={note} focus={noting === id} files={fileList(files)} onEditingKey={onEditingKey} onEditingPaste={onEditingPaste} onFiles={(files) => addFiles(files, value)} onFocus={(field) => { setNoting(id); setAnswerField(field); }}
          onChange={(text) => { setNoting(id); change(noteOption(answer.choice(question.id) ?? seeds[question.id], value, text)); }} onLeave={() => setNoting((before) => before === id ? null : before)} onDone={focusAnswer} /> : null}</div> : row;
    })}</div>
  </fieldset>;
  // In its own window the question is all there is, so leaving it closes that window.
  const inOwnWindow = large && ownQuestion() !== null, leave = () => { if (inOwnWindow) void answer.settle().then(() => run("closeChatTab"), () => undefined); else setLarge(false); };
  const toOwnWindow = () => { const wanted = untilNextChoice(); void answer.settle().then(() => wanted() && run("openInTab", { question: { threadId, requestId }, ownWindow: true }), () => undefined).then((opened) => { if (opened) setLarge(false); }); };
  const toMessage = () => { setLarge(false); onTurn(false); };
  const box = <div className={fork ? "answer-box" : undefined} data-outlined={fork && !large ? "answer" : undefined}>
    {fork ? <ComposerFormatting disabled={disabled || !takesText} listAssist={preferences.listAssist} onListAssist={() => setPreferences({ listAssist: !preferences.listAssist })} onAttach={() => { const note = noteField(); pickedFor.current = note ? noting?.slice(question.id.length + 1) : undefined; picker.current?.click(); }} onFormat={editor.format} onIndent={editor.indent} assistIcon tabs={large ? undefined : <AnswerTabs open="answer" onOpen={toMessage} />} /> : null}
    <input ref={picker} type="file" multiple hidden onChange={(event) => { addFiles([...event.target.files ?? []], pickedFor.current); event.target.value = ""; if (pickedFor.current === undefined) focusAnswer(); }} />
    {takesText ? <CustomAnswer key={question.id} undoId={undoId()} pictures={picturesOf()} disabled={disabled} onEditingKey={onEditingKey} sendShortcut={state.sendShortcut} className={dropping ? "question-custom dropping" : "question-custom"} aria-label={`Answer: ${question.header}`} placeholder={!question.options.length ? "Your answer…" : fork ? "Comment on the whole question" : "Add words, or answer in your own…"} value={draftOf(question).customAnswer ?? ""} onFocus={(event) => setAnswerField(event.currentTarget)}
      onPaste={(event) => { if (!event.clipboardData.files.length) { onEditingPaste(event); return; } event.preventDefault(); addFiles([...event.clipboardData.files]); }}
      onChange={(event) => change(typeWords(question, answer.choice(question.id) ?? seeds[question.id], event.target.value))} /> : fork ? <p className="answer-none">Pick an option above.</p> : null}
    {fileList(filesOf(question.id).filter((file) => file.option === undefined || !notes))}
    {answer.error ? <p className="composer-attachment-error" role="alert">{answer.error}{answer.discard ? <> <button type="button" className="text-button" onClick={answer.discard}>Discard my change</button></> : null}</p> : null}{mine?.unsure && !mine.sending ? <p className="composer-attachment-error" role="status">This may have been sent. Look before you send again.</p> : null}
    {fileError ? <p className="composer-attachment-error" role="alert">{fileError}</p> : null}
    {prompt.responseCapability === "not_resumable" ? <p className="subtle">The provider process has ended. Restart the turn to respond.</p> : null}<HeldNote held={held} />
    <div className="request-actions">{fork ? stop : null}{next ? <button type="button" className={valid ? "btn" : "btn primary"} disabled={busy} onClick={() => { show(index + 1); requestAnimationFrame(focusAnswer); }}>Next</button> : null}
      {!next || valid ? <button type="submit" className="btn primary" disabled={disabled || held || !valid} title={valid ? undefined : several ? "Answer every question first" : undefined}>{busy ? "Sending…" : several ? "Submit answers" : "Submit answer"}</button> : null}</div>
  </div>;
  const dismissButton = prompt.dismissible ? <DismissQuestion disabled={busy || held} reopens={!!state.answering?.reopen} onDismiss={dismiss} /> : null;
  const onSubmit = (event: { preventDefault: () => void }) => { event.preventDefault(); submit(); };
  const frame = useQuestionWindow(state.fork?.questionWindow, (value) => { void run("saveQuestionWindow", { value }); }, inOwnWindow);
  // Without anything to read beside it, the answers take the whole window.
  const explained = !!(question.context?.length || prompt.context?.length);
  const asked = `asked ${dateTime(new Date(prompt.createdAt))}`;
  const context = <CitableContent key={`context:${question.id}`} field={answerField}><Context prompt={prompt} question={question} index={index} threadId={threadId} /></CitableContent>, enlargeButton = <button type="button" className="icon-button" data-question-large aria-label="Open the question large" title="Open large" onClick={enlarge}><Maximize2Icon size={13} /></button>;
  const leaveLarge = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.nativeEvent.isComposing) { event.stopPropagation(); if (!inOwnWindow) setLarge(false); } };
  const barButton = (name: string, press: () => void, icon: ReactNode) => <button type="button" className="icon-button" aria-label={name} title={name} /* The keyboard stays in the answer. */ onMouseDown={(event) => event.preventDefault()} onClick={press}>{icon}</button>;
  if (large && !fork) return createPortal(<form ref={root} tabIndex={-1} className="question-plain-page" aria-label="Question" onSubmit={onSubmit} {...drop} onKeyDown={leaveLarge}>
    <div className="question-plain-bar">{tabs}<button type="button" className="btn" onClick={() => setLarge(false)}>Back to the chat</button>{dismissButton}</div>
    <div className="question-page-body"><div className="question-page-content" ref={content}><h2>{question.header}</h2>{context}</div><div className="question-page-answer">{fields}{box}</div></div>
  </form>, document.body);
  if (large) return <>
    {createPortal(<><div className="question-page-behind" /><form ref={root} tabIndex={-1} className={frame.className} style={frame.style} aria-label="Question" onSubmit={onSubmit} {...drop} onKeyDown={leaveLarge}>
      <div className="question-page-bar" {...frame.topRow}><strong>{question.header}</strong><span className="question-asked">{asked}</span>
        {inOwnWindow ? null : barButton("Move to a window of its own", toOwnWindow, <AppWindowIcon size={14} />)}{barButton("Back to the card", leave, <Minimize2Icon size={14} />)}{inOwnWindow ? null : barButton("Fold to one line", toMessage, <MinusIcon size={14} />)}
        {frame.onToggleMaximized ? barButton(frame.maximized ? "Restore" : "Maximize", frame.onToggleMaximized, frame.maximized ? <CopyIcon size={13} style={{ transform: "scaleX(-1)" }} /> : <SquareIcon size={13} />) : null}</div>
      <div className="question-page-body">{explained ? <div className="question-page-content" ref={content}><h2>{question.header}</h2>{context}</div> : null}
        <div className={explained ? "question-page-answer" : "question-page-answer alone"} style={explained ? frame.answersStyle : undefined}>{explained ? frame.line : null}<div className="question-scroll">{fields}</div>{several || dismissButton ? <div className="question-page-dismiss">{several ? tabs : null}{dismissButton}</div> : null}<div className="answer-fit">{box}</div></div></div>
      {frame.edges}
    </form></>, document.body)}
    <div className="question-card collapsed behind" aria-hidden="true"><span className="request-heading"><Maximize2Icon size={14} /><strong>Question</strong><span className="request-question">{question.question}</span></span></div>
  </>;
  if (!fork) return <form ref={root} className={open ? "question-card" : "question-card collapsed"} {...drop} onKeyDown={(event) => collapseOnEscape(event, open, onTurn)} onSubmit={onSubmit}>
    <div className="question-head"><RequestHeading question={question} open={open} summary="" onTurn={onTurn} />{open ? <>{enlargeButton}{dismissButton}</> : null}</div>
    {open ? <>{several ? tabs : null}{context}{fields}{box}</> : null}
  </form>;
  if (!open) return <form ref={root} className="question-card collapsed" onSubmit={onSubmit}>
    <button type="button" className="request-heading" aria-expanded={false} aria-label={`Agent needs your input: ${question.header}. ${question.question}`} title="Answer" onClick={() => onTurn(true)}>
      {folded ? <><ChevronRightIcon size={14} aria-hidden="true" /><strong>Question</strong><span className="request-question">{question.question}</span></>
        : <><CircleHelpIcon size={14} aria-hidden="true" /><strong>{question.header}</strong><span className="request-question">{question.question}</span><span className="request-answer">Answer</span></>}
    </button>
  </form>;
  return <form ref={root} className="question-card asks" {...drop} onKeyDown={(event) => collapseOnEscape(event, open, onTurn)} onSubmit={onSubmit}>
    <div className="question-part">
      <div className="question-head">{enlargeButton}<button type="button" className="request-heading" aria-expanded aria-label={`Agent needs your input. Question: ${question.header}`} title="Back to my message" onClick={() => onTurn(false)}><ChevronDownIcon size={14} aria-hidden="true" /><strong>Question</strong><span className="request-question">· {question.header}<span className="question-asked"> · {asked}</span></span></button>
        {dismissButton}</div>
      <div className="question-scroll">{context}{fields}</div>{several ? tabs : null}
    </div>
    {box}
  </form>;
}
