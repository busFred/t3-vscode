import type { OrchestrationV2QuestionContextPart, OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";

type QuestionItem = Pick<Extract<OrchestrationV2TurnItem, { readonly type: "user_input_request" }>, "context" | "replies" | "questions">;

/** Everything a question card shows besides its questions (fork 0.1.17-rev.4), to check what its pictures and pages may read. */
export const questionContextParts = (item: QuestionItem): ReadonlyArray<OrchestrationV2QuestionContextPart> => [
  ...(item.context ?? []),
  ...item.questions.flatMap((question) => question.context ?? []),
  ...(item.replies ?? []).flatMap((reply) => reply.answer),
];
