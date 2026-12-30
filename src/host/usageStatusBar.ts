import * as vscode from "vscode";
import * as nativeUi from "./nativeUi.js";
import { deadlineStore } from "@t3tools/client-runtime/clock";
import type { HostStateSnapshot } from "../shared/bridge.js";
import { explicitLegacyUsageSeconds, resolveRefreshSettings, type RefreshSettings } from "../shared/refreshSettings.js";
import { UsageRefreshScheduler } from "../shared/usageRefresh.js";
import { accountNames, usageChoices, UsageProviderChoice, type UsageChoiceStorage } from "../shared/usageProviderChoice.js";
import { PICK_USAGE_PROVIDER, TOGGLE_USAGE_CHOICES, usageHoverKey, usageHoverMarkdown } from "../shared/usageHover.js";
import { accountPinMatches, updatedAccountPins, usageAccountName, groupTitle, usageNotices, meterText, nextUsageReset, pooledAccount, resolveAccountsDisplay, resolveMeterWindows, statusMeters, usageGroups, usageRefreshTarget, type StatusMeter } from "../shared/usage.js";

/** Read explicit legacy values separately so its schema default cannot mask the shared default. */
export function readRefreshSettings(): RefreshSettings {
  const config = vscode.workspace.getConfiguration("t3-vscode");
  const legacy = config.inspect<number>("usage.refreshIntervalSeconds");
  return resolveRefreshSettings({
    defaultIntervalMinutes: config.get("refresh.defaultIntervalMinutes"),
    usageIntervalMinutes: config.get("refresh.usageIntervalMinutes"),
    worktreeIntervalMinutes: config.get("refresh.worktreeIntervalMinutes"),
    legacyUsageIntervalSeconds: explicitLegacyUsageSeconds(legacy),
  });
}

