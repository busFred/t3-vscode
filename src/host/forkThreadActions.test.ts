import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { v2Project } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { BridgeHandler, WebviewRegistry } from "./bridge.js";
import type { HandoffChoice } from "./hostState.js";
import { viewsHarness, type FakeTransport } from "./testing/fakeTransport.js";

const all = { repositoryIdentity: false, sideChats: true, sideChatPromotion: true, peerLinks: true, threadWorkspaceMoves: true, threadWorktreeMoves: true };
function publish(client: FakeTransport, capabilities: object, patch: Record<string, object> = {}) {
  client.config = { ...client.config, environment: { environmentId: "audit", label: "Audit", serverVersion: "0.1.17", capabilities } as unknown as NonNullable<typeof client.config.environment> };
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((thread) => ({ ...thread, itemCount: 3, ...patch[thread.id] })) };
  client.shellHandler?.({ kind: "snapshot", snapshot: client.shell });
}
async function fixture(t: TestContext, capabilities: object = all, patch: Record<string, object> = {}) {
  const setting = { on: true };
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => setting.on }); t.after(() => host.dispose());
  await host.selectThread("first"); publish(client, capabilities, patch);
  const notices: Array<[string, boolean]> = [], questions: Array<{ title: string; detail?: string }> = [];
  const answers = { confirm: true, machine: "studio" as string | undefined, project: undefined as string | undefined };
  const offered: { machines: ReadonlyArray<HandoffChoice>; projects: NonNullable<HandoffChoice["projects"]> } = { machines: [], projects: [] };
  const bridge = new BridgeHandler(host, new WebviewRegistry(), async () => {}, { rename: async () => undefined, confirmDelete: async () => false,
    notify: async (message, warning = false) => { notices.push([message, warning]); }, confirmMove: async (question) => { questions.push(question); return answers.confirm; },
    pickMachine: async (_title, options) => { offered.machines = options; return answers.machine; }, pickProject: async (_machine, projects) => { offered.projects = projects; return answers.project; } });
  return { host, client, bridge, setting, notices, questions, answers, offered, row: (id = "first") => host.snapshot().threads.find((thread) => thread.id === id)! };
}
const sideChat = { lineage: { rootThreadId: "first", parentThreadId: "first", relationshipToParent: "fork", sideChat: true } };

