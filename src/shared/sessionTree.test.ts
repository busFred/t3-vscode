import test from "node:test";
import assert from "node:assert/strict";
import { holdsThread, nextActiveSession, sessionInbox, sessionTree, sessionShelves, statusIsWorking, stopTarget, subagentStatus, threadIsWorking, threadIsWaiting, waitingSummary, withSubagentWorkingState } from "./sessionTree.js";
import type { ThreadSummary, WireTurnItem } from "./bridge.js";

const thread = (id: string, fields: Partial<ThreadSummary> = {}): ThreadSummary => ({ id, projectId: "project", title: id, status: "idle", modelSelection: { instanceId: "codex", model: "test" }, runtimeMode: "auto", interactionMode: "default", updatedAt: "2026-10-06T00:00:00Z", archived: false, pinned: false, activeRunId: null, ...fields });
const child = (id: string, parentThreadId: string, fields: Partial<ThreadSummary> = {}) => thread(id, { parentThreadId, relationshipToParent: "subagent", ...fields });
const ids = (nodes: ReturnType<typeof sessionTree>): unknown => nodes.map((node) => [node.thread.id, ids(node.children)]);

test("Sessions nest subagents beneath parents while ordinary forks remain roots and orphan subagents stay out of the main list", () => {
  const threads = [thread("main"), child("child", "main"), child("grandchild", "child", { settled: true }), thread("other"), thread("fork", { relationshipToParent: "fork", parentThreadId: "main" }), child("orphan", "missing")];
  assert.deepEqual(ids(sessionTree(threads)), [["main", [["child", [["grandchild", []]]]]], ["other", []], ["fork", []]]);
  assert.deepEqual(ids(sessionTree(threads, [threads[2]!])), [["main", [["child", [["grandchild", []]]]]]]);
});

test("Missing, cyclic, self and cross-project subagent lineage never becomes a root or hides an ordinary conversation", () => {
  const threads = [thread("parent"), child("first", "second"), child("second", "first"), child("outside", "parent", { projectId: "other" }), child("self", "self"), child("orphan", "missing")];
  assert.deepEqual(ids(sessionTree(threads)), [["parent", []]]);
});

test("Shelves count ordinary roots by their own state, with active/settled/archived children beneath the same parent", () => {
  for (const state of [{}, { settled: true }, { archived: true, settled: true }]) {
    const threads = [thread("parent", state), child("active", "parent"), child("settled", "parent", { settled: true }), child("archived", "parent", { archived: true }), child("grandchild", "settled", { settled: true })];
    const shelves = sessionShelves(threads);
    const shelf = state.archived ? "archived" : state.settled ? "settled" : "active";
    assert.deepEqual(ids(shelves[shelf]), [["parent", [["active", []], ["settled", [["grandchild", []]]], ["archived", []]]]]);
    assert.equal(shelves.active.length + shelves.settled.length + shelves.archived.length, 1, "Children never contribute to shelf counts or duplicate the parent");
  }
});

test("A child search match retains its ancestors in the ordinary root's own shelf, never the child's shelf", () => {
  const threads = [thread("parent"), child("settled", "parent", { settled: true }), child("grandchild", "settled", { archived: true }), thread("other", { settled: true })];
  const shelves = sessionShelves(threads, [threads[2]!]);
  assert.deepEqual(ids(shelves.active), [["parent", [["settled", [["grandchild", []]]]]]]);
  assert.deepEqual(shelves.settled, []); assert.deepEqual(shelves.archived, []);
  const archivedParent = threads.map(t => t.id === "parent" ? { ...t, archived: true } : t);
  assert.deepEqual(ids(sessionShelves(archivedParent, [threads[1]!]).archived), [["parent", [["settled", []]]]]);
});

test("Ordinary forks of subagents remain independent conversations", () => {
  const threads = [thread("parent"), child("agent", "parent"), thread("fork", { parentThreadId: "agent", relationshipToParent: "fork", settled: true })];
  const shelves = sessionShelves(threads);
  assert.deepEqual(ids(shelves.active), [["parent", [["agent", []]]]]);
  assert.deepEqual(ids(shelves.settled), [["fork", []]]);
});