export class UsageStatusBar implements vscode.Disposable {
  private readonly items = new Map<number, { readonly item: vscode.StatusBarItem; shown?: string; hoverKey?: string }>();
  private readonly state: () => HostStateSnapshot;
  private readonly busy: () => boolean;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly refresher: UsageRefreshScheduler;
  private nextReset: number | null = null;
  private unsubscribeReset: (() => void) | undefined;
  /** Provider instance a background refresh should target, or undefined to sweep every instance. */
  private target: string | undefined;
  private readonly choice: UsageProviderChoice;
  /** The accounts by the number their row in the list carries. */
  private readonly references: string[] = [];
  /** Whether the hover shows its list. VS Code does not say when a hover closes, so it folds by itself. */
  private choicesOpen: ReturnType<typeof setTimeout> | undefined;
  private readonly themeListener: vscode.Disposable;
  constructor(state: () => HostStateSnapshot, refresh: (instanceId?: string) => Promise<void>, busy: () => boolean = () => false, storage: UsageChoiceStorage = { get: () => undefined, update: async () => {} }) {
    this.choice = new UsageProviderChoice(storage);
    this.state = state;
    this.busy = busy;
    this.themeListener = vscode.window.onDidChangeActiveColorTheme(() => this.update());
    this.timer = setInterval(() => this.update(), 60_000);
    this.refresher = new UsageRefreshScheduler(() => refresh(this.target));
  }
  update(): void {
    const state = this.state();
    const config = vscode.workspace.getConfiguration("t3-vscode");
    this.refresher.configureMinutes(readRefreshSettings().usageIntervalMinutes);
    const instanceId = state.threads.find((thread) => thread.id === state.activeThreadId)?.modelSelection.instanceId ?? state.draft.modelSelection?.instanceId;
    const now = Date.now();
    const meters = state.phase === "ready" ? this.meters(state, config, instanceId, now) : [];
    const windows = resolveMeterWindows(config.get("usage.statusBarWindows"));
    const members = [...new Map(meters.flatMap((meter) => meter.members).map((account) => [account.key, account])).values()];
    const nextReset = nextUsageReset(members, now);
    if (nextReset !== this.nextReset) {
      this.unsubscribeReset?.();
      this.nextReset = nextReset;
      this.unsubscribeReset = deadlineStore(nextReset).subscribe(() => this.update());
    }
    this.target = usageRefreshTarget(members, state.providers, instanceId);
    this.refresher.setDisplayed(meters.length > 0);
    this.refresher.setBusy(this.busy());
    this.refresher.setReady(state.phase === "ready");
    // Items belong to a place, not a provider: another provider changes the text there, and an open hover stays.
    for (const [index, { item }] of this.items) if (index >= meters.length) { item.dispose(); this.items.delete(index); }
    const groups = usageGroups(state, now), picked = this.choice.resolve(groups), choices = usageChoices(groups, picked, (key) => this.reference(key), nativeUi.mask), open = this.choicesOpen !== undefined;
    const chosen = picked?.account && { provider: picked.group.label, name: accountNames(picked.group, nativeUi.mask).get(picked.account.key)! };
    const dark = [vscode.ColorThemeKind.Dark, vscode.ColorThemeKind.HighContrast].includes(vscode.window.activeColorTheme.kind);
    meters.forEach(({ account, group }, index) => {
      const key = group?.key ?? account.key;
      let meter = this.items.get(index);
      if (!meter) {
        meter = { item: vscode.window.createStatusBarItem(`t3-vscode.usage.${index}`, vscode.StatusBarAlignment.Right, 100 - index) };
        this.items.set(index, meter);
      }
      const { item } = meter;
      const siblings = meters.filter((other) => other.account.brand === account.brand);
      const alias = siblings.length > 1 ? ` ${siblings.findIndex((other) => other.account === account) + 1}` : "";
      const text = meterText(account, windows, now);
      const hover = { account, group, now, notices: usageNotices(state, account.driver), dateFormat: state.dateFormat, timeFormat: state.timeFormat,
        dark, chosen, choices, open, pace: state.fork !== undefined };
      const hoverKey = `${nativeUi.broadcastOn()}:${usageHoverKey(hover, nextReset)}`;
      // Broadcast mode masks account emails and amounts in what VS Code draws for the meter.
      const title = chosen ? `${chosen.provider} · ${chosen.name}` : group ? groupTitle(group) : account.label;
      const name = nativeUi.mask(`T3 VSCode · ${title}`);
      const label = nativeUi.mask(`$(t3-vscode-${account.brand})${alias} ${text}`);
      const accessibleLabel = nativeUi.mask(`${title} remaining usage: ${text}. Open Account & Usage.`);
      // Setting any field, even to the same value, makes VS Code close and reopen the hover, which flickers. Never do it for nothing.
      const shown = JSON.stringify([name, label, accessibleLabel, key, hoverKey]);
      if (meter.shown === shown) return;
      const first = meter.shown === undefined;
      meter.shown = shown;
      item.name = name; item.text = label;
      if (meter.hoverKey !== hoverKey) {
        const tooltip = new vscode.MarkdownString(usageHoverMarkdown(hover, nativeUi.mask));
        tooltip.supportHtml = true;
        tooltip.isTrusted = { enabledCommands: ["t3-vscode.configureUsage", "t3-vscode.showUsage", TOGGLE_USAGE_CHOICES, PICK_USAGE_PROVIDER] };
        item.tooltip = tooltip;
        meter.hoverKey = hoverKey;
      }
      item.command = { command: "t3-vscode.showUsage", title: "Usage", arguments: [key] };
      item.accessibilityInformation = { label: accessibleLabel };
      if (first) item.show();
    });
  }
  private reference(key: string): number { const known = this.references.indexOf(key); return known < 0 ? this.references.push(key) - 1 : known; }
  toggleChoices(): void {
    const open = this.choicesOpen === undefined;
    clearTimeout(this.choicesOpen);
    this.choicesOpen = open ? setTimeout(() => this.toggleChoices(), 30_000) : undefined;
    this.update();
  }
  async pickProvider(driver: unknown, account?: unknown): Promise<void> {
    if (driver !== null && typeof driver !== "string" || account !== undefined && this.references[account as number] === undefined) return;
    clearTimeout(this.choicesOpen); this.choicesOpen = undefined;
    await this.choice.save(driver ?? undefined, this.references[account as number]);
    this.update();
  }
  private meters(state: HostStateSnapshot, config: vscode.WorkspaceConfiguration, instanceId: string | undefined, now: number): ReadonlyArray<StatusMeter> {
    const groups = usageGroups(state, now), chosen = this.choice.resolve(groups);
    if (chosen?.account) return [{ account: chosen.account, members: [chosen.account] }];
    return statusMeters(groups, {
      display: resolveAccountsDisplay(config.get("usage.statusBarAccounts")),
      followActive: config.get<boolean>("usage.followActiveConversation", true),
      pinnedAccounts: config.get<ReadonlyArray<string>>("usage.pinnedAccounts", []),
      pinnedProviders: config.get<ReadonlyArray<string>>("usage.pinnedProviders", []),
    }, instanceId, chosen?.group, now);
  }
  async configure(): Promise<void> {
    const groups = usageGroups(this.state());
    const config = vscode.workspace.getConfiguration("t3-vscode");
    const current = resolveAccountsDisplay(config.get("usage.statusBarAccounts"));
    const mode = await nativeUi.showQuickPick([
      { label: "$(layers) Pooled", description: "One meter per provider: average remaining, soonest reset", value: "pooled" as const },
      { label: "$(list-flat) Per account", description: "One meter for each account you choose", value: "perAccount" as const },
    ].map((item) => ({ ...item, ...(item.value === current ? { detail: "Current" } : {}) })), { title: "T3 VSCode: Configure Status Meters (1/2)", placeHolder: "How should providers with several accounts appear in the status bar?" });
    if (!mode) return;
    const pinnedAccounts = new Set(config.get<ReadonlyArray<string>>("usage.pinnedAccounts", []));
    const pinnedProviders = new Set(config.get<ReadonlyArray<string>>("usage.pinnedProviders", []));
    const windows = resolveMeterWindows(config.get("usage.statusBarWindows"));
    type Choice = vscode.QuickPickItem & { readonly key?: string; readonly kind?: vscode.QuickPickItemKind; readonly group?: "show" | "window" };
    const separator = (label: string): Choice => ({ label, kind: vscode.QuickPickItemKind.Separator });
    const targets: Choice[] = mode.value === "pooled"
      ? groups.map((group) => ({ label: `$(t3-vscode-${group.brand}) ${group.label}`, description: groupTitle(group), detail: `Remaining: ${meterText(pooledAccount(group), windows)}`,
        picked: pinnedProviders.has(group.driver) || group.accounts.some((account) => [...pinnedAccounts].some((pin) => accountPinMatches(account, pin))), key: group.driver, group: "show" }))
      : groups.flatMap((group) => group.accounts.map((account) => ({ label: `$(t3-vscode-${account.brand}) ${usageAccountName(account)}`, description: account.plan || account.sourceLabel || account.driver,
        detail: `Remaining: ${meterText(account, windows)}`, picked: [...pinnedAccounts].some((pin) => accountPinMatches(account, pin)), key: account.key, group: "show" as const })));
    const windowChoices: Choice[] = ([["session", "Session"], ["week", "Week"], ["modelWeeks", "Model weeks (Fable, Opus…)"], ["month", "Month"]] as const)
      .map(([key, label]) => ({ label, picked: windows.includes(key), key, group: "window" }));
    const selected = await nativeUi.showQuickPick<Choice>([
      separator("Show"), { label: "$(arrow-swap) Follow the active conversation", description: "Use the provider of the focused chat", picked: config.get<boolean>("usage.followActiveConversation", true), key: "follow" },
      ...targets, separator("Windows"), ...windowChoices,
    ], { canPickMany: true, title: "T3 VSCode: Configure Status Meters (2/2)", placeHolder: mode.value === "pooled" ? "Pin providers and choose windows" : "Pin accounts and choose windows", matchOnDescription: true });
    if (!selected) return;
    if (!selected.some((item) => item.group === "window")) { void nativeUi.showWarningMessage("Choose at least one usage window for the status bar."); return; }
    const shown = selected.filter((item) => item.group === "show").map((item) => item.key!);
    await config.update("usage.statusBarAccounts", mode.value, vscode.ConfigurationTarget.Global);
    await config.update("usage.followActiveConversation", selected.some((item) => item.key === "follow"), vscode.ConfigurationTarget.Global);
    if (mode.value === "pooled") {
      await config.update("usage.pinnedProviders", shown, vscode.ConfigurationTarget.Global);
      // Unpinning a provider must also release the accounts that pinned it before pooling.
      await config.update("usage.pinnedAccounts", [...pinnedAccounts].filter((key) => !groups.some((group) => !shown.includes(group.driver) && group.accounts.some((account) => accountPinMatches(account, key)))), vscode.ConfigurationTarget.Global);
    } else await config.update("usage.pinnedAccounts", updatedAccountPins([...pinnedAccounts], groups.flatMap((group) => group.accounts), shown), vscode.ConfigurationTarget.Global);
    await config.update("usage.statusBarWindows", selected.filter((item) => item.group === "window").map((item) => item.key!), vscode.ConfigurationTarget.Global);
    await this.choice.save(undefined);
    this.update();
  }
  dispose(): void { clearInterval(this.timer); clearTimeout(this.choicesOpen); this.themeListener.dispose(); this.unsubscribeReset?.(); this.refresher.dispose(); for (const { item } of this.items.values()) item.dispose(); this.items.clear(); }
}
