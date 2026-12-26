import {
  EVERYWHERE_ENTRY_FIELDS,
  IdleCompactionMode,
  resolveIdleCompaction,
  type ServerSettings,
} from "@t3tools/contracts/settings";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { ACCOUNT_SETTING_TRAVEL } from "./everywhereSettingLists.ts";

type Json = Schema.Json;

/** Before the hash of an account's identity: the name the user gave it. See `accountNames.ts`. */
export const ACCOUNT_NAME_PREFIX = "accountName.";
export const isAccountNameEntry = (key: string) => /^accountName\.[\da-f]{64}$/.test(key);

export type AccountSettingName = keyof typeof ACCOUNT_SETTING_TRAVEL;

/**
 * A setting each account has, by the account's id, such as `accountHiddenModels.claudeAgent`. The
 * model list is three of them, so two computers that change different parts keep both changes.
 */
export interface AccountSetting {
  readonly name: AccountSettingName;
  readonly accountId: ProviderInstanceId;
}

const isName = (name: string): name is AccountSettingName =>
  Object.hasOwn(ACCOUNT_SETTING_TRAVEL, name);
const isAccountId = Schema.is(ProviderInstanceId);
const isModels = Schema.is(Schema.Array(TrimmedNonEmptyString));
const isMode = Schema.is(IdleCompactionMode);

export const accountSettingKey = (name: AccountSettingName, accountId: ProviderInstanceId) =>
  `${name}.${accountId}`;

export function parseAccountSetting(setting: string): AccountSetting | null {
  const dot = setting.indexOf(".");
  const name = setting.slice(0, dot);
  const accountId = setting.slice(dot + 1);
  return dot !== -1 && isName(name) && isAccountId(accountId) ? { name, accountId } : null;
}

/** What an account nobody touched has. */
export const ACCOUNT_SETTING_DEFAULTS: Readonly<Record<AccountSettingName, Json>> = {
  accountHiddenModels: [],
  accountStarredModels: [],
  accountModelOrder: [],
  accountIdleCompaction: "onReturn",
};

/** Hidden and starred models have no order, so two machines compare as equal in any. */
export const modelSet = (models: ReadonlyArray<string>): ReadonlyArray<string> =>
  [...new Set(models)].sort();

/** Claude and Codex have a first account before anything about it is saved. */
const ALWAYS_THERE: ReadonlySet<string> = new Set(["claudeAgent", "codex"]);
export const isAccountAlwaysThere = (accountId: ProviderInstanceId) => ALWAYS_THERE.has(accountId);

const isSaved = (settings: ServerSettings, accountId: ProviderInstanceId) =>
  Object.hasOwn(settings.providerInstances, accountId);

/** Undefined where the machine does not have the account; the entry then waits. */
export function readAccountSetting(
  settings: ServerSettings,
  { name, accountId }: AccountSetting,
): Json | undefined {
  if (!isSaved(settings, accountId) && !isAccountAlwaysThere(accountId)) return undefined;
  const models = settings.providerModelPreferences?.[accountId];
  switch (name) {
    case "accountHiddenModels":
      return modelSet(models?.hiddenModels ?? []);
    case "accountModelOrder":
      return models?.modelOrder ?? [];
    case "accountStarredModels":
      return modelSet(
        (settings.favorites ?? [])
          .filter(({ provider }) => provider === accountId)
          .map(({ model }) => model),
      );
    case "accountIdleCompaction": {
      const driver = settings.providerInstances[accountId]?.driver ?? accountId;
      return driver === "claudeAgent" ? resolveIdleCompaction(settings, accountId) : undefined;
    }
  }
}

/** The same settings where the value is not one, such as from a newer version. */
export function applyAccountSetting(
  settings: ServerSettings,
  { name, accountId }: AccountSetting,
  value: Json,
): ServerSettings {
  if (name === "accountIdleCompaction") {
    if (!isMode(value)) return settings;
    const instance = settings.providerInstances[accountId] ?? {
      driver:
        accountId as unknown as ServerSettings["providerInstances"][ProviderInstanceId]["driver"],
    };
    const config =
      instance.config !== null && typeof instance.config === "object" ? instance.config : {};
    return {
      ...settings,
      providerInstances: {
        ...settings.providerInstances,
        [accountId]: { ...instance, config: { ...config, idleCompaction: value } },
      },
    };
  }
  if (!isModels(value)) return settings;
  if (name === "accountStarredModels") {
    const saved = settings.favorites ?? [];
    const kept = saved.filter(
      ({ provider, model }) => provider !== accountId || value.includes(model),
    );
    const has = (model: string) =>
      kept.some((favorite) => favorite.provider === accountId && favorite.model === model);
    return {
      ...settings,
      favorites: [
        ...kept,
        ...modelSet(value)
          .filter((model) => !has(model))
          .map((model) => ({ provider: accountId, model })),
      ],
    };
  }
  const models = settings.providerModelPreferences?.[accountId];
  return {
    ...settings,
    providerModelPreferences: {
      ...settings.providerModelPreferences,
      [accountId]: {
        hiddenModels: name === "accountHiddenModels" ? value : (models?.hiddenModels ?? []),
        modelOrder: name === "accountModelOrder" ? value : (models?.modelOrder ?? []),
      },
    },
  };
}

/**
 * Whether a write changed the setting itself. Adding an account is not a choice about it, and
 * neither is removing or resetting one, which takes its saved settings along.
 */
export const changedAccountSetting = (
  before: ServerSettings,
  after: ServerSettings,
  { accountId }: AccountSetting,
): boolean => isSaved(after, accountId) || !isSaved(before, accountId);

/** Where a server keeps it, for an administrator's locks. */
export const accountSettingField = (name: AccountSettingName): keyof ServerSettings =>
  EVERYWHERE_ENTRY_FIELDS[name];
