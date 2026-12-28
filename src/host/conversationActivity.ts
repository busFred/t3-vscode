import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { deriveThreadQueueWorkflowState, queuedSendChoices } from "@t3tools/client-runtime/state/thread-workflows";
import { resolveUserMessagePresentation } from "@t3tools/client-runtime/user-message";
import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import * as DateTime from "effect/DateTime";
import { machineFileCopyIds } from "../shared/machineFiles.js";
import type { ConversationQueue, ConversationTasks } from "../shared/bridge.js";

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
    entries: workflow.queuedRuns.map(({ run, text, attachments, context, message, editHold }) => ({ runId: run.id, text, attachmentNames: withoutCopies(attachments, context).map((attachment) => attachment.name),
      ...(message ? { author: resolveUserMessagePresentation(message).attribution ?? "you" as const, writtenAt: DateTime.formatIso(message.updatedAt) } : {}), ...(editHold ? { editHold } : {}), ...(run.editingSince ? { editingSince: DateTime.formatIso(run.editingSince) } : {}) })) },
    tasks: plan?.steps.length && active ? { runId: active.id, steps: plan.steps.map(({ text, status, durationMs }) => ({ text, status, ...(durationMs === undefined ? {} : { durationMs }) })) } : null };
}
