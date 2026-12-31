import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveChatFileLink } from "./fileLinks.js";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type OrchestrationV2ShellSnapshot } from "@t3tools/contracts/orchestrationV2";
import { v2Project, v2ThreadShell, v2ShellSnapshot } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { HostState, SIDEBAR_VIEW_ID, type HostTransport } from "./hostState.js";
import { usageAccounts } from "../shared/usage.js";
import type { RemoteConnectionState } from "../shared/environmentStatus.js";
import { FakeTransport, provider, server, credentials, publishText } from "./testing/fakeTransport.js";

const run = promisify(execFile);
const REMOTE = { environmentId: "studio", label: "Studio Mac" };
const REMOTE_OTHER = { environmentId: "devbox", label: "Dev Box" };
const identity = (canonicalKey: string) => ({ canonicalKey, locator: { source: "git-remote", remoteName: "origin", remoteUrl: `https://${canonicalKey}.git` } }) as never;
const remoteModel = { instanceId: provider.instanceId, model: "remote-model" };

/** A transport that behaves like MultiEnvironmentClient: some projects and threads belong to remote environments. */
class RemoteTransport extends FakeTransport {
  threadOwners = new Map<string, { environmentId: string; label: string }>();
  projectOwners = new Map<string, { environmentId: string; label: string }>();
  remoteProviders: NonNullable<HostTransport["config"]> = { providers: [{ ...provider, displayName: "Remote Kimi" }] };
  statuses: Array<{ environmentId: string; label: string; httpBaseUrl: string; enabled: boolean; state: RemoteConnectionState; error?: string; serverVersion?: string; expiresAt: number | null; ignoredStatus?: "reconnecting" | "expiring" | "expired" }> = [];
  remoteUploads: Array<{ name: string; environmentId: string | undefined }> = [];
  remoteDeletes: Array<{ id: string; environmentId: string | undefined }> = [];
  baselines: string[] = [];
  threadEnvironment = (id: string | undefined) => id ? this.threadOwners.get(id) : undefined;
  projectEnvironment = (id: string | undefined) => id ? this.projectOwners.get(id) : undefined;
  configForThread = (id: string | undefined) => id && this.threadOwners.has(id) ? this.remoteProviders as never : this.config as never;
  remoteStatuses = () => this.statuses;
  launches: Array<{ environmentId: string; input: Record<string, unknown> & { initialMessage?: { text: string; attachments: ReadonlyArray<{ id: string }> }; workspaceStrategy?: unknown } }> = [];
  remoteCommands: Array<{ environmentId: string; command: unknown }> = [];
  remoteSearches: Array<{ environmentId: string; cwd: string; query: string }> = [];
  remoteFiles: Record<string, { kind: "file" | "directory"; byteLength?: number; mimeType?: string }> = {};
  measured: string[] = [];
  assets: unknown[] = [];
  assetOrigin = "http://127.0.0.1:1";
  readable = true;
  filesReadable = () => this.readable;
  remoteRefs = [
    { name: "main", current: true, isDefault: true, worktreePath: "/home/dev/widget" },
    { name: "feature/x", current: false, isDefault: false, worktreePath: "/home/dev/widget-x" },
    { name: "origin/main", isRemote: true, remoteName: "origin", current: false, isDefault: false, worktreePath: null },
  ];
  configForEnvironment = (id: string | undefined) => id ? this.remoteProviders as never : this.config as never;
  /** A paired machine's server: launching adds the thread to that machine's shell, as the real server's stream would. */
  environmentCalls = (environmentId: string) => {
    const status = this.statuses.find((entry) => entry.environmentId === environmentId);
    if (status?.state !== "connected") throw new Error(`${status?.label ?? environmentId} is disconnected. Wait for it to reconnect, then retry.`);
    return {
      dispatch: async (raw: unknown) => {
        const command = raw as { type: string; targetThreadId?: string };
        this.remoteCommands.push({ environmentId, command });
        if (command.type === "thread.fork" && command.targetThreadId)
          this.threadOwners.set(command.targetThreadId, { environmentId, label: status.label });
        await this.dispatch(raw);
      },
      launchThread: async (input: { projectId: string; title: string; modelSelection: unknown }) => {
        this.launches.push({ environmentId, input: input as never });
        const threadId = ThreadId.make(`launched-${this.launches.length}`);
        this.threadOwners.set(threadId, { environmentId, label: status.label });
        this.onLaunch?.(); if (!this.connected) return { threadId, projection: null, resumed: false };
        this.shell = { ...this.shell, threads: [...this.shell.threads, { ...v2ThreadShell, id: threadId, projectId: ProjectId.make(input.projectId), title: input.title, modelSelection: input.modelSelection as never }] };
        this.shellHandler?.({ kind: "snapshot", snapshot: this.shell });
        return { threadId, projection: null, resumed: false };
      },
      listRefs: async () => ({ refs: this.remoteRefs, isRepo: true, hasPrimaryRemote: true, nextCursor: null, totalCount: this.remoteRefs.length }),
      pathMetadata: async (paths: ReadonlyArray<string>) => { this.measured.push(...paths); return paths.map((path) => this.remoteFiles[path] ?? null); },
      createAssetUrl: async (resource: { path: string }) => { this.assets.push(resource); return { url: `${this.assetOrigin}/${resource.path}` }; },
      searchPaths: async (cwd: string, query: string) => { this.remoteSearches.push({ environmentId, cwd, query }); return { entries: [{ path: "src/app.ts", kind: "file" }], truncated: false }; },
      refreshProviders: async () => [],
      startProjectClone: async (input: { projectId: string; destinationPath: string; remoteUrl: string; protocol?: string; title: string }) => {
        this.cloneStarts.push({ environmentId, input });
        return { projectId: input.projectId, cwd: input.destinationPath, remoteUrl: input.remoteUrl, repository: null };
      },
      subscribeProjectClones: async (handler: (clones: ReadonlyArray<unknown>) => void) => { this.cloneHandlers.set(environmentId, handler); return async () => { this.cloneHandlers.delete(environmentId); }; },
      cancelProjectClone: async (projectId: string) => { this.cloneActions.push(`cancel:${projectId}`); return { applied: true }; },
      retryProjectClone: async (projectId: string) => { this.cloneActions.push(`retry:${projectId}`); return { applied: true }; },
      writeProjectFile: async (cwd: string, relativePath: string, contents: string) => { this.fileWrites.push({ environmentId, cwd, relativePath, contents }); return { relativePath }; },
      deleteProject: async (projectId: string) => { this.cloneActions.push(`delete:${projectId}`); },
    } as never;
  };
  /** Happens while a first message is on its way. A connection that goes then leaves its chat onLaunch. */
  onLaunch: (() => void) | undefined;
  cloneStarts: Array<{ environmentId: string; input: { projectId: string; destinationPath: string; remoteUrl: string; protocol?: string; title: string } }> = [];
  cloneHandlers = new Map<string, (clones: ReadonlyArray<unknown>) => void>();
  cloneActions: string[] = [];
  fileWrites: Array<{ environmentId: string; cwd: string; relativePath: string; contents: string }> = [];
  access = new Map<string, "ok" | "disconnected" | "unsupported" | "permission">();
  cloneAccess = (id: string) => this.access.get(id) ?? (this.statuses.find((entry) => entry.environmentId === id)?.state === "connected" ? "ok" : "disconnected");
  constructor() {
    super();
    // FakeTransport declares the single-argument signatures; the multi-environment transport adds the environment id.
    Object.assign(this, {
      uploadAttachment: async (input: { name: string; type?: string }, _bytes: Uint8Array, environmentId?: string) => {
        this.remoteUploads.push({ name: input.name, environmentId });
        return { ...input, type: input.type ?? "image", id: `${environmentId ?? "local"}-att-${this.remoteUploads.length}` };
      },
      deleteAttachment: async (id: string, environmentId?: string) => { this.remoteDeletes.push({ id, environmentId }); },
    });
  }
  override captureTurnBaseline: HostTransport["captureTurnBaseline"] = async (_cwd, id) => { this.baselines.push(id); };
}

