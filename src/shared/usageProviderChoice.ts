import { accountPinMatches, type UsageAccount, type UsageGroup } from "./usage.js";
import type { UsageHoverChoice } from "./usageHover.js";

const PROVIDER = "usage.selectedProvider", ACCOUNT = "usage.selectedAccount";
export interface UsageChoiceStorage {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): PromiseLike<void>;
}
/** A provider, or one account of it. */
export interface UsageChoice { readonly group: UsageGroup; readonly account?: UsageAccount | undefined }
export class UsageProviderChoice {
  private readonly storage: UsageChoiceStorage;
  constructor(storage: UsageChoiceStorage) { this.storage = storage; }
  /** Nothing while what was chosen does not report. It stays chosen, so it comes back with its reports, or with its machine. */
  resolve(groups: ReadonlyArray<UsageGroup>): UsageChoice | undefined {
    const driver = this.storage.get<string>(PROVIDER), chosen = this.storage.get<{ readonly driver: string; readonly key: string }>(ACCOUNT);
    const group = groups.find((group) => group.driver === driver && group.reporting.length > 0);
    if (!group || chosen?.driver !== driver) return group && { group };
    // A workspace can become known after the choice; with several of them it says no longer which one was meant.
    const named = group.reporting.filter((account) => accountPinMatches(account, chosen!.key));
    const account = named.find(({ key }) => key === chosen!.key) ?? (named.length === 1 ? named[0] : undefined);
    return account && { group, account };
  }
  async save(driver: string | undefined, account?: string): Promise<void> {
    await this.storage.update(PROVIDER, driver);
    await this.storage.update(ACCOUNT, driver && account ? { driver, key: account } : undefined);
  }
}

/**
 * What the accounts of a provider are called, as in T3 Code: the name the user gave, else the address. Those that look the same, as all
 * addresses do in broadcast mode, get their plan as well, or a number that stays with the account when their order changes.
 */
export function accountNames(group: UsageGroup, mask: (value: string) => string = (value) => value): ReadonlyMap<string, string> {
  const name = (account: UsageAccount) => mask(account.ownName ?? (account.email || account.displayName || group.label));
  return new Map(group.reporting.map((account) => {
    const own = name(account), same = group.reporting.filter((other) => name(other) === own);
    if (same.length === 1) return [account.key, own];
    const plans = new Set(same.map(({ plan }) => plan).filter(Boolean));
    return [account.key, `${own} · ${plans.size === same.length ? mask(account.plan!) : same.map(({ key }) => key).sort().indexOf(account.key) + 1}`];
  }));
}

/**
 * The rows of the list: each provider, below it its accounts when there are several or one is chosen, in the order of their bars, and Automatic. `reference`
 * stands for an account in the row's link, which would otherwise carry its address.
 */
export function usageChoices(all: ReadonlyArray<UsageGroup>, chosen: UsageChoice | undefined, reference: (key: string) => number, mask?: (value: string) => string): ReadonlyArray<UsageHoverChoice> {
  const groups = all.filter((group) => group.reporting.length > 0);
  // With something chosen the list stays, however little reports: Automatic is in it.
  if (!chosen && groups.length < 2 && (groups[0]?.reporting.length ?? 0) < 2) return [];
  return [...groups.flatMap((group): UsageHoverChoice[] => {
    const { driver, brand, label, reporting } = group, names = accountNames(group, mask), current = driver === chosen?.group.driver;
    return [{ driver, brand, label: `${label} · ${reporting.length} ${reporting.length === 1 ? "account" : "accounts"}`, current: current && !chosen?.account },
      ...(reporting.length > 1 || current && chosen?.account ? reporting.map(({ key }) => ({ driver, account: reference(key), label: names.get(key)!, current: current && chosen?.account?.key === key })) : [])];
  }), { driver: null, label: "Automatic", current: !chosen }];
}
