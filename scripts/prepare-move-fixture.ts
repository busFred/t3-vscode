/**
 * Fixture for `verify-edh.mjs --move-only` (T3 0.1.17 "Continue on another machine…" for a No
 * project chat). Both homes must be explicitly isolated servers that are already running:
 *
 *   pnpm exec tsx scripts/prepare-move-fixture.ts --base-dir <source> [--peer-dir <destination> --peer-code <code> [--peer-url <https url>]]
 *   pnpm exec tsx scripts/prepare-move-fixture.ts --base-dir <source> --peer-dir <destination> --check
 *
 * The first form starts a No project chat titled "Move verification" on the source through the extension's
 * own path (No project, then a first message on the inexpensive test model, which launches it in its own folder) and, with a peer, links the source to it using a
 * pairing code from the destination's own `t3 pair`. T3 refuses to link to a loopback address, so the
 * destination must listen on another local address; the extension only discovers loopback servers, so
 * this script never connects to the destination itself. `--check` reads the destination's database
 * read-only to confirm the chat continues there, and the source shell to confirm it departed.
 */
import assert from "node:assert/strict";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { HostState } from "../src/host/hostState.js";
import { T3Client } from "../src/host/t3Client.js";
import type { PairedSession } from "../src/host/pairing.js";
import type { HostStateSnapshot } from "../src/shared/bridge.js";
import { configureLiveTestModel } from "./liveTestModel.js";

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
    let arrived: { thread_id: string; title: string } | undefined;
    try { arrived = handoff?.state === "departed" ? db.prepare("select thread_id, title from orchestration_v2_projection_threads where thread_id = ?").get(handoff.threadId) as { thread_id: string; title: string } | undefined : undefined; }
    finally { db.close(); }
    console.log(JSON.stringify({ handoff, arrived }));
    assert.equal(handoff?.state, "departed", "the source chat departed");
    assert.ok(arrived, "the destination holds the chat");
    assert.equal(handoff.threadId, arrived.thread_id, "the source points at the destination copy");
    console.log(`PASS: "${arrived.title}" departed the source and continues on the destination as ${arrived.thread_id}.`);
  } else {
    // A rerun (for example after linking failed) reuses the chat it already made.
    const existing = await readFile(metadataPath, "utf8").then((text) => (JSON.parse(text) as { threadId: string }).threadId, () => undefined);
    // `--link-only`: the chat is started later, typed in a real VS Code window (`verify-edh.mjs --move-only --type-first`).
    const linkOnly = process.argv.includes("--link-only");
    const threadId = linkOnly ? undefined : existing && from.host.snapshot().threads.some((thread) => thread.id === existing) ? existing : await (async () => {
      // Started the extension's own way: choose No project and send a first message, which the server's launch
      // turns into a conversation with its own folder under No project. Only such a chat can move.
      await from.host.chooseProject();
      await configureLiveTestModel(from.host);
      assert.equal(await from.host.startNewChat(), undefined, "a No project chat has no thread before its first message");
      await from.host.sendMessage("Reply with exactly OK.");
      const id = from.host.snapshot().activeThreadId;
      assert.ok(id, "the first message started the chat");
      assert.ok(from.host.snapshot().threads.find((thread) => thread.id === id)?.worktreePath, "the chat has its own folder");
      await waitFor(from.host, (state) => !state.threads.find((thread) => thread.id === id)?.activeRunId && state.transcript.some((row) => row.item.type === "assistant_message"), "the reply");
      // Rename once the generated title has landed, so it cannot replace this one.
      await waitFor(from.host, (state) => state.threads.find((thread) => thread.id === id)?.title !== "New thread", "the generated title", 60_000).catch(() => undefined);
      await from.host.threadAction(id, "rename", TITLE);
      return id;
    })();
    if (threadId) await writeFile(metadataPath, JSON.stringify({ threadId, title: TITLE }));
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
    if (threadId) console.log(`Prepared No project chat ${threadId}; server ${from.client.config?.environment.serverVersion}; move offered: ${summary?.canMoveToMachine === true}.`);
  }
} finally { await from.host.dispose(); }