interface Fixture { host: HostState; client: RemoteTransport; repo: string; cleanup(): Promise<void> }
async function fixture(options: { remoteWorkspaceRoot?: (repo: string) => string; origin?: string | null; withWorktrees?: boolean; localWorktree?: boolean; fork?: boolean | (() => boolean); localIdentity?: boolean } = {}): Promise<Fixture> {
  const base = await mkdtemp(join(tmpdir(), "t3-remote-host-"));
  const root = await realpath(base), repo = join(root, "repo");
  await mkdir(repo);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com" };
  const previous = { global: process.env.GIT_CONFIG_GLOBAL, system: process.env.GIT_CONFIG_NOSYSTEM };
  process.env.GIT_CONFIG_GLOBAL = "/dev/null"; process.env.GIT_CONFIG_NOSYSTEM = "1";
  await run("git", ["init", "-q"], { cwd: repo, env });
  if (options.origin !== null) await run("git", ["remote", "add", "origin", options.origin ?? "https://github.com/acme/widget.git"], { cwd: repo, env });

  const client = new RemoteTransport();
  const remoteRoot = options.remoteWorkspaceRoot?.(repo) ?? "/home/dev/widget";
  const shell: OrchestrationV2ShellSnapshot = { ...v2ShellSnapshot,
    projects: [
      { ...v2Project, id: ProjectId.make("local-project"), title: "local", workspaceRoot: repo, ...(options.localIdentity ? { repositoryIdentity: identity("github.com/acme/widget") } : {}) },
      { ...v2Project, id: ProjectId.make("remote-match"), title: "widget", workspaceRoot: remoteRoot, repositoryIdentity: identity("github.com/acme/widget") },
      { ...v2Project, id: ProjectId.make("remote-other"), title: "other", workspaceRoot: "/home/dev/other", repositoryIdentity: identity("github.com/acme/other") },
    ],
    threads: [
      { ...v2ThreadShell, id: ThreadId.make("local-thread"), projectId: ProjectId.make("local-project"), title: "local thread", ...(options.localWorktree ? { worktreePath: join(root, "checkout") } : {}), modelSelection: { instanceId: provider.instanceId, model: provider.models[0]!.slug } },
      { ...v2ThreadShell, id: ThreadId.make("remote-thread"), projectId: ProjectId.make("remote-match"), title: "remote thread", modelSelection: remoteModel },
      { ...v2ThreadShell, id: ThreadId.make("other-thread"), projectId: ProjectId.make("remote-other"), title: "other thread", modelSelection: remoteModel },
    ] as never,
  };
  client.shell = shell as never;
  client.projectOwners.set("remote-match", REMOTE); client.projectOwners.set("remote-other", REMOTE_OTHER);
  client.threadOwners.set("remote-thread", REMOTE); client.threadOwners.set("other-thread", REMOTE_OTHER);
  client.statuses = [{ ...REMOTE, httpBaseUrl: "https://studio.example", enabled: true, state: "connected", expiresAt: null }];
  const host = new HostState({ home: "/tmp/fake-t3-remote-test", credentials, discover: async () => ({ ok: true, server }), reconnectDelayMs: 0,
    workspaceRoots: () => [repo], workspaceRoot: () => repo, forkFeaturesEnabled: () => typeof options.fork === "function" ? options.fork() : options.fork === true,
    ...(options.withWorktrees ? { worktreeStorageRoot: join(root, "worktree-storage") } : {}) }, client);
  await host.start();
  return { host, client, repo, cleanup: async () => {
    await host.dispose();
    for (const [key, value] of [["GIT_CONFIG_GLOBAL", previous.global], ["GIT_CONFIG_NOSYSTEM", previous.system]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    await rm(base, { recursive: true, force: true });
  } };
}

test("Remote projects are visible only when a window folder's Git remote matches their repository identity", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const state = f.host.snapshot();
  assert.deepEqual(state.projects.map((p) => p.id).sort(), ["local-project", "remote-match"]);
  assert.deepEqual(state.threads.map((th) => th.id).sort(), ["local-thread", "remote-thread"]);
  assert.equal(state.projects.find((p) => p.id === "remote-match")!.environmentLabel, "Studio Mac");
  assert.equal(state.projects.find((p) => p.id === "local-project")!.environmentLabel, undefined);
  assert.equal(state.threads.find((th) => th.id === "remote-thread")!.environmentLabel, "Studio Mac");
  assert.equal("environmentLabel" in state.threads.find((th) => th.id === "local-thread")!, false);
});

test("Matching ignores case and URL form of the origin remote", async (t) => {
  const f = await fixture({ origin: "git@GitHub.com:Acme/Widget.git" }); t.after(f.cleanup);
  assert.ok(f.host.snapshot().projects.some((p) => p.id === "remote-match"));
});

test("Without a matching Git remote no remote project is visible", async (t) => {
  const f = await fixture({ origin: "https://github.com/someone/else.git" }); t.after(f.cleanup);
  assert.deepEqual(f.host.snapshot().projects.map((p) => p.id), ["local-project"]);
  assert.deepEqual(f.host.snapshot().threads.map((th) => th.id), ["local-thread"]);
});

test("Without any Git remote no remote project is visible", async (t) => {
  const f = await fixture({ origin: null }); t.after(f.cleanup);
  assert.deepEqual(f.host.snapshot().projects.map((p) => p.id), ["local-project"]);
});

test("A remote project whose workspaceRoot equals the local window path is not treated as local", async (t) => {
  // Same path, different repository: path equality alone must not make the remote project visible.
  const mismatched = await fixture({ origin: "https://github.com/someone/else.git", remoteWorkspaceRoot: (repo) => repo }); t.after(mismatched.cleanup);
  assert.deepEqual(mismatched.host.snapshot().projects.map((p) => p.id), ["local-project"]);
  // Same path and same repository: it is visible, but still remote (labelled, and not usable for new local work).
  const matched = await fixture({ remoteWorkspaceRoot: (repo) => repo }); t.after(matched.cleanup);
  const state = matched.host.snapshot();
  assert.equal(state.projects.find((p) => p.id === "remote-match")?.environmentLabel, "Studio Mac");
  await assert.rejects(matched.host.newThread("remote-match"), /Send the first message to start a conversation on another machine/);
  const created = await matched.host.newThread();
  assert.equal(matched.client.commands.findLast((c) => c.type === "thread.create")?.projectId, "local-project");
  assert.ok(created);
});

test("The active remote thread exposes remoteSession and its own providers; local threads do not", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.selectThread("remote-thread");
  let state = f.host.snapshot();
  assert.equal(state.activeThreadId, "remote-thread");
  assert.deepEqual(state.remoteSession, REMOTE);
  assert.equal(state.providers[0]!.displayName, "Remote Kimi");
  assert.deepEqual(state.environments?.rows, [{ environmentId: "studio", label: "Studio Mac", host: "studio.example", status: "connected", expiresAt: null, ignored: false }]);
  await f.host.selectThread("local-thread");
  state = f.host.snapshot();
  assert.equal(state.remoteSession, undefined);
  assert.equal(state.providers[0]!.displayName, provider.displayName);
});

test("An account without an address belongs to its machine: a choice made here never means the one of another machine", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const muse = (name: string) => ({ ...provider, displayName: name, auth: { status: "authenticated" as const }, usageLimits: { checkedAt: "2026-01-01T00:00:00Z", windows: [{ id: "weekly", kind: "weekly" as const, label: "Week", usedPercent: 10 }] } });
  // The hub is this computer's in every conversation, and so are its accounts.
  const hub = { id: "proxy", kind: "cliproxy", label: "Hub", checkedAt: "2026-01-01T00:00:00Z", accounts: [{ id: "work.json", driver: provider.driver, label: "work", usageLimits: muse("").usageLimits }] };
  f.client.config = { ...f.client.config, providers: [muse("Personal")], usageLimitSources: [hub] } as never;
  f.client.remoteProviders = { ...f.client.remoteProviders, providers: [muse("Company")] } as never;
  const account = () => usageAccounts(f.host.snapshot()).find(({ instanceIds }) => instanceIds.length > 0)!;
  const ofHub = () => usageAccounts(f.host.snapshot()).filter(({ instanceIds }) => instanceIds.length === 0).map(({ key, label }) => [key, label]);
  await f.host.chooseMachine("studio"); const inNewChat = account();
  await f.host.selectThread("local-thread"); const local = account(), hubHere = ofHub();
  assert.deepEqual([local.displayName, local.environments[0]!.label], ["Personal", "Audit"]);
  await f.host.selectThread("remote-thread"); const remote = account();
  assert.deepEqual([remote.displayName, remote.environments[0]!.label], ["Company", "Studio Mac"]);
  assert.notEqual(remote.key, local.key);
  assert.equal(hubHere.length, 1); assert.deepEqual(ofHub(), hubHere, "the hub's account stays the same one");
  assert.equal(inNewChat.key, remote.key, "also in a new chat for that machine");
});

const STUDIO = { ...REMOTE, httpBaseUrl: "https://studio.example:8443", enabled: true, expiresAt: null } as const;
const DAY = 24 * 60 * 60 * 1000;

test("environments is omitted without remoteStatuses, and present with empty rows when none are paired", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  f.client.statuses = [];
  const empty = f.host.snapshot().environments;
  assert.deepEqual(empty?.rows, []);
  assert.equal(empty?.indicator, "ok");
  assert.equal("remoteEnvironments" in f.host.snapshot(), false);
  Object.assign(f.client, { remoteStatuses: undefined });
  assert.equal("environments" in f.host.snapshot(), false);
});

test("environments.local describes this computer's server", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const local = f.host.snapshot().environments?.local;
  assert.equal(local?.label, "Audit");
  assert.equal(local?.host, "audit.invalid");
  assert.equal(local?.serverVersion, undefined);
});

