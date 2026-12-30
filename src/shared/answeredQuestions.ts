/**
 * Answered questions as the chat shows them, by the rules of T3 Code's `session-logic.ts` and `AnsweredCard.tsx`: one button where the
 * answer was given, and where a question was asked that was answered later, the way there.
 */
import { answeredCard, answeredCardOfMessage, answeredCardWithQuestions, answeredQuestionText, answerMessageId, isAnswerMessageId, type AnsweredCard, type AnsweredQuestion } from "@t3tools/shared/agentText";
import { questionAnswerEntries, readableAnswer } from "@t3tools/shared/questionAnswers";
import type { TranscriptItem, WireTurnItem } from "./bridge.js";

export type QuestionItem = Extract<WireTurnItem, { readonly type: "user_input_request" }>;
type MessageItem = Extract<WireTurnItem, { readonly type: "user_message" }>;
/** What the agent gets as the answer: the message's id and its text. */
export interface GivenAnswer { readonly id: string; readonly text: string }
/** Where the question stands. Its row can be in a part of the history that is not loaded. */
export interface QuestionSource { readonly sourceThreadId: string; readonly itemId: string }
export interface AnsweredPlace {
  readonly as: "answer" | "asked";
  readonly card: AnsweredCard;
  readonly question: QuestionSource;
  readonly item?: QuestionItem;
  /** The message that carried the answer, when it stands there. */
  readonly message?: MessageItem;
  /** The answer as it goes to the agent, when it is known. The question keeps what was sent first. */
  readonly given?: GivenAnswer;
  /** For `asked`: the row of the answer, null while it waits for the turn to end. */
  readonly answerKey?: string | null;
}
type Row = Pick<TranscriptItem, "key" | "sourceThreadId" | "sourceItemId" | "item">;

/** The shared reader takes decoded items; of what differs on the wire it only hands the time on, which is not read here. */
const cardOf = (item: QuestionItem) => answeredCard(item as unknown as Parameters<typeof answeredCard>[0]);
const answerIdOf = (item: QuestionItem) => answerMessageId(item as unknown as Parameters<typeof answerMessageId>[0]);
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const withoutQuotes = (text: string) => oneLine(text.split("\n").filter((line) => !line.startsWith(">")).join("\n"));
const quoted = (text: string) => text.split("\n").map((line) => line === "" ? ">" : `> ${line}`).join("\n");
/** Whether the message says what the question holds. Another client can edit an answer that waits in the queue, which changes only the message. */
function saysAnswer({ text }: GivenAnswer, { id, questions, questionAnswer }: Pick<QuestionItem, "id" | "questions" | "questionAnswer">): boolean {
  if (!questionAnswer) return true;
  const replies = questionAnswerEntries(questionAnswer as Parameters<typeof questionAnswerEntries>[0], questions as Parameters<typeof questionAnswerEntries>[1]).flatMap(({ id, question = "", value, noneSelected, attachments }) => {
    const options = questions.find((entry) => entry.id === id)?.options ?? [], answer = noneSelected ? "None selected" : typeof value === "string" || Array.isArray(value) ? readableAnswer(options, value as string | string[]).trim() : "";
    return answer || attachments.length ? [{ answer, quote: quoted([question, ...(options.length ? [`Options: ${options.map(({ label }) => label).join(" · ")}`] : [])].join("\n\n")) }] : [];
  });
  // Given to an agent that waited, or by a server older than the quoted form, which can leave out the notes.
  if (questions.some(({ question }) => text.startsWith(`${question}\n`))) return replies.every(({ answer }) => answer === "None selected" || oneLine(text).includes(oneLine(answer.split("\n\n")[0]!)));
  const whole = `${replies.map(({ answer, quote }) => answer ? `${answer}\n\n${quote}` : quote).join("\n\n")}\n>\n> Asked in item ${id}`;
  return oneLine(text) === oneLine(whole) || !text.includes(replies.at(-1)?.quote ?? "") && withoutQuotes(text) === withoutQuotes(replies.map(({ answer }) => answer).join("\n\n"));
}
const HIDDEN = "\u0000";
/**
 * What the message alone tells. The shared reader gives up on a quote that can be the user's own or an earlier question without options. The last quote
 * is the agent's question for certain, so that one is read, and all before it stays in the answer as it was sent.
 */