test("Subagent hover status follows current child activity and input requests ahead of a settled parent result", () => {
  const item = { type: "subagent", status: "completed" } as Extract<WireTurnItem, { type: "subagent" }>;
  assert.equal(subagentStatus(item, thread("child", { activityRunStatus: "running" })), "running");
  assert.equal(subagentStatus(item, thread("child", { pendingRuntimeRequest: { id: "request", kind: "user_input", createdAt: "2026-10-06T00:00:00Z" } })), "input");
  assert.equal(subagentStatus(item), "completed");
});

test("A subagent whose parent drives the run reads as working in the sidebar, not just in its card", () => {
  const running = { status: "idle", activityRunStatus: "running" } as const;
  // The child's own status lags the parent-driven run, which is why the sidebar showed no badge.
  assert.equal(threadIsWorking(running), true);
  assert.equal(subagentStatus({ type: "subagent", status: "completed" } as never, thread("child", running)), "running");
  for (const status of ["preparing", "running", "starting", "waiting"]) {
    assert.equal(threadIsWorking({ status, activityRunStatus: null }), true, `${status} must read as working`);
    assert.equal(threadIsWorking({ status: "idle", activityRunStatus: status }), true, `activity ${status} must read as working`);
  }
  for (const idle of ["idle", "completed", "failed", "cancelled"]) {
    assert.equal(threadIsWorking({ status: idle, activityRunStatus: null }), false, `${idle} must not read as working`);
    assert.equal(threadIsWorking({ status: idle, activityRunStatus: idle }), false, `activity ${idle} must not read as working`);
  }
});

test("The sidebar and the subagent card call the same statuses working", () => {
  // The card treated in_progress and pending as running while the sidebar did not, so a subagent in
  // either state showed Running in its card and no badge in the list — the bug this release closes.
  for (const status of ["preparing", "running", "starting", "waiting", "in_progress", "pending"]) {
    assert.equal(statusIsWorking(status), true, `${status} must read as working`);
    assert.equal(threadIsWorking({ status: "idle", activityRunStatus: status }), true, `activity ${status} must read as working`);
  }
  for (const done of ["idle", "completed", "failed", "error", "cancelled"]) assert.equal(statusIsWorking(done), false, `${done} must not read as working`);
});

test("A parent whose own run already completed reads as calmly Waiting (not Working) while a delegated subagent runs", () => {
  // withSubagentWorkingState's descendant scan is now a Waiting signal, not a Working one:
  // the parent's own run is done, so the spinner-style "Working" badge no longer applies to it.
  const threads = [thread("parent", { status: "completed", activityRunStatus: null }), child("agent", "parent", { status: "idle", activityRunStatus: "running", workingStartedAt: "2026-10-06T00:05:00Z" })];
  const [parent, agent] = withSubagentWorkingState(threads);
  assert.equal(threadIsWorking(parent!), false, "the parent's own run is done, so it must not read as actively Working");
  assert.equal(threadIsWaiting(parent!), true, "the parent must still read as Waiting while its subagent runs");
  assert.equal(parent!.waitingOnSubagents, true);
  assert.equal(parent!.workingStartedAt, "2026-10-06T00:05:00Z", "elapsed timer should use the subagent's start, not reset");
  assert.equal(agent!.waitingOnSubagents, undefined, "the subagent itself is working on its own, not waiting on anything");
  assert.equal(threadIsWorking(agent!), true);
});

test("A steer run completing while the delegated subagent is still running leaves the parent Waiting, not Working", () => {
  // The steer message's own run finished, which used to overwrite activityRunStatus even though
  // the run that spawned the subagent was still logically open.
  const threads = [thread("parent", { status: "idle", activityRunStatus: "completed" }), child("agent", "parent", { status: "running", activityRunStatus: null })];
  const [parent] = withSubagentWorkingState(threads);
  assert.equal(threadIsWorking(parent!), false);
  assert.equal(threadIsWaiting(parent!), true);
});

