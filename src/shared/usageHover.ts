import { formatDate, timeFormatOptions, type DateFormat, type TimeFormat } from "./timeFormat.js";
import { accountWindows, meterText, soonestReset, usageAccountName, WAITING_TO_REFRESH, type MeterWindow, type UsageMeterAccount, type UsageGroup } from "./usage.js";

const text = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]()#+.!|:<>~&]/g, "\\$&");

export function usageHoverMarkdown({ account, group, windows, notices, dateFormat = "yyyy-MM-dd", timeFormat = "automatic", now = Date.now() }: {
  readonly account: UsageMeterAccount;
  readonly group: UsageGroup | undefined;
  readonly windows: ReadonlyArray<MeterWindow>;
  readonly notices: ReadonlyArray<string>;
  readonly dateFormat?: DateFormat | undefined;
  readonly timeFormat?: TimeFormat | undefined;
  readonly now?: number;
}): string {
  const pooled = group && group.reporting.length > 1;
  const members = pooled ? group.reporting : [account];
  const provider = group?.label ?? account.label;
  const plan = group?.plan ?? account.plan;
  const identity = pooled ? undefined : account.email ?? account.label;
  const heading = [...new Set([provider, plan, identity])].filter(Boolean).join(" · ");
  const rows = accountWindows(account, now).flatMap(({ label, window }) => window ? [{ label, window }] : []);
  const availability = account.limits.needsUsageAccess ? "Usage access needed"
    : account.limits.zeroSpendCap ? "Spending cap reached"
    : rows.some(({ window }) => window.usedPercent !== null && window.usedPercent >= 100) ? "Quota reached"
    : !rows.length ? "Usage unavailable" : undefined;
  const details = (availability ? [availability, ...notices] : notices).map(text);
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", ...timeFormatOptions(timeFormat) });
  const limits = rows.map(({ label, window }) => {
    if (window.usedPercent === null) return `**${text(label)}** · ${WAITING_TO_REFRESH}`;
    const used = Math.round(Math.max(0, Math.min(100, window.usedPercent)));
    const segments = Math.round(used / 5);
    const bar = "█".repeat(segments) + "░".repeat(20 - segments);
    const at = new Date(window.resetsAt ?? NaN);
    const first = pooled ? soonestReset(group, window) : undefined;
    const name = first ? ` · ${usageAccountName(first)}` : "";
    const reset = Number.isFinite(at.getTime()) ? `Resets ${formatDate(at, dateFormat)} ${clock.format(at)}${name}` : "Reset unavailable";
    return `**${text(label)}** · ${used}% ${pooled ? "average " : ""}used  \n\`${bar}\`  \n${text(reset)}`;
  });
  const links = new Map<string, string>();
  for (const member of members) {
    const external = member.limits.externalUsage;
    if (!external) continue;
    const url = URL.canParse(external.url) ? new URL(external.url) : undefined;
    if (url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) links.set(url.href, external.label);
  }
  const actions = [...links].map(([url, label]) => `[${text(label)}](<${url}>)`);
  actions.push("[Configure meters](command:t3-vscode.configureUsage)");
  const accounts = pooled ? group.reporting.map(member => text(`${usageAccountName(member)} · ${meterText(member, windows, now)}`)) : [];
  return [
    [`**${text(heading)}**`, ...details].join("\n\n"),
    ...limits,
    ...(accounts.length ? [`**Remaining by account**\n\n${accounts.join("  \n")}`] : []),
    actions.join(" · "),
  ].join("\n\n---\n\n");
}
