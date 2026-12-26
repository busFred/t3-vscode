import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SERVER_SETTINGS, type ServerSettingsPatch } from "@t3tools/contracts/settings";
import { machineEntryKey } from "@t3tools/contracts/everywhereSettings";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type ServerConfig } from "@t3tools/contracts/server";
import { FakeTransport, harness, provider, viewsHarness } from "./testing/fakeTransport.js";
import { settleEverywhere } from "@t3tools/shared/everywhereSettings";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import type { ModelPickerPreferences } from "../shared/modelPreferences.js";

function fixture() {
  const client = new FakeTransport();
  const models = [...provider.models, { slug: "luna", name: "Luna", isCustom: false, capabilities: null }, { slug: "terra", name: "Terra", isCustom: false, isLegacy: true, capabilities: null }];
  client.config = { providers: [{ ...provider, models }, { ...provider, instanceId: ProviderInstanceId.make("other-kimi"), models }] };
  let preferences: ModelPickerPreferences = { favoriteModels: [{ instanceId: "other-kimi", model: "luna" }], providerModelPreferences: {} };
  const options = { modelPreferences: () => preferences, saveModelPreferences: async (value: ModelPickerPreferences) => { preferences = value; } };
  return { client, options };
}
test("Local model preferences persist and broadcast without changing conversations or catalogs", async (t) => {
  const { client, options } = fixture(); const { host } = await harness(options, client); t.after(() => host.dispose());
  host.registerView("other-tab");
  const initial = host.snapshot(); const other = host.snapshot("other-tab");
  await host.toggleFavoriteModel("kimi", "terra");
  await host.setModelVisibility("kimi", provider.models[0]!.slug, false);
  await host.setModelVisibility("kimi", "terra", true);
  await host.moveModel("kimi", "luna", "up");
  const snapshot = host.snapshot("other-tab");
  assert.deepEqual(snapshot.favoriteModels, [{ instanceId: "other-kimi", model: "luna" }, { instanceId: "kimi", model: "terra" }]);
  assert.deepEqual(snapshot.providerModelPreferences, options.modelPreferences().providerModelPreferences);
  assert.deepEqual(snapshot.providers, initial.providers);
  assert.deepEqual(snapshot.draft, other.draft); assert.deepEqual(host.snapshot().threads, initial.threads);
  assert.equal(client.commands.length, 0);
  const restarted = await harness(options, client); t.after(() => restarted.host.dispose());
  assert.deepEqual(restarted.host.snapshot().providerModelPreferences, snapshot.providerModelPreferences);
  assert.deepEqual(restarted.host.snapshot().favoriteModels, snapshot.favoriteModels);
});
test("Visibility, ordering and favorites serialize independent updates by provider instance", async (t) => {
  const { client, options } = fixture(); const { host } = await harness(options, client); t.after(() => host.dispose());
  await Promise.all([host.setModelVisibility("kimi", provider.models[0]!.slug, false), host.moveModel("kimi", "luna", "up"), host.toggleFavoriteModel("kimi", "luna")]);
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi, { hiddenModels: ["terra", provider.models[0]!.slug], modelOrder: ["luna", provider.models[0]!.slug, "terra"] });
  assert.deepEqual(host.snapshot().favoriteModels, [{ instanceId: "other-kimi", model: "luna" }, { instanceId: "kimi", model: "luna" }]);
  assert.equal(host.snapshot().providerModelPreferences?.["other-kimi"], undefined);
  await host.setModelVisibility("kimi", "terra", true);
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi?.hiddenModels, [provider.models[0]!.slug]);
  await host.moveModel("kimi", "luna", "up"); // Boundary move is a no-op.
  assert.equal(host.snapshot().providerModelPreferences?.kimi?.modelOrder[0], "luna");
  for (const action of [host.setModelVisibility("missing", "luna", false), host.setModelVisibility("kimi", "missing", false),
    host.setModelVisibility("kimi", "luna", "false"), host.moveModel("kimi", "luna", "sideways")]) await assert.rejects(action);
  assert.equal(client.commands.length, 0);
});
test("Failed preference persistence preserves the prior display settings and favorites", async (t) => {
  const { client, options } = fixture(); const initial = options.modelPreferences();
  const { host } = await harness({ ...options, saveModelPreferences: async () => { throw new Error("Disk full"); } }, client); t.after(() => host.dispose());
  await assert.rejects(host.setModelVisibility("kimi", provider.models[0]!.slug, false), /Disk full/);
  assert.deepEqual(host.snapshot().favoriteModels, initial.favoriteModels);
  assert.deepEqual(host.snapshot().providerModelPreferences, initial.providerModelPreferences);
});

