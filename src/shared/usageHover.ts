import { formatDate, timeFormatOptions, type DateFormat, type TimeFormat } from "./timeFormat.js";
import { providerIcons } from "./providerIcons.js";
import { accountWindows, evenPace, perAccountRows, WAITING_TO_REFRESH, type ProviderBrand, type UsageMeterAccount, type UsageGroup } from "./usage.js";

export const TOGGLE_USAGE_CHOICES = "t3-vscode.toggleUsageChoices";
export const PICK_USAGE_PROVIDER = "t3-vscode.pickUsageProvider";

const escape = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]()#+.!|:<>~&]/g, "\\$&");

/** `account`: a row for one account, by the number the host gave it. */
export interface UsageHoverChoice { readonly driver: string | null; readonly account?: number; readonly label: string; readonly brand?: ProviderBrand | undefined; readonly current: boolean }
interface UsageHoverInput {
  readonly account: UsageMeterAccount;
  readonly group: UsageGroup | undefined;
  readonly notices: ReadonlyArray<string>;
  readonly dateFormat?: DateFormat | undefined;
  readonly timeFormat?: TimeFormat | undefined;
  readonly now?: number;
  /** What the one account is called that was chosen from the list. */
  readonly chosen?: { readonly provider: string; readonly name: string } | undefined;
  /** The providers and accounts the heading's list offers, shown while it is open. */
  readonly choices?: ReadonlyArray<UsageHoverChoice>;
  readonly open?: boolean;
  /** An image cannot use theme colors, so the bars are drawn for the kind of theme. */
  readonly dark?: boolean;
  /** Fork features: a line on each bar shows what would be left at an even pace. */
  readonly pace?: boolean;
}
export function usageHoverKey({ account, group, notices, dateFormat, timeFormat, chosen, choices, open, dark, pace, now = Date.now() }: UsageHoverInput, nextReset: number | null): string {
  // The hover changes with the clock only when a reported reset passes or an even pace moves by 5 %, and not when a check finds the same usage.
  const shown = ({ checkedAt: _checkedAt, ...limits }: UsageMeterAccount["limits"]) => limits;
  return JSON.stringify([nextReset, dateFormat, timeFormat, notices, chosen, open ? choices : Boolean(choices?.length), open, dark,
    pace && (group?.reporting ?? [account]).map(({ limits }) => limits.windows.map((window) => Math.round((evenPace(window, now) ?? -5) / 5))),
    account.label, account.email, account.plan, shown(account.limits), group?.label, group?.plan,
    group && group.reporting.length > 1
      ? group.reporting.map(({ key, workspaceId, email, label, limits }) => [key, workspaceId, email, label, shown(limits)])
      : undefined]);
}

/**
 * `mask` (broadcast mode) applies to each raw value before Markdown escaping: escaping first turns
 * `alice@example.com` into `alice@example\.com`, which no longer reads as an email.
 */
