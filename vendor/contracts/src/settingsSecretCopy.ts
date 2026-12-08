import * as Schema from "effect/Schema";

import { McpServerName } from "./agentTools.ts";
import { AuthEnvironmentScope, AuthProvidersManageScope, AuthSettingsWriteScope } from "./auth.ts";
import { EnvironmentId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import {
  ProviderDriverKind,
  ProviderInstanceEnvironmentVariableName,
  ProviderInstanceId,
} from "./providerInstance.ts";

/**
 * One saved secret in this environment's settings, named by where it sits rather than by its
 * secret-store name, which stays server-internal. Only environment-wide places: project ids
 * differ from machine to machine.
 */
export const SettingsSecretCopySlot = Schema.Union([
  /** A sensitive variable of a provider instance. */
  Schema.Struct({
    kind: Schema.Literal("providerEnvironment"),
    providerInstanceId: ProviderInstanceId,
    driver: ProviderDriverKind,
    name: ProviderInstanceEnvironmentVariableName,
  }),
  /** A provider config field marked secret, such as Antigravity's `apiKey`. */
  Schema.Struct({
    kind: Schema.Literal("providerConfig"),
    providerInstanceId: ProviderInstanceId,
    driver: ProviderDriverKind,
    field: TrimmedNonEmptyString,
  }),
  /** A text-generation endpoint's key, which thread titles and other generated text use. */
  Schema.Struct({
    kind: Schema.Literal("textGenerator"),
    textGeneratorId: ProviderInstanceId,
    field: Schema.Literal("apiKey"),
  }),
  /** A sensitive header of an HTTP MCP server, or variable of a command one. */
  Schema.Struct({
    kind: Schema.Literal("mcpServer"),
    server: McpServerName,
    variable: Schema.Literals(["header", "env"]),
    name: TrimmedNonEmptyString,
  }),
]);
export type SettingsSecretCopySlot = typeof SettingsSecretCopySlot.Type;

/**
 * What copying any slot takes, here and on the linked environment: each kind sits under a setting
 * that decides where credentials go (`providers:manage`, as saving it there would need).
 */
export const SETTINGS_SECRET_COPY_SCOPES: ReadonlyArray<AuthEnvironmentScope> = [
  AuthSettingsWriteScope,
  AuthProvidersManageScope,
];

/** A client asks this environment to copy one of its saved secrets to an environment it links to. */
export const SettingsSecretCopyInput = Schema.Struct({
  targetEnvironmentId: EnvironmentId,
  slot: SettingsSecretCopySlot,
  /** Overwrite a value the target already holds there. Without it, that answers `exists`. */
  replace: Schema.optionalKey(Schema.Boolean),
});
export type SettingsSecretCopyInput = typeof SettingsSecretCopyInput.Type;

export const SettingsSecretCopyRefusal = Schema.Literals([
  /** No unexpired link from here to the target: link it (again). */
  "no_link",
  /** The link is below full access, or the target's administrator caps links below it. */
  "link_not_full_access",
  /** Linked environments is off here or on the target. */
  "linked_environments_off",
  /** The only addresses that answered reach the target through T3 Connect's relay. */
  "relay_address_refused",
  /** Nothing is saved at the slot here, or it holds a reference or a plain value. */
  "source_not_stored",
  /** The target has no such provider instance (same driver), text generator, or MCP server. */
  "target_missing_slot",
  /** The target's slot sends its secret to a different address than this one's. */
  "destination_mismatch",
  /** An administrator's policy locks the slot here or on the target. */
  "policy_locked",
  /** The target runs a version that cannot receive a copy. */
  "unsupported",
  "unreachable",
  "failed",
]);
export type SettingsSecretCopyRefusal = typeof SettingsSecretCopyRefusal.Type;

/** Names and an outcome only: never the value. */
export const SettingsSecretCopyResult = Schema.Struct({
  /** `exists`: the target holds its own value there and nothing was sent; ask, then `replace`. */
  outcome: Schema.Literals(["copied", "exists", "refused"]),
  reason: Schema.optionalKey(SettingsSecretCopyRefusal),
});
export type SettingsSecretCopyResult = typeof SettingsSecretCopyResult.Type;

/**
 * What the linking environment sends over its link. Without `value` it only asks whether the copy
 * would be accepted, so the value leaves only for a route and slot that take it.
 */
export const PeerLinkSettingsSecretRequest = Schema.Struct({
  slot: SettingsSecretCopySlot,
  /** Where the linking environment's slot sends the secret, or null for its own processes. */
  destination: Schema.NullOr(Schema.String),
  replace: Schema.Boolean,
  /** The asking client's scopes on the linking environment. */
  scopes: Schema.Array(AuthEnvironmentScope),
  value: Schema.optionalKey(Schema.RedactedFromValue(Schema.String)),
});
export type PeerLinkSettingsSecretRequest = typeof PeerLinkSettingsSecretRequest.Type;

export const PeerLinkSettingsSecretResponse = Schema.Struct({
  /** `ready`: a check the copy would pass. */
  outcome: Schema.Literals(["ready", "copied", "exists", "refused"]),
  reason: Schema.optionalKey(
    Schema.Literals([
      "disabled",
      "not_a_full_access_link",
      "scopes",
      /** The request reached this environment through a Cloudflare edge, as T3 Connect's does. */
      "relay_address",
      "missing_slot",
      "destination_mismatch",
      "policy_locked",
    ]),
  ),
});
export type PeerLinkSettingsSecretResponse = typeof PeerLinkSettingsSecretResponse.Type;
