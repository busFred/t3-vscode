import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs, { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { tryAcquireCatalogLock } from "./environmentCatalogLock.js";
import {
  ENVIRONMENT_CATALOG_KEY, EnvironmentCatalog, EnvironmentPairingError, pairRemoteEnvironment,
  type EnvironmentPairingDeps, type RemoteEnvironmentRecord, type SecretBackend,
} from "./environmentCatalog.js";
import { ignoreChange } from "../shared/environmentActions.js";

function fakeSecrets() {
  const data = new Map<string, string>();
  const listeners = new Set<(event: { key: string }) => unknown>();
  const backend: SecretBackend = {
    get: async (key) => data.get(key),
    store: async (key, value) => { data.set(key, value); },
    delete: async (key) => { data.delete(key); },
    onDidChange: (listener) => { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
  };
  return { backend, data, fire: (key: string) => listeners.forEach((l) => l({ key })), listeners };
}

const record = (id: string, extra: Partial<RemoteEnvironmentRecord> = {}): RemoteEnvironmentRecord => ({
  environmentId: id, label: `Env ${id}`, httpBaseUrl: `https://${id}.example.ts.net/`, wsBaseUrl: `wss://${id}.example.ts.net/`,
  accessToken: `tok-${id}`, expiresAt: 1_000, scopes: ["a", "b"], enabled: true, addedAt: "2026-01-01T00:00:00.000Z", ...extra,
});

test("list is empty without data and for corrupt JSON", async () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  assert.deepEqual(await catalog.list(), []);
  s.data.set(ENVIRONMENT_CATALOG_KEY, "{not json");
  assert.deepEqual(await catalog.list(), []);
  s.data.set(ENVIRONMENT_CATALOG_KEY, JSON.stringify({ version: 1 }));
  assert.deepEqual(await catalog.list(), []);
});

test("upsert appends, replaces by id; remove and setEnabled work", async () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  await catalog.upsert(record("a"));
  await catalog.upsert(record("b"));
  await catalog.upsert(record("a", { label: "Renamed" }));
  assert.deepEqual((await catalog.list()).map((e) => [e.environmentId, e.label]), [["a", "Renamed"], ["b", "Env b"]]);
  await catalog.setEnabled("b", false);
  assert.equal((await catalog.list())[1]?.enabled, false);
  await catalog.remove("a");
  assert.deepEqual((await catalog.list()).map((e) => e.environmentId), ["b"]);
  await catalog.remove("missing");
  await catalog.setEnabled("missing", true);
  assert.equal((await catalog.list()).length, 1);
  assert.deepEqual(JSON.parse(s.data.get(ENVIRONMENT_CATALOG_KEY)!).version, 1);
});

test("removeIfToken keeps a pairing that was replaced with a new token", async () => {
  const catalog = new EnvironmentCatalog(fakeSecrets().backend);
  await catalog.upsert(record("a"));
  await catalog.upsert(record("a", { accessToken: "tok-repaired" }));
  await catalog.removeIfToken("a", "tok-a");
  assert.equal((await catalog.list())[0]?.accessToken, "tok-repaired");
  await catalog.removeIfToken("a", "tok-repaired");
  assert.equal((await catalog.list()).length, 0);
});

test("malformed entries are dropped silently", async () => {
  const s = fakeSecrets();
  const good = record("good", { serverVersion: "1.2.3", expiresAt: null });
  s.data.set(ENVIRONMENT_CATALOG_KEY, JSON.stringify({
    version: 1,
    environments: [good, null, 5, { environmentId: "x" }, { ...record("bad"), enabled: "yes" }, { ...record("bad2"), scopes: [1] }, { ...record("bad3"), expiresAt: "soon" }, good],
  }));
  const list = await new EnvironmentCatalog(s.backend).list();
  assert.deepEqual(list, [good]);
});

