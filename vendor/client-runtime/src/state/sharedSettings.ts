import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type {
  CodexMcpToolApproval,
  ServerSettings,
  ServerSettingsPatch,
} from "@t3tools/contracts/settings";
import { msg } from "gt-i18n";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProjectGroup } from "./projectGrouping.ts";
import type { EnvironmentConnectionPhase } from "../connection/presentation.ts";

interface SettingsEnvironmentState {
  readonly connection: { readonly phase: EnvironmentConnectionPhase };
  readonly serverConfig: object | null;
}

export function supportsSharedSettingsSync(environment: SettingsEnvironmentState): boolean {
  return environment.connection.phase === "connected" && environment.serverConfig !== null;
}

/**
 * Keeps the model preference changes another environment can apply: those for provider instances
 * it has. Each change states the wanted result, so it applies the same on any environment.
 */
export function filterModelPreferencesPatch(
  patch: ServerSettingsPatch,
  hasInstance: (instanceId: ProviderInstanceId) => boolean,
): ServerSettingsPatch {
  const favorites = patch.setModelFavorites?.filter((change) => hasInstance(change.provider));
  const hidden = patch.setModelsHidden?.filter((change) => hasInstance(change.provider));
  const order = patch.setProviderModelOrder;
  return {
    ...(favorites?.length ? { setModelFavorites: favorites } : {}),
    ...(hidden?.length ? { setModelsHidden: hidden } : {}),
    ...(order && hasInstance(order.provider) ? { setProviderModelOrder: order } : {}),
  };
}

/**
 * Another environment's model order applied here: each model it does not name keeps its place
 * right after the model it followed here, so models only this environment has are not reshuffled.
 */
export function mergeModelOrder(
  current: ReadonlyArray<string>,
  shared: ReadonlyArray<string>,
): string[] {
  const named = new Set(shared);
  const leading: string[] = [];
  const following = new Map<string, string[]>();
  let anchor: string | null = null;
  for (const model of current) {
    if (named.has(model)) anchor = model;
    else if (anchor === null) leading.push(model);
    else following.set(anchor, [...(following.get(anchor) ?? []), model]);
  }
  return [...leading, ...shared.flatMap((model) => [model, ...(following.get(model) ?? [])])];
}

/** Connecting, or connected with its server config still arriving. */
export function isServerConfigPending(environment: SettingsEnvironmentState): boolean {
  return (
    environment.connection.phase === "connecting" ||
    (environment.connection.phase === "connected" && environment.serverConfig === null)
  );
}

/** Settings should say Loading, not "connect an environment": none is ready, but one is on its way. */
export function isSettingsConfigPending(environments: Iterable<SettingsEnvironmentState>): boolean {
  let pending = false;
  for (const environment of environments) {
    if (supportsSharedSettingsSync(environment)) return false;
    pending ||= isServerConfigPending(environment);
  }
  return pending;
}

/** Like `isSettingsConfigPending`, over the selected environments; a selected project waits only for its own. */
export function isSettingsScopeConfigPending(
  environments: Iterable<readonly [EnvironmentId, SettingsEnvironmentState]>,
  scope: {
    readonly selectedIds: ReadonlySet<EnvironmentId> | null;
    readonly selectedProjectKey: string | null;
    readonly projectGroups: readonly ProjectGroup[];
  },
): boolean {
  const members =
    scope.selectedProjectKey === null
      ? null
      : (scope.projectGroups.find((group) => group.key === scope.selectedProjectKey)?.members ??
        []);
  const inScope: SettingsEnvironmentState[] = [];
  for (const [environmentId, environment] of environments) {
    if (scope.selectedIds !== null && !scope.selectedIds.has(environmentId)) continue;
    if (
      members !== null &&
      !members.some((member) => member.project.environmentId === environmentId)
    ) {
      continue;
    }
    inScope.push(environment);
  }
  return isSettingsConfigPending(inScope);
}

export const T3_TOOLS_TITLE = msg("T3 Code tools");
export const alwaysAllowedCount = (count: number) => msg`${{ count }} always allowed`;

export function projectToolApprovals(
  targets: readonly {
    readonly environment: { readonly environmentId: EnvironmentId; readonly label: string };
    readonly projectId: ProjectId | null;
    readonly settings: ServerSettings;
  }[],
  groups: readonly ProjectGroup[],
) {
  return targets.flatMap(({ environment, projectId, settings }) =>
    settings.codexMcpToolApprovals
      .filter((approval) => projectId === null || approval.projectId === projectId)
      .map((approval) => {
        const group = groups.find(({ members }) =>
          members.some(
            ({ project }) =>
              project.environmentId === environment.environmentId &&
              project.id === approval.projectId,
          ),
        );
        const local = group?.members.filter(
          ({ project }) => project.environmentId === environment.environmentId,
        );
        const checkout =
          local && local.length > 1
            ? local.find(({ project }) => project.id === approval.projectId)?.project.workspaceRoot
            : group?.label;
        const provider =
          settings.providerInstances[approval.instanceId]?.displayName ??
          (approval.instanceId === "codex" ? "Codex" : approval.instanceId);
        return {
          approval,
          environmentId: environment.environmentId,
          detail: [checkout ?? approval.projectId, provider, environment.label].join(" · "),
        };
      }),
  );
}

// Only revoke grants the user could see, even if another device saves one during the reset.
export function revokeToolApprovalWrites(
  entries: readonly {
    readonly environmentId: EnvironmentId;
    readonly approval: CodexMcpToolApproval;
  }[],
) {
  const byEnvironment = new Map<EnvironmentId, CodexMcpToolApproval[]>();
  for (const { environmentId, approval } of entries) {
    const approvals = byEnvironment.get(environmentId) ?? [];
    approvals.push(approval);
    byEnvironment.set(environmentId, approvals);
  }
  return Array.from(byEnvironment, ([environmentId, approvals]) => ({
    environmentId,
    patch: { revokeCodexMcpToolApprovals: approvals },
  }));
}
