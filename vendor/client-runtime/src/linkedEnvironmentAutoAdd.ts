import type { EnvironmentId, PeerLinkName, PeerLinkSummary } from "@t3tools/contracts";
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
