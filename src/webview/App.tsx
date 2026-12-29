import { LinkRequestPeers } from "./peerLinks";
import { Reconnecting } from "./reconnecting";
import { UpdatePage } from "./components/UpdatePage";
import { TaskEditorPanel } from "./components/TaskEditorPanel";
import { DateFormatContext, TimeFormatContext } from "./timeFormat";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { XIcon } from "lucide-react";
import type { ScheduledTaskEditorRequest } from "../shared/scheduledTasks";
import { ChatTabs } from "./components/ChatTabs";
import { enterChat, listenForChatChange } from "./chatPresentation";
import type { ChatTab, HostStateSnapshot, RpcMethod } from "../shared/bridge";
import { bridge, Events, Methods } from "./bridge-client";
import { Actions } from "./actions";
import { ChatView } from "./components/ChatView";
import { StatusView } from "./components/StatusView";
import { DEFAULT_APPEARANCE } from "../shared/appearance";
import type { InsertReferenceEvent } from "../shared/composerContext";
import type { ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { addEditorReference, addSideChatReference, discardRendererSideChatDraft, draftIsBeingSent, initializeDraft, readDraft } from "./composerDrafts";
import type { DraftTransfer } from "../shared/viewDraft";
import { SidebarView } from "./components/SidebarView";
import { ServerSetup } from "./components/ServerSetup";
import { MathContextMenu } from "./components/MathContextMenu";
import { ForkFeatures } from "./forkFeatures";
import { FigureContext } from "./components/FigureVisual";
import { JustifiedTextContext } from "./justifiedText/JustifiedText";
import { canJustify } from "./justifiedText/justifiedText";
import { PseudocodeContext } from "./components/PseudocodeVisual";
import { afterComposing } from "./borrowedFocus";
import { SecondClicks } from "./secondClick";
import { HoverPreview } from "./components/HoverPreview";
import { ImageContextMenu } from "./components/ImageContextMenu";
import { EquationPreview } from "./components/EquationPreview";
import { VisualDialog } from "./components/ChatMedia";
import { settleDraftAttachments } from "./composerAttachments";
import { receiveHostState } from "./latestHostState";
import { maskBroadcastText } from "./broadcastMode";
import { largePage, openQuestionPage, ownQuestion } from "./questionPlaces";
import { firstRequestId } from "../shared/reopenedQuestions";
import { limitNativeMenu } from "./nativeMenu";

export function App() {
  const [tabs, setTabs] = useState<ReadonlyArray<ChatTab>>();
  useEffect(listenForChatChange, []);
  useEffect(() => bridge.on(Events.chatTabs, tabs => setTabs(tabs as ChatTab[])), []);
  const [state, setState] = useState<HostStateSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [navigationRequest, setNavigationRequest] = useState(0);
  const lastSidebarState = useRef<HostStateSnapshot | null>(null);
  const [taskRequest, setTaskRequest] = useState<ScheduledTaskEditorRequest | null>(null);
  const [usageRequest, setUsageRequest] = useState<{ accountKey?: string } | null>(null);
  const appearance = state?.appearance ?? DEFAULT_APPEARANCE;
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = `${appearance.fontSizeInterface}px`;
    root.style.setProperty("--font-size-prompt", `${appearance.fontSizePrompt}px`);
    root.style.setProperty("--font-size-code", `${appearance.fontSizeCode}px`);
  }, [appearance.fontSizeInterface, appearance.fontSizePrompt, appearance.fontSizeCode]);
  const broadcasting = state?.broadcastMode === true;
  // Registers the mask before the view paints, so a toggled-on secret never shows for a frame.
  useLayoutEffect(() => broadcasting ? maskBroadcastText(document) : undefined, [broadcasting]);
  const forkOn = state?.fork !== undefined;
  // Follows the setting: VS Code's own menu and Select All reach the window, not this component.
  useEffect(() => forkOn ? limitNativeMenu() : undefined, [forkOn]);
  const receive = useCallback((next: HostStateSnapshot) => {
    if (next.presentation) {
      enterChat(next.presentation);
      setTabs(next.presentation.tabs);
      setError(null);
    }
    receiveHostState(next);
    setState((previous) => previous && previous.revision > next.revision ? previous : next);
  }, []);
  // A composer that is gone cannot show its own message, so it reports here.
  useEffect(() => {
    const show = (event: Event) => setError((event as CustomEvent<string>).detail);
    window.addEventListener("t3-composer-error", show); return () => window.removeEventListener("t3-composer-error", show);
  }, []);
  const run = useCallback(async (method: RpcMethod, params?: unknown) => {
    try {
      setError(null);
      // Most actions reply with the view's state. One that replies with a value instead (a link, a
      // dialog outcome) must not replace the state, or the whole view unmounts until the next push.
      const reply = await bridge.request<unknown>(method, params);
      if (reply && typeof reply === "object" && typeof (reply as HostStateSnapshot).revision === "number") receive(reply as HostStateSnapshot);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); return false; }
  }, [receive]);
  useEffect(() => bridge.on(Events.showNavigation, () => setNavigationRequest((value) => value + 1)), []);
  useEffect(() => bridge.on(Events.editScheduledTask, (data) => setTaskRequest(data as ScheduledTaskEditorRequest)), []);
  useEffect(() => bridge.on(Events.showUsage, (data) => setUsageRequest(typeof data === "string" ? { accountKey: data } : {})), []);
  useEffect(() => bridge.on(Events.openQuestion, (data) => openQuestionPage(data as { threadId: string; requestId: string })), []);
  useEffect(() => bridge.on(Events.openInTab, (data) => {
    const draftKey = typeof data === "string" ? data : state?.activeThreadId ?? "new";
    void settleDraftAttachments(draftKey).then(() => run(Methods.openInTab, { draftKey, ...(draftIsBeingSent(draftKey) ? {} : { draft: readDraft(draftKey) }) }));
  }), [state?.activeThreadId, run]);
  useEffect(() => {
    const off = bridge.on(Events.stateChanged, (data) => receive(data as HostStateSnapshot));
    const offDiscardSideChats = bridge.on(Events.discardSideChatDrafts, (data) => {
      for (const key of data as string[]) discardRendererSideChatDraft(key);
    });
    const offReference = bridge.on(Events.insertReference, (data) => {
      const event = data as InsertReferenceEvent;
      addEditorReference(event.draftKey, event.reference);
    });
    const offSideChat = bridge.on(Events.insertSideChatContext, (data) => {
      const { draftKey, record } = data as { draftKey: string; record: ThreadContextRecord };
      addSideChatReference(draftKey, record);
    });
    const offDraft = bridge.on(Events.initializeDraft, (data) => {
      const transfer = data as DraftTransfer;
      afterComposing(() => initializeDraft(transfer.draftKey, transfer.draft, transfer.above));
    });
    let notified = false;
    // A real focus always reports: hiding the view clears the host's keyboard focus without a blur here.
    const focus = (event: Event) => { if (event.type === "focus" || !notified) { notified = true; void run(Methods.focusView); } };
    // Keyboard focus decides where Ctrl+Shift+, / . go: VS Code draws webviews outside their view pane, so its own focus context misses them.
    const blur = () => { notified = false; void bridge.request(Methods.blurView).catch(() => undefined); };
    window.addEventListener("focus", focus); window.addEventListener("blur", blur); window.addEventListener("pointerdown", focus);
    void run(Methods.getState);
    return () => { off(); offReference(); offSideChat(); offDiscardSideChats(); offDraft(); window.removeEventListener("focus", focus); window.removeEventListener("blur", blur); window.removeEventListener("pointerdown", focus); };
  }, [run, receive]);
  // A window of its own shows its question large from the start. The extension closes it once that is answered.
  useEffect(() => {
    const own = ownQuestion(); if (!own || state?.phase !== "ready" || state.activeThreadId !== own.threadId) return;
    const there = state.pending.userInputs.find(({ requestId }) => firstRequestId(requestId) === firstRequestId(own.requestId));
    if (there && largePage() === null) openQuestionPage({ threadId: own.threadId, requestId: there.requestId });
  }, [state]);
  useEffect(() => {
    if (document.body.dataset.surface !== "panel" || state?.phase !== "ready") return;
    const saved = bridge.readViewState<Record<string, unknown>>();
    const next = state.activeThreadId ?? null;
    if (saved?.panelThreadId !== next) bridge.saveViewState({ ...saved, panelThreadId: next, ...(ownQuestion() ? { ownQuestion: true } : {}) });
  }, [state?.phase, state?.activeThreadId]);
  const sidebar = document.body.dataset.surface === "sidebar";
  if (sidebar && state?.phase === "ready") lastSidebarState.current = state;
  let content;
  if (!state) content = <StatusView title="Opening T3 VSCode…" detail="Connecting to the extension host." />;
  else if (state.phase === "ready") content = document.body.dataset.surface === "sidebar" ? <SidebarView navigationRequest={navigationRequest} taskRequest={taskRequest} state={state} usageRequest={usageRequest} /> : document.body.dataset.surface === "task" ? <TaskEditorPanel state={state} request={taskRequest} /> : state.updatePage ? <UpdatePage view={state.updatePage} /> : <>
    {tabs && <ChatTabs tabs={tabs} threads={state.threads} active={bridge.chatId} />}
    {!tabs || tabs.some(tab => tab.id === bridge.chatId) ? <ChatView key={bridge.chatId} state={state} /> : <div className="chat-empty">
      <button className="btn primary" onClick={() => void run("newChatTab")}>New chat</button>
    </div>}
  </>;
  else if (state.phase === "no-server" || state.phase === "error") content = <ServerSetup state={state} />;
  else content = <StatusView
    title={state.phase === "pairing" ? "Pairing with T3 Code…" : "Connecting to T3 Code…"}
    detail={state.notice ?? state.environment?.label ?? state.home}
    {...(state.localManagedPolicy ? { managedOrganization: state.localManagedPolicy.organization } : {})}
  />;
  if (sidebar && lastSidebarState.current) {
    // Retain sidebar navigation, scroll, groups and task drafts during same-server recovery.
    const remembered = lastSidebarState.current;
    content = <><div className="retained-sidebar" style={{ display: state?.phase === "ready" ? "flex" : "none" }}><SidebarView key={remembered.environment?.environmentId} navigationRequest={navigationRequest} taskRequest={taskRequest} state={remembered} usageRequest={usageRequest} /></div>{state?.phase !== "ready" ? content : null}</>;
  }
  return <ForkFeatures value={forkOn}><PseudocodeContext value={state?.pseudocode === true}><FigureContext value={state?.figures === true}><JustifiedTextContext value={(state ?? lastSidebarState.current)?.justifiedText === true && canJustify}><SecondClicks value={forkOn && !(state ?? lastSidebarState.current)?.fork?.oneClickStops}><DateFormatContext.Provider value={state?.dateFormat ?? "yyyy-MM-dd"}><TimeFormatContext.Provider value={state?.timeFormat ?? "automatic"}><Actions value={run}><LinkRequestPeers value={state?.linkRequestPeers}><Reconnecting value={state?.reconnecting === true}><div className="app">
    {error ? <div className="error-banner" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError(null)}><XIcon size={14} /></button></div> : null}
    {state?.reconnecting ? <p className="search-status" role="status">Reconnecting…</p> : null}
    {content}
    {forkOn ? <HoverPreview /> : null}<MathContextMenu /><ImageContextMenu /><VisualDialog /><EquationPreview />
  </div></Reconnecting></LinkRequestPeers></Actions></TimeFormatContext.Provider></DateFormatContext.Provider></SecondClicks></JustifiedTextContext></FigureContext></PseudocodeContext></ForkFeatures>;
}
