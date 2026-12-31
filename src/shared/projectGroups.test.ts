import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { type RepositoryIdentity } from "@t3tools/contracts/environment";
import { projectGroups, sessionsTabName, sidebarTabs, type ForkState } from "./projectGroups.js";
import { projectChanges, projectRows, type MachineProject } from "./workspaceProjects.js";
import { activeOrder, groupByProject, nextActiveSession, sessionInbox } from "./sessionTree.js";
import type { ThreadSummary } from "./bridge.js";

const repository = (name: string, rootPath: string, owner = "team"): RepositoryIdentity => ({ canonicalKey: `github.com/${owner}/${name}`, owner, name, displayName: `${owner}/${name}`, rootPath,
  locator: { source: "git-remote", remoteName: "origin", remoteUrl: `https://github.com/${owner}/${name}.git` } } as RepositoryIdentity);
const project = (id: string, title: string, fields: Partial<MachineProject> = {}): MachineProject => ({ environmentId: EnvironmentId.make("here"), id: ProjectId.make(id), title, workspaceRoot: `/code/${title}`, archivedAt: null, ...fields });
const away = { environmentId: EnvironmentId.make("laptop") };
const thread = (id: string, projectId: string, fields: Partial<ThreadSummary> = {}): ThreadSummary => ({ id, projectId, title: id, status: "idle", modelSelection: { instanceId: "codex", model: "test" }, runtimeMode: "auto", interactionMode: "default", updatedAt: "2026-10-06T00:00:00Z", archived: false, pinned: false, activeRunId: null, ...fields } as ThreadSummary);

test("A project is one group over all its machines, named and ordered, with no project last", () => {
  const groups = projectGroups([
    project("scratch", "No project", { isScratch: true }), project("tool-there", "tool", { ...away, repositoryIdentity: repository("tool", "/home/tool") }),
    project("tool-here", "tool", { repositoryIdentity: repository("tool", "/code/tool") }), project("notes-there", "notes", away), project("notes-here", "notes"),
    project("only-there", "Paper", away),
  ], "here");
  assert.deepEqual(groups.map(({ title, projectIds, newChatIn, folder, noProject }) => [title, projectIds, newChatIn, folder, noProject]), [
    ["notes", ["notes-there", "notes-here"], "notes-here", "/code/notes", undefined], ["Paper", ["only-there"], "only-there", undefined, undefined],
    ["tool", ["tool-there", "tool-here"], "tool-here", "/code/tool", undefined], ["No project", ["scratch"], undefined, undefined, true]]);
});

test("Namesakes stay apart and say what differs", () => {
  const { rows } = projectRows([project("a", "tool", { repositoryIdentity: repository("tool", "/code/tool") }), project("b", "tool", { workspaceRoot: "/code/fork", repositoryIdentity: repository("tool", "/code/fork", "me") }),
    project("c", "notes", { workspaceRoot: "/one/notes" }), project("d", "notes", { workspaceRoot: "/two/notes" })]);
  assert.deepEqual(rows.map((row) => [row.name, row.difference]), [["notes", "/one/notes"], ["notes", "/two/notes"], ["tool", "me"], ["tool", "team"]]);
});

test("The list shows what waits, then pins, then projects, and send-and-next follows it", () => {
  const groups = projectGroups([project("one", "alpha"), project("two", "beta"), project("none", "No project", { isScratch: true })], "here");
  const asks = { request: { kind: "input" as const, since: "2026-10-06T00:00:00Z" } };
  const threads = [thread("loose", "none"), thread("b", "two"), thread("a", "one"), thread("pin", "two", { pinned: true }), thread("wait", "two", { ...asks, pinned: true }), thread("lost", "elsewhere"), thread("old", "one", { settled: true })];
  const inbox = sessionInbox(threads), order = activeOrder(inbox, groups);
  assert.deepEqual([order.waiting.map(({ node }) => node.thread.id), order.pinned.map((node) => node.thread.id), order.projects!.map(({ group, nodes }) => [group.title, nodes.map((node) => node.thread.id)])],
    [["wait"], ["pin"], [["alpha", ["a"]], ["beta", ["b"]], ["No project", ["loose"]], ["Other", ["lost"]]]]);
  assert.deepEqual(groupByProject(inbox.settled, groups).map(({ group }) => group.title), ["alpha"]);
  const walk = ["wait"]; for (let next; (next = nextActiveSession(threads, walk.at(-1)!, "date-desc", groups));) walk.push(next);
  assert.deepEqual(walk, ["wait", "pin", "a", "b", "loose", "lost"]);
});

