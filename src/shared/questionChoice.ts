/**
 * An option and own words live together: picking never touches the text, typing never clears the option, and both are sent.
 * T3's own helpers let one replace the other, so they are only used for what stands alone.
 */
import { getQuestionAnswerText } from "@t3tools/shared/questionAnswers";
import { normalizeSelectedOptionValues, resolvePendingUserInputAnswer, type PendingUserInputAnswer, type PendingUserInputDraftAnswer, type PendingUserInputQuestion } from "@t3tools/client-runtime/state/pending-user-input";

import { wordsWithOptionNotes, type OptionNotes } from "./optionNotes.js";

/** `noteFiles`: names of the files that stand under a note, by the option's value. */
type Draft = PendingUserInputDraftAnswer & { readonly notes?: OptionNotes; readonly noteFiles?: Readonly<Record<string, ReadonlyArray<string>>> };
/** An answer that must be an exact value, or that the agent filled in, takes none. */
export const takesNotes = (question: PendingUserInputQuestion): boolean => question.options.length > 0 && question.allowCustomAnswer !== false && question.initialAnswer === undefined;
/** Everything the user typed for a question. */
export const typedWords = (question: PendingUserInputQuestion, draft: Draft | undefined): string => {
  const words = draft?.customAnswer?.trim() ?? "";
  return takesNotes(question) ? wordsWithOptionNotes(question.options, draft?.notes ?? {}, draft?.noteFiles ?? {}, (value) => isOptionPicked(question, draft, value), words) : words;
};
/** An empty note is gone. */
export function noteOption(draft: Draft | undefined, value: string, text: string): Draft {
  const { notes: { [value]: _, ...others } = {}, ...rest } = draft ?? {}, notes = text ? { ...others, [value]: text } : others;
  return Object.keys(notes).length ? { ...rest, notes } : rest;
}
export const isOptionPicked = (question: PendingUserInputQuestion, draft: PendingUserInputDraftAnswer | undefined, value: string): boolean =>
  normalizeSelectedOptionValues(question, draft?.selectedOptionValues).includes(normalizeSelectedOptionValues(question, [value])[0]!);

/** Picks an option, or takes it back when it was picked, also where only one can be. */
export function pickOption(question: PendingUserInputQuestion, draft: Draft | undefined, value: string): Draft {
  const [option] = normalizeSelectedOptionValues(question, [value]), picked = normalizeSelectedOptionValues(question, draft?.selectedOptionValues);
  if (option === undefined) return draft ?? {};
  const next = picked.includes(option) ? picked.filter((entry) => entry !== option) : question.multiSelect ? [...picked, option] : [option];
  return withoutEmpty(draft?.customAnswer, next, draft?.notes);
}
export const typeWords = (question: PendingUserInputQuestion, draft: Draft | undefined, words: string): Draft =>
  question.allowCustomAnswer === false ? draft ?? {} : withoutEmpty(words, draft?.selectedOptionValues ?? [], draft?.notes);
const withoutEmpty = (customAnswer: string | undefined, selectedOptionValues: ReadonlyArray<string>, notes: OptionNotes | undefined): Draft => ({ ...(notes ? { notes } : {}), ...(customAnswer === undefined ? {} : { customAnswer }), ...(selectedOptionValues.length ? { selectedOptionValues } : {}) });

/**
 * What is sent, or null while the question still needs an answer. The option comes first, then the words, in the shape in which every
 * server already adds attached files to an answer: one more entry where several can be chosen, one more paragraph where only one can.
 * `byLabel`: the server takes option and words as one free text, so the agent has to read the label there, not a hidden value.
 * T3 Code's own app sends the same and shows the option by its label again.
 */
export function answerToSend(question: PendingUserInputQuestion, all: Draft | undefined, byLabel = false): PendingUserInputAnswer | null {
  const { notes: _notes, noteFiles: _files, ...own } = all ?? {}, noted = takesNotes(question) ? typedWords(question, all) : "", draft = all && (noted ? { ...own, customAnswer: noted } : own);
  const picked = normalizeSelectedOptionValues(question, draft?.selectedOptionValues);
  // A text the agent wrote into the field is no word of the user's until it was changed.
  const words = question.allowCustomAnswer === false || draft?.customAnswer === question.initialAnswer ? "" : draft?.customAnswer?.trim() ?? "";
  if (!picked.length) return resolvePendingUserInputAnswer(question, draft);
  const { customAnswer: _, ...choice } = draft ?? {}, chosen = resolvePendingUserInputAnswer(question, choice);
  if (!words) return chosen;
  if (question.multiSelect) return chosen === null && question.required && question.minSelections !== undefined ? null : [...picked, words];
  return `${byLabel ? question.options.find((option) => option.value === picked[0])?.label ?? picked[0]! : picked[0]!}\n\n${words}`;
}
/**
 * An answer as a person reads it: labels of the picked options, then the words. Newer servers got an option's value, older ones its label, and
 * the history does not say which. Where that leaves two readings, as when one option's label is another's value, the text stands as it was sent.
 */
export function readableAnswer(options: PendingUserInputQuestion["options"], answer: string): string {
  const read = (name: (option: PendingUserInputQuestion["options"][number]) => string) => options.filter((option) => answer === name(option) || answer.startsWith(`${name(option)}\n\n`)).map((option) => option.label + answer.slice(name(option).length));
  const readings = new Set([...read(({ label, value }) => value ?? label), ...read(({ label }) => label)]);
  return readings.size === 1 ? [...readings][0]! : answer;
}
export const shownAnswer = (options: PendingUserInputQuestion["options"], answer: unknown): string => Array.isArray(answer) ? answer.map((entry) => shownAnswer(options, entry)).join(", ") : readableAnswer(options, getQuestionAnswerText(answer));
