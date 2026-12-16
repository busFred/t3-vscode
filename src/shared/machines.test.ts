import test from "node:test";
import assert from "node:assert/strict";
import type { HostStateSnapshot } from "./bridge.js";
import type { EnvironmentRow } from "./environmentStatus.js";
import type { PeerLinksState } from "./peerLinks.js";
import { machinePickerRow, mergeMachines } from "./machines.js";

const peers: PeerLinksState = {
  environmentId: "local", loaded: true, machines: [], links: [
    { environmentId: "both", label: "Both", access: "read-only", status: "reachable", paired: true },
    { environmentId: "agents", label: "VPS", access: "approval-required", status: "reachable", paired: false },
  ],
};
const conversation = (environmentId: string): EnvironmentRow => ({
  environmentId, label: "Same name", host: "host", status: "connected", expiresAt: null, ignored: false,
});
const environments = {
  local: { label: "Local", host: "localhost", canRename: true }, indicator: "ok" as const,
  rows: [conversation("both"), conversation("conversations")],
};
const state = { phase: "ready", environments, peerLinks: peers } as const;
const machines = mergeMachines(environments, peers);

test("Machines merge by identity and keep independent conversation and agent controls", () => {
  assert.deepEqual(machines.map(row => [row.environmentId, row.local, row.conversations, row.agents?.access]), [
    ["local", true, true, undefined], ["both", false, true, "read-only"],
    ["conversations", false, true, undefined], ["agents", false, false, "approval-required"],
  ]);
  const rows = machines.map(row => machinePickerRow(row, state));
  assert.deepEqual(rows.map(row => [row.description, row.buttons, row.canRemoveAgents]), [
    ["This computer", ["rename"], false],
    ["Conversations · Agents: Read only", ["reconnect", "disable", "remove"], true],
    ["Conversations", ["reconnect", "disable", "remove"], false],
    ["Agents: Supervised", ["remove"], true],
  ]);
  assert.deepEqual(rows[0]?.actions, ["rename", "details"]);
  assert.ok(rows[2]?.actions.includes("enableAgents"));
  assert.ok(rows[3]?.actions.includes("pairConversations"));
  assert.equal(mergeMachines(environments, { ...peers, links: [{ ...peers.links[0]!, environmentId: "local" }] })[0]?.agents, undefined);
});

test("Machine health, policy and capabilities determine the offered actions", () => {
  const paired = machines[1]!;
  const agentOnly = machines[3]!;
  const reconnecting = machinePickerRow({ ...paired, conversation: { ...paired.conversation!, status: "reconnecting", ignored: true } }, state);
  assert.deepEqual(reconnecting.status, { tone: "warn", label: "Reconnecting" });
  assert.ok(reconnecting.actions.includes("unignore"));
  assert.ok(!reconnecting.actions.includes("rename"));
  const expired = machinePickerRow({ ...paired, agents: { ...paired.agents!, status: "expired" } }, state);
  assert.equal(expired.status.tone, "error");
  assert.ok(expired.actions.includes("renewAgents"));
  const denied = { ...state, peerLinks: { ...peers, denial: "Managed by Acme" } };
  assert.deepEqual(machinePickerRow(agentOnly, denied).actions, ["pairConversations", "details"]);
  assert.ok(!machinePickerRow(machines[2]!, denied).actions.includes("enableAgents"));
  const connected = machinePickerRow({ ...paired, conversation: { ...paired.conversation!, canRename: true } }, state);
  assert.deepEqual(connected.buttons, ["rename", "reconnect", "disable", "remove"]);
  const disabled = machinePickerRow({ ...paired, conversation: { ...paired.conversation!, status: "disabled" } }, state);
  assert.deepEqual(disabled.actions, ["enable", "remove", "details"]);
  assert.equal(disabled.status.tone, "off");
  for (const status of ["unreachable", "expired"] as const) {
    const failing = machinePickerRow({ ...machines[2]!, conversation: { ...paired.conversation!, status: "disabled" }, agents: { ...machines[2]!.agents!, status } }, state);
    assert.equal(failing.status.tone, "off");
  }
});

test("Machine actions retain clone options, progress and recovery", () => {
  const machine = machines[2]!;
  const projectMachines: NonNullable<HostStateSnapshot["projectMachines"]> = {
    title: "Demo", present: [], clones: [],
    targets: [{ environmentId: machine.environmentId, label: machine.label, available: true, defaultDestination: "~/Demo" }],
    cloneSource: { title: "Demo", sshUrl: "git@example.test:org/Demo.git", httpsUrl: "https://example.test/org/Demo.git", protocol: "ssh" },
  };
  assert.ok(machinePickerRow(machine, { ...state, projectMachines }).actions.includes("addProject"));
  const running = { environmentId: machine.environmentId, label: machine.label, projectId: "demo", name: "Demo",
    phase: "running", stage: "Receiving objects", percent: 42, detail: null, error: null } as const;
  const progress = machinePickerRow(machine, { ...state, projectMachines: { ...projectMachines, clones: [running] } });
  assert.equal(progress.cloneDetail, "Receiving objects · 42%");
  assert.ok(progress.actions.includes("cancelClone"));
  assert.ok(!progress.actions.includes("addProject"));
  const failed = machinePickerRow(machine, { ...state, projectMachines: { ...projectMachines, clones: [{ ...running, phase: "failed", error: "Permission denied" }] } });
  assert.equal(failed.cloneDetail, "Permission denied");
  assert.ok(failed.actions.includes("retryClone") && failed.actions.includes("clearClone"));
  const unsupported = machinePickerRow(machine, { ...state, projectMachines: { ...projectMachines, targets: [
    { ...projectMachines.targets[0]!, available: false, reason: "update T3 Code there" },
  ] } });
  assert.ok(!unsupported.actions.includes("addProject"));
  assert.match(unsupported.details, /Clone unavailable: update T3 Code there/);
});
