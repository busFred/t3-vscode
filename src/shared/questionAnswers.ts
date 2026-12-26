import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
/** What was typed and chosen for a question, by the question's id. */
export type QuestionAnswers = Readonly<Record<string, Pick<PendingUserInputDraftAnswer, "customAnswer" | "selectedOptionValues">>>;
export interface KeptAnswerFile { readonly key: string; readonly question: string; readonly name: string; readonly type: string }
export interface KeptAnswer {
  /** The question shown last. */
  readonly index: number;
  readonly answers: QuestionAnswers;
  /** The questions' own words, to stand above an answer that ends up in the message box. */
  readonly questions: Readonly<Record<string, string>>;
}
export interface LoadedAnswer extends KeptAnswer { readonly files: ReadonlyArray<KeptAnswerFile & { readonly base64: string }> }
/** Unsent answers of the chat shown, by the first request of their question. */
export interface AnswerDrafts {
  /** Open questions with something kept, and how many files of it. */
  readonly files: Readonly<Record<string, number>>;
  /** Closed without these answers, and not to be opened again: they belong in the message box. */
  readonly left: ReadonlyArray<string>;
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** Bounded and checked: it comes from a renderer or from disk. */
export function parseKeptAnswer(value: unknown): KeptAnswer | null {
  if (!isRecord(value) || !Number.isInteger(value.index) || Number(value.index) < 0 || !isRecord(value.answers) || !isRecord(value.questions) || Object.keys(value.answers).length > 50) return null;
  const answers: Record<string, QuestionAnswers[string]> = {};
  for (const [id, answer] of Object.entries(value.answers)) {
    if (!isRecord(answer)) return null;
    const { customAnswer, selectedOptionValues } = answer;
    if (customAnswer !== undefined && typeof customAnswer !== "string" || selectedOptionValues !== undefined && !(Array.isArray(selectedOptionValues) && selectedOptionValues.every((entry) => typeof entry === "string"))) return null;
    answers[id] = { ...(customAnswer ? { customAnswer } : {}), ...(selectedOptionValues?.length ? { selectedOptionValues: selectedOptionValues as string[] } : {}) };
  }
  return { index: Number(value.index), answers, questions: Object.fromEntries(Object.entries(value.questions).filter((entry): entry is [string, string] => typeof entry[1] === "string").map(([id, text]) => [id, text.slice(0, 4000)])) };
}
export const hasAnswer = (answers: QuestionAnswers): boolean => Object.values(answers).some((answer) => !!answer.customAnswer?.trim() || !!answer.selectedOptionValues?.length);
/** The typed answers as paragraphs, each under its question. */
export function answerParagraphs({ answers, questions }: KeptAnswer, withFiles: ReadonlySet<string>): string[] {
  return [...new Set([...Object.keys(answers), ...withFiles])].flatMap((id) => {
    const text = answers[id]?.customAnswer?.trim(), question = questions[id]?.trim();
    if (!text && !withFiles.has(id)) return [];
    return [[question ? question.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n") : "", text ?? ""].filter(Boolean).join("\n\n")].filter(Boolean);
  });
}
