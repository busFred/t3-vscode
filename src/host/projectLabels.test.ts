import assert from "node:assert/strict";
import test from "node:test";
import { repositoryProjectLabels } from "./projectLabels.js";

test("repository labels omit owners unless distinct owners share a name", () => {
  const project = (owner: string, name: string) => ({ title: `${owner}/${name}`, workspaceRoot: "/repo", repositoryIdentity: { owner, name, rootPath: "/repo" } });
  const first = project("Alice", "Widget");
  assert.deepEqual(repositoryProjectLabels([first, project("ALICE", "widget")]), ["Widget", "widget"]);
  assert.deepEqual(repositoryProjectLabels([first, project("Bob", "widget")]), ["Alice/Widget", "Bob/widget"]);
  assert.deepEqual(repositoryProjectLabels([{ ...first, hasCustomTitle: true }, { ...first, title: "Custom" }, { ...first, workspaceRoot: "/repo/sub" }, { ...first, isScratch: true }]), ["Alice/Widget", "Custom", "Alice/Widget", "Alice/Widget"]);
});
