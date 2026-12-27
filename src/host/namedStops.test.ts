import test from "node:test";
import assert from "node:assert/strict";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { OrchestrationV2ThreadProjection, OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { viewsHarness } from "./testing/fakeTransport.js";

const NEW = /Something new started/, encode = Schema.encodeSync(OrchestrationV2ThreadShell), decode = Schema.decodeUnknownSync(OrchestrationV2ThreadShell), at = "2026-01-01T00:00:00.000Z", time = DateTime.makeUnsafe(at);
const subagent = (fields: object = {}) => ({ id: "agent", threadId: "first", runId: "parent-run", parentNodeId: "node", origin: "app_owned", createdBy: "agent", driver: "codex", providerInstanceId: "codex", providerThreadId: null, childThreadId: "second", nativeTaskRef: null, prompt: "Look", title: null, model: null, status: "running", result: null, startedAt: time, completedAt: null, updatedAt: time, ...fields });
type World = Record<string, object | undefined>;
/** Two clicks, with `between` on the way: what was sent, or why nothing was. */
async function setup(t: { after: (done: () => unknown) => void }, options: { oneClick?: boolean; fork?: boolean } = {}) {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => options.fork !== false }); t.after(() => host.dispose());
  const everywhere = options.oneClick ? { "client.stopNeedsSecondClick": { value: false, updatedAt: at } } : {};
  client.config = { ...client.config, settings: { ...client.config.settings, everywhere }, environment: { ...client.config.environment, serverVersion: "0.1.18-rev.1" } } as unknown as typeof client.config;
  const base = client.shell.threads.map(thread => encode(thread)), blank = base.find(({ id }) => id === "second")!; let sequence = 100;
  /** The conversations that work now; every other rests. An unknown one is added. */
  const show = (world: World) => {
    const ids = new Set([...base.map(({ id }) => id as string), ...Object.keys(world)]);
    client.shell = { ...client.shell, snapshotSequence: ++sequence, threads: [...ids].map(id => decode({ ...(base.find(thread => thread.id === id) ?? { ...blank, id }), ...world[id] })) };
    client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  };
  const projection = async (id: string, fields: object) => {
    const next = Schema.decodeUnknownSync(OrchestrationV2ThreadProjection)({ ...Schema.encodeSync(OrchestrationV2ThreadProjection)(await client.getThreadProjection(id)), ...fields });
    client.threadHandlers.get(id)?.({ kind: "snapshot", snapshotSequence: ++sequence, projection: next }); return next;
  };
  const stops = () => client.commands.filter(({ type }) => /stop|cancel/.test(type)).map(command => `${command.type} ${(command as { threadId: string }).threadId}`);
  const under = (parent: string, fields: object = {}) => ({ lineage: { ...blank.lineage, parentThreadId: parent, relationshipToParent: "subagent" }, status: "running", activeRunId: `run-${parent}`, ...fields });
  return { host, client, show, projection, stops, under };
}
const run = (id: string, message: string, status = "running") => ({ id, threadId: "first", ordinal: 1, status, createdAt: at, updatedAt: at, requestedAt: at, startedAt: at, completedAt: null, userMessageId: message, providerInstanceId: "codex", modelSelection: { instanceId: "codex", model: "gpt-5.5" }, rootNodeId: null, activeAttemptId: null, checkpointId: null, contextHandoffId: null, providerThreadId: null, providerTurnId: null });

test("A stop without a name is refused where a second click is asked for, and only there", async (t) => {
  const asks = await setup(t); await asks.host.selectThread("first"); await asks.projection("first", { subagents: [subagent()] });
  await assert.rejects(asks.host.interrupt("first", false, null), /two clicks/); await assert.rejects(asks.host.interrupt("first", true, null), /two clicks/);
  await assert.rejects(asks.host.stopSubagent("first", "agent", null), /two clicks/); assert.deepEqual(asks.stops(), []);
  for (const options of [{ oneClick: true }, { fork: false }]) {
    const one = await setup(t, options); await one.host.interrupt("first", true, null); assert.deepEqual(one.stops(), ["thread.stop first"]);
  }
});

test("A name counts once, for what it was given for, and not for long", async (t) => {
  const { host, stops } = await setup(t), now = Date.now;
  const name = await host.nameStop("first", {}); await assert.rejects(host.interrupt("second", false, name), /two clicks/); await assert.rejects(host.interrupt("first", false, name), /two clicks/);
  await assert.rejects(host.interrupt("first", true, await host.nameStop("first", {})), /two clicks/);
  const used = await host.nameStop("first", {}); await host.interrupt("first", false, used); await assert.rejects(host.interrupt("first", false, used), /two clicks/); assert.equal(stops().length, 1);
  const old = await host.nameStop("first", {}); t.after(() => { Date.now = now; }); Date.now = () => now() + 31_000; await assert.rejects(host.interrupt("first", false, old), /two clicks/);
});

