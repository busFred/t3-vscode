import { useCallback, useState } from "react";
import { bridge } from "./bridge-client";

/** A set of ids this view remembers over reloads, such as the closed projects of a list. */
export function useSavedSet(name: string) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => {
    const saved = bridge.readViewState<Record<string, unknown>>()?.[name];
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []);
  });
  const toggle = useCallback((id: string) => setIds((previous) => {
    const next = new Set(previous);
    if (!next.delete(id)) next.add(id);
    // Ids of what is long gone must not pile up.
    bridge.saveViewState({ ...bridge.readViewState<Record<string, unknown>>(), [name]: [...next].slice(-500) });
    return next;
  }), [name]);
  return [ids, toggle] as const;
}
