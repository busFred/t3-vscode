import assert from "node:assert/strict";
import { test } from "node:test";
import type { TranscriptItem } from "./bridge.js";
import { answeredLines, answeredSegments, withAnsweredQuestions } from "./answeredQuestions.js";
import { messageExchanges } from "./messageNavigation.js";
import { searchableFields } from "./sessionSearch.js";

const AGENT_TEXT = '> Which tree?\n>\n> Options: Oak · Elm\n>\n> Asked in item question-one';
const row = (type: string, id: string, runId: string, more: object): TranscriptItem => ({ key: `thread:${id}`, sourceThreadId: "thread", sourceItemId: id, toolLabel: null, output: null, needsDetail: false,
  item: { id, type, runId, threadId: "thread", status: "completed", startedAt: "2026-12-29T15:00:00.000Z", completedAt: "2026-12-29T15:01:00.000Z", updatedAt: "2026-12-29T15:01:00.000Z", ...more } }) as unknown as TranscriptItem;
const question = (runId: string, more: object = {}) => row("user_input_request", "question-one", runId, { requestId: "ask", questions: [{ id: "tree", header: "Tree", question: "Which tree?", options: [{ label: "Oak", description: "Slow." }, { label: "Elm", description: "Quick." }] }],
  questionAnswer: { requestId: "ask", answers: { tree: 'Oak\n\nNote on "Elm" (not chosen): too wide\n\nby the gate' }, attachmentsByQuestionId: { tree: [{ type: "image", id: "file", name: "gate.png", mimeType: "image/png", sizeBytes: 9 }] } }, ...more });
const answer = (runId: string, more: object = {}) => row("user_message", "message-row", runId, { messageId: "async-answer:ask", createdBy: "user", inputIntent: "turn", text: `Oak\n\nby the gate\n\n${AGENT_TEXT}`, attachments: [], ...more });
const none = new Set<string>(), places = (rows: ReadonlyArray<TranscriptItem>, waiting: ReadonlySet<string> = none) => withAnsweredQuestions(rows, waiting).map(({ key, answered }) => [key, answered?.as, answered?.answerKey]);

test("An answer in the turn that asked stands on the question; a later one stands on its message, and the question leads there", () => {
  assert.deepEqual(places([question("one"), answer("one")]), [["thread:question-one", "answer", undefined]]);
  assert.deepEqual(places([question("one"), answer("two")]), [["thread:question-one", "asked", "thread:message-row"], ["thread:message-row", "answer", undefined]]);
  // An agent's answer keeps its message unless the question names that agent.
  assert.equal(places([question("one"), answer("one", { createdBy: "agent" })]).length, 2); assert.equal(places([question("one", { answeredBy: { threadId: "other" } }), answer("one", { createdBy: "agent" })]).length, 1);
});
test("An answer that waits for the turn to end has no place to go to yet", () => {
  assert.deepEqual(places([question("one")], new Set(["async-answer:ask"])), [["thread:question-one", "asked", null]]);
  assert.deepEqual(places([question("one"), answer("two", { inputIntent: "queued_turn", status: "pending" })]), [["thread:question-one", "asked", null]]);
});
test("The button says what was picked, written, noted and attached, and nothing of what is meant for the agent", () => {
  const [asked, given] = withAnsweredQuestions([question("one"), answer("two")], none);
  assert.deepEqual(answeredLines(given!.answered!), { title: "Which tree?", answer: "Oak, and “by the gate” · too wide · gate.png" });
  assert.deepEqual(answeredSegments(asked!.answered!), ["Which tree?"]);
  const alone = withAnsweredQuestions([answer("two")], none)[0]!; assert.equal(alone.answered?.item, undefined); assert.deepEqual(alone.answered?.question, { sourceThreadId: "thread", itemId: "question-one" }); assert.equal(answeredLines(alone.answered!).answer, "Oak, and “by the gate”");
  for (const { text } of searchableFields(given!, "text")) assert.doesNotMatch(text, /Asked in item|Options:/);
  assert.doesNotMatch(messageExchanges([alone])[0]!.prompt, /Asked in item/);
});
test("Rows keep their identity, and other messages are left alone", () => {
  const rows = [question("one"), answer("two")]; assert.deepEqual(withAnsweredQuestions(rows, none).map((entry, index) => entry === withAnsweredQuestions(rows, none)[index]), [true, true]);
  const plain = [row("user_message", "typed", "two", { messageId: "message:1", createdBy: "user", text: AGENT_TEXT, attachments: [] })]; assert.equal(withAnsweredQuestions(plain, none), plain);
});
