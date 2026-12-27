import { withRemoteSubagents } from "./remoteSubagents.js";
import type { ThreadSummary, WireTurnItem } from "./bridge.js";
import { compareSessions, type SessionSort } from "./sessionSort.js";
import { filterThreadListTags } from "./threadListTags.js";
import type { ProjectGroup } from "./projectGroups.js";

export interface SessionTreeNode { readonly thread: ThreadSummary; readonly children: SessionTreeNode[] }

/** Search retains matching sessions and their ancestors; only ordinary conversations/forks can be roots. */
export function sessionTree(threads: ReadonlyArray<ThreadSummary>, matches: ReadonlyArray<ThreadSummary> = threads, sort: SessionSort = "date-desc"): SessionTreeNode[] {
  const matchingIds = new Set(matches.map(thread => thread.id));
  threads = withRemoteSubagents(threads);
  matches = threads.filter(thread => matchingIds.has(thread.id) || (!!thread.readOnlyHint && !!thread.parentThreadId && matchingIds.has(thread.parentThreadId)));
  const byId = new Map(threads.map((thread) => [thread.id, thread]));
  const parentOf = (thread: ThreadSummary): ThreadSummary | undefined => {
    const parent = (thread.relationshipToParent === "subagent" || thread.relationshipToParent === "side-chat") && thread.parentThreadId ? byId.get(thread.parentThreadId) : undefined;
    if (!parent || parent.id === thread.id || !(thread.remoteDelegation || parent.projectId === thread.projectId)) return undefined;
    // A side chat left active when its parent was archived stands alone, so a search for it keeps no empty archived parent row.
    return thread.relationshipToParent === "side-chat" && !thread.archived && parent.archived ? undefined : parent;
  };
  const retained = new Set<string>();
  for (const match of matches) {
    let thread: ThreadSummary | undefined = byId.get(match.id);
    const seen = new Set<string>();
    while (thread && !seen.has(thread.id)) { seen.add(thread.id); retained.add(thread.id); thread = parentOf(thread); }
  }
  const ordered = threads.filter((thread) => retained.has(thread.id)).sort((a, b) => compareSessions(a, b, sort));
  const nodes = new Map(ordered.map((thread) => [thread.id, { thread, children: [] as SessionTreeNode[] }]));
  const roots: SessionTreeNode[] = [];
  for (const thread of ordered) {
    const node = nodes.get(thread.id)!;
    const parent = parentOf(thread);
    // Corrupt child lineage must never create a recursive render loop or a standalone subagent row.
    let ancestor = parent; const seen = new Set([thread.id]); let cyclic = false;
    while (ancestor) { if (seen.has(ancestor.id)) { cyclic = true; break; } seen.add(ancestor.id); ancestor = parentOf(ancestor); }
    const parentNode = !cyclic && parent ? nodes.get(parent.id) : undefined;
    // A side chat the server left active when its parent was archived (it has running work) is its own
    // active row rather than hidden or buried in Archive under that parent.
    if (parentNode) parentNode.children.push(node);
    // Only an active side chat stands alone; an archived one without its parent stays out, as before.
    else if (thread.relationshipToParent !== "subagent" && (thread.relationshipToParent !== "side-chat" || !thread.archived)) roots.push(node);
  }
  for (const node of nodes.values()) {
    node.children.sort((a, b) => Number(b.thread.relationshipToParent === "side-chat") - Number(a.thread.relationshipToParent === "side-chat"));
  }
  return roots;
}

/** Classify each ordinary conversation once, by its own state, keeping all its children beneath it. */
export function sessionShelves(threads: ReadonlyArray<ThreadSummary>, matches: ReadonlyArray<ThreadSummary> = threads, sort: SessionSort = "date-desc") {
  return shelve(sessionTree(threads, matches, sort));
}
function shelve(roots: SessionTreeNode[]) {
  return {
    active: roots.filter(node => !node.thread.archived && !node.thread.settled && !node.thread.snoozedUntil),
    // Snooze only hides an active thread; a settled or archived one keeps its own shelf.
    snoozed: roots.filter(node => !node.thread.archived && !node.thread.settled && !!node.thread.snoozedUntil)
      .sort((a, b) => Date.parse(a.thread.snoozedUntil!) - Date.parse(b.thread.snoozedUntil!)),
    settled: roots.filter(node => !node.thread.archived && node.thread.settled),
    archived: roots.filter(node => node.thread.archived),
  };
}

export interface SessionSection {
  readonly name: string;
  /** Members at work or asleep, the asleep ones last. */
  readonly open: ReadonlyArray<SessionTreeNode>;
  readonly settled: ReadonlyArray<SessionTreeNode>;
}
export interface WaitingSession {
  readonly node: SessionTreeNode;
  /** What asks, where the session's own row does not already say so. */
  readonly asks?: string | undefined;
}

