import { firstRequestId } from "../shared/reopenedQuestions";

/** Whether a question's card is open. Outside the card, which goes with its chat; only the user changes it once it is there. */
const places = new Map<string, "open" | "closed" | "folded">(), asked = new Set<string>(), last = new Map<string, string>();
const key = (chat: string, requestId: string) => JSON.stringify([chat, requestId]);
/** The user asked for this one back, so it opens whatever else is open or being written. */
export function openWhenItComes(requestId: string): void { asked.add(firstRequestId(requestId)); }
/**
 * The question that is open, if any. A new one opens by itself only when no other is open and no message is being written; else it waits
 * as a closed row. `writing` is undefined until the draft is there to tell.
 */
export function openQuestion(chat: string, requestIds: ReadonlyArray<string>, writing: boolean | undefined): string | undefined {
  const wanted = requestIds.find((id) => asked.has(firstRequestId(id)));
  if (wanted) { asked.delete(firstRequestId(wanted)); turnQuestion(chat, requestIds, wanted, true); }
  const open = requestIds.find((id) => places.get(key(chat, id)) === "open");
  if (open || writing === undefined) return open;
  const fresh = requestIds.filter((id) => !places.has(key(chat, id)));
  if (!writing && fresh[0]) places.set(key(chat, fresh[0]), "open");
  else for (const id of fresh) places.set(key(chat, id), "closed");
  return writing ? undefined : fresh[0];
}
/** At most one is open: opening one closes the others. */
export function turnQuestion(chat: string, requestIds: ReadonlyArray<string>, requestId: string, open: boolean): void {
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
