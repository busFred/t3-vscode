/**
 * T3 Code's digit shortcuts for a waiting question: 1–9 pick that option. A digit typed into a text
 * field stays text, so the composer and answer fields keep their keys, and Alt+digit picks from there; picking only selects.
 */

interface Key { readonly key: string; readonly code?: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean; readonly defaultPrevented: boolean }
/** The option index a key picks, or null when the key is not an option shortcut. Alt+digit picks from inside a text field too; Alt can change `key`. */
export function questionOptionIndex(event: Key, optionCount: number): number | null {
  const digit = event.altKey ? /^(?:Digit|Numpad)([1-9])$/.exec(event.code ?? "")?.[1] : /^[1-9]$/.exec(event.key)?.[0];
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || digit === undefined) return null;
  const index = Number(digit) - 1;
  return index < Math.min(optionCount, 9) ? index : null;
}
/** A key pressed beside the answer field: it picks an option, belongs into the field as text, or neither. Once the field has text a digit is text too. */
export function keyBesideAnswer(event: Key & { readonly target: unknown; readonly isComposing?: boolean }, optionCount: number, words: string | null): { readonly pick: number } | "type" | null {
  const pick = questionOptionIndex(event, optionCount);
  if (pick !== null && event.altKey) return { pick };
  if (event.defaultPrevented || event.isComposing || keepsTypedKeys(event.target)) return null;
  if (!words?.trim() && optionCount > 0 && /^[0-9]$/.test(event.key)) return pick === null ? null : { pick };
  // Space presses the button or option it is on.
  const pressed = event.key === " " && (!words?.trim() || !!(event.target as Partial<Element> | null)?.closest?.("button, input, label, summary, a"));
  return words !== null && !event.ctrlKey && !event.metaKey && !event.altKey && !pressed && [...event.key].length === 1 ? "type" : null;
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
