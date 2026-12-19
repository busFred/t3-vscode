/**
 * One-use pairing codes minted on an environment with the user's own session there: a code
 * for linking, so a link card can be answered without fetching a code by hand, and a code
 * that approves one app's sign-in at a set level. Each carries exactly what an agent
 * sign-in with the chosen access needs.
 */
import {
  type AuthCreatePairingCredentialInput,
  type AuthMcpClientAccess,
  type AuthPairingCredentialResult,
  type AuthSessionLifetime,
} from "@t3tools/contracts";
import { carriesCredentialsSafely } from "@t3tools/shared/hostClassification";
import * as Schema from "effect/Schema";
import * as Effect from "effect/Effect";
import type * as HttpClient from "effect/http/HttpClient";
import * as Option from "effect/Option";
import type { Atom } from "effect/reactivity";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as RemoteEnvironmentAuthorization from "../authorization/service.ts";
import type { PreparedConnection } from "../connection/model.ts";
import type { EnvironmentRegistry } from "../connection/registry.ts";
import * as EnvironmentSupervisor from "../connection/supervisor.ts";
import { peerLinkLifetimeDropped } from "../linkExpiry.ts";
import * as ManagedRelay from "../relay/managedRelay.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "./environmentHttpAuth.ts";
import { createEnvironmentCommand } from "./runtime.ts";

const MINT_TIMEOUT_MS = 8_000;
const PEER_PAIRING_CODE_LABEL = "T3 Code link";
const MCP_APPROVAL_CODE_LABEL = "App sign-in";

/** Minting failed; the user can still paste a code from the other environment. */
export class PeerPairingCodeError extends Schema.TaggedError<PeerPairingCodeError>()(
  "PeerPairingCodeError",
  {
    reason: Schema.Literals(["not_allowed", "unavailable"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return this.reason === "not_allowed"
      ? "Your session there cannot create pairing codes. Paste a code from there instead."
      : "Could not get a pairing code from there. Paste a code from there instead.";
  }
}

const mintPairingCredential = Effect.fn("clientRuntime.state.mintPairingCredential")(function* (
  prepared: PreparedConnection,
  payload: AuthCreatePairingCredentialInput,
): Effect.fn.Return<AuthPairingCredentialResult, PeerPairingCodeError, HttpClient.HttpClient> {
  const signer = yield* Effect.serviceOption(ManagedRelay.ManagedRelayDpopSigner);
  const remoteAuthorization = yield* Effect.serviceOption(
    RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization,
  );
  const minted = yield* executeAuthenticatedEnvironmentHttpRequest({
    prepared,
    signer,
    remoteAuthorization,
    group: "auth",
    method: "POST",
    url: (urls) => urls.pairingCredential(),
    requestInit: { redirect: "error" },
    timeoutMs: MINT_TIMEOUT_MS,
    request: ({ client, headers }) => client.pairingCredential({ headers, payload }),
  }).pipe(
    Effect.mapError(
      (cause) =>
        new PeerPairingCodeError({
          reason:
            cause._tag === "EnvironmentScopeRequiredError" ||
            cause._tag === "EnvironmentOperationForbiddenError"
              ? "not_allowed"
              : "unavailable",
          cause,
        }),
    ),
  );
  return minted;
});

// Untraced: mintPairingCredential owns the span.
const mintOnEnvironment = Effect.fnUntraced(function* (
  payload: AuthCreatePairingCredentialInput,
  automatic = false,
) {
  const supervisor = yield* EnvironmentSupervisor.EnvironmentSupervisor;
  const prepared = yield* SubscriptionRef.get(supervisor.prepared);
  if (
    Option.isNone(prepared) ||
    (automatic && !carriesCredentialsSafely(prepared.value.httpBaseUrl))
  ) {
    return yield* new PeerPairingCodeError({
      reason: "unavailable",
      cause: "The environment is not connected.",
    });
  }
  if (
    payload.purpose === "peer-link" &&
    prepared.value.descriptor?.capabilities.peerLinkPairingCodes !== true
  ) {
    return yield* new PeerPairingCodeError({
      reason: "unavailable",
      cause: "The environment does not support peer-link pairing codes.",
    });
  }
  return yield* mintPairingCredential(prepared.value, payload);
});

/**
 * Mints a code on the environment it runs in. Each run mints its own: a code
 * is one-use, so two overlapping answers must never share one.
 */
export function createPeerPairingCodeCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | HttpClient.HttpClient | R, E>,
) {
  return createEnvironmentCommand(runtime, {
    label: "environment-data:peer-pairing-code:mint",
    execute: (access: AuthMcpClientAccess) =>
      mintOnEnvironment({
        label: PEER_PAIRING_CODE_LABEL,
        access,
        purpose: "peer-link",
      }).pipe(
        Effect.filterOrFail(
          (minted) => minted.purpose === "peer-link" && minted.access === access,
          () =>
            new PeerPairingCodeError({
              reason: "unavailable",
              cause: "The environment did not issue a peer-link code.",
            }),
        ),
        Effect.map((minted) => minted.credential),
      ),
  });
}

// Untraced: mintPairingCredential owns the span.
const mintPeerLinkCode = Effect.fnUntraced(function* (input: {
  readonly access: AuthMcpClientAccess;
  readonly lifetime?: AuthSessionLifetime;
  readonly automatic?: boolean;
}) {
  const minted = yield* mintOnEnvironment(
    {
      label: PEER_PAIRING_CODE_LABEL,
      access: input.access,
      purpose: "peer-link",
      ...(input.lifetime === undefined ? {} : { lifetime: input.lifetime }),
    },
    input.automatic,
  );
  if (minted.purpose !== "peer-link" || minted.access !== input.access) {
    return yield* new PeerPairingCodeError({
      reason: "unavailable",
      cause: "The environment did not issue a peer-link code.",
    });
  }
  return {
    id: minted.id,
    credential: minted.credential,
    lifetimeDropped: peerLinkLifetimeDropped(input.lifetime, minted.lifetime),
  };
});

/**
 * `createPeerPairingCodeCommand` with a lifetime for the link's session. Older servers drop
 * the lifetime, and the link gets their default: `lifetimeDropped` says so.
 */
export function createPeerLinkCodeCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | HttpClient.HttpClient | R, E>,
) {
  return createEnvironmentCommand(runtime, {
    label: "environment-data:peer-link-code:mint",
    execute: mintPeerLinkCode,
  });
}

/**
 * Mints a hidden code that approves one app's sign-in at `access`, and only that. Servers
 * without `mcpApprovalCodes` ignore the level, so check the capability first.
 */
export function createMcpApprovalCodeCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | HttpClient.HttpClient | R, E>,
) {
  return createEnvironmentCommand(runtime, {
    label: "environment-data:mcp-approval-code:mint",
    execute: (access: AuthMcpClientAccess) =>
      mintOnEnvironment({ label: MCP_APPROVAL_CODE_LABEL, access }),
  });
}
