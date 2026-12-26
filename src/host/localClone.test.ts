import assert from "node:assert/strict";
import test from "node:test";
import { CloneFailure, followClone, type CloneAttempt } from "./localClone.js";

const WAIT = { listMs: 20, silentMs: 60, checkMs: 5 }, LONG = { ...WAIT, silentMs: 60_000 };
function server(applied = true) {
  let handler: (clones: never) => void = () => {}; const cancelled: string[] = [];
  return { cancelled, list: (...clones: ReadonlyArray<readonly [projectId: string, phase: string, startedAt: string]>) => handler(clones.map(([projectId, phase, startedAt]) => ({ projectId, phase, startedAt, stage: "receiving", percent: 1, error: phase === "failed" ? `failed ${startedAt}` : null })) as never),
    calls: { subscribeProjectClones: async (next: never) => { handler = next; return async () => {}; }, cancelProjectClone: async (id: string) => { cancelled.push(id); return { applied }; } } as never };
}
/** Resolves once the copy was begun, however busy the computer is. */
function started(attempt: CloneAttempt, first: () => void = () => {}) {
  let begun = () => {}; const at = new Promise<void>((resolve) => { begun = resolve; });
  return { begin: async () => { first(); setImmediate(begun); return attempt; }, at };
}
const P: CloneAttempt = { projectId: "p" };
const never = new AbortController().signal, port = () => true;
const failure = (work: Promise<unknown>) => work.then(() => assert.fail("It ended"), (cause: unknown) => { assert.ok(cause instanceof CloneFailure, String(cause)); return cause; });

test("A copy that the server puts into a project it has is followed there, and cancelled there", async () => {
  const { calls, list, cancelled } = server(), stop = new AbortController(), start = started({ projectId: "there" }, () => list(["there", "running", "2"], ["other", "failed", "1"]));
  const running = followClone(calls, undefined, start.begin, () => {}, stop.signal, port, LONG); await start.at;
  stop.abort(); assert.deepEqual(cancelled, ["there"]); list(["there", "done", "2"]);
  assert.deepEqual(await running, { projectId: "there", startedAt: "2" });
});

test("A new try is not told the failure of the one before, whenever the server repeats it", async () => {
  for (const early of [true, false]) {
    const { calls, list } = server(), start = started(P, () => list(["p", "failed", "1"]));
    const running = followClone(calls, { ...P, startedAt: "1" }, start.begin, () => {}, never, port, LONG);
    if (early) list(["p", "failed", "1"]);
    await start.at; list(["p", "running", "2"]); list(["p", "done", "2"]);
    assert.equal((await running).startedAt, "2");
  }
  const { calls, list } = server(), start = started(P), running = followClone(calls, undefined, start.begin, () => {}, never, port, LONG);
  await start.at; list(["p", "failed", "3"]);
  const cause = await failure(running); assert.deepEqual([cause.message, cause.attempt.startedAt], ["failed 3", "3"]);
});

test("A refused cancel and silence end the wait, and say that the copy may go on", async () => {
  const refused = server(false), stop = new AbortController(), first = started(P), one = followClone(refused.calls, undefined, first.begin, () => {}, stop.signal, port, LONG);
  await first.at; refused.list(["p", "running", "1"]); stop.abort(); assert.match((await failure(one)).message, /did not cancel it\. The copy may go on/);
  // A project that exists is no proof: only "done" is.
  const silent = server(), last = started(P), two = followClone(silent.calls, undefined, last.begin, () => {}, never, port, WAIT);
  await last.at; silent.list(["p", "running", "1"]); silent.list(); assert.match((await failure(two)).message, /no news.*may go on/);
});

test("Another copy that goes on is no news of this one", async () => {
  const { calls, list } = server(), start = started(P), running = failure(followClone(calls, undefined, start.begin, () => {}, never, port, WAIT)); await start.at;
  const other = setInterval(() => list(["p", "running", "1"], ["other", "running", "1"]), 5);
  try { assert.match((await running).message, /no news/); } finally { clearInterval(other); }
});

test("After a reconnect the copy is followed again", async () => {
  let connected = true, handlers: Array<(clones: never) => void> = [];
  const calls = { subscribeProjectClones: async (next: never) => { handlers.push(next); return async () => {}; }, cancelProjectClone: async () => ({ applied: true }) } as never;
  const start = started(P), running = followClone(calls, undefined, start.begin, () => {}, never, () => connected, LONG); await start.at;
  connected = false; await new Promise((resolve) => setTimeout(resolve, 20)); connected = true;
  while (handlers.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
  handlers[1]!([{ projectId: "p", phase: "done", startedAt: "1" }] as never); assert.equal((await running).startedAt, "1");
});
