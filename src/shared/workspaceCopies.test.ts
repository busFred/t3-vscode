import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { missingCopies } from "./workspaceCopies.js";
import { projectRows } from "./workspaceProjects.js";

test("Missing projects name where they come from, or why they cannot be copied", () => {
  const copies = [{ machine: EnvironmentId.make("off"), label: "off", projectId: ProjectId.make("x") }], there = { environmentId: EnvironmentId.make("laptop"), archivedAt: null };
  const identity = { canonicalKey: "github.com/team/site", owner: "team", name: "site", rootPath: "/site", locator: { source: "git-remote" as const, remoteName: "origin", remoteUrl: "git@github.com:team/site.git" } };
  const workspace = { projects: [{ key: "github.com/team/site", name: "site", copies }, { key: "folder/n", name: "notes", copies: [] },
    { key: "gitlab.example.org/team/paper", name: "paper", copies }, { key: "github.com/team/mono//docs", name: "docs", copies }] };
  const { rows, away } = projectRows([{ ...there, id: ProjectId.make("s"), title: "site", workspaceRoot: "/site", repositoryIdentity: identity as never }, { ...there, id: ProjectId.make("n"), title: "notes", workspaceRoot: "/notes" }], workspace);
  assert.deepEqual(missingCopies(rows.filter((row) => row.held), away), {
    sources: [{ name: "site", url: "git@github.com:team/site.git", from: "GitHub" }, { name: "paper", url: "https://gitlab.example.org/team/paper", from: "gitlab.example.org" }],
    without: [{ name: "notes", reason: "it has no repository to copy" }, { name: "docs", reason: "it is a folder inside a repository; add it in T3 Code" }] });
});
