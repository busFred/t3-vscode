import { ForkFeatures } from "../forkFeatures";
import { machineFileCopyIds } from "../../shared/machineFiles";
import { readableText, sentPicturesByFile } from "../../shared/pictureLabels";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { shownAnswer, typedWords } from "../../shared/questionChoice";
import { neverCame, openWhenItComes } from "../questionPlaces";
import { savedAnchor } from "../chatPresentation";
import { holdsAnything } from "../../shared/heldAnswers";
import { forgetUnsaved } from "../questionCards";
import { firstRequestId, isClosedQuestion } from "../../shared/reopenedQuestions";
import { LinkRequestCard } from "./LinkRequestCard";
import { answeredText, wholePlace, withAnsweredQuestions, type AnsweredPlace, type QuestionItem, type QuestionSource } from "../../shared/answeredQuestions";
import { AnsweredButton, AnsweredContext, FindActiveContext, FrozenCard, type AnsweredActions } from "./AnsweredCard";
import { mcpAppFromToolItem } from "@t3tools/shared/toolOutput";
import { McpAppFrame } from "./McpAppFrame";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type SyntheticEvent } from "react";
import { keptRow, largeRow, leftByWheel, watchLargeRow } from "../largePage";
import { ChatColumnsContext } from "../chatColumns";
import { createRowState, RowStates, useRowState } from "../rowState";
import { createTranscriptColumns, type TranscriptColumnsController } from "../transcriptColumns";
import { TranscriptColumns } from "./TranscriptColumns";
import { LegendList, type LegendListRef, type OnViewableItemsChangedInfo } from "@legendapp/list/react";
import type { AssistantCitation } from "../../shared/messageCitations.js";
import { BrainIcon, CheckIcon, ChevronRightIcon, CopyIcon, FileIcon, PencilIcon, GitForkIcon, GlobeIcon, SearchIcon, TerminalIcon, Undo2Icon, WrenchIcon, ArrowRightLeftIcon, KeyRoundIcon, MinusIcon, XIcon, ReplyIcon } from "lucide-react";
import { Events, type HostStateSnapshot, type TranscriptItem, type WireTurnItem } from "../../shared/bridge";
import { bridge } from "../bridge-client";
import { RestorePreview } from "./RestorePreview";
import { RemoteSessionContext, useRemoteSession } from "../remoteSession";
import { useActions } from "../actions";
import { ModelNamesContext, modelNameKey, useModelName } from "../modelNames";
import { describeModelSwitch } from "../../shared/modelSwitch";
import { toolOutputImages } from "@t3tools/shared/toolOutput";
import { ChatMarkdown } from "./ChatMarkdown";
import { shouldFocusCitedSource } from "../citationFocus";
import { WorkLogBlock, WorkLogButton, WorkLogDetails } from "./t3/WorkLog";
import { TimelineSystemDivider } from "./t3/TimelineSystemDivider";
import { T3Wordmark } from "./t3/T3Wordmark";
import { T3VSCodeIcon } from "./T3VSCodeIcon";
import { captureAssistantMessageOpening, findAssistantCitationSourceAnchor } from "./t3/assistantTextSelection";
import { responseContextRecord } from "../../shared/composerContext";
import { responseSubagents } from "../../shared/responseSubagents";
import { forkFeatureEnabled } from "../../shared/forkFeatures";
import { responseRepliesSupported } from "../../shared/serverVersion";
import { addResponseReply } from "../composerDrafts";
import { TurnChanges } from "./TurnChanges";
import { MessageNavigator, type RailFrame } from "./MessageNavigator";
import { messageExchanges } from "../../shared/messageNavigation";
import { runStatusLabel } from "../../shared/waitingOnSubagents";
import { finalResponseCheckpoints, foldSettledRounds, foldSideChatHistory, transcriptRows, workSummary, workElapsed, responseBoundaries, isWorkItem, type DisplayRow, type AssistantActions } from "../../shared/transcriptRows";
import { renderedMessageText, stripRenderedAssistantQuotes } from "../../shared/assistantQuoteText";
import { splitMessageReferences } from "../../shared/messageReferences";
import { MessageReferences } from "./MessageReferences";
import { htmlVisual } from "../../shared/chatVisuals";
import { HtmlVisual } from "./HtmlVisual";
import { AttachedFile } from "./InlineAttachment";
import { ChatMedia } from "./ChatMedia";
import { SentPictures } from "./SentPictures";
import { SubagentCard, SubagentState } from "./SubagentCard";
import { createContext, useContext } from "react";
import { SearchTargetContext, type SearchTarget } from "./SessionFind";
import { MessageTimestamp } from "./MessageTimestamp";
import type { SessionSearchOptions } from "../../shared/sessionSearch";
import { highlightSearchResult, observeSearchHighlights } from "../searchHighlight";

