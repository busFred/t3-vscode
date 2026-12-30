import { useContext, useEffect, useRef, useState, type ComponentProps } from "react";
import { useActions } from "./actions";
import { bridge } from "./bridge-client";
import { chatAway } from "./borrowedFocus";
import { HarmButton, SecondClicks } from "./secondClick";

/** What a Stop ends: the agent's own turn, `everything` under it too, or one helper of it. */
export type StopScope = { readonly threadId: string; readonly everything?: true; readonly subagentId?: string };
export type EndStop = () => Promise<boolean>;
/** The only way to stop an agent. At the first click the host names what it would end; the second gives the name back, and the host ends nothing else. */
function useStop() {
  const run = useActions(), asks = useContext(SecondClicks), named = useRef<Promise<string | undefined>>(undefined);
  return {
    name: (stop: StopScope) => { if (asks) named.current = bridge.request<string>("nameStop", stop).catch(() => undefined); },
    // Without a name the host refuses and says so.
    end: (stop: StopScope): EndStop => async () => {
      const name = await named.current; named.current = undefined;
      return run(stop.subagentId === undefined ? "interrupt" : "stopSubagent", { ...stop, ...(name === undefined ? {} : { name }) });
    },
  };
}
/** Every Stop is one of these. `onStop` gets what does it, to show that it goes on. */
export function StopButton({ stop, onStop, ...props }: Omit<ComponentProps<typeof HarmButton>, "target" | "onAsk" | "onConfirm"> & { readonly stop: StopScope; readonly onStop: (end: EndStop) => void }) {
  const { name, end } = useStop();
  return <HarmButton {...props} target={JSON.stringify(stop)} onAsk={() => name(stop)} onConfirm={() => onStop(end(stop))} />;
}

const ESCAPE_CONFIRM_MS = 2_000;
/** What is open in the header or on the message box, but for the parts of the page itself; and what waits there or in the chat for the user: whatever PendingRequests draws, but for a question, and a request to link a machine. */
const OPEN = `:is(.chat-header, .composer-dock) :is([aria-expanded="true"]:not(.queue-section > *, .queue-head > .activity-summary, .drafts-section > *, .tasks-section > *, .formatting-more), details[open]),
  #root [role="dialog"], .session-find, .pending-requests > :not(.question-card:not(.secret-card)), section[data-v2-item-type="link_request"], .queue-editor, .revert-confirm, .restore-preview`;
/** The only place where Escape can mean the agent: the user writes, and nothing else is there that it could be meant for. */
const onlyWriting = (): boolean => !!document.activeElement?.closest('.composer-field, .answer-box, .question-note-box') && !chatAway() && !document.querySelector(OPEN)
  && [...document.body.children].every((part) => part.id === "root" || part.getClientRects().length === 0);
/**
 * Escape stops the agent only when it is pressed twice while the user only writes, and nothing used either press, by `preventDefault` or
 * `stopPropagation`. `stop` is null when nothing can be stopped. Where the host is not asked, `turn` tells one run from the next.
 */
export function useEscapeStop(stop: StopScope | null, turn: string, onStop: (end: EndStop) => void): boolean {
  const { name, end } = useStop(), asks = useContext(SecondClicks), target = stop && (asks ? JSON.stringify(stop) : turn);
  const [pressed, setPressed] = useState<string | null>(null), latest = useRef({ pressed, act: () => {} });
  latest.current = { pressed, act: () => { if (!stop) return; if (pressed === target) { setPressed(null); onStop(end(stop)); } else { name(stop); setPressed(target); } } };
  if (pressed !== null && pressed !== target) setPressed(null);
  useEffect(() => {
    if (pressed === null) return;
    // A click goes on with something else, so it takes the first press back.
    const forget = () => setPressed(null), timer = setTimeout(forget, ESCAPE_CONFIRM_MS); window.addEventListener("pointerdown", forget, true);
    return () => { clearTimeout(timer); window.removeEventListener("pointerdown", forget, true); };
  }, [pressed]);
  useEffect(() => {
    if (target === null) return;
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat || event.isComposing) return;
      const writes = onlyWriting(); let free = false;
      // Added now, it is the last to hear of this press.
      const last = () => {
        free = writes && !event.defaultPrevented && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey; if (!free) return;
        event.preventDefault(); latest.current.act();
      };
      window.addEventListener("keydown", last);
      setTimeout(() => { window.removeEventListener("keydown", last); if (!free) setPressed(null); });
    };
    window.addEventListener("keydown", press, true); return () => window.removeEventListener("keydown", press, true);
  }, [target]);
  return pressed !== null;
}