test("Providers named constructor can update visibility and ordering without inherited preferences", async (t) => {
  const { client, options } = fixture();
  client.config = { providers: [...client.config.providers, { ...client.config.providers[0]!, instanceId: ProviderInstanceId.make("constructor") }] };
  const { host } = await harness(options, client); t.after(() => host.dispose());
  await host.setModelVisibility("constructor", "terra", true);
  await host.moveModel("constructor", "terra", "up");
  const own = host.snapshot().providerModelPreferences!;
  assert.equal(Object.hasOwn(own, "constructor"), true);
  assert.deepEqual(own.constructor, { hiddenModels: [], modelOrder: [provider.models[0]!.slug, "terra", "luna"] });
});

test("Drag ordering validates the entire provider order and preserves other preferences", async (t) => {
  const { client, options } = fixture(); const { host } = await harness(options, client); t.after(() => host.dispose());
  host.registerView("another-tab");
  const original = host.snapshot(); const order = client.config.providers[0]!.models.map((model) => model.slug);
  await host.reorderModel("kimi", "terra", order[0]!, order);
  const next = ["terra", ...order.filter((slug) => slug !== "terra")];
  assert.deepEqual(host.snapshot("another-tab").providerModelPreferences?.kimi, { hiddenModels: ["terra"], modelOrder: next });
  assert.deepEqual(host.snapshot().favoriteModels, original.favoriteModels);
  assert.deepEqual(host.snapshot().threads, original.threads);
  await assert.rejects(host.reorderModel("kimi", "luna", null, order), /order changed/);
  await assert.rejects(host.reorderModel("kimi", "luna", "foreign-model", next), /Invalid model destination/);
  await host.reorderModel("kimi", "terra", null, next);
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi?.modelOrder, order);
  assert.equal(client.commands.length, 0);
});

test("A failed drag save retains the confirmed order", async (t) => {
  const { client, options } = fixture();
  const { host } = await harness({ ...options, saveModelPreferences: async () => { throw new Error("Disk full"); } }, client); t.after(() => host.dispose());
  await assert.rejects(host.reorderModel("kimi", "terra", client.config.providers[0]!.models[0]!.slug, client.config.providers[0]!.models.map((model) => model.slug)), /Disk full/);
  assert.deepEqual(host.snapshot().providerModelPreferences, {});
});

test("Fork preferences display saved local preferences until the server sends settings", async t => {
  const { client, options } = fixture();
  await options.saveModelPreferences({ ...options.modelPreferences(), providerModelPreferences: { kimi: { hiddenModels: ["terra"], modelOrder: ["luna", "terra"] } } });
  const local = options.modelPreferences();
  const environment = { environmentId: "audit", label: "Audit", serverVersion: "0.1.14-rev.1", capabilities: {} } as ServerConfig["environment"];
  client.config = { ...client.config, environment };
  const { host } = await harness({ ...options, forkFeaturesEnabled: () => true }, client); t.after(() => host.dispose());
  assert.deepEqual(host.snapshot().favoriteModels, local.favoriteModels);
  assert.deepEqual(host.snapshot().providerModelPreferences, local.providerModelPreferences);
  client.config = { ...client.config, settings: { ...DEFAULT_SERVER_SETTINGS, favorites: [], providerModelPreferences: {} } };
  assert.deepEqual(host.snapshot().favoriteModels, []);
  assert.deepEqual(host.snapshot().providerModelPreferences, {});
  assert.deepEqual(options.modelPreferences(), local);
});

