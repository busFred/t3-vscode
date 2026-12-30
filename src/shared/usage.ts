import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import { collectLimitAccounts, collectLimitPools, paceRemainingPercent, remainingPercent, type LimitAccount, type LimitPoolWindow, type LimitPresentations } from "@t3tools/shared/usageLimits";
import { collectLimitNotices } from "@t3tools/shared/usageLimitsCopy";
import type { HostStateSnapshot } from "./bridge.js";

export type ProviderBrand = "codex" | "claude" | "kimi" | "other";
export function providerBrand(driver: string, name = ""): ProviderBrand {
  const label = `${driver} ${name}`.toLowerCase();
  return /codex|openai/.test(label) ? "codex" : /claude|anthropic/.test(label) ? "claude" : /kimi/.test(label) ? "kimi" : "other";
}
export interface UsageAccount extends LimitAccount {
  readonly instanceIds: ReadonlyArray<string>;
  readonly legacyKey?: string | undefined;
  readonly workspaceId?: string | undefined;
  readonly label: string;
  readonly brand: ProviderBrand;
  /** The name the user gave it in T3 Code (fork features). */
  readonly ownName?: string | undefined;
}
/** The machine whose accounts `state.providers` lists: the open conversation's, or the one a new conversation will run on. */
function usageMachine(state: HostStateSnapshot): { readonly environmentId: string; readonly label: string } | undefined {
  const chosen = state.activeThreadId ? undefined : state.draft?.environmentId;
  const remote = state.activeThreadId ? state.remoteSession
    : chosen ? { environmentId: chosen, label: state.environments?.rows.find((row) => row.environmentId === chosen)?.label ?? chosen } : undefined;
  return state.environment && (remote ?? state.environment);
}
export function limitPresentations(state: HostStateSnapshot): LimitPresentations {
  const { environment: here, providers, usageLimitSources } = state, machine = usageMachine(state);
  if (!here || !machine) return new Map();
  const of = ({ environmentId, label }: typeof machine, serverConfig: Pick<HostStateSnapshot, "providers"> & { readonly usageLimitSources?: HostStateSnapshot["usageLimitSources"] | undefined }) =>
    [environmentId as EnvironmentId, { entry: { target: { label } }, serverConfig }] as const;
  // The usage hubs are always this computer's.
  return machine.environmentId === here.environmentId ? new Map([of(here, { providers, usageLimitSources })])
    : new Map([of(machine, { providers }), of(here, { providers: [], usageLimitSources })]);
}
const identity = (driver: string, email: string | undefined, fingerprint: string | undefined, fallback: string) =>
  email?.trim() ? `${driver}:email:${email.trim().toLowerCase()}` : fingerprint ? `${driver}:credential:${fingerprint}` : fallback;
const providerKey = (provider: ServerProvider, environmentId: string) => {
  const base = identity(provider.driver, provider.auth?.email, provider.usageLimits?.credentialFingerprint, `${environmentId}:${provider.instanceId}`);
  return provider.auth?.workspaceId ? `${base}:${provider.auth.workspaceId}` : base;
};
export const usageAccountName = (account: Pick<UsageAccount, "workspaceId" | "email" | "label" | "ownName">) => account.ownName ?? (account.workspaceId && account.email ? `${account.email} · ${account.workspaceId}` : account.email || account.label);
/** A legacy pin intentionally matches every workspace for the same account. */
export const accountPinMatches = (account: UsageAccount, pin: string) => account.key === pin || account.legacyKey === pin;
/** Keep unseen pins; replace visible legacy pins with the selected workspace keys. */
export function updatedAccountPins(pins: ReadonlyArray<string>, accounts: ReadonlyArray<UsageAccount>, selected: ReadonlyArray<string>): string[] {
  return [...new Set([...pins.filter((pin) => {
    const matches = accounts.filter((account) => accountPinMatches(account, pin));
    return !matches.length || (matches.some((account) => account.legacyKey === pin) && matches.every((account) => selected.includes(account.key)));
  }), ...selected])];
}

