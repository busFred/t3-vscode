import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import type { CodeTheme } from "../shared/codeTheme";
import { highlightedLanguage, type CodeLines } from "../shared/codeColors";
import { bridge, Methods } from "./bridge-client";
import { keepRanges } from "./keepRanges";

type Engine = typeof import("./highlight");
let engine: Promise<Engine> | null = null;
function loadEngine(): Promise<Engine> {
  // A browser page has no such address of its own, so the checks serve the file at the root.
  const url = document.body.dataset.highlightUrl ?? new URL("/highlight/index.js", window.location.href).href;
  return engine ??= (import(/* @vite-ignore */ url) as Promise<Engine>).catch((cause: unknown) => { engine = null; throw cause; });
}

let theme: CodeTheme | null = null, themeId: string | null = null, watching = false;
const listeners = new Set<() => void>();
async function readTheme() {
  const id = document.body.dataset.vscodeThemeId ?? "";
  if (id === themeId) return;
  themeId = id;
  const found = await bridge.request<Partial<CodeTheme> | null>(Methods.codeTheme, { id }).catch(() => null);
  if (themeId !== id) return;
  // Anything but a theme leaves code as plain as it was.
  theme = found && Array.isArray(found.tokenColors) ? found as CodeTheme : null;
  listeners.forEach((listener) => listener());
}
function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  if (!watching) { watching = true; new MutationObserver(() => void readTheme()).observe(document.body, { attributes: true, attributeFilter: ["data-vscode-theme-id"] }); void readTheme(); }
  return () => { listeners.delete(listener); };
}

const KEPT = 300;
/** Per theme, so a block that comes back into the virtualized transcript is drawn in color at once. */
const kept = new WeakMap<CodeTheme, Map<string, CodeLines | null>>();
function keptFor(of: CodeTheme) { let map = kept.get(of); if (!map) kept.set(of, map = new Map()); return map; }

let queue: Promise<unknown> = Promise.resolve();
/** Lets the page draw and answer a key between two pieces of work. */
const pause = () => new Promise<void>((resolve) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(null); });
function requestColors(code: string, language: string, of: CodeTheme, wanted: () => boolean): Promise<CodeLines | null | undefined> {
  const key = `${language}\0${code}`;
  const work = queue.then(async () => {
    const map = keptFor(of), known = map.get(key);
    if (known !== undefined || !wanted()) return known;
    let lines: CodeLines | null = null;
    // An unknown language, or a grammar that fails, stays plain; a highlighter that did not load is tried again by the next block.
    const loaded = await loadEngine().catch(() => null);
    if (!wanted()) return undefined;
    if (!loaded) return null;
    // A chat that was left ends the work at its next piece, so what is shown now comes to its turn.
    const goOn = async () => { await pause(); if (!wanted()) throw new Error("No longer wanted."); };
    try { lines = await loaded.color(code, language, of, goOn); } catch { if (!wanted()) return undefined; lines = null; }
    map.set(key, lines); if (map.size > KEPT) map.delete(map.keys().next().value!);
    await pause();
    return lines;
  });
  queue = work.catch(() => undefined);
  return work;
}

/** The colors of a finished block, or null while it is plain. The former colors stay until those of a new theme are there. */
export function useCodeColors(element: RefObject<HTMLElement | null>, code: string, language: string | undefined, finished: boolean): CodeLines | null {
  const current = useSyncExternalStore(subscribeTheme, () => theme);
  const name = finished ? highlightedLanguage(language, code) : null, key = name === null ? null : `${name}\0${code}`;
  const [shown, setShown] = useState<{ readonly key: string; readonly of: CodeTheme; readonly lines: CodeLines | null } | null>(() => {
    const lines = current && key !== null ? keptFor(current).get(key) : undefined;
    return lines === undefined ? null : { key: key!, of: current!, lines };
  });
  useEffect(() => {
    if (!current || name === null || key === null || (shown?.key === key && shown.of === current)) return;
    let wanted = true;
    void requestColors(code, name, current, () => wanted).then((lines) => {
      if (!wanted || lines === undefined) return;
      const show = () => flushSync(() => setShown({ key, of: current, lines }));
      if (element.current) keepRanges([element.current], show); else show();
    });
    return () => { wanted = false; };
  }, [current, key]);
  return current && shown?.key === key ? shown.lines : null;
}