test("a machine renamed on its server shows the new name; Rename is offered only where a connected server takes names", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const names = (label: string) => ({ label, capabilities: { environmentName: true } }) as never;
  f.client.config = { ...f.client.config, environment: names("Renamed desk") };
  f.client.remoteProviders = { ...f.client.remoteProviders, environment: names("Studio Mac") };
  f.client.statuses = [{ ...STUDIO, state: "connected" }, { ...STUDIO, environmentId: "b", label: "B", state: "error" }, { ...STUDIO, environmentId: "c", label: "C", state: "connected" }];
  Object.assign(f.client, { settingsWritable: (id: string) => id !== "c" });
  const { local, rows } = f.host.snapshot().environments!;
  assert.equal(local?.label, "Renamed desk"); assert.equal(local?.canRename, true);
  assert.equal(f.host.snapshot().environment?.label, "Renamed desk");
  assert.deepEqual(rows.map((row) => [row.environmentId, row.canRename ?? false]), [["studio", true], ["b", false], ["c", false]]);
});

test("environments rows carry host, status, detail, version and expiry for each machine state", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const soon = Date.now() + 1.5 * DAY;
  f.client.statuses = [
    { ...STUDIO, state: "connected", serverVersion: "1.2.3" },
    { ...STUDIO, environmentId: "b", label: "B", state: "connecting" },
    { ...STUDIO, environmentId: "c", label: "C", state: "error", error: "Connection lost." },
    { ...STUDIO, environmentId: "d", label: "D", state: "connected", expiresAt: soon },
    { ...STUDIO, environmentId: "e", label: "E", state: "expired", error: "This pairing expired. Pair the machine again with a new link." },
    { ...STUDIO, environmentId: "f", label: "F", state: "disabled", enabled: false, error: "ignored text" },
    { ...STUDIO, environmentId: "g", label: "G", state: "connected", enabled: false },
  ];
  const { rows, indicator } = f.host.snapshot().environments!;
  const byId = Object.fromEntries(rows.map((r) => [r.environmentId, r]));
  assert.deepEqual(byId.studio, { environmentId: "studio", label: "Studio Mac", host: "studio.example:8443", serverVersion: "1.2.3", status: "connected", expiresAt: null, ignored: false });
  assert.equal(byId.b!.status, "connecting"); assert.equal(byId.b!.detail, undefined);
  assert.equal(byId.c!.status, "reconnecting"); assert.equal(byId.c!.detail, "Connection lost.");
  assert.equal(byId.d!.status, "expiring"); assert.equal(byId.d!.detail, "Expires in 1 day"); assert.equal(byId.d!.expiresAt, soon);
  assert.equal(byId.e!.status, "expired"); assert.match(byId.e!.detail!, /pairing expired/);
  assert.equal(byId.f!.status, "disabled"); assert.equal(byId.f!.detail, undefined);
  assert.equal(byId.g!.status, "disabled");
  assert.equal(indicator, "error");
});

test("environments indicator follows the worst open problem", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  assert.equal(f.host.snapshot().environments?.indicator, "ok");
  f.client.statuses = [{ ...STUDIO, state: "connecting" }];
  assert.equal(f.host.snapshot().environments?.indicator, "warn");
  f.client.statuses = [{ ...STUDIO, state: "error" }, { ...STUDIO, environmentId: "b", label: "B", state: "connecting" }];
  assert.equal(f.host.snapshot().environments?.indicator, "error");
});

test("a row is ignored only when ignoredStatus equals its current status", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const ignoredOf = (status: Partial<(typeof f.client.statuses)[number]>) => {
    f.client.statuses = [{ ...STUDIO, state: "error", error: "x", ...status }];
    return f.host.snapshot().environments!;
  };
  let env = ignoredOf({ ignoredStatus: "reconnecting" });
  assert.equal(env.rows[0]!.status, "reconnecting");
  assert.equal(env.rows[0]!.ignored, true);
  assert.equal(env.indicator, "ok");
  // A different problem than the one ignored still counts.
  env = ignoredOf({ ignoredStatus: "expiring" });
  assert.equal(env.rows[0]!.ignored, false);
  assert.equal(env.indicator, "error");
  env = ignoredOf({ state: "expired", ignoredStatus: "reconnecting" });
  assert.equal(env.rows[0]!.status, "expired");
  assert.equal(env.rows[0]!.ignored, false);
  assert.equal(env.indicator, "error");
  env = ignoredOf({ state: "expired", ignoredStatus: "expired" });
  assert.equal(env.rows[0]!.ignored, true);
  assert.equal(env.indicator, "ok");
  // Ignored expiring, then the machine reconnects normally with a far expiry: nothing to ignore.
  env = ignoredOf({ state: "connected", expiresAt: Date.now() + 10 * DAY, ignoredStatus: "expiring" });
  assert.equal(env.rows[0]!.status, "connected");
  assert.equal(env.rows[0]!.ignored, false);
  env = ignoredOf({ state: "connected", expiresAt: Date.now() + DAY, ignoredStatus: "expiring" });
  assert.equal(env.rows[0]!.status, "expiring");
  assert.equal(env.rows[0]!.ignored, true);
  assert.equal(env.indicator, "ok");
});

test("An empty thread is never created in a remote project; only a first message launches one", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  // An empty thread is never created on another machine: its first message launches it there.
  await assert.rejects(f.host.newThread("remote-match"), /Send the first message to start a conversation on another machine\./);
  await assert.rejects(f.host.chooseProject("remote-match"), /on another machine\. Choose the machine above the message box/);
  assert.equal(f.client.commands.some((c) => c.type === "thread.create" && c.projectId === "remote-match"), false);
});

test("Saved-turn diffs, file restores and checkout actions are rejected for remote threads", async (t) => {
  const f = await fixture({ withWorktrees: true }); t.after(f.cleanup);
  const message = /is not available for sessions on Studio Mac yet\./;
  await assert.rejects(f.host.prepareTurnDiff("remote-thread", "remote-thread", "item"), /Saved turn diffs is not available for sessions on Studio Mac yet\./);
  await assert.rejects(f.host.restoreFiles("remote-thread", "remote-thread", { itemId: "item" }, [], "everything"), /Restoring files is not available for sessions on Studio Mac yet\./);
  await assert.rejects(f.host.restorePreview("remote-thread", "remote-thread", { itemId: "item" }), /Restoring files is not available/);
  await assert.rejects(f.host.adoptCheckoutBranch("remote-thread"), message);
  await assert.rejects(f.host.switchCheckoutToSessionBranch("remote-thread"), message);
  await assert.rejects(f.host.prepareThreadWorkspace("remote-thread", { type: "main" } as never), /Checkout actions is not available for sessions on Studio Mac yet\./);
  await assert.rejects(f.host.setSessionBranchPolicy("remote-thread", "follow"), message);
  await assert.rejects(f.host.restorePreview("local-thread", "remote-thread", { itemId: "item" }), /Restoring files is not available/);
  assert.equal(f.client.savedDiffRequests.length, 0);
});

test("Sending to a remote thread dispatches through the transport without capturing a local baseline", async (t) => {
  const f = await fixture({ withWorktrees: true }); t.after(f.cleanup);
  await f.host.selectThread("remote-thread");
  await f.host.sendMessage("hello remote", "remote-thread");
  const dispatched = f.client.commands.filter((c) => c.type === "message.dispatch");
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0]!.threadId, "remote-thread");
  assert.equal(dispatched[0]!.text, "hello remote");
  assert.deepEqual(f.client.baselines, []);
  // A local thread still captures its baseline.
  await f.host.selectThread("local-thread");
  await f.host.sendMessage("hello local", "local-thread");
  assert.deepEqual(f.client.baselines, ["local-thread"]);
});

test("Attachments for a remote thread upload and delete against that environment", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.selectThread("remote-thread");
  const remote = await f.host.uploadAttachment("notes.txt", "text/plain", new Uint8Array([1, 2]), undefined, "remote-thread");
  assert.deepEqual(f.client.remoteUploads, [{ name: "notes.txt", environmentId: "studio" }]);
  assert.equal(remote.environmentId, "studio");
  await f.host.releaseAttachment(remote.attachment!.id);
  assert.deepEqual(f.client.remoteDeletes, [{ id: remote.attachment!.id, environmentId: "studio" }]);

  await f.host.selectThread("local-thread");
  const local = await f.host.uploadAttachment("local.txt", "text/plain", new Uint8Array([3]), undefined, "local-thread");
  assert.deepEqual(f.client.remoteUploads[1], { name: "local.txt", environmentId: undefined });
  await f.host.releaseAttachment(local.attachment!.id);
  assert.deepEqual(f.client.remoteDeletes[1], { id: local.attachment!.id, environmentId: undefined });
});

test("Only attachments bound for this computer's server may fall back to a local file path", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.selectThread("local-thread"); assert.equal(f.host.attachmentsAreLocal(), true);
  await f.host.selectThread("remote-thread"); assert.equal(f.host.attachmentsAreLocal(), false);
  f.host.registerView("draft-tab"); assert.equal(f.host.attachmentsAreLocal("draft-tab"), true);
  await f.host.chooseMachine("studio", "draft-tab"); assert.equal(f.host.attachmentsAreLocal("draft-tab"), false);
  // The picker's path fallback also needs Full access, checked by the host itself.
  f.host.registerView("local-draft");
  assert.equal(f.host.localFilePathsAllowed("local-draft"), false);
  await f.host.setModes(undefined, { runtimeMode: "full-access" }, "local-draft");
  assert.equal(f.host.localFilePathsAllowed("local-draft"), true);
  await f.host.setModes(undefined, { runtimeMode: "full-access" }, "draft-tab");
  assert.equal(f.host.localFilePathsAllowed("draft-tab"), false, "a draft on another machine never gets local paths");
});