test("Once every subagent finishes, the parent stops reading as working or waiting", () => {
  const threads = [thread("parent", { status: "completed", activityRunStatus: null }), child("agent", "parent", { status: "completed", activityRunStatus: null })];
  const [parent, agent] = withSubagentWorkingState(threads);
  assert.equal(threadIsWorking(parent!), false);
  assert.equal(threadIsWaiting(parent!), false);
  assert.equal(parent!.waitingOnSubagents, undefined);
  assert.equal(threadIsWorking(agent!), false);
  assert.equal(threadIsWaiting(agent!), false);
});

test("Waiting state climbs through grandchildren but ignores archived or settled descendants", () => {
  const threads = [
    thread("parent", { status: "completed" }),
    child("agent", "parent", { status: "completed" }),
    child("grandchild", "agent", { status: "running" }),
    child("archivedAgent", "parent", { status: "running", archived: true }),
    child("settledAgent", "parent", { status: "running", settled: true }),
  ];
  const [parent, agent] = withSubagentWorkingState(threads);
  assert.equal(threadIsWaiting(parent!), true, "a working grandchild must bubble up through an idle child as Waiting");
  assert.equal(threadIsWaiting(agent!), true, "the idle child between parent and the working grandchild must also read as Waiting");
  assert.equal(threadIsWorking(parent!), false);
  assert.equal(threadIsWorking(agent!), false);
});

test("A self-referencing subagent lineage cannot make withSubagentWorkingState loop forever", () => {
  const threads = [thread("parent", { status: "completed" }), child("loop", "loop", { status: "running" })];
  assert.doesNotThrow(() => withSubagentWorkingState(threads));
  const [parent] = withSubagentWorkingState(threads);
  assert.equal(threadIsWorking(parent!), false, "the unrelated self-referencing thread must not bleed into the parent's state");
  assert.equal(threadIsWaiting(parent!), false, "the unrelated self-referencing thread must not bleed into the parent's state");
});

test("threadIsWaiting precedence: a thread's own active run always outranks any background roster", () => {
  const working = { status: "running", activityRunStatus: null, backgroundWork: { subagents: 1, monitors: 0, tasks: 0, commands: 0, holdsCompletion: true, startedAt: null } };
  assert.equal(threadIsWorking(working), true);
  assert.equal(threadIsWaiting(working), false, "an active own run must read as Working, never Waiting, regardless of the roster");
});

test("threadIsWaiting reads the server's background roster directly: subagent/monitor/background_task hold, command does not", () => {
  const idle = { status: "idle", activityRunStatus: null } as const;
  const rosterOf = (kind: "subagent" | "monitor" | "background_task" | "command") => ({ ...idle, backgroundWork: { subagents: kind === "subagent" ? 1 : 0, monitors: kind === "monitor" ? 1 : 0, tasks: kind === "background_task" ? 1 : 0, commands: kind === "command" ? 1 : 0, holdsCompletion: kind !== "command", startedAt: null } });
  assert.equal(threadIsWaiting(rosterOf("subagent")), true);
  assert.equal(threadIsWaiting(rosterOf("monitor")), true);
  assert.equal(threadIsWaiting(rosterOf("background_task")), true);
  assert.equal(threadIsWaiting(rosterOf("command")), false, "a dev server left running by the agent must not hold the thread as Waiting");
});

test("threadIsWaiting leaves archived and settled threads to their own label, even with a stale roster", () => {
  const roster = { status: "idle", activityRunStatus: null, backgroundWork: { subagents: 1, monitors: 0, tasks: 0, commands: 0, holdsCompletion: true, startedAt: null } } as const;
  assert.equal(threadIsWaiting(roster), true);
  assert.equal(threadIsWaiting({ ...roster, archived: true }), false);
  assert.equal(threadIsWaiting({ ...roster, settled: true }), false);
});

