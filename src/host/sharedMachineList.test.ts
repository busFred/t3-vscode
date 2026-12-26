import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type PeerLinkName, type PeerLinkClientPairingResult } from "@t3tools/contracts/peerLink";
import { type ServerConfig } from "@t3tools/contracts/server";
import * as DateTime from "effect/DateTime";
import { EnvironmentCatalog, type RemoteEnvironmentRecord, type SecretBackend, type pairRemoteEnvironment } from "./environmentCatalog.js";
import { createDeviceKey } from "./deviceKey.js";
import { createSharedMachineList, machinesManagedInT3Code, sharedMachineListSupported } from "./sharedMachineList.js";

const id = EnvironmentId.make;
const local = id("local"), remote = id("remote"), other = id("hand-paired");
const time = DateTime.makeUnsafe("2026-12-07T00:00:00Z");
const config = (version = "0.1.14-rev.2") => ({ environment: { environmentId: local, label: "Local", serverVersion: version, capabilities: { peerLinks: true, linkClientPairing: true } }, settings: { linkedEnvironmentsEnabled: true } }) as unknown as ServerConfig;
const link = (environmentId = remote, access: PeerLinkName["access"] = "full-access"): PeerLinkName => ({ environmentId, label: environmentId, access });
const record = (environmentId = remote, extra: Partial<RemoteEnvironmentRecord> = {}): RemoteEnvironmentRecord => ({ environmentId, label: environmentId, httpBaseUrl: `https://${environmentId}.invalid`, wsBaseUrl: `wss://${environmentId}.invalid`, accessToken: `token-${environmentId}`, expiresAt: Date.now() + 100_000, scopes: [], enabled: true, addedAt: "2026-12-07T00:00:00Z", ...extra });
function memorySecrets(): SecretBackend {
  const data = new Map<string, string>();
  const listeners = new Set<(event: { key: string }) => unknown>();
  const fire = (key: string) => { for (const listener of listeners) listener({ key }); };
  return { get: async key => data.get(key), store: async (key, value) => { data.set(key, value); fire(key); }, delete: async key => { if (data.delete(key)) fire(key); }, onDidChange: listener => { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; } };
}
function fixture(t: test.TestContext, secrets = memorySecrets(), lockRoot?: string) {
  const catalog = new EnvironmentCatalog(secrets, lockRoot);
  const requests: string[] = [], pairs: string[] = [], revoked: string[] = [];
  let enabled = true, addLinkedMachines = true, focused = true, failList = false, revokeFails = false, listCalls = 0;
  let links: PeerLinkName[] = [link()];
  const client = { config: config(), connected: true,
    listPeerLinkNames: async () => { listCalls += 1; if (failList) throw new Error("offline"); return { links }; },
    pairLinkedClient: async (target: EnvironmentId): Promise<PeerLinkClientPairingResult> => {
      requests.push(target); return { type: "credential", environmentId: target, label: target, urls: [`https://${target}.invalid`], credential: "synthetic-pairing-code", expiresAt: time };
    },
  };
  const options = { catalog, client, enabled: () => enabled, addLinkedMachines: () => addLinkedMachines, focused: () => focused,
    reaches: async () => true,
    pair: (async (_url, options) => {
      assert.equal(options?.localEnvironmentId, local);
      assert.equal(options?.refuseRedirects, true);
      const target = options!.expectedEnvironmentId!; pairs.push(target);
      return record(id(target));
    }) as typeof pairRemoteEnvironment,
    revoke: async (entry: RemoteEnvironmentRecord) => { revoked.push(entry.environmentId); if (revokeFails) throw new Error("Older server"); },
  };
  const sync = createSharedMachineList(options); t.after(sync.dispose);
  return { catalog, client, sync, options, requests, pairs, revoked, setLinks: (value: PeerLinkName[]) => { links = value; }, setEnabled: (value: boolean) => { enabled = value; }, setAdds: (value: boolean) => { addLinkedMachines = value; }, setFocused: (value: boolean) => { focused = value; }, listCalls: () => listCalls, failList: () => { failList = true; }, failRevoke: () => { revokeFails = true; } };
}

test("Shared machine list is gated on a connected local fork and pairing capability", async t => {
  const f = fixture(t);
  assert.equal(sharedMachineListSupported(false, config(), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14"), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.0"), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.1"), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.2"), false), false);
  assert.equal(sharedMachineListSupported(true, config(), true), true);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.2"), true), true);
  assert.equal(sharedMachineListSupported(true, config("0.1.15-nightly.1"), true), false);
  f.setEnabled(false); await f.sync.refresh(); assert.deepEqual(f.requests, []);
  f.setEnabled(true); f.client.config = config("0.1.14"); await f.sync.refresh(); assert.deepEqual(f.requests, []);
  f.client.config = config(); f.client.connected = false; await f.sync.refresh(); assert.deepEqual(f.requests, []);
});