test("setIgnored stores, replaces and clears the ignored status", async () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  await catalog.upsert(record("a"));
  await catalog.upsert(record("b"));
  await catalog.setIgnored("a", "expiring");
  assert.equal((await catalog.list())[0]?.ignoredStatus, "expiring");
  assert.equal("ignoredStatus" in (await catalog.list())[1]!, false);
  await catalog.setIgnored("a", "expired");
  assert.equal((await catalog.list())[0]?.ignoredStatus, "expired");
  await catalog.setIgnored("a", null);
  assert.equal("ignoredStatus" in (await catalog.list())[0]!, false);
  assert.deepEqual((await catalog.list())[0], record("a"));
  await catalog.setIgnored("missing", "reconnecting");
  assert.equal((await catalog.list()).length, 2);
  // A fresh catalog instance over the same storage sees the persisted value.
  await catalog.setIgnored("b", "reconnecting");
  assert.equal((await new EnvironmentCatalog(s.backend).list())[1]?.ignoredStatus, "reconnecting");
});

test("a malformed ignoredStatus is dropped while the record is kept", async () => {
  const s = fakeSecrets();
  s.data.set(ENVIRONMENT_CATALOG_KEY, JSON.stringify({ version: 1, environments: [
    { ...record("ok"), ignoredStatus: "expired" },
    { ...record("bogus"), ignoredStatus: "connected" },
    { ...record("num"), ignoredStatus: 3 },
    { ...record("nul"), ignoredStatus: null },
  ] }));
  const list = await new EnvironmentCatalog(s.backend).list();
  assert.deepEqual(list.map((e) => [e.environmentId, e.ignoredStatus]), [["ok", "expired"], ["bogus", undefined], ["num", undefined], ["nul", undefined]]);
  for (const entry of list.slice(1)) assert.equal("ignoredStatus" in entry, false);
});

test("mutations re-read storage so another window's writes are kept", async () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  await catalog.upsert(record("a"));
  await catalog.list();
  // Another window adds "b" directly in storage.
  await new EnvironmentCatalog(s.backend).upsert(record("b"));
  await catalog.upsert(record("c"));
  assert.deepEqual((await catalog.list()).map((e) => e.environmentId), ["a", "b", "c"]);
});

test("concurrent mutations in one process are serialized", async () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  await Promise.all(["a", "b", "c", "d"].map((id) => catalog.upsert(record(id))));
  assert.deepEqual((await catalog.list()).map((e) => e.environmentId), ["a", "b", "c", "d"]);
});

test("Concurrent hosts sharing a lock directory preserve every catalog write", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const s = fakeSecrets();
  const a = new EnvironmentCatalog(s.backend, root), b = new EnvironmentCatalog(s.backend, root);
  await Promise.all([a.upsert(record("a")), b.upsert(record("b")), a.upsert(record("c")), b.upsert(record("d"))]);
  assert.deepEqual((await a.list()).map(entry => entry.environmentId).sort(), ["a", "b", "c", "d"]);
  await Promise.all([a.remove("a"), b.setEnabled("b", false), a.setIgnored("c", "expired")]);
  const entries = await b.list();
  assert.equal(entries.some(entry => entry.environmentId === "a"), false);
  assert.equal(entries.find(entry => entry.environmentId === "b")?.enabled, false);
  assert.equal(entries.find(entry => entry.environmentId === "c")?.ignoredStatus, "expired");
  assert.equal(await b.wasRemoved("a"), true);
});

test("Catalog locks recover abandoned owners and old empty directories without stealing a live lock", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const lock = join(root, createHash("sha256").update("catalog").digest("hex"));
  await mkdir(lock);
  await writeFile(join(lock, "owner.json"), JSON.stringify({ host: hostname(), pid: 2_147_483_647, token: "11111111-1111-4111-8111-111111111111" }));
  const contenders = await Promise.all([tryAcquireCatalogLock(root, "catalog"), tryAcquireCatalogLock(root, "catalog")]);
  const owners = contenders.filter(owner => owner !== null);
  assert.equal(owners.length, 1);
  const old = new Date(Date.now() - 180_000);
  await utimes(lock, old, old);
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  await owners[0]!();
  await mkdir(lock);
  await utimes(lock, old, old);
  const release = await tryAcquireCatalogLock(root, "catalog");
  assert.ok(release);
  await owners[0]!();
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null, "releasing an older lease twice cannot remove its replacement");
  await release();
});


