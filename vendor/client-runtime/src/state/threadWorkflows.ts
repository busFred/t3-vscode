import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import {
  isCompactionCommandMessage,
  isOrchestrationV2WorkActive,
  isRunBeingEdited,
  isRunHeldForLater,
  type OrchestrationV2ProviderCapabilities,
  type QueuedSendChoice,
} from "@t3tools/contracts/orchestrationV2";
import { copySorted } from "@t3tools/shared/Array";
import { isSlashCommand } from "@t3tools/shared/composerTrigger";
import { runsHeldByEdit } from "@t3tools/shared/queuedRunEditHold";
import { queuedSendAuthor } from "@t3tools/shared/queuedSendTogether";
import * as DateTime from "effect/DateTime";
import { mSource, msg } from "gt-i18n";
import type { M } from "gt-i18n";

import { compactionBlocksSteering } from "./composerDispatch.ts";
import type { ThreadOutline, ThreadStructure } from "./models.ts";

type Projection = ThreadStructure;
type Run = Projection["runs"][number];
type Message = Projection["messages"][number];
type ProviderSession = Projection["providerSessions"][number];
type ProviderSessionSource = Pick<
  Projection,
  "thread" | "runs" | "providerThreads" | "providerSessions"
>;

const ACTIVE_RUN_STATUSES = new Set<Run["status"]>(["preparing", "starting", "running", "waiting"]);
const MERGE_BACK_RUN_STATUSES = new Set<Run["status"]>(["waiting", "completed"]);
const MERGE_BACK_BLOCKING_RUN_STATUSES = new Set<Run["status"]>([
  "preparing",
  "starting",
  "running",
]);
/** The server forks only from a run in one of these; `waiting` is provider-finished. */
const FORKABLE_RUN_STATUSES = new Set<Run["status"]>([
  "waiting",
  "completed",
  "interrupted",
  "failed",
  "cancelled",
]);

export interface QueuedThreadRun {
  readonly run: Run;
  readonly text: string;
  readonly attachments: ReadonlyArray<ChatAttachment>;
  readonly messageId: Message["id"];
  readonly context?: Message["context"];
  /** After Stop the server still moves a queued command first, but rejects a steer. */
  readonly stopBlocksPromotion: boolean;
  /** A fresh session or a requested result needs its own turn: it may skip compaction, not steer. */
  readonly startsOwnTurn: boolean;
  /** Not sent while someone edits it, or while an earlier message is being edited. */
  readonly editHold: "edited" | "behind" | null;
  /** Carries the attribution a sent message shows: automation, agent sender, or guest. */
  readonly message?: Message;
}

export interface ThreadQueueWorkflowState {
  readonly activeRun: Run | null;
  readonly queuedRuns: ReadonlyArray<QueuedThreadRun>;
  /** Paused until a person resumes it. Messages held for later go on their own. */
  readonly isHeld: boolean;
  /** When the messages an idle thread holds for later start their turn, unless sent sooner. */
  readonly laterAt: DateTime.Utc | null;
  readonly canPromoteToSteer: boolean;
  /** The active run is a compaction, so promoting a queued message stops it instead of steering. */
  readonly promoteSkipsCompaction: boolean;
  readonly canSendNow: boolean;
}

export function hasPausedQueue(projection: Pick<Projection, "runs">): boolean {
  return projection.runs.some(
    (run) => run.status === "queued" && run.queueHeld === true && !isRunHeldForLater(run),
  );
}

export function resolveActiveThreadRun(projection: Pick<Projection, "runs">): Run | null {
  return projection.runs.findLast((run) => ACTIVE_RUN_STATUSES.has(run.status)) ?? null;
}

/**
 * A successfully finished provider turn remains in `waiting` while its
 * checkpoint is captured. Keep that newest turn available for merge-back
 * instead of falling through to an older fully checkpointed run.
 */
export function resolveLatestMergeBackRun(projection: Pick<Projection, "runs">): Run | null {
  const latestProviderFinishedRun = projection.runs.reduce<Run | null>(
    (latest, run) =>
      MERGE_BACK_RUN_STATUSES.has(run.status) && (latest === null || run.ordinal > latest.ordinal)
        ? run
        : latest,
    null,
  );
  if (latestProviderFinishedRun === null) return null;

  const hasNewerActiveRun = projection.runs.some(
    (run) =>
      run.ordinal > latestProviderFinishedRun.ordinal &&
      MERGE_BACK_BLOCKING_RUN_STATUSES.has(run.status),
  );
  return hasNewerActiveRun ? null : latestProviderFinishedRun;
}