/** Keep accounts separate, deduplicate shared credentials, and retain unavailable providers as “—”. */
export function usageAccounts(state: HostStateSnapshot): ReadonlyArray<UsageAccount> {
  const machine = usageMachine(state);
  if (!machine) return [];
  const { environmentId } = machine, names = state.fork?.accountNames;
  const accounts = new Map<string, UsageAccount>();
  const reports = [...state.providers.filter((provider) => provider.enabled).map((provider) => ({ driver: provider.driver, email: provider.auth?.email, workspaceId: provider.auth?.workspaceId, fingerprint: provider.usageLimits?.credentialFingerprint })),
    ...(state.usageLimitSources ?? []).flatMap((source) => source.accounts.map((account) => ({ driver: account.driver, email: account.email, workspaceId: account.workspaceId, fingerprint: account.usageLimits.credentialFingerprint })))];
  const resolvedProviderKey = (provider: ServerProvider) => {
    const key = providerKey(provider, environmentId);
    if (provider.auth?.workspaceId) return key;
    const known = new Set(reports.filter((report) => identity(report.driver, report.email, report.fingerprint, "") === key && report.workspaceId).map((report) => report.workspaceId!));
    return known.size === 1 ? `${key}:${[...known][0]}` : key;
  };
  for (const account of collectLimitAccounts(limitPresentations(state), names)) {
    const base = identity(account.driver, account.email, account.limits.credentialFingerprint, account.key);
    const native = state.providers.find((provider) => `${environmentId}:${provider.instanceId}` === account.key);
    const source = (state.usageLimitSources ?? []).flatMap((source) => source.accounts.map((entry) => ({ key: `${source.id}:${entry.id}${entry.workspaceId ? `:${entry.workspaceId}` : ""}`, entry }))).find((entry) => entry.key === account.key)?.entry;
    const reportWorkspace = native?.auth?.workspaceId ?? source?.workspaceId;
    const known = new Set(reports.filter((report) => identity(report.driver, report.email, report.fingerprint, "") === base && report.workspaceId).map((report) => report.workspaceId!));
    const workspaceId = reportWorkspace ?? (known.size === 1 ? [...known][0] : undefined);
    const key = workspaceId ? `${base}:${workspaceId}` : base;
    const providers = state.providers.filter((provider) => resolvedProviderKey(provider) === key);
    accounts.set(key, { ...account, key, workspaceId, legacyKey: workspaceId ? base : undefined, instanceIds: providers.map((provider) => provider.instanceId),
      label: `${account.displayName || account.email || account.sourceLabel || account.driver}${workspaceId ? ` · ${workspaceId}` : ""}`,
      brand: providerBrand(account.driver, account.displayName ?? ""), ...(names && account.isNamed && account.displayName ? { ownName: account.displayName } : {}) });
  }
  for (const provider of state.providers.filter((provider) => provider.enabled && provider.installed)) {
    const key = resolvedProviderKey(provider);
    if (accounts.has(key)) continue;
    const workspaceId = provider.auth?.workspaceId;
    accounts.set(key, { key, workspaceId, legacyKey: workspaceId ? identity(provider.driver, provider.auth?.email, provider.usageLimits?.credentialFingerprint, `${environmentId}:${provider.instanceId}`) : undefined, driver: provider.driver, displayName: provider.displayName || null, email: provider.auth?.email,
      plan: provider.auth?.label, accentColor: provider.accentColor, sourceLabel: null, redeem: null,
      environments: [{ environmentId: environmentId as EnvironmentId, label: machine.label }],
      limits: provider.usageLimits ?? { checkedAt: provider.checkedAt, windows: [] },
      instanceIds: state.providers.filter((candidate) => resolvedProviderKey(candidate) === key).map((candidate) => candidate.instanceId),
      label: `${provider.displayName || provider.instanceId}${workspaceId ? ` · ${workspaceId}` : ""}`, brand: providerBrand(provider.driver, provider.displayName) });
  }
  return [...accounts.values()];
}
type UsageWindow = LimitAccount["limits"]["windows"][number];
type WaitingWindow = Pick<UsageWindow, "id" | "kind" | "label"> & { readonly usedPercent: null; readonly resetsAt?: undefined };
type MeterWindowValue = (UsageWindow | WaitingWindow) & { readonly resetAccountKey?: string | undefined; /** Several accounts: the mean of their even paces. */ readonly pooledPace?: number | null };
export type UsageMeterAccount = Omit<UsageAccount, "limits"> & {
  readonly limits: Omit<UsageAccount["limits"], "windows"> & { readonly windows: ReadonlyArray<MeterWindowValue> };
};
export interface MeterRow { readonly window: MeterWindowValue | null; readonly label: string; readonly short: string; readonly primary: boolean }
export const WAITING_TO_REFRESH = "Waiting to refresh";

