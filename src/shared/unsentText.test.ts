import test from "node:test";
import assert from "node:assert/strict";
import type { DraftAttachment } from "./composerAttachments.js";
import { formatComposerMessage, insertFileReference, responseContextRecord, type ComposerContext, type FileReference } from "./composerContext.js";
import { besideDraft, joinDrafts } from "./joinContexts.js";
import { reopenMessage } from "./messageHistory.js";
import { serializeAssistantCitation } from "./messageCitations.js";
import { relabelWorktreeReferences } from "./worktreeReferences.js";
import { joinUnsentTexts } from "@t3tools/shared/unsentTexts";
import { joinUnsent } from "./unsentText.js";
import type { ViewDraft } from "./viewDraft.js";

test("What both start with stands once, and nothing else is lost", () => {
  assert.equal(joinUnsentTexts("Plan\n\nOne. Two.", "Plan\n\nOne. Three.\n\nFour"), "Plan\n\nOne. Two.\n\nThree.\n\nFour"); assert.equal(joinUnsentTexts("make it red", "make it blue"), "make it red\n\nmake it blue"); assert.equal(joinUnsentTexts("Half a sen", "Half a sentence."), "Half a sentence.");
  assert.equal(joinUnsentTexts("Half a sen", "Half a sentence.", "“Done”"), "Half a sen\n\n“Done”\n\nHalf a sentence."); assert.equal(joinUnsentTexts("One.", "One. Two.", "“Done”"), "One.\n\n“Done”\n\nTwo."); assert.equal(joinUnsentTexts("One. Two.", "One.", "“Done”"), "One. Two.\n\n“Done”");
  const code = (last: string) => `\`\`\`\na. b\n\n${last}\n\`\`\``; assert.equal(joinUnsentTexts(code("one"), code("two")), `${code("one")}\n\n${code("two")}`); assert.equal(joinUnsentTexts("| a |\n| 1 |", "| a |\n| 2 |"), "| a |\n| 1 |\n\n| a |\n| 2 |"); assert.equal(joinUnsentTexts("[Mr. A](x) one", "[Mr. A](x) two"), "[Mr. A](x) one\n\n[Mr. A](x) two");
});
const file = (key: string, more: Partial<DraftAttachment> = {}): DraftAttachment => ({ key, contextId: `file_${key}`, name: `${key}.txt`, mimeType: "text/plain", sizeBytes: 1, ...more }), link = (id: string, name: string) => `[${name}.txt](t3-context://v1/file/file_${id})`;
test("A file and a picture that both have stay one, under the own name, also in the comment on a quote", () => {
  const naming = (id: string): ComposerContext => ({ type: "assistant", contextId: "quote_q", citation: { version: 1, environmentId: "e", threadId: "t", messageId: "m", text: "said", start: 0, end: 4, prefix: "", suffix: "", comment: `like ![axis](t3-context://v1/image/${id})` } as never });
  const shot = file("shot", { name: "a.png", mimeType: "image/png", number: 4, contextId: "image_4_x", words: ["axis"] }), own: ViewDraft = { text: `See [Image 4: axis]. Read ${link("notes", "notes")}.`, contexts: [], attachments: [shot, file("notes"), file("gone", { aside: true })], sendAt: "2027-01-01T00:00:00.000Z" };
  const joined = joinUnsent(own, { text: `See [Image 4: axis]. Read ${link("far", "notes")} and [Image 5: legend].`, contexts: [naming("image_4_y")], attachments: [{ ...shot, contextId: "image_4_y" }, file("notes", { contextId: "file_far" }), file("new", { name: "b.png", mimeType: "image/png", number: 5, words: ["legend"] })] });
  assert.equal(joined.text, `${own.text}\n\nRead ${link("notes", "notes")} and [Image 5: legend].`); assert.deepEqual(joined.attachments!.map(({ key, contextId, aside }) => [key, contextId, aside]), [["shot", "image_4_x", undefined], ["notes", "file_notes", undefined], ["gone", "file_gone", true], ["new", "file_new", undefined]]); assert.equal(joined.sendAt, own.sendAt); assert.deepEqual(joined.contexts, [naming("image_4_x")]);
});
test("A message replies to one: the other reply becomes a quote, and the only one stays a reply", () => {
  const reply = (id: string): ComposerContext => ({ type: "response", record: responseContextRecord({ citation: { environmentId: "env", threadId: "thread", messageId: id, text: `Done ${id}`, start: 0, end: 8, prefix: "", suffix: "" }, itemId: `item-${id}`, subagents: [] }) }), of = (context: ComposerContext) => context.type === "response" ? `[x](t3-context://v1/response/${context.record.contextId})` : "";
  const one = reply("one"), two = reply("two"), other: ViewDraft = { text: `${of(two)} Same. Theirs.`, contexts: [two] };
  const quoted = joinUnsent({ text: `${of(one)} Mine.`, contexts: [one] }, other); assert.deepEqual(quoted.contexts, [one]); assert.match(quoted.text, /Mine\.\n\n[^\n]*Done[^\n]*\n\nSame\. Theirs\.$/); assert.equal(quoted.text.includes(of(two)), false);
  const only = joinUnsent({ text: "Same. Mine.", contexts: [] }, other); assert.equal(only.text, `${of(two)} Same. Mine.\n\nTheirs.`); assert.deepEqual(only.contexts, [two]);
  assert.equal(joinUnsent({ text: `${of(two)} Same. Mine.`, contexts: [two] }, other).text, `${of(two)} Same. Mine.\n\nTheirs.`);
});