test("An attachment uploaded for a remote thread is accepted by that thread's send but refused for a local thread", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.selectThread("remote-thread");
  const remote = await f.host.uploadAttachment("notes.txt", "text/plain", new Uint8Array([1, 2]), undefined, "remote-thread");
  await assert.rejects(f.host.sendMessage("wrong target", "local-thread", undefined, "auto", [remote.attachment!.id]), /not available in the current chat/);
  await f.host.sendMessage("right target", "remote-thread", undefined, "auto", [remote.attachment!.id]);
  const sent = f.client.commands.findLast((c) => c.type === "message.dispatch");
  assert.equal(sent?.threadId, "remote-thread");
  assert.equal(sent?.attachments.length, 1);
});

test("Asset URLs are requested with the conversation that displays them", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  const seen: Array<string | undefined> = [];
  f.client.createAssetUrl = async (_resource: never, threadId?: string) => { seen.push(threadId); return { url: "http://127.0.0.1:1/x", expiresAt: Date.now() + 60_000 }; };
  await f.host.selectThread("remote-thread"); publishText(f.client, "remote-thread", "![diagram](assets/diagram.svg)");
  await f.host.chatAsset("remote-thread", { sourceThreadId: "remote-thread", itemId: "text-remote-thread" }, { kind: "media", path: "assets/diagram.svg" });
  assert.deepEqual(seen, ["remote-thread"]);
  // An attached PDF, also when only its name is known, as in a quote of it.
  const projection = await f.client.getThreadProjection("remote-thread"), [row] = projection.visibleTurnItems, file = { type: "file", id: "paper", name: "My paper.PDF", mimeType: "application/pdf", sizeBytes: 9 };
  const item = { ...row!.item, id: "asked", type: "user_message", attachments: [file] } as never, later = { ...row!.item, id: "again", type: "user_message", attachments: [{ ...file, id: "newer" }] } as never;
  f.client.threadHandlers.get("remote-thread")!({ kind: "snapshot", snapshotSequence: 9, projection: { ...projection, turnItems: [item, later], visibleTurnItems: [{ ...row!, sourceItemId: "asked" as never, item }, { ...row!, sourceItemId: "again" as never, item: later }] } });
  const found = f.host.attachedPdf("remote-thread", { name: "My paper.pdf", attachmentId: "paper" }); assert.deepEqual(found, { source: { sourceThreadId: "remote-thread", itemId: "asked" }, attachment: { attachmentId: "paper", name: "My paper.PDF" } });
  await f.host.chatAsset("remote-thread", found!.source, { kind: "attachment", attachmentId: "paper" }); assert.deepEqual(seen, ["remote-thread", "remote-thread"]); assert.equal(f.host.attachedPdf("remote-thread", { name: "other.pdf" }), undefined);
  assert.equal(f.host.attachedPdf("remote-thread", { name: "My paper.pdf" })?.attachment.attachmentId, "newer", "By its name alone, as an agent writes it: the latest"); assert.equal(f.host.attachedPdf("remote-thread", { name: "My paper.pdf", attachmentId: "gone" }), undefined);
});

test("Remote sessions open the web UI under their own environment id", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.selectThread("remote-thread");
  assert.match(f.host.webUiUrl(), /\/studio\/remote-thread$/);
  await f.host.selectThread("local-thread");
  assert.match(f.host.webUiUrl(), /\/audit\/local-thread$/);
});

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));
/**
 * Wait for background host work (remote checkout listing, copying env files) to reach a state.
 * A fixed sleep raced the full suite, where these files run alongside each other and 20ms is not
 * always enough; this keeps the assertions exact while tolerating a loaded machine.
 */
const settledUntil = async (predicate: () => boolean, timeoutMs = 5_000) => {
  const deadline = Date.now() + timeoutMs;
  while (!predicate() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
  await settled();
};

test("A new chat can run on a paired machine with the same repository; its server launches the thread with the first message", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  assert.deepEqual(f.host.snapshot().draft.machines?.map((machine) => [machine.label, machine.local, machine.status]), [["Audit", true, "connected"], ["Studio Mac", false, "connected"]]);
  await f.host.chooseMachine("studio");
  const draft = f.host.snapshot().draft;
  assert.deepEqual([draft.environmentId, draft.projectId, draft.workspaceRoot, draft.workspace], ["studio", "remote-match", "/home/dev/widget", { type: "root" }]);
  assert.equal(f.host.snapshot().providers[0]?.displayName, "Remote Kimi", "the model menu lists that machine's providers");
  await settledUntil(() => (f.host.snapshot().draft.remoteCheckouts?.items.length ?? 0) > 1);
  assert.deepEqual(f.host.snapshot().draft.remoteCheckouts?.items.map((item) => [item.path, item.branch, item.root]), [["/home/dev/widget", "main", true], ["/home/dev/widget-x", "feature/x", false]]);
  await f.host.sendMessage("Hello from here");
  assert.equal(f.client.launches.length, 1);
  const { environmentId, input } = f.client.launches[0]!;
  assert.deepEqual([environmentId, input.projectId, input.workspaceStrategy, input.initialMessage?.text, input.generateTitle], ["studio", "remote-match", { type: "root" }, "Hello from here", true]);
  assert.equal(f.client.commands.some((command) => command.type === "thread.create" || command.type === "message.dispatch"), false, "no empty thread is created first");
  assert.equal(f.host.snapshot().activeThreadId, "launched-1");
  assert.equal(f.host.snapshot().remoteSession?.label, "Studio Mac");
  await assert.rejects(f.host.chooseMachine("audit"), /stays on its machine/);
  // The next new chat in this view starts on the same machine.
  f.host.registerView("next", SIDEBAR_VIEW_ID, false);
  assert.equal(f.host.snapshot("next").draft.environmentId, "studio");
});

test("A first message whose chat is not listed, as the connection went, leaves the view and what came meanwhile in the new chat, also when the tab closes", async (t) => {
  const f = await fixture(); t.after(f.cleanup); const text = (value: string) => ({ text: value, contexts: [] });
  await f.host.chooseMachine("studio");
  for (const listed of [true, false]) for (const closes of [false, true]) {
    const view = `view-${listed}-${closes}`; f.host.registerView(view, SIDEBAR_VIEW_ID, false); await f.host.restoreComposerDraft("new", view);
    f.client.onLaunch = () => { f.host.saveComposerDraft("new", text("begin"), undefined, view, text("later")); if (closes) void f.host.removeView(view); if (!listed) f.client.connected = false; };
    await f.host.sendDraft("begin", undefined, view); f.client.connected = true; const id = `launched-${f.client.launches.length}`;
    if (!closes) {
      assert.deepEqual([f.host.snapshot(view).activeThreadId, f.host.snapshot(view).startedThreadId], listed ? [id, id] : [undefined, undefined]);
      assert.equal(f.host["composerDrafts"].owned(f.host["draftScope"](), "new", view)?.draft.text, "later"); f.host.saveComposerDraft("new", text(""), undefined, view); await f.host.removeView(view); continue;
    }
    f.host.registerView("back", SIDEBAR_VIEW_ID, false); if (listed) await f.host.selectThread(id, "back");
    assert.equal((await f.host.restoreComposerDraft(listed ? id : "new", "back")).draft.text, "later", view); f.host.saveComposerDraft(listed ? id : "new", text(""), undefined, "back"); await f.host.removeView("back");
  }
});

test("While a delivered first message waits for its chat to be listed, a save of the window does not bring it back", async (t) => {
  const f = await fixture(); t.after(f.cleanup); const text = (value: string) => ({ text: value, contexts: [] }), view = "waits";
  await f.host.chooseMachine("studio"); f.host.registerView(view, SIDEBAR_VIEW_ID, false); await f.host.restoreComposerDraft("new", view);
  const picture = await f.host.uploadAttachment("sent.png", "image/png", new Uint8Array([1, 2]), view), now = { ...text("begin"), attachments: [picture] }; f.host.saveComposerDraft("new", now, undefined, view);
  const listed = f.host["shellListsThread"].bind(f.host); f.host["shellListsThread"] = async (...args) => { f.host.saveComposerDraft("new", now, undefined, view, text("later")); void f.host.removeView(view); return listed(...args); };
  await f.host.sendDraft("begin", undefined, view, "auto", [picture.attachment!.id]);
  f.host.registerView("back", SIDEBAR_VIEW_ID, false); await f.host.selectThread("launched-1", "back"); const { draft } = await f.host.restoreComposerDraft("launched-1", "back");
  assert.deepEqual([draft.text, draft.attachments, f.client.remoteDeletes], ["later", undefined, []]); f.host.registerView("empty", SIDEBAR_VIEW_ID, false); await f.host.startNewChat(undefined, "empty"); assert.equal((await f.host.restoreComposerDraft("new", "empty")).draft.text, "");
});

