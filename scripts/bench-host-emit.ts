// pnpm exec tsx scripts/bench-host-emit.ts [active] [archived] [--worktrees]
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProjectId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { v2Now, v2Project, v2ThreadShell } from "../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { SIDEBAR_VIEW_ID } from "../src/host/hostState.js";
import { FakeTransport, harness, publishText } from "../src/host/testing/fakeTransport.js";

const counts = process.argv.slice(2).filter(arg => arg !== "--worktrees");
const active = Number(counts[0] ?? 1515), archived = Number(counts[1] ?? 4575);
const projects = Array.from({ length: 40 }, (_, i) => ({ ...v2Project, id: ProjectId.make("p" + i), workspaceRoot: "/tmp/bench-t3/project-" + i }));
const threads = Array.from({ length: active + archived }, (_, i) => ({
  ...v2ThreadShell, id: ThreadId.make("t" + i), projectId: projects[i % projects.length]!.id,
  archivedAt: i < active ? null : v2Now, worktreePath: i % 3 ? "/tmp/bench-t3/worktree-" + i : null,
  lineage: i >= 40 && i % 7 === 0 ? { ...v2ThreadShell.lineage, parentThreadId: ThreadId.make("t" + (i - 40)),
    ...(i % 2 ? { sideChat: true } : { relationshipToParent: "subagent" as const }) } : v2ThreadShell.lineage,
}));
for (const count of [1, 10, 50]) {
  const client = new FakeTransport();
  client.shell = { ...client.shell, projects, threads: threads.slice(0, active) };
  client.archive = { ...client.archive, threads: threads.slice(active) };
  const worktreeStorageRoot = process.argv.includes("--worktrees") ? await mkdtemp(join(tmpdir(), "t3-emit-")) : undefined;
  const { host } = await harness({ workspaceRoots: () => [projects[0]!.workspaceRoot], ...(worktreeStorageRoot ? { worktreeStorageRoot } : {}) }, client);
  await host.worktrees?.refresh();
  await host.loadArchive();
  const views = [SIDEBAR_VIEW_ID];
  for (let i = 1; i < count; i++) {
    const view = "tab-" + i;
    host.registerView(view, SIDEBAR_VIEW_ID);
    views.push(view);
  }
  publishText(client, "t0", "a", 1, { status: "running", streaming: true, completedAt: null });
  let emits = 0, length = 0, lastTitle = "";
  let done = () => {};
  for (const view of views) host.onDidChangeState(state => {
    if (view !== SIDEBAR_VIEW_ID) return;
    emits++;
    const item = state.transcript[0]?.item;
    length = item?.type === "assistant_message" ? item.text.length : 0;
    lastTitle = state.threads.find(t => t.id === "t0")?.title ?? "";
    done();
  }, view);
  const samples: number[] = [];
  for (let i = 1; i <= 25; i++) {
    const start = performance.now();
    client.threadHandlers.get("t0")!({ kind: "text-delta", sequence: i + 1, target: "turn-item",
      id: TurnItemId.make("text-t0"), offset: i, chunk: "a", occurredAt: v2Now });
    host.refreshAppearance(); // Flush synchronously so samples exclude the 32 ms coalescing timer.
    if (i > 5) samples.push(performance.now() - start);
    assert.equal(length, i + 1);
  }
  samples.sort((a, b) => a - b);
  console.log({ active, archived, views: count, p50ms: samples[9], p95ms: samples[18] });
  if (count > 1) {
    const next = new Promise<void>(resolve => { done = resolve; });
    emits = 0;
    const start = performance.now();
    for (let i = 0; i < 75; i++) client.shellHandler!({ kind: "thread.updated", location: "active",
      sequence: client.shell.snapshotSequence + i + 1, thread: { ...threads[0]!, title: "burst " + i } });
    const applied = performance.now();
    await next;
    console.log({ views: count, burstMs: applied - start, throughEmitMs: performance.now() - start, emits });
    assert.equal(lastTitle, "burst 74");
    assert.equal(emits, 1);
  }
  await host.dispose();
  if (worktreeStorageRoot) await rm(worktreeStorageRoot, { recursive: true, force: true });
}
