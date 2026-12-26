import * as Schema from "effect/Schema";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";

import {
  AuthSessionId,
  EnvironmentId,
  ForwardCompatibleArray,
  ClientSurface,
  ClientWebDeployment,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { RuntimeMode } from "./providerPolicy.ts";

export const ServerAuthPolicy = Schema.Literals([
  "desktop-managed-local",
  "loopback-browser",
  "remote-reachable",
  "unsafe-no-auth",
]);
export type ServerAuthPolicy = typeof ServerAuthPolicy.Type;

export const ServerAuthBootstrapMethod = Schema.Literals(["desktop-bootstrap", "one-time-token"]);
export type ServerAuthBootstrapMethod = typeof ServerAuthBootstrapMethod.Type;

export const ServerAuthSessionMethod = Schema.Literals([
  "browser-session-cookie",
  "bearer-access-token",
  "dpop-access-token",
]);
export type ServerAuthSessionMethod = typeof ServerAuthSessionMethod.Type;

export const AuthOrchestrationReadScope = "orchestration:read" as const;
export const AuthOrchestrationOperateScope = "orchestration:operate" as const;
export const AuthSettingsWriteScope = "settings:write" as const;
// Also decides where credentials go: secret providers, references, and key-bearing endpoints.
export const AuthProvidersManageScope = "providers:manage" as const;
export const AuthEnvironmentMaintainScope = "environment:maintain" as const;
export const AuthPreviewOperateScope = "preview:operate" as const;
export const AuthDiagnosticsReadScope = "diagnostics:read" as const;
export const AuthTerminalReadScope = "terminal:read" as const;
export const AuthTerminalOperateScope = "terminal:operate" as const;
export const AuthSourceControlWriteScope = "source-control:write" as const;
export const AuthFilesystemReadScope = "filesystem:read" as const;
export const AuthFilesystemWriteScope = "filesystem:write" as const;
/** Retained for decoding existing credentials; grants no current RPC access. */
const AuthReviewWriteScope = "review:write" as const;
export const AuthAccessReadScope = "access:read" as const;
export const AuthAccessWriteScope = "access:write" as const;
export const AuthRelayReadScope = "relay:read" as const;
export const AuthRelayWriteScope = "relay:write" as const;
export const AuthRelayConfigureScope = "relay:configure" as const;
export const AuthEnvironmentScope = Schema.Literals([
  AuthOrchestrationReadScope,
  AuthOrchestrationOperateScope,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  AuthEnvironmentMaintainScope,
  AuthPreviewOperateScope,
  AuthDiagnosticsReadScope,
  AuthTerminalReadScope,
  AuthTerminalOperateScope,
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthReviewWriteScope,
  AuthSourceControlWriteScope,
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthRelayReadScope,
  AuthRelayWriteScope,
  AuthRelayConfigureScope,
]);
export type AuthEnvironmentScope = typeof AuthEnvironmentScope.Type;
export const AuthEnvironmentScopes = Schema.Array(AuthEnvironmentScope);
export type AuthEnvironmentScopes = typeof AuthEnvironmentScopes.Type;

export const AuthGrantScope = Schema.Literals(
  AuthEnvironmentScope.literals.filter((scope) => scope !== AuthReviewWriteScope),
);
export type AuthGrantScope = typeof AuthGrantScope.Type;
export const AuthGrantScopes = Schema.Array(AuthGrantScope);
export type AuthGrantScopes = typeof AuthGrantScopes.Type;

const legacyScopes = new Set<AuthEnvironmentScope>([
  AuthOrchestrationReadScope,
  AuthOrchestrationOperateScope,
  AuthTerminalOperateScope,
  AuthReviewWriteScope,
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthRelayReadScope,
  AuthRelayWriteScope,
]);

export function authScopeResponse(scopes: ReadonlyArray<AuthEnvironmentScope>) {
  return { scopes: scopes.filter((scope) => legacyScopes.has(scope)), permissions: scopes };
}

const authScopeResponseFields = {
  scopes: AuthEnvironmentScopes,
  permissions: Schema.optionalKey(ForwardCompatibleArray(AuthEnvironmentScope)),
};

// Client-only fallback for old servers. Servers never expand grants; empty permissions grant nothing.
const legacyParents: Partial<Record<AuthEnvironmentScope, AuthEnvironmentScope>> = {
  [AuthFilesystemReadScope]: AuthOrchestrationReadScope,
  [AuthDiagnosticsReadScope]: AuthOrchestrationReadScope,
  [AuthSettingsWriteScope]: AuthOrchestrationOperateScope,
  [AuthProvidersManageScope]: AuthOrchestrationOperateScope,
  [AuthEnvironmentMaintainScope]: AuthOrchestrationOperateScope,
  [AuthPreviewOperateScope]: AuthOrchestrationOperateScope,
  [AuthSourceControlWriteScope]: AuthOrchestrationOperateScope,
  [AuthFilesystemWriteScope]: AuthOrchestrationOperateScope,
  [AuthTerminalReadScope]: AuthTerminalOperateScope,
};

/** Keep permission denials decodable by clients with the original scope enum. */
export function authScopeRequiredResponse(requiredPermission: AuthEnvironmentScope) {
  return {
    requiredScope:
      requiredPermission === AuthRelayConfigureScope
        ? AuthRelayWriteScope
        : (legacyParents[requiredPermission] ?? requiredPermission),
    requiredPermission,
  };
}

export interface SessionGrantInput {
  readonly authenticated: boolean;
  readonly scopes?: ReadonlyArray<AuthEnvironmentScope> | undefined;
  readonly permissions?: ReadonlyArray<AuthEnvironmentScope> | undefined;
  readonly auth?: { readonly serverUpdateScope?: string | undefined } | undefined;
}

export function sessionGrantsScope(
  session: SessionGrantInput,
  scope: AuthEnvironmentScope,
): boolean {
  if (!session.authenticated) return false;
  if (session.permissions !== undefined) return session.permissions.includes(scope);
  if (session.scopes?.includes(scope)) return true;
  if (session.auth?.serverUpdateScope !== undefined) return false;
  const parent = legacyParents[scope];
  return parent !== undefined && session.scopes?.includes(parent) === true;
}

export function sessionHasLegacyPermissions(session: SessionGrantInput): boolean {
  const permissions = session.permissions;
  return (
    session.authenticated &&
    permissions !== undefined &&
    permissions.every((scope) => legacyScopes.has(scope)) &&
    Object.values(legacyParents).some((parent) => permissions.includes(parent))
  );
}

// Shell and full-access agent scopes already confer access and relay authority.
export const AuthStandardClientScopes = [
  AuthOrchestrationReadScope,
  AuthOrchestrationOperateScope,
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
  AuthEnvironmentMaintainScope,
  AuthPreviewOperateScope,
  AuthDiagnosticsReadScope,
  AuthTerminalReadScope,
  AuthTerminalOperateScope,
  AuthSourceControlWriteScope,
  AuthFilesystemReadScope,
  AuthFilesystemWriteScope,
  AuthRelayReadScope,
  AuthAccessReadScope,
  AuthAccessWriteScope,
  AuthRelayWriteScope,
] as const;

export const AuthAdministrativeClientScopes = [
  ...AuthStandardClientScopes,
  AuthRelayConfigureScope,
] as const;

export const AuthTokenExchangeGrantType =
  "urn:ietf:params:oauth:grant-type:token-exchange" as const;
export const AuthAccessTokenType = "urn:ietf:params:oauth:token-type:access_token" as const;
export const AuthEnvironmentBootstrapTokenType =
  "urn:t3:params:oauth:token-type:environment-bootstrap" as const;

export const ServerAuthDescriptor = Schema.Struct({
  policy: ServerAuthPolicy,
  bootstrapMethods: Schema.Array(ServerAuthBootstrapMethod),
  sessionMethods: Schema.Array(ServerAuthSessionMethod),
  sessionCookieName: TrimmedNonEmptyString,
  /** Older servers omit this and authorize self-updates with orchestration:operate. */
  serverUpdateScope: Schema.optionalKey(Schema.Literal(AuthEnvironmentMaintainScope)),
});
export type ServerAuthDescriptor = typeof ServerAuthDescriptor.Type;

export const AuthBrowserSessionRequest = Schema.Struct({
  credential: TrimmedNonEmptyString,
});
export type AuthBrowserSessionRequest = typeof AuthBrowserSessionRequest.Type;

export const AuthBrowserSessionResult = Schema.Struct({
  authenticated: Schema.Literal(true),
  ...authScopeResponseFields,
  sessionMethod: ServerAuthSessionMethod,
  expiresAt: Schema.DateTimeUtc,
});
export type AuthBrowserSessionResult = typeof AuthBrowserSessionResult.Type;

export const AuthClientMetadataDeviceType = Schema.Literals([
  "desktop",
  "mobile",
  "tablet",
  "bot",
  "unknown",
]);
export type AuthClientMetadataDeviceType = typeof AuthClientMetadataDeviceType.Type;

export const AuthClientPresentationMetadata = Schema.Struct({
  label: Schema.optionalKey(TrimmedNonEmptyString),
  deviceType: Schema.optionalKey(AuthClientMetadataDeviceType),
  os: Schema.optionalKey(TrimmedNonEmptyString),
  osMajorVersion: Schema.optionalKey(Schema.Int),
  deviceModel: Schema.optionalKey(TrimmedNonEmptyString),
  surface: Schema.optionalKey(ClientSurface),
  webDeployment: Schema.optionalKey(ClientWebDeployment),
  browser: Schema.optionalKey(TrimmedNonEmptyString),
  appVersion: Schema.optionalKey(TrimmedNonEmptyString),
});
export type AuthClientPresentationMetadata = typeof AuthClientPresentationMetadata.Type;

export const AuthTokenExchangeRequest = Schema.Struct({
  grant_type: Schema.Literal(AuthTokenExchangeGrantType),
  subject_token: TrimmedNonEmptyString,
  /** An access token renews its own session, with a DPoP proof from the key it is bound to. */
  subject_token_type: Schema.Literals([AuthEnvironmentBootstrapTokenType, AuthAccessTokenType]),
  requested_token_type: Schema.Literal(AuthAccessTokenType),
  scope: Schema.optionalKey(TrimmedNonEmptyString),
  client_label: Schema.optionalKey(TrimmedNonEmptyString),
  client_device_type: Schema.optionalKey(AuthClientMetadataDeviceType),
  client_os: Schema.optionalKey(TrimmedNonEmptyString),
}).pipe(HttpApiSchema.asFormUrlEncoded());
export type AuthTokenExchangeRequest = typeof AuthTokenExchangeRequest.Type;

export const AuthAccessTokenResult = Schema.Struct({
  access_token: TrimmedNonEmptyString,
  issued_token_type: Schema.Literal(AuthAccessTokenType),
  token_type: Schema.Literals(["Bearer", "DPoP"]),
  expires_in: Schema.Number,
  scope: TrimmedNonEmptyString,
});
export type AuthAccessTokenResult = typeof AuthAccessTokenResult.Type;

export const AuthWebSocketTicketResult = Schema.Struct({
  ticket: Schema.RedactedFromValue(TrimmedNonEmptyString),
  expiresAt: Schema.DateTimeUtc,
});
export type AuthWebSocketTicketResult = typeof AuthWebSocketTicketResult.Type;

/**
 * Media routes share a ticket across requests; RPC uses a separate ticket.
 * Use a path segment so the DPoP mint proof covers it; `htu` excludes query parameters,
 * which could be stripped to change the ticket's use.
 * Older clients mint at the bare path and receive tickets valid for either use.
 */
export const AuthWebSocketTicketUse = Schema.Literals(["rpc", "media"]);
export type AuthWebSocketTicketUse = typeof AuthWebSocketTicketUse.Type;

export const AuthWebSocketTicketParams = Schema.Struct({ use: AuthWebSocketTicketUse });

export const AuthMcpClientAccess = Schema.Literals([
  "read-only",
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
]);
export type AuthMcpClientAccess = typeof AuthMcpClientAccess.Type;

/** The scopes an agent session gets for an access level, and a pairing code must carry. */
export const mcpClientScopes = (access: AuthMcpClientAccess): ReadonlyArray<AuthGrantScope> =>
  access === "read-only"
    ? [AuthOrchestrationReadScope]
    : access === "full-access"
      ? [
          AuthOrchestrationReadScope,
          AuthOrchestrationOperateScope,
          AuthSettingsWriteScope,
          AuthSourceControlWriteScope,
        ]
      : [AuthOrchestrationReadScope, AuthOrchestrationOperateScope];

/** The random part of a one-time pairing code: this many characters from this alphabet. */
export const PAIRING_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const PAIRING_CODE_LENGTH = 12;

const MCP_APPROVAL_CODE_PREFIXES = {
  "read-only": "READ",
  "approval-required": "SUPERVISED",
  "auto-accept-edits": "EDITS",
  auto: "AUTO",
  "full-access": "FULL",
} as const satisfies Record<AuthMcpClientAccess, string>;

const MCP_APPROVAL_CODE_PATTERN = new RegExp(
  `^(${Object.values(MCP_APPROVAL_CODE_PREFIXES).join("|")})-([${PAIRING_CODE_ALPHABET}]{${PAIRING_CODE_LENGTH}})$`,
  "i",
);

/** A pairing code that approves one agent sign-in at `access`, such as `AUTO-Q8RZ3NWD5KTC`. */
export const mcpApprovalCode = (access: AuthMcpClientAccess, token: string): string =>
  `${MCP_APPROVAL_CODE_PREFIXES[access]}-${token}`;

/** The level a code approves and the code as issued, or undefined for any other code. */
export function parseMcpApprovalCode(
  code: string,
): { readonly access: AuthMcpClientAccess; readonly code: string } | undefined {
  const match = MCP_APPROVAL_CODE_PATTERN.exec(code.trim());
  if (match === null) return undefined;
  const prefix = match[1]!.toUpperCase();
  const access = AuthMcpClientAccess.literals.find(
    (level) => MCP_APPROVAL_CODE_PREFIXES[level] === prefix,
  );
  return access && { access, code: mcpApprovalCode(access, match[2]!.toUpperCase()) };
}

/**
 * A session that never expires keeps this expiry, so `expiresAt` fields, token claims and
 * `expires_at > now` checks need no special case. Every date API in use holds it.
 */
export const NEVER_EXPIRES_AT_MILLIS = Date.UTC(9999, 11, 31);
// A linking side derives its copy from `expires_in`, so it lands a little before the sentinel.
const NEVER_EXPIRING_FROM_MILLIS = Date.UTC(9000, 0, 1);

export const isNeverExpiring = (expiresAt: { readonly epochMilliseconds: number } | number) =>
  (typeof expiresAt === "number" ? expiresAt : expiresAt.epochMilliseconds) >=
  NEVER_EXPIRING_FROM_MILLIS;

/** The longest duration a session lifetime may name; longer is what `never` is for. */
export const MAX_SESSION_LIFETIME_MILLIS = 100 * 365 * 24 * 60 * 60 * 1000;

/** How long a device session lasts: until a fixed time from now, or never. Absent means the default. */
export const AuthSessionLifetime = Schema.Union([
  Schema.TaggedStruct("never", {}),
  Schema.TaggedStruct("duration", {
    millis: Schema.Int.check(
      Schema.isBetween({ minimum: 1, maximum: MAX_SESSION_LIFETIME_MILLIS }),
    ),
  }),
]);
export type AuthSessionLifetime = typeof AuthSessionLifetime.Type;

export const sessionLifetimeExpiresAtMillis = (
  lifetime: AuthSessionLifetime,
  nowMillis: number,
): number =>
  lifetime._tag === "never"
    ? NEVER_EXPIRES_AT_MILLIS
    : Math.min(nowMillis + lifetime.millis, NEVER_EXPIRES_AT_MILLIS);

/** The longest a pairing code minted over the API stays usable. */
const MAX_PAIRING_LINK_TTL_MILLIS = 7 * 24 * 60 * 60 * 1000;

/** The longest an app invite, and the pairing code it carries, stays usable. */
export const MAX_APP_INVITE_TTL_MILLIS = 24 * 60 * 60 * 1000;

/** The subject of every MCP client session, a peer link's included. */
export const MCP_CLIENT_SESSION_SUBJECT = "mcp-client";
/** The desktop app that runs this environment's server. */
export const DESKTOP_BOOTSTRAP_SESSION_SUBJECT = "desktop-bootstrap";
/** The desktop app attached to this environment's background service, paired by its local CLI. */
export const DESKTOP_SERVICE_SESSION_SUBJECT = "desktop-service";
/** A device signed in through T3 Connect. */
export const CLOUD_CONNECT_SESSION_SUBJECT = "cloud-connect";
/** Sessions only this environment's own desktop app holds. */
export const DESKTOP_APP_SESSION_SUBJECTS: ReadonlyArray<string> = [
  DESKTOP_BOOTSTRAP_SESSION_SUBJECT,
  DESKTOP_SERVICE_SESSION_SUBJECT,
];
/** Subjects of the apps a person uses. No command may give one of these to a session it issues. */
export const APP_SESSION_SUBJECTS: ReadonlyArray<string> = [
  ...DESKTOP_APP_SESSION_SUBJECTS,
  CLOUD_CONNECT_SESSION_SUBJECT,
  // Every client signed in with a pairing code or an app invite, on this version and older ones.
  "one-time-token",
  // The address a server prints at its start, opened in a browser.
  "administrative-bootstrap",
  // Browsers of a development server.
  "reusable-dev-token",
  "reusable-dev-token-child",
];

/** Sessions that keep their own lifetimes, so renewing one is refused. */
export const NON_RENEWABLE_SESSION_SUBJECTS: ReadonlyArray<string> = [
  ...DESKTOP_APP_SESSION_SUBJECTS,
  CLOUD_CONNECT_SESSION_SUBJECT,
];

export const AuthPairingCredentialResult = Schema.Struct({
  id: TrimmedNonEmptyString,
  credential: TrimmedNonEmptyString,
  label: Schema.optionalKey(TrimmedNonEmptyString),
  expiresAt: Schema.DateTimeUtc,
  purpose: Schema.optionalKey(Schema.Literal("peer-link")),
  /** Set when the code approves one agent sign-in at this level. Older servers omit it. */
  access: Schema.optionalKey(AuthMcpClientAccess),
  /** The lifetime the code gives the session it creates. Older servers drop a requested one. */
  lifetime: Schema.optionalKey(AuthSessionLifetime),
});
export type AuthPairingCredentialResult = typeof AuthPairingCredentialResult.Type;

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/**
 * A short code both sides show for a T3 Connect device, read from its proof key thumbprint.
 * The waiting device and the approver compare it so an approval lands on the device in hand.
 */
export function connectDeviceVerificationCode(proofKeyThumbprint: string): string {
  let code = "";
  for (const character of proofKeyThumbprint.slice(0, 8)) {
    const value = Math.max(0, BASE64URL_ALPHABET.indexOf(character));
    code += PAIRING_CODE_ALPHABET[value % PAIRING_CODE_ALPHABET.length]!;
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export const AuthClientMetadata = Schema.Struct({
  label: Schema.optionalKey(TrimmedNonEmptyString),
  ipAddress: Schema.optionalKey(TrimmedNonEmptyString),
  userAgent: Schema.optionalKey(TrimmedNonEmptyString),
  deviceType: AuthClientMetadataDeviceType,
  os: Schema.optionalKey(TrimmedNonEmptyString),
  browser: Schema.optionalKey(TrimmedNonEmptyString),
});
export type AuthClientMetadata = typeof AuthClientMetadata.Type;

/** A T3 Connect device waiting for someone on this environment to approve it. */
export const AuthConnectDeviceRequest = Schema.Struct({
  verificationCode: TrimmedNonEmptyString,
  /** What the device said about itself when it first asked. Absent until it does. */
  client: Schema.optionalKey(AuthClientMetadata),
});
export type AuthConnectDeviceRequest = typeof AuthConnectDeviceRequest.Type;

export const AuthPairingLink = Schema.Struct({
  id: TrimmedNonEmptyString,
  ...authScopeResponseFields,
  subject: TrimmedNonEmptyString,
  label: Schema.optionalKey(TrimmedNonEmptyString),
  createdAt: Schema.DateTimeUtc,
  expiresAt: Schema.DateTimeUtc,
  /** Set while a T3 Connect device waits for approval. Older servers never send it. */
  connectDeviceRequest: Schema.optionalKey(AuthConnectDeviceRequest),
  /** The lifetime of the session the link creates, when not the default. */
  lifetime: Schema.optionalKey(AuthSessionLifetime),
});
export type AuthPairingLink = typeof AuthPairingLink.Type;

/**
 * Another environment this one's own desktop app should connect to, left by a client that
 * linked the two. The pairing code for it stays on the server until the app takes it.
 */
export const AuthAppInvite = Schema.Struct({
  id: TrimmedNonEmptyString,
  environmentId: EnvironmentId,
  label: TrimmedNonEmptyString,
  urls: Schema.Array(TrimmedNonEmptyString),
  createdAt: Schema.DateTimeUtc,
  expiresAt: Schema.DateTimeUtc,
});
export type AuthAppInvite = typeof AuthAppInvite.Type;

/** A T3 Connect device key this environment trusts to connect without asking again. */
export const AuthConnectDevice = Schema.Struct({
  proofKeyThumbprint: TrimmedNonEmptyString,
  verificationCode: TrimmedNonEmptyString,
  client: Schema.optionalKey(AuthClientMetadata),
  approvedAt: Schema.DateTimeUtc,
});
export type AuthConnectDevice = typeof AuthConnectDevice.Type;

export const AuthClientSession = Schema.Struct({
  sessionId: AuthSessionId,
  subject: TrimmedNonEmptyString,
  ...authScopeResponseFields,
  method: ServerAuthSessionMethod,
  client: AuthClientMetadata,
  /**
   * The device key the session is bound to, as `AuthConnectDevice` names it, so a client can tell
   * one device's sessions on several environments apart from another's. It proves the same key,
   * never whose device it is. Absent on sessions without a key and on older servers.
   */
  proofKeyThumbprint: Schema.optionalKey(TrimmedNonEmptyString),
  issuedAt: Schema.DateTimeUtc,
  expiresAt: Schema.DateTimeUtc,
  lastConnectedAt: Schema.NullOr(Schema.DateTimeUtc),
  connected: Schema.Boolean,
  current: Schema.Boolean,
});
export type AuthClientSession = typeof AuthClientSession.Type;

export const AuthAccessSnapshot = Schema.Struct({
  pairingLinks: Schema.Array(AuthPairingLink),
  clientSessions: Schema.Array(AuthClientSession),
  /** Older servers omit it; they have no device approval. */
  connectDevices: Schema.optionalKey(Schema.Array(AuthConnectDevice)),
  /** Invites waiting for this environment's desktop app. Older servers omit it. */
  appInvites: Schema.optionalKey(Schema.Array(AuthAppInvite)),
});
export type AuthAccessSnapshot = typeof AuthAccessSnapshot.Type;

export const AuthAccessStreamSnapshotEvent = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Number,
  type: Schema.Literal("snapshot"),
  payload: AuthAccessSnapshot,
});
export type AuthAccessStreamSnapshotEvent = typeof AuthAccessStreamSnapshotEvent.Type;

export const AuthAccessStreamPairingLinkUpsertedEvent = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Number,
  type: Schema.Literal("pairingLinkUpserted"),
  payload: AuthPairingLink,
});
export type AuthAccessStreamPairingLinkUpsertedEvent =
  typeof AuthAccessStreamPairingLinkUpsertedEvent.Type;