test("Fork preference opt-in reads and writes server settings without changing saved VS Code preferences", async (t) => {
  const { client, options } = fixture();
  const local = options.modelPreferences();
  let enabled = false;
  const environment = { environmentId: "audit", label: "Audit", serverVersion: "0.1.14-rev.1", capabilities: {} } as ServerConfig["environment"];
  client.config = { ...client.config, environment, settings: { ...DEFAULT_SERVER_SETTINGS, favorites: [{ provider: provider.instanceId, model: "luna" }], providerModelPreferences: { [provider.instanceId]: { hiddenModels: ["terra"], modelOrder: ["luna", "terra"] } } } };
  const writes: ServerSettingsPatch[] = [];
  Object.assign(client, { updateSettings: async (patch: ServerSettingsPatch) => {
    writes.push(patch);
    const settings = applyServerSettingsPatch(client.config.settings!, patch);
    client.config = { ...client.config, settings };
    return settings;
  } });
  const { host } = await harness({ ...options, forkFeaturesEnabled: () => enabled }, client); t.after(() => host.dispose());
  assert.deepEqual(host.snapshot().favoriteModels, local.favoriteModels);
  enabled = true;
  assert.deepEqual(host.snapshot().favoriteModels, [{ instanceId: "kimi", model: "luna" }]);
  host.registerView("preference-tab");
  const favoriteModels = host.snapshot().favoriteModels;
  assert.strictEqual(host.snapshot().favoriteModels, favoriteModels);
  assert.strictEqual(host.snapshot("preference-tab").favoriteModels, favoriteModels, "Views share the mapped array until settings change");
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi, { hiddenModels: ["terra"], modelOrder: ["luna", "terra"] });
  await host.toggleFavoriteModel("kimi", "luna");
  await host.setModelVisibility("kimi", "terra", true);
  await host.moveModel("kimi", "terra", "up");
  assert.deepEqual(writes, [
    { setModelFavorites: [{ provider: "kimi", model: "luna", favorite: false }] },
    { setModelsHidden: [{ provider: "kimi", model: "terra", hidden: false }] },
    { setProviderModelOrder: { provider: "kimi", modelOrder: ["terra", "luna", provider.models[0]!.slug] } },
  ]);
  assert.deepEqual(host.snapshot().favoriteModels, []);
  assert.notStrictEqual(host.snapshot().favoriteModels, favoriteModels);
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi, { hiddenModels: [], modelOrder: ["terra", "luna", provider.models[0]!.slug] });
  assert.deepEqual(options.modelPreferences(), local);
  enabled = false;
  assert.deepEqual(host.snapshot().favoriteModels, local.favoriteModels);
  assert.deepEqual(host.snapshot().providerModelPreferences, local.providerModelPreferences);
  enabled = true;
  client.config = { ...client.config, environment: { ...environment, serverVersion: "0.1.14" } };
  assert.deepEqual(host.snapshot().favoriteModels, local.favoriteModels);
  await host.toggleFavoriteModel("kimi", "luna");
  assert.equal(writes.length, 3);
  assert.deepEqual(options.modelPreferences().favoriteModels, [...local.favoriteModels, { instanceId: "kimi", model: "luna" }]);
});

