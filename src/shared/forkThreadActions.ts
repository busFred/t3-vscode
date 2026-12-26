/**
 * Thread actions that need Fork Features. Unlike `forkFeatures.ts` these go by what the thread's
 * server says it can do, not by its version, so the setting plus the capability decides.
 */
import { linkOriginIsFenced, type OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { type ExecutionEnvironmentCapabilities } from "@t3tools/contracts/environment";
import { shellRuntime, threadRuntimeCanArchive, threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import { threadCanStartHandoff } from "@t3tools/client-runtime/state/peerLinks";

const requiredCapabilities = {
  turnIntoSession: ["sideChatPromotion"],
  moveProjectChat: ["peerLinks"],
  moveToNewWorktree: ["threadWorkspaceMoves", "threadWorktreeMoves"],
  moveToProjectFolder: ["threadWorkspaceMoves"],
} as const satisfies Record<string, ReadonlyArray<keyof ExecutionEnvironmentCapabilities>>;
export type ForkThreadAction = keyof typeof requiredCapabilities;

/** The one gate of these actions: `enabled` is the setting, `capabilities` the thread's own server. */
export function forkThreadActionEnabled(action: ForkThreadAction, enabled: boolean, capabilities: Partial<ExecutionEnvironmentCapabilities> | undefined): boolean {
  return enabled && requiredCapabilities[action].every((capability) => capabilities?.[capability] === true);
}

type MoveState = Pick<OrchestrationV2ThreadShell, "archivedAt" | "lineage" | "handoff" | "linkOrigin" | "handoffBlocked" | "pendingBackgroundTasks">;

/** Why a project chat can never move from here as it is, so the menu leaves the action out. */
export function projectChatMoveRefusal(thread: MoveState): string | null {
  if (thread.archivedAt) return "Restore the chat to move it.";
  if (thread.lineage.relationshipToParent === "subagent") return "A subagent's chat cannot move.";
  if (thread.lineage.sideChat === true) return "A side chat cannot move.";
  if (!threadCanStartHandoff(thread.handoff)) return thread.handoff?.state === "departed" ? "This chat has already moved." : "This chat is already moving.";
  return null;
}
/** What the chat must wait for first; mirrors the refusals of T3's `threadCanMoveNow`. */
export function projectChatMoveWait(thread: OrchestrationV2ThreadShell): string | null {
  if (thread.linkOrigin && linkOriginIsFenced(thread.linkOrigin)) return "This chat arrived over a limited link. Make it a normal thread in T3 Code before it moves on.";
  if (threadRuntimeIsActive(shellRuntime(thread)) || thread.activeRunId) return "Wait for the current response to finish, or stop it, then move the chat.";
  if (thread.handoffBlocked === true) return "A queued message keeps this chat here. Send or remove it, then move the chat.";
  if (thread.pendingBackgroundTasks?.some((task) => task.kind === "subagent")) return "Background subagents are still working in this chat. Move it once they finish, or stop them first.";
  return null;
}

export interface ThreadFolderMove {
  readonly to: "worktree" | "project";
  /** Why the move cannot start now. */
  readonly blocked?: string;
}
/** The move between the project folder and a worktree that a thread offers, by T3's own rules; null offers none. */
export function threadFolderMove(thread: OrchestrationV2ThreadShell, enabled: boolean, capabilities: Partial<ExecutionEnvironmentCapabilities> | undefined): ThreadFolderMove | null {
  const to = thread.worktreePath === null ? "worktree" : "project";
  if (!forkThreadActionEnabled(to === "worktree" ? "moveToNewWorktree" : "moveToProjectFolder", enabled, capabilities)) return null;
  if (thread.archivedAt || thread.lineage.relationshipToParent === "subagent" || !threadCanStartHandoff(thread.handoff)) return null;
  // Every server refuses that way back for a side chat.
  if (to === "project" && thread.lineage.sideChat === true) return null;
  return { to, ...(threadRuntimeCanArchive(shellRuntime(thread)) ? {} : { blocked: "Finish or stop the current work first." }) };
}
/** The question T3 asks before the move, or null when nothing stays behind that needs saying. An unread status counts as edits. */
export function threadFolderMoveQuestion(to: ThreadFolderMove["to"], status: { readonly isRepo: boolean; readonly hasWorkingTreeChanges: boolean } | null): { readonly title: string; readonly detail?: string } | null {
  const clean = status?.isRepo === true && !status.hasWorkingTreeChanges;
  if (to === "worktree") return { title: "Move to a new worktree?", ...(clean ? {} : { detail: "Uncommitted edits stay in the project folder." }) };
  return clean ? null : { title: "Move back to the project folder?", detail: "Uncommitted edits stay in the worktree." };
}
