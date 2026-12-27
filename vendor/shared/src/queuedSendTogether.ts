import {
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Run,
  type QueuedSendChoice,
  startsWithProviderCommand,
} from "@t3tools/contracts/orchestrationV2";

import { isAnswerMessageId } from "./agentText.ts";

/**
 * Whose message a queued run holds, when it can share one message with others. Null for what needs
 * a turn of its own, what someone edits, and what its sender sent for later on purpose.
 */
export function queuedSendAuthor(
  run: Pick<
    OrchestrationV2Run,
    | "status"
    | "editingSince"
    | "heldUntil"
    | "keepOnSettle"
    | "steerWhenReadyRunId"
    | "freshContext"
    | "outputSchema"
    | "sourcePlanRef"
    | "delegatedTaskId"
    | "restartContinuationOfRunId"
    | "manualContinuationOfRunId"
    | "usageLimitContinuationOfRunId"
  >,
  message: Pick<
    OrchestrationV2ConversationMessage,
    | "id"
    | "text"
    | "createdBy"
    | "creationSource"
    | "context"
    | "scheduledTaskId"
    | "notification"
    | "delegatedCompletion"
    | "idleCompaction"
    | "workflowScript"
    | "batchedMessageCount"
  >,
): Exclude<QueuedSendChoice, "all"> | null {
  if (
    run.status !== "queued" ||
    run.editingSince !== undefined ||
    (run.heldUntil !== undefined && run.keepOnSettle !== true) ||
    run.steerWhenReadyRunId !== undefined ||
    run.freshContext === true ||
    run.outputSchema !== undefined ||
    run.sourcePlanRef !== undefined ||
    run.delegatedTaskId !== undefined ||
    run.restartContinuationOfRunId !== undefined ||
    run.manualContinuationOfRunId !== undefined ||
    run.usageLimitContinuationOfRunId !== undefined ||
    message.notification !== undefined ||
    message.delegatedCompletion !== undefined ||
    message.idleCompaction !== undefined ||
    message.workflowScript !== undefined ||
    message.batchedMessageCount !== undefined ||
    message.context?.guest !== undefined ||
    isAnswerMessageId(message.id) ||
    startsWithProviderCommand(message.text)
  )
    return null;
  if (message.createdBy === "user" && message.scheduledTaskId === undefined) return "mine";
  return message.creationSource === "server" && message.scheduledTaskId === undefined
    ? null
    : "agents";
}
