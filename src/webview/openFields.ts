/** While a description, a comment or a number is being written, what comes in by itself waits: it could take away the label that the words are for. */
import { useLayoutEffect, useSyncExternalStore } from "react";

const open = new Set<object>(), listeners = new Set<() => void>();
const tell = () => { for (const listener of [...listeners]) listener(); };
export const fieldIsOpen = (): boolean => open.size > 0;
export function onOpenFields(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
export async function fieldsClosed(): Promise<void> { while (fieldIsOpen()) await new Promise<void>((resolve) => { const stop = onOpenFields(() => { stop(); resolve(); }); }); }
export const useFieldIsOpen = (): boolean => useSyncExternalStore(onOpenFields, fieldIsOpen);
/** For as long as the component is there and `active`. */
export function useHoldsIncoming(active = true): void {
  // The field is only known to be open once it is drawn, and closed once it is gone.
  useLayoutEffect(() => { if (!active) return; const field = {}; open.add(field); tell(); return () => { open.delete(field); tell(); }; }, [active]);
}
