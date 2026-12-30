import { own, type OptionNotes } from "./optionNotes.js";
import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
/** What was typed and chosen for one question. */
export type HeldChoice = Pick<PendingUserInputDraftAnswer, "customAnswer" | "selectedOptionValues"> & { /** Beside single options, by their values. */ readonly notes?: OptionNotes };
export interface HeldFile { readonly key: string; readonly question: string; readonly name: string; readonly type: string; /** It stands under the note on this option. */ readonly option?: string }
/** Names of the files under notes of one question, for its answer. */
export function noteFiles(files: ReadonlyArray<HeldFile>, question: string): { readonly noteFiles?: Readonly<Record<string, ReadonlyArray<string>>> } {
  const all = new Map<string, string[]>();
  for (const file of files) if (file.question === question && file.option !== undefined) all.set(file.option, [...all.get(file.option) ?? [], file.name]);
  return all.size ? { noteFiles: Object.fromEntries(all) } : {};
}
/** `mine` was made from `from` without knowing `theirs`: what it did not touch is as they have it. `several`: each option is one of its own. */
export function mergeChoice(from: HeldChoice, mine: HeldChoice, theirs: HeldChoice, several: boolean): HeldChoice {
  const pick = <Value>(was: Value, is: Value, there: Value): Value => JSON.stringify(was) === JSON.stringify(is) ? there : is;
  const was = from.selectedOptionValues ?? [], is = mine.selectedOptionValues ?? [], there = theirs.selectedOptionValues ?? [];
  const customAnswer = pick(from.customAnswer, mine.customAnswer, theirs.customAnswer), picked = several ? [...there.filter((option) => is.includes(option) || !was.includes(option)), ...is.filter((option) => !was.includes(option) && !there.includes(option))] : pick(was, is, there);
  const notes = [...new Set([from, theirs, mine].flatMap((choice) => Object.keys(choice.notes ?? {})))].flatMap((option) => { const note = pick(own(from.notes, option), own(mine.notes, option), own(theirs.notes, option)); return note === undefined ? [] : [[option, note] as const]; });
  return { ...(customAnswer === undefined ? {} : { customAnswer }), ...(picked.length ? { selectedOptionValues: picked } : {}), ...(notes.length ? { notes: Object.fromEntries(notes) } : {}) };
}
/** A half-finished answer as the extension has it. A view shows it and sends edits; it keeps nothing of its own. */
export interface HeldAnswer {
  /** Raised by every change of what would be sent. */
  readonly revision: number;
  /** The question shown last. */
  readonly index: number;
  readonly answers: Readonly<Record<string, HeldChoice>>;
  /** `missing`: a reload does not keep files, only their names. */
  readonly files: ReadonlyArray<HeldFile & { readonly missing?: true }>;
  readonly sending?: true;
  /** A send got no reply from the server. */
  readonly unsure?: true;
}
/** For the chat shown: with fork features on, or while it has a half-finished answer. */
export interface Answering {
  /** The chat's machine. Every edit names it, so nothing lands on another one. */
  readonly machine: string;
  /** Its T3 Code takes files in answers. */
  readonly files?: true;
  /** Its T3 Code can open a closed question again. */
  readonly reopen?: true;
  /** By the first request of their question. */
  readonly held: Readonly<Record<string, HeldAnswer>>;
}
export type AnswerEdit =
  | { readonly type: "answer"; readonly question: string; readonly answer: HeldChoice; /** What it was made from, for a view that kept it. */ readonly from?: HeldChoice }
  | { readonly type: "add"; readonly file: HeldFile; readonly base64: string; /** Keys of the files added after it, which it stands before. */ readonly before?: ReadonlyArray<string> }
  | { readonly type: "remove"; readonly key: string }
  | { readonly type: "show"; readonly index: number };
/** With this file at its place, and never twice. */
export function withFile<File extends { readonly key: string }>(files: ReadonlyArray<File>, file: File, before: ReadonlyArray<string> = []): ReadonlyArray<File> {
  const others = files.filter(({ key }) => key !== file.key), at = others.findIndex(({ key }) => before.includes(key));
  return at < 0 ? [...others, file] : [...others.slice(0, at), file, ...others.slice(at)];
}
export const holdsAnything = (answer: HeldAnswer | undefined): answer is HeldAnswer => !!answer && (answer.files.some((file) => !file.missing) || Object.values(answer.answers).some((entry) => !!entry.customAnswer?.trim() || !!entry.selectedOptionValues?.length || Object.keys(entry.notes ?? {}).length > 0));
const isText = (value: unknown): value is string => typeof value === "string";
/** From a renderer, so checked. */
export function parseAnswerEdit(value: unknown): AnswerEdit {
  const edit = (value ?? {}) as Record<string, unknown>;
  if (edit.type === "answer" && isText(edit.question)) {
    const { customAnswer, selectedOptionValues, notes } = (edit.answer ?? {}) as Record<string, unknown>;
    if ((customAnswer === undefined || isText(customAnswer)) && (selectedOptionValues === undefined || Array.isArray(selectedOptionValues) && selectedOptionValues.every(isText)) && (notes === undefined || typeof notes === "object" && notes !== null && !Array.isArray(notes) && Object.values(notes).every(isText)))
      return { type: "answer", question: edit.question, answer: { ...(isText(customAnswer) ? { customAnswer } : {}), ...(selectedOptionValues ? { selectedOptionValues: selectedOptionValues as string[] } : {}), ...(notes ? { notes: notes as OptionNotes } : {}) } };
  }
  const file = edit.file as Record<string, unknown> | undefined;
  if (edit.type === "add" && file && isText(file.key) && isText(file.question) && isText(file.name) && isText(file.type) && isText(edit.base64) && (file.option === undefined || isText(file.option)) && (edit.before === undefined || Array.isArray(edit.before) && edit.before.every(isText))) return { type: "add", base64: edit.base64, ...(edit.before ? { before: edit.before as string[] } : {}), file: { key: file.key, question: file.question, name: file.name, type: file.type, ...(isText(file.option) ? { option: file.option } : {}) } };
  if (edit.type === "remove" && isText(edit.key)) return { type: "remove", key: edit.key };
  if (edit.type === "show" && Number.isSafeInteger(edit.index) && Number(edit.index) >= 0) return { type: "show", index: Number(edit.index) };
  throw new Error("Invalid answer.");
}
/** What the person wrote in these edits, to copy. */
export function answerWords(edits: ReadonlyArray<Exclude<AnswerEdit, { type: "show" }>>): string {
  return edits.flatMap((edit) => edit.type === "answer" ? [edit.answer.customAnswer, ...Object.values(edit.answer.notes ?? {})] : []).filter((words) => words?.trim()).join("\n\n");
}