test("Shared preferences route from each view's server and propagate only to connected compatible provider instances", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose());
  const localModel = provider.models[0]!.slug;
  const models = [...provider.models, { slug: "luna", name: "Luna", isCustom: false, capabilities: null }];
  const config = (id: string, version: string, models: ServerConfig["providers"][number]["models"], order: string[] = [], driver = provider.driver): ServerConfig => ({
    providers: [{ ...provider, models, driver }],
    environment: { environmentId: id, label: id, serverVersion: version, capabilities: {} },
    settings: { ...DEFAULT_SERVER_SETTINGS, favorites: [], providerModelPreferences: { [provider.instanceId]: { hiddenModels: [], modelOrder: order } } },
  }) as unknown as ServerConfig;
  client.config = config("audit", "0.1.14-rev.1", models, ["local-only", localModel, "luna"]);
  const remotes = new Map([
    ["fork", config("fork", "0.1.14-rev.2", models, ["luna", localModel])],
    ["official", config("official", "0.1.14", models)],
    ["different-driver", config("different-driver", "0.1.14-rev.1", models, [], "codex" as typeof provider.driver)],
    ["offline", config("offline", "0.1.14-rev.1", models)],
  ]);
  const writes: Array<{ id: string; patch: ServerSettingsPatch }> = [];
  const update = (id: string, patch: ServerSettingsPatch) => {
    writes.push({ id, patch });
    const current = id === "audit" ? client.config : remotes.get(id)!;
    const settings = applyServerSettingsPatch(current.settings!, patch);
    if (id === "audit") client.config = { ...client.config, settings };
    else remotes.set(id, { ...remotes.get(id)!, settings });
    return settings;
  };
  Object.assign(client, {
    updateSettings: async (patch: ServerSettingsPatch) => update("audit", patch),
    threadEnvironment: (id: string) => id === "second" ? { environmentId: "fork", label: "fork" } : undefined,
    configForThread: (id: string) => id === "second" ? remotes.get("fork") : client.config,
    configForEnvironment: (id: string) => remotes.get(id),
    environmentCalls: (id: string) => ({ updateSettings: async (patch: ServerSettingsPatch) => update(id, patch) }),
    remoteStatuses: () => [...remotes.keys()].map(id => ({ environmentId: id, label: id, httpBaseUrl: `https://${id}.invalid`, enabled: true, state: id === "offline" ? "disconnected" : "connected", expiresAt: null })),
  });
  host.registerView("remote-tab"); await host.selectThread("second", "remote-tab");
  assert.deepEqual(host.snapshot("remote-tab").providerModelPreferences?.kimi?.modelOrder, ["luna", localModel]);
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi?.modelOrder, ["local-only", localModel, "luna"]);
  await host.toggleFavoriteModel("kimi", "luna", "remote-tab");
  await host.setModelVisibility("kimi", localModel, false, "remote-tab");
  await host.reorderModel("kimi", localModel, "luna", ["luna", localModel], "remote-tab");
  assert.equal(writes.length, 6);
  assert.deepEqual(new Set(writes.map(({ id }) => id)), new Set(["audit", "fork"]));
  assert.deepEqual(host.snapshot("remote-tab").providerModelPreferences?.kimi, { hiddenModels: [localModel], modelOrder: [localModel, "luna"] });
  assert.deepEqual(host.snapshot().providerModelPreferences?.kimi, { hiddenModels: [localModel], modelOrder: ["local-only", localModel, "luna"] });
  assert.deepEqual(host.snapshot().favoriteModels, [{ instanceId: "kimi", model: "luna" }]);
});

test("Lists T3 Code keeps the same on all the user's machines change everywhere, never as one machine's exception", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose());
  const model = provider.models[0]!.slug, setting = `accountStarredModels.${provider.instanceId}`;
  const setAt = "2026-12-24T00:00:00.000Z";
  const config = (id: string, own: string[], everywhere: Record<string, unknown> = { [setting]: { value: [], setAt } }): ServerConfig => ({
    providers: [provider],
    environment: { environmentId: id, label: id, serverVersion: "0.1.17-rev.4", capabilities: { everywhereSettings: true } },
    settings: { ...DEFAULT_SERVER_SETTINGS, providerInstances: { [provider.instanceId]: { driver: provider.driver, config: {} } }, favorites: [], providerModelPreferences: {}, ownMachines: own, everywhere },
  }) as unknown as ServerConfig;
  const servers = new Map([["audit", config("audit", ["mine"])], ["mine", config("mine", ["audit"])], ["theirs", config("theirs", [])]]);
  const writes: Array<{ id: string; patch: ServerSettingsPatch }> = [];
  // What a rev.4 server does with a write.
  const update = (id: string, patch: ServerSettingsPatch) => {
    writes.push({ id, patch });
    const before = servers.get(id)!;
    const settings = settleEverywhere(before.settings!, applyServerSettingsPatch(before.settings!, patch), patch.everywhere, { machineId: id, projects: new Map(), now: Date.now() });
    servers.set(id, { ...before, settings });
    client.config = servers.get("audit")!;
    return settings;
  };
  client.config = servers.get("audit")!;
  Object.assign(client, {
    updateSettings: async (patch: ServerSettingsPatch) => update("audit", patch),
    configForEnvironment: (id: string) => servers.get(id),
    environmentCalls: (id: string) => ({ updateSettings: async (patch: ServerSettingsPatch) => update(id, patch) }),
    remoteStatuses: () => ["mine", "theirs"].map(id => ({ environmentId: id, label: id, httpBaseUrl: `https://${id}.invalid`, enabled: true, state: "connected", expiresAt: null })),
  });
  const entries = (id: string) => servers.get(id)!.settings!.everywhere;
  await host.toggleFavoriteModel(provider.instanceId, model);
  for (const id of ["audit", "mine"]) {
    assert.deepEqual(entries(id)[setting]?.value, [model]);
    assert.deepEqual(Object.keys(entries(id)), [setting], "no exception for the machine");
    assert.equal(servers.get(id)!.settings!.favorites?.length, 1);
  }
  assert.equal(entries("audit")[setting]?.setAt, entries("mine")[setting]?.setAt);
  assert.deepEqual(writes.find(({ id }) => id === "theirs")?.patch, { setModelFavorites: [{ provider: provider.instanceId, model, favorite: true }] }, "somebody else's machine keeps its shared lists");
  // This machine has a list of its own, so only it changes.
  servers.set("audit", config("audit", ["mine"], { [setting]: { value: [model], setAt }, [`${setting}@machine:audit`]: { value: [], setAt } }));
  client.config = servers.get("audit")!; writes.length = 0;
  await host.toggleFavoriteModel(provider.instanceId, model);
  assert.deepEqual(writes.map(({ id }) => id), ["audit"]);
  assert.deepEqual(entries("audit")[`${setting}@machine:audit`]?.value ?? entries("audit")[setting]?.value, [model]);
});