export const AuthAccessStreamPairingLinkRemovedEvent = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Number,
  type: Schema.Literal("pairingLinkRemoved"),
  payload: Schema.Struct({
    id: TrimmedNonEmptyString,
  }),
});
export type AuthAccessStreamPairingLinkRemovedEvent =
  typeof AuthAccessStreamPairingLinkRemovedEvent.Type;

export class AuthAccessStreamError extends Schema.TaggedError<AuthAccessStreamError>()(
  "AuthAccessStreamError",
  {
    message: Schema.String,
  },
) {}

export class EnvironmentAuthorizationError extends Schema.TaggedError<EnvironmentAuthorizationError>()(
  "EnvironmentAuthorizationError",
  {
    message: Schema.String,
    requiredScope: AuthEnvironmentScope,
    requiredPermission: Schema.optionalKey(Schema.String),
  },
) {}

export const AuthAccessStreamClientUpsertedEvent = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Number,
  type: Schema.Literal("clientUpserted"),
  payload: AuthClientSession,
});
export type AuthAccessStreamClientUpsertedEvent = typeof AuthAccessStreamClientUpsertedEvent.Type;

export const AuthAccessStreamClientRemovedEvent = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Number,
  type: Schema.Literal("clientRemoved"),
  payload: Schema.Struct({
    sessionId: AuthSessionId,
  }),
});
export type AuthAccessStreamClientRemovedEvent = typeof AuthAccessStreamClientRemovedEvent.Type;

