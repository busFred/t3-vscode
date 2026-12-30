import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { deriveThreadQueueWorkflowState, queuedSendChoices } from "@t3tools/client-runtime/state/thread-workflows";
import { resolveUserMessagePresentation } from "@t3tools/client-runtime/user-message";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import { answeredCardText, answerMessageId, isAnswerMessageId } from "@t3tools/shared/agentText";
import * as DateTime from "effect/DateTime";
import { cardOfAnswer, type QuestionItem } from "../shared/answeredQuestions.js";
import { machineFileCopyIds } from "../shared/machineFiles.js";
import type { ConversationQueue, ConversationTasks, QueuedEntry } from "../shared/bridge.js";

/** A file of another machine is named by its chip already. */
function withoutCopies<File extends { readonly id: string }>(attachments: ReadonlyArray<File>, context: OrchestrationMessageContext | undefined): ReadonlyArray<File> {
  const copies = machineFileCopyIds(context?.records);
  return copies.size ? attachments.filter(({ id }) => !copies.has(id)) : attachments;
}
/** What a queue shows depends on what its server can do: with an older one it is the plain list. */
export function queueFor(queue: ConversationQueue | null, can: { readonly hold: boolean; readonly together: boolean }): ConversationQueue | null {
  if (!queue || can.hold && can.together) return queue;
  const { together, holdsEdits, entries, ...rest } = queue;
  return { ...rest, ...(can.together && together ? { together } : {}), ...(can.hold ? { holdsEdits } : {}),
    entries: entries.map(({ author, editHold, editingSince, writtenAt, ...entry }) => ({ ...entry, ...(can.together && author ? { author } : {}), ...(can.hold && writtenAt ? { writtenAt } : {}), ...(can.hold && editHold ? { editHold, ...(editingSince ? { editingSince } : {}) } : {}) })) };
}
function queuedAnswer(messageId: string | null, text: string, projection: OrchestrationV2ThreadProjection): Pick<QueuedEntry, "answer"> {
  if (messageId === null || !isAnswerMessageId(messageId)) return {};
  const row = projection.visibleTurnItems.find(({ item }) => item.type === "user_input_request" && answerMessageId(item) === messageId), given = { id: messageId, text };
  const card = cardOfAnswer(given, row?.item as unknown as QuestionItem | undefined);
  if (!card?.questions.length) return { answer: { messageId, text } };
  // The time is not known in the page's form, and nobody asks for it: it is the time now.
  return { answer: { messageId, text: answeredCardText(card), place: { as: "answer", card: { ...card, answeredAt: null }, given, question: { sourceThreadId: row?.sourceThreadId ?? projection.thread.id, itemId: row?.sourceItemId ?? card.itemId } } } };
}
export function conversationActivity(projection: OrchestrationV2ThreadProjection | null | undefined): { queue: ConversationQueue | null; tasks: ConversationTasks | null } {
  if (!projection) return { queue: null, tasks: null };
  const workflow = deriveThreadQueueWorkflowState(projection);
  const active = workflow.activeRun;
  // T3 shows task progress only for the running turn's own todo plan.
  const plans = projection.plans.filter((plan) => plan.kind === "todo_list");
  const plan = active ? plans.findLast((plan) => plan.runId === active.id) : undefined;
  const choices = queuedSendChoices(workflow.queuedRuns), steers = workflow.canPromoteToSteer && !workflow.queuedRuns.some(({ stopBlocksPromotion }) => stopBlocksPromotion);
  const now = workflow.canSendNow ? "start" : !steers ? null : workflow.promoteSkipsCompaction ? "skip-compaction" : "steer";
  return { queue: { holdsEdits: true, ...(choices.length ? { together: { choices, now } } : {}), activeRunId: active?.id ?? null, canSteer: workflow.canPromoteToSteer, canSendNow: workflow.canSendNow, canReorder: workflow.queuedRuns.length > 1, held: workflow.isHeld, ...(workflow.laterAt ? { heldUntil: DateTime.formatIso(workflow.laterAt) } : {}),
    entries: workflow.queuedRuns.map(({ run, text, attachments, context, message, editHold }) => ({ runId: run.id, text, ...queuedAnswer(run.userMessageId, text, projection), attachmentNames: withoutCopies(attachments, context).map((attachment) => attachment.name),
      ...(message ? { author: resolveUserMessagePresentation(message).attribution ?? "you" as const, writtenAt: DateTime.formatIso(message.updatedAt) } : {}), ...(editHold ? { editHold } : {}), ...(run.editingSince ? { editingSince: DateTime.formatIso(run.editingSince) } : {}) })) },
    tasks: plan?.steps.length && active ? { runId: active.id, steps: plan.steps.map(({ text, status, durationMs }) => ({ text, status, ...(durationMs === undefined ? {} : { durationMs }) })) } : null };
}
