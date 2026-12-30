import { compareT3Versions, parseSemver } from "@t3tools/shared/semver";
import type { HostStateSnapshot } from "./bridge.js";
import type { EnvironmentRow } from "./environmentStatus.js";
import { formatDate, timeFormatOptions, type DateFormat, type TimeFormat } from "./timeFormat.js";

export const OPEN_MACHINES = "t3-vscode.machineStatus.open";
export const CHECK_MACHINES = "t3-vscode.machineStatus.check";
export const IGNORE_MACHINE = "t3-vscode.machineStatus.ignore";
export const SIGN_IN_MACHINE = "t3-vscode.machineStatus.signIn";

/** A short break mends itself: a machine counts as away only after this long. */
export const AWAY_AFTER_MS = 30_000;

type Problem = "away" | "signedOut" | "expiring" | "update";
interface MachineIssue {
  readonly environmentId: string; readonly label: string; readonly problem: Problem;
  readonly lines: ReadonlyArray<string>;
}
export interface MachineStatus {
  /** Machines that count, so none the user turned off. */
  readonly total: number;
  readonly issues: ReadonlyArray<MachineIssue>;
  readonly connected: ReadonlyArray<string>; readonly connecting: ReadonlyArray<string>; readonly off: ReadonlyArray<string>;
  readonly ignored: ReadonlyArray<{ readonly environmentId: string; readonly label: string }>;
  /** When a machine that is out of reach begins to count as away. */
  readonly nextChange: number | null;
}
type StatusInput = Pick<HostStateSnapshot, "environments" | "environment"> & {
  readonly threads: ReadonlyArray<Pick<HostStateSnapshot["threads"][number], "environmentId" | "archived" | "settled" | "relationshipToParent">>;
  readonly dateFormat?: DateFormat | undefined; readonly timeFormat?: TimeFormat | undefined;
};

const rank: Record<Problem, number> = { signedOut: 0, away: 1, expiring: 2, update: 3 };
const isFork = (version: string) => /^rev\.\d+$/.test(parseSemver(version)?.prerelease.join(".") ?? "");
const core = (version: string) => version.split("-", 1)[0]!;
const shortVersion = (version: string, beside: string) => isFork(version) && core(version) === core(beside) ? version.slice(core(version).length + 1) : version;

/** Only versions of one kind are compared: mt3 releases with each other, and official ones with each other. */
function behind(machines: ReadonlyArray<{ readonly id: string; readonly version: string }>): ReadonlyMap<string, string> {
  const lines = new Map<string, string>();
  for (const { id, version } of machines) {
    if (!parseSemver(version)) continue;
    const others = machines.filter((other) => other.id !== id && parseSemver(other.version) && isFork(other.version) === isFork(version));
    const newest = others.reduce<string | undefined>((best, { version: other }) => !best || compareT3Versions(other, best) > 0 ? other : best, undefined);
    if (!newest || compareT3Versions(version, newest) >= 0) continue;
    const alike = others.length === machines.length - 1 && others.every((other) => compareT3Versions(other.version, newest) === 0);
    lines.set(id, `It has ${version}, ${!alike ? "the newest is" : others.length === 1 ? "the other has" : "the others have"} ${shortVersion(newest, version)}`);
  }
  return lines;
}

/** What the machines need from the user. `seen` holds when each was last connected, also from before VS Code started. */
export function machineStatus(state: StatusInput, seen: Readonly<Record<string, number>>, now: number): MachineStatus | undefined {
  const rows = state.environments?.rows ?? [], local = state.environments?.local;
  if (!rows.length || !local) return undefined;
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", ...timeFormatOptions(state.timeFormat ?? "automatic") });
  const isUp = (row: EnvironmentRow) => row.status === "connected" || row.status === "expiring";
  const outdated = behind([{ id: "", version: local.serverVersion ?? "" }, ...rows.filter(isUp).map((row) => ({ id: row.environmentId, version: row.serverVersion ?? "" }))]);
  const issues: MachineIssue[] = [], connected: string[] = [], connecting: string[] = [], off: string[] = [], ignored: Array<{ environmentId: string; label: string }> = [];
  let nextChange: number | null = null;
  const own = outdated.get("");
  if (own) issues.push({ environmentId: "", label: local.label, problem: "update", lines: [own] });
  else connected.push(local.label);
  for (const row of rows) {
    const { environmentId, label, status } = row;
    const add = (problem: Problem, lines: ReadonlyArray<string>) => { issues.push({ environmentId, label, problem, lines }); };
    if (status === "disabled") off.push(label);
    else if (status === "expired") {
      if (row.ignored) ignored.push({ environmentId, label }); else add("signedOut", row.detail ? [row.detail] : []);
    } else if (!isUp(row)) {
      const awayFrom = row.awaySince === undefined ? undefined : row.awaySince + AWAY_AFTER_MS;
      if (awayFrom === undefined || awayFrom > now) {
        connecting.push(label);
        if (awayFrom !== undefined) nextChange = Math.min(nextChange ?? awayFrom, awayFrom);
      } else if (row.ignoresAway) ignored.push({ environmentId, label });
      else {
        const at = seen[environmentId], sessions = state.threads.filter((thread) => thread.environmentId === environmentId && !thread.archived && !thread.settled && (!thread.relationshipToParent || thread.relationshipToParent === "fork")).length;
        add("away", [
          ...(at ? [`Last seen ${formatDate(new Date(at), state.dateFormat ?? "yyyy-MM-dd")} ${clock.format(at)}`] : []),
          ...(sessions ? [`Its ${sessions === 1 ? "session is" : `${sessions} sessions are`} read-only until it is back.`] : []),
        ]);
      }
    } else {
      const old = outdated.get(environmentId);
      if (status === "expiring" && !row.ignored) add("expiring", row.detail ? [row.detail] : []);
      else if (old) add("update", [old]);
      else connected.push(label);
    }
  }
  issues.sort((left, right) => rank[left.problem] - rank[right.problem]);
  return { total: rows.length + 1 - off.length, issues, connected, connecting, off, ignored, nextChange };
}