/** Real rev.4 write rules on several machines: "audit" is this computer, the rest are connected to it. */
async function machines(t: { after: (run: () => unknown) => void }) {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose());
  const setting = `accountStarredModels.${provider.instanceId}`, orderSetting = `accountModelOrder.${provider.instanceId}`;
  const slugs = ["x", "y", "z"], many = { ...provider, models: slugs.map((slug) => ({ ...provider.models[0]!, slug, name: slug })) };
  const early = "2026-12-20T00:00:00.000Z", late = "2026-12-23T00:00:00.000Z";
  const config = (id: string, own: string[], stars: string[], order: string[], setAt: string): ServerConfig => ({
    providers: [many], environment: { environmentId: id, label: id, serverVersion: "0.1.17-rev.4", capabilities: { everywhereSettings: true } },
    settings: { ...DEFAULT_SERVER_SETTINGS, providerInstances: { [provider.instanceId]: { driver: provider.driver, config: {} } }, ownMachines: own,
      favorites: stars.map((model) => ({ provider: provider.instanceId, model })), providerModelPreferences: { [provider.instanceId]: { hiddenModels: [], modelOrder: order } },
      everywhere: setAt ? { [setting]: { value: stars, setAt }, [orderSetting]: { value: order, setAt } } : {} },
  }) as unknown as ServerConfig;
  const servers = new Map<string, ServerConfig>();
  const update = (id: string, patch: ServerSettingsPatch) => {
    const before = servers.get(id)!;
    const settings = settleEverywhere(before.settings!, applyServerSettingsPatch(before.settings!, patch), patch.everywhere, { machineId: id, projects: new Map(), now: Date.now() });
    servers.set(id, { ...before, settings }); client.config = servers.get("audit")!; return settings;
  };
  Object.assign(client, {
    updateSettings: async (patch: ServerSettingsPatch) => update("audit", patch), configForEnvironment: (id: string) => servers.get(id),
    environmentCalls: (id: string) => ({ updateSettings: async (patch: ServerSettingsPatch) => update(id, patch) }),
    remoteStatuses: () => [...servers.keys()].filter((id) => id !== "audit").map(id => ({ environmentId: id, label: id, httpBaseUrl: `https://${id}.invalid`, enabled: true, state: "connected", expiresAt: null })),
  });
  const shared = (id: string) => servers.get(id)!.settings!.everywhere;
  const stars = (id: string) => servers.get(id)!.settings!.favorites!.map(({ model }) => model).sort();
  const set = (id: string, server: ServerConfig) => { servers.set(id, server); client.config = servers.get("audit") ?? client.config; };
  /** Opens a chat on a machine and returns the view it is in. */
  const chatOn = async (id: string) => {
    Object.assign(client, { threadEnvironment: (thread: string) => thread === "second" ? { environmentId: id, label: id } : undefined, configForThread: (thread: string) => servers.get(thread === "second" ? id : "audit") });
    host.registerView(`chat-${id}`); await host.selectThread("second", `chat-${id}`); return `chat-${id}`;
  };
  const exceptions = (id: string) => Object.keys(shared(id)).filter((key) => key.includes("@machine:"));
  return { host, servers, config, set, chatOn, stars, exceptions, setting, early, late };
}