test("Published locks expire across host changes and inaccessible reused PIDs; pairing has a longer lease", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const owner = async (identity: string, host: string) => {
    const lock = join(root, createHash("sha256").update(identity).digest("hex"));
    await mkdir(lock);
    const file = join(lock, "owner.json");
    await writeFile(file, JSON.stringify({ host, pid: 42, token: "11111111-1111-4111-8111-111111111111" }));
    return file;
  };
  const old = new Date(Date.now() - 60_000);
  const foreign = await owner("catalog", "another-host");
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  await utimes(foreign, old, old);
  const first = await tryAcquireCatalogLock(root, "catalog"); assert.ok(first); await first();
  const reused = await owner("catalog", hostname());
  // A separate token for this lock prevents collision with the prior lock's tombstone.
  await writeFile(reused, JSON.stringify({ host: hostname(), pid: 42, token: "22222222-2222-4222-8222-222222222222" }));
  t.mock.method(process, "kill", () => { throw Object.assign(new Error("permission denied"), { code: "EPERM" }); });
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  await utimes(reused, old, old);
  const second = await tryAcquireCatalogLock(root, "catalog"); assert.ok(second); await second();
  const pairing = await owner("auto-add:remote", "another-host");
  await utimes(pairing, old, old);
  assert.equal(await tryAcquireCatalogLock(root, "auto-add:remote"), null);
  const muchOlder = new Date(Date.now() - 360_000);
  await utimes(pairing, muchOlder, muchOlder);
  const third = await tryAcquireCatalogLock(root, "auto-add:remote"); assert.ok(third); await third();
});

for (const [name, contents] of [
  ["empty", ""],
  ["corrupt JSON", "{broken"],
  ["malformed token", JSON.stringify({ host: hostname(), pid: process.pid, token: "invalid-token" })],
] as const) {
  test(`A ${name} owner is kept while fresh and safely recovered after expiry`, async t => {
    const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const lock = join(root, createHash("sha256").update("catalog").digest("hex"));
    await mkdir(lock);
    const file = join(lock, "owner.json");
    await writeFile(file, contents);
    assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
    const old = new Date(Date.now() - 60_000);
    await utimes(file, old, old);
    const contenders = await Promise.all(Array.from({ length: 4 }, () => tryAcquireCatalogLock(root, "catalog")));
    const owners = contenders.filter(owner => owner !== null);
    assert.equal(owners.length, 1);
    assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
    // A recovered owner has its own retirement token, so it can also expire normally.
    await utimes(file, old, old);
    const replacement = await tryAcquireCatalogLock(root, "catalog"); assert.ok(replacement);
    await owners[0]!();
    assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
    await replacement();
  });
}

test("An unreadable owner uses its file age; a missing owner uses the directory age", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const lock = join(root, createHash("sha256").update("catalog").digest("hex"));
  const file = join(lock, "owner.json");
  await mkdir(lock);
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  const old = new Date(Date.now() - 60_000);
  await utimes(lock, old, old);
  const release = await tryAcquireCatalogLock(root, "catalog"); assert.ok(release);
  const open = fs.open.bind(fs);
  const unreadable = t.mock.method(fs, "open", async (...args: Parameters<typeof fs.open>) => {
    if (args[0] === file) throw Object.assign(new Error("cannot read"), { code: "EACCES" });
    return open(...args);
  });
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  await utimes(file, old, old);
  const replacement = await tryAcquireCatalogLock(root, "catalog"); assert.ok(replacement);
  unreadable.mock.restore();
  await release();
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  await replacement();
});

test("A stale rename reporting Windows EPERM is retried and an expired owner cannot release a replacement", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const release = await tryAcquireCatalogLock(root, "catalog"); assert.ok(release);
  const lock = join(root, createHash("sha256").update("catalog").digest("hex"));
  const old = new Date(Date.now() - 60_000);
  await utimes(join(lock, "owner.json"), old, old);
  const rename = fs.rename.bind(fs);
  let renamed = false;
  t.mock.method(fs, "rename", async (...args: Parameters<typeof fs.rename>) => {
    await rename(...args);
    if (!renamed) { renamed = true; throw Object.assign(new Error("lost race"), { code: "EPERM" }); }
  });
  const replacement = await tryAcquireCatalogLock(root, "catalog"); assert.ok(replacement);
  await release();
  assert.equal(await tryAcquireCatalogLock(root, "catalog"), null);
  await replacement();
});

