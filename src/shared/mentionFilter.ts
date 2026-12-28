/**
 * The filters of the `@` menu, in T3 Code's words. They live only in the text: the row above the list rewrites
 * `@:file{Work server} rep`, and `parseMentionFilter` reads it. The menu has no other state for them.
 */
import { formatMentionFilter, type MentionFilter, type MentionKind } from "@t3tools/shared/composerTrigger";
import type { ComposerSuggestion } from "./bridge.js";

export { formatMentionFilter, parseMentionFilter, type MentionFilter, type MentionKind } from "@t3tools/shared/composerTrigger";

export interface MentionMachine {
  readonly environmentId: string;
  /** How `@:file{…}` names it: its label without braces, and unlike every other machine's. */
  readonly name: string;
  /** The chat runs there. */
  readonly here: boolean;
  /** It is the computer VS Code is on. */
  readonly local: boolean;
  readonly connected: boolean;
  /** The chat's project is there too. */
  readonly hasProject: boolean;
}
/** What the `@` menu of one chat can list. */
export interface MentionScope {
  readonly kinds: ReadonlyArray<MentionKind>;
  /** The chat's own machine first. Empty when there is no other one to choose. */
  readonly machines: ReadonlyArray<MentionMachine>;
}

export const MENTION_KIND_LABELS: Record<MentionKind, string> = { file: "Files", session: "Sessions", project: "Projects", model: "Models" };
/** Rows when the menu lists one kind only. */
export const FILTERED_RESULT_LIMIT = 20;
const fold = (name: string) => name.trim().toLowerCase();

/** The chat's own machine first, then by name; a second machine of one name gets a number. */
export function nameMachines<Machine extends { readonly label: string; readonly here: boolean }>(machines: ReadonlyArray<Machine>): ReadonlyArray<Omit<Machine, "label"> & { readonly name: string }> {
  const taken = new Set<string>();
  return [...machines].sort((a, b) => Number(b.here) - Number(a.here) || a.label.localeCompare(b.label)).map(({ label: raw, ...machine }) => {
    const label = raw.replace(/[{}@\s]+/gu, " ").trim();
    let name = label;
    for (let copy = 2; taken.has(fold(name)); copy += 1) name = `${label} (${copy})`;
    taken.add(fold(name));
    return { ...machine, name };
  });
}
export const machineNamed = <Machine extends { readonly name: string }>(machines: ReadonlyArray<Machine>, name: string): Machine | undefined => machines.find((machine) => fold(machine.name) === fold(name));

/** What a machine says beside its name, in the list and in the row's menu. */
export const machineNote = (machine: MentionMachine): string => machine.here ? "this chat's machine" : !machine.connected ? "not connected" : machine.hasProject ? "" : "project not there";

/** What stands behind `@` with the filter beside the present one, round the end. The words searched for stay. */
export function mentionTabBeside(filter: MentionFilter, kinds: ReadonlyArray<MentionKind>, step: 1 | -1): string {
  const tabs = [null, ...kinds], kind = tabs[(tabs.indexOf(filter.kind) + step + tabs.length) % tabs.length] ?? null;
  return formatMentionFilter({ kind, machine: null, query: filter.stage === "search" ? filter.query : "" });
}

/** The rows for `@:` and `@:file{`, which need no search; undefined once there is something to search. */
export function filterSuggestions(filter: MentionFilter, scope: MentionScope): ReadonlyArray<ComposerSuggestion> | undefined {
  if (filter.stage === "machines") return scope.machines.filter(({ name }) => fold(name).includes(fold(filter.query))).map((machine) => ({
    id: `filter:machine:${machine.environmentId}`, kind: "filter", value: `:file{${machine.name}} `, label: machine.name, description: machineNote(machine),
    filter: { kind: null, local: machine.local, away: !machine.connected } }));
  if (filter.stage !== "filters") return undefined;
  const typed = filter.query.toLowerCase();
  const kinds = scope.kinds.filter((kind) => kind.startsWith(typed)).map((kind): ComposerSuggestion => ({ id: `filter:${kind}`, kind: "filter", value: `:${kind} `, label: MENTION_KIND_LABELS[kind], description: `@:${kind}`, filter: { kind } }));
  return !scope.machines.length || !"file".startsWith(typed) ? kinds
    : [...kinds, { id: "filter:elsewhere", kind: "filter", value: ":file{", label: "Files on another machine", description: "type its name · @:file{machine}", filter: { kind: null, local: false } }];
}

/** The line in the place of the list when the filter leaves nothing to show; undefined where a search has to say it. */
export function mentionBlock(filter: MentionFilter, scope: MentionScope): string | undefined {
  if (filter.stage === "machines") return `No machine matches ${filter.query}.`;
  if (filter.stage === "filters") return "No matching filter.";
  if (filter.kind !== null && !scope.kinds.includes(filter.kind)) return filter.kind === "session" ? "This chat has no side chats to add." : `This list has no ${MENTION_KIND_LABELS[filter.kind].toLowerCase()}.`;
  if (filter.machine === null) return undefined;
  const machine = machineNamed(scope.machines, filter.machine);
  if (!machine) return `No machine is called ${filter.machine}.`;
  if (machine.here) return undefined;
  if (!machine.connected) return `${machine.name} is not connected.`;
  return machine.hasProject ? undefined : `This project is not on ${machine.name}.`;
}
export function noMatches(filter: MentionFilter | null): string {
  return filter?.kind === "project" ? "No matching projects." : filter?.kind === "model" ? "No matching models." : filter?.kind === "session" ? "No matching side chats." : filter?.kind === "file" ? "No matching files or folders." : "No matches.";
}
/** Whether the text after `@` asks for this kind. */
export const searchesKind = (filter: MentionFilter, kind: MentionKind): boolean => filter.stage === "search" && (filter.kind === null || filter.kind === kind);