test("New Chat can reuse the secondary sidebar after a remote send or a local session", async (t) => {
  const f = await fixture({ withWorktrees: true, localWorktree: true }); t.after(f.cleanup);
  const id = "chat";
  f.host.registerView(id, SIDEBAR_VIEW_ID, true);
  await f.host.chooseMachine("studio", id);
  assert.equal(await f.host.returnToRemoteDraft(id), false, "leave an open draft alone");
  await f.host.sendMessage("Hello", undefined, id);
  assert.equal(f.host.snapshot(id).activeThreadId, "launched-1");
  for (const session of ["launched-1", "local-thread"]) {
    await f.host.selectThread(session, id);
    if (session === "local-thread") {
      const { draft } = f.host.snapshot(id);
      assert.equal(draft.environmentId, undefined);
      assert.equal(draft.remoteCheckouts, undefined);
      assert.equal(draft.projectId, "local-project");
      assert.equal(draft.workspaceRoot, f.repo);
      const path = join(f.repo, "..", "checkout", "a.ts");
      const reference = f.host.referenceForView({ type: "file", uri: "file://" + path, path, label: path }, id);
      assert.equal(reference.label, "a.ts");
      await f.host.configureWorktree({ type: "new", baseRef: "main" }, "local-project", id);
      await f.host.composerSuggestions("slash-command", "", true, id);
      assert.equal(f.client.providerRefreshes.at(-1)?.cwd, f.repo);
      await f.host.composerSuggestions("path", "src", false, id);
      assert.deepEqual(f.client.pathSearches.filter(search => search.query === "src").map(search => search.cwd), [f.repo]);
      f.host.registerView("next-remote", id, false);
      f.host.beginNewChat("next-remote");
      assert.equal(f.host.snapshot("next-remote").draft.environmentId, "studio");
      assert.deepEqual(f.host.snapshot("next-remote").draft.workspace, { type: "root" });
      f.host.registerView("checkout", id, false);
      f.host.beginNewChat("checkout", "local-project");
      assert.equal(f.host.draftOnOtherMachine("checkout"), false);
      await f.host.configureWorktree({ type: "root" }, "local-project", id);
      await assert.rejects(f.host.configureWorktree({ type: "root" }, "remote-match", id), /another project/);
    }
    assert.equal(await f.host.returnToRemoteDraft(id), true);
    assert.equal(f.host.snapshot(id).activeThreadId, undefined);
    assert.equal(f.host.snapshot(id).draft.environmentId, "studio");
  }
  await f.host.selectThread("local-thread", id);
  await f.host.chooseMachine("studio", id);
  assert.equal(f.host.snapshot(id).activeThreadId, undefined);
  assert.equal(f.host.snapshot(id).draft.environmentId, "studio");
  await f.host.chooseMachine("audit", id);
  assert.equal(f.host.draftOnOtherMachine(id), false);
  assert.equal(f.client.commands.some((command) => command.type === "thread.create"), false);
});

test("A new chat on a paired machine can use its root, one of its worktrees or a new worktree", async (t) => {
  const f = await fixture({ withWorktrees: true }); t.after(f.cleanup);
  await f.host.chooseMachine("studio"); await settledUntil(() => Boolean(f.host.snapshot().draft.remoteCheckouts));
  await assert.rejects(f.host.configureWorktree({ type: "existing", path: "/home/dev/elsewhere" }, "remote-match"), /listed on that machine/);
  await assert.rejects(f.host.configureWorktree({ type: "pr", reference: "12", baseRef: "main" }, "remote-match"), /root checkout, one of its worktrees or a new worktree/);
  await assert.rejects(f.host.configureWorktree({ type: "existing", path: "/home/dev/widget-x" }, "local-project"), /machine this chat runs on/);
  await f.host.configureWorktree({ type: "existing", path: "/home/dev/widget-x", branch: "feature/x" }, "remote-match");
  await f.host.sendMessage("Work in the feature worktree");
  assert.deepEqual(f.client.launches[0]!.input.workspaceStrategy, { type: "existing_worktree", worktreePath: "/home/dev/widget-x", branch: "feature/x" });
  f.host.registerView("tab"); await f.host.chooseMachine("studio", "tab");
  await f.host.configureWorktree({ type: "new", baseRef: "main", branch: "t3/remote", startFromOrigin: true }, "remote-match", "tab");
  await f.host.sendMessage("Start a fresh worktree", undefined, "tab");
  assert.deepEqual(f.client.launches[1]!.input.workspaceStrategy, { type: "worktree", baseRef: "main", branch: "t3/remote", startFromOrigin: true });
});

test("A draft for a machine that dropped is kept and cannot be sent until it reconnects", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.chooseMachine("studio");
  f.client.statuses = [{ ...REMOTE, httpBaseUrl: "https://studio.example", enabled: true, state: "error", error: "offline", expiresAt: null }];
  assert.equal(f.host.snapshot().draft.machines?.find((machine) => !machine.local)?.status, "reconnecting");
  await assert.rejects(f.host.sendMessage("Wait for me"), /Studio Mac is reconnecting\. Your draft is kept/);
  assert.equal(f.client.launches.length, 0);
  assert.equal(f.host.snapshot().draft.environmentId, "studio", "the draft keeps its machine");
});

test("A new chat's attachments and suggestions come from its chosen machine", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.chooseMachine("studio");
  await f.host.uploadAttachment("shot.png", "image/png", new Uint8Array([1, 2, 3]));
  assert.deepEqual(f.client.remoteUploads.map((upload) => upload.environmentId), ["studio"]);
  const paths = await f.host.composerSuggestions("path", "app", false);
  assert.deepEqual(f.client.remoteSearches, [{ environmentId: "studio", cwd: "/home/dev/widget", query: "app" }]);
  assert.deepEqual(paths.map((item) => item.value), ["src/app.ts"]);
  // An existing conversation on that machine searches its own checkout there too, not this computer's server.
  await f.host.chooseMachine("audit"); await f.host.selectThread("remote-thread");
  await f.host.composerSuggestions("path", "app", false);
  assert.equal(f.client.remoteSearches.at(-1)?.environmentId, "studio");
});

test("A new editor tab from a tab bound for another machine opens without an empty local thread", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  f.host.registerView("source"); await f.host.chooseMachine("studio", "source");
  // The editor provider's new-chat sequence: inherit, begin, and skip the up-front thread for another machine.
  f.host.registerView("panel", "source", false); f.host.beginNewChat("panel");
  assert.equal(f.host.draftOnOtherMachine("panel"), true);
  assert.equal(f.host.snapshot("panel").draft.environmentId, "studio");
  await f.host.sendMessage("From the new tab", undefined, "panel");
  assert.equal(f.client.launches.length, 1);
  assert.equal(f.client.commands.some((command) => command.type === "thread.create"), false);
  // A tab opened on an existing conversation never inherits the machine choice.
  f.host.registerView("opened", "source");
  assert.equal(f.host.draftOnOtherMachine("opened"), false);
});

test("Choosing a machine in a new editor tab keeps what was typed and removes the unused local thread", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  f.host.registerView("tab", undefined, false); f.host.beginNewChat("tab");
  const placeholder = await f.host.newThread(undefined, "tab");
  await f.host.composerState(placeholder, true, false, "tab");
  f.host.saveComposerDraft(placeholder, { text: "Typed before choosing", contexts: [] }, undefined, "tab");
  await f.host.chooseMachine("studio", "tab");
  assert.equal(f.host.snapshot("tab").activeThreadId, undefined);
  assert.ok(f.client.commands.some((command) => command.type === "thread.delete" && command.threadId === placeholder), "the placeholder thread is deleted");
  assert.equal((await f.host.restoreComposerDraft("new", "tab")).draft.text, "Typed before choosing");
});

test("A draft whose machine dropped out of reach stays bound to it and never runs here", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.chooseMachine("studio");
  // Reconnecting or an expired pairing drops that machine's shell, so its projects are unknown for a while.
  f.client.projectOwners.delete("remote-match");
  f.client.shell = { ...f.client.shell, snapshotSequence: f.client.shell.snapshotSequence + 1, projects: f.client.shell.projects.filter((project) => project.id !== "remote-match") };
  f.client.statuses = [{ ...REMOTE, httpBaseUrl: "https://studio.example", enabled: true, state: "expired", expiresAt: null }];
  f.client.shellHandler?.({ kind: "snapshot", snapshot: f.client.shell });
  const draft = f.host.snapshot().draft;
  assert.deepEqual([draft.environmentId, draft.projectId, draft.machines?.find((machine) => !machine.local)?.status], ["studio", "remote-match", "expired"]);
  await assert.rejects(f.host.sendMessage("Should wait"), /Your draft is kept/);
  assert.equal(f.client.commands.some((command) => command.type === "thread.create" || command.type === "message.dispatch"), false);
});