test("waitingSummary describes the roster's work, or falls back to a generic label without one", () => {
  assert.equal(waitingSummary({ backgroundWork: { subagents: 2, monitors: 0, tasks: 0, commands: 0, holdsCompletion: true, startedAt: null } }), "2 subagents running");
  assert.equal(waitingSummary({ backgroundWork: { subagents: 1, monitors: 1, tasks: 0, commands: 0, holdsCompletion: true, startedAt: null } }), "1 subagent, 1 monitor running");
  assert.equal(waitingSummary({}), "Waiting on subagents");
  // Commands were counted by the roster but never named, so a thread held only by a background
  // command read as "Waiting on subagents".
  assert.equal(waitingSummary({ backgroundWork: { subagents: 0, monitors: 0, tasks: 0, commands: 2, holdsCompletion: true, startedAt: null } }), "2 commands running");
  assert.equal(waitingSummary({ backgroundWork: { subagents: 1, monitors: 0, tasks: 1, commands: 1, holdsCompletion: true, startedAt: null } }), "1 subagent, 1 command, 1 task running");
});

test("Session sorting uses last activity, natural titles, pinned precedence and sibling-only ordering", () => {
  const threads = [thread("z", { title: "Task 10", lastActiveAt: "2026-10-01T00:00:00Z" }), thread("a", { title: "Task 2", lastActiveAt: "2026-10-08T00:00:00Z" }), child("child", "z", { title: "AAA", lastActiveAt: "2026-10-09T00:00:00Z" }), thread("pin", { pinned: true, title: "ZZZ" })];
  const roots = (order: Parameters<typeof sessionTree>[2]) => sessionTree(threads, threads, order).map(node => node.thread.id);
  assert.deepEqual(roots("date-desc"), ["pin", "a", "z"]);
  assert.deepEqual(roots("date-asc"), ["pin", "z", "a"]);
  assert.deepEqual(roots("title-asc"), ["pin", "a", "z"]);
  assert.deepEqual(roots("title-desc"), ["pin", "z", "a"]);
  assert.deepEqual(sessionTree(threads, threads, "title-asc")[2]!.children.map(node => node.thread.id), ["child"]);
  const invalid = thread("invalid", { lastActiveAt: "bad", updatedAt: "bad" });
  for (const order of ["date-asc", "date-desc"] as const) assert.equal(sessionTree([...threads, invalid], [...threads, invalid], order).at(-1)!.thread.id, "invalid");
});

test("A failed thread whose background work is still held reads as Failed, not Waiting", () => {
  const held = thread("held", { status: "completed", activityRunStatus: null, backgroundWork: { holdsCompletion: true, subagents: 1 } as never });
  assert.equal(threadIsWaiting(held), true);
  assert.equal(threadIsWaiting({ ...held, unseen: "failed" }), false);
});

test("A side chat left active when its parent was archived is its own active row, loaded parent or not", () => {
  const side = (fields: Partial<ThreadSummary> = {}) => thread("side", { parentThreadId: "parent", relationshipToParent: "side-chat", ...fields });
  assert.deepEqual(ids(sessionTree([side({ parentThreadId: null })])), [["side", []]], "parent not loaded");
  const shelves = sessionShelves([thread("parent", { archived: true, settled: true }), side()]);
  assert.deepEqual(ids(shelves.active), [["side", []]]);
  assert.deepEqual(ids(shelves.archived), [["parent", []]]);
  // An archived side chat still follows its archived parent.
  assert.deepEqual(ids(sessionShelves([thread("parent", { archived: true, settled: true }), side({ archived: true })]).archived), [["parent", [["side", []]]]]);
});

test("Searching for a stranded side chat keeps no empty archived parent row", () => {
  const side = thread("side", { title: "needle", parentThreadId: "parent", relationshipToParent: "side-chat" });
  const parent = thread("parent", { archived: true, settled: true });
  const shelves = sessionShelves([parent, side], [side]);
  assert.deepEqual(ids(shelves.active), [["side", []]]);
  assert.deepEqual(ids(shelves.archived), []);
});

test("An archived side chat without its parent stays out of the list; side chats follow their parent's tag filter", async () => {
  const { filterThreadListTags } = await import("./threadListTags.js");
  assert.deepEqual(ids(sessionTree([thread("side", { relationshipToParent: "side-chat", archived: true, settled: true })])), []);
  const parent = thread("parent", { tags: ["work"] }), side = thread("side", { parentThreadId: "parent", relationshipToParent: "side-chat", tags: ["other"] });
  assert.deepEqual(filterThreadListTags([parent, side], ["work"]).map(entry => entry.id), ["parent", "side"]);
  assert.deepEqual(filterThreadListTags([parent, side], ["other"]).map(entry => entry.id), []);
});

