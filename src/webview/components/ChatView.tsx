import { ConversationPullRequest } from "./ConversationPullRequest";
import { GuestShareIndicator, GuestPendingMessages } from "./GuestShareControls";
import type { SessionSearchOptions } from "../../shared/sessionSearch";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDownIcon, GlobeIcon, BotIcon, ArrowLeftIcon, MessagesSquareIcon, CornerDownLeftIcon, SearchIcon, HistoryIcon, PlusIcon, CalendarClockIcon, WandSparklesIcon } from "lucide-react";
import type { HostStateSnapshot } from "../../shared/bridge";
import { useActions } from "../actions";
import { Composer } from "./Composer";
import { TranscriptView } from "./TranscriptView";
import { TurnAnnouncer } from "./TurnAnnouncer";
import type { AssistantCitation } from "../../shared/messageCitations.js";
import { withAssistantCitationComment } from "../../shared/messageCitations.js";
import { readDraft, updateDraft, type ComposerDraft } from "../composerDrafts";
import { chatAway, isAway } from "../borrowedFocus";
import { messageField } from "../messageEditor/fieldInPage";
import { aroundLabels } from "../../shared/composerAttachments";
import { insertAssistantQuote, syncAssistantQuoteLabels, type AssistantQuoteContext, type ComposerContext } from "../../shared/composerContext";
import type { TextSelection } from "../../shared/composerAttachments";
import { ChatColumnsContext, useChatColumns, type ChatColumns } from "../chatColumns";
import { citeInAnswer, setAnswerField } from "../questionCards";
import { quoteDisplayText } from "../../shared/assistantQuoteText";
import { AssistantSelectionMenu } from "./AssistantSelectionMenu";
import { CitationCommentEditor } from "./CitationCommentEditor";
import type { AssistantCitationSourceAnchor } from "./t3/assistantTextSelection";
import { ThreadActionsMenu } from "./ThreadActionsMenu";
import { SessionFind, type SearchTarget } from "./SessionFind";
import { useSearchPreferences } from "../searchPreferences";
import { ScheduledTaskList } from "./ScheduledTaskList";
import { SessionHistory } from "./SessionHistory";
import { useMoveChatMenu } from "./ChatTabs";
import { bridge } from "../bridge-client";
import { WorktreeHeader } from "./WorktreeHeader";
import { useEscapeCloses } from "../secondClick";

