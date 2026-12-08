import { EnvironmentId, type PeerLinkName, type ServerConfig } from "@t3tools/contracts";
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
  const connect = async (via: EnvironmentId, link: PeerLinkName): Promise<LinkedEnvironmentConnection> => {
    const manual = { type: "manual", label: link.label, host: null } as const;
    const release = await catalog.claimAutoAdd(link.environmentId);
    if (!release) return manual;
    try {
      if (!await wanted(via, link.environmentId)) return manual;
      return await connectLinkedEnvironment({
        label: link.label,
        requestPairing: async () => {
          if (!await wanted(via, link.environmentId)) return null;
          const result = await client.pairLinkedClient(link.environmentId).catch(() => null);
          if (result && source() === via && linksVia === via) knownUrls.set(link.environmentId, result.urls);
          return result;
        },
        reaches: host => reaches(host, link.environmentId),
        pair: async ({ host, pairingCode }) => {
          if (!await wanted(via, link.environmentId)) return false;
          const target = new URL("pair", `${host.replace(/\/$/, "")}/`);
          target.hash = `token=${encodeURIComponent(pairingCode)}`;
          const record = await pair(target.href, { localEnvironmentId: via, expectedEnvironmentId: link.environmentId, refuseRedirects: true, deps: { bootstrapDpop: bootstrapDpopSession } });
          let saved = false;
          try {
            saved = source() === via && input.addLinkedMachines() && await catalog.upsertAutoAdded(record, via)
              && await catalog.ownsAutoAdded(record, via);
            return saved;
          } finally { if (!saved) await revoke(record); }
        },
      });
    } finally { await release(); }
  };
  const remove = async (via: EnvironmentId, target: EnvironmentId) => {
    if (source() !== via) return;
    const record = await catalog.removeAutoAdded(target, via).catch(error => { removalFailed = true; throw error; });
    if (record) await revoke(record);
  };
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
    links = result.links; linksVia = via;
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
    linkedMachines: () => source() === linksVia ? links.filter(link => link.environmentId !== linksVia).map(link => ({ ...link, urls: knownUrls.get(link.environmentId) ?? [] })) : [],
    dispose: () => { disposed = true; catalogChanges.dispose(); updateTimer(); },
  };
}
