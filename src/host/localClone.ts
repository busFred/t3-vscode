import type { ProjectCloneListEvent } from "@t3tools/contracts/projectClone";
import type { EnvironmentCalls } from "./multiEnvironmentClient.js";

export interface LocalCloneProgress { readonly stage: string; readonly percent: number | null }
/** Which clone it is on the server, and when the attempt began. */
export interface CloneAttempt { readonly projectId: string; readonly startedAt?: string | undefined }
/** A clone that ended without its folder, or that nobody hears of any more. */
export class CloneFailure extends Error {
  readonly attempt: CloneAttempt;
  constructor(attempt: CloneAttempt, message: string) { super(message); this.attempt = attempt; }
}
const STAGES: Readonly<Record<string, string>> = { connecting: "Connecting", counting: "Counting objects", receiving: "Receiving objects", resolving: "Resolving deltas", checkout: "Checking out files" };
const MAY_GO_ON = "The copy may go on in T3 Code. Look at its project there before you try again.";
export const CLONE_WAIT = { listMs: 3_000, silentMs: 60_000, checkMs: 1_000 };

/**
 * Follows one clone on this computer's server until it says "done". `begin` starts it and says which project it is: the
 * server can put a clone into a project it already has. What the server listed before is an earlier attempt.
 */
export async function followClone(calls: Pick<EnvironmentCalls, "subscribeProjectClones" | "cancelProjectClone">, previous: CloneAttempt | undefined, begin: () => Promise<CloneAttempt>,
  onProgress: (progress: LocalCloneProgress) => void, signal: AbortSignal, connected: () => boolean, wait = CLONE_WAIT): Promise<CloneAttempt> {
  let clones: ProjectCloneListEvent = [], earlier = new Map<string, string>(previous?.startedAt ? [[previous.projectId, previous.startedAt]] : []), attempt: CloneAttempt | null = null, news = Date.now(), heard = "";
  let listed: () => void = () => {}, done: () => void = () => {}, reject: (cause: unknown) => void = () => {};
  const firstList = new Promise<void>((resolve) => { listed = resolve; }), finished = new Promise<void>((resolve, fail) => { done = resolve; reject = fail; });
  // Listened to below; a failure before that must not count as unhandled.
  finished.catch(() => {});
  const fail = (message: string) => reject(new CloneFailure(attempt!, message));
  const look = () => {
    const entry = attempt && clones.find((clone) => clone.projectId === attempt!.projectId && String(clone.startedAt) !== earlier.get(clone.projectId));
    if (!entry) return;
    // Every clone is listed again when one of them moves.
    const now = `${String(entry.startedAt)} ${entry.sequence}`; if (now !== heard) { heard = now; news = Date.now(); }
    attempt = { projectId: entry.projectId, startedAt: String(entry.startedAt) };
    if (entry.phase === "done") done();
    else if (entry.phase === "running") onProgress({ stage: STAGES[entry.stage] ?? entry.stage, percent: entry.percent });
    else fail(entry.phase === "cancelled" ? "Cancelled." : entry.error ?? "The copy failed.");
  };
  const subscribe = () => calls.subscribeProjectClones((next) => { clones = next; listed(); look(); });
  let stop = await subscribe(), away = false;
  const cancel = () => { calls.cancelProjectClone(attempt!.projectId).then(({ applied }) => { if (!applied) fail(`T3 Code did not cancel it. ${MAY_GO_ON}`); }, reject); };
  let check: ReturnType<typeof setInterval> | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([firstList, new Promise<void>((resolve) => { timer = setTimeout(resolve, wait.listMs); })]);
    earlier = new Map([...earlier, ...clones.filter((clone) => clone.phase !== "running").map((clone): [string, string] => [clone.projectId, String(clone.startedAt)])]);
    attempt = await begin(); news = Date.now(); look();
    check = setInterval(() => {
      if (Date.now() - news >= wait.silentMs) { fail(`There is no news of it any more. ${MAY_GO_ON}`); return; }
      if (!connected()) away = true;
      // The old subscription went with its connection.
      else if (away) { away = false; void subscribe().then((next) => { stop = next; }, () => { away = true; }); }
    }, wait.checkMs);
    if (signal.aborted) cancel(); else signal.addEventListener("abort", cancel, { once: true });
    await finished;
    return attempt;
  } finally { clearTimeout(timer); clearInterval(check); signal.removeEventListener("abort", cancel); await stop().catch(() => undefined); }
}