export const AuthAccessStreamEvent = Schema.Union([
  AuthAccessStreamSnapshotEvent,
  AuthAccessStreamPairingLinkUpsertedEvent,
  AuthAccessStreamPairingLinkRemovedEvent,
  AuthAccessStreamClientUpsertedEvent,
  AuthAccessStreamClientRemovedEvent,
]);
export type AuthAccessStreamEvent = typeof AuthAccessStreamEvent.Type;

export const AuthRevokePairingLinkInput = Schema.Struct({
  id: TrimmedNonEmptyString,
});
export type AuthRevokePairingLinkInput = typeof AuthRevokePairingLinkInput.Type;

export const AuthRevokeClientSessionInput = Schema.Struct({
  sessionId: AuthSessionId,
});
export type AuthRevokeClientSessionInput = typeof AuthRevokeClientSessionInput.Type;

/** Sets a live session's expiry from now; a renewing device's session gets it as its window. */
export const AuthRenewClientSessionInput = Schema.Struct({
  sessionId: AuthSessionId,
  lifetime: AuthSessionLifetime,
  /** Renews only a session with this subject, such as `MCP_CLIENT_SESSION_SUBJECT`. Older servers ignore it. */
  expectedSubject: Schema.optionalKey(TrimmedNonEmptyString),
});
export type AuthRenewClientSessionInput = typeof AuthRenewClientSessionInput.Type;

