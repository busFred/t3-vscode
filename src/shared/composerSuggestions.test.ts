import test from "node:test";
import assert from "node:assert/strict";
import type { ServerProvider } from "@t3tools/contracts/server";
import { detectComposerTrigger, modelSuggestions, projectSuggestions, slashSuggestions } from "./composerSuggestions.js";

test("/model is a slash-command trigger whose query selects the local /model action", () => {
  const text = "/model";
  const trigger = detectComposerTrigger(text, text.length);
  assert.deepEqual(trigger, { kind: "slash-command", query: "model", rangeStart: 0, rangeEnd: text.length });
  const items = slashSuggestions(undefined, null, trigger!.query, trigger!.rangeStart === 0);
  assert.equal(items[0]?.kind, "model");
});

test("a bare slash lists the local actions", () => {
  const trigger = detectComposerTrigger("/", 1);
  assert.equal(trigger?.kind, "slash-command");
  assert.deepEqual(slashSuggestions(undefined, null, trigger!.query, true).map((item) => item.id), ["model", "usage"]);
});

test("a slash word later in the prompt is a trigger that is not at the prompt start", () => {
  const text = "please /mod";
  const trigger = detectComposerTrigger(text, text.length);
  assert.deepEqual(trigger, { kind: "slash-command", query: "mod", rangeStart: 7, rangeEnd: text.length });
});

test("paths stay out of the slash menu", () => {
  for (const text of ["/tmp/file.ts", "see /usr/bin", "C:\\x /a\\b"]) assert.equal(detectComposerTrigger(text, text.length), null, text);
});

test("/fork is offered at the prompt start only while a reply can be forked", () => {
  const ids = (atStart: boolean, fork: boolean) => slashSuggestions(undefined, null, "fork", atStart, false, fork).map((item) => item.id);
  assert.deepEqual(ids(true, true), ["fork"]);
  assert.deepEqual(ids(true, false), []);
  assert.deepEqual(ids(false, true), []);
});

test("@ names the models the picker offers, before anything is typed only when nothing else is listed", () => {
  const model = (slug: string, name: string, more: object = {}) => ({ slug, name, isCustom: false, capabilities: null, ...more });
  const provider = (instanceId: string, more: object, models: object[]) => ({ instanceId, driver: "codex", displayName: "Codex", enabled: true, installed: true, status: "ready", auth: { status: "authenticated" }, models, ...more }) as unknown as ServerProvider;
  const providers = [provider("codex", {}, [model("gpt-6-luna", "GPT-6 Luna"), model("gpt-4", "GPT-4", { isLegacy: true })]), provider("off", { enabled: false }, [model("gpt-6-luna", "GPT-6 Luna")])];
  const rows = (query: string, only: boolean) => modelSuggestions(providers, query, only).map(({ value, label, description }) => [value, label, description]);
  assert.deepEqual(rows("lun", false), [["model:codex/gpt-6-luna ", "GPT-6 Luna", "Codex"]]);
  assert.deepEqual(rows("", false), []); assert.equal(rows("", true).length, 1); assert.deepEqual(rows("gpt-4", true), []);
});

test("@ names the projects of the chat's machine by their title or folder", () => {
  const project = (id: string, workspaceRoot: string, more: object = {}) => ({ id, environmentId: "here", title: `Title ${id}`, workspaceRoot, ...more });
  const all = [project("a", "/work/website"), project("b", "/work/server", { environmentId: "other" }), project("c", "/work/web-old", { archivedAt: "2026-01-01" })];
  assert.deepEqual(projectSuggestions(all, "here", "web", false, (path) => `file://${path}`), [{ id: "project:here:a", kind: "project", value: "/work/website/", uri: "file:///work/website/", label: "Title a", description: "/work/website" }]);
  assert.deepEqual(projectSuggestions(all, "here", "", false, String), []); assert.equal(projectSuggestions(all, "here", "", true, String).length, 1);
  const elsewhere = [...all, project("d", "C:\\work\\web", { environmentId: "win" }), project("e", "/x/web", { environmentId: "away" })], found = projectSuggestions(elsewhere, "here", "web", false, String, new Map([["other", "Work server"], ["win", "Desk"]]));
  assert.deepEqual(found.map(({ label, machineFile }) => [label, machineFile?.environmentId, machineFile?.file]), [["Title d", "win", { cwd: "C:\\work\\", path: "web", kind: "directory", machine: "Desk" }], ["Title a", undefined, undefined]], "An exact name first, and nothing of a machine that is away");
});