const resetTime = (window: Pick<UsageWindow, "resetsAt">) => Date.parse(window.resetsAt ?? "");
const expired = (window: Pick<UsageWindow, "resetsAt">, now: number) => resetTime(window) <= now;
export function nextUsageReset(accounts: ReadonlyArray<UsageAccount>, now: number): number | null {
  let next = Infinity;
  for (const account of accounts) for (const window of account.limits.windows) {
    const at = resetTime(window);
    if (at > now && at < next) next = at;
  }
  return Number.isFinite(next) ? next : null;
}
const waitingWindow = ({ id, kind, label }: Pick<UsageWindow, "id" | "kind" | "label">): WaitingWindow => ({ id, kind, label, usedPercent: null });
const primaryRows = [{ kind: "session", label: "Session", short: "S" }, { kind: "weekly", label: "Week", short: "W" }, { kind: "monthly", label: "Month", short: "M" }] as const;
// Providers name the general weekly allowance differently; anything else weekly is a model-specific quota (e.g. Claude Opus or Fable).
const generalWeekly = (window: Pick<UsageWindow, "id" | "label">) => /^(weekly|seven_day|primary|secondary)$/i.test(window.id) || /^(weekly|week)$/i.test(window.label);
const rank = (window: Pick<UsageWindow, "id" | "kind" | "label">) => window.kind === "session" ? 0 : window.kind === "weekly" ? (generalWeekly(window) ? 1 : 2) : window.kind === "monthly" ? 3 : 4;
/**
 * Rows shortest to longest: session, week, model-specific weeks, month, then anything else.
 * A specialised model quota (e.g. Claude Opus) never replaces the general quota of its kind.
 * Only reported windows are listed; when none are, the three standard rows remain as “not reported” placeholders.
 */
export function accountWindows(account: UsageMeterAccount, now = Date.now()): ReadonlyArray<MeterRow> {
  const reported = account.limits.unavailable ? [] : account.limits.windows.map((window, index) => ({ window, index })).sort((left, right) => rank(left.window) - rank(right.window) || left.index - right.index);
  if (!reported.length) return primaryRows.map((row) => ({ window: null, label: row.label, short: row.short, primary: true }));
  const seen = new Set<string>();
  // An account reporting only model-specific weeks still needs a general Week, so the first one stands in for it.
  const standIn = reported.some(({ window }) => window.kind === "weekly" && generalWeekly(window)) ? undefined : reported.find(({ window }) => window.kind === "weekly")?.window;
  return reported.map(({ window }) => {
    const row = primaryRows.find((candidate) => candidate.kind === window.kind);
    const primary = row !== undefined && (window.kind !== "weekly" || generalWeekly(window) || window === standIn) && !seen.has(row.kind);
    if (primary) seen.add(row.kind);
    return { window: expired(window, now) ? waitingWindow(window) : window, label: primary ? row.label : window.label, short: primary ? row.short : window.label, primary };
  });
}
/** Windows a status meter may show; model weeks are the specialised weekly quotas such as Claude Fable. */
export type MeterWindow = "session" | "week" | "modelWeeks" | "month";
export const DEFAULT_METER_WINDOWS: ReadonlyArray<MeterWindow> = ["session", "week", "month"];
const meterWindow = (row: MeterRow): MeterWindow | undefined => !row.window ? undefined : !row.primary ? (row.window.kind === "weekly" ? "modelWeeks" : undefined)
  : row.window.kind === "session" ? "session" : row.window.kind === "weekly" ? "week" : row.window.kind === "monthly" ? "month" : undefined;