test("A machine that missed a change neither takes it away nor loses the new one, and a stranger's chat leaves no exceptions", async (t) => {
  const { host, servers, config, set, chatOn, stars, exceptions, early, late } = await machines(t);
  // The conversation's machine has only x; the other one also got y meanwhile.
  set("audit", config("audit", ["mine"], ["x"], ["x", "y"], early)); set("mine", config("mine", ["audit"], ["x", "y"], ["w", "x", "y"], late));
  await host.toggleFavoriteModel(provider.instanceId, "z");
  for (const id of ["audit", "mine"]) { assert.deepEqual(stars(id), ["x", "y", "z"], id); assert.deepEqual(exceptions(id), [], id); }
  await host.moveModel(provider.instanceId, "y", "up"); // "w" exists only on the other machine
  for (const id of ["audit", "mine"]) assert.deepEqual(servers.get(id)!.settings!.providerModelPreferences![provider.instanceId]!.modelOrder, ["w", "y", "x", "z"], id);
  // One that never met the shared list keeps its own when it does, as T3 decides; the others stay as they are.
  set("audit", config("audit", ["mine"], ["x"], [], "")); set("mine", config("mine", ["audit"], ["x", "y"], [], late));
  await host.toggleFavoriteModel(provider.instanceId, "z");
  assert.deepEqual(stars("audit"), ["x", "z"]); assert.deepEqual(stars("mine"), ["x", "y"]); assert.deepEqual(exceptions("mine"), []);
  // A star in a chat on somebody else's machine: plain there, shared on the user's own.
  set("audit", config("audit", ["mine"], ["x"], [], early)); set("mine", config("mine", ["audit"], ["x", "y"], [], late)); set("theirs", config("theirs", [], [], [], ""));
  await host.toggleFavoriteModel(provider.instanceId, "z", await chatOn("theirs"));
  assert.deepEqual(stars("theirs"), ["z"]);
  for (const id of ["audit", "mine"]) { assert.deepEqual(stars(id), ["x", "y", "z"], id); assert.deepEqual(exceptions(id), [], id); }
});

test("A machine just removed in T3 Code neither feeds its lists in nor gets the change", async (t) => {
  const { host, servers, config, set, stars, early, late } = await machines(t);
  const local = config("audit", ["gone"], ["x"], [], early);
  // The mark has arrived; the list of the user's machines has not caught up.
  set("audit", { ...local, settings: { ...local.settings!, everywhere: { ...local.settings!.everywhere, [machineEntryKey({ fact: "removed", machineId: "gone" })]: { value: true, setAt: late } } } });
  set("gone", config("gone", ["audit"], ["x", "y"], [], late));
  const before = servers.get("gone")!.settings!.everywhere;
  await host.toggleFavoriteModel(provider.instanceId, "z");
  assert.deepEqual(stars("audit"), ["x", "z"], "y came from the removed machine");
  assert.deepEqual([stars("gone"), servers.get("gone")!.settings!.everywhere], [["x", "y"], before], "nothing goes to it any more");
});

test("A change in a stranger's chat reaches all of the user's machines that share a list, and none that has its own", async (t) => {
  const { host, config, set, chatOn, stars, exceptions, setting, early, late } = await machines(t);
  const ownList = (id: string, own: string[]) => {
    const server = config(id, own, ["x"], [], early);
    return { ...server, settings: { ...server.settings!, favorites: [], everywhere: { ...server.settings!.everywhere, [`${setting}@machine:${id}`]: { value: [], setAt: late } } } } as ServerConfig;
  };
  // This computer has a list of its own; the two others share one.
  set("audit", ownList("audit", ["mine", "third"])); set("mine", config("mine", [], ["x"], [], early)); set("third", config("third", [], ["x"], [], early)); set("theirs", config("theirs", [], [], [], ""));
  const chat = await chatOn("theirs"); await host.toggleFavoriteModel(provider.instanceId, "z", chat);
  assert.deepEqual(stars("theirs"), ["z"]); assert.deepEqual(stars("audit"), [], "it keeps its own list");
  for (const id of ["mine", "third"]) { assert.deepEqual(stars(id), ["x", "z"], id); assert.deepEqual(exceptions(id), [], id); }
  // All have their own: as in T3 Code, only the chat's machine changes.
  set("mine", ownList("mine", [])); set("third", ownList("third", [])); set("theirs", config("theirs", [], [], [], ""));
  await host.toggleFavoriteModel(provider.instanceId, "z", chat);
  assert.deepEqual(["theirs", "audit", "mine", "third"].map(stars), [["z"], [], [], []]);
});
