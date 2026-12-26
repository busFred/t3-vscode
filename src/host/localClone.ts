import type { ProjectCloneListEvent } from "@t3tools/contracts/projectClone";
import type { EnvironmentCalls } from "./multiEnvironmentClient.js";

export interface LocalCloneProgress { readonly stage: string; readonly percent: number | null }
/** Which clone it is on the server, whether this window made its project, and when the attempt began. */
export interface CloneAttempt { readonly projectId: string; readonly created: boolean; readonly startedAt?: string | undefined }
/** A clone that ended without its folder. `ended`: the server said so; otherwise it may still run there. */
export class CloneFailure extends Error {
  readonly attempt: CloneAttempt;
  readonly ended: boolean;
  constructor(attempt: CloneAttempt, message: string, ended = false) { super(message); this.attempt = attempt; this.ended = ended; }
}
const STAGES: Readonly<Record<string, string>> = { connecting: "Connecting", counting: "Counting objects", receiving: "Receiving objects", resolving: "Resolving deltas", checkout: "Checking out files" };
/** How long the server may say nothing about a clone it took, and how long the connection to it may be away. */
export const CLONE_WAIT = { listMs: 3_000, trackMs: 15_000, awayMs: 30_000, checkMs: 1_000 };

/**
 * Follows one clone on this computer's server until its folder is there. `begin` starts it and says which project it is:
 * the server can put a clone into a project it already has. What the server listed before is an earlier attempt.
 */
export async function followClone(calls: Pick<EnvironmentCalls, "subscribeProjectClones" | "cancelProjectClone">, previous: CloneAttempt | undefined, begin: () => Promise<CloneAttempt>,
  onProgress: (progress: LocalCloneProgress) => void, signal: AbortSignal, port: { readonly exists: (projectId: string) => boolean; readonly connected: () => boolean }, wait = CLONE_WAIT): Promise<CloneAttempt> {
  let clones: ProjectCloneListEvent | null = null, earlier = new Map<string, string>(previous?.startedAt ? [[previous.projectId, previous.startedAt]] : []);
  let attempt: CloneAttempt | null = null, seen = false, settled = false, listed: () => void = () => {}, done: () => void = () => {}, reject: (cause: unknown) => void = () => {};
  const firstList = new Promise<void>((resolve) => { listed = resolve; }), finished = new Promise<void>((resolve, fail) => { done = () => { settled = true; resolve(); }; reject = (cause) => { settled = true; fail(cause); }; });
  // Listened to below; a failure before that must not count as unhandled.
  finished.catch(() => {});
  const fail = (message: string, ended = false) => reject(new CloneFailure(attempt!, message, ended));
  const look = () => {
    if (!attempt || settled || !clones) return;
    const id = attempt.projectId, entry = clones.find((clone) => clone.projectId === id && String(clone.startedAt) !== earlier.get(id));
    if (!entry) { if (seen) { if (port.exists(id)) done(); else fail("T3 Code no longer reports this copy."); } return; }
    seen = true; attempt = { ...attempt, startedAt: String(entry.startedAt) };
    if (entry.phase === "done") done();
    else if (entry.phase === "running") onProgress({ stage: STAGES[entry.stage] ?? entry.stage, percent: entry.percent });
    else fail(entry.phase === "cancelled" ? "Cancelled." : entry.error ?? "The copy failed.", true);
  };
  const stop = await calls.subscribeProjectClones((next) => { clones = next; listed(); look(); });
  const cancel = () => {
    const { projectId } = attempt!;
    calls.cancelProjectClone(projectId).then(({ applied }) => {
      // False: nothing runs there any more. It may just have finished, which its next report or its folder says.
      if (!applied) setTimeout(() => { if (settled) return; if (port.exists(projectId) && seen) done(); else fail("T3 Code no longer runs this copy."); }, wait.checkMs);
    }, reject);
  };
  let check: ReturnType<typeof setInterval> | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([firstList, new Promise<void>((resolve) => { timer = setTimeout(resolve, wait.listMs); })]);
    earlier = new Map([...earlier, ...(clones as ProjectCloneListEvent | null ?? []).filter((clone) => clone.phase !== "running").map((clone): [string, string] => [clone.projectId, String(clone.startedAt)])]);
    attempt = await begin();
    const began = Date.now(); let away: number | undefined;
    look();
    check = setInterval(() => {
      if (settled) return;
      away = port.connected() ? undefined : away ?? Date.now();
      if (away !== undefined && Date.now() - away >= wait.awayMs) fail("The connection to T3 Code is gone. The copy may go on there; look at its project before you try again.");
      else if (!seen && away === undefined && Date.now() - began >= wait.trackMs) fail("T3 Code does not report this copy.");
    }, wait.checkMs);
    if (signal.aborted) cancel(); else signal.addEventListener("abort", cancel, { once: true });
    await finished;
    return attempt;
  } finally { clearTimeout(timer); clearInterval(check); signal.removeEventListener("abort", cancel); await stop().catch(() => undefined); }
}
