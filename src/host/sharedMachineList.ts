import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type PeerLinkName } from "@t3tools/contracts/peerLink";
import { type ServerConfig } from "@t3tools/contracts/server";
import { BearerConnectionProfile, BearerConnectionTarget, type ConnectionCatalogEntry } from "@t3tools/client-runtime/connection";
import { autoAddedVia, createLinkedEnvironmentAutoAdder } from "@t3tools/client-runtime/linked-environment-auto-add";
import { connectLinkedEnvironment, type LinkedEnvironmentConnection } from "@t3tools/client-runtime/linked-thread";
import * as Option from "effect/Option";
import { forkFeatureEnabled } from "../shared/forkFeatures.js";
import { peerLinksDenial } from "../shared/peerLinks.js";
import { coalescedRun } from "./coalescedRun.js";
import { EnvironmentCatalog, pairRemoteEnvironment, reachesLinkedEnvironment, type RemoteEnvironmentRecord } from "./environmentCatalog.js";
import { bootstrapDpopSession, revokeRemoteSession } from "./environmentAuth.js";
import type { MultiEnvironmentClient } from "./multiEnvironmentClient.js";

const CHECK_INTERVAL_MS = 30_000;

function catalogEntry(record: RemoteEnvironmentRecord): ConnectionCatalogEntry {
  const fields = { environmentId: EnvironmentId.make(record.environmentId), label: record.label, connectionId: record.environmentId };
  return { target: new BearerConnectionTarget(fields), profile: Option.some(new BearerConnectionProfile({ ...fields, httpBaseUrl: record.httpBaseUrl, wsBaseUrl: record.wsBaseUrl,
    ...(record.autoAddedVia ? { autoAddedVia: EnvironmentId.make(record.autoAddedVia) } : {}) })), enabled: record.enabled };
}

export function sharedMachineListSupported(enabled: boolean, config: ServerConfig | null, connected: boolean): boolean {
  return connected && forkFeatureEnabled("sharedMachineList", enabled, config?.environment.serverVersion)
    && config?.environment.capabilities.linkClientPairing === true && !peerLinksDenial(config);
}

/** Whether T3 Code's own Machines page is where the user adds and removes machines, with VS Code following it. */
export const machinesManagedInT3Code = (enabled: boolean, addLinkedMachines: boolean, config: ServerConfig | null): boolean =>
  addLinkedMachines && sharedMachineListSupported(enabled, config, true)
  && forkFeatureEnabled("machinesInT3Code", enabled, config?.environment.serverVersion);