export const AuthRenewClientSessionResult = Schema.Struct({
  renewed: Schema.Boolean,
  expiresAt: Schema.optionalKey(Schema.DateTimeUtc),
});
export type AuthRenewClientSessionResult = typeof AuthRenewClientSessionResult.Type;

export const AuthCreateAppInviteInput = Schema.Struct({
  environmentId: EnvironmentId,
  label: TrimmedNonEmptyString,
  urls: Schema.NonEmptyArray(TrimmedNonEmptyString),
  /** A one-time pairing code from that environment, for this environment's desktop app. */
  credential: TrimmedNonEmptyString,
  /** When the code stops working there; the invite ends then too. */
  credentialExpiresAt: Schema.optionalKey(Schema.DateTimeUtc),
});
export type AuthCreateAppInviteInput = typeof AuthCreateAppInviteInput.Type;

export const AuthCreateAppInviteResult = AuthAppInvite;
export type AuthCreateAppInviteResult = typeof AuthCreateAppInviteResult.Type;

export const AuthRevokeAppInviteInput = Schema.Struct({ id: TrimmedNonEmptyString });
export type AuthRevokeAppInviteInput = typeof AuthRevokeAppInviteInput.Type;

export const AuthRevokeAppInviteResult = Schema.Struct({ revoked: Schema.Boolean });
export type AuthRevokeAppInviteResult = typeof AuthRevokeAppInviteResult.Type;

