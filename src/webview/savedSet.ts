import { useCallback, useState } from "react";
import { bridge } from "./bridge-client";

/** A set of ids this view remembers over reloads, such as the closed projects of a list. */
export function useSavedSet(name: string) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => {
    const saved = bridge.readViewState<Record<string, unknown>>()?.[name];
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
  });
  const change = useCallback((edit: (next: Set<string>) => void) => setIds((previous) => {
    const next = new Set(previous);
    edit(next);
    // Ids of what is long gone must not pile up.
    bridge.saveViewState({ ...bridge.readViewState<Record<string, unknown>>(), [name]: [...next].slice(-500) });
    return next;
  }), [name]);
  const toggle = useCallback((id: string) => change((next) => { if (!next.delete(id)) next.add(id); }), [change]);
  const add = useCallback((more: ReadonlyArray<string>) => change((next) => { for (const id of more) next.add(id); }), [change]);
  return [ids, toggle, add] as const;
}