/** A window repository with a Git remote, ignored env files, and a paired machine that lacks it. */
async function cloneFixture(t: { after: (fn: () => Promise<void>) => void }) {
  const f = await fixture(); t.after(f.cleanup);
  const { writeFile } = await import("node:fs/promises");
  await writeFile(join(f.repo, ".gitignore"), ".env\n.env.local\nnode_modules/\n");
  await writeFile(join(f.repo, ".env"), "TOKEN=fixture\n"); await writeFile(join(f.repo, ".env.local"), "LOCAL=1\n");
  await mkdir(join(f.repo, "node_modules")); await writeFile(join(f.repo, "node_modules", "big.js"), "x");
  f.client.statuses = [...f.client.statuses, { ...REMOTE_OTHER, httpBaseUrl: "https://devbox.example", enabled: true, state: "connected", expiresAt: null }];
  f.client.shell = { ...f.client.shell, snapshotSequence: f.client.shell.snapshotSequence + 1, projects: f.client.shell.projects.map((project) => project.id === "local-project" ? { ...project, repositoryIdentity: identity("github.com/acme/widget") } : project) };
  f.client.shellHandler?.({ kind: "snapshot", snapshot: f.client.shell });
  return f;
}
const cloneSnapshot = (projectId: string, phase: string, extra: Record<string, unknown> = {}) => ({ projectId, remoteUrl: "https://github.com/acme/widget.git", destinationPath: "/home/dev/widget", repository: { nameWithOwner: "acme/widget" },
  phase, stage: "receiving", percent: 42, detail: null, error: null, startedAt: new Date().toISOString(), endedAt: null, sequence: 1, ...extra });

test("Machines without this repository are offered for cloning, with the reason when they cannot take it", async (t) => {
  const f = await cloneFixture(t);
  const draft = f.host.snapshot().draft;
  assert.deepEqual(draft.addTargets?.map((target) => [target.label, target.available, target.defaultDestination]), [["Dev Box", true, "~/widget"]]);
  assert.deepEqual([draft.cloneSource?.sshUrl, draft.cloneSource?.httpsUrl], ["git@github.com:acme/widget.git", "https://github.com/acme/widget.git"]);
  f.client.access.set("devbox", "permission");
  assert.deepEqual(f.host.snapshot().draft.addTargets?.map((target) => [target.available, target.reason]), [[false, "needs source-control access"]]);
  await assert.rejects(f.host.startClone({ environmentId: "devbox", destinationPath: "~/widget", protocol: "https", files: [] }), /lacks source-control access/);
  assert.deepEqual((await f.host.listCopyableFiles()).map((file) => [file.path, file.checked]), [[".env", true], [".env.local", true]], "ignored folders are skipped whole");
});

test("Cloning onto a machine points the new chat there; sending waits for the clone and the copied env files", async (t) => {
  const f = await cloneFixture(t);
  await f.host.startClone({ environmentId: "devbox", destinationPath: "~/src/widget", protocol: "ssh", files: [".env", "../outside", "node_modules/big.js"] });
  const { input } = f.client.cloneStarts[0]!;
  assert.deepEqual([input.destinationPath, input.remoteUrl, input.protocol, input.title], ["~/src/widget", "git@github.com:acme/widget.git", "ssh", "local"]);
  assert.equal(f.host.snapshot().draft.environmentId, "devbox");
  f.client.cloneHandlers.get("devbox")!([cloneSnapshot(input.projectId, "running")]);
  assert.deepEqual([f.host.snapshot().draft.clone?.phase, f.host.snapshot().draft.clone?.percent, f.host.snapshot().draft.clone?.name], ["running", 42, "acme/widget"]);
  await assert.rejects(f.host.sendMessage("Too early"), /Cloning repository on Dev Box/);
  f.client.cloneHandlers.get("devbox")!([cloneSnapshot(input.projectId, "done", { percent: 100 })]);
  await settledUntil(() => f.client.fileWrites.length > 0);
  assert.deepEqual(f.client.fileWrites.map((write) => [write.cwd, write.relativePath, write.contents]), [["~/src/widget", ".env", "TOKEN=fixture\n"]], "only listed files are copied");
  assert.equal(f.host.snapshot().draft.clone, undefined);
  await f.host.sendMessage("Now it is ready");
  assert.deepEqual([f.client.launches[0]!.environmentId, f.client.launches[0]!.input.projectId], ["devbox", input.projectId]);
});

test("A failed clone can be retried or removed, which returns the chat to this computer", async (t) => {
  const f = await cloneFixture(t);
  await f.host.startClone({ environmentId: "devbox", destinationPath: "~/widget", protocol: "https", files: [] });
  const projectId = f.client.cloneStarts[0]!.input.projectId;
  f.client.cloneHandlers.get("devbox")!([cloneSnapshot(projectId, "failed", { error: "Permission denied (publickey)." })]);
  assert.deepEqual([f.host.snapshot().draft.clone?.phase, f.host.snapshot().draft.clone?.error], ["failed", "Permission denied (publickey)."]);
  await f.host.cloneAction("retry");
  await f.host.cloneAction("remove");
  assert.deepEqual(f.client.cloneActions, [`retry:${projectId}`, `delete:${projectId}`]);
  assert.equal(f.host.snapshot().draft.environmentId, undefined);
});

test("An attachment in the new chat follows it to the machine a clone moves it to", async (t) => {
  const f = await cloneFixture(t);
  f.host.registerView("tab", undefined, false); f.host.beginNewChat("tab");
  await f.host.restoreComposerDraft("new", "tab");
  const file = await f.host.uploadAttachment("shot.png", "image/png", new Uint8Array([1, 2, 3]), "tab");
  f.host.saveComposerDraft("new", { text: "With a picture", contexts: [], attachments: [file] }, undefined, "tab");
  await f.host.startClone({ environmentId: "devbox", destinationPath: "~/widget", protocol: "https", files: [] }, "tab");
  const restored = await f.host.restoreComposerDraft("new", "tab");
  assert.deepEqual([restored.draft.text, restored.draft.attachments?.[0]?.environmentId], ["With a picture", "devbox"]);
  assert.deepEqual(f.client.remoteUploads.map((upload) => upload.environmentId), [undefined, "devbox"], "uploaded again from the kept copy");
});

test("Only regular text files are offered for copying: symlinks, folders and binaries are not", async (t) => {
  const f = await cloneFixture(t);
  const { writeFile, symlink } = await import("node:fs/promises");
  await writeFile(join(f.repo, ".gitignore"), ".env\n.env.local\nnode_modules/\nlinked.env\nfolder-link\nimage.bin\n");
  await symlink("/etc/hostname", join(f.repo, "linked.env")); await symlink(f.repo, join(f.repo, "folder-link"));
  await writeFile(join(f.repo, "image.bin"), new Uint8Array([0x89, 0x50, 0, 1]));
  assert.deepEqual((await f.host.listCopyableFiles()).map((file) => file.path), [".env", ".env.local"]);
});

test("A finished clone that dropped off the machine's list still gets its files, and one bad file does not stop the rest", async (t) => {
  const f = await cloneFixture(t);
  const { rm: remove } = await import("node:fs/promises");
  await f.host.startClone({ environmentId: "devbox", destinationPath: "~/widget", protocol: "https", files: [".env", ".env.local"] });
  const projectId = f.client.cloneStarts[0]!.input.projectId;
  f.client.cloneHandlers.get("devbox")!([cloneSnapshot(projectId, "running")]);
  // The machine was away when the clone finished; it then lists nothing, but has the project.
  f.client.shell = { ...f.client.shell, snapshotSequence: f.client.shell.snapshotSequence + 1, projects: [...f.client.shell.projects, { ...f.client.shell.projects[0]!, id: projectId as never, workspaceRoot: "~/widget" }] };
  f.client.shellHandler?.({ kind: "snapshot", snapshot: f.client.shell });
  await remove(join(f.repo, ".env.local"));
  f.client.cloneHandlers.get("devbox")!([]);
  await settledUntil(() => f.client.fileWrites.length > 0 && f.host.snapshot().draft.clone?.copy?.phase === "failed");
  assert.deepEqual(f.client.fileWrites.map((write) => write.relativePath), [".env"]);
  const clone = f.host.snapshot().draft.clone;
  assert.equal(clone?.copy?.phase, "failed");
  assert.match(clone?.copy?.error ?? "", /^\.env\.local \(/);
});

test("A remote delegated child in another repository is listed and can open through its owner", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  // Exercise shell-only delegatedFrom discovery before the parent is expanded.
  await f.host.selectThread("remote-thread");
  f.client.shell = { ...f.client.shell, snapshotSequence: f.client.shell.snapshotSequence + 1,
    threads: f.client.shell.threads.map(thread => thread.id === "other-thread" ? { ...thread,
      delegatedFrom: { environmentId: "audit", threadId: ThreadId.make("local-thread"), title: "local thread" } as never,
      activityRunStatus: "running" as const } : thread) };
  f.client.shell = { ...f.client.shell, threads: [...f.client.shell.threads, {
    ...f.client.shell.threads.find(thread => thread.id === "other-thread")!, id: ThreadId.make("remote-grandchild"), delegatedFrom: undefined,
    lineage: { ...v2ThreadShell.lineage, parentThreadId: ThreadId.make("other-thread"), relationshipToParent: "subagent" },
  } as never] };
  f.client.threadOwners.set("remote-grandchild", REMOTE_OTHER);
  f.client.shellHandler!({ kind: "snapshot", snapshot: f.client.shell });
  const snapshot = f.host.snapshot();
  const parent = snapshot.threads.find(thread => thread.id === "local-thread")!;
  assert.equal(parent.remoteSubagents?.[0]?.threadId, "other-thread");
  assert.equal(parent.remoteSubagents?.[0]?.environmentId, "devbox");
  const { sessionTree } = await import("../shared/sessionTree.js");
  const child = sessionTree(snapshot.threads).find(node => node.thread.id === parent.id)!.children[0]!.thread;
  assert.equal(child.id, "other-thread");
  const nested = sessionTree(snapshot.threads).find(node => node.thread.id === parent.id)!.children[0]!.children;
  assert.equal(nested[0]!.thread.id, "remote-grandchild");
  assert.equal(child.activityRunStatus, "running");
  assert.equal(child.readOnlyHint, undefined);
  f.client.statuses.push({ ...REMOTE_OTHER, httpBaseUrl: "https://devbox.example", enabled: true, state: "connected", expiresAt: null });
  await f.host.selectThread(child.id);
  assert.equal(f.host.snapshot().remoteSession?.environmentId, "devbox");
});