test("A side chat becomes a session only with the setting and the server's capability, and keeps its tab and draft", async (t) => {
  const f = await fixture(t, all, { second: sideChat });
  f.host.registerView("tab"); await f.host.selectThread("second", "tab");
  assert.equal(f.row("second").canTurnIntoSession, true); assert.equal(f.row("second").relationshipToParent, "side-chat");
  assert.equal(f.row("first").canTurnIntoSession, undefined, "an ordinary session is one already");
  await assert.rejects(f.bridge.performThreadAction("first", "turn-into-session"), /cannot be turned into a session/);
  f.setting.on = false; f.host.refreshAppearance();
  assert.equal(f.row("second").canTurnIntoSession, undefined, "the setting takes effect at once");
  await assert.rejects(f.bridge.performThreadAction("second", "turn-into-session"), /cannot be turned into a session/);
  f.setting.on = true; publish(f.client, { ...all, sideChatPromotion: false });
  assert.equal(f.row("second").canTurnIntoSession, undefined);
  await assert.rejects(f.bridge.performThreadAction("second", "turn-into-session"), /cannot be turned into a session/);
  assert.deepEqual(f.client.commands, []);
  publish(f.client, all);
  f.client.failNextDispatch = "Close this side chat's guest link first.";
  await assert.rejects(f.bridge.performThreadAction("second", "turn-into-session"), /Could not turn the side chat into a session: Close this side chat's guest link first/);
  const before = f.host.snapshot("tab").draft;
  await f.bridge.performThreadAction("second", "turn-into-session", undefined, "tab");
  assert.deepEqual(f.client.commands.map(({ type }) => type), ["thread.side-chat.promote"]);
  publish(f.client, all, { second: { lineage: { ...sideChat.lineage, sideChat: undefined } } });
  assert.equal(f.row("second").relationshipToParent, "fork"); assert.equal(f.row("second").canTurnIntoSession, undefined);
  assert.equal(f.host.snapshot("tab").activeThreadId, "second"); assert.deepEqual(f.host.snapshot("tab").draft, before);
  await f.host.discardUnusedSideChat("second");
  assert.equal(f.client.commands.length, 1, "closing its tab no longer deletes it");
  assert.deepEqual(f.notices, [["Side chat is now a session: second conversation", false]]);
});

test("A project chat moves to a linked machine only with the setting, and a project there can be chosen", async (t) => {
  const f = await fixture(t);
  const starts: unknown[][] = []; let options: unknown[] = [];
  Object.assign(f.client, {
    threadHandoffOptions: async () => ({ options, scratch: false }),
    threadHandoffStart: async (...args: unknown[]) => { starts.push(args); return { state: "departed", handoffId: "move", environmentId: args[1], label: "Studio", threadId: "moved" }; },
    projectEnvironment: (id: string) => id.startsWith("studio-") ? { environmentId: "studio", label: "Studio" } : undefined,
  });
  const project = (id: string, extra: object = {}) => ({ ...v2Project, id: ProjectId.make(id), title: id, workspaceRoot: `/there/${id}`, ...extra });
  f.client.shell = { ...f.client.shell, projects: [...f.client.shell.projects, project("studio-a"), project("studio-old", { archivedAt: "2026-06-20T00:00:00.000Z" }), project("studio-scratch", { isScratch: true })] };
  publish(f.client, all);
  assert.equal(f.row().canMoveToMachine, true); assert.equal(f.row().moveToMachineBlock, undefined);

  options = [{ environmentId: "studio", label: "Studio", projectId: "studio-a", reason: null }, { environmentId: "laptop", label: "Laptop", projectId: null, reason: "Not answering right now." }];
  await f.bridge.performThreadAction("first", "move-to-machine");
  assert.deepEqual(f.offered.machines, [{ environmentId: "studio", label: "Studio", reason: null }, { environmentId: "laptop", label: "Laptop", reason: "Not answering right now." }]);
  assert.deepEqual(starts, [["first", "studio"]], "a machine that found the project is not told one");

  options = [{ environmentId: "studio", label: "Studio", projectId: null, reason: "Several projects there have this repository; pick one: a, b.", projectSelectionRequired: true,
    projectChoices: [{ id: "studio-b", title: "b", workspaceRoot: "/there/b" }] }];
  await f.bridge.performThreadAction("first", "move-to-machine");
  assert.deepEqual(f.offered.projects.map(({ id }) => id), ["studio-b", "studio-a"], "the server's choices, then the other open projects there");
  assert.equal(starts.length, 1, "a cancelled project choice moves nothing");
  f.answers.project = "studio-a"; await f.bridge.performThreadAction("first", "move-to-machine");
  assert.deepEqual(starts[1], ["first", "studio", "studio-a"]);

  options = [{ environmentId: "laptop", label: "Laptop", projectId: null, reason: "No project there has this repository.", projectSelectionRequired: true }];
  f.answers.machine = "laptop";
  await assert.rejects(f.bridge.performThreadAction("first", "move-to-machine"), /No project there has this repository/);

  for (const off of [() => { f.setting.on = false; f.host.refreshAppearance(); }, () => { f.setting.on = true; publish(f.client, { ...all, peerLinks: false }); }]) {
    off(); assert.equal(f.row().canMoveToMachine, undefined);
    await assert.rejects(f.host.threadHandoffOptions("first")); await assert.rejects(f.host.startThreadHandoff("first", "studio", "studio-a"));
  }
  publish(f.client, all, { first: { latestRunId: "run", activeRunId: "run", status: "running" } });
  assert.equal(f.row().canMoveToMachine, true); assert.match(f.row().moveToMachineBlock!, /current response/);
  await assert.rejects(f.host.threadHandoffOptions("first"), /current response/); await assert.rejects(f.host.startThreadHandoff("first", "studio"), /current response/);
  publish(f.client, all, { first: { latestRunId: null, activeRunId: null, status: "idle", handoff: { state: "departing", handoffId: "move", environmentId: "studio", label: "Studio" } } });
  assert.equal(f.row().canMoveToMachine, undefined);
  await assert.rejects(f.host.startThreadHandoff("first", "studio"), /already moving/);
  assert.equal(starts.length, 2);
});

test("A chat moves to a new worktree and back, after T3's own questions", async (t) => {
  const f = await fixture(t);
  const calls: unknown[][] = []; let status: unknown = { isRepo: true, hasWorkingTreeChanges: false };
  let result: object = { worktreePath: "/work/tree", branch: "t3code/first", setupScript: { status: "no-script" } };
  Object.assign(f.client, {
    readFolderStatus: async (...args: unknown[]) => { calls.push(["status", ...args]); if (status instanceof Error) throw status; return status; },
    moveThreadToNewWorktree: async (id: string) => { calls.push(["worktree", id]); return result; },
    moveThreadToProject: async (...args: unknown[]) => { calls.push(["project", ...args]); return {}; },
  });
  assert.deepEqual(f.row().folderMove, { to: "worktree" });
  f.answers.confirm = false; await f.bridge.performThreadAction("first", "move-to-worktree");
  assert.deepEqual(calls, [["status", "first", "/tmp/t3-vscode"]], "a declined question moves nothing");
  f.answers.confirm = true; await f.bridge.performThreadAction("first", "move-to-worktree");
  assert.deepEqual(f.questions.at(-1), { title: "Move to a new worktree?" });
  assert.deepEqual(f.notices.at(-1), ["Moved to a new worktree on t3code/first. The next message runs there.", false]);
  status = new Error("offline"); result = { ...result, setupScript: { status: "failed", detail: "exit 1" }, leftOutDetail: "docs was left out." };
  await f.bridge.performThreadAction("first", "move-to-worktree");
  assert.equal(f.questions.at(-1)?.detail, "Uncommitted edits stay in the project folder.", "an unread status counts as edits");
  assert.deepEqual(f.notices.at(-1), ["Moved to a new worktree on t3code/first. The next message runs there. The setup script failed: exit 1 docs was left out.", true]);
  await assert.rejects(f.bridge.performThreadAction("first", "move-to-project"), /cannot move to another folder/);

  publish(f.client, all, { first: { worktreePath: "/work/tree" } });
  assert.deepEqual(f.row().folderMove, { to: "project" });
  const asked = f.questions.length; status = { isRepo: true, hasWorkingTreeChanges: false }; calls.length = 0;
  const view = [...f.host["views"].values()][0]!; view.activeThreadId = "first"; view.workspaceChoice = { type: "existing", path: "/work/tree" };
  await f.bridge.performThreadAction("first", "move-to-project");
  assert.equal(view.workspaceChoice, undefined, "the header must not go on showing the worktree");
  assert.equal(f.questions.length, asked, "nothing stays behind, so nothing is asked");
  assert.deepEqual(calls, [["status", "first", "/work/tree"], ["project", "first", f.row().projectId]]);
  assert.deepEqual(f.notices.at(-1), ["Moved back to the project folder.", false]);
  status = null; await f.bridge.performThreadAction("first", "move-to-project");
  assert.deepEqual(f.questions.at(-1), { title: "Move back to the project folder?", detail: "Uncommitted edits stay in the worktree." });
});

test("The folder move is refused in the host too without the setting, the capability, a project or a finished response", async (t) => {
  const f = await fixture(t); let moved = 0;
  Object.assign(f.client, { moveThreadToNewWorktree: async () => { moved += 1; }, moveThreadToProject: async () => { moved += 1; } });
  const refused = async (reason: RegExp) => { await assert.rejects(f.host.threadFolderMoveQuestion("first", "worktree"), reason); await assert.rejects(f.host.moveThreadFolder("first", "worktree"), reason); };
  f.setting.on = false; f.host.refreshAppearance(); assert.equal(f.row().folderMove, undefined); await refused(/cannot move/);
  f.setting.on = true;
  for (const capability of ["threadWorktreeMoves", "threadWorkspaceMoves"]) { publish(f.client, { ...all, [capability]: false }); assert.equal(f.row().folderMove, undefined); await refused(/cannot move/); }
  publish(f.client, all, { first: { latestRunId: "run", activeRunId: "run", status: "running" } });
  assert.equal(f.row().folderMove?.blocked, "Finish or stop the current work first."); await refused(/Finish or stop the current work first/);
  publish(f.client, all, { first: { latestRunId: null, activeRunId: null, status: "idle", itemCount: 0 } });
  assert.equal(f.row().folderMove, undefined, "a chat that has not started still has the checkout choice"); await refused(/cannot move/);
  // A side chat in a worktree: every server refuses the way back, so neither the menu nor the command has it.
  publish(f.client, all, { first: { itemCount: 3, worktreePath: "/work/tree" }, second: { ...sideChat, worktreePath: "/work/tree" } }); assert.deepEqual(f.row("first").folderMove, { to: "project" }); assert.equal(f.row("second").folderMove, undefined);
  await assert.rejects(f.bridge.performThreadAction("second", "move-to-project"), /cannot move to another folder/); publish(f.client, all, { first: { worktreePath: null }, second: { worktreePath: null } });
  f.client.shell = { ...f.client.shell, projects: f.client.shell.projects.map((project) => ({ ...project, isScratch: true as const })) };
  publish(f.client, all); assert.equal(f.row().folderMove, undefined, "No project has no project folder"); await refused(/cannot move/);
  assert.equal(moved, 0);
});
