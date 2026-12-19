import { accountWindows, pooledAccount, type UsageGroup } from "./usage.js";

const KEY = "usage.selectedProvider";
export interface UsageChoiceStorage {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): PromiseLike<void>;
}
export class UsageProviderChoice {
  private readonly storage: UsageChoiceStorage;
  constructor(storage: UsageChoiceStorage) { this.storage = storage; }
  resolve(groups: ReadonlyArray<UsageGroup>): UsageGroup | undefined {
    const selected = this.storage.get<string>(KEY);
    return groups.find((group) => group.driver === selected && group.reporting.length > 0);
  }
  async save(driver: string | undefined): Promise<void> { await this.storage.update(KEY, driver); }
}
export function tightestRemaining(group: UsageGroup, now = Date.now()): number | undefined {
  const values = accountWindows(pooledAccount(group, now), now).flatMap(({ window }) => window?.usedPercent == null ? [] : [Math.round(100 - Math.max(0, Math.min(100, window.usedPercent)))]);
  return values.length ? Math.min(...values) : undefined;
}