export function usageHoverMarkdown({ account, group, notices, dateFormat = "yyyy-MM-dd", timeFormat = "automatic", now = Date.now(), chosen, choices = [], open = false, dark = false, pace = false }: UsageHoverInput, mask: (value: string) => string = (value) => value): string {
  const text = (value: string) => escape(mask(value));
  const pooled = group && group.reporting.length > 1;
  const members = pooled ? group.reporting : [account];
  const provider = group?.label ?? account.label;
  const plan = group?.plan ?? account.plan;
  const identity = pooled ? undefined : account.email ?? account.label;
  const heading = chosen ? chosen.name : pooled ? `${provider} · ${members.length} accounts` : [...new Set([provider, plan, identity])].filter(Boolean).join(" · ");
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
  let marked = false;
  const limits = rows.map(({ label, window }) => {
    const columns = pooledRows.find(row => row.window?.kind === window.kind && row.window.id === window.id)?.columns;
    const remaining = columns ? columns.map((column) => column.window ? left(column.window.usedPercent) : undefined) : window.usedPercent === null ? undefined : [left(window.usedPercent)];
    const marks = pace ? (columns ? columns.map((column) => column.window) : [window]).map((shown) => evenPace(shown, now)) : undefined;
    if (marks?.some((mark) => mark !== null)) marked = true;
    const bar = remaining && usageBar(mask(label), remaining, dark, marks);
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
  const legend = [hasWaiting ? "Dashed: waiting to refresh" : undefined, hasMissing ? "Outlined: not reported" : undefined, marked ? "Line: at an even pace" : undefined].filter(Boolean).join(" · ");
  const title = choices.length ? choiceRow({ kind: open ? "open" : "closed", label: mask(heading), brand: account.brand, dark, command: `command:${TOGGLE_USAGE_CHOICES}`, hint: open ? "Close the list" : "Choose what to show" }) : `**${text(heading)}**`;
  const list = open ? choices.map((choice, index) => choiceRow({ kind: index === choices.length - 1 ? "last" : "row", label: mask(choice.label), brand: choice.brand, nested: choice.account !== undefined, current: choice.current, dark,
    command: `command:${PICK_USAGE_PROVIDER}?${encodeURIComponent(JSON.stringify(choice.account === undefined ? [choice.driver] : [choice.driver, choice.account])).replace(/[()]/g, (part) => part === "(" ? "%28" : "%29")}`, hint: choice.driver === null ? "Follow your settings and the active chat" : `Show ${mask(choice.label)}` })) : [];
  return [
    // The rows touch each other, so they read as one list.
    [[title, ...list].join("  \n"), chosen ? text([chosen.provider, plan].filter(Boolean).join(" · ")) : pooled && plan ? text(plan) : undefined, ...details].filter(Boolean).join("\n\n"),
    ...limits,
    [legend, actions.join(" · ")].filter(Boolean).join("  \n"),
  ].join("\n\n---\n\n");
}

const dataUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(svg)))}`;
/** Text inside a link's HTML: nothing that Markdown or HTML could read as more than text. */
const attribute = (value: string) => value.replace(/[^\p{L}\p{N} ·•.,@%+-]/gu, " ");
const markup = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const BAR_WIDTH = 300, ROW = 26;
/**
 * One row of the list of providers and accounts. A hover allows no menu, borders or buttons, only text, links and images, so the button
 * and the list below it are pictures inside links, each with its text for screen readers.
 */
function choiceRow({ kind, label, brand, nested = false, current = false, dark, command, hint }: { readonly kind: "closed" | "open" | "row" | "last"; readonly label: string; readonly brand?: ProviderBrand | undefined; readonly nested?: boolean; readonly current?: boolean; readonly dark: boolean; readonly command: string; readonly hint: string }): string {
  const color = dark ? { surface: "#313131", border: "#7a7a7a", text: "#e6e6e6", current: "#0b63ce" } : { surface: "#ffffff", border: "#767676", text: "#1f1f1f", current: "#0b4fc4" };
  const button = kind === "closed" || kind === "open", chosen = current && !button;
  const ink = chosen ? "#ffffff" : color.text, right = BAR_WIDTH - 0.5;
  // A long address is written smaller before it is cut.
  const fits = nested ? 35 : 38, small = label.length > fits, longest = small ? Math.floor(fits * 13 / 11) : fits;
  const frame = button ? `<rect x=".5" y="1.5" width="${BAR_WIDTH - 1}" height="${ROW - 4}" rx="4" fill="${color.surface}" stroke="${color.border}"/>`
    : `<path d="M.5 0V${kind === "last" ? ROW - 4 : ROW}${kind === "last" ? `q0 3 3 3H${right - 3}q3 0 3-3V0` : `H${right}V0`}Z" fill="${color.surface}"/><path d="M.5 0V${kind === "last" ? `${ROW - 4}q0 3 3 3H${right - 3}q3 0 3-3V0` : `${ROW}M${right} 0V${ROW}`}" fill="none" stroke="${color.border}"/>`;
  const mark = brand ? providerIcons[brand] : undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_WIDTH}" height="${ROW}">${frame}`
    + (chosen ? `<rect x="4" y="1" width="${BAR_WIDTH - 8}" height="${ROW - (kind === "last" ? 4 : 2)}" rx="3" fill="${color.current}"/>` : "")
    + (mark ? `<svg x="10" y="6" width="13" height="13" viewBox="${mark.viewBox}"><path fill="${brand === "claude" && !chosen ? "#d97757" : ink}" fill-rule="evenodd" d="${mark.path}"/></svg>` : "")
    + `<text x="${nested ? 44 : 30}" y="17" font-family="system-ui, 'Segoe UI', Ubuntu, sans-serif" font-size="${small ? 11 : 13}"${button ? ' font-weight="600"' : ""} fill="${ink}">${markup(label.length > longest ? `${label.slice(0, longest - 1)}…` : label)}</text>`
    + (button ? `<path d="${kind === "open" ? `M${BAR_WIDTH - 20} 15l4-4 4 4` : `M${BAR_WIDTH - 20} 11l4 4 4-4`}" fill="none" stroke="${ink}" stroke-width="1.6"/>` : chosen ? `<path d="M${BAR_WIDTH - 23} 13l3.5 3.5 6-7" fill="none" stroke="${ink}" stroke-width="1.8"/>` : "")
    + "</svg>";
  return `[<img align="top" width="${BAR_WIDTH}" height="${ROW}" alt="${attribute(`${label}${chosen ? ", chosen" : ""}`)}" src="${dataUrl(svg)}">](${command} "${attribute(hint)}")`;
}
const left = (used: number | null) => used === null ? null : Math.round(100 - Math.max(0, Math.min(100, used)));

