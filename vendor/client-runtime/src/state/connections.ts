import type { EnvironmentId as EnvironmentIdType } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as HttpClient from "effect/http/HttpClient";
import { ConnectionCredentialStore } from "../connection/credentialStore.ts";
import { connectionRoutes, credentialConnectionId, usableRoutes } from "../connection/routes.ts";
import { RemoteEnvironmentAuthorization } from "../authorization/service.ts";
import { fetchRemoteEnvironmentDescriptor } from "../environment/descriptor.ts";
import { ManagedRelayDpopSigner } from "../relay/managedRelay.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "./environmentHttpAuth.ts";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import * as EnvironmentRegistry from "../connection/registry.ts";
import type { ConnectionCatalogEntry } from "../connection/catalog.ts";
import { AVAILABLE_CONNECTION_STATE } from "../connection/model.ts";
import * as EnvironmentSupervisor from "../connection/supervisor.ts";
import {
  PullRequestRoutingPermissions,
  type PullRequestRoutingPermission,
  type StoredPullRequestRoutingPermission,
} from "../connection/pullRequestRoutingPermissions.ts";
import {
  createAtomCommandScheduler,
  createRuntimeCommand,
  environmentSessionGenerationAtom,
  followStreamInEnvironment,
} from "./runtime.ts";

export interface EnvironmentCatalogState {
  readonly isReady: boolean;
  readonly entries: ReadonlyMap<EnvironmentIdType, ConnectionCatalogEntry>;
}

export function* enabledEnvironmentIds(
  catalog: EnvironmentCatalogState,
): Generator<EnvironmentIdType> {
  for (const [environmentId, entry] of catalog.entries) {
    if (entry.enabled && entry.unsupportedReason === undefined) {
      yield environmentId;
    }
  }
}

/** The user switched this environment off; an environment the catalog lacks is not off. */
export function environmentTurnedOff(
  catalog: EnvironmentCatalogState,
  environmentId: EnvironmentIdType,
): boolean {
  return catalog.entries.get(environmentId)?.enabled === false;
}

const EMPTY_ENVIRONMENT_CATALOG_STATE: EnvironmentCatalogState = Object.freeze({
  isReady: false,
  entries: new Map(),
});

export function createCheckHttpOriginCommand<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry.EnvironmentRegistry | R, E>,
) {
  return createRuntimeCommand(runtime, {
    label: "environment-catalog:check-http-origin",
    execute: (environmentId: EnvironmentIdType) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) =>
          registry.run(
            environmentId,
            EnvironmentSupervisor.EnvironmentSupervisor.pipe(
              Effect.flatMap((supervisor) => supervisor.checkHttpOrigin ?? Effect.void),
            ),
          ),
        ),
        Effect.catchTags({ EnvironmentNotRegisteredError: () => Effect.void }),
      ),
  });
}

