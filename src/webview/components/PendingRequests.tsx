import { secretRequestPrivacyNote } from "@t3tools/client-runtime/secret-request";
import { registerSecretFill } from "../secretFill";
import { seedUserInputDraftAnswers } from "@t3tools/client-runtime/state/thread-requests";
import { type PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
/** T3's docked approval/question flow, with responses sent through the host. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ThreadPendingApproval, ThreadPendingUserInput } from "@t3tools/client-runtime/state/thread-requests";
import type { ChildRequestSummary, HostStateSnapshot, PendingSecretRequest } from "../../shared/bridge";
import { parseSideChatCommand } from "../../shared/sideChats";
import { useActions } from "../actions";
import { HeldNote, useReconnecting } from "../reconnecting";
import { useBridgeQuery } from "../useBridgeQuery";
import { QuestionCard } from "./QuestionCard";
import { clip, collapseOnEscape, CustomAnswer, QuestionContext, questionSummary, RequestHeading, useAnswerKeys, type Turn } from "./questionParts";
import { writesElsewhere } from "../borrowedFocus";
import { questionPageShown } from "../questionCards";
import { ComposerPendingApprovalPanel } from "./t3/ComposerPendingApprovalPanel";
import type { SendShortcut } from "../../shared/sendShortcut";
import { digitShortcutQuestion } from "../../shared/questionShortcuts";
import { answerToSend, isOptionPicked, pickOption, typeWords } from "../../shared/questionChoice";
import { firstRequestId } from "../../shared/reopenedQuestions";
import { isFolded, openQuestion, questionToReopen, turnQuestion } from "../questionPlaces";
import { carryUnsentAnswersToDraft, forgetQuestionAnswers, noteUnansweredQuestions, pruneQuestionAnswers, recalledQuestionAnswers, rememberQuestionAnswers, restoreUnsentAnswers } from "../questionAnswers";

/** Collapsed summary: the first non-empty line of the approval's command or prompt. */
function approvalSummary(approval: ThreadPendingApproval) {
  const line = approval.detail?.split("\n").find((text) => text.trim());
  return line ? clip(line.trim()) : "Approval needed";
}

function UserInput({ byLabel, prompt, threadId, sideChatAvailable, sendShortcut, open, onTurn }: { byLabel: boolean; prompt: ThreadPendingUserInput; threadId: string; sideChatAvailable: boolean; sendShortcut: SendShortcut | undefined; open: boolean; onTurn: Turn }) {
  const run = useActions();
  const held = useReconnecting();
  const card = useRef<HTMLFormElement>(null);
  const wasOpen = useRef(open);
  const [drafts, setDrafts] = useState<Record<string, PendingUserInputDraftAnswer>>(() => recalledQuestionAnswers(threadId, prompt.requestId) ?? seedUserInputDraftAnswers(prompt.questions, {}));
  // Mirrored outside the card: if Stop or a provider timeout closes the question, the typed text goes to the composer.
  useEffect(() => { rememberQuestionAnswers(threadId, prompt.requestId, drafts); }, [threadId, prompt.requestId, drafts]);
  const [busy, setBusy] = useState(false);
  const disabled = busy || prompt.responseCapability === "not_resumable";
  // The question card has its own input. Unavailable side-chat commands remain literal answers.
  const sideQuestion = sideChatAvailable ? prompt.questions.find(question => parseSideChatCommand(drafts[question.id]?.customAnswer ?? "")) : undefined;
  const valid = !!sideQuestion || prompt.questions.every(question => question.required === false || answerToSend(question, drafts[question.id]) !== null);
  const submit = () => {
    if (!valid || disabled || held) return;
    setBusy(true);
    if (sideQuestion) {
      void run("sendMessage", { threadId, text: drafts[sideQuestion.id]?.customAnswer, fromQuestion: true }).then(ok => {
        if (ok) setDrafts(previous => ({ ...previous, [sideQuestion.id]: typeWords(sideQuestion, previous[sideQuestion.id], "") }));
      }).finally(() => setBusy(false));
      return;
    }
    // Forgotten before sending, so a Stop that lands while the answer is in flight cannot also copy it into the composer;
    // remembered again if the send fails, since the answer is then still the person's only copy.
    forgetQuestionAnswers(threadId, prompt.requestId);
    void run("respondToRequest", { threadId, requestId: prompt.requestId, answers: Object.fromEntries(prompt.questions.map(question => [question.id, answerToSend(question, drafts[question.id], byLabel) ?? ""])) }).then((ok) => { if (!ok) restoreUnsentAnswers(threadId, prompt.requestId, drafts); }).finally(() => setBusy(false));
  };
  useLayoutEffect(() => {
    // Only re-expanding moves focus into the card; the first render keeps focus where it was.
    if (open && !wasOpen.current) (card.current?.querySelector<HTMLElement>("fieldset .question-custom") ?? card.current?.querySelector<HTMLElement>(".question-option input"))?.focus();
    wasOpen.current = open;
  }, [open]);
  // Digits 1–9 pick an option of the question focus is in (else the first with options), as in T3 Code.
  // Picking only selects; Submit still sends the answers.
  const [focusedQuestion, setFocusedQuestion] = useState<string | null>(null);
  const digitQuestion = open && !disabled ? digitShortcutQuestion(prompt.questions, focusedQuestion) : undefined;
  // The field of that question; one without options is typed into where it is focused.
  const keyField = () => { const id = digitQuestion?.id ?? focusedQuestion ?? prompt.questions[0]?.id; return [...card.current?.querySelectorAll<HTMLElement>("fieldset") ?? []].find(({ dataset }) => dataset.question === id)?.querySelector<HTMLTextAreaElement>(".question-custom") ?? null; };
  useAnswerKeys(open && !disabled, digitQuestion?.options.length ?? 0, keyField, () => card.current, (index) => {
    const option = digitQuestion!.options[index]!;
    setDrafts(previous => ({ ...previous, [digitQuestion!.id]: pickOption(digitQuestion!, previous[digitQuestion!.id], option.value ?? option.label) }));
  });
  return <form ref={card} className={open ? "question-card" : "question-card collapsed"} onKeyDown={(event) => collapseOnEscape(event, open, onTurn)} onSubmit={(event) => { event.preventDefault(); submit(); }}>
    <RequestHeading question={prompt.questions[0]} open={open} summary={questionSummary(prompt.questions[0])} onTurn={onTurn} />
    {open ? <><QuestionContext parts={prompt.context} threadId={threadId} requestId={prompt.requestId} />
    {prompt.replies?.map((reply) => <div key={reply.runId} className="question-history"><strong>You asked: {reply.question}</strong><QuestionContext parts={reply.answer} threadId={threadId} requestId={prompt.requestId} /></div>)}
    {prompt.questions.map((question) => <fieldset key={question.id} data-question={question.id} disabled={disabled} onFocus={() => setFocusedQuestion(question.id)}><legend>{question.question}</legend>
      <QuestionContext parts={question.context} threadId={threadId} requestId={prompt.requestId} />
      <div className="question-options">{question.options.map((option, index) => {
        const value = option.value ?? option.label;
        const selected = isOptionPicked(question, drafts[question.id], value);
        return <label className={selected ? "question-option selected" : "question-option"} key={value}>
          <input type={question.multiSelect ? "checkbox" : "radio"} name={question.id} checked={selected} aria-keyshortcuts={digitQuestion?.id === question.id && index < 9 ? `${index + 1} Alt+${index + 1}` : undefined} onClick={(event) => {
            if (event.detail) { const box = event.currentTarget.closest("fieldset")?.querySelector<HTMLTextAreaElement>(".question-custom"); box?.focus({ preventScroll: true }); box?.setSelectionRange(box.value.length, box.value.length); }
            setDrafts(previous => ({ ...previous, [question.id]: pickOption(question, previous[question.id], value) }));
          }} readOnly /><span><strong>{option.label}</strong><small>{option.description}</small>{option.preview ? <pre className="whitespace-pre-wrap">{option.preview}</pre> : null}</span>
          {digitQuestion?.id === question.id && index < 9 ? <kbd className="question-option-key" aria-hidden="true">{index + 1}</kbd> : null}
        </label>;
      })}</div>
      {question.allowCustomAnswer !== false || !question.options.length ? <CustomAnswer sendShortcut={sendShortcut} aria-label={`Answer: ${question.header}`} placeholder={question.options.length ? "Add words, or answer in your own…" : "Your answer…"} value={drafts[question.id]?.customAnswer ?? ""} onChange={(event) => {
        setDrafts(previous => ({ ...previous, [question.id]: typeWords(question, previous[question.id], event.target.value) }));
      }} /> : null}
    </fieldset>)}
    {prompt.responseCapability === "not_resumable" ? <p className="subtle">The provider process has ended. Restart the turn to respond.</p> : null}
    <HeldNote held={held} />
    <div className="request-actions">{prompt.dismissible ? <button type="button" className="btn" disabled={busy || held} onClick={() => { setBusy(true); void run("dismissRequest", { threadId, requestId: prompt.requestId }).finally(() => setBusy(false)); }}>Dismiss</button> : null}<button type="submit" className="btn primary" disabled={disabled || held || !valid}>{busy ? "Sending…" : "Submit answers"}</button></div>
    </> : null}
  </form>;
}

function ApprovalCard({ approval, pendingCount, threadId, sendShortcut, open, onTurn }: { approval: ThreadPendingApproval; pendingCount: number; threadId: string; sendShortcut: SendShortcut | undefined; open: boolean; onTurn: Turn }) {
  const run = useActions(); const held = useReconnecting(); const [responding, setResponding] = useState(false); const [feedback, setFeedback] = useState("");
  return <div className={open ? "approval-card" : "approval-card collapsed"} onKeyDown={(event) => collapseOnEscape(event, open, onTurn)}>
    <RequestHeading open={open} summary={approvalSummary(approval)} onTurn={onTurn} />
    {open ? <>
      <ComposerPendingApprovalPanel approval={approval} pendingCount={pendingCount} />
      {approval.supportsFeedback ? <CustomAnswer sendShortcut={sendShortcut} aria-label="Optional decline feedback" placeholder="Optional feedback when declining…" value={feedback} disabled={responding} onChange={event => setFeedback(event.target.value)} /> : null}
      <HeldNote held={held} />
      <div className="request-actions">{(approval.options ?? [
        { decision: "decline", label: "Decline" }, { decision: "acceptForSession", label: "Allow this session" }, { decision: "accept", label: "Approve" },
      ]).map((option) => <button type="button" className={option.decision === "accept" ? "btn primary" : "btn"} key={option.decision} title={"warning" in option ? option.warning : undefined} disabled={responding || held || approval.responseCapability !== "live"} onClick={() => {
        setResponding(true);
        void run("respondToRequest", { threadId, requestId: approval.requestId, decision: option.decision, ...(option.decision === "decline" && approval.supportsFeedback ? { feedback } : {}) }).finally(() => setResponding(false));
      }}>{option.label}</button>)}</div>
    </> : null}
  </div>;
}

/**
 * Private entry for an agent's `request_secret`. The secret lives only in this component's state: it is never
 * drafted, persisted, logged or echoed, and is cleared after a successful save and on unmount. The field is a
 * text input masked with `-webkit-text-security` (as T3's web UI does; VS Code webviews are Chromium) rather than
 * `type="password"`, so password managers and "save password" prompts leave it alone.
 */
function SecretRequestCard({ request, threadId, open, onTurn }: { request: PendingSecretRequest; threadId: string; open: boolean; onTurn: Turn }) {
  const run = useActions();
  const held = useReconnecting();
  const card = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(open);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const trimmed = secret.trim();
  useEffect(() => () => { setSecret(""); if (field.current) field.current.value = ""; }, []);
  // A single key pasted into the composer fills this field while it is empty (T3 0.1.17).
  const fill = useRef<(value: string) => boolean>(() => false);
  fill.current = (value) => {
    if (secret || busy) return false;
    onTurn(true);
    setSecret(value); setFailed(false);
    requestAnimationFrame(() => field.current?.focus());
    return true;
  };
  useEffect(() => registerSecretFill(threadId, (value) => fill.current(value)), [threadId]);
  const answer = (value: { type: "save"; secret: string } | { type: "decline" }) => {
    setBusy(true); setFailed(false);
    void run("answerSecretRequest", { threadId, turnItemId: request.turnItemId, answer: value }).then((ok) => {
      if (ok) setSecret(""); else setFailed(true);
    }).catch(() => setFailed(true)).finally(() => setBusy(false));
  };
  // The fieldset is disabled while saving, which drops focus; give it back once a failed save re-enables the field.
  useEffect(() => { if (failed && !busy && !writesElsewhere(field.current)) field.current?.focus(); }, [failed, busy]);
  useLayoutEffect(() => {
    if (open && !wasOpen.current) field.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const errorId = `secret-error-${request.turnItemId}`;
  return <form ref={card} data-v2-item-type="secret_request" className={open ? "question-card secret-card" : "question-card secret-card collapsed"} onKeyDown={(event) => collapseOnEscape(event, open, onTurn)} onSubmit={(event) => { event.preventDefault(); if (trimmed && !busy && !held) answer({ type: "save", secret: trimmed }); }}>
    <RequestHeading open={open} summary={request.label} onTurn={onTurn} />
    {open ? <>
      <fieldset disabled={busy}>
        <legend>{request.label}</legend>
        {request.reason.trim() ? <p className="subtle secret-reason">{request.reason}</p> : null}
        {request.delivery === "file" ? <p className="subtle">{secretRequestPrivacyNote(request)}</p> : null}
        <input ref={field} data-broadcast-field className="question-custom secret-input" type="text" value={secret} placeholder={request.placeholder ?? "Paste the secret"} aria-label={request.label} aria-invalid={failed || undefined} aria-describedby={failed ? errorId : undefined}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} data-1p-ignore data-lpignore="true" data-bwignore onChange={(event) => { setSecret(event.target.value); setFailed(false); }} />
        {failed ? <p id={errorId} className="secret-error" role="alert">Could not answer the request. Try again.</p> : null}
      </fieldset>
      <HeldNote held={held} />
      <div className="request-actions"><button type="button" className="btn" disabled={busy || held} onClick={() => answer({ type: "decline" })}>Decline</button><button type="submit" className="btn primary" disabled={busy || held || !trimmed}>{busy ? "Saving…" : "Save"}</button></div>
    </> : null}
  </form>;
}

/**
 * An approval held by a descendant conversation, answerable here (T3 0.1.7).
 *
 * Only accept/decline is offered: the child's own tab carries the full request detail, and this
 * exists so a parent is not blocked waiting on a child the reader has not opened.
 */
function ChildApprovalCard({ request }: { readonly request: ChildRequestSummary }) {
  const run = useActions();
  const held = useReconnecting();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What is actually being approved. Fetched only when the reader asks to see it: the parent does
  // not subscribe to the child, so this costs a round trip per card, and a conversation can hold
  // several. Nothing is fetched while the card merely sits on screen.
  const [revealed, setRevealed] = useState(false);
  const detail = useBridgeQuery<{ requestKind: string; detail?: string; reason?: string }>(
    "childRequestDetail", { threadId: request.threadId, requestId: request.requestId },
    revealed ? `${request.threadId}:${request.requestId}` : null);
  const respond = (decision: "accept" | "decline") => {
    setBusy(true); setError(null);
    void run("respondToRequest", { threadId: request.threadId, requestId: request.requestId, decision })
      .then((ok) => { if (!ok) setError("This request could not be answered. Open the conversation to respond."); })
      .finally(() => setBusy(false));
  };
  return <section className="pending-request child-approval" aria-label={`Approval for ${request.title}`}>
    <header><span className="child-approval-kind">{request.kind.replace(/[-_]/g, " ")}</span><strong title={request.title}>{request.title}</strong></header>
    {detail.data?.detail ? <pre className="child-approval-detail">{detail.data.detail}</pre>
      : detail.error ? <p className="subtle">Could not read what this conversation is asking for. Open it to respond.</p>
      : revealed ? <p className="subtle">Reading what this conversation is asking for…</p>
      : <p className="subtle">A delegated conversation is waiting for approval.</p>}
    {detail.data?.reason ? <p className="subtle">{detail.data.reason}</p> : null}
    <HeldNote held={held} />
    <div className="child-approval-actions">
      <button type="button" className="btn" disabled={busy || held} onClick={() => respond("decline")}>Decline</button>
      {/* Approving blind is the risk here, so Approve stays out of reach until the request is shown. */}
      {detail.data?.detail
        ? <button type="button" className="btn primary" disabled={busy || held} onClick={() => respond("accept")}>Approve</button>
        : <button type="button" className="btn" disabled={busy || held || revealed} onClick={() => setRevealed(true)}>{revealed ? "Reading…" : "Show request"}</button>}
      <button type="button" className="text-button" disabled={busy} onClick={() => { void run("selectThread", { threadId: request.threadId }); }}>Open conversation</button>
    </div>
    {error ? <p role="alert">{error}</p> : null}
  </section>;
}

/** The way between a question and the message box, for the box's own tabs. */
export interface QuestionTurns { readonly open: () => void; readonly fold: () => void }
/** `writing`: whether a message is being written, or undefined while its draft is still on its way. */
export function PendingRequests({ state, writing, focusMessage, turns, onAsking, stop }: { state: HostStateSnapshot; writing: boolean | undefined; focusMessage: () => void; turns: RefObject<QuestionTurns | null>; /** A question with its own answer box is open, so the message box makes room. */ onAsking: (asking: boolean) => void; /** The agent's Stop, for the answer box. */ stop: ReactNode }) {
  // Approvals and secrets start expanded. A question has its own place, which is kept outside.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [, redraw] = useState({});
  const threadId = state.activeThreadId, machine = useRef("");
  // A question that closed unanswered (Stop, provider timeout) returns what was typed in it to this conversation's draft.
  const fork = !!state.fork, unanswered = fork ? "" : state.pending.unansweredUserInputIds?.join("\n") ?? "";
  useEffect(() => {
    if (!threadId) return;
    noteUnansweredQuestions(threadId, unanswered ? unanswered.split("\n") : []);
    if (unanswered) carryUnsentAnswersToDraft(threadId, unanswered.split("\n"));
  }, [threadId, unanswered]);
  const openQuestions = state.pending.userInputs.map((input) => input.requestId).join("\n");
  useEffect(() => {
    if (threadId && !fork) pruneQuestionAnswers(threadId, new Set([...openQuestions.split("\n"), ...unanswered.split("\n")].filter(Boolean)));
  }, [threadId, openQuestions, unanswered, fork]);
  // Under a large question none opens by itself: it would take keys and pictures that are meant for the one on top.
  const asked = state.pending.userInputs, askedIds = asked.map(({ requestId }) => requestId), openId = threadId ? openQuestion(threadId, askedIds, writing === false && questionPageShown() ? true : writing) : undefined;
  const boxed = (requestId: string) => fork || !!state.answering?.held[firstRequestId(requestId)], asking = fork && openId !== undefined;
  useLayoutEffect(() => { onAsking(asking); }, [asking, onAsking]);
  useLayoutEffect(() => () => onAsking(false), [onAsking]);
  const turn = (requestId: string, opens: boolean) => { turnQuestion(threadId!, askedIds, requestId, opens); redraw({}); if (!opens) focusMessage(); };
  turns.current = { open: () => { const id = threadId ? questionToReopen(threadId, askedIds) : undefined; if (id && openId === undefined) turn(id, true); }, fold: () => { if (openId !== undefined) turn(openId, false); } };
  // With the focus beside the card Escape folds it, too; whatever is open above it closes first.
  useEffect(() => {
    if (!asking) return;
    let closes = false;
    const before = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") closes = document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], .question-page') !== null; };
    const press = (event: globalThis.KeyboardEvent) => { if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing || closes) return; event.preventDefault(); turns.current?.fold(); };
    window.addEventListener("keydown", before, true); window.addEventListener("keydown", press); return () => { window.removeEventListener("keydown", before, true); window.removeEventListener("keydown", press); };
  }, [asking, turns]);
  if (!threadId) return null;
  const approval = state.pending.approvals[0];
  // The machine stays the last one known, so a card whose machine went away says so instead of asking another one.
  if (state.answering) machine.current = state.answering.machine;
  const secret = state.pending.secrets[0];
  const collapse = (requestId: string, closed: boolean) => setCollapsed((previous) => ({ ...previous, [requestId]: closed }));
  return <div className={fork ? "pending-requests on-box" : "pending-requests"}>
    {approval ? <ApprovalCard key={approval.requestId} approval={approval} pendingCount={state.pending.approvals.length} threadId={threadId} sendShortcut={state.sendShortcut} open={!collapsed[approval.requestId]} onTurn={(open) => collapse(approval.requestId, !open)} /> : null}
    {asked.map((prompt) => {
      const card = { prompt, threadId, open: openId === prompt.requestId, onTurn: (open: boolean) => turn(prompt.requestId, open) };
      return boxed(prompt.requestId) ? <QuestionCard key={`${machine.current} ${prompt.requestId}`} machine={machine.current} state={state} stop={stop} folded={isFolded(threadId, prompt.requestId)} {...card} />
        : <UserInput key={prompt.requestId} {...card} byLabel={state.answersByLabel === true} sideChatAvailable={state.threads.find(thread => thread.id === threadId)?.sideChatBlock === undefined} sendShortcut={state.sendShortcut} />;
    })}
    {secret ? <SecretRequestCard key={secret.turnItemId} request={secret} threadId={threadId} open={!collapsed[secret.turnItemId]} onTurn={(open) => collapse(secret.turnItemId, !open)} /> : null}
    {/* The conversation's own requests come first; a child's approval is someone else's turn. */}
    {(state.childRequests ?? []).map((request) => <ChildApprovalCard key={`${request.threadId}:${request.requestId}`} request={request} />)}
  </div>;
}
