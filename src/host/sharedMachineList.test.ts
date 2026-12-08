import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId, type PeerLinkSummary, type ServerConfig, type PeerLinkClientPairingResult } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { EnvironmentCatalog, type RemoteEnvironmentRecord, type SecretBackend, type pairRemoteEnvironment } from "./environmentCatalog.js";
import { createSharedMachineList, sharedMachineListSupported } from "./sharedMachineList.js";

const id = EnvironmentId.make;
const local = id("local"), remote = id("remote"), other = id("hand-paired");
const time = DateTime.makeUnsafe("2026-12-07T00:00:00Z");
const config = (version = "0.1.14-rev.1") => ({ environment: { environmentId: local, label: "Local", serverVersion: version, capabilities: { peerLinks: true, linkClientPairing: true } }, settings: { linkedEnvironmentsEnabled: true } }) as unknown as ServerConfig;
const link = (environmentId = remote, access: PeerLinkSummary["access"] = "full-access", status: PeerLinkSummary["status"] = "reachable"): PeerLinkSummary => ({ environmentId, label: environmentId, urls: [`https://${environmentId}.invalid`], access, status, linkedAt: time, expiresAt: time, lastReachedAt: null, lastError: null });
const record = (environmentId = remote, extra: Partial<RemoteEnvironmentRecord> = {}): RemoteEnvironmentRecord => ({ environmentId, label: environmentId, httpBaseUrl: `https://${environmentId}.invalid`, wsBaseUrl: `wss://${environmentId}.invalid`, accessToken: `token-${environmentId}`, expiresAt: Date.now() + 100_000, scopes: [], enabled: true, addedAt: "2026-12-07T00:00:00Z", ...extra });
function memorySecrets(): SecretBackend {
  const data = new Map<string, string>();
  return { get: async key => data.get(key), store: async (key, value) => { data.set(key, value); }, delete: async key => { data.delete(key); }, onDidChange: () => ({ dispose() {} }) };
}
function fixture(t: test.TestContext, secrets = memorySecrets()) {
  const catalog = new EnvironmentCatalog(secrets);
  const requests: string[] = [], pairs: string[] = [], revoked: string[] = [];
  let enabled = true, addLinkedMachines = true, failList = false, revokeFails = false;
  let links: PeerLinkSummary[] = [link()];
  const client = { config: config(), connected: true,
    listPeerLinks: async () => { if (failList) throw new Error("offline"); return { links }; },
    pairLinkedClient: async (target: EnvironmentId): Promise<PeerLinkClientPairingResult> => {
      requests.push(target); return { type: "credential", environmentId: target, label: target, urls: [`https://${target}.invalid`], credential: "synthetic-pairing-code", expiresAt: time };
    },
  };
  const options = { catalog, client, enabled: () => enabled, addLinkedMachines: () => addLinkedMachines,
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
  return { catalog, client, sync, options, requests, pairs, revoked, setLinks: (value: PeerLinkSummary[]) => { links = value; }, setEnabled: (value: boolean) => { enabled = value; }, setAdds: (value: boolean) => { addLinkedMachines = value; }, failList: () => { failList = true; }, failRevoke: () => { revokeFails = true; } };
}

test("Shared machine list is gated on a connected local fork and pairing capability", async t => {
  const f = fixture(t);
  assert.equal(sharedMachineListSupported(false, config(), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14"), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.0"), true), false);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.2"), false), false);
  assert.equal(sharedMachineListSupported(true, config(), true), true);
  assert.equal(sharedMachineListSupported(true, config("0.1.14-rev.2"), true), true);
  assert.equal(sharedMachineListSupported(true, config("0.1.15-nightly.1"), true), false);
  f.setEnabled(false); await f.sync.refresh(); assert.deepEqual(f.requests, []);
  f.setEnabled(true); f.client.config = config("0.1.14"); await f.sync.refresh(); assert.deepEqual(f.requests, []);
  f.client.config = config(); f.client.connected = false; await f.sync.refresh(); assert.deepEqual(f.requests, []);
});

test("Full-access links auto-add once, skipping self, hand-paired, narrow and expired links", async t => {
  const f = fixture(t);
  await f.catalog.upsert(record(other));
  f.setLinks([link(), link(local), link(other), link(id("narrow"), "read-only"), link(id("expired"), "full-access", "expired")]);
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
  const secrets = memorySecrets(), a = fixture(t, secrets), b = fixture(t, secrets);
  await Promise.all([a.sync.refresh(), b.sync.refresh()]);
  assert.equal(a.requests.length + b.requests.length, 1); assert.equal(a.pairs.length + b.pairs.length, 1);
  assert.equal((await a.catalog.list()).length, 1);
});


test("An unreachable linked machine stays available for manual connection without a retry loop", async t => {
  const f = fixture(t);
  const sync = createSharedMachineList({ ...f.options, reaches: async () => false }); t.after(sync.dispose);
  await sync.refresh(); await sync.refresh();
  assert.deepEqual(f.requests, [remote]); assert.deepEqual(f.pairs, []);
  assert.equal(sync.linkedMachines()[0]?.environmentId, remote);
  assert.deepEqual(await f.catalog.list(), []);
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