test("The tabs and the name of the first one follow the window", () => {
  const state = (window: ForkState["window"], here = false): ForkState => ({ window, groups: [], workspaces: [{ id: "w", name: "W", projects: [], missing: [], ...(here ? { here } : {}) }] });
  const tabs = (fork?: ForkState) => [sessionsTabName(fork ? { fork } : {}), ...sidebarTabs(fork).slice(1)];
  assert.deepEqual(tabs(), ["Sessions", "worktrees", "tasks"]);
  assert.deepEqual(tabs(state("none")), ["Projects", "workspaces", "tasks"]);
  assert.deepEqual(tabs(state("several")), ["Projects", "workspaces", "worktrees", "tasks"]);
  assert.deepEqual(tabs(state("one")), ["Sessions", "worktrees", "tasks"]);
  assert.deepEqual(tabs(state("one", true)), ["Sessions", "worktrees", "tasks"], "Also when a workspace with one project opened the window");
  assert.deepEqual(tabs(state("several", true)), ["Projects", "workspaces", "worktrees", "tasks"]);
  // A T3 Code that keeps no workspaces, against one that keeps none yet.
  assert.deepEqual([tabs({ window: "several", groups: [] }), tabs({ window: "several", groups: [], workspaces: [] })], [["Projects", "worktrees", "tasks"], ["Projects", "workspaces", "worktrees", "tasks"]]);
});

test("A copy that lost its repository does not take the record of one on a machine that is away along", () => {
  const off = { machine: EnvironmentId.make("off"), label: "off", projectId: ProjectId.make("x") }, own = { machine: EnvironmentId.make("here"), label: "here", projectId: ProjectId.make("tool-here") };
  const workspace = { projects: [{ key: "github.com/team/tool", name: "tool", copies: [own, off] }] }, { rows } = projectRows([project("tool-here", "tool")], workspace, new Set(["here"]));
  const changes = projectChanges(workspace, rows.map((row) => ({ ...row, ticked: row.held })), () => "here");
  assert.deepEqual(changes.map((entry) => entry.kind === "project" ? [entry.project.key, entry.project.copies.map(({ machine }) => machine as string)] : entry), [["folder/tool-here", ["here"]], ["github.com/team/tool", ["off"]]]);
});

test("A repository whose copies became two projects leaves no record under its old key", () => {
  const copy = (machine: string, id: string) => ({ machine: EnvironmentId.make(machine), label: machine, projectId: ProjectId.make(id) });
  const workspace = { projects: [{ key: "github.com/team/tool", name: "tool", copies: [copy("here", "one"), copy("there", "two")] }] };
  const { rows } = projectRows([project("one", "one"), project("two", "two", { environmentId: EnvironmentId.make("there") })], workspace, new Set(["here", "there"]));
  const changes = projectChanges(workspace, rows.map((row) => ({ ...row, ticked: row.held })), (machine) => machine);
  assert.deepEqual(changes.map((entry) => entry.kind === "project" ? entry.project.key : entry), ["folder/one", "folder/two", { kind: "remove", member: "project", item: "github.com/team/tool" }]);
});

test("Of two copies that became two projects, the one unticked goes though the other keeps the old key", () => {
  const copy = (machine: string, id: string) => ({ machine: EnvironmentId.make(machine), label: machine, projectId: ProjectId.make(id) });
  const workspace = { projects: [{ key: "github.com/team/tool", name: "tool", copies: [copy("here", "one"), copy("there", "two"), copy("off", "three")] }] };
  const { rows } = projectRows([project("one", "tool", { repositoryIdentity: repository("tool", "/code/tool") }), project("two", "two", { environmentId: EnvironmentId.make("there") })], workspace, new Set(["here", "there"]));
  const change = (ticked: (name: string) => boolean) => projectChanges(workspace, rows.map((row) => ({ ...row, ticked: ticked(row.name) })), (machine) => machine).map((entry) => entry.kind === "project" ? [entry.project.key, entry.project.copies.map(({ machine }) => machine as string)] : entry);
  assert.deepEqual(change((name) => name === "tool"), [["github.com/team/tool", ["here", "off"]]]);
});

test("Saving a workspace keeps a project whose machine is away, and unticking takes out every copy", () => {
  const tool = project("tool-here", "tool", { repositoryIdentity: repository("tool", "/code/tool") }), copy = { machine: EnvironmentId.make("off"), label: "off", projectId: ProjectId.make("x") };
  const workspace = { projects: [{ key: "github.com/team/tool", name: "tool", copies: [copy] }, { key: "folder/x", name: "secret", copies: [copy] }] };
  const { rows, away } = projectRows([tool, project("notes", "notes")], workspace, new Set(["here"]));
  assert.deepEqual([rows.map((row) => [row.name, row.held]), away.map((entry) => [entry.name, entry.machine?.label])], [[["notes", false], ["tool", true]], [["secret", "off"]]]);
  const change = (ticked: ReadonlyArray<string>) => projectChanges(workspace, rows.map((row) => ({ ...row, ticked: ticked.includes(row.name) })), () => "here").map((entry) => entry.kind === "project" ? ["add", entry.project.key, entry.project.copies.map(({ machine }) => machine)] : [entry.kind, "item" in entry ? entry.item : ""]);
  assert.deepEqual(change(["tool"]), [["add", "github.com/team/tool", ["here", "off"]]]);
  assert.deepEqual(change(["notes"]), [["add", "folder/notes", ["here"]], ["remove", "github.com/team/tool"]]);
});