// As the box gets it from the server: the labels of two messages know nothing of each other.
const reopened = (text: string, contexts: ReadonlyArray<ComposerContext>): ViewDraft => reopenMessage("unsent", { text: formatComposerMessage(text, contexts), attachments: [] })!;
const quoteWith = (comment: string) => serializeAssistantCitation({ version: 1, environmentId: "e", threadId: "t", messageId: "m", text: "said", start: 0, end: 4, prefix: "", suffix: "", comment } as never);
test("Two comments on the same words both stay, and one that both have stands once", () => {
  const mine = reopened(`Mine ${quoteWith("mine")}`, []), theirs = reopened(`Theirs ${quoteWith("theirs")}`, []);
  for (const joined of [joinUnsent(mine, theirs), joinDrafts(mine, theirs), joinDrafts(besideDraft(theirs, mine), theirs)]) assert.match(formatComposerMessage(joined.text, joined.contexts), /Mine [^\n]*comment=mine[^\n]*\n\nTheirs [^\n]*comment=theirs/);
  const same = joinUnsent(mine, reopened(`Mine ${quoteWith("mine")}\n\nAnd ${quoteWith("theirs")}`, [])); assert.equal(same.contexts.length, 2); assert.equal(formatComposerMessage(same.text, same.contexts).match(/\]\(t3-citation:/g)!.length, 2);
});
test("Two files of one name, and two texts of one place in a file, keep what was marked in each", () => {
  const picked = (uri: string, text: string): FileReference => ({ type: "file", uri: `file:///work/${uri}`, path: uri, label: "index.ts", range: { start: { line: 1, column: 1 }, end: { line: 2, column: 1 } }, text });
  const draft = (uri: string, text: string, words = "See ") => { const { text: at, contexts } = insertFileReference(words, [], picked(uri, text), { start: words.length, end: words.length }); return reopened(at, contexts); };
  for (const other of [draft("b/index.ts", "of b", "Theirs "), draft("a/index.ts", "of a, later", "Theirs ")]) {
    const joined = joinUnsent(draft("a/index.ts", "of a"), other), words = (other.contexts[0] as FileReference).text!;
    // Sent, saved and opened again, and in another checkout, it is all still there.
    const again = reopened(joined.text, joined.contexts), moved = relabelWorktreeReferences(again.text, again.contexts, "/work")!;
    for (const { text, contexts } of [joined, again, moved]) { const sent = formatComposerMessage(text, contexts); assert.ok(sent.includes("\nof a\n") && sent.includes(`\n${words}\n`), sent); assert.equal(contexts.length, 2); }
    assert.equal(formatComposerMessage(again.text, again.contexts).trim(), formatComposerMessage(joined.text, joined.contexts).trim());
  }
  const both = joinUnsent(draft("a/index.ts", "of a"), draft("a/index.ts", "of a")); assert.equal(both.contexts.length, 1); assert.equal(both.text, "See @index.ts:1 ");
  // A third one of that name, put in by hand.
  const joined = joinUnsent(draft("a/index.ts", "of a"), draft("b/index.ts", "of b")), third = insertFileReference(joined.text, joined.contexts, { ...picked("c/index.ts", "of c"), path: "b/index.ts" }, { start: 0, end: 0 }); assert.equal(new Set(third.contexts.map((context) => context.type === "file" && context.inlineText)).size, 3);
});
test("Another file under an id that is in use gets an id of its own", () => {
  const joined = joinDrafts({ text: `Mine ${link("1", "a")}`, contexts: [], attachments: [file("a", { contextId: "file_1" })] }, { text: `Theirs ${link("1", "b")}`, contexts: [], attachments: [file("b", { contextId: "file_1" })] }); assert.equal(joined.text, `Mine ${link("1", "a")}\n\nTheirs ${link("1_2", "b")}`);
  assert.equal(joinUnsent({ text: "Mine", contexts: [], attachments: [file("a", { contextId: "file_1" })] }, { text: link("1", "b"), contexts: [], attachments: [file("b", { contextId: "file_1" })] }).attachments![1]!.contextId, "file_1_2");
});