/** Reconcile successful link lists from the extension's local server only. */
export function createSharedMachineList(input: {
  catalog: EnvironmentCatalog;
  client: Pick<MultiEnvironmentClient, "config" | "connected" | "listPeerLinkNames" | "pairLinkedClient">;
  enabled: () => boolean;
  addLinkedMachines: () => boolean;
  focused?: () => boolean;
  pair?: typeof pairRemoteEnvironment;
  reaches?: typeof reachesLinkedEnvironment;
  revoke?: typeof revokeRemoteSession;
}) {
  const { catalog, client } = input;
  const pair = input.pair ?? pairRemoteEnvironment, reaches = input.reaches ?? reachesLinkedEnvironment, revoke = input.revoke ?? revokeRemoteSession;
  let disposed = false, links: ReadonlyArray<PeerLinkName> = [];
  let linksVia: EnvironmentId | undefined;
  const knownUrls = new Map<EnvironmentId, ReadonlyArray<string>>();
  let interval: ReturnType<typeof setInterval> | undefined;
  let catalogRevision = 0;
  let entriesCache: ReadonlyMap<EnvironmentId, ConnectionCatalogEntry> | undefined;
  let entriesRevision = -1;
  let removalFailed = false;
  const removedCache = new Map<EnvironmentId, boolean>();
  let lastReconciled: { via: EnvironmentId; signature: string; adds: boolean; revision: number } | undefined;
  const focused = () => input.focused?.() ?? true;
  const catalogChanges = catalog.onDidChange(() => {
    catalogRevision += 1;
    removedCache.clear();
  });
  const source = () => !disposed && sharedMachineListSupported(input.enabled(), client.config, client.connected) ? client.config!.environment.environmentId : undefined;
  const wanted = async (via: EnvironmentId, target: EnvironmentId) => source() === via && input.addLinkedMachines() && via !== target
    && !await catalog.wasRemoved(target) && !(await catalog.list()).some(record => record.environmentId === target);
  /** `replacing` swaps an existing sign-in for a new one instead of adding a machine. */
  const connect = async (via: EnvironmentId, link: PeerLinkName, replacing?: RemoteEnvironmentRecord): Promise<LinkedEnvironmentConnection> => {
    const wantedNow = async () => replacing ? source() === via && input.addLinkedMachines() : wanted(via, link.environmentId);
    const manual = { type: "manual", label: link.label, host: null } as const;
    const release = await catalog.claimAutoAdd(link.environmentId);
    if (!release) return manual;
    try {
      if (!await wantedNow()) return manual;
      return await connectLinkedEnvironment({
        label: link.label,
        requestPairing: async () => {
          if (!await wantedNow()) return null;
          const result = await client.pairLinkedClient(link.environmentId).catch(() => null);
          if (result && source() === via && linksVia === via) knownUrls.set(link.environmentId, result.urls);
          return result;
        },
        reaches: host => reaches(host, link.environmentId),
        pair: async ({ host, pairingCode }) => {
          if (!await wantedNow()) return false;
          const target = new URL("pair", `${host.replace(/\/$/, "")}/`);
          target.hash = `token=${encodeURIComponent(pairingCode)}`;
          const record = await pair(target.href, { localEnvironmentId: via, expectedEnvironmentId: link.environmentId, refuseRedirects: true, deps: { bootstrapDpop: async request => bootstrapDpopSession({ ...request, deviceKey: await catalog.deviceKey() }) } });
          let saved = false;
          try {
            saved = source() === via && input.addLinkedMachines()
              && await (replacing ? catalog.replaceSignIn(replacing, record, via) : catalog.upsertAutoAdded(record, via))
              && await catalog.ownsAutoAdded(record, via);
            return saved;
          } finally { if (!saved) await revoke(record); else if (replacing) await revoke(replacing); }
        },
      });
    } finally { await release(); }
  };
  const remove = async (via: EnvironmentId, target: EnvironmentId) => {
    if (source() !== via) return;
    const record = await catalog.removeAutoAdded(target, via).catch(error => { removalFailed = true; throw error; });
    if (record) await revoke(record);
  };
  const movedToDeviceKey = new Set<string>();
  /** Signs machines added before this installation had one key in again with it, so T3 Code shows VS Code once. */
  const moveToDeviceKey = async (via: EnvironmentId) => {
    const key = await catalog.deviceKey();
    for (const record of await catalog.list()) {
      const link = links.find(entry => entry.environmentId === record.environmentId && entry.access === "full-access");
      if (!link || !record.enabled || record.autoAddedVia !== via || !record.dpopKey || record.dpopKey.x === key.x || movedToDeviceKey.has(record.environmentId)) continue;
      movedToDeviceKey.add(record.environmentId);
      // The old sign-in keeps working when this one fails.
      await connect(via, link, record).catch(() => undefined);
    }
  };
  const managed = () => machinesManagedInT3Code(input.enabled(), input.addLinkedMachines(), client.config);
  const reconcile = createLinkedEnvironmentAutoAdder(connect, remove);
  const readEntries = async (revision: number) => {
    if (entriesCache && entriesRevision === revision) return entriesCache;
    const entries = new Map((await catalog.list()).map(record => [EnvironmentId.make(record.environmentId), catalogEntry(record)]));
    if (catalogRevision !== revision) return undefined;
    entriesCache = entries; entriesRevision = revision;
    return entries;
  };
  const poll = coalescedRun(async () => {
    const via = source();
    if (!via || !focused()) return;
    // When additions are paused, the catalog tells us whether link-following removal still needs a poll.
    if (!input.addLinkedMachines() && entriesRevision !== catalogRevision) await readEntries(catalogRevision);
    if (source() !== via || !focused()) return;
    const result = await client.listPeerLinkNames();
    if (source() !== via || !focused()) return;
    if (linksVia !== via) knownUrls.clear();
    // A machine that left T3 Code's list starts over: added there again, VS Code signs in again.
    const gone = linksVia === via && managed() ? links.filter(old => !result.links.some(link => link.environmentId === old.environmentId)) : [];
    links = result.links; linksVia = via;
    for (const { environmentId } of gone) if (await catalog.wasRemoved(environmentId)) await catalog.forgetRemoval(environmentId);
    const signature = JSON.stringify(links.map(link => [link.environmentId, link.access]).sort((a, b) => a[0]!.localeCompare(b[0]!)));
    const revision = catalogRevision, adds = input.addLinkedMachines();
    if (lastReconciled?.via === via && lastReconciled.signature === signature && lastReconciled.adds === adds && lastReconciled.revision === revision) return;
    const linkedIds = new Set(links.map(link => link.environmentId));
    for (const target of knownUrls.keys()) if (!linkedIds.has(target)) knownUrls.delete(target);
    const entries = await readEntries(revision);
    if (!entries) return;
    const missing = links.filter(link => !removedCache.has(link.environmentId));
    const flags = await Promise.all(missing.map(async link => [link.environmentId, await catalog.wasRemoved(link.environmentId)] as const));
    if (catalogRevision !== revision || source() !== via || !focused()) return;
    for (const [target, removed] of flags) removedCache.set(target, removed);
    const removed = new Map(removedCache);
    removalFailed = false;
    await reconcile({ viaEnvironmentId: via, links, readEntries: () => entries,
      isWanted: target => source() === via && input.addLinkedMachines() && !entries.has(target) && removed.get(target) !== true });
    if (managed()) await moveToDeviceKey(via).catch(() => undefined);
    lastReconciled = removalFailed ? undefined : { via, signature, adds, revision };
  });
  const updateTimer = () => {
    const via = source();
    const needsPoll = via && focused() && (input.addLinkedMachines() || [...(entriesCache?.values() ?? [])].some(entry => autoAddedVia(entry) === via));
    if (needsPoll && !interval) {
      interval = setInterval(() => { void refresh(); }, CHECK_INTERVAL_MS);
      interval.unref();
    } else if (!needsPoll && interval) {
      clearInterval(interval); interval = undefined;
    }
  };
  const refresh = async () => {
    updateTimer();
    if (!source()) { links = []; linksVia = undefined; knownUrls.clear(); lastReconciled = undefined; return; }
    if (!focused()) return;
    await poll();
    updateTimer();
  };
  return {
    refresh,
    /** The user asked for it: signs in to a linked machine that was signed out or removed here. */
    signIn: async (environmentId: string): Promise<boolean> => {
      const via = source();
      const link = via === linksVia ? links.find(entry => entry.environmentId === environmentId) : undefined;
      if (!via || !link) return false;
      await catalog.forgetRemoval(environmentId);
      const current = (await catalog.list()).find(record => record.environmentId === environmentId);
      return (await connect(via, link, current)).type === "connected";
    },
    linkedMachines: () => source() === linksVia ? links.filter(link => link.environmentId !== linksVia).map(link => ({ ...link, urls: knownUrls.get(link.environmentId) ?? [] })) : [],
    dispose: () => { disposed = true; catalogChanges.dispose(); updateTimer(); },
  };
}
