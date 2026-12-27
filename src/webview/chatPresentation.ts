import { putAway } from "./borrowedFocus";
import type { ChatPosition, ChatPresentation } from "../shared/bridge";
import { bridge, Events } from "./bridge-client";
import { finishAttachmentWork } from "./composerAttachments";
import { finishDraftSaves, resetDraftCache } from "./composerDrafts";
import { discardPendingKeys } from "./pendingKeys";
import { captureAnswers, restoreAnswers } from "./questionAnswers";
import { captureUnsaved, finishAnswerEdits, restoreUnsaved } from "./questionCards";
import { latestHostState } from "./latestHostState";

let position: ChatPosition | undefined;
export function savedAnchor(threadId?: string) {
  return position?.anchor?.threadId === threadId ? position?.anchor : undefined;
}
function captureAnchor(): ChatPosition {
  const list = document.querySelector<HTMLElement>(".transcript-list");
  const threadId = latestHostState()?.activeThreadId;
  if (!threadId || !list || list.scrollHeight - list.scrollTop - list.clientHeight < 40) return {};
  const frame = list.getBoundingClientRect();
  const row = [...list.querySelectorAll<HTMLElement>("[data-message-key]")].find(el => {
    const box = el.getBoundingClientRect();
    return box.bottom > frame.top && box.top < frame.bottom;
  });
  if (!row?.dataset.messageKey) return {};
  return { anchor: { threadId, key: row.dataset.messageKey, offset: row.getBoundingClientRect().top - frame.top } };
}
function pause(paused: boolean): void {
  const content = document.querySelector<HTMLElement>(".chat-view");
  if (content) putAway(content, paused);
}
export function enterChat(next: ChatPresentation): void {
  if (bridge.chatId === next.id) return;
  if (bridge.chatId) { resetDraftCache(); discardPendingKeys(); }
  bridge.chatId = next.id;
  position = next.position;
  restoreAnswers(position?.answers); restoreUnsaved(position?.unsaved);
  pause(false);
}
export function listenForChatChange(): () => void {
  const resume = bridge.on(Events.resumeChat, () => pause(false));
  const prepare = bridge.on(Events.prepareChat, async token => {
    const anchor = captureAnchor();
    pause(true);
    try {
      await finishAttachmentWork();
      await finishDraftSaves();
      await finishAnswerEdits();
      if (latestHostState()?.sending) throw new Error("Wait for the message to send before changing tabs.");
      await bridge.request("chatPrepared", { token, position: { ...anchor, answers: captureAnswers(), unsaved: captureUnsaved() } });
    } catch (cause) {
      pause(false);
      void bridge.request("chatPrepared", { token, error: String(cause) }).catch(() => {});
    }
  });
  return () => { resume(); prepare(); };
}