test("Release retries transient unlink failures and uses recursive cleanup if unlink remains blocked", async t => {
  const root = await mkdtemp(join(tmpdir(), "t3-catalog-locks-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const release = await tryAcquireCatalogLock(root, "catalog"); assert.ok(release);
  const unlink = fs.unlink.bind(fs), remove = fs.rm.bind(fs);
  let failures = 1, fallback = 0, failRemove = false;
  t.mock.method(fs, "unlink", async (file: Parameters<typeof fs.unlink>[0]) => {
    if (String(file).endsWith("owner.json") && failures-- > 0) throw Object.assign(new Error("busy"), { code: "EPERM" });
    return unlink(file);
  });
  t.mock.method(fs, "rm", async (...args: Parameters<typeof fs.rm>) => {
    fallback++;
    if (failRemove) throw Object.assign(new Error("busy"), { code: "EPERM" });
    return remove(...args);
  });
  await release(); assert.equal(fallback, 0);
  const replacement = await tryAcquireCatalogLock(root, "catalog"); assert.ok(replacement);
  failures = 3; failRemove = true;
  await assert.rejects(replacement(), /busy/);
  failures = 3; failRemove = false;
  await replacement(); assert.equal(fallback, 2);
  const final = await tryAcquireCatalogLock(root, "catalog"); assert.ok(final); await final();
});


test("a failed write does not wedge later mutations", async () => {
  const s = fakeSecrets();
  let fail = true;
  const backend: SecretBackend = { ...s.backend, store: async (k, v) => { if (fail) throw new Error("boom"); await s.backend.store(k, v); } };
  const catalog = new EnvironmentCatalog(backend);
  await assert.rejects(catalog.upsert(record("a")), /boom/);
  fail = false;
  await catalog.upsert(record("b"));
  assert.deepEqual((await catalog.list()).map((e) => e.environmentId), ["b"]);
});

test("onDidChange only fires for the catalog key and can be disposed", () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  let count = 0;
  const sub = catalog.onDidChange(() => { count += 1; });
  s.fire("other.key");
  assert.equal(count, 0);
  s.fire(ENVIRONMENT_CATALOG_KEY);
  assert.equal(count, 1);
  sub.dispose();
  s.fire(ENVIRONMENT_CATALOG_KEY);
  assert.equal(count, 1);
  assert.equal(s.listeners.size, 0);
});

const TOKEN = "SECRETTOKEN123";
const link = `https://box.tailnet.ts.net/pair#token=${TOKEN}`;
const okDeps = (over: Partial<EnvironmentPairingDeps> = {}): Partial<EnvironmentPairingDeps> => ({
  fetchDescriptor: async () => ({ environmentId: "env-remote", label: "Remote Box", serverVersion: "9.9.9", orchestrationProtocolVersion: 2 }),
  bootstrap: async () => ({ access_token: "bearer-1", expires_in: 100, scope: "read write" }),
  now: () => 5_000,
  ...over,
});

test("pairRemoteEnvironment returns a record on success", async () => {
  let seen: { httpBaseUrl: string; credential: string } | undefined;
  const rec = await pairRemoteEnvironment(link, {
    localEnvironmentId: "env-local",
    deps: okDeps({ bootstrap: async (input) => { seen = input; return { access_token: "bearer-1", expires_in: 100, scope: "read write" }; } }),
  });
  assert.deepEqual(seen, { httpBaseUrl: "https://box.tailnet.ts.net/", credential: TOKEN });
  assert.deepEqual(rec, {
    environmentId: "env-remote", label: "Remote Box", httpBaseUrl: "https://box.tailnet.ts.net/", wsBaseUrl: "wss://box.tailnet.ts.net/",
    accessToken: "bearer-1", expiresAt: 5_000 + 100_000, scopes: ["read", "write"], enabled: true,
    addedAt: new Date(5_000).toISOString(), serverVersion: "9.9.9",
  });
});

test("pairRemoteEnvironment allows plain http only for loopback", async () => {
  await assert.rejects(
    pairRemoteEnvironment(`http://box.example.com/pair#token=${TOKEN}`, { deps: okDeps() }),
    (e: Error) => e instanceof EnvironmentPairingError && e.message === "Use an https pairing link; plain http would send the token unencrypted." && !e.message.includes(TOKEN),
  );
  for (const host of ["localhost:3773", "127.0.0.1:3773", "[::1]:3773"]) {
    const rec = await pairRemoteEnvironment(`http://${host}/pair#token=${TOKEN}`, { deps: okDeps() });
    assert.match(rec.httpBaseUrl, /^http:\/\//);
  }
});

test("pairRemoteEnvironment rejects invalid links and links without a token", async () => {
  for (const bad of ["", "not a url", "ftp://x/pair#token=ABC", "https://box.example.com/pair"]) {
    await assert.rejects(pairRemoteEnvironment(bad, { deps: okDeps() }), EnvironmentPairingError);
  }
});

test("pairRemoteEnvironment rejects the local environment and old protocols", async () => {
  await assert.rejects(
    pairRemoteEnvironment(link, { localEnvironmentId: "env-remote", deps: okDeps() }),
    { message: "This link is for the local T3 server, which is already connected." },
  );
  await assert.rejects(
    pairRemoteEnvironment(link, { deps: okDeps({ fetchDescriptor: async () => ({ environmentId: "e", label: "l", orchestrationProtocolVersion: 1 }) }) }),
    /protocol 2/,
  );
});

test("pairRemoteEnvironment maps failures without leaking the token", async () => {
  const cases: Array<[Partial<EnvironmentPairingDeps>, RegExp]> = [
    [{ bootstrap: async () => { throw Object.assign(new Error(`status 401 ${TOKEN}`), { status: 401 }); } }, /expired or already used/],
    [{ bootstrap: async () => { throw { _tag: "EnvironmentAuthInvalidError", message: TOKEN }; } }, /expired or already used/],
    [{ bootstrap: async () => { throw new Error("wrapper", { cause: { error: { status: 403 } } }); } }, /expired or already used/],
    [{ bootstrap: async () => { throw new Error(`boom ${TOKEN}`); } }, /Could not complete pairing/],
    [{ fetchDescriptor: async () => { throw new Error(`ECONNREFUSED ${link}`); } }, /Could not reach/],
  ];
  for (const [over, pattern] of cases) {
    await assert.rejects(pairRemoteEnvironment(link, { deps: okDeps(over) }), (e: Error) => {
      assert.ok(e instanceof EnvironmentPairingError);
      assert.match(e.message, pattern);
      assert.ok(!e.message.includes(TOKEN) && !e.message.includes("#token"));
      return true;
    });
  }
});

test("unignore clears the ignored status and the cleared state persists", async () => {
  const s = fakeSecrets();
  const catalog = new EnvironmentCatalog(s.backend);
  await catalog.upsert(record("a"));
  await catalog.setIgnored("a", ignoreChange("ignore", "reconnecting"));
  assert.equal((await new EnvironmentCatalog(s.backend).list())[0]?.ignoredStatus, "reconnecting");
  await catalog.setIgnored("a", ignoreChange("unignore", "reconnecting"));
  const reread = await new EnvironmentCatalog(s.backend).list();
  assert.equal("ignoredStatus" in reread[0]!, false);
  assert.deepEqual(reread[0], record("a"));
});

test("pairRemoteEnvironment rejects a different machine before signing in there", async () => {
  let signedIn = false;
  const deps = okDeps({ bootstrap: async () => { signedIn = true; return { access_token: "bearer-1", expires_in: 100, scope: "read write" }; } });
  await assert.rejects(pairRemoteEnvironment(link, { expectedEnvironmentId: "env-other", deps }), (error: Error) => /different T3 machine/.test(error.message) && !error.message.includes(TOKEN));
  assert.equal(signedIn, false);
  assert.equal((await pairRemoteEnvironment(link, { expectedEnvironmentId: "env-remote", deps })).environmentId, "env-remote");
});
