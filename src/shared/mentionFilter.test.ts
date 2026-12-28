import test from "node:test";
import assert from "node:assert/strict";
import { filterSuggestions, formatMentionFilter, machineNamed, mentionBlock, mentionTabBeside, nameMachines, parseMentionFilter, type MentionScope } from "./mentionFilter.js";

const machine = (name: string, more: object = {}) => ({ environmentId: name, name, here: false, local: false, connected: true, hasProject: true, ...more });
const scope: MentionScope = { kinds: ["file", "session"], machines: [machine("Laptop", { here: true, local: true }), machine("Work server"), machine("Lab", { connected: false }), machine("Spare", { hasProject: false })] };
const rows = (query: string, given = scope) => filterSuggestions(parseMentionFilter(query), given)?.map(({ label, value, description }) => [label, value, description]);
const block = (query: string) => mentionBlock(parseMentionFilter(query), scope);

test("@: lists the kinds the menu has and the way to another machine, and never one it has not", () => {
  assert.deepEqual(rows(":"), [["Files", ":file ", "@:file"], ["Sessions", ":session ", "@:session"], ["Files on another machine", ":file{", "type its name · @:file{machine}"]]);
  assert.deepEqual(rows(":s"), [["Sessions", ":session ", "@:session"]]);
  assert.deepEqual(rows(":", { kinds: ["file"], machines: [] }), [["Files", ":file ", "@:file"]]);
  assert.equal(rows("src"), undefined); assert.equal(rows(":file src"), undefined);
});
test("@:file{ lists the machines, each choice being what the user could have typed", () => {
  assert.deepEqual(rows(":file{"), [["Laptop", ":file{Laptop} ", "this chat's machine"], ["Work server", ":file{Work server} ", ""], ["Lab", ":file{Lab} ", "not connected"], ["Spare", ":file{Spare} ", "project not there"]]);
  assert.deepEqual(rows(":file{work")?.map(([label]) => label), ["Work server"]);
  const chosen = parseMentionFilter(rows(":file{work")![0]![1]!); assert.deepEqual([chosen.stage, chosen.kind, chosen.machine, chosen.query], ["search", "file", "Work server", ""]);
  assert.equal(formatMentionFilter({ kind: "file", machine: "Work server", query: "app" }), ":file{Work server} app");
});
test("Left and Right go from filter to filter, round the end, and keep the words", () => {
  const beside = (query: string, step: 1 | -1) => mentionTabBeside(parseMentionFilter(query), scope.kinds, step);
  assert.equal(beside("app", 1), ":file app"); assert.equal(beside(":file app", 1), ":session app"); assert.equal(beside(":session app", 1), "app"); assert.equal(beside("app", -1), ":session app");
  assert.equal(beside(":file{Work server} app", -1), "app"); assert.equal(beside(":", 1), ":file "); assert.equal(beside(":project app", 1), "app");
});
test("A filter that can find nothing says why in one line", () => {
  assert.equal(block(":file{Work server} app"), undefined); assert.equal(block(":file{laptop} app"), undefined); assert.equal(block(":session x"), undefined); assert.equal(block("x"), undefined);
  assert.equal(block(":file{Lab} app"), "Lab is not connected."); assert.equal(block(":file{Spare} app"), "This project is not on Spare."); assert.equal(block(":file{Nowhere} app"), "No machine is called Nowhere.");
  assert.equal(block(":project x"), "This list has no projects."); assert.equal(block(":model x"), "This list has no models."); assert.equal(block(":file{zzz"), "No machine matches zzz.");
  assert.equal(mentionBlock(parseMentionFilter(":session x"), { ...scope, kinds: ["file"] }), "This chat has no side chats to add."); assert.equal(mentionBlock(parseMentionFilter(":project x"), scope), "This list has no projects.");
});
test("Two machines of one name stay apart, and a name keeps to what the filter can read", () => {
  const named = nameMachines([{ label: "Server", here: false, id: 1 }, { label: "Server", here: false, id: 2 }, { label: "My {box} @home", here: true, id: 3 }]);
  assert.deepEqual(named.map(({ name, id }) => [name, id]), [["My box home", 3], ["Server", 1], ["Server (2)", 2]]);
  assert.equal(machineNamed(named, "SERVER (2)")?.id, 2);
});