test("Full-access links auto-add once, skipping self, hand-paired and narrow links", async t => {
  const f = fixture(t);
  await f.catalog.upsert(record(other));
  f.setLinks([link(), link(local), link(other), link(id("narrow"), "read-only")]);
  await f.sync.refresh(); await f.sync.refresh();
  assert.deepEqual(f.requests, [remote]); assert.deepEqual(f.pairs, [remote]);
  const entries = await f.catalog.list();
  assert.equal(entries.find(entry => entry.environmentId === remote)?.autoAddedVia, local);
  assert.equal(entries.find(entry => entry.environmentId === other)?.autoAddedVia, undefined);
});

test("Unlink or loss of full access removes only auto-added sessions, revoking best effort", async t => {
  const f = fixture(t);
  await f.catalog.upsert(record(other)); f.setLinks([link(), link(other)]); await f.sync.refresh();
  f.setLinks([link(other)]); await f.sync.refresh();
  assert.deepEqual(f.revoked, [remote]); assert.deepEqual((await f.catalog.list()).map(entry => entry.environmentId), [other]);
  assert.equal(await f.catalog.wasRemoved(remote), false);
  f.setLinks([link(), link(other)]); await f.sync.refresh();
  assert.equal(f.pairs.length, 2, "Restoring a full-access link can auto-add again");
  f.failRevoke(); f.setLinks([link(remote, "read-only"), link(other, "read-only")]); await f.sync.refresh();
  assert.deepEqual(f.revoked, [remote, remote]); assert.deepEqual((await f.catalog.list()).map(entry => entry.environmentId), [other]);
});

test("Turning additions off still follows existing links; an unsuccessful read never removes machines", async t => {
  const f = fixture(t); await f.sync.refresh();
  f.setAdds(false); f.setLinks([link(id("new"))]); await f.sync.refresh();
  assert.deepEqual(f.pairs, [remote]); assert.deepEqual(f.revoked, [remote]);
  await f.catalog.upsertAutoAdded(record(), local);
  f.failList(); await f.sync.refresh(); assert.equal((await f.catalog.list()).length, 1);
});

test("Removal and revocation are remembered across windows; manual re-pair clears the marker and provenance", async t => {
  const secrets = memorySecrets(), f = fixture(t, secrets);
  await f.sync.refresh(); await f.catalog.remove(remote);
  const next = fixture(t, secrets); await next.sync.refresh(); assert.deepEqual(next.requests, []);
  await next.catalog.upsert(record(remote, { accessToken: "manual" }));
  assert.equal(await f.catalog.wasRemoved(remote), false);
  next.setLinks([]); await next.sync.refresh(); assert.equal((await f.catalog.list())[0]?.accessToken, "manual");
  assert.equal(await next.catalog.removeIfToken(remote, "wrong-token"), false); assert.equal(await f.catalog.wasRemoved(remote), false);
  assert.equal(await next.catalog.removeIfToken(remote, "manual"), true);
  const afterRevoke = fixture(t, secrets); await afterRevoke.sync.refresh(); assert.deepEqual(afterRevoke.requests, []);
  assert.equal(await afterRevoke.catalog.wasRemoved(remote), true);
});

test("Simultaneous windows claim a linked machine before pairing", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-machine-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const secrets = memorySecrets(), a = fixture(t, secrets, root), b = fixture(t, secrets, root);
  await Promise.all([a.sync.refresh(), b.sync.refresh()]);
  assert.equal(a.requests.length + b.requests.length, 1); assert.equal(a.pairs.length + b.pairs.length, 1);
  assert.equal((await a.catalog.list()).length, 1);
  assert.deepEqual([...a.revoked, ...b.revoked], []);
});


test("An unreachable machine stays available for manual connection and retries after relinking", async t => {
  const f = fixture(t);
  let reachable = false;
  const sync = createSharedMachineList({ ...f.options, reaches: async () => reachable }); t.after(sync.dispose);
  await sync.refresh(); await sync.refresh();
  assert.deepEqual(f.requests, [remote]); assert.deepEqual(f.pairs, []);
  assert.equal(sync.linkedMachines()[0]?.environmentId, remote);
  assert.deepEqual(sync.linkedMachines()[0]?.urls, [`https://${remote}.invalid`], "A pairing attempt retains the address for explicit manual Connect");
  assert.deepEqual(await f.catalog.list(), []);
  f.setLinks([]); await sync.refresh();
  reachable = true; f.setLinks([link()]); await sync.refresh();
  assert.deepEqual(f.requests, [remote, remote]);
  assert.deepEqual(f.pairs, [remote]);
  assert.equal((await f.catalog.list())[0]?.autoAddedVia, local);
});