const several: Record<Problem, string> = { signedOut: "need a new sign-in", away: "away", expiring: "sign in soon", update: "need an update" };

/** Beside the icon in the bar: nothing while all is well. */
export function machineStatusText({ issues }: MachineStatus): string {
  const [first] = issues;
  if (!first) return "";
  if (issues.length > 1) return issues.every(({ problem }) => problem === first.problem) ? `${issues.length} machines ${several[first.problem]}` : `${issues.length} machines need you`;
  switch (first.problem) {
    case "away": return `${first.label} away`;
    case "signedOut": return `${first.label}: sign in`;
    case "expiring": return `${first.label}: sign in soon`;
    case "update": return `${first.label}: update`;
  }
}

const heading: Record<Problem, (label: string) => string> = {
  away: (label) => `${label} is away`, signedOut: (label) => `${label} needs a new sign-in`,
  expiring: (label) => `${label} needs a new sign-in soon`, update: (label) => `${label} needs an update`,
};
export const machineStatusSummary = ({ issues, total, connected }: MachineStatus): string =>
  issues.length ? issues.map(({ problem, label }) => heading[problem](label)).join(". ")
    : connected.length === total ? `All ${total} machines are connected` : `${connected.length} of ${total} machines are connected`;

const escape = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}\[\]()#+.!|:<>~&$]/g, "\\$&");
/** The solid colors of `--status-*` in tokens.css: an image cannot use them itself. */
const colors = { ok: ["#00692a", "#22c55e"], error: ["#b01414", "#ff5c5c"], warn: ["#8a4300", "#ffa500"] } as const;
const dot = (tone: keyof typeof colors, dark: boolean) =>
  `![](data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="15" height="12"><circle cx="6" cy="6" r="6" fill="${colors[tone][dark ? 1 : 0]}"/></svg>`)}|width=15,height=12)`;
const link = (label: string, command: string, ...args: ReadonlyArray<string>) => `[${label}](command:${command}${args.length ? `?${encodeURIComponent(JSON.stringify(args)).replace(/[()]/g, (part) => part === "(" ? "%28" : "%29")}` : ""})`;

/** `managed`: machines are added and removed in T3 Code itself. `mask` hides private details in broadcast mode. */
export function machineStatusHover(status: MachineStatus, { dark, managed, mask = (value) => value }: { readonly dark: boolean; readonly managed: boolean; readonly mask?: (value: string) => string }): string {
  const text = (value: string) => escape(mask(value));
  const rows = (lines: ReadonlyArray<string>) => lines.join("  \n");
  const issues = status.issues.map(({ environmentId, label, problem, lines }) => rows([
    `${dot(problem === "away" || problem === "signedOut" ? "error" : "warn", dark)} **${text(heading[problem](label))}**`,
    ...lines.map(text),
    problem === "update" ? link("Update it in T3 Code", OPEN_MACHINES)
      : problem === "away" ? link("Ignore until it is back", IGNORE_MACHINE, environmentId, "ignore")
      : link(managed ? "Sign in again" : "Pair again", SIGN_IN_MACHINE, environmentId),
  ]));
  const well = status.issues.length === 0;
  const group = (title: string, lines: ReadonlyArray<string>) => lines.length ? rows([`**${title}**`, ...lines]) : undefined;
  const names = [
    well && status.connected.length === status.total ? rows(status.connected.map(text)) : group("Connected", status.connected.map(text)),
    group("Connecting", status.connecting.map(text)),
    group("Ignored", status.ignored.map(({ environmentId, label }) => `${text(label)} · ${link("Show again", IGNORE_MACHINE, environmentId, "unignore")}`)),
    group("Turned off", status.off.map(text)),
  ].filter(Boolean).join("\n\n");
  return [
    ...(well ? [`${dot(status.connected.length === status.total ? "ok" : "warn", dark)} **${text(machineStatusSummary(status))}**`] : issues),
    names,
    [link(managed ? "Machines in T3 Code" : "Machines", OPEN_MACHINES), link("Check now", CHECK_MACHINES)].join(" · "),
  ].filter(Boolean).join("\n\n---\n\n");
}