const isAwake = (thread: ThreadSummary) => !thread.archived && !thread.settled && !thread.snoozedUntil;
const older = (a: ThreadSummary, b: ThreadSummary) => {
  const order = (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id);
  return order <= 0 ? a : b;
};

/** The session whose section lists each member: the oldest open owner on the member's machine, else the oldest one. */
function sectionHomes(threads: ReadonlyArray<ThreadSummary>): ReadonlyMap<string, ThreadSummary> {
  const owners = new Map<string, ThreadSummary[]>(), members: ThreadSummary[] = [], homes = new Map<string, ThreadSummary>();
  for (const thread of threads) {
    if (!thread.section || thread.archived || thread.relationshipToParent === "subagent" || thread.relationshipToParent === "side-chat") continue;
    if (thread.section.name !== undefined) members.push(thread);
    else if (isAwake(thread)) owners.set(thread.section.key, [...owners.get(thread.section.key) ?? [], thread]);
  }
  for (const member of members) {
    const candidates = owners.get(member.section!.key);
    if (!candidates) continue;
    const local = candidates.filter(owner => owner.environmentId === member.environmentId);
    homes.set(member.id, (local.length ? local : candidates).reduce(older));
  }
  return homes;
}

/** Why a session counts as waiting, where its own row does not already say so. */
export function askLabel({ thread }: SessionTreeNode, section?: string): string | undefined {
  if (!thread.request) return undefined;
  const kind = thread.request.kind;
  if (section !== undefined) return `${section} needs ${kind === "approval" || kind === "input" ? kind : "you"}`;
  if (thread.pendingRuntimeRequest || thread.sideChatAttention || kind === "request") return undefined;
  return kind === "action" ? "Waiting for you" : `Subagent needs ${kind}`;
}

/**
 * The shelves with fork features: sessions that wait for the user are apart, and members of a section
 * stand under its owner instead of in the list. Without either field it is `sessionShelves`.
 */
export function sessionInbox(threads: ReadonlyArray<ThreadSummary>, matches: ReadonlyArray<ThreadSummary> = threads, sort: SessionSort = "date-desc", searching = false) {
  const homes = sectionHomes(withRemoteSubagents(threads));
  let roots = sessionTree(threads, matches, sort);
  if (searching && homes.size) {
    const shown = new Set(roots.map(node => node.thread.id));
    const owners = roots.flatMap(node => { const owner = homes.get(node.thread.id); return owner && !shown.has(owner.id) ? [owner] : []; });
    if (owners.length) roots = sessionTree(threads, [...matches, ...owners], sort);
  }
  const placed = new Map<string, Map<string, SessionTreeNode[]>>();
  for (const node of roots) {
    const owner = homes.get(node.thread.id);
    if (!owner) continue;
    const names = placed.get(owner.id) ?? new Map<string, SessionTreeNode[]>(), name = node.thread.section!.name!;
    placed.set(owner.id, names.set(name, [...names.get(name) ?? [], node]));
  }
  const sections = new Map<string, ReadonlyArray<SessionSection>>([...placed].map(([owner, names]) => [owner, [...names]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, nodes]) => ({
      name, settled: nodes.filter(node => node.thread.settled),
      open: [...nodes.filter(node => isAwake(node.thread)), ...nodes.filter(node => !node.thread.settled && node.thread.snoozedUntil)],
    }))]));
  const shelves = shelve(placed.size ? roots.filter(node => !homes.has(node.thread.id)) : roots);
  const needsYou = searching ? [] : shelves.active.flatMap(node => {
    const asks = [{ node, section: undefined as string | undefined }, ...(sections.get(node.thread.id) ?? []).flatMap(({ name, open }) => open.filter(member => isAwake(member.thread)).map(member => ({ node: member, section: name })))]
      .filter(entry => entry.node.thread.request).sort((a, b) => longestWaitFirst(a.node.thread, b.node.thread));
    return asks[0] ? [{ node, asks: askLabel(asks[0].node, asks[0].section), first: asks[0].node.thread }] : [];
  }).sort((a, b) => longestWaitFirst(a.first, b.first)).map(({ node, asks }): WaitingSession => ({ node, asks }));
  const waiting = new Set(needsYou.map(({ node }) => node));
  return { ...shelves, active: waiting.size ? shelves.active.filter(node => !waiting.has(node)) : shelves.active, needsYou, sections };
}

/** Sessions that stand still before those that go on; an unknown start comes last. */
function longestWaitFirst(a: ThreadSummary, b: ThreadSummary): number {
  const left = a.request!, right = b.request!;
  return Number(!!left.beside) - Number(!!right.beside) || Number(left.since === null) - Number(right.since === null)
    || (left.since ?? "").localeCompare(right.since ?? "") || a.id.localeCompare(b.id);
}

