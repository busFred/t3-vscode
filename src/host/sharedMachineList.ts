import { EnvironmentId, type PeerLinkName, type PeerLinkSummary, type ServerConfig } from "@t3tools/contracts";
import { BearerConnectionProfile, BearerConnectionTarget, type ConnectionCatalogEntry } from "@t3tools/client-runtime/connection";
import { createLinkedEnvironmentAutoAdder } from "@t3tools/client-runtime/linked-environment-auto-add";
import { connectLinkedEnvironment, type LinkedEnvironmentConnection } from "@t3tools/client-runtime/linked-thread";
import * as Option from "effect/Option";
import { forkFeatureEnabled } from "../shared/forkFeatures.js";
import { peerLinksDenial } from "../shared/peerLinks.js";
import { coalescedRun } from "./coalescedRun.js";
import { EnvironmentCatalog, pairRemoteEnvironment, reachesLinkedEnvironment, type RemoteEnvironmentRecord } from "./environmentCatalog.js";
import { bootstrapDpopSession, revokeRemoteSession } from "./environmentAuth.js";
import type { MultiEnvironmentClient } from "./multiEnvironmentClient.js";

const CHECK_INTERVAL_MS = 30_000;
type Link = Pick<PeerLinkSummary, "environmentId" | "label" | "access" | "status" | "urls">;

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
  client: Pick<MultiEnvironmentClient, "config" | "connected" | "listPeerLinks" | "pairLinkedClient">;
  enabled: () => boolean;
  addLinkedMachines: () => boolean;
  pair?: typeof pairRemoteEnvironment;
  reaches?: typeof reachesLinkedEnvironment;
  revoke?: typeof revokeRemoteSession;
}) {
  const { catalog, client } = input;
  const pair = input.pair ?? pairRemoteEnvironment, reaches = input.reaches ?? reachesLinkedEnvironment, revoke = input.revoke ?? revokeRemoteSession;
  let disposed = false, links: ReadonlyArray<Link> = [];
  let linksVia: EnvironmentId | undefined;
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
        requestPairing: async () => await wanted(via, link.environmentId) ? client.pairLinkedClient(link.environmentId).catch(() => null) : null,
        reaches: host => reaches(host, link.environmentId),
        pair: async ({ host, pairingCode }) => {
          if (!await wanted(via, link.environmentId)) return false;
          const target = new URL("pair", `${host.replace(/\/$/, "")}/`);
          target.hash = `token=${encodeURIComponent(pairingCode)}`;
          const record = await pair(target.href, { localEnvironmentId: via, expectedEnvironmentId: link.environmentId, refuseRedirects: true, deps: { bootstrapDpop: bootstrapDpopSession } });
          let saved = false;
          try {
            saved = source() === via && input.addLinkedMachines() && await catalog.upsertAutoAdded(record, via);
            return saved;
          } finally { if (!saved) await revoke(record); }
        },
      });
    } finally { await release(); }
  };
  const remove = async (via: EnvironmentId, target: EnvironmentId) => {
    if (source() !== via) return;
    const record = await catalog.removeAutoAdded(target, via);
    if (record) await revoke(record);
  };
  const reconcile = createLinkedEnvironmentAutoAdder(connect, remove);
  const refresh = coalescedRun(async () => {
    const via = source();
    if (!via) { links = []; linksVia = undefined; return; }
    const result = await client.listPeerLinks();
    if (source() !== via) return;
    links = result.links; linksVia = via;
    const entries = new Map((await catalog.list()).map(record => [EnvironmentId.make(record.environmentId), catalogEntry(record)]));
    const removed = new Set(await Promise.all(links.map(async link => await catalog.wasRemoved(link.environmentId) ? link.environmentId : null)));
    await reconcile({ viaEnvironmentId: via, links, readEntries: () => entries,
      isWanted: target => source() === via && input.addLinkedMachines() && !entries.has(target) && !removed.has(target) });
  });
  const interval = setInterval(() => { void refresh(); }, CHECK_INTERVAL_MS);
  interval.unref();
  return {
    refresh,
    linkedMachines: () => source() === linksVia ? links.filter(link => link.environmentId !== linksVia && link.status !== "expired") : [],
    dispose: () => { disposed = true; clearInterval(interval); },
  };
}