test("A manual pairing completed during auto-add wins, and only the unused automatic session is revoked", async t => {
  const f = fixture(t);
  const sync = createSharedMachineList({ ...f.options, pair: async () => {
    await f.catalog.upsert(record(remote, { accessToken: "manual" }));
    return record(remote, { accessToken: "automatic" });
  }, revoke: async entry => { assert.equal(entry.accessToken, "automatic"); f.revoked.push(entry.environmentId); } });
  t.after(sync.dispose);
  await sync.refresh(); f.setLinks([]); await sync.refresh();
  assert.equal((await f.catalog.list())[0]?.accessToken, "manual");
  assert.deepEqual(f.revoked, [remote]);
});


test("A pairing replaced by another host after saving is revoked", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-machine-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const secrets = memorySecrets(), a = fixture(t, secrets, root), b = fixture(t, secrets, root);
  const upsert = a.catalog.upsertAutoAdded.bind(a.catalog);
  t.mock.method(a.catalog, "upsertAutoAdded", async (...args: Parameters<typeof upsert>) => {
    const saved = await upsert(...args);
    await b.catalog.upsert(record(remote, { accessToken: "manual" }));
    return saved;
  });
  const sync = createSharedMachineList({ ...a.options, revoke: async entry => {
    assert.equal(entry.accessToken, `token-${remote}`);
    a.revoked.push(entry.environmentId);
  } });
  t.after(sync.dispose);
  await sync.refresh();
  assert.equal((await b.catalog.list())[0]?.accessToken, "manual");
  assert.deepEqual(a.revoked, [remote]);
});


test("The poll exists only for a focused, enabled and supported local server; focus refreshes once", async t => {
  const original = globalThis.setInterval;
  const timers = t.mock.method(globalThis, "setInterval", (...args: Parameters<typeof original>) => original(...args));
  const clear = t.mock.method(globalThis, "clearInterval", globalThis.clearInterval);
  const f = fixture(t); f.setEnabled(false);
  await f.sync.refresh();
  assert.equal(timers.mock.callCount(), 0); assert.equal(f.listCalls(), 0);
  f.setEnabled(true); f.client.config = config("0.1.14"); await f.sync.refresh();
  assert.equal(timers.mock.callCount(), 0); assert.equal(f.listCalls(), 0);
  f.client.config = config(); f.setFocused(false); await f.sync.refresh();
  assert.equal(timers.mock.callCount(), 0); assert.equal(f.listCalls(), 0);
  f.setFocused(true); f.setLinks([]); await f.sync.refresh();
  assert.equal(timers.mock.callCount(), 1); assert.equal(f.listCalls(), 1);
  f.setFocused(false); await f.sync.refresh();
  assert.equal(clear.mock.callCount(), 1); assert.equal(f.listCalls(), 1);
  f.setFocused(true); await f.sync.refresh();
  assert.equal(timers.mock.callCount(), 2); assert.equal(f.listCalls(), 2);
  f.setEnabled(false); await f.sync.refresh();
  assert.equal(clear.mock.callCount(), 2); assert.equal(f.listCalls(), 2);
  f.setEnabled(true); f.setAdds(false); await f.sync.refresh();
  assert.equal(timers.mock.callCount(), 2, "No automatic additions or automatically paired entries to maintain");
});

test("Unchanged links skip all catalog reads, while changed entries invalidate the cached snapshot", async t => {
  const f = fixture(t);
  await f.catalog.upsert(record(remote)); await f.catalog.upsert(record(other));
  f.setLinks([link(), link(other)]);
  const list = t.mock.method(f.catalog, "list", f.catalog.list.bind(f.catalog));
  const removed = t.mock.method(f.catalog, "wasRemoved", f.catalog.wasRemoved.bind(f.catalog));
  await f.sync.refresh();
  assert.equal(list.mock.callCount(), 1); assert.equal(removed.mock.callCount(), 2);
  f.setLinks([link(other), link()]); await f.sync.refresh();
  assert.equal(list.mock.callCount(), 1); assert.equal(removed.mock.callCount(), 2);
  f.setLinks([link(other), link(remote, "read-only")]); await f.sync.refresh();
  assert.equal(list.mock.callCount(), 1); assert.equal(removed.mock.callCount(), 2);
  await f.catalog.remove(remote); await f.sync.refresh();
  assert.equal(list.mock.callCount(), 2); assert.equal(removed.mock.callCount(), 4);
  assert.deepEqual(f.requests, []);
});