/** A fork was merged into this thread and the next message sent here will deliver its context. */
export function hasPendingMergeBack(
  threadId: ThreadId | undefined,
  contextTransfers: Projection["contextTransfers"] | undefined,
): boolean {
  return (
    contextTransfers?.some(
      (transfer) =>
        transfer.type === "merge_back" &&
        transfer.status === "pending" &&
        transfer.targetThreadId === threadId &&
        // The server records an error on a transfer the next message cannot deliver.
        transfer.error === null,
    ) ?? false
  );
}

function resolveThreadProviderSession(
  projection: ProviderSessionSource,
  activeRun = resolveActiveThreadRun(projection),
): ProviderSession | null {
  const providerThreadId = activeRun?.providerThreadId ?? projection.thread.activeProviderThreadId;
  const activeProviderThread =
    providerThreadId === null
      ? null
      : (projection.providerThreads.find((thread) => thread.id === providerThreadId) ?? null);
  const attachedProviderThread =
    activeProviderThread ??
    projection.providerThreads.find(
      (thread) => thread.appThreadId === projection.thread.id && thread.providerSessionId !== null,
    ) ??
    null;
  const sessionId = attachedProviderThread?.providerSessionId ?? null;
  if (sessionId !== null) {
    return projection.providerSessions.find((session) => session.id === sessionId) ?? null;
  }
  return (
    projection.providerSessions.findLast(
      (session) => session.status !== "stopped" && session.status !== "error",
    ) ?? null
  );
}

export function threadSteersDuringCompaction(
  projection: ProviderSessionSource | null | undefined,
): boolean {
  if (projection == null) return false;
  return (
    resolveThreadProviderSession(projection)?.capabilities.turns.activeSteeringDuringCompaction ===
    true
  );
}

function supportsSteering(turns: OrchestrationV2ProviderCapabilities["turns"]): boolean {
  return (
    turns.supportsActiveSteering ||
    (turns.supportsInterrupt && turns.supportsSteeringByInterruptRestart)
  );
}

/** The server rejects a steer into a run that Stop has reached, though the run still reads as running. */
/** Every run Stop has reached, for a reader that holds the result instead of the rows. */
export function stopRequestedRunIds(
  projection: Pick<Projection, "turnItems"> | null | undefined,
): ReadonlyArray<Run["id"]> {
  return (projection?.turnItems ?? []).flatMap((item) =>
    item.runId !== null && item.type === "run_interrupt_request" && item.status !== "cancelled"
      ? [item.runId]
      : [],
  );
}

export function runStopRequested(
  projection: Pick<Projection, "turnItems"> | null | undefined,
  runId: Run["id"] | null | undefined,
): boolean {
  if (projection == null || runId == null) return false;
  return projection.turnItems.some(
    (item) =>
      item.runId === runId && item.type === "run_interrupt_request" && item.status !== "cancelled",
  );
}

interface ThreadSteerInput {
  readonly compactCommandIsActive: boolean;
  readonly compactionRunning: boolean;
  readonly activeRunId: Run["id"] | null | undefined;
}

export function threadCanSteer(projection: Projection | null, input: ThreadSteerInput): boolean;
/** For a reader that holds the outline: it reads `runStopRequested` from the rows by itself. */
export function threadCanSteer(
  projection: ThreadOutline | null,
  input: ThreadSteerInput & { readonly stopRequested: boolean },
): boolean;
export function threadCanSteer(
  projection: (ThreadOutline & Partial<Pick<Projection, "turnItems">>) | null,
  input: ThreadSteerInput & { readonly stopRequested?: boolean },
): boolean {
  const turns = projection && resolveThreadProviderSession(projection)?.capabilities.turns;
  // A steer submitted before the session attaches can wait for its provider turn.
  if (turns && !supportsSteering(turns)) return false;
  const turnItems = projection?.turnItems;
  if (
    input.stopRequested ??
    (turnItems !== undefined && runStopRequested({ turnItems }, input.activeRunId))
  ) {
    return false;
  }
  return !compactionBlocksSteering({
    compactCommandIsActive: input.compactCommandIsActive,
    compactionRunning: input.compactionRunning,
    steersDuringCompaction: turns?.activeSteeringDuringCompaction === true,
    run: projection?.runs.find((run) => run.id === input.activeRunId),
    messages: projection?.messages,
  });
}

/** Whether the running turn itself can take a text, without being ended and started again. */
export function threadTakesTextInTurn(projection: ProviderSessionSource | null): boolean {
  return (
    projection === null ||
    resolveThreadProviderSession(projection)?.capabilities.turns.supportsActiveSteering !== false
  );
}