test("A remote delegated child stays nested when its loaded parent's windowed history omits the task", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  // A long parent's projection only carries active tasks and tasks from recent runs.
  await f.host.selectThread("local-thread");
  f.client.shell = { ...f.client.shell, snapshotSequence: f.client.shell.snapshotSequence + 1,
    threads: f.client.shell.threads.map(thread => thread.id === "other-thread" ? { ...thread,
      delegatedFrom: { environmentId: "audit", threadId: ThreadId.make("local-thread"), title: "local thread" } as never,
      status: "completed" as const } : thread) };
  f.client.shellHandler!({ kind: "snapshot", snapshot: f.client.shell });
  const snapshot = f.host.snapshot();
  assert.equal(snapshot.activeThreadId, "local-thread");
  const parent = snapshot.threads.find(thread => thread.id === "local-thread")!;
  assert.deepEqual(parent.remoteSubagents?.map(task => [task.environmentId, task.threadId]), [["devbox", "other-thread"]]);
  const { sessionTree } = await import("../shared/sessionTree.js");
  const roots = sessionTree(snapshot.threads);
  assert.ok(!roots.some(node => node.thread.id === "other-thread"), "the child is not a top-level conversation");
  assert.equal(roots.find(node => node.thread.id === parent.id)!.children[0]?.thread.id, "other-thread");
});

test("The Machines list shows where this project is and adds it to a machine without moving any chat", async (t) => {
  const f = await cloneFixture(t);
  const before = f.host.snapshot().projectMachines;
  assert.equal(before?.title, "local");
  assert.deepEqual(before?.targets.map((target) => [target.environmentId, target.available, target.defaultDestination]), [["devbox", true, "~/widget"]]);
  f.host.registerView("tab-one");
  assert.equal(f.host.snapshot("tab-one").projectMachines, undefined, "only the sidebar reports it");
  await f.host.cloneToMachine({ environmentId: "devbox", destinationPath: "~/src/widget", protocol: "https", files: [".env"] });
  const { input } = f.client.cloneStarts[0]!;
  assert.deepEqual([input.destinationPath, input.remoteUrl], ["~/src/widget", "https://github.com/acme/widget.git"]);
  assert.equal(f.host.snapshot().draft.environmentId, undefined, "the sidebar's new chat stays on this computer");
  f.client.cloneHandlers.get("devbox")!([cloneSnapshot(input.projectId, "running")]);
  const running = f.host.snapshot().projectMachines!;
  assert.deepEqual([running.clones[0]?.environmentId, running.clones[0]?.percent], ["devbox", 42]);
  assert.deepEqual(running.targets, [], "a machine being cloned onto is not offered again");
  f.client.cloneHandlers.get("devbox")!([cloneSnapshot(input.projectId, "failed", { error: "Permission denied (publickey)." })]);
  assert.equal(f.host.snapshot().projectMachines!.clones[0]?.phase, "failed");
  await f.host.machineCloneAction("devbox", "retry");
  await f.host.machineCloneAction("devbox", "remove");
  assert.deepEqual(f.client.cloneActions, [`retry:${input.projectId}`, `delete:${input.projectId}`]);
  assert.deepEqual(f.host.snapshot().projectMachines!.clones, []);
});


test("sidebar checkout refresh reads each remote server and preserves cached rows on disconnect", async (t) => {
  const f = await fixture(); t.after(f.cleanup);
  await f.host.refreshSidebarRemoteCheckouts();
  const snapshot = f.host.snapshot();
  assert.equal(snapshot.projects.find((project) => project.id === "remote-match")?.environmentId, "studio");
  assert.equal(snapshot.machineCheckouts?.studio?.items[0]?.repositoryId, "github.com/acme/widget");
  assert.ok(snapshot.machineCheckouts?.studio?.items.some((item) => item.path === "/home/dev/widget-x"));
  f.host.registerView("checkout-editor");
  assert.equal(f.host.snapshot("checkout-editor").machineCheckouts, undefined, "checkout snapshots stay out of editor views");
  f.client.statuses = f.client.statuses.map((entry) => entry.environmentId === "studio" ? { ...entry, state: "error" } : entry);
  await f.host.refreshSidebarRemoteCheckouts();
  assert.match(f.host.snapshot().machineCheckouts!.studio!.error!, /disconnected/);
  assert.ok(f.host.snapshot().machineCheckouts!.studio!.items.some((item) => item.path === "/home/dev/widget-x"));
});

test("Refreshing the sidebar drops checkout listings of machines that are no longer paired", async (t) => {
  const f = await cloneFixture(t);
  (f.host as unknown as { remoteCheckouts: Map<string, unknown> }).remoteCheckouts.set("gone-machine\0p", { loading: false, items: [], branches: [] });
  await f.host.refreshSidebarRemoteCheckouts();
  assert.equal((f.host as unknown as { remoteCheckouts: Map<string, unknown> }).remoteCheckouts.has("gone-machine\0p"), false);
});

test("side chat capability and fork, first message, and reference use the parent's paired environment", async t => {
  const { host, client, cleanup } = await fixture(); t.after(cleanup);
  client.remoteProviders = { ...client.remoteProviders, environment: { capabilities: { repositoryIdentity: false, sideChats: true } } as NonNullable<NonNullable<HostTransport["config"]>["environment"]> };
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
    threads: client.shell.threads.map(thread => thread.id === "remote-thread" ? { ...thread, latestUserMessageAt: v2ThreadShell.updatedAt } : thread) };
  client.shellHandler?.({ kind: "snapshot", snapshot: client.shell });
  await host.selectThread("remote-thread");
  assert.equal(host.snapshot().threads.find(thread => thread.id === "remote-thread")?.sideChatBlock, undefined);
  const id = await host.sendMessage("/side question on Studio", "remote-thread");
  assert.ok(id);
  assert.deepEqual(client.remoteCommands.map(({ environmentId, command }) => [environmentId, (command as { type: string }).type]),
    [["studio", "thread.fork"], ["studio", "message.dispatch"]]);
  assert.equal(host.snapshot().threads.find(thread => thread.id === id)?.parentThreadId, "remote-thread");
  const mention = (await host.composerSuggestions("path", "side", false)).find(item => item.kind === "thread");
  assert.equal(mention?.threadContext?.environmentId, "studio");
  await host.selectThread(id);
  assert.equal(host.sideChatContext(SIDEBAR_VIEW_ID, id).record.environmentId, "studio");
});

async function machineFixture(t: { after(run: () => unknown): void }, serverVersion = "0.1.18-rev.3", fork: boolean | (() => boolean) = true) {
  const f = await fixture({ fork, localIdentity: true }); t.after(f.cleanup);
  f.client.config = { ...f.client.config, environment: { ...f.client.config.environment, serverVersion, capabilities: { repositoryIdentity: true, fileAttachments: { maxUploadBytes: 100 } } } as never };
  const contents: Record<string, string> = { "/src/app.ts": "const app = 1;" };
  const web = createServer((request, response) => { const body = contents[request.url!]; response.writeHead(body === undefined ? 404 : 200, { "content-type": "text/plain; charset=utf-8" }); response.end(body); });
  await new Promise<void>((resolve) => web.listen(0, "127.0.0.1", resolve)); t.after(() => web.close());
  f.client.assetOrigin = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
  f.client.remoteFiles = { "/home/dev/widget/src/app.ts": { kind: "file", byteLength: 14 } };
  await f.host.selectThread("local-thread");
  const [found] = await f.host.composerSuggestions("path", ":file{studio mac} app", false), record = found!.machineFile!;
  return { ...f, contents, found: found!, record, text: `Read [app](t3-context://v1/environment/${record.contextId})`,
    send: (text: string) => f.host.sendDraft(text, "local-thread", SIDEBAR_VIEW_ID, "auto", [], undefined, undefined, undefined, false, [record]) };
}
const sentMessage = (client: RemoteTransport) => client.commands.findLast((command) => command.type === "message.dispatch") as unknown as { text: string; attachments: Array<{ id: string; name: string; type: string; mimeType: string }>; context?: { records: Array<Record<string, unknown> & { kind: string; contextId: string; file?: { copy?: { contextId: string; name: string } } }> } } | undefined;

