import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withFolders, workspaceFileName, workspaceIdOf, writeWorkspaceFile } from "./workspaceFile.js";

const folder = (path: string) => ({ name: path, folder: path });

test("The file keeps settings, comments and hand-added folders; only T3 Code's folders follow", async () => {
  const root = await mkdtemp(join(tmpdir(), "t3-workspace-"));
  try {
    const write = (name: string, ...folders: string[]) => writeWorkspaceFile(root, { id: "abc-1", name, folders: folders.map(folder) });
    const first = await write("Paper: and figures?", "/code/a", "/code/b");
    assert.equal(first.file, join(root, "abc-1", "Paper and figures.code-workspace"));
    assert.equal(workspaceIdOf(root, first.file), "abc-1");
    // As VS Code and a person leave it: comments, a trailing comma, a name, a folder of their own by relative path, a remote one.
    await writeFile(first.file, `{\n  // mine\n  "folders": [ { "path": "/code/b", "name": "B" }, { "path": "/code/a" }, { "path": "../../own" }, { "uri": "vscode-remote://x/y" }, ],\n  "settings": { "folders": [1], /* "folders": */ "a": "// no" }, // end\n}\n`);
    assert.equal((await write("Renamed", "/code/a", "/code/b")).changed, false, "Another order is no change");
    const next = await write("Renamed", "/code/b", "/code/c"), text = await readFile(next.file, "utf8");
    assert.equal(next.file, first.file, "The path never moves");
    assert.deepEqual([...text.matchAll(/"(?:path|uri)": "([^"]+)"/g)].map((match) => match[1]), ["/code/b", "../../own", "vscode-remote://x/y", "/code/c"]);
    assert.match(text, /"name": "B"/); assert.match(text, /^\{\n  \/\/ mine\n/);
    assert.ok(text.endsWith(`,\n  "settings": { "folders": [1], /* "folders": */ "a": "// no" }, // end\n}\n`));
    await write("Renamed", "/code/b");
    assert.deepEqual([...(await readFile(next.file, "utf8")).matchAll(/"(?:path|uri)": "([^"]+)"/g)].map((match) => match[1]), ["/code/b", "../../own", "vscode-remote://x/y"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("A folder that was added by hand stays when T3 Code has it for a while", async () => {
  const root = await mkdtemp(join(tmpdir(), "t3-workspace-"));
  try {
    const write = (...folders: string[]) => writeWorkspaceFile(root, { id: "abc-1", name: "W", folders: folders.map(folder) }), { file } = await write("/code/a");
    await writeFile(file, '{ "folders": [{ "path": "/code/a" }, { "path": "/code/b", "name": "Mine" }] }');
    await write("/code/a", "/code/b"); await write("/code/a");
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")).folders, [{ path: "/code/a" }, { path: "/code/b", name: "Mine" }]);
    await write("/code/b"); assert.deepEqual(JSON.parse(await readFile(file, "utf8")).folders, [{ path: "/code/b", name: "Mine" }]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("A file without folders gets them, and a broken one is left alone", () => {
  assert.deepEqual(JSON.parse(withFolders('{ "settings": {} }', "/w", [folder("/a")], [])), { folders: [{ path: "/a" }], settings: {} });
  assert.deepEqual(JSON.parse(withFolders("{}", "/w", [folder("/a")], [])), { folders: [{ path: "/a" }] });
  assert.throws(() => withFolders('{ "folders": [', "/w", [folder("/a")], []), /not valid/);
  assert.deepEqual([workspaceFileName("a/b"), workspaceFileName("CON"), workspaceFileName(" ..")], ["a b.code-workspace", "Workspace.code-workspace", "Workspace.code-workspace"]);
  assert.equal(workspaceIdOf("/s", "/elsewhere/abc/x.code-workspace"), undefined);
});