export function threadSupportsProviderHandoff(
  projection: ProviderSessionSource | null | undefined,
): boolean {
  if (projection == null) return false;
  const session = resolveThreadProviderSession(projection);
  if (session !== null) {
    return session.capabilities.sessions.supportsProviderSwitchingViaHandoff;
  }
  if (resolveActiveThreadRun(projection) !== null) return false;
  if (projection.thread.historyOrigin === "v1_import" || projection.runs.length === 0) return true;

  // Detaching a stopped session removes it from the projection. The server still
  // hands off from saved app history, which needs the source provider thread but
  // not its native ref. The saved selection may already name another provider
  // (a pending handoff), which must stay switchable before its first turn.
  return projection.providerThreads.some(
    (thread) =>
      thread.id === projection.thread.activeProviderThreadId &&
      thread.appThreadId === projection.thread.id,
  );
}

export function getUserQueuedThreadRuns(
  projection: Pick<Projection, "runs" | "messages">,
): ReadonlyArray<Run> {
  if (!projection.runs.some((run) => run.status === "queued")) return [];

  const automaticCompletionMessageIds = new Set(
    projection.messages
      .filter(
        (message) =>
          message.delegatedCompletion !== undefined || message.notification !== undefined,
      )
      .map((message) => message.id),
  );
  return projection.runs.filter(
    (run) => run.status === "queued" && !automaticCompletionMessageIds.has(run.userMessageId),
  );
}

export interface HeldSubagentResults {
  /** One of the held results; sending it now sends everything held, and no paused message. */
  readonly runId: Run["id"];
  readonly results: number;
  readonly working: number;
  readonly until: DateTime.Utc;
}

/** The subagent results an idle thread holds until others are done, or null when it holds none. */
export function deriveHeldSubagentResults(
  projection: Pick<Projection, "runs" | "messages" | "subagents">,
): HeldSubagentResults | null {
  const held = projection.runs.filter(isRunHeldForLater);
  if (held.length === 0 || resolveActiveThreadRun(projection) !== null) return null;
  const messageIds = new Set(held.map((run) => run.userMessageId));
  const results = projection.messages.reduce(
    (count, message) =>
      messageIds.has(message.id)
        ? count + (message.delegatedCompletion?.taskIds.length ?? 0)
        : count,
    0,
  );
  const until = held.reduce<DateTime.Utc | undefined>(
    (earliest, { heldUntil }) =>
      earliest === undefined || heldUntil === undefined
        ? (earliest ?? heldUntil)
        : DateTime.min(earliest, heldUntil),
    undefined,
  );
  const resultMessageIds = new Set(
    projection.messages
      .filter((message) => message.delegatedCompletion !== undefined)
      .map((message) => message.id),
  );
  const first = held.find((run) => resultMessageIds.has(run.userMessageId));
  if (results === 0 || until === undefined || first === undefined) return null;
  return {
    runId: first.id,
    results,
    working: projection.subagents.filter(
      (task) => task.origin === "app_owned" && isOrchestrationV2WorkActive(task.status),
    ).length,
    until,
  };
}

/** The work a thread still waits on, without finished subagents whose results it only holds. */
export function withoutHeldSubagentResults<Task extends { readonly taskId: string }>(
  projection: Pick<Projection, "runs" | "messages" | "subagents"> | null,
  tasks: ReadonlyArray<Task>,
): ReadonlyArray<Task> {
  if (projection === null || deriveHeldSubagentResults(projection) === null) return tasks;
  const ended = new Set<string>(
    projection.subagents
      .filter((task) => !isOrchestrationV2WorkActive(task.status))
      .map((task) => task.id),
  );
  const working = tasks.filter((task) => !ended.has(task.taskId));
  return working.length === 0 ? tasks : working;
}