export function resolveMeterWindows(value: unknown): ReadonlyArray<MeterWindow> {
  if (!Array.isArray(value)) return DEFAULT_METER_WINDOWS;
  return (["session", "week", "modelWeeks", "month"] as const).filter((window) => value.includes(window));
}
export function meterText(account: UsageMeterAccount, windows: ReadonlyArray<MeterWindow> = DEFAULT_METER_WINDOWS, now = Date.now()): string {
  // Windows no meter can show (kind "other") leave the account as unavailable rather than deselected.
  const all = accountWindows(account, now).filter((row) => meterWindow(row) !== undefined);
  if (!all.length) return "Usage unavailable";
  const reported = all.filter((row) => windows.includes(meterWindow(row)!));
  if (!reported.length) return "No selected window";
  if (reported.every(row => row.window?.usedPercent === null)) return WAITING_TO_REFRESH;
  return reported.map(row => {
    const window = row.window!;
    const value = window.usedPercent === null ? WAITING_TO_REFRESH : `${remainingPercent(window)}%`;
    return `${reported.length === 1 ? row.label : row.short} ${value}`;
  }).join(" · ");
}
export interface MeterPreferences { readonly followActive: boolean; readonly pinnedAccounts: ReadonlyArray<string> }
export function selectedUsageAccounts(accounts: ReadonlyArray<UsageAccount>, preferences: MeterPreferences, instanceId?: string): ReadonlyArray<UsageAccount> {
  const active = preferences.followActive ? accounts.find((account) => account.instanceIds.includes(instanceId ?? "")) : undefined;
  return [...new Set([...(active ? [active] : []), ...preferences.pinnedAccounts.flatMap((pin) => accounts.filter((account) => accountPinMatches(account, pin)))])];
}

/**
 * Provider instance a background usage refresh should target, or `undefined` to refresh every instance.
 *
 * A targeted refresh only updates the instance it names, so it is safe only while a single meter is displayed.
 * With several meters shown, pinned accounts for other providers would otherwise never advance, so sweep instead.
 */
export function usageRefreshTarget(selected: ReadonlyArray<UsageAccount>, providers: ReadonlyArray<ServerProvider>, instanceId?: string): string | undefined {
  if (selected.length !== 1) return undefined;
  const account = selected[0]!;
  if (instanceId && account.instanceIds.includes(instanceId)) return instanceId;
  // A disabled or uninstalled instance never reports a fresh read, which would leave the meter pinned to an older one.
  const live = account.instanceIds.find((id) => providers.some((provider) => provider.instanceId === id && provider.enabled && provider.installed));
  return live ?? account.instanceIds[0];
}

/** How several accounts of one provider are shown: one averaged meter, or one bar per account. */
export type AccountsDisplay = "pooled" | "perAccount";
export const resolveAccountsDisplay = (value: unknown): AccountsDisplay => value === "perAccount" ? "perAccount" : "pooled";

/**
 * A harness that can never report subscription limits (API key) is “unavailable”, not failing.
 * Codex answers an API-key read with JSON-RPC -32600 on servers that predate its `unsupported` marking.
 */
export function apiKeyProvider(provider: ServerProvider): boolean {
  const message = provider.usageLimits?.unavailable?.reason === "probeFailed" ? provider.usageLimits.unavailable.message ?? "" : "";
  // Heuristic: only a Codex harness without a signed-in ChatGPT address, so a real invalid request still shows.
  const codexWithoutAccount = provider.driver === "codex" && !provider.auth?.email && /-32600\b/.test(message);
  return provider.auth?.type === "apiKey" || /\bapi key\b/i.test(provider.auth?.label ?? "") || codexWithoutAccount;
}

/** Hub failures and real probe failures for the panel; API-key harnesses stay silent. */
export function usageNotices(state: HostStateSnapshot, driver?: string): ReadonlyArray<string> {
  const providers = state.providers.filter((provider) => !apiKeyProvider(provider) && (driver === undefined || provider.driver === driver));
  return collectLimitNotices(limitPresentations({ ...state, providers }));
}

export interface UsageGroup {
  readonly key: string;
  readonly driver: string;
  readonly brand: ProviderBrand;
  readonly label: string;
  /** Accounts with reported windows, soonest session reset first; every per-account row keeps this order. */
  readonly reporting: ReadonlyArray<UsageAccount>;
  /** Every account, including API-key harnesses that report nothing. */
  readonly accounts: ReadonlyArray<UsageAccount>;
  /** `Claude Subscription ×3`, or the harness's own label when nothing reports. */
  readonly plan: string | undefined;
  /** Where the reporting accounts come from, such as a hub machine: `CLI Proxy`. */
  readonly source: string | undefined;
}
const BRAND_LABELS: Partial<Record<ProviderBrand, string>> = { claude: "Claude", codex: "Codex", kimi: "Kimi" };
const reports = (account: UsageAccount) => !account.limits.unavailable && account.limits.windows.length > 0;
export const groupKey = (driver: string) => `group:${driver}`;

