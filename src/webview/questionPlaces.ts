import type { QuestionPlace } from "../shared/questionWindow";
import { firstRequestId } from "../shared/reopenedQuestions";

/** Whether a question's card is open. Outside the card, which goes with its chat; only the user changes it once it is there. */
const places = new Map<string, "open" | "closed" | "folded">(), last = new Map<string, string>();
export const key = (chat: string, requestId: string) => JSON.stringify([chat, requestId]);
/** What the user asked for and is not there yet. Only the last choice counts, and any other one ends it. */
let asked: string | null = null, choice = 0;
/** The user asked for this one back, so it opens whatever else is open or being written. */
export function openWhenItComes(requestId: string): void { asked = firstRequestId(requestId); choice++; }
/** It does not come. */
export function neverCame(requestId: string): void { if (asked === firstRequestId(requestId)) asked = null; }
/** Something that opens later may, as long as the user chose nothing else. */
export function untilNextChoice(): () => boolean { const at = choice; return () => at === choice; }
/** The one question that is large, or that is to be as soon as it is there. */
let page: string | null = null;
const pageWatchers = new Set<() => void>();
export const largePage = (): string | null => page;
export function showPage(next: string | null): void { page = next; pageWatchers.forEach((look) => look()); }
export const watchPage = (look: () => void) => { pageWatchers.add(look); return () => { pageWatchers.delete(look); }; };
/** Whether one stands over the chat now; it can be on its way without its question. */
export const questionPageShown = (): boolean => typeof document !== "undefined" && document.querySelector(".question-page, .question-plain-page") !== null;
/** An answered question is open to read. */
export const answeredCardShown = (): boolean => document.querySelector(".question-page.answered") !== null;
/** The question that this page stands for alone, in a window of its own. The extension writes it into the page, as the move to that window loads it anew. */
export const ownQuestion = (): QuestionPlace | null => { const own = typeof document === "undefined" ? undefined : document.body.dataset.question; return own ? JSON.parse(own) as QuestionPlace : null; };
/** An editor tab was opened for this question. */
export function openQuestionPage({ threadId, requestId }: QuestionPlace): void { openWhenItComes(requestId); showPage(key(threadId, requestId)); }
/**
 * The question that is open, if any. A new one opens by itself only when no other is open and no message is being written; else it waits
 * as a closed row. `writing` is undefined until the draft is there to tell. `asRow`: none opens by itself, each begins as the one folded line.
 */
export function openQuestion(chat: string, requestIds: ReadonlyArray<string>, writing: boolean | undefined, asRow = false): string | undefined {
  const wanted = asked === null ? undefined : requestIds.find((id) => firstRequestId(id) === asked);
  if (wanted) turnQuestion(chat, requestIds, wanted, true);
  const open = requestIds.find((id) => places.get(key(chat, id)) === "open");
  if (open || writing === undefined && !asRow) return open;
  const fresh = requestIds.filter((id) => !places.has(key(chat, id)));
  const waits = writing || asRow;
  if (!waits && fresh[0]) places.set(key(chat, fresh[0]), "open");
  else for (const id of fresh) places.set(key(chat, id), asRow ? "folded" : "closed");
  return waits ? undefined : fresh[0];
}
/** At most one is open: opening one closes the others. */
export function turnQuestion(chat: string, requestIds: ReadonlyArray<string>, requestId: string, open: boolean): void {
  // The one that is large already closes by itself: text for the message can fold the card under it.
  asked = null; choice++; if (page !== null && !(open && page === key(chat, requestId)) && !questionPageShown()) showPage(null);
  // One that was read and put away is told apart from one that nobody opened yet.
  for (const id of requestIds) places.set(key(chat, id), places.get(key(chat, id)) === "open" || isFolded(chat, id) ? "folded" : "closed");
  if (open) places.set(key(chat, requestId), "open");
  last.set(chat, requestId);
}
export const isFolded = (chat: string, requestId: string): boolean => places.get(key(chat, requestId)) === "folded";
/** The one to go back to from the message: that which was open last, else the first. */
export function questionToReopen(chat: string, requestIds: ReadonlyArray<string>): string | undefined {
  const folded = requestIds.filter((id) => isFolded(chat, id)), before = last.get(chat);
  return folded.find((id) => id === before) ?? folded[0] ?? requestIds[0];
}
