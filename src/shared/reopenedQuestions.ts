import type { WireTurnItem } from "./bridge.js";

/** Each time a question is opened again it is a new request, named after the first. Typed answers are kept under that one. */
export const firstRequestId = (requestId: string): string => requestId.split(":reopened:", 1)[0]!;

/** A question that closed without an answer, by Dismiss, Stop, a timeout or a failure. */
export function isClosedQuestion(item: WireTurnItem): item is Extract<WireTurnItem, { readonly type: "user_input_request" }> {
  return item.type === "user_input_request" && (item.status === "cancelled" || item.status === "failed") && item.questionAnswer === undefined;
}