/** One entry per provider: its native harness and every hub account, merged by T3's own account identity. */
export function usageGroups(state: HostStateSnapshot, now = Date.now()): ReadonlyArray<UsageGroup> {
  const byDriver = new Map<string, UsageAccount[]>();
  for (const account of usageAccounts(state)) byDriver.set(account.driver, [...byDriver.get(account.driver) ?? [], account]);
  return [...byDriver].map(([driver, accounts]) => {
    const reporting = (collectLimitPools(accounts.filter(reports), now)[0]?.accounts ?? []) as ReadonlyArray<UsageAccount>;
    const plans = [...new Set(reporting.flatMap((account) => account.plan ? [account.plan] : []))];
    const sources = [...new Set(reporting.flatMap((account) => account.sourceLabel ? [account.sourceLabel] : []))];
    const plan = reporting.length
      ? (plans.length === 1 && reporting.length > 1 ? `${plans[0]} ×${reporting.length}` : plans.join(", ")) || undefined
      : accounts.find((account) => account.plan)?.plan;
    const source = sources.join(", ") || undefined;
    const brand = accounts[0]!.brand;
    return { key: groupKey(driver), driver, brand, label: BRAND_LABELS[brand] ?? accounts[0]!.label, reporting, accounts, plan, source };
  });
}
export const groupOf = (groups: ReadonlyArray<UsageGroup>, key: string | undefined) =>
  key ? groups.find((group) => group.key === key || group.accounts.some((account) => account.key === key)) : undefined;

/** `Claude · (3)`, `Claude · me@example.com`, or just `Claude` when nothing reports. */
export function groupTitle(group: UsageGroup): string {
  if (group.reporting.length > 1) return `${group.label} · (${group.reporting.length})`;
  const only = group.reporting[0];
  return only ? `${group.label} · ${only.ownName ?? (only.email || only.label)}` : group.label;
}

/** The general 7-day window is used up: the account is locked out until it resets, whatever its other windows say. */
const weeklyExhausted = (account: UsageAccount, now: number) => account.limits.windows.some(window =>
  window.kind === "weekly" && generalWeekly(window) && window.usedPercent >= 100 && !expired(window, now));
/**
 * The windows to pool across the group. An account whose general weekly window is exhausted cannot be used until
 * that resets, so its other windows (session, model-specific weeks, month) are left out; its weekly window still counts.
 * A window that only exhausted accounts report keeps all of them, so no meter disappears.
 */
function pooledWindows(group: UsageGroup, now: number): ReadonlyArray<LimitPoolWindow> {
  const [all] = collectLimitPools(group.reporting, now);
  const lockedOut = new Set(group.reporting.filter(account => weeklyExhausted(account, now)).map(account => account.key));
  if (!all || !lockedOut.size) return all?.windows ?? [];
  const usable = group.reporting.map((account) => lockedOut.has(account.key)
    ? { ...account, limits: { ...account.limits, windows: account.limits.windows.filter((window) => window.kind === "weekly" && generalWeekly(window)) } } : account);
  const [filtered] = collectLimitPools(usable, now);
  return all.windows.map((window) => {
    const usableWindow = filtered?.windows.find((candidate) => candidate.kind === window.kind && candidate.id === window.id);
    if (usableWindow?.usedPercent == null) return window;
    // A model-specific week (Fable, ...) is averaged over the usable accounts, but it is next usable again when the
    // locked-out accounts' same window resets, so that earliest reset is the one shown.
    const returning = window.kind === "weekly" && !generalWeekly(window) ? window.resets.find((reset) => lockedOut.has(reset.member.account.key)) : undefined;
    return returning ? { ...usableWindow, resets: [returning, ...usableWindow.resets] } : usableWindow;
  });
}

/**
 * The group as one account: each window's average share used across the reporting accounts, resetting when
 * the soonest of them does. A single reporting account is returned as is; none leaves the harness placeholder.
 */
export interface StatusMeterSettings extends MeterPreferences { readonly display: AccountsDisplay; readonly pinnedProviders: ReadonlyArray<string> }
export interface StatusMeter { readonly account: UsageMeterAccount; readonly group?: UsageGroup; readonly members: ReadonlyArray<UsageAccount> }
/**
 * Pooled: one meter per provider, for the active conversation's provider and every pinned one.
 * Per account: one meter per chosen account, as before pooling existed.
 * A provider chosen from the hover limits the meters to that provider and stands in for the active
 * conversation's; the display mode and pinned accounts still apply within it.
 */