test("The second click ends nothing when anything began since the first, wherever it is", async (t) => {
  const { host, show, stops, under } = await setup(t), command = (taskId: string) => ({ taskId, kind: "command", description: "npm test" });
  const many = Array.from({ length: 25 }, (_, index) => command(`task-${index}`)), own = { status: "running", activeRunId: "one" };
  const stop = async (everything: boolean, before: World, after: World) => { show(before); const name = await host.nameStop("first", { everything }); show(after); const count = stops().length; try { await host.interrupt("first", everything, name); return stops().slice(count).join(); } catch (cause) { assert.match(String(cause), NEW); assert.equal(stops().length, count); return "refused"; } };
  const cases: Array<[string, World, World]> = [
    ["the next turn", { first: own }, { first: { ...own, activeRunId: "two" } }],
    ["a task beyond those listed", { first: { pendingBackgroundTasks: many } }, { first: { pendingBackgroundTasks: [...many, command("another")] } }],
    ["a helper", { first: own }, { first: own, second: under("first") }],
    ["a helper's next turn", { second: under("first") }, { second: under("first", { activeRunId: "next" }) }],
    ["a helper's task", { second: under("first") }, { second: under("first", { pendingBackgroundTasks: [command("own")] }) }],
    ["a helper of a helper", { second: under("first") }, { second: under("first"), deep: under("second") }],
    ["a helper that says itself who asked for it, with another tag and in another project", {}, { far: { status: "running", activeRunId: "far-run", tags: ["hidden"], projectId: "elsewhere", delegatedFrom: { environmentId: "local", environmentLabel: "This", threadId: "first", title: "First", taskId: "task" } } }],
  ];
  for (const [what, before, after] of cases) {
    assert.equal(await stop(true, before, after), "refused", what);
    assert.equal(await stop(true, after, before), what.includes("turn") ? "refused" : "thread.stop first", `${what}: what ended is no reason`);
    assert.equal(await stop(true, after, after), "thread.stop first", `${what}: the same`);
  }
  // A turn that ends and waits for its tasks is still the same work; one that comes back by itself is not.
  const waits = { second: under("first", { activeRunId: null, latestRunId: "one", status: "waiting" }) };
  assert.equal(await stop(true, { second: under("first", { activeRunId: "one", latestRunId: "one" }) }, waits), "thread.stop first"); assert.equal(await stop(true, { second: under("first", { activeRunId: null, latestRunId: "one", status: "completed" }) }, waits), "refused");
  // The agent's own turn leaves the helpers, so they do not count.
  assert.equal(await stop(false, { first: own }, { first: own, second: under("first") }), "thread.stop first"); assert.equal(await stop(false, { first: own }, { first: { ...own, activeRunId: "two" } }), "refused");
  assert.equal(await stop(true, { first: own }, { first: own, second: { ...under("first"), lineage: { ...under("first").lineage, sideChat: true } } }), "thread.stop first", "A side chat is none of it");
});

test("A message that got its run is the same work, and a message sent since is not", async (t) => {
  const { host, client, show, projection, stops } = await setup(t); await host.selectThread("first");
  const last = () => (client.commands.findLast(({ type }) => type === "message.dispatch") as unknown as { messageId: string }).messageId;
  const early = await host.nameStop("first", {}); await host.sendMessage("one", "first"); await assert.rejects(host.interrupt("first", false, early), NEW); assert.deepEqual(stops(), []);
  const name = await host.nameStop("first", {}), message = last();
  // The list knows the run first; only the conversation says whose it is.
  const known = await projection("first", {}); client.getThreadProjection = async () => ({ ...known, runs: [run("got", message)] }) as never;
  show({ first: { status: "running", activeRunId: "got" } }); await host.interrupt("first", false, name); assert.deepEqual(stops(), ["thread.stop first"]);
  // The same for the helpers' Stop, which also counts that the conversation works at all.
  show({}); host["acceptedMessages"].clear(); await host.sendMessage("two", "first"); const all = await host.nameStop("first", { everything: true }), second = last(); client.getThreadProjection = async () => ({ ...known, runs: [run("next", second)] }) as never;
  show({ first: { status: "running", activityRunStatus: "running", activeRunId: "next", latestRunId: "next" } }); await host.interrupt("first", true, all); assert.equal(stops().length, 2);
  const again = await host.nameStop("first", {}); client.getThreadProjection = async () => ({ ...known, runs: [run("other", "someone-else")] }) as never;
  show({ first: { status: "running", activeRunId: "other" } }); await assert.rejects(host.interrupt("first", false, again), NEW); assert.equal(stops().length, 2);
});

test("A helper's Stop looks again before each of its commands", async (t) => {
  const { host, client, show, projection, stops, under } = await setup(t); await host.selectThread("first");
  const agent = (fields: object) => projection("first", { subagents: [subagent(fields)] }), scope = { subagentId: "agent" };
  show({ second: under("first") }); await agent({}); await host.stopSubagent("first", "agent", await host.nameStop("first", scope)); assert.deepEqual(stops().splice(0), ["subagent.stop first", "thread.stop second"]);
  for (const [what, begin] of [["the same helper, asked again", () => agent({ runId: "later" })], ["its next turn", async () => show({ second: under("first", { activeRunId: "next" }) })], ["a helper of its own", async () => show({ second: under("first"), deep: under("second") })]] as const) {
    show({ second: under("first") }); await agent({}); const name = await host.nameStop("first", scope), count = stops().length; await begin();
    await assert.rejects(host.stopSubagent("first", "agent", name), NEW, what); assert.equal(stops().length, count, what);
  }
  show({ second: under("first") }); await agent({}); const name = await host.nameStop("first", scope), count = stops().length, dispatch = client.dispatch.bind(client);
  client.dispatch = async (command: never) => { await dispatch(command); if ((command as { type: string }).type === "subagent.stop") { await agent({ status: "cancelled", completedAt: time }); show({ second: under("first", { activeRunId: "next" }) }); } };
  await assert.rejects(host.stopSubagent("first", "agent", name), NEW); assert.deepEqual(stops().slice(count), ["subagent.stop first"]);
  // On another machine, where only the parent's own record names it.
  client.dispatch = dispatch; show({}); await agent({}); const far = await host.nameStop("first", { everything: true });
  await agent({ id: "far", childThreadId: null, remoteChild: { environmentId: "studio", threadId: "away", label: "Studio" } }); await assert.rejects(host.interrupt("first", true, far), NEW);
});
