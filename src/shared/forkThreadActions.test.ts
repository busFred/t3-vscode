import test from "node:test";
import assert from "node:assert/strict";
import { v2ThreadShell } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { forkThreadActionEnabled, projectChatMoveRefusal, projectChatMoveWait, threadFolderMove, threadFolderMoveQuestion, type ForkThreadAction } from "./forkThreadActions.js";

const all = { repositoryIdentity: false, sideChatPromotion: true, peerLinks: true, threadWorkspaceMoves: true, threadWorktreeMoves: true };
const thread = (extra: object = {}) => ({ ...v2ThreadShell, itemCount: 3, ...extra }) as typeof v2ThreadShell;

test("Fork thread actions need the setting and every capability of the thread's server", () => {
  const needs: Record<ForkThreadAction, ReadonlyArray<keyof typeof all>> = { turnIntoSession: ["sideChatPromotion"], moveProjectChat: ["peerLinks"],
    moveToNewWorktree: ["threadWorkspaceMoves", "threadWorktreeMoves"], moveToProjectFolder: ["threadWorkspaceMoves"] };
  for (const [action, capabilities] of Object.entries(needs) as Array<[ForkThreadAction, ReadonlyArray<keyof typeof all>]>) {
    assert.equal(forkThreadActionEnabled(action, true, all), true, action);
    assert.equal(forkThreadActionEnabled(action, false, all), false, `${action} with the setting off`);
    assert.equal(forkThreadActionEnabled(action, true, undefined), false, `${action} before the server answered`);
    for (const capability of capabilities) assert.equal(forkThreadActionEnabled(action, true, { ...all, [capability]: false }), false, `${action} without ${capability}`);
  }
});

test("A project chat's move is refused, or waits, as in T3 Code", () => {
  const handoff = (state: string) => ({ handoff: { state, handoffId: "move", environmentId: "studio", label: "Studio" } });
  assert.equal(projectChatMoveRefusal(thread()), null); assert.equal(projectChatMoveWait(thread()), null);
  assert.equal(projectChatMoveRefusal(thread(handoff("failed"))), null, "a failed move can start again");
  const lineage = v2ThreadShell.lineage;
  for (const [extra, reason] of [
    [{ archivedAt: v2ThreadShell.updatedAt }, /Restore/], [{ lineage: { ...lineage, relationshipToParent: "subagent" } }, /subagent/], [{ lineage: { ...lineage, sideChat: true } }, /side chat/],
    [handoff("pending"), /already moving/], [handoff("departing"), /already moving/], [handoff("departed"), /already moved/],
  ] as const) assert.match(projectChatMoveRefusal(thread(extra))!, reason);
  for (const [extra, reason] of [
    [{ latestRunId: "run", activeRunId: "run", status: "running" }, /current response/], [{ latestRunId: "run", status: "queued" }, /current response/],
    [{ handoffBlocked: true }, /queued message/], [{ pendingBackgroundTasks: [{ taskId: "agent", kind: "subagent" }] }, /subagents are still working/],
    [{ linkOrigin: { access: "read-only" } }, /limited link/],
  ] as const) assert.match(projectChatMoveWait(thread(extra))!, reason);
  assert.equal(projectChatMoveWait(thread({ pendingBackgroundTasks: [{ taskId: "watch", kind: "monitor" }] })), null);
});

test("The folder move follows the thread's folder, and says what it waits for", () => {
  assert.deepEqual(threadFolderMove(thread(), true, all), { to: "worktree" });
  assert.deepEqual(threadFolderMove(thread({ worktreePath: "/work/tree" }), true, all), { to: "project" });
  assert.deepEqual(threadFolderMove(thread({ worktreePath: "/work/tree" }), true, { ...all, threadWorktreeMoves: false }), { to: "project" }, "going back needs no worktree support");
  assert.deepEqual(threadFolderMove(thread({ latestRunId: "run", activeRunId: "run", status: "running" }), true, all), { to: "worktree", blocked: "Finish or stop the current work first." });
  assert.deepEqual(threadFolderMove(thread({ lineage: { ...v2ThreadShell.lineage, sideChat: true } }), true, all), { to: "worktree" });
  assert.equal(threadFolderMove(thread({ worktreePath: "/work/tree", lineage: { ...v2ThreadShell.lineage, sideChat: true } }), true, all), null, "no server moves a side chat back");
  for (const extra of [{ archivedAt: v2ThreadShell.updatedAt }, { lineage: { ...v2ThreadShell.lineage, relationshipToParent: "subagent" } }, { handoff: { state: "departed" } }])
    assert.equal(threadFolderMove(thread(extra), true, all), null);
  assert.equal(threadFolderMove(thread(), false, all), null);
});

test("The question before a folder move treats an unread status as uncommitted edits", () => {
  const clean = { isRepo: true, hasWorkingTreeChanges: false }, edited = { isRepo: true, hasWorkingTreeChanges: true };
  assert.deepEqual(threadFolderMoveQuestion("worktree", clean), { title: "Move to a new worktree?" });
  assert.equal(threadFolderMoveQuestion("project", clean), null);
  for (const status of [edited, null, { isRepo: false, hasWorkingTreeChanges: false }]) {
    assert.equal(threadFolderMoveQuestion("worktree", status)?.detail, "Uncommitted edits stay in the project folder.");
    assert.deepEqual(threadFolderMoveQuestion("project", status), { title: "Move back to the project folder?", detail: "Uncommitted edits stay in the worktree." });
  }
});
