/**
 * Fork Features against two real, isolated `t3 serve` instances of the `t3` on PATH, linked to each other.
 * Runs two short low-effort turns with the live test model. Never touches ~/.t3; everything is in a temporary folder.
 */
import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { HostState } from "../src/host/hostState.js";
import type { PairedSession } from "../src/host/pairing.js";
import { pairRemoteEnvironment } from "../src/host/environmentCatalog.js";
import { discoverServer } from "../src/host/serverDiscovery.js";
import { MultiEnvironmentClient } from "../src/host/multiEnvironmentClient.js";
import { T3Client } from "../src/host/t3Client.js";
import { worktreeTree } from "../src/shared/worktreeTree.js";
import { liveTestSelection } from "./liveTestModel.js";

const exec = promisify(execFile);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const root = await mkdtemp(join(tmpdir(), "t3-fork-features-"));
const children: ChildProcess[] = [];
async function until<T>(what: string, read: () => T | undefined | false | null | Promise<T | undefined | false | null>, timeoutMs = 60_000): Promise<T> {
  for (const end = Date.now() + timeoutMs; Date.now() < end; await sleep(200)) { const value = await read(); if (value) return value; }
  throw new Error(`Timed out waiting for ${what}.`);
}
const freePort = () => new Promise<number>((resolve) => { const probe = createServer(); probe.listen(0, "127.0.0.1", () => { const { port } = probe.address() as { port: number }; probe.close(() => resolve(port)); }); });
const git = (cwd: string, ...args: string[]) => exec("git", ["-c", "user.name=Verify", "-c", "user.email=verify@example.invalid", ...args], { cwd });

