import { formatDate, timeFormatOptions, type DateFormat, type TimeFormat } from "./timeFormat.js";
import { accountWindows, perAccountRows, soonestReset, usageAccountName, WAITING_TO_REFRESH, type UsageMeterAccount, type UsageGroup } from "./usage.js";

const escape = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]()#+.!|:<>~&]/g, "\\$&");

interface UsageHoverInput {
  readonly account: UsageMeterAccount;
  readonly group: UsageGroup | undefined;
  readonly notices: ReadonlyArray<string>;
  readonly dateFormat?: DateFormat | undefined;
  readonly timeFormat?: TimeFormat | undefined;
  readonly now?: number;
}
export function usageHoverKey({ account, group, notices, dateFormat, timeFormat }: UsageHoverInput, nextReset: number | null): string {
  // The hover changes with the clock only when a reported reset passes.
  return JSON.stringify([nextReset, dateFormat, timeFormat, notices,
    account.label, account.email, account.plan, account.limits, group?.label, group?.plan,
    group && group.reporting.length > 1
      ? group.reporting.map(({ key, workspaceId, email, label, limits }) => [key, workspaceId, email, label, limits])
      : undefined]);
}

/**
 * `mask` (broadcast mode) applies to each raw value before Markdown escaping: escaping first turns
 * `alice@example.com` into `alice@example\.com`, which no longer reads as an email.
 */
export function usageHoverMarkdown({ account, group, notices, dateFormat = "yyyy-MM-dd", timeFormat = "automatic", now = Date.now() }: UsageHoverInput, mask: (value: string) => string = (value) => value): string {
  const text = (value: string) => escape(mask(value));
  const pooled = group && group.reporting.length > 1;
  const members = pooled ? group.reporting : [account];
  const provider = group?.label ?? account.label;
  const plan = group?.plan ?? account.plan;
  const identity = pooled ? undefined : account.email ?? account.label;
  const heading = pooled ? `${provider} · ${members.length} accounts` : [...new Set([provider, plan, identity])].filter(Boolean).join(" · ");
  const pooledRows = pooled ? perAccountRows(group, now) : [];
  const segmentWidth = Math.max(5, Math.round(24 / members.length));
  const hasWaiting = pooledRows.some(row => row.columns.some(({ window }) => window?.usedPercent === null));
  const hasMissing = pooledRows.some(row => row.window && row.columns.some(({ window }) => !window));
  const rows = accountWindows(account, now).flatMap(({ label, window }) => window ? [{ label, window }] : []);
  const availability = account.limits.needsUsageAccess ? "Usage access needed"
    : account.limits.zeroSpendCap ? "Spending cap reached"
    : rows.some(({ window }) => window.usedPercent !== null && window.usedPercent >= 100) ? "Quota reached"
    : !rows.length ? "Usage unavailable" : undefined;
  const details = (availability ? [availability, ...notices] : notices).map(text);
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", ...timeFormatOptions(timeFormat) });
  const limits = rows.map(({ label, window }) => {
    const columns = pooledRows.find(row => row.window?.kind === window.kind && row.window.id === window.id)?.columns;
    const bar = columns ? columns.map(column => {
      const used = column.window?.usedPercent;
      const segment = used === undefined ? "─".repeat(segmentWidth) : used === null ? "▒".repeat(segmentWidth) : usageBar(100 - used, segmentWidth);
      return `\`${segment}\``;
    }).join(" ") : window.usedPercent === null ? undefined : `\`${usageBar(100 - window.usedPercent, 20)}\``;
    const usage = window.usedPercent === null ? WAITING_TO_REFRESH : `${Math.round(100 - Math.max(0, Math.min(100, window.usedPercent)))}% left`;
    const at = new Date(window.resetsAt ?? NaN);
    const first = pooled ? soonestReset(group, window) : undefined;
    const name = first ? ` · ${usageAccountName(first)}` : "";
    const reset = Number.isFinite(at.getTime()) ? `Resets ${formatDate(at, dateFormat)} ${clock.format(at)}${name}` : "Reset unavailable";
    return [`**${text(label)}** · ${usage}`, bar, window.usedPercent === null ? undefined : text(reset)].filter(Boolean).join("  \n");
  });
  const links = new Map<string, string>();
  for (const member of members) {
    const external = member.limits.externalUsage;
    if (!external) continue;
    const url = URL.canParse(external.url) ? new URL(external.url) : undefined;
    if (url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) links.set(url.href, external.label);
  }
  // A destination holding a masked detail (an IP, a token) is not offered as a link while broadcasting.
  const actions = [...links].map(([url, label]) => mask(url) === url ? `[${text(label)}](<${url}>)` : text(label));
  actions.push("[Change provider](command:t3-vscode.selectUsageProvider)");
  actions.push("[Configure meters](command:t3-vscode.configureUsage)");
  const legend = [hasWaiting ? "`▒` Waiting" : undefined, hasMissing ? "`─` Unreported" : undefined].filter(Boolean).join(" · ");
  return [
    [`**${text(heading)}**`, pooled && plan ? text(plan) : undefined, ...details].filter(Boolean).join("\n\n"),
    ...limits,
    [legend, actions.join(" · ")].filter(Boolean).join("  \n"),
  ].join("\n\n---\n\n");
}

const clampUsage = (used: number) => Math.round(Math.max(0, Math.min(100, used)));

function usageBar(used: number, width: number): string {
  const filled = Math.round(clampUsage(used) * width / 100);
  return "█".repeat(filled) + "░".repeat(width - filled);
}