export function cardOfAnswerText(message: GivenAnswer): AnsweredCard | null {
  const card = answeredCardOfMessage(message); if (card || !isAnswerMessageId(message.id)) return card;
  const lines = message.text.split("\n"), shown = (text: string) => text.replaceAll(HIDDEN, ""); let at = lines.length; while (at && lines[at - 1]!.startsWith(">")) at -= 1;
  const read = answeredCardOfMessage({ id: message.id, text: lines.map((line, index) => index < at && line.startsWith(">") ? HIDDEN + line : line).join("\n") });
  return read && { ...read, questions: read.questions.map((question) => ({ ...question, words: shown(question.words), options: question.options.map((option) => option.note === undefined ? option : { ...option, note: shown(option.note) }) })) };
}
/** What was answered: from the question, or from the message when that was changed since or is all there is. */
export function cardOfAnswer(given: GivenAnswer | undefined, asked: QuestionItem | undefined): AnsweredCard | null {
  if (!given) return asked ? cardOf(asked) : null; if (!asked?.questionAnswer) return cardOfAnswerText(given); if (saysAnswer(given, asked)) return cardOf(asked);
  const own = cardOf(asked)!, read = cardOfAnswerText(given);
  // Nothing of the question is left in the text: all of it is the answer.
  if (!read) return { ...own, questions: own.questions.map((question, index) => ({ ...question, words: index ? "" : given.text, noneSelected: false, options: question.options.map(({ note: _, ...option }) => ({ ...option, picked: false })) })) };
  return { ...read, answeredAt: own.answeredAt, questions: read.questions.map((question) => { const before = own.questions.find((entry) => entry.question === question.question); return before ? { ...question, id: before.id, ...(before.header === undefined ? {} : { header: before.header }), attachments: before.attachments } : question; }) };
}
/** An answer that came in the turn that asked shows on the question. An agent's answer that the question does not name stays its own. */
const standsOnQuestion = (message: MessageItem, item: QuestionItem) => item.runId === message.runId && (message.createdBy !== "agent" || item.answeredBy !== undefined);
const waitsInQueue = (message: MessageItem) => message.inputIntent === "queued_turn" && message.status === "pending";
/** What another row must hold to belong to this one; null for all other rows. */
export function answerIdOfRow({ item }: Pick<Row, "item">): string | null {
  return item.type === "user_input_request" ? item.questionAnswer ? answerIdOf(item) ?? null : null : item.type === "user_message" && isAnswerMessageId(item.messageId) ? item.messageId : null;
}
/** `merged`: the row is not shown, as the question shows its answer. `waiting`: the answer in the queue, which can be in no row yet. */
export function answeredPlace(row: Row, other: Row | undefined, waiting?: GivenAnswer): AnsweredPlace | "merged" | null {
  const { item } = row, source = (from: Row) => ({ sourceThreadId: from.sourceThreadId, itemId: from.sourceItemId ?? from.item.id }), givenIn = ({ messageId, text }: MessageItem): GivenAnswer => ({ id: messageId, text });
  if (item.type === "user_input_request") {
    const message = other?.item.type === "user_message" ? other.item : undefined, given = waiting ?? (message && givenIn(message)), card = item.questionAnswer ? cardOfAnswer(given, item) : null; if (!card?.questions.length) return null;
    const place = { card, question: source(row), item, ...(given ? { given } : {}) }, waits = !!waiting || !!message && waitsInQueue(message);
    return waits || message && !(standsOnQuestion(message, item) && saysAnswer(given!, item)) ? { as: "asked", ...place, answerKey: waits ? null : other!.key } : { as: "answer", ...place };
  }
  if (item.type !== "user_message" || !isAnswerMessageId(item.messageId)) return null;
  const asked = other?.item.type === "user_input_request" ? other.item : undefined, given = givenIn(item);
  if (asked && (waiting || waitsInQueue(item) || standsOnQuestion(item, asked) && saysAnswer(given, asked))) return "merged";
  const card = cardOfAnswer(given, asked);
  return card?.questions.length ? { as: "answer", card, question: asked ? source(other!) : { sourceThreadId: row.sourceThreadId, itemId: card.itemId }, ...(asked ? { item: asked } : {}), message: item, given } : null;
}
/** The same place with the whole question, instead of what the chat had of it. */
export function wholePlace(place: AnsweredPlace, item: QuestionItem): AnsweredPlace {
  const card = cardOfAnswer(place.given, item); return { ...place, item, card: card?.questions.length ? card : place.card };
}

const known = new WeakMap<TranscriptItem, { readonly other: TranscriptItem | undefined; readonly waiting: string | undefined; readonly row: TranscriptItem | null }>();
/** The rows with their places. `waiting`: the answers in the queue, their text by the message's id. One keeps its identity while nothing about it changed, and a chat without questions is given back as it is. */
export function withAnsweredQuestions(rows: ReadonlyArray<TranscriptItem>, waiting: ReadonlyMap<string, string>): ReadonlyArray<TranscriptItem> {
  const questions = new Map<string, TranscriptItem>(), answers = new Map<string, TranscriptItem>();
  for (const row of rows) { const id = answerIdOfRow(row); if (id) (row.item.type === "user_message" ? answers : questions).set(id, row); }
  if (!questions.size && !answers.size) return rows;
  return rows.flatMap((row) => {
    const id = answerIdOfRow(row); if (!id) return [row];
    const other = (row.item.type === "user_message" ? questions : answers).get(id), waits = waiting.get(id), before = known.get(row);
    if (before && before.other === other && before.waiting === waits) return before.row ? [before.row] : [];
    const place = answeredPlace(row, other, waits === undefined ? undefined : { id, text: waits }), next = place === "merged" ? null : place ? { ...row, answered: place } : row;
    known.set(row, { other, waiting: waits, row: next }); return next ? [next] : [];
  });
}

const answerOf = (question: AnsweredQuestion) => question.noneSelected ? "None selected" : answeredQuestionText(question);
/** What find reads and shows of it, in the parts in which mt3 counts them. */
export const answeredSegments = ({ as, card }: AnsweredPlace): ReadonlyArray<string> => card.questions.flatMap((question) => as === "asked" ? [question.question] : [question.question, answerOf(question)]).filter(Boolean);
export const answeredText = ({ card }: AnsweredPlace): string => answeredCardWithQuestions(card);
export const isQuestionAnswered = (question: AnsweredQuestion | undefined): boolean => !!question && (question.noneSelected || answeredQuestionText(question) !== "" || question.attachments.length > 0);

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
    title: single ? oneLine(first!.question) || first!.header || "Question" : as === "asked" ? `${questions.length} questions` : `${questions.length} questions answered`,
    answer: questions.map((question) => { const line = answerLine(question, answerFiles(place, question)); return single || !question.header ? line : `${question.header}: ${line}`; }).join(" · "),
  };
}
