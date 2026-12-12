/**
 * T3 Code's digit shortcuts for a waiting question: 1–9 pick that option. A digit typed into a text
 * field stays text, so the composer and answer fields keep their keys; picking only selects.
 */

/** The option index a key picks, or null when the key is not an option shortcut. */
export function questionOptionIndex(event: { readonly key: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean; readonly defaultPrevented: boolean }, optionCount: number): number | null {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !/^[1-9]$/.test(event.key)) return null;
  const index = Number(event.key) - 1;
  return index < Math.min(optionCount, 9) ? index : null;
}

// Option radios and checkboxes are not text fields, so a digit there picks an option of their question.
const KEEPS_ITS_KEYS = [
  "textarea", "select", "input:not([type=radio]):not([type=checkbox]):not([type=button]):not([type=submit])",
  '[contenteditable=""]', '[contenteditable="true"]', '[contenteditable="plaintext-only"]', '[role="textbox"]',
  '[role="dialog"]', '[aria-modal="true"]', '[role="menu"]', '[role="combobox"]', '[role="listbox"]',
].join(",");
/** Text fields and open popups keep typed keys, such as digits and Ctrl+Enter, for themselves. */
export function keepsTypedKeys(target: unknown): boolean {
  return typeof (target as { closest?: unknown } | null)?.closest === "function" && (target as Element).closest(KEEPS_ITS_KEYS) !== null;
}

/** Digits answer the question focus is in; otherwise the first question that offers options. */
export function digitShortcutQuestion<Question extends { readonly id: string; readonly options: ReadonlyArray<unknown> }>(questions: ReadonlyArray<Question>, focusedQuestionId: string | null): Question | undefined {
  const focused = questions.find((question) => question.id === focusedQuestionId && question.options.length);
  return focused ?? questions.find((question) => question.options.length);
}