test("A side chat left active under an archived parent uses its own tags, as it stands alone", async () => {
  const { filterThreadListTags } = await import("./threadListTags.js");
  const parent = thread("parent", { archived: true, settled: true, tags: ["old"] });
  const side = thread("side", { parentThreadId: "parent", relationshipToParent: "side-chat", tags: ["work"] });
  assert.deepEqual(filterThreadListTags([parent, side], ["work"]).map(entry => entry.id), ["side"]);
  assert.deepEqual(filterThreadListTags([parent, side], ["old"]).map(entry => entry.id), ["parent"]);
});

test("Send-and-next follows the active list order, skips settled, snoozed, archived and tag-hidden sessions and stops at the end", () => {
  const at = (minute: number) => `2026-10-06T00:${String(minute).padStart(2, "0")}:00Z`;
  const threads = [thread("newest", { lastActiveAt: at(50) }), thread("pinned", { pinned: true, lastActiveAt: at(1) }), thread("settled", { settled: true, lastActiveAt: at(45) }), thread("snoozed", { snoozedUntil: "2026-10-07T00:00:00Z", lastActiveAt: at(44) }),
    thread("archived", { archived: true, lastActiveAt: at(43) }), thread("hidden", { hiddenByTag: true, lastActiveAt: at(42) }), thread("middle", { lastActiveAt: at(30) }), child("subagent", "middle", { lastActiveAt: at(40) }), thread("oldest", { lastActiveAt: at(10) })];
  assert.equal(nextActiveSession(threads, "pinned"), "newest");
  assert.equal(nextActiveSession(threads, "newest"), "middle");
  assert.equal(nextActiveSession(threads, "middle"), "oldest");
  assert.equal(nextActiveSession(threads, "oldest"), null);
  assert.equal(nextActiveSession(threads, "oldest", "date-asc"), "middle");
  for (const outside of ["settled", "snoozed", "archived", "hidden", "subagent", "missing"]) assert.equal(nextActiveSession(threads, outside), undefined, outside);
});

test("Fork sections list members under one owner, prefer its machine then the oldest, and never lose or double a thread", () => {
  const owner = (id: string, year: number, fields: Partial<ThreadSummary> = {}) => thread(id, { section: { key: "app" }, createdAt: `${year}-01-01T00:00:00Z`, environmentId: "laptop", ...fields });
  const member = (id: string, name: string, fields: Partial<ThreadSummary> = {}) => thread(id, { section: { key: "app", name }, environmentId: "laptop", ...fields });
  const threads = [owner("newer", 2026), owner("older", 2025), owner("oldest", 2024, { environmentId: "desktop" }), member("write", "Writing"), member("far", "Testing", { environmentId: "phone" }), member("test", "Testing", { projectId: "other" }), child("helper", "test", { projectId: "other" }),
    member("asleep", "Testing", { snoozedUntil: "2999-01-01T00:00:00Z", lastActiveAt: "2026-10-09T00:00:00Z" }), member("done", "Testing", { settled: true }), member("filed", "Testing", { archived: true }), thread("elsewhere", { section: { key: "web", name: "Testing" } })];
  const listed = (inbox: ReturnType<typeof sessionInbox>) => ({ active: inbox.active.map(node => node.thread.id), sections: Object.fromEntries([...inbox.sections].map(([id, list]) => [id, list.map(({ name, open, settled }) => [name, open.map(node => node.thread.id), settled.map(node => node.thread.id)])])) });
  const inbox = sessionInbox(threads);
  assert.deepEqual(listed(inbox), { active: ["newer", "older", "oldest", "elsewhere"], sections: { older: [["Testing", ["test", "asleep"], ["done"]], ["Writing", ["write"], []]], oldest: [["Testing", ["far"], []]] } });
  assert.deepEqual([inbox.snoozed, inbox.settled, inbox.archived].map(list => list.map(node => node.thread.id)), [[], [], ["filed"]]);
  const older = inbox.active.find(node => node.thread.id === "older")!, holds = (id: string | undefined) => holdsThread(older, id, inbox.sections);
  assert.deepEqual([holds("test"), holds("done"), holds("older"), holds("far"), holds(undefined)], [true, true, false, false, false], "the closed row of what is shown inside, not of itself");
  // A match keeps its owner and section above it, also when only a subagent of the member matches.
  assert.deepEqual(listed(sessionInbox(threads, [threads[6]!], "date-desc", true)), { active: ["older"], sections: { older: [["Testing", ["test"], []]] } });
  // Without an open owner the members stand in the list by their own state.
  for (const state of [{ settled: true }, { archived: true }, { snoozedUntil: "2999-01-01T00:00:00Z" }]) {
    const alone = sessionInbox([owner("only", 2026, state), member("write", "Writing"), member("done", "Writing", { settled: true })]);
    assert.deepEqual([alone.active, alone.settled.filter(node => node.thread.id === "done")].map(list => list.map(node => node.thread.id)), [["write"], ["done"]]);
  }
});