async function machine(name: string) {
  const home = join(root, name), cwd = join(root, `${name}-repo`), port = await freePort();
  await mkdir(home); await mkdir(cwd);
  await git(cwd, "init", "-q", "-b", "main"); await writeFile(join(cwd, "README.md"), "# fixture\n");
  await git(cwd, "add", "README.md"); await git(cwd, "commit", "-q", "-m", "init"); await git(cwd, "remote", "add", "origin", "https://github.com/acme/widget.git");
  const log = openSync(join(root, `${name}.log`), "a");
  const child = spawn("t3", ["serve", "--base-dir", home, "--port", String(port), "--host", "127.0.0.1", "--no-browser", "--mode", "web", cwd], { cwd, stdio: ["ignore", log, log], env: { ...process.env, T3CODE_HOME: home } }); children.push(child);
  await until(`${name} to start`, async () => { const found = await discoverServer(home); if (child.exitCode !== null) throw new Error(`${name} did not start; see its log.`); return found.ok && found.server.runtime.port === port; }, 90_000);
  await exec("t3", ["project", "add", cwd, "--base-dir", home]);
  return { home, cwd, port };
}
let enabled = true, session: PairedSession | null = null;
let host: HostState | undefined;
try {
  const [here, there] = await Promise.all([machine("here"), machine("there")]);
  const token = /(?:token=|Token:\s*)([A-Za-z0-9._~+/-]+)/.exec((await exec("t3", ["pair", "--base-dir", there.home])).stdout)?.[1];
  assert.ok(token, "t3 pair gives a code");
  await exec("t3", ["environment", "link", `http://127.0.0.1:${there.port}`, "--pairing-code", token, "--access", "full-access", "--base-dir", here.home]);

  const client = new MultiEnvironmentClient(new T3Client());
  const h = host = new HostState({ home: here.home, workspaceRoot: () => here.cwd, worktreeStorageRoot: join(root, "storage"), assertTrustedWorkspace: async () => {}, forkFeaturesEnabled: () => enabled,
    credentials: { get: async () => session, save: async (next) => { session = next; }, clear: async () => { session = null; } } }, client);
  await h.start(); assert.equal(h.snapshot().phase, "ready", h.snapshot().notice ?? "");
  const capabilities = client.config!.environment.capabilities, fork = capabilities.sideChatPromotion === true;
  console.log(`T3 Code ${client.config!.environment.serverVersion}: ${fork ? "our build" : "official"}`);
  const row = (id: string) => h.snapshot().threads.find((thread) => thread.id === id);
  const idle = (id: string) => until("the turn to finish", () => { const thread = row(id); return thread?.hasUserMessage && !thread.activeRunId && thread.status !== "running" && thread; }, 120_000);

  // The window pairs with the other machine as well, as its Machines list does.
  const windowToken = /(?:token=|Token:\s*)([A-Za-z0-9._~+/-]+)/.exec((await exec("t3", ["pair", "--base-dir", there.home])).stdout)?.[1];
  await client.setRemoteEnvironments([await pairRemoteEnvironment(`http://127.0.0.1:${there.port}/pair#token=${windowToken}`, { localEnvironmentId: client.config!.environment.environmentId })]);
  await h.refreshWorktrees();
  // The lists over both machines: one row for the repository, with a folder on this one.
  const group = await until("the repository on both machines", () => h.snapshot().fork?.groups.find((entry) => entry.projectIds.length === 2));
  assert.equal(h.snapshot().fork!.groups.length, 1, JSON.stringify(h.snapshot().fork!.groups)); assert.equal(h.projectFolder(group.id), here.cwd);
  const keeps = capabilities.everywhereSettings === true; assert.equal(h.snapshot().fork?.workspaces !== undefined, keeps);
  if (keeps) {
    const rows = h.workspaces.all().rows; assert.equal(rows.length, 1);
    const id = await h.workspaces.create("Both", rows), listed = () => h.snapshot().fork?.workspaces?.find((entry) => entry.id === id);
    assert.deepEqual((await until("the workspace", listed)).missing, []);
    await h.workspaces.edit(id, "Renamed", h.workspaces.view(id)!.rows.map((entry) => ({ ...entry, ticked: entry.held }))); await until("its new name", () => listed()?.name === "Renamed");
    await h.workspaces.delete(id); await until("the workspace to go", () => !listed());
    console.log("PASS: one project over two machines; a workspace made, renamed and deleted.");
  } else { await assert.rejects(h.workspaces.create("Both", [])); console.log("PASS: one project over two machines; no workspaces, as this T3 Code keeps none."); }
  await git(there.cwd, "worktree", "add", "-q", "-b", "away", join(root, "away-tree")); await git(here.cwd, "worktree", "add", "-q", "-b", "near", join(root, "near-tree"));
  const tree = () => worktreeTree(h.snapshot(), h.snapshot().fork!.groups)[0]?.machines.map((entry) => [entry.remote, entry.checkouts.map(({ item }) => item.branch).sort()] as const);
  await h.refreshWorktrees(); await h.refreshSidebarRemoteCheckouts();
  await until("both machines' worktrees", () => tree()?.length === 2 && tree()!.every((entry) => entry[1]!.length === 2)); assert.deepEqual(tree(), [[false, ["main", "near"]], [true, ["away", "main"]]]);
  console.log("PASS: the tree of worktrees over two machines.");
  await h.setModel(undefined, liveTestSelection(h.snapshot()));
  const main = await h.newThread();
  await h.sendMessage("Reply with exactly: OK. Do not use tools.", main); await sleep(1500); await idle(main);
  const side = await h.startSideChat(main);
  await h.sendMessage("Reply with exactly: SIDE. Do not use tools.", side); await sleep(1500); await idle(side);

  assert.equal(row(side)?.relationshipToParent, "side-chat");
  assert.equal(row(side)?.canTurnIntoSession === true, fork);
  enabled = false;
  assert.equal(row(side)?.canTurnIntoSession, undefined); assert.equal(row(main)?.folderMove, undefined); assert.equal(row(main)?.canMoveToMachine, undefined);
  await assert.rejects(h.threadAction(side, "turn-into-session")); await assert.rejects(h.moveThreadFolder(main, "worktree")); await assert.rejects(h.threadHandoffOptions(main));
  enabled = true;
  console.log("PASS: with Fork Features off nothing is offered, and the host refuses it too.");

  if (fork) {
    await h.threadAction(side, "turn-into-session");
    assert.notEqual((await until("the promoted chat", () => row(side)?.relationshipToParent !== "side-chat" && row(side))).relationshipToParent, "subagent");
    console.log("PASS: a side chat became a session.");
  } else await assert.rejects(h.threadAction(side, "turn-into-session"));

  await h.threadAction(main, "tag-add", "section:rel"); await h.threadAction(side, "tag-add", "section:rel/Testing");
  const member = await until("the section", () => row(side)?.section && row(side));
  assert.deepEqual(member.section, { key: "rel", name: "Testing" }); assert.deepEqual(member.tags, []);
  enabled = false; assert.deepEqual(row(side)?.tags, ["section:rel/Testing"]); enabled = true;
  console.log("PASS: sections from tags; raw labels only with Fork Features off.");

  if (fork) {
    assert.deepEqual(row(main)?.folderMove, { to: "worktree" });
    assert.equal(await h.threadFolderMoveQuestion(main, "worktree").then((question) => question?.detail), undefined, "a clean folder has no edits to mention");
    console.log(`      ${(await h.moveThreadFolder(main, "worktree")).message}`);
    const worktree = row(main)?.worktreePath; assert.ok(worktree && existsSync(worktree));
    await writeFile(join(worktree, "edit.txt"), "x");
    assert.match((await h.threadFolderMoveQuestion(main, "project"))?.detail ?? "", /Uncommitted edits stay in the worktree/);
    await h.moveThreadFolder(main, "project");
    assert.equal(row(main)?.worktreePath, null); assert.ok(existsSync(join(worktree, "edit.txt")), "the edits stay");
    console.log("PASS: a started chat moved to a new worktree and back; the uncommitted file stayed.");
  } else assert.equal(row(main)?.folderMove, undefined);

  assert.equal(row(main)?.canMoveToMachine, true);
  const { inProject, options } = await h.threadHandoffOptions(main);
  assert.ok(inProject); assert.equal(options.length, 1); console.log(`      Other machine: ${JSON.stringify({ reason: options[0]!.reason, projects: options[0]!.projects?.length })}`);
  let moved = await h.startThreadHandoff(main, options[0]!.environmentId, options[0]!.projects?.[0]?.id);
  if (moved.state !== "departed") await until("the move", () => { const state = client.config && h.snapshot() && row(main); return !state || state.archived || state.readOnlyHint || !state.canMoveToMachine; });
  console.log(`PASS: a project chat continues on the other machine (${moved.state}).`);
} finally {
  await host?.dispose();
  for (const child of children) { child.kill("SIGTERM"); await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(6000)]); }
  if (process.env.KEEP) console.log(root); else await rm(root, { recursive: true, force: true });
}
