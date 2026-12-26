import {
  type EverywhereSettings,
  machineEntryKey,
  parseMachineEntryKey,
} from "@t3tools/contracts/everywhereSettings";
import type * as Schema from "effect/Schema";

import { setEverywhereEntry } from "./everywhereSettings.ts";

/** Whether the user removed a machine and did not add it again. It never puts one on a list. */
export const isRemovedMachine = (entries: EverywhereSettings, machineId: string): boolean =>
  entries[machineEntryKey({ fact: "removed", machineId })]?.value === true;

const setFact = (
  entries: EverywhereSettings,
  fact: "removed" | "removing",
  machineId: string,
  value: Schema.Json | undefined,
  now: number,
) =>
  setEverywhereEntry(entries, `machine.${fact}`, { kind: "item", key: machineId }, value, { now });

/** `removed` false says it is back, and is newer than the removal wherever that is still known. */
export const setRemovedMachine = (
  entries: EverywhereSettings,
  machineId: string,
  removed: boolean,
  now: number,
): EverywhereSettings => setFact(entries, "removed", machineId, removed, now);

/** The one note about a removal of this machine still going on; undefined drops it everywhere. */
export const setRemovalNote = (
  entries: EverywhereSettings,
  machineId: string,
  note: Schema.Json | undefined,
  now: number,
): EverywhereSettings => setFact(entries, "removing", machineId, note, now);

export const removalNotes = (entries: EverywhereSettings) =>
  Object.entries(entries).flatMap(([key, { value, setAt }]) => {
    const parsed = parseMachineEntryKey(key);
    return parsed?.fact === "removing" && value !== undefined
      ? [{ machineId: parsed.machineId, note: value, setAt }]
      : [];
  });

/** What `machineId` publishes, without what it says about itself, neither "removed" nor "back". */
export const withoutOwnWord = (entries: EverywhereSettings, machineId: string) =>
  Object.fromEntries(
    Object.entries(entries).filter(([key]) => parseMachineEntryKey(key)?.machineId !== machineId),
  );
