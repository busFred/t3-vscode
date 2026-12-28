/** A field's text and what is selected in it. */
export interface Shot { readonly text: string; readonly start: number; readonly end: number; /** Set when it was selected towards its start. */ readonly backward?: true }
type Selected = Omit<Shot, "text">;
/** Pictures of an answer that joined it, or left it, with a step. */
export interface PictureMove { readonly keys: ReadonlyArray<string>; readonly joins: boolean }
/** One undo step: at `at`, `out` became `into`. `kind`: what goes on with it, as typing with typing. */
interface Step { readonly pictures?: PictureMove; readonly at: number; readonly out: string; readonly into: string; readonly before: Selected; readonly after: Selected; readonly kind: string }
/** `done`: how many of the steps are in `text`; the rest can be redone. `row`: the last one was just made, so typing can go on with it. */
export interface History { readonly text: string; readonly steps: ReadonlyArray<Step>; readonly done: number; readonly row?: true }
const MAX_STEPS = 150, MAX_CHARACTERS = 1_000_000;

const selected = ({ start, end, backward }: Selected): Selected => ({ start, end, ...(backward ? { backward } : {}) });
const forth = (text: string, { at, out, into }: Pick<Step, "at" | "out" | "into">) => text.slice(0, at) + into + text.slice(at + out.length);
const back = (text: string, { at, out, into }: Step) => forth(text, { at, out: into, into: out });
/** Typed letters in a row, and erased ones, are one step. A new word begins a new one. */
function kindOf(inputType: string, before: Shot, after: Shot): string {
  if (before.start !== before.end) return "";
  if (inputType === "insertText" && after.text.length === before.text.length + 1) return /\S/u.test(after.text[before.start] ?? "") ? "letters" : "space";
  return inputType === "deleteContentBackward" || inputType === "deleteContentForward" || inputType === "deleteByDrag" ? inputType : "";
}
const goesOn = (last: string, kind: string, inputType: string) => kind !== "" && (last === kind || last === "letters" && kind === "space") || last === "deleteByDrag" && inputType === "insertFromDrop";

/** What a history is after one more edit. After a text that something else changed in between it begins anew. */
export function noteEdit(known: History | undefined, before: Shot, after: Shot, inputType = "", pictures?: PictureMove): History {
  const history = known?.text === before.text ? known : { text: before.text, steps: [], done: 0 };
  if (before.text === after.text && !pictures) return history;
  const steps = history.steps.slice(0, history.done), kind = pictures ? "" : kindOf(inputType, before, after), last = steps.at(-1);
  // After an undo, a redo or a click elsewhere it is another row.
  const joined = last && history.row && last.after.start === before.start && last.after.end === before.end && goesOn(last.kind, kind, inputType) ? steps.pop() : undefined;
  const from = joined ? back(before.text, joined) : before.text, to = after.text, shorter = Math.min(from.length, to.length); let at = 0, end = 0;
  while (at < shorter && from[at] === to[at]) at += 1;
  while (end < shorter - at && from[from.length - 1 - end] === to[to.length - 1 - end]) end += 1;
  steps.push({ at, out: from.slice(at, from.length - end), into: to.slice(at, to.length - end), before: joined?.before ?? selected(before), after: selected(after), kind, ...(pictures ? { pictures } : {}) });
  let kept = steps.length, characters = 0;
  while (kept > 0 && steps.length - kept < MAX_STEPS) { const { out, into } = steps[kept - 1]!; characters += out.length + into.length; if (characters > MAX_CHARACTERS && kept < steps.length) break; kept -= 1; }
  return { text: to, steps: steps.slice(kept), done: steps.length - kept, row: true };
}
/** One step back or forth, or null when there is none for this text. */
export function stepHistory(history: History | undefined, text: string, redo: boolean): { readonly history: History; readonly shot: Shot; readonly pictures?: PictureMove } | null {
  const step = history?.text === text ? history.steps[redo ? history.done : history.done - 1] : undefined;
  if (!history || !step) return null;
  const next = redo ? forth(text, step) : back(text, step);
  return { history: { text: next, steps: history.steps, done: history.done + (redo ? 1 : -1) }, shot: { text: next, ...(redo ? step.after : step.before) }, ...(step.pictures ? { pictures: { keys: step.pictures.keys, joins: step.pictures.joins === redo } } : {}) };
}
