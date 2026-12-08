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

type AutoAddLink = Pick<PeerLinkSummary, "environmentId" | "label" | "access" | "status">;

/** Serializes pairing and removal, reading the latest successful link list before each operation. */
export function createLinkedEnvironmentAutoAdder(
  connect: (
    viaEnvironmentId: EnvironmentId,
    link: PeerLinkName,
  ) => Promise<LinkedEnvironmentConnection>,
  remove: (viaEnvironmentId: EnvironmentId, environmentId: EnvironmentId) => Promise<unknown>,
) {
  const tried = new Set<string>();
  const latest = new Map<EnvironmentId, ReadonlyMap<EnvironmentId, AutoAddLink>>();
  let queue = Promise.resolve();
  const keyFor = (via: EnvironmentId, target: EnvironmentId) => `${via}\u0000${target}`;
  const fullAccess = (link: AutoAddLink) =>
    link.access === "full-access" && link.status !== "expired";
  return (input: {
    readonly viaEnvironmentId: EnvironmentId;
    readonly links: ReadonlyArray<AutoAddLink>;
    readonly isWanted: (environmentId: EnvironmentId) => boolean;
    readonly readEntries: () => ReadonlyMap<EnvironmentId, ConnectionCatalogEntry>;
  }) => {
    const via = input.viaEnvironmentId;
    latest.set(
      via,
      new Map(input.links.filter(fullAccess).map((link) => [link.environmentId, link])),
    );
    queue = queue.then(async () => {
      const isLinked = (environmentId: EnvironmentId) =>
        latest.get(via)?.has(environmentId) === true;
      for (const [environmentId, entry] of input.readEntries()) {
        if (autoAddedVia(entry) !== via || isLinked(environmentId)) continue;
        tried.delete(keyFor(via, environmentId));
        try {
          await remove(via, environmentId);
        } catch {
          // A failed local removal can be retried on the next check.
        }
      }
      for (const link of latest.get(via)?.values() ?? []) {
        const key = keyFor(via, link.environmentId);
        if (
          link.environmentId === via ||
          tried.has(key) ||
          !input.isWanted(link.environmentId) ||
          !isLinked(link.environmentId)
        )
          continue;
        tried.add(key);
        try {
          const result = await connect(via, link);
          if (result.type === "connected" && !isLinked(link.environmentId)) {
            tried.delete(key);
            await remove(via, link.environmentId);
          }
        } catch {
          // A failed pairing must not stop the remaining links.
        }
      }
    });
    return queue;
  };
}