test("A failed automatic removal is retried even when the next link list is unchanged", async t => {
  const f = fixture(t); await f.sync.refresh();
  const remove = f.catalog.removeAutoAdded.bind(f.catalog);
  let attempts = 0;
  t.mock.method(f.catalog, "removeAutoAdded", async (...args: Parameters<typeof remove>) => {
    if (++attempts === 1) throw new Error("Storage unavailable");
    return remove(...args);
  });
  f.setLinks([]); await f.sync.refresh();
  assert.equal((await f.catalog.list()).length, 1);
  await f.sync.refresh();
  assert.equal((await f.catalog.list()).length, 0);
  assert.deepEqual(f.revoked, [remote]);
});


test("Names with missing access can add and retain machines; known lower access or absence removes them", async t => {
  const f = fixture(t);
  const legacy = id("legacy");
  await f.sync.refresh();
  f.setLinks([{ environmentId: remote, label: remote }, { environmentId: legacy, label: legacy }]);
  await f.sync.refresh();
  assert.deepEqual(f.revoked, []);
  assert.deepEqual(f.pairs, [remote, legacy], "An older server's unknown access remains eligible for a pairing request");
  assert.deepEqual((await f.catalog.list()).map(entry => entry.environmentId), [remote, legacy]);
  f.setLinks([link(remote, "read-only"), { environmentId: legacy, label: legacy }]);
  await f.sync.refresh();
  assert.deepEqual(f.revoked, [remote]);
  assert.deepEqual((await f.catalog.list()).map(entry => entry.environmentId), [legacy]);
  f.setLinks([]); await f.sync.refresh();
  assert.deepEqual(f.revoked, [remote, legacy], "An absent name means the link disappeared or expired");
  assert.deepEqual(await f.catalog.list(), []);
});

test("T3 Code's Machines page takes over only from the release that has it, while machines are added automatically", () => {
  const rev4 = config("0.1.17-rev.4");
  assert.equal(machinesManagedInT3Code(true, true, rev4), true);
  assert.equal(machinesManagedInT3Code(true, true, config("0.1.17-rev.3")), false);
  assert.equal(machinesManagedInT3Code(true, true, config("0.1.17")), false, "upstream keeps VS Code's own machine list");
  assert.equal(machinesManagedInT3Code(false, true, rev4), false);
  assert.equal(machinesManagedInT3Code(true, false, rev4), false, "nothing would add machines then");
  assert.equal(machinesManagedInT3Code(true, true, null), false);
});

test("A machine signed out here comes back when asked, or when T3 Code links it anew", async t => {
  const f = fixture(t);
  f.client.config = config("0.1.17-rev.4");
  await f.sync.refresh();
  await f.catalog.remove(remote);
  await f.sync.refresh();
  assert.deepEqual(await f.catalog.list(), [], "it stays signed out by itself");
  assert.equal(await f.sync.signIn(remote), true);
  assert.equal((await f.catalog.list()).length, 1);
  await f.catalog.remove(remote);
  f.setLinks([]); await f.sync.refresh();
  assert.equal(await f.sync.signIn(remote), false, "nothing links it");
  f.setLinks([link()]); await f.sync.refresh();
  assert.equal((await f.catalog.list()).length, 1);
});

test("Machines added with a key of their own move to the installation's key once, and keep it when that fails", async t => {
  const f = fixture(t);
  f.client.config = config("0.1.17-rev.4");
  const own = (await createDeviceKey()).stored;
  const old = record(remote, { auth: "dpop", dpopKey: own, accessToken: "old" });
  await f.catalog.upsertAutoAdded(old, local);
  await f.catalog.upsert(record(other, { auth: "dpop", dpopKey: own, accessToken: "hand" }));
  f.setLinks([link(), link(other)]);
  const pairNow = f.options.pair;
  f.options.pair = (async () => { throw new Error("offline"); }) as typeof pairNow;
  const failing = createSharedMachineList(f.options); t.after(failing.dispose);
  await failing.refresh();
  assert.equal((await f.catalog.list())[0]!.accessToken, "old");
  const key = await f.catalog.deviceKey();
  f.options.pair = (async (_url, options) => record(id(options!.expectedEnvironmentId!), { auth: "dpop", dpopKey: key, accessToken: "new", addedAt: "2026-12-08T00:00:00Z" })) as typeof pairNow;
  const working = createSharedMachineList(f.options); t.after(working.dispose);
  await working.refresh(); await working.refresh();
  assert.deepEqual((await f.catalog.list()).map(entry => [entry.environmentId, entry.accessToken]), [[remote, "new"], [other, "hand"]]);
  assert.deepEqual(f.revoked, [remote]);
});
