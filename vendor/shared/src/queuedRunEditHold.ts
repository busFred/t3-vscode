import type { RunId } from "@t3tools/contracts/baseSchemas";
import {
  isRunBeingEdited,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";

import { isAnswerMessageId } from "./agentText.ts";

const NONE: ReadonlySet<RunId> = new Set();

type QueuedRun = Pick<
  OrchestrationV2Run,
  | "id"
  | "ordinal"
  | "status"
  | "queuePosition"
  | "editingSince"
  | "userMessageId"
  | "restartContinuationOfRunId"
  | "manualContinuationOfRunId"
  | "usageLimitContinuationOfRunId"
>;

type Prompt = Pick<
  OrchestrationV2ConversationMessage,
  "id" | "createdBy" | "scheduledTaskId" | "notification" | "delegatedCompletion"
>;

/**
 * Whether this message keeps its place behind an earlier one that is being edited. Only what a
 * person wrote for the queue does: the agent waits for an answer, and a continuation goes on with
 * a turn that began before.
 */
export function waitsBehindEdit(
  message: Prompt,
  run: Pick<
    OrchestrationV2Run,
    "restartContinuationOfRunId" | "manualContinuationOfRunId" | "usageLimitContinuationOfRunId"
  >,
): boolean {
  return (
    message.createdBy === "user" &&
    message.scheduledTaskId === undefined &&
    message.notification === undefined &&
    message.delegatedCompletion === undefined &&
    !isAnswerMessageId(message.id) &&
    run.restartContinuationOfRunId === undefined &&
    run.manualContinuationOfRunId === undefined &&
    run.usageLimitContinuationOfRunId === undefined
  );
}

/** The queued runs an open edit keeps back: each edited one, and a person's own after it. */
export function runsHeldByEdit(projection: {
  readonly runs: ReadonlyArray<QueuedRun>;
  readonly messages: ReadonlyArray<Prompt>;
}): ReadonlySet<RunId> {
  const edited = projection.runs.filter(isRunBeingEdited);
  if (edited.length === 0) return NONE;
  const isAfter = (run: QueuedRun, other: QueuedRun) =>
    ((run.queuePosition ?? run.ordinal) - (other.queuePosition ?? other.ordinal) ||
      run.ordinal - other.ordinal) > 0;
  const messages = new Map(projection.messages.map((message) => [message.id, message]));
  const held = new Set(edited.map((run) => run.id));
  for (const run of projection.runs) {
    if (run.status !== "queued") continue;
    const message = messages.get(run.userMessageId);
    if (
      message !== undefined &&
      waitsBehindEdit(message, run) &&
      edited.some((other) => isAfter(run, other))
    )
      held.add(run.id);
  }
  return held;
}
