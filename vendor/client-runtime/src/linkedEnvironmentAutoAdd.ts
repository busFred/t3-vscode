import { carriesCredentialsSafely } from "@t3tools/shared/hostClassification";
import * as Result from "effect/Result";
import { linkWithMintedCode } from "./linkBatch.ts";
import type {
  PeerLinkCreateInput,
  PeerLinkName,
  PeerLinkSummary,
} from "@t3tools/contracts/peerLink";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import type { ConnectionCatalogEntry } from "./connection/catalog.ts";
import { connectionRoutes, isLearned } from "./connection/routes.ts";

import type { LinkedEnvironmentConnection } from "./linkedThread.ts";

/** Machines the user removed from this device. Auto-add leaves them alone; Connect brings one back. */
export const RemovedLinkedEnvironments = Schema.Array(Schema.String);
export type RemovedLinkedEnvironments = typeof RemovedLinkedEnvironments.Type;

export const withRemovedLinkedEnvironment = (
  removed: RemovedLinkedEnvironments,
  environmentId: EnvironmentId,
): RemovedLinkedEnvironments =>
  removed.includes(environmentId) ? removed : [...removed, environmentId];

export const withoutRemovedLinkedEnvironment = (
  removed: RemovedLinkedEnvironments,
  environmentId: EnvironmentId,
): RemovedLinkedEnvironments =>
  removed.includes(environmentId) ? removed.filter((id) => id !== environmentId) : removed;

/** The origin of an environment saved only through auto-add. Manual routes always take precedence. */
export function autoAddedVia(entry: ConnectionCatalogEntry): EnvironmentId | undefined {
  const profiles = connectionRoutes(entry)
    .filter((route) => !isLearned(route))
    .map((route) => Option.getOrNull(route.profile));
  const first = profiles[0];
  if (first?._tag !== "BearerConnectionProfile" || first.autoAddedVia === undefined)
    return undefined;
  return profiles.every(
    (profile) =>
      profile?._tag === "BearerConnectionProfile" && profile.autoAddedVia === first.autoAddedVia,
  )
    ? first.autoAddedVia
    : undefined;
}

/** `access` and `status` are what the link list knows; link names carry `access` only, and older servers none. */
type AutoAddLink = Pick<PeerLinkName, "environmentId" | "label" | "access"> &
  Partial<Pick<PeerLinkSummary, "status">>;

/**
 * Runs `run` one at a time, in order. A call whose key already waits for its turn replaces that
 * waiting call's input and shares its result, so a burst of link updates costs one run.
 */
function latestPerKey<Key, Input>(run: (key: Key, input: Input) => Promise<void>) {
  let tail = Promise.resolve();
  const waiting = new Map<Key, { input: Input; done: Promise<void> }>();
  return (key: Key, input: Input) => {
    const queued = waiting.get(key);
    if (queued !== undefined) {
      queued.input = input;
      return queued.done;
    }
    const slot = { input, done: Promise.resolve() };
    slot.done = tail.then(() => {
      waiting.delete(key);
      return run(key, slot.input);
    });
    tail = slot.done.catch(() => undefined);
    waiting.set(key, slot);
    return slot.done;
  };
}

/**
 * Pairs and removes machines as link lists arrive. Pairing and removal each run one at a time, and
 * only the latest list per environment waits, so slow removals never queue up behind each other
 * or hold back pairing.
 */
export function createLinkedEnvironmentAutoAdder(
  connect: (
    viaEnvironmentId: EnvironmentId,
    link: PeerLinkName,
  ) => Promise<LinkedEnvironmentConnection>,
  remove: (viaEnvironmentId: EnvironmentId, environmentId: EnvironmentId) => Promise<unknown>,
) {
  type Input = {
    readonly viaEnvironmentId: EnvironmentId;
    readonly links: ReadonlyArray<AutoAddLink>;
    readonly isWanted: (environmentId: EnvironmentId) => boolean;
    readonly readEntries: () => ReadonlyMap<EnvironmentId, ConnectionCatalogEntry>;
  };
  const tried = new Set<string>();
  const latest = new Map<EnvironmentId, ReadonlyMap<EnvironmentId, AutoAddLink>>();
  const keyFor = (via: EnvironmentId, target: EnvironmentId) => `${via}\u0000${target}`;
  // A link that does not say its access is kept and added as before, never removed for it.
  const followed = (link: AutoAddLink) =>
    (link.access === undefined || link.access === "full-access") && link.status !== "expired";
  const forgetTried = (via: EnvironmentId) => {
    for (const key of tried) if (key.startsWith(`${via}\u0000`)) tried.delete(key);
  };
  const isLinked = (via: EnvironmentId, environmentId: EnvironmentId) =>
    latest.get(via)?.has(environmentId) === true;

  const removeUnlinked = latestPerKey(async (via: EnvironmentId, input: Input) => {
    for (const [environmentId, entry] of input.readEntries()) {
      if (autoAddedVia(entry) !== via || isLinked(via, environmentId)) continue;
      tried.delete(keyFor(via, environmentId));
      try {
        await remove(via, environmentId);
      } catch {
        // A failed local removal can be retried on the next check.
      }
    }
  });

  // A removed via machine can no longer say what it links to, so the machines added through it
  // follow it away: each is removed and its own session revoked, as when the link goes.
  const removeOrphaned = latestPerKey(async (_: "orphaned", input: Pick<Input, "readEntries">) => {
    const entries = input.readEntries();
    for (const [environmentId, entry] of entries) {
      const via = autoAddedVia(entry);
      if (via === undefined || entries.has(via)) continue;
      latest.delete(via);
      forgetTried(via);
      try {
        await remove(via, environmentId);
      } catch {
        // A failed local removal can be retried on the next check.
      }
    }
  });

  const addLinked = latestPerKey(async (via: EnvironmentId, input: Input) => {
    for (const link of latest.get(via)?.values() ?? []) {
      const key = keyFor(via, link.environmentId);
      if (
        link.environmentId === via ||
        tried.has(key) ||
        !input.isWanted(link.environmentId) ||
        !isLinked(via, link.environmentId)
      )
        continue;
      tried.add(key);
      try {
        const result = await connect(via, link);
        if (result.type === "connected" && !isLinked(via, link.environmentId)) {
          tried.delete(key);
          await remove(via, link.environmentId);
        }
      } catch {
        // A failed pairing must not stop the remaining links.
      }
    }
  });

  const follow = async (input: Input) => {
    const via = input.viaEnvironmentId;
    const next = new Map(input.links.filter(followed).map((link) => [link.environmentId, link]));
    // A link that went away starts over: when it comes back, a failed attempt is tried again.
    for (const environmentId of latest.get(via)?.keys() ?? []) {
      if (!next.has(environmentId)) tried.delete(keyFor(via, environmentId));
    }
    latest.set(via, next);
    await Promise.all([removeUnlinked(via, input), addLinked(via, input)]);
  };
  return Object.assign(follow, {
    removeOrphaned: (readEntries: Input["readEntries"]) =>
      removeOrphaned("orphaned", { readEntries }),
  });
}

