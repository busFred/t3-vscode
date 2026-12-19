import { useSyncExternalStore } from "react";
import type { PastedKey } from "../shared/pastedKeys";

// Pending values must survive composer remounts but never enter persisted drafts or undo history.
const EMPTY: ReadonlyArray<PastedKey> = [];
const keys = new Map<string, ReadonlyArray<PastedKey>>();
const listeners = new Set<() => void>();
let nextId = 1;

export const pendingKeys = (draftKey: string) => keys.get(draftKey) ?? EMPTY;
/** A discarded key may still have a save in flight; only a key that is still pending may land. */
export const isPendingKey = (draftKey: string, key: PastedKey) => pendingKeys(draftKey).includes(key);
export function updatePendingKeys(draftKey: string, change: (current: ReadonlyArray<PastedKey>) => ReadonlyArray<PastedKey>): void {
  const next = change(pendingKeys(draftKey));
  if (next.length) keys.set(draftKey, next); else keys.delete(draftKey);
  listeners.forEach((listener) => listener());
}
export function addPendingKeys(draftKey: string, incoming: ReadonlyArray<Omit<PastedKey, "id">>): void {
  updatePendingKeys(draftKey, (current) => [...current, ...incoming.map((key) => ({ ...key, id: nextId++ }))]);
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function usePendingKeys(draftKey: string): ReadonlyArray<PastedKey> {
  return useSyncExternalStore(subscribe, () => pendingKeys(draftKey));
}
