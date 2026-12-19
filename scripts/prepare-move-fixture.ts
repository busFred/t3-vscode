/**
 * Fixture for `verify-edh.mjs --move-only` (T3 0.1.17 "Continue on another machine…" for a No
 * project chat). Both homes must be explicitly isolated servers that are already running:
 *
 *   pnpm exec tsx scripts/prepare-move-fixture.ts --base-dir <source> [--peer-dir <destination> --peer-code <code> [--peer-url <https url>]]
 *   pnpm exec tsx scripts/prepare-move-fixture.ts --base-dir <source> --peer-dir <destination> --check
 *
 * The first form starts a No project chat titled "Move verification" on the source the way T3's own
 * clients do (a launch with one live turn on the inexpensive test model, which gives it its own folder) and, with a peer, links the source to it using a
 * pairing code from the destination's own `t3 pair`. T3 refuses to link to a loopback address, so the
 * destination must listen on another local address; the extension only discovers loopback servers, so
 * this script never connects to the destination itself. `--check` reads the destination's database
 * read-only to confirm the chat continues there, and the source shell to confirm it departed.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { HostState } from "../src/host/hostState.js";
import { T3Client } from "../src/host/t3Client.js";
import type { PairedSession } from "../src/host/pairing.js";
import type { HostStateSnapshot } from "../src/shared/bridge.js";
import { liveTestSelection } from "./liveTestModel.js";

const TITLE = "Move verification";
const argument = (name: string) => { const index = process.argv.indexOf(name); return index < 0 ? undefined : process.argv[index + 1]; };
const live = await realpath(join(homedir(), ".t3")).catch(() => join(homedir(), ".t3"));
const isolated = async (path: string | undefined, flag: string) => {
  if (!path) throw new Error(`Usage: pnpm exec tsx scripts/prepare-move-fixture.ts --base-dir <source> [--peer-dir <destination>] [--check] (missing ${flag})`);
  const home = await realpath(resolve(path));
  if (home === live || home.startsWith(`${live}/`)) throw new Error("Verification must not use the live ~/.t3 home.");
  return home;
};
const source = await isolated(argument("--base-dir"), "--base-dir");
const peer = argument("--peer-dir") ? await isolated(argument("--peer-dir"), "--peer-dir") : undefined;

/** An empty window, so the source offers No project. */
async function connect(home: string) {
  let session: PairedSession | null = null;
  const client = new T3Client();
  const host = new HostState({ home, workspaceRoots: () => [], pickProject: async () => ({ noProject: true }),
    credentials: { get: async () => session, save: async (next) => { session = next; }, clear: async () => { session = null; } } }, client);
  await host.start();
  assert.equal(host.snapshot().phase, "ready", host.snapshot().notice ?? "Start the isolated server first.");
  return { host, client };
}
const waitFor = (host: HostState, predicate: (state: HostStateSnapshot) => boolean, what: string, timeoutMs = 180_000) => new Promise<HostStateSnapshot>((done, fail) => {
  if (predicate(host.snapshot())) { done(host.snapshot()); return; }
  let off = () => {};
  const timer = setTimeout(() => { off(); fail(new Error(`Timed out waiting for: ${what}`)); }, timeoutMs);
  off = host.onDidChangeState((state) => { if (predicate(state)) { clearTimeout(timer); queueMicrotask(() => off()); done(state); } });
});

const metadataPath = join(source, "move-fixture.json");
const from = await connect(source);
try {
  if (process.argv.includes("--check")) {
    assert.ok(peer, "--check needs --peer-dir");
    const { threadId } = JSON.parse(await readFile(metadataPath, "utf8")) as { threadId: string };
    const shell = await from.client.snapshotShell();
    const handoff = shell.threads.find((thread) => thread.id === threadId)?.handoff;
    const db = new DatabaseSync(join(peer, "userdata/statev2.sqlite"), { readOnly: true });
    let arrived: { thread_id: string } | undefined;
    try { arrived = db.prepare("select thread_id from orchestration_v2_projection_threads where title = ?").get(TITLE) as { thread_id: string } | undefined; }
    finally { db.close(); }
    console.log(JSON.stringify({ handoff, arrived }));
    assert.equal(handoff?.state, "departed", "the source chat departed");
    assert.ok(arrived, "the destination holds the chat");
    assert.equal(handoff.threadId, arrived.thread_id, "the source points at the destination copy");
    console.log(`PASS: "${TITLE}" departed the source and continues on the destination as ${arrived.thread_id}.`);
  } else {
    // A rerun (for example after linking failed) reuses the chat it already made.
    const existing = await readFile(metadataPath, "utf8").then((text) => (JSON.parse(text) as { threadId: string }).threadId, () => undefined);
    const threadId = existing && from.host.snapshot().threads.some((thread) => thread.id === existing) ? existing : await (async () => {
      // Started as T3's own clients start a No project chat: a launch with its first message, which gives the
      // chat its own folder under No project. Only such a chat can move.
      const projectId = await from.client.ensureScratchProject();
      const result = await from.client.launchThread({ commandId: randomUUID(), creationSource: "web", projectId, title: TITLE, generateTitle: false,
        modelSelection: liveTestSelection(from.host.snapshot()), runtimeMode: "approval-required", interactionMode: "default", workspaceStrategy: { type: "root" },
        initialMessage: { messageId: randomUUID(), text: "Reply with exactly OK.", attachments: [] } });
      await waitFor(from.host, (state) => state.threads.some((thread) => thread.id === result.threadId), "the chat");
      await from.host.selectThread(result.threadId);
      await waitFor(from.host, (state) => !state.threads.find((thread) => thread.id === result.threadId)?.activeRunId && state.transcript.some((row) => row.item.type === "assistant_message"), "the reply");
      return result.threadId as string;
    })();
    await writeFile(metadataPath, JSON.stringify({ threadId, title: TITLE }));
    if (peer) {
      const pairingCode = argument("--peer-code");
      assert.ok(pairingCode, "Linking needs --peer-code from the destination's `t3 pair --base-dir <destination>`.");
      const runtime = JSON.parse(await readFile(join(peer, "userdata/server-runtime.json"), "utf8")) as { origin: string };
      // T3 links only over https or a Tailscale address; `--peer-url` names that front for a local test server.
      const url = argument("--peer-url") ?? runtime.origin;
      await from.client.linkPeer({ url, pairingCode, access: "full-access" });
      console.log(`Linked to ${url}.`);
    }
    const summary = from.host.snapshot().threads.find((thread) => thread.id === threadId);
    console.log(`Prepared No project chat ${threadId}; server ${from.client.config?.environment.serverVersion}; move offered: ${summary?.canMoveToMachine === true}.`);
  }
} finally { await from.host.dispose(); }
