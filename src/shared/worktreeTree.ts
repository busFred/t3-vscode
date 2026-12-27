import type { HostStateSnapshot, ThreadSummary } from "./bridge.js";
import type { ProjectGroup } from "./projectGroups.js";
import { threadIsWaiting, threadIsWorking } from "./sessionTree.js";
import { worktreeMachineGroups, type RepositoryCheckout, type RepositoryGroup } from "./worktreeGroups.js";

export interface TreeMachine {
  readonly id: string;
  readonly title: string;
  readonly remote: boolean;
  readonly loading: boolean;
  readonly error: string | undefined;
  readonly repository: RepositoryGroup;
  /** The main checkout first, then the worktrees that are there. */
  readonly checkouts: ReadonlyArray<RepositoryCheckout>;
  /** Worktrees whose folder is gone. */
  readonly gone: ReadonlyArray<RepositoryCheckout>;
}
export interface TreeProject {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  /** Worktrees on all machines, without the main checkouts. */
  readonly count: number;
  readonly machines: ReadonlyArray<TreeMachine>;
  /** Machine rows are shown: it has worktrees on several, or only on another one. */
  readonly byMachine: boolean;
}
const worktrees = (machine: TreeMachine) => machine.checkouts.filter(({ item }) => !item.root).length + machine.gone.length;
/** An old worktree with only archived sessions says nothing any more. */
const forgotten = ({ sessions, sources }: RepositoryCheckout) => sessions.length > 0 && sessions.every((thread) => thread.archived) && !sources.some(({ environment }) => environment && environment.status !== "removed");

/** Projects, their machines where that matters, and checkouts; `hidden` are machines the user hides. */
export function worktreeTree(state: Pick<HostStateSnapshot, "projects" | "threads" | "worktrees" | "environment" | "environments" | "machineCheckouts">, groups: ReadonlyArray<ProjectGroup>, hidden: ReadonlySet<string> = new Set()): ReadonlyArray<TreeProject> {
  const groupOf = new Map(groups.flatMap((group) => group.projectIds.map((id) => [id, group] as const)));
  const placed = new Map<ProjectGroup, TreeMachine[]>();
  for (const machine of worktreeMachineGroups(state)) for (const repository of machine.repositories) {
    const group = repository.projects.map(({ id }) => groupOf.get(id)).find((entry) => entry?.title === repository.title) ?? groupOf.get(repository.projects[0]!.id);
    if (!group || group.noProject || hidden.has(machine.id)) continue;
    placed.set(group, [...placed.get(group) ?? [], { id: machine.id, title: machine.title, remote: machine.remote, loading: machine.loading, error: machine.error, repository,
      checkouts: repository.checkouts.filter(({ item }) => !item.missing), gone: repository.checkouts.filter((checkout) => checkout.item.missing && !forgotten(checkout)) }]);
  }
  return groups.flatMap((group): TreeProject[] => {
    const all = placed.get(group);
    if (!all) return [];
    const having = all.filter((machine) => worktrees(machine) > 0);
    // A copy of the project without a worktree says nothing, except this computer's own beside those of others.
    const machines = having.length ? all.filter((machine) => !machine.remote || worktrees(machine) > 0) : all.slice(0, 1);
    return [{ id: group.id, title: group.title, ...(group.note ? { note: group.note } : {}), count: having.reduce((sum, machine) => sum + worktrees(machine), 0), machines,
      byMachine: having.length > 1 || having.some((machine) => machine.remote) }];
  });
}

export type CheckoutStatus = { readonly text: string; readonly tone: "active" | "asks" | "done" | "failed" | "woke" };
/** The most urgent state among a checkout's sessions, in the words of the session list. */
export function checkoutStatus(sessions: ReadonlyArray<ThreadSummary>): CheckoutStatus | undefined {
  const live = sessions.filter((thread) => !thread.archived && !thread.settled);
  const asks = live.map((thread) => thread.pendingRuntimeRequest).filter((request) => request != null);
  if (asks.length) return { text: asks.some((request) => request.kind !== "user_input") ? "Approval" : "Input", tone: "asks" };
  if (live.some(threadIsWorking)) return { text: "Working", tone: "active" };
  if (live.some(threadIsWaiting)) return { text: "Waiting", tone: "active" };
  if (live.some((thread) => thread.unseen === "failed")) return { text: "Failed", tone: "failed" };
  if (live.some((thread) => thread.woke)) return { text: "Woke", tone: "woke" };
  return live.some((thread) => thread.unseen === "done") ? { text: "Done", tone: "done" } : undefined;
}
