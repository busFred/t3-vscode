import { useSyncExternalStore } from "react";
import type { PastedKey } from "../shared/pastedKeys";
import { bridge } from "./bridge-client";

// Pending values must survive composer remounts but never enter persisted drafts or undo history. The sidebar chat
// view hosts several chats in one document, and two unsent chats share the draft key "new", so keys belong to the
// exact chat as well as the draft, and a chat switch drops them all: a key is never visible or securable elsewhere.
const EMPTY: ReadonlyArray<PastedKey> = [];
const keys = new Map<string, ReadonlyArray<PastedKey>>();
const listeners = new Set<() => void>();
let nextId = 1;
const owner = (draftKey: string) => `${bridge.chatId ?? ""}\u0000${draftKey}`;
const notify = () => listeners.forEach((listener) => listener());

export const pendingKeys = (draftKey: string) => keys.get(owner(draftKey)) ?? EMPTY;
export const hasPendingKeys = (draftKey: string): boolean => pendingKeys(draftKey).length > 0;
/** A discarded key may still have a save in flight; only a key that is still pending here may land. */
export const isPendingKey = (draftKey: string, key: PastedKey) => pendingKeys(draftKey).includes(key);
export function updatePendingKeys(draftKey: string, change: (current: ReadonlyArray<PastedKey>) => ReadonlyArray<PastedKey>): void {
  const next = change(pendingKeys(draftKey));
  if (next.length) keys.set(owner(draftKey), next); else keys.delete(owner(draftKey));
  notify();
}
export function addPendingKeys(draftKey: string, incoming: ReadonlyArray<Omit<PastedKey, "id">>): void {
  updatePendingKeys(draftKey, (current) => [...current, ...incoming.map((key) => ({ ...key, id: nextId++ }))]);
}
/** Called when the view switches chats or discards its drafts. */
export function discardPendingKeys(): void {
  if (!keys.size) return;
  keys.clear(); notify();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function usePendingKeys(draftKey: string): ReadonlyArray<PastedKey> {
  return useSyncExternalStore(subscribe, () => pendingKeys(draftKey));
}
