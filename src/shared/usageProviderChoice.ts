import type { UsageGroup } from "./usage.js";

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
