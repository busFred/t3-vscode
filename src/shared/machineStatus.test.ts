import assert from "node:assert/strict";
import { test } from "node:test";
import type { EnvironmentRow } from "./environmentStatus.js";
import { AWAY_AFTER_MS, machineStatus, machineStatusHover, machineStatusText } from "./machineStatus.js";

const now = new Date(2026, 11, 29, 22, 0).getTime();
const row = (label: string, extra: Partial<EnvironmentRow> = {}): EnvironmentRow =>
  ({ environmentId: label, label, host: "example.test", status: "connected", expiresAt: null, ignored: false, serverVersion: "0.1.18-rev.11", ...extra });
const away = (label: string, extra: Partial<EnvironmentRow> = {}) => row(label, { status: "reconnecting", awaySince: now - 3_600_000, ...extra });
const thread = (environmentId: string, extra: object = {}) => ({ environmentId, archived: false, settled: false, relationshipToParent: null, ...extra });
const read = (rows: ReadonlyArray<EnvironmentRow>, { version = "0.1.18-rev.11", threads = [] as ReadonlyArray<ReturnType<typeof thread>>, seen = {} } = {}) => {
  const status = machineStatus({ environments: { local: { label: "Studio", host: "localhost", serverVersion: version }, rows, indicator: "ok" }, threads, timeFormat: "24-hour" }, seen, now);
  assert.ok(status);
  const hover = machineStatusHover(status, { dark: false, managed: true });
  return { status, text: machineStatusText(status), hover, plain: hover.replace(/!\[\]\([^)]*\) /g, "").replaceAll("\\", "") };
};

test("Without other machines there is nothing to show", () => {
  assert.equal(machineStatus({ environments: { local: { label: "Studio", host: "localhost" }, rows: [], indicator: "ok" }, threads: [] }, {}, now), undefined);
});

test("All is well: a bare icon, and every machine by name", () => {
  const { text, plain } = read([row("Build"), row("Render")]);
  assert.equal(text, "");
  assert.match(plain, /^\*\*All 3 machines are connected\*\*\n\n---\n\nStudio {2}\nBuild {2}\nRender\n\n---\n\n\[Machines in T3 Code\]/);
});

test("A machine that is away comes first, with when it was seen and its open sessions", () => {
  const { text, plain } = read([row("Build"), away("Attic")], {
    seen: { Attic: new Date(2026, 11, 29, 21, 40).getTime() },
    threads: [thread("Attic"), thread("Attic", { relationshipToParent: "fork" }), thread("Attic", { relationshipToParent: "subagent" }), thread("Attic", { settled: true }), thread("Build")],
  });
  assert.equal(text, "Attic away");
  assert.match(plain, /^\*\*Attic is away\*\* {2}\nLast seen 2026-12-29 21:40 {2}\nIts 2 sessions are read-only until it is back\. {2}\n\[Ignore until it is back\]/);
  assert.match(plain, /\*\*Connected\*\* {2}\nStudio {2}\nBuild\n/);
});

test("A short break is not yet away, a new try during an outage still is", () => {
  const short = read([row("Build", { status: "reconnecting", awaySince: now - 5000 })]);
  assert.equal(short.text, "");
  assert.equal(short.status.nextChange, now - 5000 + AWAY_AFTER_MS);
  assert.match(short.plain, /1 of 2 machines are connected[^]*\*\*Connecting\*\* {2}\nBuild/);
  assert.equal(read([away("Build", { status: "connecting" })]).text, "Build away");
  assert.equal(read([row("Build", { status: "connecting" })]).text, "");
});

test("An ignored outage and a machine that is turned off keep the bar quiet", () => {
  const { text, plain } = read([away("Attic", { ignoresAway: true, status: "connecting" }), row("Laptop", { status: "disabled" }), row("Build")]);
  assert.equal(text, "");
  assert.match(plain, /2 of 3 machines are connected[^]*\*\*Ignored\*\* {2}\nAttic · \[Show again\][^]*\*\*Turned off\*\* {2}\nLaptop/);
});

test("An older version is named, this computer's too, and only among versions of one kind", () => {
  const old = read([row("Build"), row("Render", { serverVersion: "0.1.18-rev.9" })]);
  assert.equal(old.text, "Render: update");
  assert.match(old.plain, /Render needs an update\*\* {2}\nIt has 0\.1\.18-rev\.9, the others have rev\.11 {2}\n\[Update it in T3 Code\]/);
  assert.equal(read([row("Build")], { version: "0.1.18-rev.10" }).text, "Studio: update");
  assert.match(read([row("Build")], { version: "0.1.18-rev.10" }).plain, /It has 0\.1\.18-rev\.10, the other has rev\.11/);
  assert.match(read([row("Build"), row("Render", { serverVersion: "0.1.17-rev.9" }), row("Attic", { serverVersion: "0.1.18-rev.10" })]).plain, /It has 0\.1\.17-rev\.9, the newest is 0\.1\.18-rev\.11/);
  assert.equal(read([row("Build", { serverVersion: "0.1.18" })]).text, "", "An official version and an mt3 version are not compared");
  assert.equal(read([away("Build", { serverVersion: "0.1.18-rev.9" })]).text, "Build away", "Nobody knows what a machine that is away has now");
});

test("Several machines are counted", () => {
  assert.equal(read([away("Attic"), away("Build")]).text, "2 machines away");
  assert.equal(read([away("Attic"), row("Build", { serverVersion: "0.1.18-rev.9" })]).text, "2 machines need you");
  const signedOut = read([row("Build", { serverVersion: "0.1.18-rev.9" }), row("Attic", { status: "expired", detail: "This pairing expired." })]);
  assert.ok(signedOut.plain.indexOf("Attic needs a new sign-in") < signedOut.plain.indexOf("Build needs an update"), "The one nobody can use comes first");
});

test("A machine's name cannot add links, icons or images", () => {
  const { hover } = read([away("[x](command:evil) ![i](http://e) $(sync)")]);
  assert.doesNotMatch(hover, /\]\(command:evil\)|\]\(http|(?<!\\)\$\(/);
});
