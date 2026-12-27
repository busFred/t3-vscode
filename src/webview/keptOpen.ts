import { useCallback, useRef, useSyncExternalStore } from "react";
import type { ThreadSummary } from "../shared/bridge";
import { closeKeptOpen, readKeptOpen, turnKeptOpen, type KeptOpen } from "../shared/keptOpen";
import { bridge } from "./bridge-client";

// VS Code keeps a view's state for each window over a restart, also for one without a folder.
let kept = readKeptOpen(bridge.readViewState<{ openSessions?: unknown }>()?.openSessions);
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

const keep = (next: KeptOpen) => {
  kept = next;
  bridge.saveViewState({ ...bridge.readViewState<Record<string, unknown>>(), openSessions: kept });
  listeners.forEach((listener) => listener());
};

/** Which sessions and groups of a list are open: only what the user turned, never what is shown or arrives. */
export function useKeptOpen(threads: ReadonlyArray<ThreadSummary>) {
  const current = useSyncExternalStore(subscribe, () => kept), listed = useRef(threads); listed.current = threads;
  const turn = useCallback((session: string, row: string, open: boolean) => {
    keep(turnKeptOpen(kept, session, row, open, new Set(listed.current.map(({ id }) => id)), Date.now()));
  }, []);
  const close = useCallback((sessions: Iterable<string>) => keep(closeKeptOpen(kept, new Set(sessions))), []);
  return { kept: current, turn, close, isOpen: (session: string, row = "", start = false): boolean => current[session]?.rows[row] ?? start };
}
