import { formatDate, timeFormatOptions, type DateFormat, type TimeFormat } from "./timeFormat.js";
import { providerIcons } from "./providerIcons.js";
import { accountWindows, perAccountRows, WAITING_TO_REFRESH, type ProviderBrand, type UsageMeterAccount, type UsageGroup } from "./usage.js";

export const TOGGLE_USAGE_CHOICES = "t3-vscode.toggleUsageChoices";
export const PICK_USAGE_PROVIDER = "t3-vscode.pickUsageProvider";

const escape = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]()#+.!|:<>~&]/g, "\\$&");

export interface UsageHoverChoice { readonly driver: string | null; readonly label: string; readonly brand?: ProviderBrand | undefined; readonly current: boolean }
interface UsageHoverInput {
  readonly account: UsageMeterAccount;
  readonly group: UsageGroup | undefined;
  readonly notices: ReadonlyArray<string>;
  readonly dateFormat?: DateFormat | undefined;
  readonly timeFormat?: TimeFormat | undefined;
  readonly now?: number;
  /** The providers the heading's list offers, shown while it is open. */
  readonly choices?: ReadonlyArray<UsageHoverChoice>;
  readonly open?: boolean;
  /** An image cannot use theme colors, so the bars are drawn for the kind of theme. */
  readonly dark?: boolean;
}
export function usageHoverKey({ account, group, notices, dateFormat, timeFormat, choices, open, dark }: UsageHoverInput, nextReset: number | null): string {
  // The hover changes with the clock only when a reported reset passes.
  return JSON.stringify([nextReset, dateFormat, timeFormat, notices, choices, open, dark,
    account.label, account.email, account.plan, account.limits, group?.label, group?.plan,
    group && group.reporting.length > 1
      ? group.reporting.map(({ key, workspaceId, email, label, limits }) => [key, workspaceId, email, label, limits])
      : undefined]);
}

/**
 * `mask` (broadcast mode) applies to each raw value before Markdown escaping: escaping first turns
 * `alice@example.com` into `alice@example\.com`, which no longer reads as an email.
 */
export function usageHoverMarkdown({ account, group, notices, dateFormat = "yyyy-MM-dd", timeFormat = "automatic", now = Date.now(), choices = [], open = false, dark = false }: UsageHoverInput, mask: (value: string) => string = (value) => value): string {
  const text = (value: string) => escape(mask(value));
  const pooled = group && group.reporting.length > 1;
  const members = pooled ? group.reporting : [account];
  const provider = group?.label ?? account.label;
  const plan = group?.plan ?? account.plan;
  const identity = pooled ? undefined : account.email ?? account.label;
  const heading = pooled ? `${provider} · ${members.length} accounts` : [...new Set([provider, plan, identity])].filter(Boolean).join(" · ");
  const pooledRows = pooled ? perAccountRows(group, now) : [];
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
    const remaining = columns ? columns.map((column) => column.window ? left(column.window.usedPercent) : undefined) : window.usedPercent === null ? undefined : [left(window.usedPercent)];
    const bar = remaining && usageBar(mask(label), remaining, dark);
    const usage = window.usedPercent === null ? WAITING_TO_REFRESH : `${Math.round(100 - Math.max(0, Math.min(100, window.usedPercent)))}% left`;
    const at = new Date(window.resetsAt ?? NaN);
    const reset = Number.isFinite(at.getTime()) ? `Resets ${formatDate(at, dateFormat)} ${clock.format(at)}` : "Reset unavailable";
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
  actions.push("[Account & Usage](command:t3-vscode.showUsage)");
  actions.push("[Configure meters](command:t3-vscode.configureUsage)");
  const legend = [hasWaiting ? "Dashed: waiting to refresh" : undefined, hasMissing ? "Outlined: not reported" : undefined].filter(Boolean).join(" · ");
  // Links are drawn in the link color; the heading and its list read as text.
  const plain = (value: string) => `<span style="color:var(--vscode-foreground);">${value}</span>`;
  const title = choices.length ? `**[${plain(`${icon(account.brand, dark)}${text(heading)} $(chevron-${open ? "up" : "down"})`)}](command:${TOGGLE_USAGE_CHOICES} "${open ? "Close the list" : "Choose what to show"}")**` : `**${text(heading)}**`;
  const list = open && choices.length ? [choices.map((choice) => `$(${choice.current ? "check" : "blank"}) [${plain(`${icon(choice.brand, dark)}${text(choice.label)}`)}](command:${PICK_USAGE_PROVIDER}?${encodeURIComponent(JSON.stringify([choice.driver])).replace(/[()]/g, (part) => part === "(" ? "%28" : "%29")})`).join("  \n")] : [];
  return [
    [title, ...list, pooled && plan ? text(plan) : undefined, ...details].filter(Boolean).join("\n\n"),
    ...limits,
    [legend, actions.join(" · ")].filter(Boolean).join("  \n"),
  ].join("\n\n---\n\n");
}

const image = (svg: string, width: number, height: number, text = "") => `![${text}](data:image/svg+xml;base64,${btoa(svg)}|width=${width},height=${height})`;
/** Drawn as an image: a hover does not show icons that an extension adds. */
function icon(brand: ProviderBrand | undefined, dark: boolean): string {
  if (!brand) return "";
  const { viewBox, path } = providerIcons[brand];
  return `${image(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="${brand === "claude" ? "#d97757" : dark ? "#cccccc" : "#333333"}"><path fill-rule="evenodd" d="${path}"/></svg>`, 13, 13)} `;
}
const left = (used: number | null) => used === null ? null : Math.round(100 - Math.max(0, Math.min(100, used)));

const BAR_WIDTH = 300, BAR_GAP = 3;
/** VS Code reads an image's text as written, escapes included, so special characters are dropped from it.
 * One segment per account: the filled part is what is left. Null waits for a new report, undefined was never reported. */
function usageBar(label: string, segments: ReadonlyArray<number | null | undefined>, dark: boolean): string {
  const color = dark ? { left: "#4d94ff", used: "#5a5a5a" } : { left: "#0b4fc4", used: "#a0a0a0" };
  const width = (BAR_WIDTH - BAR_GAP * (segments.length - 1)) / segments.length;
  const shapes = segments.map((value, index) => {
    const x = index * (width + BAR_GAP);
    if (value == null) return `<rect x="${(x + 0.5).toFixed(2)}" y="1.5" width="${(width - 1).toFixed(2)}" height="5" fill="none" stroke="${color.used}"${value === null ? ' stroke-dasharray="3 2"' : ""}/>`;
    return `<rect x="${x.toFixed(2)}" y="1" width="${width.toFixed(2)}" height="6" fill="${color.used}"/><rect x="${x.toFixed(2)}" y="1" width="${(width * value / 100).toFixed(2)}" height="6" fill="${color.left}"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_WIDTH}" height="8">${shapes}</svg>`;
  const values = segments.map((value) => value === undefined ? "not reported" : value === null ? "waiting" : `${value}%`).join(", ");
  return image(svg, BAR_WIDTH, 8, `${label.replace(/[^\p{L}\p{N} ]/gu, " ")} left, ${values}`);
}
