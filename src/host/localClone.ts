import type { EnvironmentCalls } from "./multiEnvironmentClient.js";

export interface LocalCloneProgress { readonly stage: string; readonly percent: number | null }
/** A clone that ended without its folder; `retry` starts it again, `drop` forgets it. */
export class CloneFailure extends Error {
  readonly projectId: string;
  constructor(projectId: string, message: string) { super(message); this.projectId = projectId; }
}
const STAGES: Readonly<Record<string, string>> = { connecting: "Connecting", counting: "Counting objects", receiving: "Receiving objects", resolving: "Resolving deltas", checkout: "Checking out files" };

/** Follows one clone on this computer's server until its folder is there. */
export async function followClone(calls: Pick<EnvironmentCalls, "subscribeProjectClones" | "cancelProjectClone">, projectId: string, begin: () => Promise<unknown>,
  onProgress: (progress: LocalCloneProgress) => void, signal: AbortSignal, exists: () => boolean): Promise<void> {
  let seen = false, begun = false, done: () => void = () => {}, fail: (cause: unknown) => void = () => {};
  const finished = new Promise<void>((resolve, reject) => { done = resolve; fail = reject; });
  // Listened to below; a failure before that must not count as unhandled.
  finished.catch(() => {});
  const stop = await calls.subscribeProjectClones((clones) => {
    const entry = clones.find((clone) => clone.projectId === projectId);
    if (entry && begun) {
      seen = true;
      if (entry.phase === "done") done();
      else if (entry.phase === "running") onProgress({ stage: STAGES[entry.stage] ?? entry.stage, percent: entry.percent });
      else fail(new CloneFailure(projectId, entry.phase === "cancelled" ? "Cancelled." : entry.error ?? "The clone failed."));
      // T3 drops a finished clone after a short time, and forgets them all when it restarts.
    } else if (seen) { if (exists()) done(); else fail(new CloneFailure(projectId, "T3 Code no longer reports this clone.")); }
  });
  const cancel = () => { void calls.cancelProjectClone(projectId).catch(fail); };
  try {
    begun = true;
    await begin();
    if (signal.aborted) cancel(); else signal.addEventListener("abort", cancel, { once: true });
    await finished;
  } finally { signal.removeEventListener("abort", cancel); await stop().catch(() => undefined); }
}
