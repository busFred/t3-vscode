import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EverywhereSettings } from "@t3tools/contracts/everywhereSettings";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

import { ACCOUNT_NAME_PREFIX } from "./everywhereAccounts.ts";
import { EVERYWHERE, setEverywhereEntry } from "./everywhereSettings.ts";

export const MAX_ACCOUNT_NAME_LENGTH = 80;

/**
 * The entry with the name of one account, on all the user's machines. The account's identity holds
 * its e-mail address and can be long, so only its hash is in the key. It looks like an ordinary
 * setting on purpose: an older version refuses everything it is sent when it cannot read one key.
 */
const accountNameKey = (identity: string) =>
  `${ACCOUNT_NAME_PREFIX}${bytesToHex(sha256(utf8ToBytes(identity)))}`;

/** What finds an account's name and changes it. `LimitAccount` is one. */
export interface NamedAccount {
  /**
   * What the account is known by, never its place in a list. The first takes a new name; a later
   * one is what it was known by before its workspace was.
   */
  readonly identities: readonly string[];
  /** Those that a usage hub or machine without a workspace goes by once it is alone again. */
  readonly loginIdentities?: readonly string[];
  /** The name an account signed in on a machine was given there, which counts first. */
  readonly ownName: string | null;
  /** Where the account is signed in, and so named in the settings of each machine. */
  readonly instances: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly instanceId: ProviderInstanceId;
  }>;
}

export function readAccountName(
  entries: EverywhereSettings,
  { ownName, identities }: Pick<NamedAccount, "ownName" | "identities">,
): string | null {
  if (ownName !== null) return ownName;
  for (const identity of identities) {
    const name = entries[accountNameKey(identity)]?.value;
    if (typeof name === "string" && name.trim() !== "") return name;
  }
  return null;
}

/** An empty name takes it away. The name an account has on a machine is that machine's setting. */
export function setAccountName(
  entries: EverywhereSettings,
  { identities, loginIdentities = [] }: Pick<NamedAccount, "identities" | "loginIdentities">,
  name: string,
  now: number,
): EverywhereSettings {
  const value = name.trim().slice(0, MAX_ACCOUNT_NAME_LENGTH);
  const keys = identities.map(accountNameKey);
  const own = value === "" ? [] : [...keys.slice(0, 1), ...loginIdentities.map(accountNameKey)];
  const changed = new Set([...own, ...keys.filter((key) => entries[key]?.value !== undefined)]);
  return [...changed].reduce(
    (current, key) =>
      setEverywhereEntry(current, key, EVERYWHERE, value === "" ? undefined : value, { now }),
    entries,
  );
}
