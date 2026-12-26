import { createContext, useContext, useState, useSyncExternalStore } from "react";

/**
 * What a reader opened inside a row. With several columns the row at a seam is mounted twice, so its copies read this
 * from one place; with one column each row keeps its own state.
 */
export function createRowState() {
  const values = new Map<string, unknown>(), listeners = new Set<() => void>();
  return { subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, get: (key: string) => values.get(key),
    set: (key: string, value: unknown) => { if (values.has(key) && Object.is(values.get(key), value)) return; values.set(key, value); queueMicrotask(() => listeners.forEach((listener) => listener())); } };
}
export const RowStates = createContext<ReturnType<typeof createRowState> | null>(null);
const nothing = () => () => {};
/** `useState` for a row; `key` names the row and the state. */
export function useRowState<T>(key: string, initial: T): [T, (value: T | ((previous: T) => T)) => void] {
  const store = useContext(RowStates), [own, setOwn] = useState(initial);
  const shared = useSyncExternalStore(store?.subscribe ?? nothing, () => store?.get(key));
  const value = shared === undefined ? own : shared as T;
  return [value, (next) => { const resolved = typeof next === "function" ? (next as (previous: T) => T)(value) : next; setOwn(resolved); store?.set(key, resolved); }];
}
