import { useRef } from "react";
import { sentMessages, stepHistory, type HistoryPosition, type SentMessage } from "../shared/messageHistory";
import type { RunAction } from "./actions";
import { latestHostState } from "./latestHostState";

/**
 * Up and Down go through what the user sent in this chat, as in T3 Code: from an empty box, and on from there as long as the text is still one
 * of these. `show` puts one in the box. True when the key is used up.
 */
export function useRecall(run: RunAction, canRecall: () => boolean, read: () => string, show: (message: Pick<SentMessage, "text" | "contexts">) => void): (threadId: string, back: boolean) => boolean {
  const position = useRef<HistoryPosition | null>(null), pending = useRef<object | null>(null);
  return (threadId, back) => {
    const text = read(), from = position.current; if (text && from?.text !== text) return false;
    const step = (): boolean => {
      const state = latestHostState(); if (state?.activeThreadId !== threadId) return false;
      const next = stepHistory(sentMessages(state.transcript), from, text, back); if (!next) return false;
      position.current = next === "empty" ? null : { id: next.id, text: next.text }; show(next === "empty" ? { text: "", contexts: [] } : next); return true;
    };
    if (!back) pending.current = null; else if (pending.current) return true;
    if (step()) return true;
    if (!back || !latestHostState()?.history.hasMore) return false;
    // One page for each press: with nothing of the user's on it, the next press asks for the one before.
    const request = pending.current = {};
    void run("loadHistory", { threadId }).finally(() => {
      if (pending.current !== request) return;
      pending.current = null; if (position.current === from && read() === text && canRecall()) step();
    });
    return true;
  };
}
