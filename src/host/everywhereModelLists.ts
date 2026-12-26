import type { EverywhereSettings } from "@t3tools/contracts/everywhereSettings";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerSettings, ServerSettingsPatch } from "@t3tools/contracts/settings";
import { mergeModelOrder } from "@t3tools/client-runtime/state/shared-settings";
import { accountSettingKey, applyAccountSetting, readAccountSetting, type AccountSettingName } from "@t3tools/shared/everywhereAccounts";
import { everywhereKey, keepOwnValues, mergeEverywhere, readDefault, readServerSetting, setEverywhereEntry, valueOnMachine } from "@t3tools/shared/everywhereSettings";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";
import { getProviderModelPreference } from "../shared/modelPreferences.js";

/** Which of an account's lists each change touches; T3 keeps the three apart. */
function changedLists(patch: ServerSettingsPatch): ReadonlyArray<{ readonly name: AccountSettingName; readonly accountId: ProviderInstanceId }> {
  return [
    ...(patch.setModelFavorites ?? []).map(({ provider }) => ({ name: "accountStarredModels" as const, accountId: provider })),
    ...(patch.setModelsHidden ?? []).map(({ provider }) => ({ name: "accountHiddenModels" as const, accountId: provider })),
    ...(patch.setProviderModelOrder ? [{ name: "accountModelOrder" as const, accountId: patch.setProviderModelOrder.provider }] : []),
  ];
}

/**
 * How a change to a machine's model lists is meant where T3 Code keeps them the same on all the user's machines (fork
 * 0.1.17-rev.4). A plain write there becomes that machine's own exception, which later changes everywhere no longer reach.
 * A list travels whole, so `known`, what the user's connected machines have, is brought in first as T3 would sync it:
 * else a machine that missed a change takes that change away from all.
 * `everywhere`: the entries that change the shared lists. `machine`: it has lists of its own, so only it changes.
 * `null`: nothing is shared yet, or the server does not show it to this session.
 */
export function modelListChange(settings: ServerSettings, machineId: string, patch: ServerSettingsPatch, now: number, known: ReadonlyArray<EverywhereSettings> = []):
  { readonly type: "everywhere"; readonly entries: EverywhereSettings } | { readonly type: "machine" } | null {
  const own = settings.everywhere ?? {};
  const latest = keepOwnValues({
    known: own, entries: known.reduce((all, entries) => mergeEverywhere(all, entries, now), own), machineId,
    read: (setting) => readServerSetting(settings, setting), defaultOf: settings.joinedEverywhereNew ? readDefault : undefined,
  });
  const lists = changedLists(patch).map((list) => ({ ...list, setting: accountSettingKey(list.name, list.accountId) }));
  let synced = settings;
  for (const { setting, ...list } of lists) {
    const shared = valueOnMachine(latest, setting, null);
    if (shared === undefined) return null;
    if (latest[everywhereKey(setting, { kind: "machine", id: machineId })]?.value !== undefined) return { type: "machine" };
    synced = applyAccountSetting(synced, list, shared);
  }
  const order = patch.setProviderModelOrder, current = order && getProviderModelPreference(synced.providerModelPreferences ?? {}, order.provider)?.modelOrder;
  const after = applyServerSettingsPatch(synced, order && current ? { ...patch, setProviderModelOrder: { ...order, modelOrder: mergeModelOrder(current, order.modelOrder) } } : patch);
  const entries: Record<string, EverywhereSettings[string]> = {};
  for (const { setting, ...list } of lists) {
    const value = readAccountSetting(after, list);
    if (value === undefined) return null;
    entries[setting] = setEverywhereEntry(latest, setting, { kind: "everywhere" }, value, { now })[setting]!;
  }
  return lists.length ? { type: "everywhere", entries } : null;
}
