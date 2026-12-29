import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type { SessionUpdateRow, SessionUpdatesEvent } from "@t3tools/contracts/sessionUpdates";
import type * as Atom from "effect/reactivity/Atom";
import * as Stream from "effect/Stream";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

/** The update pages of a machine's sessions. A session without pages has no entry. */
export type SessionUpdateLists = ReadonlyMap<ThreadId, ReadonlyArray<SessionUpdateRow>>;

const NO_LISTS: SessionUpdateLists = new Map();

const applySessionUpdatesEvent = (
  lists: SessionUpdateLists,
  event: SessionUpdatesEvent,
): SessionUpdateLists => {
  if (event.type === "snapshot") {
    return new Map(event.sessions.map(({ threadId, pages }) => [threadId, pages]));
  }
  const next = new Map(lists);
  if (event.pages.length === 0) next.delete(event.threadId);
  else next.set(event.threadId, event.pages);
  return next;
};

export function createSessionUpdateEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    live: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:session-updates:live",
      tag: WS_METHODS.sessionUpdatesSubscribe,
      transform: (events) =>
        events.pipe(
          Stream.mapAccum(
            () => NO_LISTS,
            (lists, event) => {
              const next = applySessionUpdatesEvent(lists, event);
              return [next, [next]];
            },
          ),
        ),
    }),
    open: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-updates:open",
      tag: WS_METHODS.sessionUpdatesOpen,
    }),
    markUnread: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-updates:mark-unread",
      tag: WS_METHODS.sessionUpdatesMarkUnread,
    }),
    setSettled: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-updates:set-settled",
      tag: WS_METHODS.sessionUpdatesSetSettled,
    }),
    move: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-updates:move",
      tag: WS_METHODS.sessionUpdatesMove,
    }),
    delete: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-updates:delete",
      tag: WS_METHODS.sessionUpdatesDelete,
    }),
    versions: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-updates:versions",
      tag: WS_METHODS.sessionUpdatesVersions,
    }),
  };
}
