/** From when the box took the cursor in a visible tab. A reveal that is this late is none of ours any more. */
const REVEAL_MS = 1000;
/**
 * For text that comes with a reveal of this tab. VS Code then takes the focus to its own frame, maybe after the box took the cursor, and
 * does not always pass it on: no focus event follows, only the loss. So that one loss is answered. What the user does ends the wish: a key,
 * a click, another tab or chat.
 */
export function keepCursor(input: { readonly isConnected: boolean; focus(): void }): () => void {
  const wish = new AbortController(), { signal } = wish, end = () => wish.abort();
  let lost = false;
  const take = () => { requestAnimationFrame(() => {
    if (signal.aborted) return;
    if (!input.isConnected) { end(); return; }
    input.focus();
    if (lost && document.hasFocus()) end();
  }); };
  window.addEventListener("blur", () => { lost = true; take(); }, { signal });
  window.addEventListener("focus", take, { signal });
  document.addEventListener("visibilitychange", () => { if (document.hidden) end(); else take(); }, { signal });
  for (const type of ["keydown", "pointerdown"]) window.addEventListener(type, end, { signal, capture: true });
  // A hidden tab draws no frame, so the time starts once it shows.
  requestAnimationFrame(() => { const timer = setTimeout(end, REVEAL_MS); signal.addEventListener("abort", () => clearTimeout(timer)); });
  return end;
}
