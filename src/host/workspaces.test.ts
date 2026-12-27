import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SERVER_SETTINGS, ServerSettingsPatch } from "@t3tools/contracts/settings";
import { type EverywhereSettings } from "@t3tools/contracts/everywhereSettings";
import { mergeEverywhere } from "@t3tools/shared/everywhereSettings";
import * as Schema from "effect/Schema";
import { v2Project, v2ThreadShell } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { FakeTransport, harness, provider } from "./testing/fakeTransport.js";
import { CloneFailure } from "./localClone.js";

const repository = (name: string) => ({ canonicalKey: `github.com/team/${name}`, owner: "team", name, displayName: `team/${name}`, rootPath: `/code/${name}`, locator: { source: "git-remote", remoteName: "origin", remoteUrl: `git@github.com:team/${name}.git` } });
const project = (id: string, title: string, fields: object = {}) => ({ ...v2Project, id, title, workspaceRoot: `/code/${title}`, ...fields }) as never;
const encode = Schema.encodeUnknownSync(Schema.toCodecJson(ServerSettingsPatch) as unknown as Schema.Encoder<unknown>);

async function setup(options: { roots?: () => string[]; on?: () => boolean; open?: () => string | undefined } = {}) {
  const client = new FakeTransport(), patches: EverywhereSettings[] = [];
  const machine = (everywhere: EverywhereSettings = {}) => ({ providers: [provider], environment: { environmentId: "audit", label: "Audit", serverVersion: "0.1.17-rev.7", capabilities: { repositoryIdentity: true, everywhereSettings: true, projectCloneTracking: true } }, settings: { ...DEFAULT_SERVER_SETTINGS, everywhere } });
  client.config = machine() as never;
  client.shell = { ...client.shell, projects: [project("app", "app", { repositoryIdentity: repository("app") }), project("docs", "docs"), project("site-there", "site", { repositoryIdentity: repository("site") }), project("app-there", "app", { repositoryIdentity: repository("app"), workspaceRoot: "/home/app" })],
    threads: ["app", "docs", "site-there", "app-there"].map((id) => ({ ...v2ThreadShell, id: `t-${id}`, projectId: id })) as never };
  const remote = new Set(["site-there", "app-there"]), laptop = { environmentId: "laptop", label: "Laptop" };
  const clones: { handler?: (list: ReadonlyArray<object>) => void; retried: string[]; started: Array<{ projectId: string; destinationPath: string; remoteUrl: string }>; deleted: string[] } = { retried: [], started: [], deleted: [] };
  Object.assign(client, {
    projectEnvironment: (id?: string) => id && remote.has(id) ? laptop : undefined, threadEnvironment: (id?: string) => id && remote.has(id.slice(2)) ? laptop : undefined,
    remoteStatuses: () => [{ ...laptop, enabled: true, state: "connected", httpBaseUrl: "http://laptop.invalid", expiresAt: null }], configForEnvironment: () => null,
    updateSettings: async (patch: { everywhere: EverywhereSettings }) => { encode(patch); patches.push(patch.everywhere); client.config = machine(mergeEverywhere((client.config!.settings as { everywhere: EverywhereSettings }).everywhere, patch.everywhere, Date.now())) as never; client.onConfig?.(client.config as never); },
    localCalls: () => ({
      subscribeProjectClones: async (handler: typeof clones.handler) => { clones.handler = handler!; handler!([]); return async () => {}; }, cancelProjectClone: async (projectId: string) => { clones.handler!([{ projectId, phase: "cancelled", startedAt: "1" }]); return { applied: true }; },
      retryProjectClone: async (projectId: string) => { clones.retried.push(projectId); return { applied: true }; }, deleteProject: async (projectId: string) => { clones.deleted.push(projectId); },
      startProjectClone: async (input: (typeof clones.started)[number]) => { clones.started.push(input); return { projectId: input.projectId, cwd: input.destinationPath.replace("~", "/home/me") }; },
    }),
  });
  const { host } = await harness({ workspaceRoots: options.roots ?? (() => []), forkFeaturesEnabled: options.on ?? (() => true), ...(options.open ? { openWorkspaceId: options.open } : {}) } as never, client);
  return { host, client, patches, clones };
}
const names = (host: Awaited<ReturnType<typeof setup>>["host"]) => host.snapshot().fork?.workspaces?.map(({ id: _, ...entry }) => entry);

test("Fork features group projects over machines, and off nothing of it is sent", async () => {
  let on = true, roots: string[] = [];
  const { host } = await setup({ on: () => on, roots: () => roots });
  assert.deepEqual(host.snapshot().fork?.groups.map(({ title, projectIds }) => [title, projectIds]), [["app", ["app", "app-there"]], ["docs", ["docs"]], ["site", ["site-there"]]]);
  assert.equal(host.snapshot().fork?.window, "none");
  assert.throws(() => host.projectFolder(host.snapshot().fork!.groups[2]!.id), /no folder on this computer/);
  roots = ["/code/app", "/code/docs"]; await host.workspaceChanged(); assert.equal(host.snapshot().fork?.window, "several");
  roots = ["/code/docs"]; await host.workspaceChanged(); assert.equal(host.snapshot().fork?.window, "one");
  on = false; host.refreshAppearance(); assert.equal("fork" in host.snapshot(), false);
  await host.dispose();
});

