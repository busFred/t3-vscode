import { useSyncExternalStore } from "react";

/** What a reader turned on for a block, by its text: it survives the virtualized transcript unmounting the row. */
export function textFlags() {
  const on = new Set<string>(), listeners = new Map<string, Set<() => void>>();
  const subscribe = (key: string, listener: () => void) => {
    const group = listeners.get(key) ?? new Set(); listeners.set(key, group); group.add(listener);
    return () => { group.delete(listener); if (!group.size) listeners.delete(key); };
  };
  return {
    set(key: string, value: boolean): void {
      if (value === on.has(key)) return;
      if (value) on.add(key); else on.delete(key);
      for (const listener of listeners.get(key) ?? []) listener();
    },
    use: (key: string): boolean => useSyncExternalStore((listener) => subscribe(key, listener), () => on.has(key)),
  };
}
/** Blocks wrap unless the reader turned it off. */
export const unwrappedCode = textFlags();
/** Diagrams shown as their source. */
export const diagramSource = textFlags();
/** Figures shown as the table of their numbers. */
export const figureNumbers = textFlags();