function CopyButton({ text }: { text: string }) {
  const run = useActions(); const [copied, setCopied] = useState(false);
  return <button className="icon-button copy-button" title="Copy message" aria-label="Copy message" onClick={() => { void run("copyText", { text }).then(setCopied); }}>{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}</button>;
}
function ForkButton({ row, threadId }: { row: TranscriptItem; threadId: string }) {
  const run = useActions(); const [busy, setBusy] = useState(false);
  if (!row.canFork) return null;
  return <button className="icon-button fork-button" title="Fork from this response" aria-label="Fork from this response" disabled={busy} onClick={() => {
    setBusy(true); void run("forkFromResponse", { threadId, sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id }).finally(() => setBusy(false));
  }}><GitForkIcon size={13} /></button>;
}
/** Set when the conversation's machine keeps reply records (T3 Code 0.1.10 or later); absent hides Reply. */
const ReplyContext = createContext<{ readonly reply: (row: TranscriptItem) => void; readonly toOwn: boolean } | null>(null);
/** Ported from T3 Code 0.1.10 `AssistantReplyButton`: attaches this response to the composer as what the next message replies to. */
function ReplyButton({ row }: { row: TranscriptItem }) {
  const replies = useContext(ReplyContext), { item } = row, isOwn = item.type === "user_message";
  if (!replies || !(isOwn ? replies.toOwn : item.type === "assistant_message" && !item.streaming) || !("text" in item) || !item.text.trim()) return null;
  const hint = isOwn ? "Reply to this message" : "Reply to this response";
  return <button className="icon-button reply-button" title={hint} aria-label={hint} onClick={() => replies.reply(row)}><ReplyIcon size={13} /></button>;
}
/** "Edit from here" (conversation-only rewind) and "Restore files to this point" (extension-owned git restore) on a user message. */
function RevertActions({ row, threadId, timestamp, copyText, around }: { row: TranscriptItem; threadId: string; timestamp: string | null; copyText: string; /** Where the buttons go instead of the row under a message. */ around?: (actions: ReactNode) => ReactNode }) {
  const run = useActions();
  const remote = useRemoteSession();
  const [confirming, setConfirming] = useRowState(`edit:${row.key}`, false);
  const [restoring, setRestoring] = useRowState(`restore:${row.key}`, false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The footer always carries the timestamp and copy; the pencil and return icons only join it when a checkpoint exists.
  const footer = around ?? ((actions: ReactNode) => <div className="response-actions user-message-footer"><MessageTimestamp value={timestamp} />{actions}<CopyButton text={copyText} /><ReplyButton row={row} /></div>);
  if (row.revertTurnCount === undefined) return footer(null);
  const itemId = row.sourceItemId ?? row.item.id;
  const rewind = () => {
    setBusy(true); setError(null);
    void run("revertConversation", { threadId, sourceThreadId: row.sourceThreadId, itemId })
      .then((ok) => { if (ok) setConfirming(false); else setError("This message could not be rewound."); })
      .finally(() => setBusy(false));
  };
  return <>
    {footer(<>
      {row.canRevert ? <button className="icon-button revert-icon" title="Edit from here" aria-label="Edit from here" aria-expanded={confirming} onClick={() => setConfirming(!confirming)}><PencilIcon size={13} /></button> : null}
      {remote ? null : <button className="icon-button revert-icon" title="Restore files to this point" aria-label="Restore files to this point" aria-expanded={restoring} onClick={() => setRestoring(!restoring)}><Undo2Icon size={13} /></button>}
    </>)}
    {confirming ? <div className="revert-confirm">
      <strong>Edit from here?</strong>
      <p>Rewind the chat to before this message. Your prompt returns to the composer. Files are not changed.</p>
      {error ? <p className="turn-error">{error}</p> : null}
      <div className="revert-confirm-actions"><button className="btn primary" disabled={busy} onClick={rewind}>Rewind</button><button className="btn ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button></div>
    </div> : null}
    {restoring && !remote ? <RestorePreview threadId={threadId} sourceThreadId={row.sourceThreadId} locator={{ itemId }} turnNumber={row.revertTurnCount} onClose={() => setRestoring(false)} /> : null}
  </>;
}
function Disclosure({ label, icon, children, row, threadId }: { label: string; icon: ReactNode; children: ReactNode; row: TranscriptItem; threadId: string }) {
  const [open, setOpen] = useRowState(`open:${row.key}`, false); const [loading, setLoading] = useState(false);
  const target = useContext(SearchTargetContext);
  useEffect(() => { if (target?.rowKey === row.key) setOpen(true); }, [target, row.key]);
  const run = useActions();
  // An open row loads its full detail whenever it starts needing one, such as a thought trimmed once it settles;
  // once per revision, and opening it again retries.
  const detailKey = `${row.key}:${row.item.updatedAt}`;
  const fetched = useRef<string | null>(null);
  useEffect(() => {
    // Full detail clears the guard, so a later snapshot that trims the body again loads it again.
    if (!row.needsDetail) { fetched.current = null; return; }
    if (!open || loading || fetched.current === detailKey) return;
    fetched.current = detailKey; setLoading(true);
    void run("loadItemDetail", { threadId, sourceThreadId: row.sourceThreadId, itemId: row.item.id }).finally(() => setLoading(false));
  }, [open, row.needsDetail, loading, detailKey, run, threadId, row.sourceThreadId, row.item.id]);
  const toggle = () => { if (!open) fetched.current = null; setOpen(!open); };
  return <WorkLogBlock><div className={`work-entry ${row.item.status}`}>
    <WorkLogButton icon={icon} label={label} aria-expanded={open} onClick={toggle}
      trailing={<><span className="work-status">{row.item.status === "running" ? "Running" : row.item.status === "failed" ? "Failed" : row.item.status === "cancelled" || row.item.status === "interrupted" ? "Stopped" : row.item.status === "completed" ? "Completed" : ""}</span><ChevronRightIcon size={13} className={open ? "rotate-90" : ""} /></>} />
    {open ? <WorkLogDetails>{loading ? <span>Loading details…</span> : children}</WorkLogDetails> : null}
  </div></WorkLogBlock>;
}
function Diff({ text }: { text: string }) {
  return <pre className="diff"><code>{text.split("\n").map((line, index) => <span key={index} className={line.startsWith("+") ? "diff-add" : line.startsWith("-") ? "diff-remove" : line.startsWith("@@") ? "diff-hunk" : ""}>{line}{"\n"}</span>)}</code></pre>;
}
function FileChange({ item, threadId }: { item: Extract<WireTurnItem, { type: "file_change" }>; threadId: string }) {
  const run = useActions();
  return <div className="file-change"><div className="file-change-heading"><FileIcon size={13} /><button className="text-button" onClick={() => { void run("openLink", { href: item.fileName, threadId }); }}>{item.fileName}</button>
    <span className="file-counts"><span className="addition">+{item.additions ?? 0}</span><span className="deletion">−{item.deletions ?? 0}</span></span></div>
    {item.diffStr ? <Diff text={item.diffStr} /> : item.oldStr !== undefined || item.newStr !== undefined ? <Diff text={[...(item.oldStr?.split("\n").map((line) => `-${line}`) ?? []), ...(item.newStr?.split("\n").map((line) => `+${line}`) ?? [])].join("\n")} /> : <p className="subtle">File change recorded.</p>}
  </div>;
}
/** The file name alone; a mid-run image chip names what was read, not where it lives. */
const imageChipLabel = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

function DynamicTool({ row, threadId }: { row: TranscriptItem; threadId: string }) {
  const run = useActions(); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setBusy(true); setFailed(false);
    void run("loadItemDetail", { threadId, sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id }).then((ok) => setFailed(!ok)).finally(() => setBusy(false));
  }, [run, threadId, row.sourceThreadId, row.sourceItemId, row.item.id]);
  const knownVisual = row.item.type === "dynamic_tool" && row.item.status === "completed" && /(?:^|[._])html_render$/.test(row.item.toolName ?? "");
  useEffect(() => { if (knownVisual && row.needsDetail) load(); }, [knownVisual, row.needsDetail, load]);
  if (row.item.type !== "dynamic_tool") return null;
  const visual = htmlVisual(row.item);
  if (visual) return <HtmlVisual visual={visual} threadId={threadId} source={{ sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id }} />;
  if (knownVisual && row.needsDetail) return <div className="visual-loading" role="status">{busy ? "Loading visualization…" : "Visualization is unavailable."}{!busy ? <button className="text-button" onClick={load}>{failed ? "Retry" : "Load visualization"}</button> : null}</div>;
  // An image the agent read is a step, not an answer: it shows as a chip naming the file and opens
  // in the overlay, rather than taking a full-width preview in the middle of the round.
  if (row.item.viewedImagePath) return <ChatMedia display="chip" src={row.item.viewedImagePath} alt={imageChipLabel(row.item.viewedImagePath)} threadId={threadId} source={{ sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id }} />;
  // MCP and OpenCode tools return image blocks in their own output (T3 0.1.8). They lead the
  // details, ahead of the inputs, because a screenshot says more than the arguments that made it.
  // The host resolves each image by position; the renderer only needs to know how many there are.
  // An item whose output was trimmed from the wire has none until its detail is loaded.
  const outputImages = row.item.outputOmitted === true ? [] : toolOutputImages(row.item.output);
  const source = { sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id };
  const fallback = <Disclosure label={row.toolLabel ?? row.item.title ?? row.item.toolName ?? "Tool"} icon={<WrenchIcon size={14} />} row={row} threadId={threadId}>{outputImages.length ? <div className="tool-output-images">{outputImages.map((_, index) => <ChatMedia display="chip" key={index} src={`tool-output-${index}`} alt={outputImages.length > 1 ? `Image ${index + 1}` : "Image"} kind="image" threadId={threadId} source={source} reference={{ kind: "tool-output-image", index }} />)}</div> : null}<pre className="command-input">{typeof row.item.input === "string" ? row.item.input : JSON.stringify(row.item.input, null, 2)}</pre>{row.output ? <pre className="tool-output">{row.output}</pre> : <span className="subtle">{row.item.outputExpired ? "T3 Code deleted this old output to save space." : row.needsDetail ? "Expand again to retry loading output." : outputImages.length ? "No text output." : "No output."}</span>}</Disclosure>;
  const app = mcpAppFromToolItem(row.item);
  return app ? <McpAppFrame key={app.attachmentId} app={app} threadId={threadId} source={{ sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id }} revision={row.item.updatedAt} fallback={fallback} /> : fallback;
}
const WorkGroup = memo(function WorkGroup({ rows, threadId, environmentId }: { rows: ReadonlyArray<TranscriptItem>; threadId: string; environmentId: string }) {
  const [open, setOpen] = useRowState(`work:${rows[0]!.key}`, false), [now, setNow] = useState(Date.now);
  const running = rows.filter(row => row.item.status === "running" || row.item.status === "pending").length;
  useEffect(() => { if (!running) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [running]);
  const label = workElapsed(rows, now), description = workSummary(rows);
  const target = useContext(SearchTargetContext);
  useEffect(() => { if (target && rows.some((row) => row.key === target.rowKey)) setOpen(true); }, [target, rows]);
  const failures = rows.filter((row) => row.item.status === "failed").length;
  return <section className="work-group"><button className="work-group-toggle" aria-label={`${label} · ${description}`} title={description} aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRightIcon size={13} className={open ? "rotate-90" : ""} /><span>{label}</span>{running ? <span className="work-running">{running} running</span> : null}{failures ? <span className="work-group-failures">{failures} failed</span> : null}</button>
    {open ? <div className="work-group-items">{rows.map((row) => <TurnItem key={row.key} row={row} threadId={threadId} environmentId={environmentId} />)}</div> : null}
  </section>;
});
/** Whether a fold holds the row a search or a quote is opening, so it opens to show it. */
/** Closed questions of this conversation can be answered after all. */
/** With fork features off only a question that still has an answer here. */
const ReopenContext = createContext<"all" | "held" | null>(null);
/** A question that closed without an answer, and the way back to it. */
function ClosedQuestion({ item, threadId }: { readonly item: QuestionItem; readonly threadId: string }) {
  const run = useActions(), [opening, setOpening] = useState(false), byMessage = item.responseMode === "message";
  return <section className="question-history closed-question"><div><strong>{item.questions[0]?.question.split("\n\n")[0]}</strong><p className="subtle">{byMessage ? "You dismissed this question." : "This question got no answer."}</p></div>
    <button type="button" className="btn" disabled={opening} title={byMessage ? "Opens the question again. The agent gets your answer as a message." : "The agent no longer waits for this question. Your answer goes out as an ordinary message that quotes it."}
      onClick={() => { setOpening(true); openWhenItComes(item.requestId); void run("reopenQuestion", { threadId, requestId: item.requestId }).then((ok) => { if (!ok) neverCame(item.requestId); setOpening(false); }); }}>Answer after all</button></section>;
}
const AnsweringContext = createContext<HostStateSnapshot["answering"]>(undefined);
/** Under a question that closed with an answer still here. Nothing moves until one of these is clicked. */
function UnsentAnswer({ item, threadId }: { readonly item: QuestionItem; readonly threadId: string }) {
  const run = useActions(), answering = useContext(AnsweringContext), answer = answering?.held[firstRequestId(item.requestId)];
  if (!answering || !holdsAnything(answer) || answer.sending) return null;
  const text = item.questions.flatMap((asked) => {
    const { id, question } = asked, own = [answer.answers[id]?.selectedOptionValues?.join(", "), typedWords(asked, answer.answers[id])].filter(Boolean).join("\n\n");
    return own ? [item.questions.length > 1 ? `${question.split("\n\n")[0]}\n${own}` : own] : [];
  }).join("\n\n");
  return <div className="unsent-answer" role="group" aria-label="Your answer"><span>Your answer is still here.</span>
    {text ? <button type="button" className="text-button" onClick={() => { void run("copyText", { text }); }}>Copy text</button> : null}<button type="button" className="text-button" onClick={() => { forgetUnsaved(answering.machine, threadId, item.requestId); void run("deleteAnswer", { machine: answering.machine, threadId, requestId: item.requestId }); }}>Delete</button></div>;
}
const RevealContext = createContext<(rows: ReadonlyArray<TranscriptItem>) => boolean>(() => false);
/**
 * A settled round's working steps behind one toggle in the existing work-group style. Opening it shows
 * the steps exactly as they render unfolded, with their own work groups still collapsed, so nothing is
 * lost: text inside can be selected and quoted once it is open.
 */
const RoundFold = memo(function RoundFold({ steps, rows, threadId, environmentId }: { steps: ReadonlyArray<DisplayRow>; rows: ReadonlyArray<TranscriptItem>; threadId: string; environmentId: string }) {
  const [open, setOpen] = useRowState(`fold:${rows[0]!.key}`, false);
  const reveal = useContext(RevealContext);
  useEffect(() => { if (reveal(rows)) setOpen(true); }, [reveal, rows]);
  const label = workElapsed(rows), count = `${steps.length} steps`;
  return <section className="work-group round-fold"><button className="work-group-toggle" aria-label={`${label} · ${count}`} aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRightIcon size={13} className={open ? "rotate-90" : ""} /><span>{label}</span><span className="work-group-meta">{count}</span></button>
    {open ? <div className="work-group-items">{steps.map((step) => isWorkItem(step.rows[0]!)
      ? <WorkGroup key={step.key} rows={step.rows} threadId={threadId} environmentId={environmentId} />
      : <TurnItem key={step.key} row={step.rows[0]!} assistantActions={step.assistantActions} threadId={threadId} environmentId={environmentId} />)}</div> : null}
  </section>;
});
const TurnItem = memo(function TurnItem(props: { row: TranscriptItem; threadId: string; environmentId: string; assistantActions?: AssistantActions | undefined }) {
  const target = useContext(SearchTargetContext);
  return <div data-search-row={props.row.key} className={target?.rowKey === props.row.key ? "session-match-row" : undefined}><TurnContent {...props} /></div>;
});
/** T3 0.1.7 records the model/effort in force when a message was sent, if it had just changed. */
function ModelSwitchRow({ item }: { item: Extract<TranscriptItem["item"], { type: "user_message" }> }) {
  const name = useModelName();
  const change = item.modelSwitch ? describeModelSwitch(item.modelSwitch.from, item.modelSwitch.to, name) : null;
  if (!change) return null;
  const what = change.changed === "effort" ? "Effort" : "Model";
  return <div className="model-switch-row" role="note" aria-label={`${what} changed from ${change.from} to ${change.to}`}>
    <span className="model-switch-what">{what}</span>
    <span className="model-switch-from">{change.from}</span>
    <span className="model-switch-arrow" aria-hidden="true">→</span>
    <span className="model-switch-to">{change.to}</span>
  </div>;
}
const TurnContent = memo(function TurnContent({ row, threadId, environmentId, assistantActions }: { row: TranscriptItem; threadId: string; environmentId: string; assistantActions?: AssistantActions | undefined }) {
  const { item } = row; const run = useActions(), fork = useContext(ForkFeatures), reopens = useContext(ReopenContext), answering = useContext(AnsweringContext);
  // References come out before quotes are stripped: the stripper matches `> ` lines anywhere, so running it
  // first can rewrite a snapshot that repeats a quote, and the section then stops being attributable.
  const sent = useMemo(() => splitMessageReferences(item.type === "user_message" ? item.text : ""), [item]);
  const assetSource = useMemo(() => ({ sourceThreadId: row.sourceThreadId, itemId: row.sourceItemId ?? row.item.id }), [row.sourceThreadId, row.sourceItemId, row.item.id]);
  const markdown = (text: string) => <ChatMarkdown text={text} threadId={threadId} assetSource={assetSource} {...(item.type === "user_message" ? { context: item.context, attachments: item.attachments, source: { environmentId, threadId: row.sourceThreadId, messageId: item.messageId, author: "user" as const } } : {})} />;
  const pictures = useMemo(() => item.type === "user_message" ? sentPicturesByFile(item.text, item.context) : new Map<string, never>(), [item]);
  const openThread = (id: string) => { void run("selectThread", { threadId: id }); };
  const attachments = (item: Extract<TranscriptItem["item"], { type: "user_message" }>) => {
    const isMedia = ({ mimeType }: typeof item.attachments[number]) => /^(image|video|audio)\//.test(mimeType);
    const show = (attachment: typeof item.attachments[number]) => isMedia(attachment) ? <div className="attachment-thumbnail" key={attachment.id} title={attachment.name}>{pictures.has(attachment.id) ? <span className="picture-number" aria-hidden="true">{pictures.get(attachment.id)!.number}</span> : null}<ChatMedia src={attachment.name} alt={attachment.name} threadId={threadId} source={assetSource} attachmentId={attachment.id} kind={attachment.mimeType.startsWith("video/") ? "video" : attachment.mimeType.startsWith("audio/") ? "audio" : "image"} /><span>{pictures.get(attachment.id)?.words || attachment.name}</span></div>
      : <AttachedFile key={attachment.id} file={attachment} threadId={threadId} source={assetSource} />;
    // A copy of another machine's file is shown by its chip in the text.
    const copies = machineFileCopyIds(item.context?.records as Parameters<typeof machineFileCopyIds>[0]), files = copies.size ? item.attachments.filter(({ id }) => !copies.has(id)) : item.attachments;
    if (!files.length) return null;
    const isPicture = ({ mimeType }: typeof item.attachments[number]) => mimeType.startsWith("image/"), images = files.filter(isPicture), others = files.filter((attachment) => !isPicture(attachment));
    if (!fork || !images.length) return <div className="attachments">{files.map(show)}</div>;
    return <><SentPictures count={images.length}>{images.map(show)}</SentPictures>{others.length ? <div className="attachments">{others.map(show)}</div> : null}</>;
  };
  const { answered } = row;
  if (answered && item.type === "user_message") return <article className="message" data-item-type={item.type}><ModelSwitchRow item={item} /><RevertActions row={row} threadId={threadId} timestamp={item.startedAt} copyText={answeredText(answered)} around={(actions) => <AnsweredButton place={answered} actions={actions} />} /></article>;
  switch (item.type) {
    case "user_message": return <article className="message user-message" data-item-type={item.type}><ModelSwitchRow item={item} /><div className="user-bubble">{item.inputIntent === "steer" ? <span className="steer-label">↪ Steer</span> : null}{attachments(item)}{sent.text || !sent.references.length ? markdown(stripRenderedAssistantQuotes(sent.text)) : null}<MessageReferences references={sent.references} scope={row.key} threadId={threadId} /></div>{/* Copy and search keep the sent payload: a row hides the snapshot from the page, not from the user. */}<RevertActions row={row} threadId={threadId} timestamp={item.startedAt} copyText={readableText(renderedMessageText(item.text))} /></article>;
    case "assistant_message": return <article className="message assistant-message" data-item-type={item.type}>
      {!item.runId ? <AssistantHeader /> : null}
      <ChatMarkdown text={item.text} threadId={threadId} source={{ environmentId, threadId: row.sourceThreadId, messageId: item.messageId }} assetSource={assetSource} streaming={item.streaming} />
      {assistantActions ? <div className={`response-actions ${assistantActions === "message" ? "message-footer" : "message-part-actions"}`}><CopyButton text={item.text} /><ReplyButton row={row} />{assistantActions === "message" ? <MessageTimestamp value={item.startedAt} /> : null}</div> : null}
    </article>;
    case "reasoning": return <Disclosure label={item.streaming ? "Thinking…" : "Thought process"} icon={<BrainIcon size={14} />} row={row} threadId={threadId}>{markdown(item.text)}</Disclosure>;
    case "proposed_plan": return <section className="plan-card"><header><span className="plan-badge">Plan</span><strong>Proposed plan</strong><CopyButton text={item.markdown} /></header>{markdown(item.markdown)}</section>;
    case "todo_list": return <section className="todo-card">{item.explanation ? <p>{item.explanation}</p> : null}{item.steps.map((step, index) => <div key={index} className={`todo-step ${step.status}`}><span>{step.status === "completed" ? "✓" : step.status === "running" ? "◉" : "○"}</span><span>{step.text}</span></div>)}</section>;
    case "command_execution": return <Disclosure label={item.title ?? item.input.split("\n")[0] ?? "Command"} icon={<TerminalIcon size={14} />} row={row} threadId={threadId}><pre className="command-input">{item.input}</pre>{row.output ? <pre className="tool-output">{row.output}</pre> : <span className="subtle">{row.needsDetail ? "Expand again to retry loading output." : "No output."}</span>}{item.exitCode !== undefined ? <span className="subtle">Exit code {item.exitCode}</span> : null}</Disclosure>;
    case "dynamic_tool": return <DynamicTool row={row} threadId={threadId} />;
    case "file_change": return <Disclosure label={item.title ?? `Edited ${item.fileName}`} icon={<FileIcon size={14} />} row={row} threadId={threadId}><FileChange item={item} threadId={threadId} /></Disclosure>;
    case "file_search": return <Disclosure label={item.title ?? `Searched files${item.pattern ? `: ${item.pattern}` : ""}`} icon={<SearchIcon size={14} />} row={row} threadId={threadId}>{item.results?.map((result, index) => <div className="search-result" key={index}><button className="text-button" onClick={() => { void run("openLink", { href: `${result.fileName}${result.line ? `:${result.line}` : ""}`, threadId }); }}>{result.fileName}{result.line ? `:${result.line}` : ""}</button>{result.preview ? <pre>{result.preview}</pre> : null}</div>)}</Disclosure>;
    case "web_search": return <Disclosure label={item.title ?? `Searched the web${item.patterns?.length ? `: ${item.patterns.join(", ")}` : ""}`} icon={<GlobeIcon size={14} />} row={row} threadId={threadId}>{item.results?.map((result, index) => <div className="search-result" key={index}><button className="text-button" onClick={() => { if (result.url) void run("openLink", { href: result.url }); }}>{result.title ?? result.url ?? "Search result"}</button>{result.snippet ? <p>{result.snippet}</p> : null}</div>)}</Disclosure>;
    case "approval_request": return <TimelineSystemDivider label={item.status === "waiting" || item.status === "pending" ? "Approval requested" : "Approval handled"} detail={item.prompt} />;
    case "user_input_request": {
      const unsent = row.sourceThreadId === threadId && item.status !== "pending" && item.status !== "waiting" ? <UnsentAnswer item={item} threadId={threadId} /> : null;
      if (reopens && row.sourceThreadId === threadId && isClosedQuestion(item) && (reopens === "all" || answering?.held[firstRequestId(item.requestId)])) return <><ClosedQuestion item={item} threadId={threadId} />{unsent}</>;
      if (answered) return <><AnsweredButton place={answered} />{unsent}</>;
      return <><section className="question-history">{item.questions.map((question) => <div key={question.id}><strong>{question.question}</strong>{item.questionAnswer?.answers[question.id] !== undefined ? <p>{shownAnswer(question.options, item.questionAnswer.answers[question.id])}</p> : <p className="subtle">{item.status === "pending" || item.status === "waiting" ? "Answer below to continue." : item.status}</p>}</div>)}</section>{unsent}</>;
    }
    case "link_request": return <LinkRequestCard key={item.id} item={item} visibility={row.visibility ?? (row.sourceThreadId === threadId ? "local" : "inherited")} />;
    case "secret_request": return <TimelineSystemDivider icon={KeyRoundIcon} label={item.label} detail={
      item.secretStatus === "saved" ? item.delivery === "file" ? "Saved to a private file" : "Saved securely and kept private" : item.secretStatus === "declined" ? "Declined" : item.secretStatus === "cancelled" ? "Request ended"
        : row.sourceThreadId === threadId ? "Waiting for your answer" : "Waiting for an answer in the original thread"} />;
    case "checkpoint": return <TurnChanges row={row} threadId={threadId} />;
    case "run_interrupt_request": return <TimelineSystemDivider label="Interrupt requested" detail={item.message} tone="danger" icon={XIcon} />;
    case "run_interrupt_result": return <TimelineSystemDivider label="Run interrupted" detail={item.message} tone="danger" icon={XIcon} />;
    case "system_notice": return <TimelineSystemDivider label={item.message} />;
    case "error": return <div className="turn-error" role="status">{item.failure.message}</div>;
    case "compaction": return <TimelineSystemDivider label={item.status === "running" ? "Compacting context" : "Context compacted"} detail={item.summary} icon={MinusIcon} />;
    case "handoff": return <TimelineSystemDivider label="Context handoff" detail={item.summary ?? item.toProviderInstanceId} icon={ArrowRightLeftIcon} />;
    case "fork": return <TimelineSystemDivider label="Conversation fork" icon={GitForkIcon} actionLabel="Open related thread" onAction={() => openThread(item.source.type === "run" ? item.source.threadId : item.targetThreadId)} />;
    case "thread_created": return <TimelineSystemDivider label={item.title ?? "Created thread"} actionLabel="Open thread" onAction={() => openThread(item.targetThreadId)} />;
    case "subagent": return <SubagentCard row={{ ...row, item }} />;
    case "notification": return <section className="notification">{markdown(item.detail ? `${item.summary}\n\n${item.detail}` : item.summary)}</section>;
  }
});

function AssistantHeader({ working = false, headerKey, status = "Working" }: { working?: boolean; headerKey?: string; status?: string }) {
  return <div className="message-author response-header" data-run-header={headerKey}><T3Wordmark className="size-5" /><span>Assistant</span>{working ? <span className="working-label" role="status">· {status}</span> : null}</div>;
}
/** The dimmed marker left behind by "Edit from here"; its own "Restore files" link targets the remembered checkpoint directly, since the original message row is gone. */
function RewindMarkerRow({ threadId, marker }: { threadId: string; marker: NonNullable<HostStateSnapshot["rewindMarker"]> }) {
  const run = useActions();
  const remote = useRemoteSession();
  const [restoring, setRestoring] = useState(false);
  return <div className="timeline-row">
    <div className="rewind-marker">
      <Undo2Icon size={12} /><span>{marker.rewoundMessageCount} message{marker.rewoundMessageCount === 1 ? "" : "s"} rewound</span>{remote ? null : <><span aria-hidden="true">·</span>
      <button className="text-button" aria-expanded={restoring} onClick={() => setRestoring(!restoring)}>Restore files to this point</button></>}
      <button className="icon-button" title="Dismiss" aria-label="Dismiss rewind notice" onClick={() => { void run("dismissRewindMarker", { threadId }); }}><XIcon size={12} /></button>
    </div>
    {restoring && !remote ? <RestorePreview threadId={threadId} sourceThreadId={threadId} locator={{ checkpointId: marker.checkpointId, scopeId: marker.scopeId }} {...(marker.turnNumber !== undefined ? { turnNumber: marker.turnNumber } : {})} onClose={() => setRestoring(false)} /> : null}
  </div>;
}
function RestoreResultRow({ threadId, result }: { threadId: string; result: NonNullable<HostStateSnapshot["restoreResult"]> }) {
  const run = useActions();
  return <div className="timeline-row">
    <div className="restore-result">
      <span>⎌ Restored files{result.turnNumber !== undefined ? ` to turn ${result.turnNumber}` : ""} · kept {result.keptCount} of your {result.keptCount === 1 ? "file" : "files"}</span>
      <ul>{result.files.map((file) => <li key={file.path}>
        {file.outcome === "conflict"
          ? <>Conflict in <code>{file.path}</code>. Restored version is in place; your version saved as <code>{file.yoursPath}</code>. <button className="text-button" onClick={() => { void run("compareRestoredFile", { threadId, path: file.path, yoursPath: file.yoursPath }); }}>Compare</button></>
          : file.outcome === "kept-untracked" ? <><code>{file.path}</code> kept.</> : <><code>{file.path}</code>: your edits re-applied.</>}
      </li>)}</ul>
    </div>
  </div>;
}

/** A native `<details>` opened in one copy of a row opens in the other, or their heights differ at the seam. */
function mirrorDetails(event: SyntheticEvent<HTMLElement>): void {
  const source = event.target;
  if (!(source instanceof HTMLDetailsElement)) return;
  const row = source.closest<HTMLElement>("[data-message-key]"), at = row ? [...row.querySelectorAll("details")].indexOf(source) : -1;
  for (const copy of row ? event.currentTarget.querySelectorAll(`[data-message-key="${CSS.escape(row.dataset.messageKey!)}"]`) : []) {
    const other = copy === row ? undefined : copy.querySelectorAll("details")[at];
    if (other && other.open !== source.open) other.open = source.open;
  }
}

export function TranscriptView({ state, onViewport, citationTarget, searchTarget, searchOptions, onNavigate }: { readonly state: HostStateSnapshot; readonly onViewport?: (element: HTMLDivElement | null) => void; readonly citationTarget?: AssistantCitation | null; readonly searchTarget?: SearchTarget | null; readonly searchOptions?: SessionSearchOptions | null; readonly onNavigate?: () => void }) {
  const run = useActions();
  const id = state.activeThreadId;
  const list = useRef<LegendListRef>(null);
  // An answer that waits in the queue can be in no row yet.
  const queuedAnswers = JSON.stringify((state.queue?.entries ?? []).flatMap(({ answer, text }) => answer ? [[answer.messageId, text]] : []));
  const transcript = useMemo(() => withAnsweredQuestions(finalResponseCheckpoints(state.transcript), new Map(JSON.parse(queuedAnswers) as Array<[string, string]>)), [state.transcript, queuedAnswers]);
  const boundaries = useMemo(() => responseBoundaries(transcript), [transcript]);
  const displayCache = useRef(new Map<string, DisplayRow>());
  const baseRows = useMemo(() => {
    const next = new Map<string, DisplayRow>();
    const result = transcriptRows(transcript, boundaries).map(row => {
      const previous = displayCache.current.get(row.key);
      const stable = previous && previous.responseFooter === row.responseFooter && previous.assistantActions === row.assistantActions && previous.firstIndex === row.firstIndex && previous.rows.length === row.rows.length && previous.rows.every((item, index) => item === row.rows[index]) ? previous : row;
      next.set(row.key, stable); return stable;
    });
    displayCache.current = next; return result;
  }, [transcript, boundaries]);
  const subagentState = useMemo(() => ({ threads: state.threads, providers: state.providers, ...(state.activeThreadId ? { activeThreadId: state.activeThreadId } : {}) }), [state.threads, state.providers, state.activeThreadId]);
  // Slug to display name for recorded model switches, rebuilt only when the catalog itself changes.
  const modelNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const provider of state.providers) for (const model of provider.models) if (model.name) names.set(model.slug, model.name).set(modelNameKey(model.slug, provider.instanceId), model.name);
    return names;
  }, [state.providers]);
  const thread = state.threads.find(thread => thread.id === id);
  const isSideChat = thread?.relationshipToParent === "side-chat";
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => setHistoryOpen(false), [id]);
  const activeRun = thread?.activeRunId ?? state.queue?.activeRunId ?? (state.acknowledgedWorking ? state.transcript.find(row => row.item.type === "user_message" && row.item.messageId === state.acknowledgedWorking?.messageId)?.item.runId : null);
  const working = !!(activeRun || state.acknowledgedWorking);
  // Reply attaches a record an older server would drop silently, so it shows only for a machine known to keep it.
  const environmentId = state.environment?.environmentId;
  // The conversation's own machine decides, as the host does on send: a paired remote one may run a different version.
  const canReply = !!id && !!environmentId && responseRepliesSupported(state.conversationServerVersion) && !thread?.providerNativeSubagent;
  const replySources = useRef({ transcript: state.transcript, threads: state.threads });
  replySources.current = { transcript: state.transcript, threads: state.threads };
  const reply = useMemo(() => !canReply || !id || !environmentId ? null : (row: TranscriptItem) => {
    const { item } = row; if (item.type !== "assistant_message" && item.type !== "user_message") return;
    const isOwn = item.type === "user_message", words = isOwn ? replaceComposerContextReferences(renderedMessageText(item.text), (reference) => reference.label).trim() : item.text;
    // The footer can outlive its message's rendered text in the virtualized list, so the raw text is the fallback.
    const source = [...document.querySelectorAll<HTMLElement>("[data-assistant-citation-source]")].find((element) => element.dataset.assistantCitationSource === item.messageId
      && element.dataset.assistantCitationThread === row.sourceThreadId && element.dataset.assistantCitationEnvironment === environmentId);
    const opening = captureAssistantMessageOpening(source ?? null, words); if (!opening) return;
    const { transcript: rows, threads } = replySources.current;
    let record;
    try {
      record = responseContextRecord({ citation: { environmentId, threadId: row.sourceThreadId, messageId: item.messageId, ...opening }, itemId: row.sourceItemId ?? item.id, ...(isOwn ? { isOwn, labelText: words } : {}),
        subagents: isOwn ? [] : responseSubagents(rows, row.key, (threadId) => threads.find((entry) => entry.id === threadId)?.title) });
    } catch (cause) { console.warn("Could not reply to this response.", cause); return; }
    const cursor = addResponseReply(id, record);
    window.dispatchEvent(new CustomEvent("t3-focus-composer", { detail: { draftKey: id, cursor } }));
  }, [canReply, id, environmentId]);
  const toOwn = forkFeatureEnabled("repliesToOwn", Boolean(state.fork), state.conversationServerVersion);
  const replies = useMemo(() => reply && { reply, toOwn }, [reply, toOwn]);
  // "Waiting on a subagent" while the run has only launched children that still run (T3 0.1.10).
  const runStatus = runStatusLabel(state.transcript, activeRun);
  const activeHeader = activeRun ? boundaries.get(`${id}:${activeRun}`)?.first : undefined;
  // Settled rounds fold their working steps; a fold keeps its identity while its steps are unchanged
  // so the virtual list does not remeasure it on every snapshot.
  const foldCache = useRef(new Map<string, DisplayRow>());
  const rows = useMemo(() => {
    const next = new Map<string, DisplayRow>();
    const keep = (row: DisplayRow) => {
      const inner = row.fold ?? row.inheritedHistory;
      if (!inner) return row;
      const previous = foldCache.current.get(row.key), before = previous?.fold ?? previous?.inheritedHistory;
      const stable = before?.length === inner.length && before.every((step, index) => step === inner[index]) ? previous! : row;
      next.set(row.key, stable); return stable;
    };
    const settled = foldSettledRounds(baseRows, activeRun).map(keep), result = isSideChat ? foldSideChatHistory(settled).map(keep) : settled;
    foldCache.current = next; return result;
  }, [baseRows, activeRun, isSideChat]);
  const container = useRef<HTMLDivElement | null>(null), firstVisible = useRef(0);
  const [sticky, setSticky] = useState(false);
  const updateSticky = useCallback(() => {
    const viewport = container.current;
    if (!working || !activeHeader || !viewport) { setSticky(false); return; }
    const heading = viewport.querySelector<HTMLElement>(`[data-run-header="${CSS.escape(activeHeader)}"]`);
    setSticky(heading ? heading.getBoundingClientRect().bottom <= viewport.getBoundingClientRect().top : rows.findLastIndex(row => row.rows.some(item => item.key === activeHeader)) < firstVisible.current);
  }, [working, activeHeader, rows]);
  useEffect(() => { const frame = requestAnimationFrame(updateSticky); return () => cancelAnimationFrame(frame); }, [updateSticky]);
  const exchanges = useMemo(() => messageExchanges(transcript, { skipInherited: isSideChat }), [transcript, isSideChat]);
  const anchor = savedAnchor(id);
  const [viewedKey, setViewedKey] = useState<string | null>(anchor?.key ?? null);
  const [atEnd, setAtEnd] = useState(!anchor); const [followEnd, setFollowEnd] = useState(!anchor);
  const [navigationNotice, setNavigationNotice] = useState<string | null>(null);
  const visible = useCallback((info: OnViewableItemsChangedInfo<DisplayRow>) => {
    const first = info.viewableItems.reduce<DisplayRow | null>((first, entry) => !first || entry.item.firstIndex < first.firstIndex ? entry.item : first, null);
    if (first) { setViewedKey(first.key); firstVisible.current = rows.findIndex(row => row.key === first.key); }
    requestAnimationFrame(updateSticky);
  }, [rows, updateSticky]);
  useEffect(() => { setViewedKey(anchor?.key ?? null); setAtEnd(!anchor); setFollowEnd(!anchor); setNavigationNotice(null); }, [id, anchor]);
  // Each navigation (rail jump, Latest, search or citation reveal, wheel or touch scroll) supersedes a jump still re-aiming.
  const navigation = useRef(0);
  // The rail jumps on pointerdown; its own touch (fired after) or wheel bubbling here must not cancel that jump.
  const onRail = (target: EventTarget) => target instanceof Element && !!target.closest(".message-navigator");
  const currentRows = useRef(rows); currentRows.current = rows;
  const restoring = useRef(false);
  const readyToRestore = !!anchor && !!rows.length && !state.threadLoading;
  useLayoutEffect(() => {
    if (!readyToRestore || !anchor) return;
    // Reflow between a narrow sidebar and the editor changes row heights. Correct the
    // estimated index against the measured message until layout settles or the reader navigates.
    const seq = navigation.current;
    let frame = 0, attempts = 0, steady = 0;
    restoring.current = true;
    const align = () => {
      if (seq !== navigation.current || ++attempts > 30) { restoring.current = false; return; }
      const node: unknown = list.current?.getScrollableNode();
      const index = currentRows.current.findIndex(row => row.key === anchor.key);
      if (index < 0 || !(node instanceof HTMLElement)) { restoring.current = false; return; }
      const row = node.querySelector<HTMLElement>(`[data-message-key="${CSS.escape(anchor.key)}"]`);
      if (!row) {
        if (attempts % 5 === 1) void list.current?.scrollToIndex({ index, animated: false }).catch(() => {});
      } else {
        const box = row.getBoundingClientRect(), viewport = node.getBoundingClientRect();
        const offset = Math.max(-Math.max(0, box.height - 24), Math.min(anchor.offset, viewport.height / 2));
        const error = box.top - viewport.top - offset;
        if (Math.abs(error) > 1) { node.scrollTop += error; steady = 0; }
        else if (++steady >= 6) { restoring.current = false; return; }
      }
      frame = requestAnimationFrame(align);
    };
    frame = requestAnimationFrame(align);
    return () => { restoring.current = false; cancelAnimationFrame(frame); };
  }, [anchor, readyToRestore]);
  const jump = useCallback((key: string) => {
    const index = rows.findIndex((row) => row.key === key); if (index < 0) return;
    onNavigate?.(); setFollowEnd(false); setNavigationNotice(null); setViewedKey(key);
    const current = list.current, seq = ++navigation.current;
    void current?.scrollToIndex({ index, animated: false, viewPosition: 0.08 }).then(() => {
      // Rows between the old position and the target are still estimated sizes when the list picks its offset, so a long
      // jump can stop short once they measure. Re-aim until the target row is rendered inside the viewport.
      let attempts = 0, steady = 0;
      const verify = () => {
        if (current !== list.current || seq !== navigation.current) return;
        const node: unknown = current.getScrollableNode();
        if (!(node instanceof HTMLElement)) return;
        const target = [...node.querySelectorAll<HTMLElement>("[data-message-key]")].find((element) => element.dataset.messageKey === key);
        const frame = node.getBoundingClientRect(), box = target?.getBoundingClientRect();
        if (box && box.bottom > frame.top && box.top < frame.bottom) { if (++steady >= 3) return; }
        else if (++attempts > 6) return;
        else {
          // Earlier history can load while re-aiming, which shifts every index: look the row up again.
          const at = currentRows.current.findIndex((row) => row.key === key); if (at < 0) return;
          steady = 0; void current.scrollToIndex({ index: at, animated: false, viewPosition: 0.08 }).catch(() => {});
        }
        requestAnimationFrame(verify);
      };
      requestAnimationFrame(verify);
    }).catch(() => setNavigationNotice("Could not jump to this message. Try again."));
  }, [rows, onNavigate]);
  // An answered question, opened to read. It stands outside the rows, which come and go as the chat scrolls.
  const [opened, setOpened] = useState<AnsweredPlace | null>(null), [wanted, setWanted] = useState<QuestionSource | null>(null), pagesAsked = useRef(0);
  const toRow = useRef(jump); toRow.current = jump;
  const names = useRef(state.threads); names.current = state.threads;
  const answeredActions = useMemo<AnsweredActions>(() => ({ open: setOpened, goToRow: (key) => { setWanted(null); toRow.current(key); }, nameOf: (threadId) => names.current.find((thread) => thread.id === threadId)?.title }), []);
  useEffect(() => { setOpened(null); setWanted(null); }, [id]);
  // The queue opens one too, and a question that is asked for by itself takes its place.
  useEffect(() => {
    const open = (event: Event) => setOpened((event as CustomEvent<AnsweredPlace>).detail), off = bridge.on(Events.openQuestion, () => setOpened(null));
    window.addEventListener("t3-open-answered", open); return () => { off(); window.removeEventListener("t3-open-answered", open); };
  }, []);
  // The question can stand in a part of the history that is not loaded: page by page until it is there.
  useEffect(() => {
    if (!wanted || !id || state.history.loading) return;
    const row = transcript.find((row) => row.item.type === "user_input_request" && row.sourceThreadId === wanted.sourceThreadId && (row.sourceItemId ?? row.item.id) === wanted.itemId);
    if (row) { setWanted(null); jump(row.key); return; }
    if (state.history.hasMore && !state.history.error && pagesAsked.current < 20) { pagesAsked.current += 1; void run("loadHistory", { threadId: id }); return; }
    setWanted(null); setNavigationNotice("The question could not be found in this chat.");
  }, [wanted, id, transcript, state.history.loading, state.history.hasMore, state.history.error, run, jump]);
  const toEnd = () => {
    const current = list.current;
    return current?.scrollToEnd({ animated: false }).then(() => {
      if (current !== list.current) return;
      // Rich rows can finish measuring after the virtual list chose its target.
      // Finish at the actual DOM bottom instead of an earlier estimated offset.
      const node: unknown = current.getScrollableNode();
      if (node instanceof HTMLElement) node.scrollTop = node.scrollHeight;
    });
  };
  const latest = () => {
    navigation.current += 1;
    onNavigate?.(); setFollowEnd(true); setNavigationNotice(null);
    toEnd()?.catch(() => setNavigationNotice("Could not jump to the latest message. Try again."));
  };
  // The chat stands still while a page in it is large, and then goes on at its end if it stood there.
  const kept = useSyncExternalStore(watchLargeRow, keptRow), larger = useSyncExternalStore(watchLargeRow, largeRow);
  const keptIndex = kept === null ? -1 : rows.findIndex((row) => row.key === kept), still = larger !== null && larger === kept && keptIndex >= 0, resume = useRef<string | null>(null);
  const follows = !searchTarget && followEnd && (!citationTarget || citationTarget.threadId !== id);
  useLayoutEffect(() => {
    if (still) { const node: unknown = list.current?.getScrollableNode(); resume.current = follows && node instanceof HTMLElement && node.scrollHeight - node.scrollTop - node.clientHeight < 40 ? id ?? null : null; return; }
    if (resume.current && resume.current === id && follows && !leftByWheel()) void toEnd()?.catch(() => {});
    resume.current = null;
  }, [still]);
  // Earlier pages load on their own once the reader reaches the top; the header button remains for retries.
  // Only the reader's own input arms this, so opening a conversation (scrolled to the top until it lands at the end) loads nothing.
  const reading = useRef(false), requested = useRef(false);
  const shownAbove = useRef<() => number>(() => 0);
  const loadEarlierAtTop = useCallback(() => {
    const node: unknown = list.current?.getScrollableNode();
    if (!id || !reading.current || requested.current || !(node instanceof HTMLElement) || !state.history.hasMore || state.history.loading || state.history.error) return;
    if (node.scrollTop - shownAbove.current() > Math.max(120, node.clientHeight / 2)) return;
    requested.current = true;
    void run("loadHistory", { threadId: id }).finally(() => { requested.current = false; });
  }, [id, run, state.history.hasMore, state.history.loading, state.history.error]);
  useEffect(() => { reading.current = false; }, [id]);
  // A short page can leave the reader near the top after it arrives, so keep loading until the view can scroll.
  useEffect(() => { const frame = requestAnimationFrame(loadEarlierAtTop); return () => cancelAnimationFrame(frame); }, [loadEarlierAtTop, state.transcript.length]);
  const startReading = () => { if (restoring.current) navigation.current++; reading.current = true; };
  const canReopen = state.answering?.reopen && state.threads.some((thread) => thread.id === id && !thread.archived && !thread.providerNativeSubagent && !thread.readOnlyHint) ? state.fork ? "all" : "held" : null;
  // Several columns: the ones before the list show the rows above its viewport.
  const chatColumns = useContext(ChatColumnsContext), leading = (chatColumns?.layout.count ?? 1) - 1;
  // Made with the first second column; one column costs nothing.
  const several = useRef<{ readonly columns: TranscriptColumnsController; readonly rowStates: ReturnType<typeof createRowState> } | null>(null);
  if (leading > 0) several.current ??= { columns: createTranscriptColumns(() => { navigation.current += 1; setFollowEnd(false); }), rowStates: createRowState() };
  const columns = several.current?.columns ?? null;
  const [listNode, setListNode] = useState<HTMLElement | null>(null), [composerInset, setComposerInset] = useState(0), filled = useRef({ id, rounds: 0 });
  shownAbove.current = leading > 0 && columns ? columns.shownAbove : () => 0;
  const hasList = !!id && (!!state.transcript.length || !!working);
  useLayoutEffect(() => {
    const current = list.current, node: unknown = leading > 0 && hasList ? current?.getScrollableNode() : null;
    if (!current || !columns || !(node instanceof HTMLElement)) { setListNode(null); return; }
    setListNode(node); return columns.attachList(current, node);
  }, [leading > 0, hasList, id, columns]);
  useEffect(() => {
    const dock = leading > 0 ? listNode?.closest(".chat-conversation")?.querySelector<HTMLElement>(".composer-dock") : null;
    if (!dock) return;
    const observer = new ResizeObserver(() => setComposerInset(dock.offsetHeight)); observer.observe(dock); return () => observer.disconnect();
  }, [leading > 0, listNode]);
  // Nothing scrolls while a chat opens, so columns it leaves empty ask for older messages by themselves, a few times.
  useEffect(() => {
    if (filled.current.id !== id) filled.current = { id, rounds: 0 };
    if (!leading || !columns || !listNode || !id || !state.history.hasMore || state.history.loading || state.history.error || requested.current || filled.current.rounds >= 4) return;
    const timer = setTimeout(() => {
      if (listNode.scrollTop >= columns.shownAbove() || requested.current) return;
      filled.current.rounds += 1; requested.current = true;
      void run("loadHistory", { threadId: id }).finally(() => { requested.current = false; });
    }, 300);
    return () => clearTimeout(timer);
  }, [leading, listNode, id, columns, run, state.history.hasMore, state.history.loading, state.history.error, state.transcript.length]);
  const attempts = useRef<{ target: AssistantCitation | null; pages: number }>({ target: null, pages: 0 });
  const [citationNotice, setCitationNotice] = useState<string | null>(null);
  const sourceIndex = citationTarget ? rows.findIndex((group) => group.rows.some((row) => row.sourceThreadId === citationTarget.threadId && (row.item.type === "assistant_message" || row.item.type === "user_message") && row.item.messageId === citationTarget.messageId)) : -1;
  const matchIndex = searchTarget && searchTarget.threadId === id ? rows.findIndex((group) => group.rows.some((row) => row.key === searchTarget.rowKey)) : -1;
  useEffect(() => {
    CSS.highlights?.delete("t3-session-match");
    if (!searchTarget || searchTarget.threadId !== id || matchIndex < 0) return;
    setFollowEnd(false); setNavigationNotice(null); setViewedKey(rows[matchIndex]!.key);
    navigation.current += 1;
    let stopped = false, frame = 0, attempts = 0;
    void list.current?.scrollToIndex({ index: matchIndex, animated: false, viewPosition: 0.3 }).catch(() => { if (!stopped) setNavigationNotice("Could not open the search result. Select it again to retry."); });
    const show = () => {
      if (stopped) return;
      const element = document.querySelector<HTMLElement>(`[data-search-row="${CSS.escape(searchTarget.rowKey)}"]`);
      if (element && highlightSearchResult(element, searchTarget)) return;
      if (++attempts < 25) frame = requestAnimationFrame(show);
      else if (element) { element.scrollIntoView({ block: "center" }); setNavigationNotice("Match found in recorded text or source; see the search result for the exact text."); }
    };
    frame = requestAnimationFrame(show);
    return () => { stopped = true; cancelAnimationFrame(frame); CSS.highlights?.delete("t3-session-match"); };
  }, [searchTarget, id, matchIndex]);
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const highlights = useRef<ReturnType<typeof observeSearchHighlights> | null>(null);
  useEffect(() => {
    if (!searchOptions?.query || !viewport) return;
    const observer = observeSearchHighlights(viewport, transcript, searchOptions, searchTarget ?? null);
    highlights.current = observer;
    return () => { observer(); highlights.current = null; };
  }, [searchOptions, searchTarget, id, viewport]);
  useEffect(() => { highlights.current?.refresh(transcript); }, [transcript]);
  useEffect(() => {
    if (!citationTarget || citationTarget.threadId !== id) return;
    if (attempts.current.target !== citationTarget) { attempts.current = { target: citationTarget, pages: 0 }; setCitationNotice(null); }
    if (sourceIndex < 0) {
      if (state.threadLoading) return;
      if (state.history.hasMore && attempts.current.pages < 20) {
        if (!state.history.loading) { attempts.current.pages += 1; void run("loadHistory", { threadId: id }); }
      } else setCitationNotice("The source message is unavailable. Your saved quote is unchanged.");
      return;
    }
    setCitationNotice(null);
    navigation.current += 1;
    let stopped = false; let frame = 0;
    // A new list's initial scroll can supersede scrollToIndex's completion.
    // Source matching uses its rendered DOM instead of waiting on that promise.
    void list.current?.scrollToIndex({ index: sourceIndex, animated: false, viewPosition: 0.25 }).catch(() => { if (!stopped) setCitationNotice("Could not open the source message. Your saved quote is unchanged."); });
    let checks = 0;
    const show = () => {
      if (stopped) return;
      const anchor = findAssistantCitationSourceAnchor(document, citationTarget);
      if (!anchor && ++checks < 20) { frame = requestAnimationFrame(show); return; }
      if (anchor) {
        anchor.range.startContainer.parentElement?.scrollIntoView({ block: "center" });
        // Screen readers follow focus, not scroll; leave someone already typing alone (T3 0.1.11).
        if (shouldFocusCitedSource(document.activeElement)) anchor.range.startContainer.parentElement?.closest<HTMLElement>("[data-assistant-citation-source]")?.focus({ preventScroll: true });
        if (typeof Highlight !== "undefined" && CSS.highlights) CSS.highlights.set("t3-assistant-citation", new Highlight(anchor.range));
      } else setCitationNotice("The quoted text has changed. Your saved quote is unchanged.");
    };
    frame = requestAnimationFrame(show);
    return () => { stopped = true; cancelAnimationFrame(frame); CSS.highlights?.delete("t3-assistant-citation"); };
  }, [citationTarget, id, sourceIndex, state.threadLoading, state.history.hasMore, state.history.loading, state.transcript.length, run]);
  // A search result or quoted source inside a fold opens it, as a work group already does for search.
  const reveal = useCallback((items: ReadonlyArray<TranscriptItem>) => items.some((row) =>
    (!!searchTarget && searchTarget.threadId === id && row.key === searchTarget.rowKey)
    || (!!citationTarget && row.sourceThreadId === citationTarget.threadId && (row.item.type === "assistant_message" || row.item.type === "user_message") && row.item.messageId === citationTarget.messageId)), [searchTarget, citationTarget, id]);
  const viewportRef = useCallback((element: HTMLDivElement | null) => { container.current = element; setViewport(element); onViewport?.(element); }, [onViewport]);
  const placement = state.messageNavigation ?? "left";
  const [railFrame, setRailFrame] = useState<RailFrame | null>(null);
  // The rail is centred in the whole conversation. It stops above the composer only where the composer runs underneath it:
  // wide views centre the composer column and leave the rail's strip free down to the bottom edge.
  useLayoutEffect(() => {
    const conversation = viewport?.parentElement;
    if (!viewport || !conversation || placement === "off") { setRailFrame(null); return; }
    // The rail's slot comes first in the conversation, keeping it before the transcript and composer in reading and Tab order.
    const host = document.createElement("div"); host.className = "message-nav-slot"; conversation.prepend(host);
    const measure = () => {
      const box = viewport.getBoundingClientRect(), outer = conversation.getBoundingClientRect();
      const composer = conversation.querySelector(".composer-column")?.getBoundingClientRect();
      const clear = !composer || (placement === "right" ? composer.right <= box.right - 34 : composer.left >= box.left + 28);
      const next = { host, top: Math.round(box.top - outer.top), bottom: clear ? 0 : Math.round(outer.bottom - box.bottom) };
      setRailFrame((current) => current?.host === next.host && current.top === next.top && current.bottom === next.bottom ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(viewport); observer.observe(conversation);
    return () => { observer.disconnect(); host.remove(); };
  }, [viewport, placement]);
  // Only a side chat's folded history reads the find / citation target, so other rows keep a stable renderer.
  const revealInherited = useMemo(() => isSideChat && transcript.some(row => row.visibility === "inherited"
    && ((citationTarget && row.item.type === "assistant_message" && row.item.messageId === citationTarget.messageId) || (searchTarget && row.key === searchTarget.rowKey))),
  [isSideChat, transcript, citationTarget, searchTarget]);
  const renderItem = useCallback(function renderRow({ item }: { item: DisplayRow }) {
    if (item.inheritedHistory) {
      const open = historyOpen || revealInherited;
      const count = item.rows.filter(row => row.item.type === "user_message" || row.item.type === "assistant_message").length;
      return <section className="timeline-row work-group"><button type="button" className="work-group-toggle" aria-expanded={open} onClick={() => setHistoryOpen(open => !open)}>
        <ChevronRightIcon size={13} className={open ? "rotate-90" : ""} /><span>{count} earlier {count === 1 ? "message" : "messages"} from the main chat</span>
      </button>{open ? <div className="work-group-items">{item.inheritedHistory.map(row => <Fragment key={row.key}>{renderRow({ item: row })}</Fragment>)}</div> : null}</section>;
    }
    const first = item.rows[0]!;
    const boundary = first.item.runId ? boundaries.get(`${first.sourceThreadId}:${first.item.runId}`) : undefined;
    const finalAnswer = item.responseFooter;
    return <div data-message-key={item.key} className={`timeline-row${first.item.type === "checkpoint" ? " checkpoint-row" : ""}`}>
      {boundary?.first === first.key ? <AssistantHeader working={working && first.item.runId === activeRun} headerKey={first.key} status={runStatus} /> : null}
      {item.fold ? <RoundFold steps={item.fold} rows={item.rows} threadId={id ?? ""} environmentId={state.environment?.environmentId ?? ""} /> : isWorkItem(first) ? <WorkGroup rows={item.rows} threadId={id ?? ""} environmentId={state.environment?.environmentId ?? ""} /> : <TurnItem row={first} assistantActions={item.assistantActions} threadId={id ?? ""} environmentId={state.environment?.environmentId ?? ""} />}
      {finalAnswer?.item.type === "assistant_message" ? <div className="response-actions response-end"><CopyButton text={finalAnswer.item.text} /><ForkButton row={finalAnswer} threadId={id ?? ""} /><ReplyButton row={finalAnswer} /><MessageTimestamp value={finalAnswer.item.startedAt} /></div> : null}
    </div>;
  }, [id, state.environment?.environmentId, boundaries, working, activeRun, runStatus, historyOpen, revealInherited]);
  /** What `renderItem` takes from outside a row, for the rows of earlier columns. */
  const lookOf = (row: DisplayRow): unknown => {
    if (row.inheritedHistory) return `${id}|${historyOpen || revealInherited}`;
    const first = row.rows[0]!, run = first.item.runId;
    return `${id}|${state.environment?.environmentId}|${run && boundaries.get(`${first.sourceThreadId}:${run}`)?.first === first.key ? `header ${working && run === activeRun} ${JSON.stringify(runStatus)}` : ""}`;
  };
  const header = <div className="timeline-header">{state.history.hasMore || state.history.error ? <button className="btn" disabled={state.history.loading} onClick={() => { void run("loadHistory", { threadId: id }); }}>{state.history.loading ? "Loading…" : state.history.error ? "Retry loading earlier messages" : "Load earlier messages"}</button> : null}{state.history.error ? <p className="turn-error">{state.history.error}</p> : null}</div>;
  if (!state.transcript.length && citationTarget && citationTarget.threadId === id) return <div className="chat-empty"><p role="status">{citationNotice ?? "Opening the source message…"}</p></div>;
  if (!id || (!state.transcript.length && !state.threadLoading && !working)) return <div className="chat-empty"><T3VSCodeIcon className="empty-wordmark" /><h1>What would you like to build?</h1><p>Start a conversation with an agent, or open a thread from your projects.</p></div>;
  if (state.threadLoading && !state.transcript.length && !working) return <div className="chat-empty"><p>Loading conversation…</p></div>;
  return <ModelNamesContext.Provider value={modelNames}><SearchTargetContext.Provider value={searchTarget ?? null}><RevealContext.Provider value={reveal}><ReopenContext.Provider value={canReopen}><AnsweringContext.Provider value={state.answering}><AnsweredContext.Provider value={answeredActions}><FindActiveContext.Provider value={!!searchOptions?.query}><RemoteSessionContext.Provider value={state.remoteSession?.label ?? null}><ReplyContext.Provider value={replies}><SubagentState value={subagentState}><RowStates.Provider value={leading > 0 ? several.current!.rowStates : null}><div ref={viewportRef} className="transcript-container" {...(leading > 0 ? { onToggleCapture: mirrorDetails } : {})} data-message-navigation={exchanges.length >= 2 ? state.messageNavigation ?? "left" : "off"} data-assistant-citation-viewport="" aria-label="Conversation"
    onPointerDown={startReading} onKeyDown={startReading} onTouchStart={(event) => { if (!onRail(event.target)) navigation.current += 1; startReading(); }} onWheel={(event) => { if (!onRail(event.target)) navigation.current += 1; startReading(); if (event.deltaY < 0) loadEarlierAtTop(); }}>
    {citationTarget && citationTarget.threadId === id && citationNotice ? <div className="citation-source-notice" role="status">{citationNotice}</div> : null}
    {navigationNotice ? <div className="citation-source-notice" role="status">{navigationNotice}</div> : null}
    {sticky && working ? <div className="sticky-working"><AssistantHeader working status={runStatus} /></div> : null}
    <MessageNavigator key={`nav:${id}`} exchanges={exchanges} currentRow={rows.find((row) => row.key === viewedKey)?.firstIndex ?? state.transcript.length - 1} placement={placement} frame={railFrame} atEnd={atEnd} history={state.history} onJump={jump} onLatest={latest} onEarlier={() => { void run("loadHistory", { threadId: id }); }} />
    <LegendList ref={list} key={id} data={rows} keyExtractor={(row) => row.key} renderItem={renderItem} estimatedItemSize={100}
      {...(sourceIndex >= 0 || matchIndex >= 0 || keptIndex >= 0 ? { alwaysRender: { keys: [...new Set([sourceIndex, matchIndex, keptIndex].filter((index) => index >= 0).map((index) => rows[index]!.key))] } } : {})}
      initialScrollAtEnd={follows} {...(!followEnd && viewedKey ? { initialScrollIndex: { index: Math.max(0, rows.findIndex((row) => row.key === viewedKey)), viewOffset: viewedKey === anchor?.key ? anchor.offset : 0 } } : {})} maintainScrollAtEnd={follows && !still ? { animated: false } : false} maintainScrollAtEndThreshold={0.15} maintainVisibleContentPosition
      className="transcript-list" style={{ height: "100%" }} onViewableItemsChanged={visible} viewabilityConfig={{ itemVisiblePercentThreshold: 0 }}
      onScroll={(event) => { updateSticky(); const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent; const node: unknown = list.current?.getScrollableNode(); const distance = node instanceof HTMLElement ? node.scrollHeight - node.scrollTop - node.clientHeight : contentSize.height - contentOffset.y - layoutMeasurement.height; const end = distance < 40; setAtEnd(end); if (end && !restoring.current) setFollowEnd(true); loadEarlierAtTop(); }}
      ListHeaderComponent={header}
      ListFooterComponent={<div className="timeline-footer">
        {working && !activeHeader ? <div className="timeline-row"><AssistantHeader working status={runStatus} /></div> : null}
        {id && state.rollbackFailure ? <p className="turn-error" role="status">{state.rollbackFailure}</p> : null}
        {id && state.rewindMarker ? <RewindMarkerRow threadId={id} marker={state.rewindMarker} /> : null}
        {id && state.restoreResult ? <RestoreResultRow threadId={id} result={state.restoreResult} /> : null}
      </div>}
    />
    {leading > 0 && columns && listNode && chatColumns ? <TranscriptColumns lookOf={lookOf} controller={columns} scrollNode={listNode} rows={rows} count={leading} width={chatColumns.layout.width} stride={chatColumns.layout.stride} composerInset={composerInset} header={header} renderRow={renderItem} /> : null}
  </div></RowStates.Provider></SubagentState></ReplyContext.Provider></RemoteSessionContext.Provider>{opened ? <FrozenCard place={opened} state={state} threadId={id} readPlace={wholePlace} onGoToQuestion={opened.message || !opened.item ? (question) => { setOpened(null); pagesAsked.current = 0; setWanted(question); } : undefined} onClose={() => setOpened(null)} /> : null}</FindActiveContext.Provider></AnsweredContext.Provider></AnsweringContext.Provider></ReopenContext.Provider></RevealContext.Provider></SearchTargetContext.Provider></ModelNamesContext.Provider>;
}