test("Workspaces are made, changed and deleted as T3 Code's own entries", async () => {
  let open: string | undefined;
  const { host, client, patches } = await setup({ open: () => open });
  const rows = host.workspaces.all().rows;
  const id = await host.workspaces.create("Release", rows.filter((row) => row.name !== "docs"));
  assert.ok(Object.keys(patches[0]!).every((key) => key.startsWith(`workspace.${id}.`)));
  assert.equal(patches[0]![`workspace.${id}.pins`]?.value, false, "The main window's pins are not copied into a new workspace, as in the app");
  assert.deepEqual(names(host), [{ name: "Release", projects: ["app", "site"], missing: ["site"] }]);
  open = id; assert.equal(host.snapshot().fork?.workspaces?.[0]?.here, true);
  // Its machine goes away: the project stays when something else is saved.
  client.shell = { ...client.shell, projects: client.shell.projects.filter((entry) => entry.id !== "site-there") }; client.remoteStatuses = () => [];
  await host.refreshWorktrees();
  const view = host.workspaces.view(id)!;
  assert.deepEqual(view.away.map((entry) => entry.name), ["site"]);
  await host.workspaces.edit(id, "Release 2", view.rows.map((row) => ({ ...row, ticked: row.name === "docs" })));
  assert.deepEqual(names(host), [{ name: "Release 2", projects: ["docs", "site"], missing: ["site"], here: true }]);
  // Two windows: what the other one changed since this one showed its list stays.
  const stale = host.workspaces.view(id)!; assert.deepEqual(stale.rows.map((row) => [row.name, row.held]), [["app", false], ["docs", true]]);
  await host.workspaces.edit(id, "Theirs", stale.rows.map((row) => ({ ...row, ticked: row.name === "app" })));
  await host.workspaces.edit(id, undefined, stale.rows.map((row) => ({ ...row, ticked: row.held })));
  assert.deepEqual(names(host), [{ name: "Theirs", projects: ["app", "site"], missing: ["site"], here: true }]);
  // Taking out the last project the other window left would make it empty.
  const last = host.workspaces.view(id)!; await host.workspaces.edit(id, undefined, last.rows.map((row) => ({ ...row, ticked: row.name === "docs" })), last.away.flatMap(({ keys }) => keys));
  await assert.rejects(host.workspaces.edit(id, undefined, host.workspaces.view(id)!.rows.map((row) => ({ ...row, ticked: false }))), /Nothing would be left/);
  await host.workspaces.delete(id); assert.deepEqual(names(host), []);
  await assert.rejects(host.workspaces.edit(id, "x", []), /deleted/);
  await host.dispose();
});

test("Copying a project here reports progress, can be cancelled and tried again", async () => {
  const { host, client, clones } = await setup(), progress: Array<number | null> = [], stop = new AbortController();
  assert.match(host.localCloneDestination("git@github.com:team/site.git"), /site$/);
  const input = { title: "site", url: "git@github.com:team/site.git", destination: "~/code/site" };
  const running = host.cloneHere(input, ({ percent }) => progress.push(percent), stop.signal);
  while (!clones.started.length) await new Promise((resolve) => setImmediate(resolve));
  const projectId = clones.started[0]!.projectId;
  clones.handler!([{ projectId, phase: "running", stage: "receiving", percent: 40, startedAt: "1" }]); stop.abort();
  const failure = await running.catch((cause: unknown) => cause) as CloneFailure;
  assert.ok(failure instanceof CloneFailure); assert.deepEqual([failure.attempt, progress], [{ projectId, startedAt: "1" }, [40]]);
  const again = host.cloneHere(input, () => {}, new AbortController().signal, failure.attempt);
  while (!clones.retried.length) await new Promise((resolve) => setImmediate(resolve));
  client.shell = { ...client.shell, projects: [...client.shell.projects, project(projectId, "site", { workspaceRoot: "/home/me/code/site", repositoryIdentity: repository("site") })] };
  clones.handler!([{ projectId, phase: "failed", error: "The old one", startedAt: "1" }]); clones.handler!([{ projectId, phase: "done", startedAt: "2" }]);
  assert.deepEqual(await again, { projectId, folder: "/home/me/code/site" });
  assert.deepEqual(clones.deleted, []);
  await host.dispose();
});

test("A new chat from a project row starts on the machine that has the project", async () => {
  const { host } = await setup();
  host.registerView("tab", undefined, false); host.beginNewChat("tab", "site-there");
  const { draft } = host.snapshot("tab");
  assert.deepEqual([draft.environmentId, draft.projectId], ["laptop", "site-there"]);
  host.registerView("other", "tab", false); host.beginNewChat("other", "docs");
  assert.deepEqual([host.snapshot("other").draft.environmentId, host.snapshot("other").draft.projectId], [undefined, "docs"]);
  await host.dispose();
});
