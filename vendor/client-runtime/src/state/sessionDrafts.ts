import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Atom from "effect/reactivity/Atom";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

export function createSessionDraftEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    live: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:session-drafts:live",
      tag: WS_METHODS.sessionDraftsSubscribe,
    }),
    save: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:save",
      tag: WS_METHODS.sessionDraftsSave,
    }),
    open: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:open",
      tag: WS_METHODS.sessionDraftsOpen,
    }),
    setTime: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:set-time",
      tag: WS_METHODS.sessionDraftsSetTime,
    }),
    sendNow: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:send-now",
      tag: WS_METHODS.sessionDraftsSendNow,
    }),
    remove: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:remove",
      tag: WS_METHODS.sessionDraftsRemove,
    }),
    saveUnsent: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:save-unsent",
      tag: WS_METHODS.sessionDraftsSaveUnsent,
    }),
    openUnsent: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:open-unsent",
      tag: WS_METHODS.sessionDraftsOpenUnsent,
    }),
    setPin: createEnvironmentRpcCommand(runtime, {
      label: "environment-command:session-drafts:set-pin",
      tag: WS_METHODS.sessionDraftsSetPin,
    }),
  };
}