export function statusMeters(groups: ReadonlyArray<UsageGroup>, settings: StatusMeterSettings, instanceId: string | undefined, chosen: UsageGroup | undefined, now = Date.now()): ReadonlyArray<StatusMeter> {
  const pooled = (group: UsageGroup): StatusMeter => ({ account: pooledAccount(group, now), group, members: group.accounts });
  if (chosen && settings.display === "pooled") return [pooled(chosen)];
  if (chosen) {
    const fallback = chosen.reporting[0] ?? chosen.accounts[0]!;
    const active = chosen.accounts.some((account) => account.instanceIds.includes(instanceId ?? "")) ? instanceId : fallback.instanceIds[0];
    const selected = selectedUsageAccounts(chosen.accounts, settings, active);
    return (selected.length ? selected : [fallback]).map((account) => ({ account, members: [account] }));
  }
  if (settings.display === "perAccount") {
    return selectedUsageAccounts(groups.flatMap((group) => group.accounts), settings, instanceId).map((account) => ({ account, members: [account] }));
  }
  const active = settings.followActive ? groups.find((group) => group.accounts.some((account) => account.instanceIds.includes(instanceId ?? ""))) : undefined;
  // Accounts pinned before pooling still pin their provider.
  const pinned = groups.filter((group) => settings.pinnedProviders.includes(group.driver) || group.accounts.some((account) => settings.pinnedAccounts.some((pin) => accountPinMatches(account, pin))));
  return [...new Set([...(active ? [active] : []), ...pinned])].map(pooled);
}

export function pooledAccount(group: UsageGroup, now = Date.now()): UsageMeterAccount {
  if (group.reporting.length <= 1) return group.reporting[0] ?? group.accounts[0]!;
  const checkedAt = group.reporting.map((account) => account.limits.checkedAt).sort().at(-1)!;
  const windows = pooledWindows(group, now).map((window): MeterWindowValue => {
    if (window.usedPercent === null) return waitingWindow(window);
    const next = window.resets[0]?.member;
    return {
      ...(next?.window ?? window.members[0]!.window),
      id: window.id, kind: window.kind, label: window.label, usedPercent: window.usedPercent,
      resetAccountKey: next?.account.key, pooledPace: window.paceRemainingPercent,
    };
  });
  return { ...group.reporting[0]!, key: group.key, label: group.label, email: undefined, plan: group.plan, sourceLabel: null,
    instanceIds: group.accounts.flatMap((account) => account.instanceIds), limits: { checkedAt, windows } };
}
/** What would be left at an even pace, for the mark on its bar; null when unknown, or for a limit just begun and still unused. */
export function evenPace(window: MeterWindowValue | null | undefined, now: number): number | null {
  if (!window || window.usedPercent === null) return null;
  const pace = window.pooledPace !== undefined ? window.pooledPace : paceRemainingPercent(window as UsageWindow, now);
  return pace === 100 && window.usedPercent <= 0 ? null : pace;
}
/** The reporting account whose window resets first, to name it on hover. */
export function soonestReset(group: UsageGroup, window: MeterWindowValue): UsageAccount | undefined {
  return group.reporting.find(account => account.key === window.resetAccountKey);
}

export interface AccountRow extends MeterRow { readonly columns: ReadonlyArray<{ readonly account: UsageAccount; readonly window: MeterWindowValue | null }> }
/** Per-account rows: the pooled row order, one slot per reporting account in the group's fixed order. */
export function perAccountRows(group: UsageGroup, now = Date.now()): ReadonlyArray<AccountRow> {
  const [all] = collectLimitPools(group.reporting, now);
  return accountWindows(pooledAccount(group, now), now).map((row) => {
    const window = row.window;
    const pool = window && all?.windows.find(candidate => candidate.kind === window.kind && candidate.id === window.id);
    const columns = group.reporting.map(account => {
      const column = pool?.columns.find(candidate => candidate.account.key === account.key);
      if (window && column && "expired" in column && column.expired) return { account, window: waitingWindow(window) };
      // Use pooled membership for matching IDs, and the original value for per-account bars.
      const report = column?.window;
      const original = report && account.limits.windows.find(candidate => candidate.kind === report.kind && candidate.id === report.id);
      return { account, window: original ?? null };
    });
    return { ...row, columns };
  });
}