export function createEnvironmentCatalogAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry.EnvironmentRegistry | R, E>,
) {
  const commandScheduler = createAtomCommandScheduler();
  const serial = { mode: "serial" as const, key: () => "environment-catalog" };
  const catalogAtom = runtime.atom(
    Stream.unwrap(
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.map((registry) =>
          SubscriptionRef.changes(registry.entries).pipe(
            Stream.map((entries) => ({
              isReady: true,
              entries,
            })),
          ),
        ),
      ),
    ),
    { initialValue: EMPTY_ENVIRONMENT_CATALOG_STATE },
  );

  const catalogValueAtom = Atom.make((get) =>
    AsyncResult.getOrElse(get(catalogAtom), () => EMPTY_ENVIRONMENT_CATALOG_STATE),
  ).pipe(Atom.withLabel("environment-catalog-value"));

  const pullRequestRoutingPermissionsAtom = runtime.atom(
    Stream.unwrap(
      PullRequestRoutingPermissions.pipe(Effect.map((permissions) => permissions.changes)),
    ),
    { initialValue: [] as ReadonlyArray<StoredPullRequestRoutingPermission> },
  );
  const pullRequestRoutingPermissionsValueAtom = Atom.make((get) =>
    AsyncResult.getOrElse(get(pullRequestRoutingPermissionsAtom), () => []),
  ).pipe(Atom.withLabel("environment-pull-request-routing-permissions"));
  const setPullRequestRoutingPermission = createRuntimeCommand(runtime, {
    label: "environment-catalog:pull-request-routing-permission",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: Effect.fn(function* (input: {
      readonly environmentId: EnvironmentIdType;
      readonly permission: PullRequestRoutingPermission;
    }) {
      const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
      const entry = (yield* SubscriptionRef.get(registry.entries)).get(input.environmentId);
      if (entry === undefined)
        return yield* new EnvironmentRegistry.EnvironmentNotRegisteredError({
          environmentId: input.environmentId,
        });
      const permissions = yield* PullRequestRoutingPermissions;
      yield* permissions.set(entry, input.permission);
    }),
  });

  const networkStatusAtom = runtime.atom(
    Stream.unwrap(
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.map((registry) => SubscriptionRef.changes(registry.networkStatus)),
      ),
    ),
    { initialValue: "unknown" as const },
  );

  const networkStatusValueAtom = Atom.make((get) =>
    AsyncResult.getOrElse(get(networkStatusAtom), () => "unknown" as const),
  ).pipe(Atom.withLabel("environment-network-status-value"));

  const stateAtom = Atom.family((environmentId: EnvironmentIdType) =>
    runtime.atom(
      followStreamInEnvironment(
        environmentId,
        Stream.unwrap(
          EnvironmentSupervisor.EnvironmentSupervisor.pipe(
            Effect.map((supervisor) => SubscriptionRef.changes(supervisor.state)),
          ),
        ),
      ),
      { initialValue: AVAILABLE_CONNECTION_STATE },
    ),
  );

  const sessionGenerationAtom = (environmentId: EnvironmentIdType) =>
    environmentSessionGenerationAtom(runtime, environmentId);

  const register = createRuntimeCommand(runtime, {
    label: "environment-catalog:register",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (
      target: Parameters<EnvironmentRegistry.EnvironmentRegistry["Service"]["register"]>[0],
    ) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.register(target)),
      ),
  });
  const remove = createRuntimeCommand(runtime, {
    label: "environment-catalog:remove",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (environmentId: EnvironmentIdType) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.remove(environmentId)),
      ),
  });
  const removeAutoAdded = createRuntimeCommand(runtime, {
    label: "environment-catalog:remove-auto-added",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: Effect.fn(function* (input: {
      readonly environmentId: EnvironmentIdType;
      readonly viaEnvironmentId: EnvironmentIdType;
    }) {
      const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
      const credentials = yield* Effect.serviceOption(ConnectionCredentialStore);
      const httpClient = yield* Effect.serviceOption(HttpClient.HttpClient);
      const signer = yield* Effect.serviceOption(ManagedRelayDpopSigner);
      const remoteAuthorization = yield* Effect.serviceOption(RemoteEnvironmentAuthorization);
      yield* registry.removeAutoAdded(input.environmentId, input.viaEnvironmentId, (entry) =>
        Effect.gen(function* () {
          if (Option.isNone(credentials) || Option.isNone(httpClient)) return;
          const pairedIds = new Set(
            connectionRoutes(entry).flatMap((route) => {
              const profile = Option.getOrNull(route.profile);
              return profile?._tag === "BearerConnectionProfile" &&
                profile.autoAddedVia === input.viaEnvironmentId
                ? [profile.connectionId]
                : [];
            }),
          );
          for (const route of usableRoutes(entry)) {
            const profile = Option.getOrNull(route.profile);
            if (profile?._tag !== "BearerConnectionProfile") continue;
            const connectionId = credentialConnectionId(profile.connectionId);
            if (!pairedIds.has(connectionId)) continue;
            const revoked = yield* Effect.gen(function* () {
              const credential = yield* credentials.value.get(connectionId);
              if (Option.isNone(credential)) return false;
              const descriptor = yield* fetchRemoteEnvironmentDescriptor({
                httpBaseUrl: profile.httpBaseUrl,
                requestInit: { redirect: "error" },
                timeoutMs: 3_000,
              });
              if (descriptor.environmentId !== input.environmentId) return false;
              const value = credential.value;
              const result = yield* executeAuthenticatedEnvironmentHttpRequest({
                prepared: {
                  environmentId: input.environmentId,
                  target: route.target,
                  httpBaseUrl: profile.httpBaseUrl,
                  httpAuthorization:
                    value._tag === "BearerConnectionCredential"
                      ? { _tag: "Bearer", token: value.token }
                      : {
                          _tag: "Dpop",
                          accessToken: value.accessToken,
                          expiresAtEpochMs: value.expiresAtEpochMs,
                          directConnection: { connectionId, httpBaseUrl: profile.httpBaseUrl },
                        },
                },
                signer,
                remoteAuthorization,
                group: "auth",
                method: "POST",
                url: (urls) => urls.revokeCurrentSession(),
                timeoutMs: 3_000,
                requestInit: { redirect: "error" },
                request: ({ client, headers }) => client.revokeCurrentSession({ headers }),
              });
              return result.revoked;
            }).pipe(
              Effect.provideService(HttpClient.HttpClient, httpClient.value),
              Effect.orElseSucceed(() => false),
            );
            if (revoked) break;
          }
        }).pipe(Effect.timeoutOption(8_000), Effect.ignoreCause),
      );
    }),
  });
  const removeRelayEnvironments = createRuntimeCommand(runtime, {
    label: "environment-catalog:remove-relay-environments",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (_input: void) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.removeRelayEnvironments()),
      ),
  });
  const setEnabled = createRuntimeCommand(runtime, {
    label: "environment-catalog:set-enabled",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (input: { readonly environmentId: EnvironmentIdType; readonly enabled: boolean }) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.setEnabled(input.environmentId, input.enabled)),
      ),
  });
  const setPinned = createRuntimeCommand(runtime, {
    label: "environment-catalog:set-pinned",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (input: { readonly environmentId: EnvironmentIdType; readonly pinned: boolean }) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.setPinned(input.environmentId, input.pinned)),
      ),
  });
  const removeRoute = createRuntimeCommand(runtime, {
    label: "environment-catalog:remove-route",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (input: { readonly environmentId: EnvironmentIdType; readonly routeId: string }) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.removeRoute(input.environmentId, input.routeId)),
      ),
  });
  const reorderRoutes = createRuntimeCommand(runtime, {
    label: "environment-catalog:reorder-routes",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (input: {
      readonly environmentId: EnvironmentIdType;
      readonly routeIds: ReadonlyArray<string>;
    }) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.reorderRoutes(input.environmentId, input.routeIds)),
      ),
  });
  const retryNow = createRuntimeCommand(runtime, {
    label: "environment-catalog:retry-now",
    scheduler: commandScheduler,
    concurrency: serial,
    execute: (environmentId: EnvironmentIdType) =>
      EnvironmentRegistry.EnvironmentRegistry.pipe(
        Effect.flatMap((registry) => registry.retryNow(environmentId)),
      ),
  });
  const checkHttpOrigin = createCheckHttpOriginCommand(runtime);

  return {
    catalogAtom,
    catalogValueAtom,
    pullRequestRoutingPermissionsValueAtom,
    setPullRequestRoutingPermission,
    networkStatusAtom,
    networkStatusValueAtom,
    stateAtom,
    sessionGenerationAtom,
    register,
    remove,
    removeAutoAdded,
    removeRoute,
    reorderRoutes,
    removeRelayEnvironments,
    retryNow,
    checkHttpOrigin,
    setEnabled,
    setPinned,
  };
}