type PairedMachine = {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly urls: ReadonlyArray<string>;
  readonly entry: ConnectionCatalogEntry;
  readonly connected: boolean;
  readonly capable: boolean;
  readonly writable: boolean;
};

export async function linkPairedMachine(input: {
  readonly machine: Pick<PairedMachine, "environmentId" | "label" | "urls">;
  readonly connectionUrl: string | undefined;
  readonly mint: () => Promise<{ readonly credential: string; readonly id: string } | null>;
  readonly link: (request: PeerLinkCreateInput) => Promise<boolean>;
  readonly revoke: (id: string) => Promise<unknown>;
}) {
  if (!input.connectionUrl || !carriesCredentialsSafely(input.connectionUrl)) return false;
  const urls = input.machine.urls.filter(carriesCredentialsSafely);
  if (!urls.length) return false;
  const minted = await input.mint();
  if (!minted) return false;
  const outcome = await linkWithMintedCode({
    machine: { ...input.machine, urls },
    access: "full-access",
    mint: async () => Result.succeed(minted.credential),
    link: async (request) =>
      (await input.link(request)) ? Result.succeed(undefined) : Result.fail(undefined),
  });
  if (outcome.kind === "linked") return true;
  await input.revoke(minted.id).catch(() => undefined);
  return false;
}

export function createPairedMachineLinker(
  link: (source: EnvironmentId, machine: PairedMachine, wanted: () => boolean) => Promise<boolean>,
  notify: (source: EnvironmentId, count: number) => void,
) {
  type Input = {
    readonly source: EnvironmentId;
    readonly enabled: boolean;
    readonly machines: ReadonlyArray<PairedMachine>;
    readonly links: ReadonlyArray<Pick<PeerLinkSummary, "environmentId">> | null;
    readonly excluded: (id: EnvironmentId) => boolean;
  };
  const tried = new Set<EnvironmentId>();
  let current: Input | undefined;
  const wanted = (source: EnvironmentId, id: EnvironmentId) =>
    current?.source === source &&
    current.enabled &&
    current.links !== null &&
    !current.links.some((item) => item.environmentId === id) &&
    !current.excluded(id) &&
    current.machines.some(
      (machine) =>
        machine.environmentId === id && machine.connected && machine.capable && machine.writable,
    );
  const run = latestPerKey(async (source: EnvironmentId, machines: Input["machines"]) => {
    let count = 0;
    for (const machine of machines) {
      const id = machine.environmentId;
      if (
        id === source ||
        tried.has(id) ||
        !machine.entry.enabled ||
        !machine.urls.length ||
        !connectionRoutes(machine.entry).some(({ profile }) => {
          const route = Option.getOrNull(profile);
          return (
            route?._tag === "SshConnectionProfile" ||
            (route?._tag === "BearerConnectionProfile" &&
              !route.learned &&
              !route.autoAddedVia &&
              !route.authorization &&
              !route.pairedOver)
          );
        }) ||
        !wanted(source, id)
      )
        continue;
      tried.add(id);
      if (await link(source, machine, () => wanted(source, id))) count++;
    }
    if (count) notify(source, count);
  });
  return (input: Input | undefined) => {
    if (!input?.enabled || current?.source !== input.source) tried.clear();
    current = input;
    if (!input?.enabled) return Promise.resolve();
    for (const id of tried) {
      if (!input.machines.some((machine) => machine.environmentId === id && machine.connected))
        tried.delete(id);
    }
    return run(input.source, input.machines);
  };
}
