import type { EverywhereSettings, ProviderInstanceId, ServerSettings, ServerSettingsPatch } from "@t3tools/contracts";
import { accountSettingKey, readAccountSetting, type AccountSettingName } from "@t3tools/shared/everywhereAccounts";
import { everywhereKey, setEverywhereEntry, valueOnMachine } from "@t3tools/shared/everywhereSettings";
import { applyServerSettingsPatch } from "@t3tools/shared/serverSettings";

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
 * `everywhere`: the entries that change the shared lists. `machine`: it has lists of its own, so only it changes.
 * `null`: nothing is shared yet, or the server does not show it to this session.
 */
export function modelListChange(settings: ServerSettings, machineId: string, patch: ServerSettingsPatch, now: number):
  { readonly type: "everywhere"; readonly entries: EverywhereSettings } | { readonly type: "machine" } | null {
  const known = settings.everywhere ?? {};
  const after = applyServerSettingsPatch(settings, patch);
  const entries: Record<string, EverywhereSettings[string]> = {};
  for (const list of changedLists(patch)) {
    const setting = accountSettingKey(list.name, list.accountId);
    if (valueOnMachine(known, setting, null) === undefined) return null;
    if (known[everywhereKey(setting, { kind: "machine", id: machineId })]?.value !== undefined) return { type: "machine" };
    const value = readAccountSetting(after, list);
    if (value === undefined) return null;
    entries[setting] = setEverywhereEntry(known, setting, { kind: "everywhere" }, value, { now })[setting]!;
  }
  return Object.keys(entries).length ? { type: "everywhere", entries } : null;
}
