import {
  type EverywhereSettings,
  parseWorkspaceEntryKey,
} from "@t3tools/contracts/everywhereSettings";

/**
 * How long a removed member stays known as removed. A computer that was off longer than this may
 * bring it back.
 */
const REMOVED_KEPT_MS = 90 * 24 * 60 * 60 * 1_000;

/**
 * Without what no longer says anything: the members of a deleted workspace, whose `deleted` mark
 * alone keeps an old copy from bringing it back, and members removed long ago. Every machine and
 * app drops the same ones, so they do not come back from each other.
 */
export function withoutSpentWorkspaceEntries(
  entries: EverywhereSettings,
  now: number,
): EverywhereSettings {
  const isDeleted = (id: string) => entries[`workspace.${id}.deleted`]?.value === true;
  const kept = Object.entries(entries).filter(([key, entry]) => {
    const parsed = parseWorkspaceEntryKey(key);
    if (parsed === null || ("fact" in parsed && parsed.fact === "deleted")) return true;
    if (isDeleted(parsed.workspaceId)) return false;
    return entry.value !== undefined || now - Date.parse(entry.setAt) < REMOVED_KEPT_MS;
  });
  return kept.length === Object.keys(entries).length ? entries : Object.fromEntries(kept);
}