/** Whether a session has a chat somewhere inside: below it, or in one of its sections. */
export function holdsThread({ thread, children }: SessionTreeNode, id: string | undefined, sections: ReadonlyMap<string, ReadonlyArray<SessionSection>> = new Map()): boolean {
  if (id === undefined) return false;
  const inside = [...children, ...(sections.get(thread.id) ?? []).flatMap(({ open, settled }) => [...open, ...settled])];
  return inside.some(node => node.thread.id === id || holdsThread(node, id));
}

/** Sessions of one project in a list, in the order of `projectGroups`; "No project" and unknown ones come last. */
export interface ProjectSessions { readonly group: ProjectGroup; readonly nodes: ReadonlyArray<SessionTreeNode> }
const UNKNOWN_PROJECT: ProjectGroup = { id: "unknown", title: "Other", projectIds: [] };
export function groupByProject(nodes: ReadonlyArray<SessionTreeNode>, groups: ReadonlyArray<ProjectGroup>): ReadonlyArray<ProjectSessions> {
  const groupOf = new Map(groups.flatMap(group => group.projectIds.map(id => [id, group] as const)));
  const placed = new Map<ProjectGroup, SessionTreeNode[]>();
  for (const node of nodes) {
    const group = groupOf.get(node.thread.projectId) ?? UNKNOWN_PROJECT, list = placed.get(group);
    if (list) list.push(node); else placed.set(group, [node]);
  }
  return [...groups, UNKNOWN_PROJECT].flatMap(group => { const nodes = placed.get(group); return nodes ? [{ group, nodes }] : []; });
}
/** The active list from top to bottom: what waits, the pins, then the rest, by project where the window has several. */
export function activeOrder({ needsYou, active }: Pick<ReturnType<typeof sessionInbox>, "needsYou" | "active">, groups?: ReadonlyArray<ProjectGroup>) {
  const pinned = active.filter(node => node.thread.pinned), rest = active.filter(node => !node.thread.pinned);
  return { waiting: needsYou, pinned, rest, projects: groups && groupByProject(rest, groups) };
}

/**
 * The active session after `threadId` in list order, for T3 Code's send-and-next: null past the last
 * one (T3 Code then opens a new conversation instead of wrapping), undefined when it is not an active row.
 */
export function nextActiveSession(threads: ReadonlyArray<ThreadSummary>, threadId: string, sort: SessionSort = "date-desc", groups?: ReadonlyArray<ProjectGroup>): string | null | undefined {
  const inbox = sessionInbox(filterThreadListTags(withRemoteSubagents(threads)), undefined, sort), { sections } = inbox;
  const { waiting, pinned, rest, projects } = activeOrder(inbox, groups);
  // A session's awake section members follow it, as they stand beneath it.
  const order = [...waiting.map(({ node }) => node), ...pinned, ...projects?.flatMap(({ nodes }) => nodes) ?? rest].flatMap((node) => [node.thread,
    ...(sections.get(node.thread.id) ?? []).flatMap(({ open }) => open.flatMap(member => isAwake(member.thread) ? [member.thread] : []))]).map(thread => thread.id);
  const index = order.indexOf(threadId);
  return index < 0 ? undefined : order[index + 1] ?? null;
}

/** The card and the sidebar must agree, so every status either reads as working on both or neither. */
const RUNNING_STATUSES = ["preparing", "running", "starting", "waiting", "in_progress", "pending"];
/**
 * A subagent's own status lags the run its parent drives, so a working child can still read as idle.
 * `activityRunStatus` is the live signal, and the sidebar and the transcript card must agree on it.
 */
export function statusIsWorking(status: string): boolean { return RUNNING_STATUSES.includes(status); }
export function threadIsWorking(thread: Pick<ThreadSummary, "status" | "activityRunStatus">): boolean {
  return statusIsWorking(thread.activityRunStatus ?? "") || statusIsWorking(thread.status);
}

/**
 * A thread whose own run is idle but that still has background work holding its completion
 * (delegated subagents, monitors, or unnamed provider tasks) reads as calm "Waiting", not as
 * actively "Working". `backgroundWork.holdsCompletion` is the server's own roster-derived
 * signal; `waitingOnSubagents` is a descendant-scan fallback (see `withSubagentWorkingState`
 * and the host-side transcript scan) for servers that predate the roster.
 */
export function threadIsWaiting(thread: Pick<ThreadSummary, "status" | "activityRunStatus" | "waitingOnSubagents" | "backgroundWork"> & Partial<Pick<ThreadSummary, "archived" | "settled" | "unseen">>): boolean {
  // A stale roster must not mask an archived or settled thread's own label, and a failed run is reported as Failed even while background work holds the thread (T3 0.1.11).
  return !thread.archived && !thread.settled && thread.unseen !== "failed" && !threadIsWorking(thread) && (!!thread.backgroundWork?.holdsCompletion || !!thread.waitingOnSubagents);
}

