import type { ProviderInstanceId, ServerSettings, ServerSettingsPatch } from "@t3tools/contracts";
import { isModelSelectionProviderEnabled } from "@t3tools/shared/serverSettings";
import * as Struct from "effect/Struct";

import type { EnvironmentConnectionPhase } from "../connection/presentation.ts";

const SHARED_SERVER_SETTING_KEYS = [
  "continueThreadsAfterServerUpdate",
  "sidebarAutoSettleAfterDays",
  "sidebarAutoSettleOnMerge",
  "autoResumeLimitedThreads",
  "snoozeLimitedThreads",
  "batchQueuedAgentMessages",
  "snoozePresets",
  "newWorktreesStartFromOrigin",
  "sourceControlWritingStyle",
  "textGenerationModelSelection",
] as const satisfies ReadonlyArray<keyof ServerSettings & keyof ServerSettingsPatch>;

const SHARED_KEY_SET = new Set<string>(SHARED_SERVER_SETTING_KEYS);

export function splitSharedServerPatch(patch: ServerSettingsPatch): {
  sharedPatch: ServerSettingsPatch;
  localPatch: ServerSettingsPatch;
} {
  const sharedPatch: Record<string, unknown> = {};
  const localPatch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (SHARED_KEY_SET.has(key)) {
      sharedPatch[key] = value;
    } else {
      localPatch[key] = value;
    }
  }
  return {
    sharedPatch: sharedPatch as ServerSettingsPatch,
    localPatch: localPatch as ServerSettingsPatch,
  };
}

export function filterSharedServerPatch(
  patch: ServerSettingsPatch,
  settings?: ServerSettings,
  sourceSettings = settings,
  targetIsSource = false,
): ServerSettingsPatch {
  const instanceId =
    patch.textGenerationModelSelection?.instanceId ??
    sourceSettings?.textGenerationModelSelection.instanceId;
  if (
    !targetIsSource &&
    patch.textGenerationModelSelection &&
    (!settings ||
      (instanceId !== undefined &&
        (sourceSettings?.providerInstances[instanceId]?.driver ?? instanceId) !==
          (settings.providerInstances[instanceId]?.driver ?? instanceId)) ||
      !isModelSelectionProviderEnabled(settings, {
        ...settings.textGenerationModelSelection,
        ...patch.textGenerationModelSelection,
      }))
  ) {
    patch = Struct.omit(patch, ["textGenerationModelSelection"]);
  }
  return settings ? patch : Struct.omit(patch, ["continueThreadsAfterServerUpdate"]);
}

export function supportsSharedSettingsSync(environment: {
  readonly connection: { readonly phase: EnvironmentConnectionPhase };
  readonly serverConfig: object | null;
}): boolean {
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