test("Needs you lists each open session once, standing still before working on, longest wait first", () => {
  const asks = (minute: number, beside = false) => ({ request: { kind: "input", since: `2026-10-06T00:${minute}:00Z`, beside }, pendingRuntimeRequest: { id: "q", kind: "user_input", createdAt: "" } } as const);
  const threads = [thread("beside", asks(10, true)), thread("new", asks(50)), thread("old", { ...asks(20), pinned: true }), thread("helped", { request: { kind: "approval", since: "2026-10-06T00:30:00Z" } }), thread("unknown", { request: { kind: "request", since: null } }),
    thread("owner", { section: { key: "app" }, ...asks(55) }), thread("member", { section: { key: "app", name: "Testing" }, ...asks(40) }), thread("sleeper", { section: { key: "app", name: "Testing" }, ...asks(11), snoozedUntil: "2999-01-01T00:00:00Z" }),
    thread("snoozed", { ...asks(12), snoozedUntil: "2999-01-01T00:00:00Z" }), thread("settled", { ...asks(12), settled: true }), thread("archived", { ...asks(12), archived: true }), thread("quiet")];
  const inbox = sessionInbox(threads);
  assert.deepEqual(inbox.needsYou.map(({ node, asks }) => [node.thread.id, asks]), [["old", undefined], ["helped", "Subagent needs approval"], ["owner", "Testing needs input"], ["new", undefined], ["unknown", undefined], ["beside", undefined]]);
  assert.deepEqual([inbox.active, inbox.snoozed, inbox.settled, inbox.archived].map(list => list.map(node => node.thread.id)), [["quiet"], ["snoozed"], ["settled"], ["archived"]]);
  assert.deepEqual(sessionInbox(threads, threads, "date-desc", true).needsYou, []);
  const order = []; for (let id: string | null | undefined = "old"; id; id = nextActiveSession(threads, id)) order.push(id);
  assert.deepEqual(order, ["old", "helped", "owner", "member", "new", "unknown", "beside", "quiet"]);
});

test("What a Stop ends is named down to the helpers of helpers, whatever order they come in", () => {
  const own = thread("main"), helper = child("helper", "main", { status: "running", activeRunId: "one" }), deep = child("deep", "helper", { status: "running", activeRunId: "two" }), other = child("other", "elsewhere", { status: "running", activeRunId: "three" });
  const known = stopTarget(own, [own, helper, deep, other]);
  assert.equal(stopTarget(own, [deep, helper, own]), known, "others do not count");
  assert.notEqual(stopTarget(own, [own, helper, { ...deep, activeRunId: "next" }]), known); assert.notEqual(stopTarget(own, [own, helper]), known);
  const work = { subagents: 0, monitors: 0, tasks: 1, commands: 0, holdsCompletion: true, startedAt: null };
  assert.notEqual(stopTarget({ ...own, backgroundWork: { ...work, taskKey: "a" } }, []), stopTarget({ ...own, backgroundWork: { ...work, taskKey: "b" } }, []));
  assert.notEqual(stopTarget({ ...own, stopSubagent: { subagentId: "a" } } as typeof own, []), stopTarget({ ...own, stopSubagent: { subagentId: "b" } } as typeof own, []));
});
