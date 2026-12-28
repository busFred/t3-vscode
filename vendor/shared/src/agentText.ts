import { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import type { UserInputAttachmentAnswerPayload } from "@t3tools/contracts/providerPolicy";
import type * as DateTime from "effect/DateTime";
import { composerContextProviderTextForDisplay } from "./composerContextReferences.ts";
import {
  questionAnswerEntries,
  readQuestionAnswer,
  splitOptionNotes,
  wordsWithOptionNotes,
} from "./questionAnswers.ts";

/**
 * Messages that T3 Code words for the agent, as a person reads them. Each function takes the
 * message's own record first and returns null for a text it does not know, which then shows as it
 * is: a person's words are never cut.
 */

const ANSWER_MESSAGE_PREFIX = "async-answer:";
const UNTIL_ANSWERED = "\n\nUntil you answer: ";
const OPTIONS = "Options: ";
const OPTION_SEPARATOR = " · ";

export interface AnsweredOption {
  readonly label: string;
  /** Known only from the card. */
  readonly description?: string;
  readonly picked: boolean;
  /** What the user wrote beside it, picked or not. */
  readonly note?: string;
}

/** One question of a card, and what the user answered. */
export interface AnsweredQuestion {
  readonly id: string;
  /** The question's short title; known only from the card. */
  readonly header?: string;
  /** Without the agent's assumption. */
  readonly question: string;
  /** What the agent went on with until the answer came. */
  readonly assumption?: string;
  readonly options: ReadonlyArray<AnsweredOption>;
  /** The user's own words. */
  readonly words: string;
  /** Nothing was picked in a question that allows that. */
  readonly noneSelected: boolean;
  /** The files of this answer; known only from the card, else they are the message's own. */
  readonly attachments: UserInputAttachmentAnswerPayload["attachmentsByQuestionId"][string];
}

/** An answered question card, from the card itself or from the message that carried its answer. */
export interface AnsweredCard {
  readonly requestId: string;
  /** The card's item in the thread, to load it when only its answer is there. */
  readonly itemId: string;
  /** Null when only the message is known: the answer then came at the message's time. */
  readonly answeredAt: DateTime.Utc | null;
  readonly questions: ReadonlyArray<AnsweredQuestion>;
}

type QuestionCard = Extract<OrchestrationV2TurnItem, { type: "user_input_request" }>;

/** The question that a message answers; undefined when the message is no answer. */
export const answeredRequestId = (messageId: string): RuntimeRequestId | undefined =>
  messageId.startsWith(ANSWER_MESSAGE_PREFIX)
    ? RuntimeRequestId.make(messageId.slice(ANSWER_MESSAGE_PREFIX.length))
    : undefined;

export const isAnswerMessageId = (messageId: string): boolean =>
  messageId.startsWith(ANSWER_MESSAGE_PREFIX);

/** The id of the message that carries a card's answer to the agent. */
export const answerMessageId = (card: Pick<QuestionCard, "questionAnswer">): string | undefined =>
  card.questionAnswer && `${ANSWER_MESSAGE_PREFIX}${card.questionAnswer.requestId}`;

function splitAssumption(text: string): Pick<AnsweredQuestion, "question" | "assumption"> {
  const at = text.lastIndexOf(UNTIL_ANSWERED);
  return at === -1
    ? { question: text }
    : { question: text.slice(0, at), assumption: text.slice(at + UNTIL_ANSWERED.length) };
}

const PICTURE_NOTE = / \(attached image(?: \d+)?: ("(?:[^"\\]|\\.)*")\)/g;

/** Takes off what a client adds to a picture's chip for the agent, for the answer's own pictures. */
const withoutPictureNotes = (words: string, names: ReadonlyArray<string>): string =>
  words.replace(PICTURE_NOTE, (note: string, name: string) =>
    names.some((each) => JSON.stringify(each) === name) ? "" : note,
  );

/** An answered card's questions and answers; null while it has no answer. */
export function answeredCard(card: QuestionCard): AnsweredCard | null {
  const answer = card.questionAnswer;
  if (answer === undefined) return null;
  return {
    requestId: answer.requestId,
    itemId: card.id,
    answeredAt: card.completedAt,
    questions: questionAnswerEntries(answer, card.questions).map((entry) => {
      const asked = card.questions.find((question) => question.id === entry.id);
      const offered = asked?.options ?? [];
      const { picked, notes, words } = readQuestionAnswer(offered, entry.value);
      return {
        id: entry.id,
        ...(asked === undefined ? {} : { header: asked.header }),
        ...splitAssumption(entry.question ?? ""),
        options: offered.map((option) => {
          const value = option.value ?? option.label;
          const note = notes.find(({ optionValue }) => optionValue === value)?.text;
          return {
            label: option.label,
            description: option.description,
            picked: picked.includes(value),
            ...(note === undefined ? {} : { note }),
          };
        }),
        // Words that hold chips are stored in the form for the agent.
        words: withoutPictureNotes(
          composerContextProviderTextForDisplay(words),
          entry.attachments.map(({ name }) => name),
        ),
        noneSelected: entry.noneSelected,
        attachments: entry.attachments,
      };
    }),
  };
}

/**
 * Reads what the server's `messageQuestionReply` wrote, for a card that is not loaded. Null for
 * any other text, such as several questions of which one has no options: the user's own quote
 * would look the same.
 */
function answeredCardFromText(messageId: string, text: string): AnsweredCard | null {
  const end = /\n>\n> Asked in item (\S+)$/.exec(text);
  if (end === null) return null;
  const lines = text.slice(0, end.index).split("\n");
  const questions: Array<AnsweredQuestion> = [];
  for (let index = 0; index < lines.length; index += 1) {
    const start = index;
    while (index < lines.length && !lines[index]!.startsWith(">")) index += 1;
    const quoteStart = index;
    while (index < lines.length && lines[index]!.startsWith(">")) index += 1;
    const last = index === lines.length;
    // A blank line stands between an answer and its question, and between two questions.
    if (index === quoteStart || (quoteStart > start && lines[quoteStart - 1] !== "")) return null;
    if (!last && lines[index] !== "") return null;
    const asked = lines
      .slice(quoteStart, index)
      .map((line) => line.replace(/^> ?/, ""))
      .join("\n");
    const at = asked.lastIndexOf(`\n\n${OPTIONS}`);
    const labels = at === -1 ? [] : asked.slice(at + 2 + OPTIONS.length).split(OPTION_SEPARATOR);
    if (!last && labels.length === 0) return null;
    const answer = lines.slice(start, Math.max(start, quoteStart - 1)).join("\n");
    const [first = "", ...rest] = answer.split("\n\n");
    const named = labels.includes(first) ? [first] : first.split(", ");
    const picked = named.every((label) => labels.includes(label)) ? named : [];
    const { notes, words } = splitOptionNotes(
      labels.map((label) => ({ label })),
      picked.length > 0 ? rest.join("\n\n") : answer,
    );
    questions.push({
      id: String(questions.length),
      ...splitAssumption(at === -1 ? asked : asked.slice(0, at)),
      options: labels.map((label) => {
        const note = notes.find(({ optionValue }) => optionValue === label)?.text;
        return { label, picked: picked.includes(label), ...(note === undefined ? {} : { note }) };
      }),
      words,
      noneSelected: false,
      attachments: [],
    });
  }
  return {
    requestId: messageId.slice(ANSWER_MESSAGE_PREFIX.length),
    itemId: end[1]!,
    answeredAt: null,
    questions,
  };
}

/**
 * The card that a message answers. `card` is the thread's own item when it is loaded; without it
 * the message's text is read. Null when the message carries no card's answer.
 */
export function answeredCardOfMessage(
  message: { readonly id: string; readonly text: string },
  card?: QuestionCard | undefined,
): AnsweredCard | null {
  if (!isAnswerMessageId(message.id)) return null;
  return card !== undefined && answerMessageId(card) === message.id
    ? answeredCard(card)
    : answeredCardFromText(message.id, message.text);
}

/** What the user answered to one question: the picked labels, then the notes and words below. */
export const answeredQuestionText = ({
  options,
  words,
}: Pick<AnsweredQuestion, "options" | "words">): string =>
  [
    options
      .filter(({ picked }) => picked)
      .map(({ label }) => label)
      .join(", "),
    wordsWithOptionNotes(
      options.flatMap(({ label, picked, note }, index) =>
        note === undefined ? [] : [{ label, number: index + 1, chosen: picked, text: note }],
      ),
      words,
    ),
  ]
    .filter(Boolean)
    .join("\n\n");

/** What the user answered, without the questions: to edit. */
export const answeredCardText = ({ questions }: Pick<AnsweredCard, "questions">): string =>
  questions.map(answeredQuestionText).filter(Boolean).join("\n\n");

/** Each question with its answer below it: to copy and to preview. */
export const answeredCardWithQuestions = ({ questions }: Pick<AnsweredCard, "questions">): string =>
  questions
    .map((question) =>
      [
        question.question,
        answeredQuestionText(question),
        question.attachments.map(({ name }) => name).join(", "),
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");

export interface CarriedMessageSender {
  /** "user" only among agents' messages that the user sent together with their own. */
  readonly kind: "user" | "agent" | "tools" | "scheduled-task" | "server" | "program";
  readonly programName?: string;
  readonly threadId?: string;
  readonly environmentId?: string;
  readonly scheduledTaskId?: string;
}

export interface FinishedTask {
  readonly id: string;
  readonly title: string | undefined;
  readonly status: "completed" | "failed" | "cancelled" | "interrupted";
  readonly threadId: string | undefined;
  /** Undefined when the agent has to read it itself. */
  readonly result: string | undefined;
}

/** A message that T3 Code sent on together with others, or later than newer ones. */
export interface CarriedMessage {
  readonly id: string;
  readonly sentAt: string;
  readonly sender: CarriedMessageSender;
  readonly text: string;
  /** Set for T3 Code's notice about finished delegated tasks. */
  readonly tasks?: ReadonlyArray<FinishedTask>;
}

const SENT = String.raw`sent (\d{4}-\d\d-\d\dT[\d:.]+Z)`;
const BATCH_HEAD =
  /^\[T3 Code: (\d+) queued messages (?:from (?:other threads' agents|other agents and schedules|T3 Code and other agents), not the user, sent together by T3 Code, oldest first\.|that the user sent together, in the order of the queue\. Each one says who wrote it\.)\]$/;
const BATCH_ENTRY = new RegExp(
  String.raw`(?:^|\n\n)\[T3 Code: message (\d+) of (\d+), ${SENT} by (.*)\.\]\n(?:\[T3 Code: files sent with this message, .*\]\n)?`,
  "g",
);
const OVERTAKEN_HEAD = new RegExp(
  String.raw`^\[T3 Code: ${SENT}, before newer messages you already have, by (.*)\.\]\n`,
);
const BLANK = String.raw`[\p{Zs}\t\u180E\u200B-\u200D\u2060\uFEFF]`;
// The server puts the backslash before what could pass for one of its headers.
const FRAMED_HEADER = new RegExp(
  String.raw`^((?:${BLANK}|>)*)\\(\[${BLANK}*T3${BLANK}*Code${BLANK}*:)`,
  "gimu",
);
const AGENT_SENDER =
  /^the agent in T3 thread ("(?:[^"\\]|\\.)*")(?: on linked environment ("(?:[^"\\]|\\.)*"))?$/;
const SCHEDULED_SENDER = /^T3 Code's scheduled task ("(?:[^"\\]|\\.)*")$/;
const PROGRAM_SENDER = /^the program ("(?:[^"\\]|\\.)*")$/;
const TASKS_SENDER = "T3 Code about finished delegated tasks";
const TASK_STATUS = "(completed|failed|cancelled|interrupted)";
const TASK_END = String.raw`(?:\. Use task_status with taskId \S+ to read the result\.(?=\n\n|$)|:\n)`;
const FINISHED_TASK = new RegExp(
  String.raw`(?:^|\n\n)Delegated task (?:(?:"(.*)" )?\[${TASK_STATUS}\](?: in child thread (\S+))? \(…\S{1,4}\)|node:\S+(?: \((.*)\))?(?: in child thread (\S+))? \[${TASK_STATUS}\])${TASK_END}`,
  "g",
);

const unquote = (json: string): string => String(JSON.parse(json));

function senderOf(text: string): CarriedMessageSender | null {
  if (text === "the user") return { kind: "user" };
  if (text === TASKS_SENDER || text === "T3 Code") return { kind: "server" };
  if (text === "an agent outside T3 Code's threads, through its tools") return { kind: "tools" };
  const task = SCHEDULED_SENDER.exec(text)?.[1];
  if (task !== undefined) return { kind: "scheduled-task", scheduledTaskId: unquote(task) };
  const program = PROGRAM_SENDER.exec(text)?.[1];
  if (program !== undefined) return { kind: "program", programName: unquote(program) };
  const agent = AGENT_SENDER.exec(text);
  if (agent === null) return null;
  return {
    kind: "agent",
    threadId: unquote(agent[1]!),
    ...(agent[2] === undefined ? {} : { environmentId: unquote(agent[2]) }),
  };
}

function finishedTasks(text: string): ReadonlyArray<FinishedTask> | null {
  const heads = [...text.matchAll(FINISHED_TASK)];
  if (heads[0]?.index !== 0) return null;
  return heads.map((head, index) => {
    const result = text.slice(head.index + head[0].length, heads[index + 1]?.index).trim();
    return {
      id: String(index),
      title: head[1] ?? head[4],
      status: (head[2] ?? head[6]) as FinishedTask["status"],
      threadId: head[3] ?? head[5],
      result: result === "" ? undefined : result,
    };
  });
}

function carried(id: string, sentAt: string, sender: string, body: string): CarriedMessage | null {
  const from = senderOf(sender);
  if (from === null) return null;
  const text = body.replace(FRAMED_HEADER, "$1$2");
  const tasks = sender === TASKS_SENDER ? finishedTasks(text) : null;
  return { id, sentAt, sender: from, text, ...(tasks === null ? {} : { tasks }) };
}

/** The messages that one message carries to the agent, each without the header for the agent. */
export function carriedMessages(message: {
  readonly text: string;
  readonly batchedMessageCount?: number | undefined;
}): ReadonlyArray<CarriedMessage> | null {
  const { text, batchedMessageCount: count } = message;
  if (count === undefined) return null;
  if (count === 1) {
    const head = OVERTAKEN_HEAD.exec(text);
    const only = head && carried("0", head[1]!, head[2]!, text.slice(head[0].length));
    return only ? [only] : null;
  }
  const headEnd = text.indexOf("\n\n");
  if (headEnd === -1 || Number(BATCH_HEAD.exec(text.slice(0, headEnd))?.[1]) !== count) return null;
  const body = text.slice(headEnd);
  const heads = [...body.matchAll(BATCH_ENTRY)];
  if (
    heads.length !== count ||
    heads[0]!.index !== 0 ||
    heads.some((head, index) => Number(head[1]) !== index + 1 || Number(head[2]) !== count)
  )
    return null;
  const messages = heads.map((head, index) =>
    carried(
      String(index),
      head[3]!,
      head[4]!,
      body.slice(head.index + head[0].length, heads[index + 1]?.index),
    ),
  );
  return messages.every((entry) => entry !== null) ? messages : null;
}

const finishedTaskText = ({ title, result }: FinishedTask): string =>
  [title, result].filter((part) => part !== undefined).join("\n");

/** The carried messages in one text: to copy, to search and to preview. */
export const carriedMessagesText = (messages: ReadonlyArray<CarriedMessage>): string =>
  messages
    .map((message) => message.tasks?.map(finishedTaskText).join("\n\n") ?? message.text)
    .join("\n\n");

/** A message as its sender worded it, for a notice that repeats it. */
export function readableMessageText(message: {
  readonly id: string;
  readonly text: string;
  readonly batchedMessageCount?: number | undefined;
}): string {
  const card = answeredCardOfMessage(message);
  if (card !== null) return answeredCardText(card);
  const messages = carriedMessages(message);
  return messages === null ? message.text : carriedMessagesText(messages);
}
