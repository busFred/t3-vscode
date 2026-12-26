import { firstRequestId } from "../shared/reopenedQuestions.js";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";

const UNANSWERED_LIMIT = 20;

/**
 * Questions that closed without an answer: Stop cancelled them, or the provider timed them out (T3 0.1.10).
 * Whatever was typed into their cards was never sent, so the webview moves it to the composer draft.
 * Absent when there are none, so an ordinary snapshot carries no extra field.
 */
/** How each question stands, by its first request, whichever time it was opened. */
export function questionStates(projection: Pick<OrchestrationV2ThreadProjection, "runtimeRequests">): ReadonlyMap<string, "open" | "answered" | "closed"> {
  const states = new Map<string, "open" | "answered" | "closed">();
  for (const request of projection.runtimeRequests) if (request.kind === "user_input") {
    const id = firstRequestId(request.id), state = request.status === "pending" ? "open" : request.status === "resolved" && request.decision !== "cancel" ? "answered" : "closed";
    if (state !== "closed" || !states.has(id)) states.set(id, state);
  }
  return states;
}

export function unansweredUserInputIds(projection: Pick<OrchestrationV2ThreadProjection, "runtimeRequests">): { readonly unansweredUserInputIds?: ReadonlyArray<string> } {
  const ids = projection.runtimeRequests.flatMap((request) => request.kind === "user_input" && (request.status === "cancelled" || request.status === "expired") ? [request.id as string] : []);
  // Only recent ones can still have typed text waiting in the webview; older ones would grow every snapshot forever.
  return ids.length ? { unansweredUserInputIds: ids.slice(-UNANSWERED_LIMIT) } : {};
}
