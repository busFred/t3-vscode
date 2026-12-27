import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { deriveThreadQueueWorkflowState } from "@t3tools/client-runtime/state/thread-workflows";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import * as DateTime from "effect/DateTime";
import { machineFileCopyIds } from "../shared/machineFiles.js";
import type { ConversationQueue, ConversationTasks } from "../shared/bridge.js";

/** A file of another machine is named by its chip already. */
function withoutCopies<File extends { readonly id: string }>(attachments: ReadonlyArray<File>, context: OrchestrationMessageContext | undefined): ReadonlyArray<File> {
  const copies = machineFileCopyIds(context?.records);
  return copies.size ? attachments.filter(({ id }) => !copies.has(id)) : attachments;
}
export function conversationActivity(projection: OrchestrationV2ThreadProjection | null | undefined): { queue: ConversationQueue | null; tasks: ConversationTasks | null } {
  if (!projection) return { queue: null, tasks: null };
  const workflow = deriveThreadQueueWorkflowState(projection);
  const active = workflow.activeRun;
  // T3 shows task progress only for the running turn's own todo plan.
  const plans = projection.plans.filter((plan) => plan.kind === "todo_list");
  const plan = active ? plans.findLast((plan) => plan.runId === active.id) : undefined;
  return { queue: { activeRunId: active?.id ?? null, canSteer: workflow.canPromoteToSteer, canSendNow: workflow.canSendNow, canReorder: workflow.queuedRuns.length > 1, held: workflow.isHeld, ...(workflow.laterAt ? { heldUntil: DateTime.formatIso(workflow.laterAt) } : {}),
    entries: workflow.queuedRuns.map(({ run, text, attachments, context }) => ({ runId: run.id, text, attachmentNames: withoutCopies(attachments, context).map((attachment) => attachment.name) })) },
    tasks: plan?.steps.length && active ? { runId: active.id, steps: plan.steps.map(({ text, status, durationMs }) => ({ text, status, ...(durationMs === undefined ? {} : { durationMs }) })) } : null };
}
