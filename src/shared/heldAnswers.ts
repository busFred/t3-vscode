import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
/** What was typed and chosen for one question. */
export type HeldChoice = Pick<PendingUserInputDraftAnswer, "customAnswer" | "selectedOptionValues">;
export interface HeldFile { readonly key: string; readonly question: string; readonly name: string; readonly type: string }
/** A half-finished answer as the extension has it. A view shows it and sends edits; it keeps nothing of its own. */
export interface HeldAnswer {
  /** Raised by every change of what would be sent. */
  readonly revision: number;
  /** The question shown last. */
  readonly index: number;
  readonly answers: Readonly<Record<string, HeldChoice>>;
  readonly files: ReadonlyArray<HeldFile & { readonly error?: string }>;
  readonly sending?: true;
  /** A send ended without an answer from the server. */
  readonly unsure?: true;
  /** Without a folder the window has no storage of its own, so its files go with it. */
  readonly memory?: true;
}
export type AnswerEdit =
  | { readonly type: "answer"; readonly question: string; readonly asked: string; readonly answer: HeldChoice }
  | { readonly type: "add"; readonly file: HeldFile; readonly asked: string; readonly base64: string }
  | { readonly type: "remove"; readonly key: string }
  | { readonly type: "show"; readonly index: number };
export const holdsAnything = (answer: HeldAnswer | undefined): answer is HeldAnswer => !!answer && (answer.files.length > 0 || Object.values(answer.answers).some((entry) => !!entry.customAnswer?.trim() || !!entry.selectedOptionValues?.length));
const isText = (value: unknown): value is string => typeof value === "string";
/** From a renderer, so checked. */
export function parseAnswerEdit(value: unknown): AnswerEdit {
  const edit = (value ?? {}) as Record<string, unknown>, asked = isText(edit.asked) ? edit.asked.slice(0, 4000) : "";
  if (edit.type === "answer" && isText(edit.question)) {
    const { customAnswer, selectedOptionValues } = (edit.answer ?? {}) as Record<string, unknown>;
    if ((customAnswer === undefined || isText(customAnswer)) && (selectedOptionValues === undefined || Array.isArray(selectedOptionValues) && selectedOptionValues.every(isText)))
      return { type: "answer", question: edit.question, asked, answer: { ...(isText(customAnswer) ? { customAnswer } : {}), ...(selectedOptionValues ? { selectedOptionValues: selectedOptionValues as string[] } : {}) } };
  }
  const file = edit.file as Record<string, unknown> | undefined;
  if (edit.type === "add" && file && isText(file.key) && isText(file.question) && isText(file.name) && isText(file.type) && isText(edit.base64)) return { type: "add", asked, base64: edit.base64, file: { key: file.key, question: file.question, name: file.name, type: file.type } };
  if (edit.type === "remove" && isText(edit.key)) return { type: "remove", key: edit.key };
  if (edit.type === "show" && Number.isSafeInteger(edit.index) && Number(edit.index) >= 0) return { type: "show", index: Number(edit.index) };
  throw new Error("Invalid answer.");
}