/** A short, human description of what a Waiting thread is still waiting on. */
export function waitingSummary(thread: Pick<ThreadSummary, "backgroundWork">): string {
  const work = thread.backgroundWork;
  if (!work) return "Waiting on subagents";
  const parts: string[] = [];
  if (work.subagents) parts.push(`${work.subagents} subagent${work.subagents === 1 ? "" : "s"}`);
  if (work.monitors) parts.push(`${work.monitors} monitor${work.monitors === 1 ? "" : "s"}`);
  // Commands were counted by the roster but never named, so a thread held only by a background
  // command read as "Waiting on subagents".
  if (work.commands) parts.push(`${work.commands} command${work.commands === 1 ? "" : "s"}`);
  if (work.tasks) parts.push(`${work.tasks} task${work.tasks === 1 ? "" : "s"}`);
  return parts.length ? `${parts.join(", ")} running` : "Waiting on subagents";
}

/**
 * The server only reports each thread's own run status, so a parent whose run already
 * completed (or whose steer run just finished) reads as idle while a delegated subagent
 * keeps working underneath it. Scan visible descendants and fold their working state (and
 * earliest start time) back onto every ancestor so the sidebar badge and elapsed timer keep
 * tracking the thread for as long as any of its subagents are still busy.
 */
export function withSubagentWorkingState<T extends Pick<ThreadSummary, "id" | "parentThreadId" | "relationshipToParent" | "archived" | "settled" | "status" | "activityRunStatus" | "workingStartedAt">>(
  entries: ReadonlyArray<T>,
): ReadonlyArray<T & { waitingOnSubagents?: boolean }> {
  const byParent = new Map<string, T[]>();
  for (const entry of entries) {
    if (entry.relationshipToParent === "subagent" && entry.parentThreadId) {
      const list = byParent.get(entry.parentThreadId);
      if (list) list.push(entry); else byParent.set(entry.parentThreadId, [entry]);
    }
  }
  if (!byParent.size) return entries;
  return entries.map((entry) => {
    if (threadIsWorking(entry)) return entry;
    let earliest: string | null = null;
    let found = false;
    const seen = new Set<string>([entry.id]);
    const stack = [...(byParent.get(entry.id) ?? [])];
    while (stack.length) {
      const node = stack.pop()!;
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      if (!node.archived && !node.settled && threadIsWorking(node)) {
        found = true;
        if (node.workingStartedAt && (!earliest || Date.parse(node.workingStartedAt) < Date.parse(earliest))) earliest = node.workingStartedAt;
      }
      for (const child of byParent.get(node.id) ?? []) stack.push(child);
    }
    if (!found) return entry;
    return { ...entry, waitingOnSubagents: true, workingStartedAt: earliest ?? entry.workingStartedAt };
  });
}
/** All that a Stop of this conversation ends: its turn, its tasks, and every helper that works under it. A click meant for these never ends others. */
export function stopTarget(thread: ThreadSummary, threads: ReadonlyArray<ThreadSummary>): string {
  const under = new Set([thread.id]), helpers: Array<ReadonlyArray<string | null | undefined>> = [];
  // A set goes on with what is added on the way, so helpers of helpers come too.
  for (const id of under) for (const entry of threads) {
    if (entry.parentThreadId !== id || entry.relationshipToParent !== "subagent" || under.has(entry.id)) continue;
    under.add(entry.id); if (threadIsWorking(entry) || entry.backgroundWork) helpers.push([entry.id, entry.activeRunId, entry.backgroundWork?.taskKey]);
  }
  const remote = thread.remoteSubagents?.filter(({ status }) => statusIsWorking(status)).map(({ id }) => id) ?? [];
  return JSON.stringify([thread.id, thread.stopSubagent?.subagentId, thread.activeRunId, thread.backgroundWork?.taskKey, helpers.sort(([a], [b]) => a! < b! ? -1 : 1), remote.sort()]);
}

export function subagentStatus(item: Extract<WireTurnItem, { type: "subagent" }>, child?: ThreadSummary): string {
  if (child?.pendingRuntimeRequest) return "input";
  // Parent task results can stay completed while the child works on a follow-up.
  if (child?.activityRunStatus) return child.activityRunStatus;
  if (child && RUNNING_STATUSES.includes(child.status)) return child.status;
  return item.status;
}

export function subagentElapsed(start: string | null, end: string | null): string {
  if (!start || !end) return "";
  const seconds = Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 1000));
  if (!Number.isFinite(seconds)) return "";
  return seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
}
