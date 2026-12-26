import { threadSectionOf, withoutSectionTags } from "@t3tools/contracts/threadTags";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { resolveThreadRequest, worksBesideQuestion } from "@t3tools/client-runtime/state/thread-status";
import { pendingSubagentRequestsByThread, subagentRequest } from "@t3tools/client-runtime/state/threads";
import * as DateTime from "effect/DateTime";
import type { ThreadSummary } from "../shared/bridge.js";

/** What subagents and side chats ask of the sessions above them, with tasks delegated to other machines. */
function childRequests(threads: ReadonlyArray<OrchestrationV2ThreadShell>) {
  const delegated = threads.flatMap((thread) => thread.delegatedFrom ? [{ thread, parentThreadId: thread.delegatedFrom.threadId }] : []);
  let requests = pendingSubagentRequestsByThread(threads);
  // A task can delegate on, so each pass carries a request one machine further; there are at most as many hops as tasks.
  for (let hop = 0; hop < delegated.length; hop++) {
    const asking = delegated.flatMap(({ thread, parentThreadId }) => {
      const own = subagentRequest(thread), below = requests.get(thread.id);
      const request = own === "approval" ? own : below ?? own;
      return request ? [{ parentThreadId, request }] : [];
    });
    if (!asking.length) break;
    const next = pendingSubagentRequestsByThread(threads, asking);
    if (next.size === requests.size && [...next].every(([id, request]) => requests.get(id) === request)) break;
    requests = next;
  }
  return requests;
}

/** When the earliest open request below each thread began. */
function childrenAskedAt(threads: ReadonlyArray<OrchestrationV2ThreadShell>) {
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const times = new Map<string, string>();
  for (const child of threads) {
    const request = child.pendingRuntimeRequest;
    if (!request || request.kind === "auth_refresh" || child.archivedAt) continue;
    const at = DateTime.formatIso(request.createdAt), seen = new Set<string>([child.id]);
    let thread: OrchestrationV2ThreadShell | undefined = child;
    while (thread) {
      const parentId = thread.delegatedFrom?.threadId
        ?? (thread.lineage.relationshipToParent === "subagent" || thread.lineage.sideChat === true ? thread.lineage.parentThreadId : null);
      if (!parentId || seen.has(parentId)) break;
      seen.add(parentId);
      const known = times.get(parentId);
      if (known === undefined || at < known) times.set(parentId, at);
      thread = byId.get(parentId);
    }
  }
  return times;
}

/**
 * What the Sessions list needs for "Needs you" and named sections. The labels that place a thread in a
 * section leave its tags, so no list, filter or menu shows them raw.
 */
export function forkSessionFields(threads: ReadonlyArray<OrchestrationV2ThreadShell>, environmentId: EnvironmentId) {
  const requests = childRequests(threads);
  const askedAt = requests.size ? childrenAskedAt(threads) : new Map<string, string>();
  return (thread: OrchestrationV2ThreadShell): Pick<ThreadSummary, "tags" | "section" | "request"> => {
    const section = threadSectionOf(thread.tags);
    const below = requests.get(thread.id);
    const mayAsk = thread.pendingRuntimeRequest || below || thread.pendingBackgroundTasks?.length || thread.pendingGuestMessageCount;
    const shell = mayAsk ? presentThreadShell(environmentId, thread, below ? below === "approval" ? "approval" : "user_input" : null) : null;
    const kind = shell && resolveThreadRequest(shell);
    return {
      tags: withoutSectionTags(thread.tags ?? []) as NonNullable<ThreadSummary["tags"]>,
      ...(section ? { section } : {}),
      ...(kind ? { request: {
        kind, since: thread.pendingRuntimeRequest ? DateTime.formatIso(thread.pendingRuntimeRequest.createdAt) : shell.pendingUserInputAt ?? askedAt.get(thread.id) ?? null,
        ...(kind === "input" && worksBesideQuestion(shell) ? { beside: true } : {}),
      } } : {}),
    };
  };
}
