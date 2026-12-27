import test from "node:test";
import assert from "node:assert/strict";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { TranscriptItem } from "./bridge.js";
import { formatComposerMessage, insertAssistantQuote, insertFileReference, insertSideChatReference, type ComposerContext, type FileReference } from "./composerContext.js";
import { recallMessage, sentMessages, stepHistory } from "./messageHistory.js";

const file = (path: string, line?: number, text?: string): FileReference => ({ type: "file", uri: encodeURI(`file:///work/${path}`), path, label: path, ...(line ? { range: { start: { line, column: 2 }, end: { line: line + 3, column: 1 } } } : {}), ...(text === undefined ? {} : { text }) });
const citation = (text: string, comment?: string) => ({ version: 1 as const, environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("thread"), messageId: MessageId.make("reply"), text, start: 4, end: 4 + text.length, prefix: "", suffix: "", ...(comment ? { comment } : {}) });
const row = (id: string, text: string, more: Partial<TranscriptItem> = {}): TranscriptItem => ({ key: `t:${id}`, sourceThreadId: "t", toolLabel: null, output: null, needsDetail: false, item: { type: "user_message", messageId: id, text } as TranscriptItem["item"], ...more });

test("A sent message comes back as the draft it was, and sends as the same text again", () => {
  let draft: { text: string; contexts: ReadonlyArray<ComposerContext>; cursor: number } = { text: "Compare ", contexts: [], cursor: 8 };
  const add = (next: typeof draft, then: string) => { draft = { ...next, text: next.text + then, cursor: next.text.length + then.length }; };
  const at = () => ({ start: draft.cursor, end: draft.cursor });
  add(insertFileReference(draft.text, draft.contexts, file("src/a.ts", 4, "const a = 1;\n```\nx"), at()), "with ");
  add(insertFileReference(draft.text, draft.contexts, file("docs/my notes.md"), at()), "and **");
  const quote = (contextId: string, words: string, comment?: string, then = "") => {
    const context = { type: "assistant" as const, contextId, citation: citation(words, comment) };
    add({ ...insertAssistantQuote(draft.text, context, at(), draft.contexts), contexts: [...draft.contexts, context] }, then);
  };
  quote("quote_1", "Two\nlines", "wrong", "** or "); quote("quote_2", "More");
  const text = `${draft.text}.\n\n- one\n- two`, sent = formatComposerMessage(text, draft.contexts), back = recallMessage("m1", sent);
  assert.equal(formatComposerMessage(back.text, back.contexts), sent);
  assert.match(back.text, /^Compare @src\/a\.ts:4-6 with @"docs\/my notes\.md" and \*\*\[❝1 wrong\]\([^)]+\)\*\* or \[❝2 “More”\]\([^)]+\)\.\n\n- one\n- two$/);
});
test("Labels come back only with what they stand for", () => {
  const record = { version: 1, kind: "thread", contextId: "thread_x", label: "Side", title: "Side", threadId: "x", environmentId: "env" } as never;
  const { text } = insertSideChatReference("Ask ", [], record, { start: 4, end: 4 });
  const back = recallMessage("m", `${text.trim()} about [Image 1](t3-context://v1/image/image_1_a) and [notes.pdf](t3-context://v1/file/file_1)`, [record]);
  assert.equal(back.text, "Ask [Side](t3-context://v1/thread/thread_x) about and"); assert.deepEqual(back.contexts, [{ type: "thread", record }]);
  assert.equal(recallMessage("m", "Ultrathink:\nGo on").text, "Go on"); assert.equal(recallMessage("m", "PLEASE IMPLEMENT THIS PLAN:\nstep").text, "");
  assert.equal(recallMessage("m", "Fix @zsh:3 it\n\n<terminal_context>\n- zsh line 3:\n  3 | error\n</terminal_context>").text, "Fix it");
});
test("Up goes back through the user's own messages, Down returns to the empty box, and an edited one stays", () => {
  const sent = sentMessages([row("a", "first"), row("b", "from an agent", { fromOther: true }), row("c", "second"), row("d", "second"), row("e", "third")]);
  assert.deepEqual(sent.map(({ id, text }) => [id, text]), [["t:a", "first"], ["t:d", "second"], ["t:e", "third"]]);
  const go = (id: string, text: string, now: string, back: boolean) => { const next = stepHistory(sent, { id, text }, now, back); return next && next !== "empty" ? next.text : next; };
  assert.equal((stepHistory(sent, null, "", true) as { text: string }).text, "third"); assert.equal(stepHistory(sent, null, "mine", true), null); assert.equal(stepHistory(sent, null, "", false), null);
  assert.equal(go("t:e", "third", "third", true), "second"); assert.equal(go("t:a", "first", "first", true), null); assert.equal(go("t:a", "first", "first", false), "second");
  assert.equal(go("t:e", "third", "third", false), "empty"); assert.equal(go("t:e", "third", "third!", true), null); assert.equal(go("t:e", "third", "third!", false), null);
  // Its row can have another name once more of the chat is loaded.
  assert.equal(go("gone", "second", "second", true), "first");
});