test("The @ menu offers the chat's machine and the others, and searches the same project there", async (t) => {
  const f = await machineFixture(t);
  assert.deepEqual(f.host.mentionScope().machines.map(({ name, here, connected, hasProject }) => [name, here, connected, hasProject]), [[f.host.snapshot().environment!.label, true, true, true], ["Studio Mac", false, true, true]]);
  assert.deepEqual(f.client.remoteSearches.at(-1), { environmentId: "studio", cwd: "/home/dev/widget", query: "app" });
  assert.deepEqual([f.found.kind, f.found.label, f.found.description], ["file", "app.ts", "src"]);
  assert.deepEqual(f.record.file, { cwd: "/home/dev/widget", path: "src/app.ts", kind: "file", machine: "Studio Mac" });
  assert.deepEqual(await f.host.composerSuggestions("path", ":", false), []);
  const elsewhere = async () => (await f.host.composerSuggestions("path", ":project ", false)).flatMap(({ machineFile }) => machineFile ? [machineFile] : []); assert.deepEqual((await elsewhere()).map(({ environmentId, file }) => [environmentId, file]), [["studio", { cwd: "/home/dev/", path: "widget", kind: "directory", machine: "Studio Mac" }]]);
  assert.equal(await f.host.machineFileState((await elsewhere())[0]!), "folder");
  await assert.rejects(f.host.composerSuggestions("path", ":file{Nowhere} app", false), /No machine is called Nowhere/);
  f.client.readable = false; await assert.rejects(f.host.composerSuggestions("path", ":file{Studio Mac} app", false), /cannot read files on Studio Mac/); assert.equal(await f.host.machineFileState(f.record), "denied"); f.client.readable = true;
  f.client.statuses = [{ ...f.client.statuses[0]!, state: "error" }];
  assert.equal(f.host.mentionScope().machines[1]!.connected, false); assert.deepEqual(await elsewhere(), []); await assert.rejects(f.host.composerSuggestions("path", ":file{Studio Mac} app", false), /Studio Mac is not connected/);
});
test("An older T3 Code would lose the file, so its chats offer no other machine", async (t) => {
  const f = await fixture({ fork: true, localIdentity: true }); t.after(f.cleanup); await f.host.selectThread("local-thread");
  f.client.config = { ...f.client.config, environment: { ...f.client.config.environment, serverVersion: "0.1.18-rev.2", capabilities: {} } as never };
  assert.deepEqual(f.host.mentionScope().machines, []); assert.deepEqual(f.host.mentionScope().kinds.slice(0, 1), ["file"]);
  assert.equal((await f.host.composerSuggestions("path", ":project ", false)).some(({ machineFile }) => machineFile), false);
});
test("With fork features off, or for an older T3 Code, a search on another machine is refused whatever the page asks", async (t) => {
  let fork = true;
  const f = await machineFixture(t, "0.1.18-rev.3", () => fork), asked = () => f.client.remoteSearches.length, before = asked();
  fork = false;
  assert.deepEqual(f.host.mentionScope().machines, []); await assert.rejects(f.host.composerSuggestions("path", ":file{Studio Mac} app", false), /No machine is called Studio Mac/); assert.equal(asked(), before);
  fork = true; f.client.config = { ...f.client.config, environment: { ...f.client.config.environment, serverVersion: "0.1.18-rev.2" } as never };
  await assert.rejects(f.host.composerSuggestions("path", ":file{Studio Mac} app", false), /No machine is called Studio Mac/); assert.equal(asked(), before);
});
test("A message takes a copy of the file as it is now, and names machine and folder", async (t) => {
  const f = await machineFixture(t); await f.send(f.text);
  const sent = sentMessage(f.client)!, [record, copy] = sent.context!.records;
  assert.deepEqual(f.client.assets, [{ _tag: "draft-workspace-file", cwd: "/home/dev/widget", path: "src/app.ts", disposition: "attachment" }]);
  assert.deepEqual(sent.attachments.map(({ name, type, mimeType }) => [name, type, mimeType]), [["Studio Mac - src - app.ts", "file", "text/plain"]]);
  assert.deepEqual(record!.file, { ...f.record.file, copy: { contextId: copy!.contextId, name: "Studio Mac - src - app.ts" } });
  assert.deepEqual([copy!.kind, copy!.attachmentId], ["file", sent.attachments[0]!.id]);
  assert.equal(f.client.remoteUploads.length, 1); assert.notEqual(f.client.remoteUploads[0]!.environmentId, "studio", "The copy goes to the chat's own machine");
  assert.deepEqual(f.client.remoteDeletes, [], "What was sent stays");
});
test("A file too large, empty or a folder goes as its path only", async (t) => {
  const f = await machineFixture(t), path = "/home/dev/widget/src/app.ts";
  for (const [entry, state] of [[{ kind: "file", byteLength: 101 }, "large"], [{ kind: "file", byteLength: 0 }, "empty"], [{ kind: "directory" }, "folder"]] as const) {
    f.client.remoteFiles[path] = entry; assert.equal(await f.host.machineFileState(f.record), state);
    await f.send(f.text); const sent = sentMessage(f.client)!; assert.deepEqual(sent.context!.records, [f.record]); assert.equal(sent.attachments?.length ?? 0, 0);
  }
  assert.equal(f.client.assets.length, 0);
});
test("Nothing is sent, and no copy is left, when the file cannot be had", async (t) => {
  const f = await machineFixture(t), count = () => f.client.commands.filter((command) => command.type === "message.dispatch").length;
  const refused = async (reason: RegExp) => { await assert.rejects(f.send(f.text), reason); assert.equal(count(), 0); };
  f.contents["/src/app.ts"] = "x".repeat(101); await refused(/app\.ts could not be copied from Studio Mac\. Try again\./);
  delete f.contents["/src/app.ts"]; await refused(/could not be copied/);
  f.client.remoteFiles = {}; await refused(/app\.ts is no longer on Studio Mac\./); assert.equal(await f.host.machineFileState(f.record), "missing");
  await assert.rejects(f.host.sendDraft(f.text, "local-thread", SIDEBAR_VIEW_ID, "auto", [], undefined, undefined, undefined, false, [{ ...f.record, file: { ...f.record.file, cwd: "/home/dev" } }]), /no longer on Studio Mac/); assert.equal(count(), 0);
  f.client.readable = false; await refused(/cannot read files on Studio Mac/); f.client.readable = true;
  f.client.statuses = [{ ...f.client.statuses[0]!, state: "error" }]; assert.equal(await f.host.machineFileState(f.record), "away"); await refused(/Studio Mac is not connected, so app\.ts cannot be copied/);
  assert.deepEqual(f.client.remoteUploads, []);
  await f.host.sendDraft("Without it", "local-thread", SIDEBAR_VIEW_ID, "auto", [], undefined, undefined, undefined, false, [f.record]); assert.equal(count(), 1, "A chip that was taken out asks for nothing");
});
test("A copy goes again when its message could not be sent", async (t) => {
  const f = await machineFixture(t); f.client.failNextDispatch = "refused"; await assert.rejects(f.send(f.text), /refused/);
  assert.equal(f.client.remoteUploads.length, 1); assert.equal(f.client.remoteDeletes.length, 1);
});
test("Links to projects and files of a Windows machine keep its own paths, and open the local copy", async (t) => {
  const f = await fixture({ remoteWorkspaceRoot: () => "D:\\work\\my widget" }); t.after(f.cleanup); await f.host.selectThread("remote-thread");
  const [project] = await f.host.composerSuggestions("path", ":project widget", false), file = (await f.host.composerSuggestions("path", "app", false)).find(({ kind }) => kind === "file");
  assert.deepEqual([project!.value, project!.uri], ["D:/work/my widget/", "file:///D:/work/my%20widget/"]);
  assert.equal(file!.uri, "file:///D:/work/my%20widget/src/app.ts");
  const opens = (href: string) => f.host.localPathForThread("remote-thread", resolveChatFileLink(href, f.host.workspaceForThread("remote-thread") ?? null, null).path);
  assert.deepEqual([project!.uri!, file!.uri!, "d:/Work/my widget/src/app.ts", "src/app.ts", "file:///D:/work/elsewhere/a.ts"].map(opens), [f.repo, join(f.repo, "src/app.ts"), join(f.repo, "src/app.ts"), join(f.repo, "src/app.ts"), "D:\\work\\elsewhere\\a.ts"]);
});
