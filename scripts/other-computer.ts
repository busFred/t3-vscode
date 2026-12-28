/** One of the person's other computers, for the native undo gate: goes on with what is typed and not sent in a session, or sends it off (an empty text). Only against an isolated home. */
import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { HostState } from "../src/host/hostState.js";
import type { PairedSession } from "../src/host/pairing.js";
import { T3Client } from "../src/host/t3Client.js";

const [directory, thread, before, after] = process.argv.slice(2); assert.ok(directory && thread && before !== undefined && after !== undefined, "Usage: other-computer.ts <isolated-home> <session> <its text now> <its next text>");
const home = await realpath(resolve(directory)), live = await realpath(join(homedir(), ".t3")).catch(() => join(homedir(), ".t3"));
assert.ok(home !== live && !home.startsWith(`${live}/`), "Never use the live ~/.t3 home.");
let session: PairedSession | null = null; const client = new T3Client();
const host = new HostState({ home, workspaceRoot: () => join(home, "workspace"), credentials: { get: async () => session, save: async (next) => { session = next; }, clear: async () => { session = null; } } }, client);
try {
  await host.start(); assert.equal(host.snapshot().phase, "ready"); assert.equal(client.config?.environment?.capabilities?.unsentText, true, "the T3 Code server of this home does not share unsent text; use a newer one");
  const box = client.sessionDrafts(thread);
  for (let turn = 0; ; turn += 1) {
    const { unsent, text } = await box.openUnsent();
    // The gate types from here on, so that both computers have written something when this one saves.
    if (text === before) { console.log("holds it"); await new Promise((done) => setTimeout(done, 400)); assert.notEqual(await box.saveUnsent({ writer: "another-computer", revision: unsent.revision, text: after, attachments: [] }), "changed"); break; }
    assert.ok(turn < 40, `The session holds ${JSON.stringify(text)}, not ${JSON.stringify(before)}`); await new Promise((done) => setTimeout(done, 250));
  }
} finally { await host.dispose(); }
process.exit(0);