export const AuthPendingAppInvite = Schema.Struct({
  ...AuthAppInvite.fields,
  credential: TrimmedNonEmptyString,
});
export type AuthPendingAppInvite = typeof AuthPendingAppInvite.Type;

export const AuthTakePendingAppInvitesResult = Schema.Struct({
  invites: Schema.Array(AuthPendingAppInvite),
});
export type AuthTakePendingAppInvitesResult = typeof AuthTakePendingAppInvitesResult.Type;

export const AuthApproveConnectDeviceInput = Schema.Struct({
  pairingLinkId: TrimmedNonEmptyString,
});
export type AuthApproveConnectDeviceInput = typeof AuthApproveConnectDeviceInput.Type;

export const AuthApproveConnectDeviceResult = Schema.Struct({
  approved: Schema.Boolean,
});
export type AuthApproveConnectDeviceResult = typeof AuthApproveConnectDeviceResult.Type;

export const AuthRevokeConnectDeviceInput = Schema.Struct({
  proofKeyThumbprint: TrimmedNonEmptyString,
});
export type AuthRevokeConnectDeviceInput = typeof AuthRevokeConnectDeviceInput.Type;

export const AuthRevokeConnectDeviceResult = Schema.Struct({
  revoked: Schema.Boolean,
});
export type AuthRevokeConnectDeviceResult = typeof AuthRevokeConnectDeviceResult.Type;

