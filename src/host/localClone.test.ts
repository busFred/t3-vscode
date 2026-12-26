import assert from "node:assert/strict";
import test from "node:test";
import { CloneFailure, followClone, type CloneAttempt } from "./localClone.js";

const WAIT = { listMs: 20, trackMs: 60, awayMs: 60, checkMs: 5 };
function server(applied = true) {
  let handler: (clones: never) => void = () => {}; const cancelled: string[] = [];
  return { cancelled, list: (...clones: ReadonlyArray<readonly [projectId: string, phase: string, startedAt: string]>) => handler(clones.map(([projectId, phase, startedAt]) => ({ projectId, phase, startedAt, stage: "receiving", percent: 1, error: phase === "failed" ? `failed ${startedAt}` : null })) as never),
    calls: { subscribeProjectClones: async (next: never) => { handler = next; return async () => {}; }, cancelProjectClone: async (id: string) => { cancelled.push(id); return { applied }; } } as never };
}
const never = new AbortController().signal, port = { exists: () => false, connected: () => true };
const failure = (work: Promise<unknown>) => work.then(() => assert.fail("It ended"), (cause: unknown) => { assert.ok(cause instanceof CloneFailure, String(cause)); return cause; });

test("A copy that the server puts into a project it has is followed there, and cancelled there", async () => {
  const { calls, list, cancelled } = server(), stop = new AbortController(), begin = async (): Promise<CloneAttempt> => { list(["there", "running", "2"], ["other", "failed", "1"]); return { projectId: "there", created: false }; };
  const running = followClone(calls, undefined, begin, () => {}, stop.signal, port, WAIT); await new Promise((resolve) => setTimeout(resolve, 30));
  stop.abort(); assert.deepEqual(cancelled, ["there"]); list(["there", "done", "2"]);
  assert.deepEqual(await running, { projectId: "there", created: false, startedAt: "2" });
});

test("A new try is not told the failure of the one before, whenever the server repeats it", async () => {
  for (const early of [true, false]) {
    const { calls, list } = server(), previous = { projectId: "p", created: true, startedAt: "1" };
    const running = followClone(calls, previous, async () => { list(["p", "failed", "1"]); return { projectId: "p", created: true }; }, () => {}, never, port, WAIT);
    if (early) list(["p", "failed", "1"]);
    await new Promise((resolve) => setTimeout(resolve, 30)); list(["p", "running", "2"]); list(["p", "done", "2"]);
    assert.equal((await running).startedAt, "2");
  }
  const { calls, list } = server(), running = followClone(calls, undefined, async () => ({ projectId: "p", created: true }), () => {}, never, port, WAIT);
  await new Promise((resolve) => setTimeout(resolve, 30)); list(["p", "failed", "3"]);
  const cause = await failure(running); assert.deepEqual([cause.message, cause.ended, cause.attempt.startedAt], ["failed 3", true, "3"]);
});

test("A refused cancel, a lost connection and a server that forgot the copy all end the wait", async () => {
  const refused = server(false), stop = new AbortController(), one = followClone(refused.calls, undefined, async () => ({ projectId: "p", created: true }), () => {}, stop.signal, port, { ...WAIT, trackMs: 10_000 });
  await new Promise((resolve) => setTimeout(resolve, 30)); refused.list(["p", "running", "1"]); stop.abort(); assert.match((await failure(one)).message, /no longer runs/);
  assert.match((await failure(followClone(server().calls, undefined, async () => ({ projectId: "p", created: true }), () => {}, never, port, WAIT))).message, /does not report/);
  const away = await failure(followClone(server().calls, undefined, async () => ({ projectId: "p", created: true }), () => {}, never, { ...port, connected: () => false }, WAIT)); assert.match(away.message, /connection/); assert.equal(away.ended, false);
  const restarted = server(), four = followClone(restarted.calls, undefined, async () => ({ projectId: "p", created: true }), () => {}, never, port, WAIT);
  await new Promise((resolve) => setTimeout(resolve, 30)); restarted.list(["p", "running", "1"]); restarted.list(); assert.match((await failure(four)).message, /no longer reports/);
});
