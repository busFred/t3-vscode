import {
  type AuthRenewClientSessionInput,
  type AuthSessionLifetime,
  MCP_CLIENT_SESSION_SUBJECT,
} from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import * as Result from "effect/Result";

/**
 * `unknown_session`: the linking side predates reporting its session there; link again.
 * `not_found`: that session is gone there. `unsupported`: that server predates renewing.
 */
export type LinkExpiryOutcome =
  | { readonly kind: "done" }
  | {
      readonly kind: "failed";
      readonly failure: "unknown_session" | "not_found" | "unsupported" | "other";
    };

/**
 * Gives a link's session a new lifetime, such as never. The session lives on the machine the
 * link reaches, so it is renewed there with the client's session, which needs access
 * management (`access:write`) there.
 */
export async function renewPeerLink(input: {
  readonly link: Pick<PeerLinkSummary, "environmentId" | "peerSessionId">;
  readonly lifetime: AuthSessionLifetime;
  readonly ops: {
    readonly renew: (
      environmentId: EnvironmentId,
      input: AuthRenewClientSessionInput,
    ) => Promise<Result.Result<{ readonly renewed: boolean }, unknown>>;
    readonly isUnsupported?: (failure: unknown) => boolean;
    /** Has the linking side ask the other when the link now ends. */
    readonly refreshSource: () => Promise<Result.Result<unknown, unknown>>;
    /** Called once a background retry of `refreshSource` succeeds. */
    readonly onSourceRefreshed?: () => void;
    /** Waits before a retry. */
    readonly sleep: (millis: number) => Promise<void>;
  };
}): Promise<LinkExpiryOutcome> {
  const { link, ops } = input;
  if (link.peerSessionId === undefined) return { kind: "failed", failure: "unknown_session" };
  try {
    // The linking side reports this id; the other side renews it only as a peer link's session.
    const renewed = await ops.renew(link.environmentId, {
      sessionId: link.peerSessionId,
      lifetime: input.lifetime,
      expectedSubject: MCP_CLIENT_SESSION_SUBJECT,
    });
    if (Result.isSuccess(renewed)) {
      if (!renewed.success.renewed) return { kind: "failed", failure: "not_found" };
      if (!(await refreshSourceOnce(ops))) void retryRefreshSource(ops);
      return { kind: "done" };
    }
    return {
      kind: "failed",
      failure: ops.isUnsupported?.(renewed.failure) === true ? "unsupported" : "other",
    };
  } catch {
    return { kind: "failed", failure: "other" };
  }
}

const SOURCE_RETRY_DELAYS_MILLIS = [2_000, 10_000, 30_000];

type SourceOps = {
  readonly refreshSource: () => Promise<Result.Result<unknown, unknown>>;
  readonly onSourceRefreshed?: () => void;
  readonly sleep: (millis: number) => Promise<void>;
};

const refreshSourceOnce = (ops: SourceOps) =>
  ops.refreshSource().then(
    (refreshed) => Result.isSuccess(refreshed),
    () => false,
  );

/** The linking side learns a shorter expiry only when asked, so a failed ask is retried quietly. */
async function retryRefreshSource(ops: SourceOps) {
  for (const delay of SOURCE_RETRY_DELAYS_MILLIS) {
    await ops.sleep(delay);
    if (await refreshSourceOnce(ops)) {
      ops.onSourceRefreshed?.();
      return;
    }
  }
}

/** The server minting a link's code predates lifetimes and dropped the one asked for. */
export const peerLinkLifetimeDropped = (
  requested: AuthSessionLifetime | undefined,
  minted: AuthSessionLifetime | undefined,
): boolean => requested !== undefined && minted === undefined;
