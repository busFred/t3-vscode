/** Every contributed command must be registered, or it appears in the palette and fails when chosen. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
// Environment commands register from their own module.
const source = (await Promise.all(["src/extension.ts", "src/host/environmentCommands.ts"].map((file) => readFile(new URL(file, root), "utf8")))).join("\n");

test("Contributed commands are registered, including the usage refresh", () => {
  const declared = manifest.contributes.commands.map((command) => command.command);
  const registered = [...source.matchAll(/registerCommand\("([^"]+)"/g)].map((match) => match[1]);
  // Only this direction is a defect: a command invoked in code need not be in the palette, but a
  // palette entry with no handler fails when chosen.
  for (const command of declared) assert.ok(registered.includes(command), `${command} is in the palette but never registered`);
  // Refreshing the meters is distinct from choosing which account the status bar shows.
  assert.ok(declared.includes("t3-vscode.refreshUsage"));
  assert.ok(declared.includes("t3-vscode.configureUsage"));
});

test("Each command is registered once; a duplicate fails extension activation", () => {
  const registered = [...source.matchAll(/registerCommand\("([^"]+)"/g)].map((match) => match[1]);
  const duplicates = registered.filter((command, index) => registered.indexOf(command) !== index);
  assert.deepEqual(duplicates, []);
});

test("Each command is declared once in the manifest", () => {
  const declared = manifest.contributes.commands.map((command) => command.command);
  assert.deepEqual(declared.filter((command, index) => declared.indexOf(command) !== index), []);
});

test("t3Panel serializer is registered and backed by an activation event", () => {
  assert.ok(manifest.activationEvents.includes("onWebviewPanel:t3Panel"));
  assert.match(source, /registerWebviewPanelSerializer\("t3Panel"/);
});