export function deriveThreadQueueWorkflowState(
  projection: Projection,
  resolve: M = mSource,
): ThreadQueueWorkflowState {
  const activeRun = resolveActiveThreadRun(projection);
  const session = resolveThreadProviderSession(projection, activeRun);
  const capabilities = session?.capabilities.turns;
  const canSteer = capabilities !== undefined && supportsSteering(capabilities);
  const activeMessage =
    activeRun === null
      ? undefined
      : projection.messages.find((message) => message.id === activeRun.userMessageId);
  const promoteSkipsCompaction =
    activeMessage !== undefined && isCompactionCommandMessage(activeMessage);
  const hasSteerableProviderTurn =
    activeRun?.status === "running" &&
    activeRun.activeAttemptId !== null &&
    projection.providerTurns.some(
      (turn) => turn.runAttemptId === activeRun.activeAttemptId && turn.status === "running",
    );
  const stopRequested = runStopRequested(projection, activeRun?.id) && !promoteSkipsCompaction;
  const heldByEdit = runsHeldByEdit(projection);
  const queuedRuns = copySorted(
    getUserQueuedThreadRuns(projection),
    (left, right) =>
      (left.queuePosition ?? left.ordinal) - (right.queuePosition ?? right.ordinal) ||
      left.ordinal - right.ordinal,
  ).map((run): QueuedThreadRun => {
    const message = projection.messages.find((candidate) => candidate.id === run.userMessageId);
    return {
      run,
      // A queued guest message shows the guest's words; the agent still gets the attributed text.
      text: message?.context?.guest?.text ?? message?.text ?? resolve(msg("Queued message")),
      attachments: message?.attachments ?? [],
      messageId: run.userMessageId,
      stopBlocksPromotion: stopRequested && !(message !== undefined && isSlashCommand(message)),
      startsOwnTurn: run.freshContext === true || run.outputSchema !== undefined,
      editHold: isRunBeingEdited(run)
        ? "edited"
        : // One sent into a turn that is still starting goes there, whatever waits before it.
          heldByEdit.has(run.id) && (activeRun === null || run.steerWhenReadyRunId !== activeRun.id)
          ? "behind"
          : null,
      ...(message?.context ? { context: message.context } : {}),
      ...(message ? { message } : {}),
    };
  });

  return {
    activeRun,
    queuedRuns,
    isHeld: hasPausedQueue(projection),
    // During a turn they are due already: they join it or start the next one.
    laterAt:
      activeRun === null
        ? (projection.runs.find((run) => isRunHeldForLater(run) && !isRunBeingEdited(run))
            ?.heldUntil ?? null)
        : null,
    canSendNow:
      activeRun === null &&
      projection.thread.archivedAt == null &&
      projection.thread.deletedAt == null,
    canPromoteToSteer:
      promoteSkipsCompaction ||
      ((activeRun?.status === "preparing" || activeRun?.status === "starting") &&
        (capabilities === undefined || canSteer)) ||
      (hasSteerableProviderTurn && canSteer),
    promoteSkipsCompaction,
  };
}

/** The ways to send several waiting messages as one; none while fewer than two can go. */
export function queuedSendChoices(
  queued: ReadonlyArray<Pick<QueuedThreadRun, "run" | "message">>,
): ReadonlyArray<QueuedSendChoice> {
  const authors = queued.flatMap(
    ({ run, message }) => (message && queuedSendAuthor(run, message)) ?? [],
  );
  if (authors.length < 2) return [];
  return new Set(authors).size === 1 ? ["all"] : ["all", "mine", "agents"];
}

/** A move inserts before the destination's successor. Null appends, undefined disables. */
export function queuedRunMoves(
  queued: ReadonlyArray<{ readonly run: Pick<Run, "id"> }>,
  index: number,
  resolve: M = mSource,
) {
  if (queued.length < 2 || !queued[index]) return [];
  return [
    { id: "moveUp", title: resolve(msg("Move up")), beforeRunId: queued[index - 1]?.run.id },
    {
      id: "moveDown",
      title: resolve(msg("Move down")),
      beforeRunId: queued[index + 1] ? (queued[index + 2]?.run.id ?? null) : undefined,
    },
  ] as const;
}

export function canForkFromRun(run: Pick<Run, "status">): boolean {
  return FORKABLE_RUN_STATUSES.has(run.status);
}

export function canForkProjectedAssistantItem(input: {
  readonly projectedItem: Projection["visibleTurnItems"][number];
  readonly capabilities?: OrchestrationV2ProviderCapabilities | undefined;
}): boolean {
  const item = input.projectedItem.item;
  if (item.type !== "assistant_message" || item.runId === null || item.status !== "completed") {
    return false;
  }
  if (input.capabilities === undefined) {
    // Historical and inherited rows may outlive their provider-session record.
    // Keep the portable server-side fallback available when capability evidence
    // is absent; a known incapable provider is rejected below.
    return true;
  }
  const capabilities = input.capabilities;
  const canForkNatively =
    capabilities.threads.canForkThread &&
    capabilities.threads.canForkFromTurn &&
    capabilities.identity.nativeThreadIds === "strong";
  return canForkNatively || capabilities.context.supportsFullThreadHandoff;
}

export function canDetachThreadProviderSession(projection: Projection): boolean {
  const session = resolveThreadProviderSession(projection);
  return session !== null && session.status !== "stopped" && session.status !== "error";
}
