/** T3 composer matching adapted for a textarea and the extension-host bridge. */
import type { ServerProvider } from "@t3tools/contracts/server";
import { formatComposerModelMention, rankComposerModelMentions } from "@t3tools/client-runtime/composer-model-mentions";
import { matchComposerProjectItems } from "@t3tools/client-runtime/composerThreadItems";
import { isProviderSnapshotPickerReady } from "@t3tools/client-runtime/state/provider-instance-display";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { getProviderSkillsForSlashMenu, getProviderSlashCommandsForSlashMenu, resolveProviderSkillsForCwd, resolveProviderSlashCommandsForCwd } from "@t3tools/client-runtime/providerSkills";
import { normalizeSearchQuery, scoreQueryMatch } from "@t3tools/shared/searchRanking";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
import type { ComposerSuggestion, ThreadSummary } from "./bridge.js";
import { machineFileContextRecord, type MachineFileRecord } from "./machineFiles.js";

/**
 * Since T3 Code 0.1.10 `/model` is an ordinary slash-command trigger (query "model"), matched against
 * the local /model action in the same list, so the shared detector is used unchanged.
 */
export { detectComposerTrigger } from "@t3tools/shared/composerTrigger";
export { isForkComposerCommand } from "@t3tools/shared/composerTrigger";
export const FORK_UNAVAILABLE_MESSAGE = "Cannot fork from the last response.";
/** `fork`: the thread has a last completed reply that Response forks could start from. */
export function slashSuggestions(provider: ServerProvider | undefined, cwd: string | null, query: string, atPromptStart: boolean, sideChats = false, fork = false): ComposerSuggestion[] {
  const skills = provider ? getProviderSkillsForSlashMenu(resolveProviderSkillsForCwd(provider, cwd), true) : [];
  // Keep explicit skill suggestions when a provider also reports a same-named command.
  const commands = provider ? getProviderSlashCommandsForSlashMenu(resolveProviderSlashCommandsForCwd(provider, cwd), skills, provider.driver, false) : [];
  const items: ComposerSuggestion[] = [
    { id: "model", kind: "model", value: "", label: "/model", description: "Switch response model for this thread" },
    { id: "usage", kind: "usage", value: "", label: "/usage-limits", description: "Show this provider's usage limits" },
    ...(atPromptStart && sideChats ? [
      { id: "side", kind: "command" as const, value: "/side ", label: "/side", description: "Ask a side question in a new side chat" },
      { id: "btw", kind: "command" as const, value: "/btw ", label: "/btw", description: "Same as /side" },
    ] : []),
    ...(atPromptStart && fork ? [{ id: "fork", kind: "command" as const, value: "/fork", label: "/fork", description: "Fork from the last response" }] : []),
    ...(atPromptStart ? commands.filter((command) => command.name !== "model" && command.name !== "usage-limits" && command.name !== "side" && command.name !== "btw" && command.name !== "fork").map((command) => ({ id: `command:${command.name}`, kind: "command" as const, value: `/${command.name} `, label: `/${command.name}`, description: command.description ?? command.input?.hint ?? "Run provider command" })) : []),
    ...skills.map((skill) => ({ id: `skill:${skill.name}`, kind: "skill" as const, value: `$${skill.name} `, skillName: formatProviderSkillDisplayName(skill), label: `/skill:${skill.name}`, description: skill.shortDescription ?? skill.description ?? (skill.scope ? `${skill.scope} skill` : "") })),
  ];
  const normalized = normalizeSearchQuery(query, { trimLeadingPattern: /^\/+/ });
  if (!normalized) return items;
  return items.flatMap((item) => {
    const value = item.label.slice(1).toLowerCase();
    const score = scoreQueryMatch({ value, query: normalized, exactBase: 0, prefixBase: 2, boundaryBase: 4, includesBase: 6, fuzzyBase: 100, boundaryMarkers: ["-", "_", "/", ":"] });
    const descriptionScore = scoreQueryMatch({ value: item.description.toLowerCase(), query: normalized, exactBase: 20, prefixBase: 22, boundaryBase: 24, includesBase: 26 });
    const scores = [score, descriptionScore].filter((value): value is number => value !== null);
    return scores.length ? [{ item, score: Math.min(...scores) }] : [];
  }).sort((a, b) => a.score - b.score || a.item.id.localeCompare(b.item.id)).map(({ item }) => item);
}
/** The models `@` can name: those the model picker offers, without the ones it hides as old. */
const mentionableModels = (providers: ReadonlyArray<ServerProvider>) => providers.flatMap((provider) => provider.enabled && provider.availability !== "unavailable" && isProviderSnapshotPickerReady(provider) ? provider.models.flatMap((model) => model.isLegacy ? [] : [{ provider, model }]) : []);
export const hasMentionableModels = (providers: ReadonlyArray<ServerProvider>): boolean => mentionableModels(providers).length > 0;
export function modelSuggestions(providers: ReadonlyArray<ServerProvider>, query: string, only: boolean): ComposerSuggestion[] {
  const providerName = (provider: ServerProvider) => provider.displayName ?? provider.instanceId;
  return rankComposerModelMentions(mentionableModels(providers), query, ({ provider, model }) => ({ name: model.name, slug: model.slug, ...(model.shortName ? { shortName: model.shortName } : {}), ...(model.subProvider ? { subProvider: model.subProvider } : {}), driverKind: provider.driver, providerDisplayName: providerName(provider) }), only)
    .map(({ provider, model }) => ({ id: `model:${provider.instanceId}:${model.slug}`, kind: "named-model", value: `${formatComposerModelMention(provider.instanceId, model.slug)} `, label: model.name, description: model.subProvider ?? providerName(provider) }));
}
/** The projects of the chat's machine, by their whole path, as every folder outside the chat's checkout, then those of `machines`, by name, as folders of another machine. `uriOf` belongs to the extension host, which knows its paths. */
export function projectSuggestions(projects: ReadonlyArray<{ readonly id: string; readonly environmentId: string; readonly title: string; readonly workspaceRoot: string; readonly archivedAt?: unknown; readonly isScratch?: boolean | undefined }>, environmentId: string, query: string, only: boolean, uriOf: (path: string) => string, machines: ReadonlyMap<string, string> = new Map()): ComposerSuggestion[] {
  return matchComposerProjectItems({ projects: projects as never, environmentId: EnvironmentId.make(environmentId), query, isFiltered: only, machines: machines as ReadonlyMap<EnvironmentId, string> })
    .map(({ id, path, label, description, onMachine }) => onMachine ? { id, kind: "project", value: path, label, description, machineFile: machineFileContextRecord(onMachine.environmentId, { cwd: onMachine.cwd, path: onMachine.name, kind: "directory", machine: onMachine.label }) as MachineFileRecord } : ({ id, kind: "project", value: `${path.replaceAll("\\", "/").replace(/\/$/, "")}/`, uri: uriOf(path).replace(/\/?$/, "/"), label, description }));
}
/** Like T3's sidebar: title/PR matches precede server-provided message matches. */
export function searchThreads(threads: ReadonlyArray<ThreadSummary>, query: string, contentIds: ReadonlySet<string>): ThreadSummary[] {
  const normalized = query.trim().toLowerCase();
  const title = threads.filter((thread) => [thread.title, ...thread.searchTerms ?? []].some((term) => term.toLowerCase().includes(normalized)));
  const titleIds = new Set(title.map((thread) => thread.id));
  return [...title, ...threads.filter((thread) => !titleIds.has(thread.id) && contentIds.has(thread.id))];
}
