/**
 * Answered questions as the chat shows them, by the rules of T3 Code's `session-logic.ts` and `AnsweredCard.tsx`: one button where the
 * answer was given, and where a question was asked that was answered later, the way there.
 */
import { answeredCard, answeredCardOfMessage, answeredCardWithQuestions, answeredQuestionText, answerMessageId, isAnswerMessageId, type AnsweredCard, type AnsweredQuestion } from "@t3tools/shared/agentText";
import type { TranscriptItem, WireTurnItem } from "./bridge.js";

export type QuestionItem = Extract<WireTurnItem, { readonly type: "user_input_request" }>;
type MessageItem = Extract<WireTurnItem, { readonly type: "user_message" }>;
/** Where the question stands. Its row can be in a part of the history that is not loaded. */
export interface QuestionSource { readonly sourceThreadId: string; readonly itemId: string }
export interface AnsweredPlace {
  readonly as: "answer" | "asked";
  readonly card: AnsweredCard;
  readonly question: QuestionSource;
  readonly item?: QuestionItem;
  /** The message that carried the answer, when it stands there. */
  readonly message?: MessageItem;
  /** For `asked`: the row of the answer, null while it waits for the turn to end. */
  readonly answerKey?: string | null;
}
type Row = Pick<TranscriptItem, "key" | "sourceThreadId" | "sourceItemId" | "item">;

/** The shared reader takes decoded items; of what differs on the wire it only hands the time on, which is not read here. */
const cardOf = (item: QuestionItem) => answeredCard(item as unknown as Parameters<typeof answeredCard>[0]);
const answerIdOf = (item: QuestionItem) => answerMessageId(item as unknown as Parameters<typeof answerMessageId>[0]);
/** An answer that came in the turn that asked shows on the question. An agent's answer that the question does not name stays its own. */
const standsOnQuestion = (message: MessageItem, item: QuestionItem) => item.runId === message.runId && (message.createdBy !== "agent" || item.answeredBy !== undefined);
const waitsInQueue = (message: MessageItem) => message.inputIntent === "queued_turn" && message.status === "pending";
/** What another row must hold to belong to this one; null for all other rows. */
export function answerIdOfRow({ item }: Pick<Row, "item">): string | null {
  return item.type === "user_input_request" ? item.questionAnswer ? answerIdOf(item) ?? null : null : item.type === "user_message" && isAnswerMessageId(item.messageId) ? item.messageId : null;
}
/** `merged`: the row is not shown, as the question shows its answer. */
export function answeredPlace(row: Row, other: Row | undefined, waiting = false): AnsweredPlace | "merged" | null {
  const { item } = row, source = (from: Row) => ({ sourceThreadId: from.sourceThreadId, itemId: from.sourceItemId ?? from.item.id });
  if (item.type === "user_input_request") {
    const card = cardOf(item), message = other?.item.type === "user_message" ? other.item : undefined; if (!card?.questions.length) return null;
    const waits = waiting || !!message && waitsInQueue(message);
    return waits || message && !standsOnQuestion(message, item) ? { as: "asked", card, question: source(row), item, answerKey: waits ? null : other!.key } : { as: "answer", card, question: source(row), item };
  }
  if (item.type !== "user_message") return null;
  const asked = other?.item.type === "user_input_request" ? other.item : undefined;
  if (asked && (waitsInQueue(item) || standsOnQuestion(item, asked))) return "merged";
  const card = answeredCardOfMessage({ id: item.messageId, text: item.text }, asked as unknown as Parameters<typeof answeredCardOfMessage>[1]);
  return card?.questions.length ? { as: "answer", card, question: asked ? source(other!) : { sourceThreadId: row.sourceThreadId, itemId: card.itemId }, ...(asked ? { item: asked } : {}), message: item } : null;
}

const known = new WeakMap<TranscriptItem, { readonly other: TranscriptItem | undefined; readonly waiting: boolean; readonly row: TranscriptItem | null }>();
/** The rows with their places. One keeps its identity while nothing about it changed, and a chat without questions is given back as it is. */
export function withAnsweredQuestions(rows: ReadonlyArray<TranscriptItem>, waiting: ReadonlySet<string>): ReadonlyArray<TranscriptItem> {
  const questions = new Map<string, TranscriptItem>(), answers = new Map<string, TranscriptItem>();
  for (const row of rows) { const id = answerIdOfRow(row); if (id) (row.item.type === "user_message" ? answers : questions).set(id, row); }
  if (!questions.size && !answers.size) return rows;
  return rows.flatMap((row) => {
    const id = answerIdOfRow(row); if (!id) return [row];
    const other = (row.item.type === "user_message" ? questions : answers).get(id), waits = waiting.has(id), before = known.get(row);
    if (before && before.other === other && before.waiting === waits) return before.row ? [before.row] : [];
    const place = answeredPlace(row, other, waits), next = place === "merged" ? null : place ? { ...row, answered: place } : row;
    known.set(row, { other, waiting: waits, row: next }); return next ? [next] : [];
  });
}

const answerOf = (question: AnsweredQuestion) => question.noneSelected ? "None selected" : answeredQuestionText(question);
/** What find reads and shows of it, in the parts in which mt3 counts them. */
export const answeredSegments = ({ as, card }: AnsweredPlace): ReadonlyArray<string> => card.questions.flatMap((question) => as === "asked" ? [question.question] : [question.question, answerOf(question)]).filter(Boolean);
export const answeredText = ({ card }: AnsweredPlace): string => answeredCardWithQuestions(card);
export const isQuestionAnswered = (question: AnsweredQuestion | undefined): boolean => !!question && (question.noneSelected || answeredQuestionText(question) !== "" || question.attachments.length > 0);

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
export type AnswerFile = AnsweredQuestion["attachments"][number];
/** A single question's files can be the message's own. */
export const answerFiles = ({ card, message }: AnsweredPlace, question: AnsweredQuestion): ReadonlyArray<Pick<AnswerFile, "id" | "name" | "mimeType" | "sizeBytes">> =>
  question.attachments.length || card.questions.length > 1 ? question.attachments : message?.attachments ?? [];
function answerLine(question: AnsweredQuestion, files: ReadonlyArray<{ readonly name: string }>): string {
  const picked = question.options.filter((option) => option.picked).map(({ label }) => label).join(", "), words = oneLine(question.words);
  const answer = question.noneSelected ? "None selected" : picked && words ? `${picked}, and “${words}”` : picked || words;
  // A file's label in the words names it already.
  return [answer, ...question.options.flatMap(({ note }) => note === undefined ? [] : oneLine(note)), ...files.map(({ name }) => name).filter((name) => !words.includes(name))].filter(Boolean).join(" · ");
}
/** The two lines of the button. */
export function answeredLines(place: AnsweredPlace): { readonly title: string; readonly answer: string } {
  const { card: { questions }, as } = place, [first] = questions, single = questions.length === 1;
  return {
    title: single ? oneLine(first!.question) : as === "asked" ? `${questions.length} questions` : `${questions.length} questions answered`,
    answer: questions.map((question) => { const line = answerLine(question, answerFiles(place, question)); return single || !question.header ? line : `${question.header}: ${line}`; }).join(" · "),
  };
}
