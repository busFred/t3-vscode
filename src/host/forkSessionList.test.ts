import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { viewsHarness } from "./testing/fakeTransport.js";
import { v2Now } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { forkSessionFields } from "./forkSessionList.js";

const request = (kind: "user_input" | "command", minute: number, extra: object = {}) => ({ id: RuntimeRequestId.make(`ask-${minute}`), kind, createdAt: DateTime.makeUnsafe(Date.UTC(2026, 9, 6, 12, minute)), ...extra }) as unknown as NonNullable<OrchestrationV2ThreadShell["pendingRuntimeRequest"]>;

test("Sections and requests reach the list only while fork features are on, and the setting acts at once", async (t) => {
  let enabled = false;
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => enabled }); t.after(() => host.dispose());
  client.shell = { ...client.shell, snapshotSequence: 10, threads: client.shell.threads.map(thread => ({ ...thread,
    tags: thread.id === "first" ? ["work", "section:app"] : thread.id === "second" ? ["section:old/Gone", "section:app/Testing"] : [],
    ...(thread.id === "third" ? { pendingRuntimeRequest: request("user_input", 5) } : {}) })) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  const fields = () => ["first", "second", "third"].map(id => { const { tags, section, request } = host.snapshot().threads.find(thread => thread.id === id)!; return { tags, section, request }; });
  const off = [{ tags: ["work", "section:app"], section: undefined, request: undefined }, { tags: ["section:old/Gone", "section:app/Testing"], section: undefined, request: undefined }, { tags: [], section: undefined, request: undefined }];
  assert.deepEqual(fields(), off);
  enabled = true; host.refreshAppearance();
  assert.deepEqual(fields(), [{ tags: ["work"], section: { key: "app" }, request: undefined }, { tags: [], section: { key: "app", name: "Testing" }, request: undefined }, { tags: [], section: undefined, request: { kind: "input", since: "2026-10-06T12:05:00.000Z" } }]);
  assert.strictEqual(host.snapshot().threads, host.snapshot().threads, "An unchanged list is not built again");
  await host.threadAction("second", "leave-section");
  assert.deepEqual(fields()[1], { tags: [], section: undefined, request: undefined });
  assert.deepEqual(client.commands.filter(command => command.type === "thread.tag.set").map(command => command.type === "thread.tag.set" && [command.threadId, command.tag, command.tagged]), [["second", "section:old/Gone", false], ["second", "section:app/Testing", false]]);
  enabled = false; host.refreshAppearance();
  assert.deepEqual(fields()[0], off[0]);
});

test("A session waits for its side chats, subagents and delegated tasks, and a question the agent works beside is marked", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  const base = client.shell.threads[0]!, environment = EnvironmentId.make("local");
  const make = (id: string, extra: object = {}): OrchestrationV2ThreadShell => ({ ...base, id: ThreadId.make(id), status: "idle", activityRunStatus: null, pendingRuntimeRequest: null, ...extra });
  const under = (parent: string, extra: object) => ({ lineage: { ...base.lineage, parentThreadId: ThreadId.make(parent), ...extra } });
  const running = { status: "running", activityRunStatus: "running", activityRunStartedAt: v2Now };
  const threads = [
    make("main"), make("side", { ...under("main", { sideChat: true }), pendingRuntimeRequest: request("user_input", 9) }),
    make("lead"), make("agent", { ...under("lead", { relationshipToParent: "subagent" }), ...running }), make("deep", { ...under("agent", { relationshipToParent: "subagent" }), ...running, pendingRuntimeRequest: request("command", 7) }),
    make("delegator"), make("task", { ...running, delegatedFrom: { title: "Delegator", threadId: ThreadId.make("delegator"), environmentId: environment }, pendingRuntimeRequest: request("command", 8) }),
    make("beside", { ...running, pendingRuntimeRequest: request("user_input", 3, { blocking: false }) }), make("stands", { pendingRuntimeRequest: request("user_input", 4, { blocking: false }) }), make("quiet"),
  ];
  const fields = forkSessionFields(threads, environment);
  const at = (minute: number) => `2026-10-06T12:0${minute}:00.000Z`;
  assert.deepEqual(Object.fromEntries(threads.map(thread => [thread.id, fields(thread).request])), {
    main: { kind: "input", since: at(9) }, side: { kind: "input", since: at(9) },
    lead: { kind: "approval", since: at(7) }, agent: { kind: "approval", since: at(7) }, deep: { kind: "approval", since: at(7) },
    delegator: { kind: "approval", since: at(8) }, task: { kind: "approval", since: at(8) },
    beside: { kind: "input", since: at(3), beside: true }, stands: { kind: "input", since: at(4) }, quiet: undefined,
  });
});
