import type { EnvironmentId, PeerLinkName } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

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

/**
 * Adds linked machines to this device one at a time, each link once per app run. `isWanted` reads
 * live state and is asked again before each pairing, so turning the setting off or removing a
 * machine stops queued pairings. Resolves once everything queued so far has been tried.
 */
export function createLinkedEnvironmentAutoAdder(
  connect: (
    viaEnvironmentId: EnvironmentId,
    link: PeerLinkName,
  ) => Promise<LinkedEnvironmentConnection>,
) {
  const tried = new Set<string>();
  let queue = Promise.resolve();
  return (input: {
    readonly viaEnvironmentId: EnvironmentId;
    readonly links: ReadonlyArray<PeerLinkName>;
    readonly isWanted: (environmentId: EnvironmentId) => boolean;
  }) => {
    for (const link of input.links) {
      const key = `${input.viaEnvironmentId}\u0000${link.environmentId}`;
      if (
        link.environmentId === input.viaEnvironmentId ||
        tried.has(key) ||
        !input.isWanted(link.environmentId)
      ) {
        continue;
      }
      tried.add(key);
      queue = queue.then(() => {
        if (!input.isWanted(link.environmentId)) {
          tried.delete(key);
          return;
        }
        return connect(input.viaEnvironmentId, link).then(
          () => undefined,
          () => undefined,
        );
      });
    }
    return queue;
  };
}
