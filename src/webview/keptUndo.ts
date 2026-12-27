import { useRef, type FocusEvent, type FormEvent } from "react";
import { insertNatively } from "./markdownField";

/** One native edit: at `at`, `out` became `into`. */
interface Step { readonly at: number; readonly out: string; readonly into: string }
/** `done`: how many of the steps are in `text`; the rest can be redone. */
interface History { text: string; steps: Step[]; done: number }
const histories = new Map<string, History>(), MAX_STEPS = 150, MAX_FIELDS = 40;

export function stepBetween(before: string, after: string): Step {
  const shorter = Math.min(before.length, after.length); let at = 0, end = 0;
  while (at < shorter && before[at] === after[at]) at += 1;
  while (end < shorter - at && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return { at, out: before.slice(at, before.length - end), into: after.slice(at, after.length - end) };
}
const forth = (text: string, { at, out, into }: Step) => text.slice(0, at) + into + text.slice(at + out.length);
const back = (text: string, { at, out, into }: Step) => forth(text, { at, out: into, into: out });

/** What a history is after one more input event. A text that something else changed in between begins anew. */
export function noteStep(known: History | undefined, before: string, after: string, inputType: string): History {
  const history = known?.text === before ? known : { text: before, steps: [], done: 0 }, { steps, done } = history;
  if (inputType === "historyUndo" || inputType === "historyRedo") {
    // The browser sometimes takes two letters as one.
    const undo = inputType === "historyUndo"; let text = before, at = done;
    while (undo ? at > 0 : at < steps.length) { text = undo ? back(text, steps[at -= 1]!) : forth(text, steps[at++]!); if (text === after) return { text, steps, done: at }; }
    return { text: after, steps: [], done: 0 };
  }
  const next = [...steps.slice(0, done), stepBetween(before, after)].slice(-MAX_STEPS);
  return { text: after, steps: next, done: next.length };
}

/** Makes the edits again in a new field, as native ones, so the browser can undo them. Nobody else hears of it. */
function replay(field: HTMLTextAreaElement, { text, steps, done }: History): void {
  const { selectionStart, selectionEnd, scrollTop } = field, quiet = (event: Event) => event.stopImmediatePropagation();
  const put = (value: string) => Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
  window.addEventListener("input", quiet, true); window.addEventListener("beforeinput", quiet, true);
  try {
    put(steps.slice(0, done).reduceRight(back, text));
    for (const { at, out, into } of steps) insertNatively(field, at, at + out.length, into);
    for (let left = steps.length - done; left > 0; left -= 1) document.execCommand("undo");
  } finally { window.removeEventListener("input", quiet, true); window.removeEventListener("beforeinput", quiet, true); }
  if (field.value !== text) put(text);
  field.setSelectionRange(selectionStart, selectionEnd); field.scrollTop = scrollTop;
}

/**
 * An undo of its own for a text field that comes and goes. The browser has one undo order for the whole page and forgets a field that
 * is taken out or moved. One that only hides would instead take the undo of the box in use. So a new field gets its edits back when
 * the user goes into it.
 */
export function useKeptUndo(id: string, value: string) {
  const ready = useRef<EventTarget | null>(null), shown = useRef(value); shown.current = value;
  return {
    onFocus: ({ currentTarget }: FocusEvent<HTMLTextAreaElement>): void => {
      if (ready.current === currentTarget) return;
      ready.current = currentTarget; const history = histories.get(id);
      if (history?.steps.length && history.text === currentTarget.value) replay(currentTarget, history); else histories.delete(id);
    },
    onInput: (event: FormEvent<HTMLTextAreaElement>): void => {
      const next = noteStep(histories.get(id), shown.current, event.currentTarget.value, (event.nativeEvent as InputEvent).inputType ?? "");
      shown.current = next.text; histories.delete(id); histories.set(id, next);
      if (histories.size > MAX_FIELDS) histories.delete(histories.keys().next().value!);
    },
  };
}