/** Short enough to stay readable as a draft token, and checked against the draft so one cannot shadow another. */
function withQuote(draft: ComposerDraft, citation: AssistantCitation, selection?: TextSelection): { readonly draft: ComposerDraft; readonly cursor: number } {
  const context = { type: "assistant" as const, citation, contextId: quoteContextId(draft.contexts) };
  const contexts = [...draft.contexts, context];
  const inserted = insertAssistantQuote(draft.text, context, selection ? aroundLabels(draft, selection) : { start: draft.text.length, end: draft.text.length }, draft.contexts);
  // Repeated citations share a number; inserting before another quote also renumbers it.
  // Replay the final labels together, rather than nesting a layout-effect edit inside insertText.
  const synced = syncAssistantQuoteLabels(inserted.text, contexts);
  return { draft: { ...draft, text: synced?.text ?? inserted.text, contexts }, cursor: synced?.map(inserted.cursor) ?? inserted.cursor };
}
function quoteContextId(contexts: ReadonlyArray<ComposerContext>): string {
  const taken = (id: string) => contexts.some((context) => context.type === "assistant" && context.contextId === id);
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = `quote_${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;
    if (!taken(id)) return id;
  }
  // A short id that keeps colliding would drop a quote's payload at send; length beats readability there.
  return `quote_${crypto.randomUUID().replaceAll("-", "")}`;
}
const columnStyle = (columns: ChatColumns | null) => !columns || (columns.layout.count === 1 && columns.choice.lineWidth === null) ? undefined
  : { "--column-width": `${columns.layout.width}px`, "--columns-before": `${(columns.layout.count - 1) * columns.layout.stride}px`, ...(columns.choice.lineWidth === null ? {} : { "--line-width": `${columns.layout.line}px` }) } as CSSProperties;
export function ChatView({ state }: { readonly state: HostStateSnapshot }) {
  const secondary = document.body.dataset.secondaryChat === "true";
  const move = useMoveChatMenu();
  const newChatLabel = secondary ? "New chat" : "Open New Chat in Editor Tab";
  const [searchPreferences, setSearchPreferences] = useSearchPreferences(state);
  const [findOpen, setFindOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [scheduledOpen, setScheduledOpen] = useState(false);
  useEscapeCloses(scheduledOpen ? () => { if (document.activeElement?.closest(".chat-scheduled-drawer")) document.querySelector<HTMLElement>('.chat-header [aria-label="Scheduled tasks"]')?.focus(); setScheduledOpen(false); } : null);
  const [creating, setCreating] = useState(false);
  const historyAnchor = useRef<HTMLButtonElement>(null);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);
  const [searchOptions, setSearchOptions] = useState<SessionSearchOptions | null>(null);
  const [searchTarget, setSearchTarget] = useState<SearchTarget | null>(null);
  const closeFind = useCallback(() => { setFindOpen(false); setSearchTarget(null); setSearchOptions(null); }, []);
  useEffect(() => { setFindOpen(false); setSearchTarget(null); setSearchOptions(null); setHistoryOpen(false); setScheduledOpen(false); }, [state.activeThreadId]);
  const [threadMenu, setThreadMenu] = useState<{ x: number; y: number; alignRight?: boolean } | null>(null);
  const closeThreadMenu = useCallback(() => setThreadMenu(null), []);
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const [conversation, setConversation] = useState<HTMLElement | null>(null), columns = useChatColumns(conversation, state.fork?.columns, !!state.fork);
  const composerSelection = useRef<TextSelection | undefined>(undefined);
  const rememberSelection = useCallback((selection: TextSelection) => { composerSelection.current = selection; }, []);
  const [commentTarget, setCommentTarget] = useState<{ citation: AssistantCitation; draftKey: string; quote?: AssistantQuoteContext; /** For a quote that keeps its comment in its own link. */ save?: (comment: string) => boolean; selection?: TextSelection; anchor?: AssistantCitationSourceAnchor } | null>(null);
  const [citationTarget, setCitationTarget] = useState<AssistantCitation | null>(null);
  /** From a label the keyboard goes back to the text at once: the next keys belong there. */
  const closeComment = () => { setCommentTarget(null); const message = commentTarget?.quote && messageField(); if (message && !isAway(message.dom)) message.focus(); };
  useEffect(() => { setCommentTarget(null); setThreadMenu(null); composerSelection.current = undefined; }, [state.activeThreadId]);
  const run = useActions();
  /** Where a new quote lands: the caret the composer last reported, or the end of that conversation's draft. */
  const quoteTarget = useCallback(() => {
    const draftKey = state.activeThreadId ?? "new"; const end = readDraft(draftKey).text.length;
    return { draftKey, selection: composerSelection.current ?? { start: end, end } };
  }, [state.activeThreadId]);
  /** Returns the caret the insertion left, so the caller focuses the composer once the editor it may have opened is gone. */
  const insertQuote = useCallback((citation: AssistantCitation, draftKey: string, selection?: TextSelection) => {
    let cursor: number | undefined;
    updateDraft(draftKey, (draft, after) => { const added = withQuote(draft, citation, after ?? selection); cursor = added.cursor; return added.draft; }, "take-focus");
    return cursor;
  }, []);
  const openComment = useCallback((citation: AssistantCitation, anchor: AssistantCitationSourceAnchor) => {
    if (citeInAnswer(quoteDisplayText(citation.text, true)) !== undefined) return;
    const target = quoteTarget();
    if (!state.fork) { setCommentTarget({ citation, anchor, ...target }); return; }
    window.dispatchEvent(new CustomEvent("t3-focus-composer", { detail: { draftKey: target.draftKey, cursor: insertQuote(citation, target.draftKey, target.selection) } }));
  }, [quoteTarget, insertQuote, !!state.fork]);
  useEffect(() => {
    const open = (event: Event) => {
      const citation = (event as CustomEvent<AssistantCitation>).detail;
      if (citation.environmentId !== state.environment?.environmentId) return;
      setSearchTarget(null);
      setCitationTarget(citation);
      if (citation.threadId !== state.activeThreadId) void run("selectThread", { threadId: citation.threadId }).then((ok) => { if (!ok) setCitationTarget(null); });
    };
    window.addEventListener("t3-open-citation", open); return () => window.removeEventListener("t3-open-citation", open);
  }, [run, state.activeThreadId, state.environment?.environmentId]);
  const thread = state.threads.find((item) => item.id === state.activeThreadId);
  const parent = (thread?.relationshipToParent === "subagent" || thread?.relationshipToParent === "side-chat") ? state.threads.find((entry) => entry.id === thread.parentThreadId) : undefined;
  const project = state.projects.find((item) => item.id === (thread?.projectId ?? state.draft.projectId));
  return <div className="chat-view" onKeyDownCapture={(event) => { if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "f" && thread && !chatAway()) { event.preventDefault(); event.stopPropagation(); setHistoryOpen(false); setFindOpen(true); } }}>
    {move.popup}
    <main {...(secondary ? { role: "tabpanel", id: "chat-panel", "aria-labelledby": bridge.chatId } : {})} className="chat-main" data-reading-layout="one" data-thread-id={state.activeThreadId ?? ""} onPointerDown={(event) => { if ((event.target as Element).closest(".composer-box")) setCitationTarget(null); }} onFocusCapture={(event) => { if ((event.target as Element).closest(".composer-box")) { setCitationTarget(null); setAnswerField(null); } }}>
      <header className="chat-header" onContextMenu={event => move.open(event, secondary ? bridge.chatId : undefined)}>
        <div className="chat-heading"><span className="project-label">{project?.title ?? state.draft.workspaceRoot?.split(/[\\/]/).filter(Boolean).at(-1) ?? "No project"}</span><span className="breadcrumb-divider">/</span><strong title={thread ? "Double-click to rename conversation" : undefined} onDoubleClick={thread ? (event) => {
          event.preventDefault();
          window.getSelection()?.removeAllRanges();
          void run("threadAction", { threadId: thread.id, action: "rename" });
        } : undefined}>{thread?.title || "New conversation"}</strong>{thread?.titleRegenerating ? <span className="thread-retitling" title="Generating a new title…" aria-label="Generating a new title"><WandSparklesIcon size={12} /></span> : null}</div>
        {thread ? <GuestShareIndicator key={thread.id} thread={thread} /> : null}
        {thread?.pendingGuestMessageCount ? <span className="guest-message-badge" title="Guest messages waiting" aria-label={`${thread.pendingGuestMessageCount} guest messages waiting`}>{thread.pendingGuestMessageCount}</span> : null}
        <WorktreeHeader state={state} />
        {thread ? <ConversationPullRequest key={thread.id} thread={thread} /> : null}
        {thread ? <button className="icon-button" aria-label="Scheduled tasks" title={`Scheduled tasks (${state.scheduledTasks?.tasks.filter((task) => task.projectId === thread.projectId && task.originThreadId === thread.id).length ?? 0}) — tasks created by this session`} aria-expanded={scheduledOpen} onClick={() => setScheduledOpen(!scheduledOpen)}><CalendarClockIcon size={15} /></button> : null}
        {thread ? <button className="icon-button" aria-label="Find in session" title="Find in this session (Ctrl/Cmd+F)" aria-expanded={findOpen} onClick={() => { setHistoryOpen(false); if (findOpen) closeFind(); else setFindOpen(true); }}><SearchIcon size={15} /></button> : null}
        <button ref={historyAnchor} className="icon-button" aria-label="History" title="History — switch conversation in this tab" aria-expanded={historyOpen} aria-controls={historyOpen ? "session-history" : undefined} onClick={() => { setHistoryOpen(!historyOpen); setThreadMenu(null); }}><HistoryIcon size={15} /></button>
        <button className="icon-button" aria-label={newChatLabel} title={newChatLabel} disabled={creating} onClick={() => { setCreating(true); setHistoryOpen(false); void run("newChatTab").finally(() => setCreating(false)); }}><PlusIcon size={15} /></button>
        <button className="icon-button" aria-label="Open Web UI" title="Open current conversation in your default browser" onClick={() => { void run("openWebUi"); }}><GlobeIcon size={15} /></button>
        {thread ? <button className="icon-button" aria-label="Thread actions" aria-haspopup="menu" aria-expanded={threadMenu !== null} onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); setThreadMenu(threadMenu ? null : { x: box.right, y: box.bottom + 5, alignRight: true }); }}><ChevronDownIcon size={14} /></button> : null}
      </header>
      {scheduledOpen && thread ? <div className="chat-scheduled-drawer"><ScheduledTaskList state={state} projectId={thread.projectId} originThreadId={thread.id} onClose={() => setScheduledOpen(false)} /></div> : null}
      {historyOpen && historyAnchor.current ? <SessionHistory state={state} anchor={historyAnchor.current} onClose={closeHistory} /> : null}
      {threadMenu && thread ? <ThreadActionsMenu thread={thread} workspaceRoot={project?.workspaceRoot} position={threadMenu} onClose={closeThreadMenu} /> : null}
      <div className="chat-reading" data-find-layout={findOpen && thread ? searchPreferences.layout : undefined}>
      {findOpen && thread ? <SessionFind key={`find:${thread.id}`} state={state} preferences={searchPreferences} onPreferences={setSearchPreferences} onClose={closeFind} onSearch={setSearchOptions} onSelect={(target) => { setSearchTarget(target); if (target) setCitationTarget(null); }} /> : null}
      <ChatColumnsContext.Provider value={columns}><div ref={setConversation} className={`chat-conversation${columns && columns.layout.count > 1 ? " columns" : ""}${columns && columns.choice.lineWidth !== null ? " own-width" : ""}`} style={columnStyle(columns)} key="conversation">
      <TurnAnnouncer state={state} />
      {thread?.relationshipToParent === "subagent" ? <div className="subagent-parent-bar">{parent ? <button className="subagent-parent-link" onClick={() => { void run("selectThread", { threadId: parent.id }); }}><ArrowLeftIcon size={12} /><BotIcon size={12} /><span>Subagent of · {parent.title || "Untitled"}</span></button> : <span>Subagent conversation · parent unavailable in this workspace</span>}</div> : null}
      {thread?.relationshipToParent === "side-chat" ? <div className="subagent-parent-bar">
        {parent ? <button className="subagent-parent-link" onClick={() => { void run("openSessionTab", { threadId: parent.id }); }}><ArrowLeftIcon size={12} /><MessagesSquareIcon size={12} /><span>Side chat of · {parent.title || "Untitled"}</span></button> : null}
        <button className="subagent-parent-link" disabled={!parent || !thread.hasUserMessage || thread.archived} title="Adds this side chat to the main thread's next message." onClick={() => { void run("addSideChatContext", { threadId: thread.id }); }}><CornerDownLeftIcon size={12} /><span>Add to main chat</span></button>
      </div> : null}
      <TranscriptView state={state} onViewport={setViewport} citationTarget={citationTarget} searchTarget={findOpen ? searchTarget : null} searchOptions={findOpen ? searchOptions : null} onNavigate={() => { setCitationTarget(null); setSearchTarget(null); }} />
      <AssistantSelectionMenu key={`${state.environment?.environmentId}:${state.activeThreadId}`} viewport={viewport} onQuote={openComment} />
      <div className="composer-dock">{thread ? <GuestPendingMessages key={thread.id} thread={thread} /> : null}
      <Composer key={state.activeThreadId ?? "draft"} state={state} onSelectionChange={rememberSelection} onUsage={() => { void run("showUsage"); }} onEditCitation={(quote, save) => setCommentTarget({ citation: quote.citation, quote, draftKey: state.activeThreadId ?? "new", ...(save ? { save } : {}) })} /></div>
      {commentTarget ? <CitationCommentEditor key={`${commentTarget.citation.messageId}:${commentTarget.citation.start}:${commentTarget.quote ? commentTarget.quote.contextId : "new"}`} citation={commentTarget.citation} attachments={readDraft(commentTarget.draftKey).attachments} anchor={commentTarget.anchor} onClose={closeComment} onSave={(comment) => {
        const citation = withAssistantCitationComment(commentTarget.citation, comment), { quote } = commentTarget;
        let cursor: number | undefined;
        if (commentTarget.save) { if (!commentTarget.save(comment)) return false; }
        else if (!quote) cursor = insertQuote(citation, commentTarget.draftKey, commentTarget.selection);
        else updateDraft(commentTarget.draftKey, (draft) => {
          // The edited comment is part of its token's label, so this rewrites it here rather than leaving it to the composer,
          // so that both are one step of its undo.
          const own = draft.contexts.findIndex((item) => item === quote || quote.contextId && item.type === "assistant" && item.contextId === quote.contextId);
          // Its quote was sent meanwhile.
          if (own < 0) return withQuote(draft, citation).draft;
          const contexts = draft.contexts.with(own, { ...quote, citation });
          const synced = syncAssistantQuoteLabels(draft.text, contexts);
          if (synced) cursor = synced.map(composerSelection.current?.start ?? draft.text.length);
          return { ...draft, contexts, ...(synced ? { text: synced.text } : {}) };
        }, "take-focus");
        closeComment(); window.dispatchEvent(new CustomEvent("t3-focus-composer", { detail: { draftKey: commentTarget.draftKey, cursor } })); return true;
      }} /> : null}
      </div></ChatColumnsContext.Provider></div>
    </main>
  </div>;
}