const BAR_GAP = 3;
/** VS Code reads an image's text as written, escapes included, so special characters are dropped from it.
 * One segment per account: the filled part is what is left. Null waits for a new report, undefined was never reported. */
function usageBar(label: string, segments: ReadonlyArray<number | null | undefined>, dark: boolean, marks?: ReadonlyArray<number | null>): string {
  const color = dark ? { left: "#4d94ff", used: "#5a5a5a" } : { left: "#0b4fc4", used: "#a0a0a0" };
  const width = (BAR_WIDTH - BAR_GAP * (segments.length - 1)) / segments.length;
  const shapes = segments.map((value, index) => {
    const x = index * (width + BAR_GAP);
    if (value == null) return `<rect x="${(x + 0.5).toFixed(2)}" y="1.5" width="${(width - 1).toFixed(2)}" height="5" fill="none" stroke="${color.used}"${value === null ? ' stroke-dasharray="3 2"' : ""}/>`;
    return `<rect x="${x.toFixed(2)}" y="1" width="${width.toFixed(2)}" height="6" fill="${color.used}"/><rect x="${x.toFixed(2)}" y="1" width="${(width * value / 100).toFixed(2)}" height="6" fill="${color.left}"/>`;
  }).join("");
  // The line is higher than the bar, with a gap in the bar at both sides: the hover's own ground shows through it.
  const lines = marks?.flatMap((mark, index) => mark === null ? [] : [Math.round(Math.max(1, Math.min(BAR_WIDTH - 1, index * (width + BAR_GAP) + width * mark / 100)))]);
  const height = lines ? 12 : 8;
  const cut = (fill: string, x: number, wide: number) => `<rect x="${x - wide / 2}" y="0" width="${wide}" height="12" fill="${fill}"/>`;
  const drawn = lines ? `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${BAR_WIDTH}" height="12"><rect width="${BAR_WIDTH}" height="12" fill="#fff"/>${lines.map((x) => cut("#000", x, 6)).join("")}</mask><g mask="url(#m)"><g transform="translate(0 2)">${shapes}</g></g>${lines.map((x) => cut(dark ? "#e6e6e6" : "#1f1f1f", x, 2)).join("")}` : shapes;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_WIDTH}" height="${height}">${drawn}</svg>`;
  const values = segments.map((value) => value === undefined ? "not reported" : value === null ? "waiting" : `${value}%`).join(", ");
  return `![${label.replace(/[^\p{L}\p{N} ]/gu, " ")} left, ${values}](${dataUrl(svg)}|width=${BAR_WIDTH},height=${height})`;
}
