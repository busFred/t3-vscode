import test from "node:test";
import assert from "node:assert/strict";
import type { DraftAttachment } from "./composerAttachments.js";
import { responseContextRecord, type ComposerContext } from "./composerContext.js";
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