const pairingCredentialFields = {
  label: Schema.optionalKey(TrimmedNonEmptyString),
  scopes: Schema.optionalKey(AuthGrantScopes),
  /** The lifetime of the session the code creates. Older servers ignore it and omit it in the result. */
  lifetime: Schema.optionalKey(AuthSessionLifetime),
  /** How long the code stays usable. Older servers ignore it; the result's `expiresAt` is the truth. */
  linkTtlMillis: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_PAIRING_LINK_TTL_MILLIS })),
  ),
};

export const AuthCreatePairingCredentialInput = Schema.Union([
  Schema.Struct({
    ...pairingCredentialFields,
    access: Schema.optionalKey(AuthMcpClientAccess),
    purpose: Schema.optionalKey(Schema.Undefined),
    /**
     * Only a proof from the requesting session's own DPoP key can redeem the code, so a code
     * read off a plain-HTTP network is useless to anyone else. Hosts advertise `sessionKeyPairing`.
     */
    bindToSessionKey: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Struct({
    ...pairingCredentialFields,
    access: AuthMcpClientAccess,
    purpose: Schema.Literal("peer-link"),
  }),
]);
export type AuthCreatePairingCredentialInput = typeof AuthCreatePairingCredentialInput.Type;

export const AuthSessionState = Schema.Struct({
  authenticated: Schema.Boolean,
  auth: ServerAuthDescriptor,
  scopes: Schema.optionalKey(AuthEnvironmentScopes),
  permissions: authScopeResponseFields.permissions,
  sessionMethod: Schema.optionalKey(ServerAuthSessionMethod),
  /** This client's own session, so it can tell what it did from what another client did. */
  sessionId: Schema.optionalKey(AuthSessionId),
  expiresAt: Schema.optionalKey(Schema.DateTimeUtc),
});
export type AuthSessionState = typeof AuthSessionState.Type;

export const AuthMcpProtectedResourceMetadata = Schema.Struct({
  resource: Schema.String,
  authorization_servers: Schema.Array(Schema.String),
  scopes_supported: Schema.Array(AuthEnvironmentScope),
  bearer_methods_supported: Schema.Array(Schema.Literal("header")),
  resource_name: Schema.String,
});
export type AuthMcpProtectedResourceMetadata = typeof AuthMcpProtectedResourceMetadata.Type;

export const AuthMcpAuthorizationServerMetadata = Schema.Struct({
  issuer: Schema.String,
  authorization_endpoint: Schema.String,
  token_endpoint: Schema.String,
  registration_endpoint: Schema.String,
  // Older environments do not serve one.
  revocation_endpoint: Schema.optionalKey(Schema.String),
  response_types_supported: Schema.Array(Schema.Literal("code")),
  grant_types_supported: Schema.Array(Schema.Literal("authorization_code")),
  code_challenge_methods_supported: Schema.Array(Schema.Literal("S256")),
  token_endpoint_auth_methods_supported: Schema.Array(Schema.Literal("none")),
  scopes_supported: Schema.Array(AuthEnvironmentScope),
  authorization_response_iss_parameter_supported: Schema.Boolean,
});
export type AuthMcpAuthorizationServerMetadata = typeof AuthMcpAuthorizationServerMetadata.Type;

/**
 * The `software_id` another T3 Code environment registers with when it links
 * to this one. Its session is then a peer link: the work it starts here stays
 * within that link. Claiming it only ever adds limits.
 */
export const MCP_PEER_LINK_SOFTWARE_ID = "t3code-peer-link";

export const AuthMcpClientRegistration = Schema.Struct({
  client_name: Schema.optionalKey(Schema.String),
  software_id: Schema.optionalKey(Schema.String),
  redirect_uris: Schema.optionalKey(Schema.Array(Schema.String)),
  token_endpoint_auth_method: Schema.optionalKey(Schema.String),
});
export type AuthMcpClientRegistration = typeof AuthMcpClientRegistration.Type;

export const AuthMcpRegisteredClient = Schema.Struct({
  client_id: Schema.String,
  client_name: Schema.String,
  redirect_uris: Schema.Array(Schema.String),
  grant_types: Schema.Array(Schema.Literal("authorization_code")),
  response_types: Schema.Array(Schema.Literal("code")),
  token_endpoint_auth_method: Schema.Literal("none"),
}).pipe(HttpApiSchema.status(201));
export type AuthMcpRegisteredClient = typeof AuthMcpRegisteredClient.Type;

export class AuthMcpRegistrationError extends Schema.Error<AuthMcpRegistrationError>(
  "AuthMcpRegistrationError",
)(
  {
    error: Schema.Literals(["invalid_client_metadata", "invalid_redirect_uri"]),
    error_description: Schema.String,
  },
  { httpApiStatus: 400 },
) {
  override get message(): string {
    return this.error_description;
  }
}

/** Fields are optional here because the server validates them. */
export const AuthMcpAuthorizationRequest = Schema.Struct({
  response_type: Schema.optionalKey(Schema.String),
  client_id: Schema.optionalKey(Schema.String),
  redirect_uri: Schema.optionalKey(Schema.String),
  code_challenge: Schema.optionalKey(Schema.String),
  code_challenge_method: Schema.optionalKey(Schema.String),
  state: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
  resource: Schema.optionalKey(Schema.String),
});
export type AuthMcpAuthorizationRequest = typeof AuthMcpAuthorizationRequest.Type;

/** Server-validated request details, trusted by the client only for display. */
export const AuthMcpApprovalDetails = Schema.Struct({
  /** Self-declared by the client, so shown as such. */
  clientName: Schema.String,
  redirectHost: Schema.String,
  environmentHost: Schema.String,
  csrfToken: Schema.optionalKey(Schema.String),
  /** Only scopes held by this session qualify; others need a pairing code. Absent with `csrfToken`. */
  oneClickAccess: Schema.optionalKey(Schema.Array(AuthMcpClientAccess)),
  /** A managed policy's runtime-mode ceiling; the page loads without the server's config. */
  runtimeModeCeiling: Schema.optionalKey(
    Schema.Struct({ organization: Schema.String, maxRuntimeMode: RuntimeMode }),
  ),
});
export type AuthMcpApprovalDetails = typeof AuthMcpApprovalDetails.Type;

export const AuthMcpApprovalRedirect = Schema.Struct({
  redirectTo: Schema.String,
});
export type AuthMcpApprovalRedirect = typeof AuthMcpApprovalRedirect.Type;

export const AuthMcpApprovalDecision = Schema.Union([
  Schema.TaggedStruct("deny", {}),
  Schema.TaggedStruct("pairing-code", {
    access: AuthMcpClientAccess,
    code: TrimmedNonEmptyString,
  }),
  Schema.TaggedStruct("browser-session", {
    access: AuthMcpClientAccess,
    csrfToken: Schema.String,
  }),
]);
export type AuthMcpApprovalDecision = typeof AuthMcpApprovalDecision.Type;

export const AuthMcpApprovalDecisionRequest = Schema.Struct({
  authorization: AuthMcpAuthorizationRequest,
  decision: AuthMcpApprovalDecision,
});
export type AuthMcpApprovalDecisionRequest = typeof AuthMcpApprovalDecisionRequest.Type;

export class AuthMcpApprovalError extends Schema.TaggedError<AuthMcpApprovalError>()(
  "AuthMcpApprovalError",
  { message: Schema.String },
  { httpApiStatus: 400 },
) {}

export const AuthMcpTokenRequest = Schema.Struct({
  grant_type: Schema.optionalKey(Schema.String),
  code: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
  redirect_uri: Schema.optionalKey(Schema.String),
  client_id: Schema.optionalKey(Schema.String),
  code_verifier: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
  resource: Schema.optionalKey(Schema.String),
}).pipe(HttpApiSchema.asFormUrlEncoded());
export type AuthMcpTokenRequest = typeof AuthMcpTokenRequest.Type;

/** RFC 7009: the holder of an access token ends its session. */
export const AuthMcpRevokeRequest = Schema.Struct({
  token: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
  token_type_hint: Schema.optionalKey(Schema.String),
}).pipe(HttpApiSchema.asFormUrlEncoded());
export type AuthMcpRevokeRequest = typeof AuthMcpRevokeRequest.Type;

export const AuthMcpTokenResult = Schema.Struct({
  access_token: Schema.String,
  token_type: Schema.Literal("Bearer"),
  expires_in: Schema.Number,
  scope: Schema.String,
});
export type AuthMcpTokenResult = typeof AuthMcpTokenResult.Type;

export class AuthMcpTokenError extends Schema.Error<AuthMcpTokenError>("AuthMcpTokenError")(
  {
    error: Schema.Literals([
      "invalid_request",
      "invalid_client",
      "invalid_grant",
      "unsupported_grant_type",
    ]),
    error_description: Schema.String,
  },
  { httpApiStatus: 400 },
) {
  override get message(): string {
    return this.error_description;
  }
}
