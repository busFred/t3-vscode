import test from "node:test";
import assert from "node:assert/strict";
import { attachmentMessageContext, insertAttachmentReferences, type DraftAttachment } from "./composerAttachments.js";
import { cleanWords, editableComment, editableText, fitsLabel, forgottenPictures, inPictureOrder, isGiven, liveAttachments, matchPictures, movesBetween, namedWords, pictureLabels, picturesMovedBy, readableText, renumberSent, sentPictures, toSentMessage, toShortText, toWireText, withMoves, withNames, withoutPicture, withWords } from "./pictureLabels.js";
import type { ComposerContext } from "./composerContext.js";
import { escapeBars, unescapeBars } from "./tableText.js";
import { parseDraftTransfer } from "./viewDraft.js";
import { formatComposerMessage, type FileReference } from "./composerContext.js";
import { findSessionMatches, searchableFields } from "./sessionSearch.js";
import { messageExchanges } from "./messageNavigation.js";
import type { TranscriptItem } from "./bridge.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const picture = (number: number, name = "image.png", extra: Partial<DraftAttachment> = {}): DraftAttachment => ({ key: `key${number}`, contextId: `image_${number}_a`, number, name, mimeType: "image/png", sizeBytes: 67, previewUrl: PNG, ...extra });
const link = (number: number, words: string) => `![${words}](t3-context://v1/image/image_${number}_a)`;
const described = { useSelectedTextAsImageDescription: true };

test("Marked words become the first new picture's label, and one without words shows only its number", () => {
  const { text, files } = insertAttachmentReferences("the close button is odd", [picture(1), picture(2)], { start: 4, end: 16 }, described);
  assert.equal(text, "the [Image 1: close button] [Image 2] is odd");
  assert.equal(toWireText(text, files), `the ${link(1, "close button")} ${link(2, "Picture")} is odd`);
  assert.equal(namedWords("0f8fad5b-d9cb-469f-a165-70867728950e.png"), ""); assert.equal(namedWords("chart.png"), "chart.png");
});
test("A label finds its picture after any undo, but not once its words were typed over", () => {
  const { text, files } = insertAttachmentReferences("", [picture(1, "chart.png")], { start: 0, end: 0 });
  const renamed = files.map((file) => withWords(file, "loss"));
  for (const label of [text, "[Image 1: loss]"]) assert.match(toWireText(label, renamed), /^!\[/);
  for (const label of ["[Image 1: los]", "[Image 1]", "[Image 2: loss]", "Image 1: loss", "`[Image 1: loss]`"]) assert.equal(toWireText(label, renamed), label);
  assert.equal(liveAttachments("[Image 1: los]", renamed).length, 1);
});
test("A description has T3 Code's length, and the record of the picture the shorter one of the contract", () => {
  const long = "a word ".repeat(571).trim(), { text, files } = insertAttachmentReferences(long, [picture(1)], { start: 0, end: long.length }, described);
  assert.equal(long.length, 3996); assert.equal(fitsLabel(long), true); assert.equal(fitsLabel(`${long} more`), false); assert.equal(toWireText(text, files), link(1, long));
  const [record] = attachmentMessageContext(toWireText(text, files), [{ id: "up", type: "image", name: "image.png", mimeType: "image/png", sizeBytes: 67 }] as never, [{ contextId: "image_1_a", attachmentId: "up" }])!.records; assert.ok(record!.label.length <= 200 && long.startsWith(record!.label));
});
test("Behind @ a picture is found by number, description and file name, its very number first", () => {
  const files = [picture(1, "plan.png", { words: ["Close button"] }), picture(2, "10.png"), picture(10, "chart.png"), picture(3, "gone.png", { error: "failed" })], found = (query: string) => matchPictures("[Image 1: Close button]", files, query).map(({ file }) => file.number);
  assert.deepEqual(found(""), [1, 2, 10]); assert.deepEqual(found("1"), [1, 2, 10]); assert.deepEqual(found("10"), [10, 2]); assert.deepEqual(found("close"), [1]); assert.deepEqual(found("chart"), [10]); assert.deepEqual(found("picture 2"), [2]); assert.deepEqual(found("src"), []);
});
test("Two pictures with equal words stay two", () => {
  const files = [picture(1, "a.png", { words: ["same"] }), picture(2, "a.png", { words: ["same"] })];
  assert.equal(toWireText("[Image 2: same] [Image 1: same]", files), `${link(2, "same")} ${link(1, "same")}`);
});
test("A picture put over a marked label takes its words; the old one is there again only with its label", () => {
  const one = insertAttachmentReferences("see button", [picture(1, "chart.png")], { start: 4, end: 10 }, described);
  const at = one.text.indexOf("[");
  const next = insertAttachmentReferences(one.text, [picture(2)], { start: at, end: one.text.length }, described, one.files);
  assert.equal(next.text, "see [Image 2: button]"); assert.equal(next.replaced, "key1");
  const files = [...one.files.map((file) => ({ ...file, aside: true })), ...next.files];
  assert.deepEqual(liveAttachments(next.text, files).map(({ key }) => key), ["key2"]);
  assert.deepEqual(liveAttachments(one.text, files).map(({ key }) => key), ["key1", "key2"]);
  const named = insertAttachmentReferences("", [picture(1, "chart.png")], { start: 0, end: 0 });
  assert.equal(insertAttachmentReferences(named.text, [picture(2, "new.png")], { start: 0, end: named.text.length }, described, named.files).text, "[Image 2: new.png]", "an old file name is no description");
  assert.equal(insertAttachmentReferences(one.text, [picture(2)], { start: 0, end: one.text.length }, described, one.files).replaced, undefined);
});
test("A new file never lands inside a label", () => {
  const files = [picture(1, "a.png", { words: ["one two"] })], text = "x [Image 1: one two] y";
  assert.equal(insertAttachmentReferences(text, [picture(2)], { start: 9, end: 9 }, described, files).text.includes("[Image 1: one two]"), true);
});
test("A draft from an earlier version opens with labels and sends what it would have sent", () => {
  const old = { key: "k", contextId: "image_old", name: "image.png", mimeType: "image/png", sizeBytes: 3 }, text = "a ![the plot](t3-context://v1/image/image_old) b ![gone](t3-context://v1/image/image_none)";
  const short = toShortText(text, [old, { ...old, key: "l", contextId: "image_other", name: "b.png" }]);
  assert.equal(short.text, "a [Image 1: the plot] b gone", "a picture that was not kept leaves its words");
  assert.deepEqual(short.attachments.map(({ number, words }) => [number, words]), [[1, ["the plot"]], [2, ["b.png"]]]);
  assert.equal(toWireText(short.text, short.attachments), text.replace("![gone](t3-context://v1/image/image_none)", "gone"));
});
test("What a draft knows about its pictures survives being stored", () => {
  const file = picture(2, "a.png", { words: ["a", "b"], given: ["b"], aside: true });
  assert.deepEqual(parseDraftTransfer({ draftKey: "k", draft: { text: "", contexts: [], attachments: [file] } }, "k")?.draft.attachments, [file]);
  const plain = parseDraftTransfer({ draftKey: "k", draft: { text: "", contexts: [], attachments: [{ ...file, number: "2", words: [3], given: "b", aside: 1 }] } }, "k")!.draft.attachments![0]!;
  for (const field of ["number", "words", "given", "aside"]) assert.equal(field in plain, false, field);
});
test("A sent message reads as labels, with the numbers they had", () => {
  const text = `see ${link(2, "button")} and ${link(5, "Picture")}, ![by the app](t3-context://v1/image/image_x)`;
  assert.equal(readableText(text), "see [Image 2: button] and [Image 5: Picture], [Image 3: by the app]");
  assert.deepEqual([...sentPictures(text).values()].map(({ number }) => number), [2, 5, 3]);
  assert.equal(readableText("[docs](https://a.b) stay"), "[docs](https://a.b) stay");
});
test("A queued message is edited as labels, and each still standing gets its link back", () => {
  const text = `see ${link(1, "a")}, ${link(2, "a")} and [doc.pdf](t3-context://v1/file/file_1)`, edit = editableText(text);
  assert.equal(edit.text, "see [Image 1: a], [Image 2: a] and [doc.pdf]");
  assert.equal(edit.restore(edit.text), text);
  assert.equal(edit.restore("[Image 2: a] first, then [Image 1: b]"), `${link(2, "a")} first, then [Image 1: b]`);
  assert.equal(edit.restore("no pictures"), "no pictures");
});
test("Two labels of one queued picture keep their own words, and each gets its own link back", () => {
  const text = `see ${link(1, "axis")} and ${link(1, "legend")}`, edit = editableText(text);
  assert.equal(readableText(text), "see [Image 1: axis] and [Image 1: legend]"); assert.equal(edit.text, readableText(text)); assert.equal(edit.restore(edit.text), text);
  assert.equal(edit.restore("[Image 1: legend], not [Image 1: axis]"), `${link(1, "legend")}, not ${link(1, "axis")}`);
});
test("Search and the overview find a picture by its words, and by its file name", () => {
  const item = { type: "user_message", id: "m", messageId: "m", text: `see ${link(1, "button")} here`, attachments: [{ type: "image", id: "att", name: "shot.png", mimeType: "image/png", sizeBytes: 3 }], context: { version: 1, records: [{ contextId: "image_1_a", attachmentId: "att" }] } };
  const row = { key: "r", item } as unknown as TranscriptItem;
  assert.deepEqual(searchableFields(row, "all"), [{ field: "text", text: "see  here" }, { field: "attachment:0", text: "button" }, { field: "attachment-name:0", text: "shot.png" }]);
  assert.equal(messageExchanges([row])[0]!.prompt, "see [Image 1: button] here");
});
test("Sent pictures are numbered in the order of the text, those without a label last", () => {
  const files = [picture(1, "strip.png", { words: ["strip.png"] }), picture(3, "a.png", { words: ["first"] }), { key: "doc", contextId: "file_1", name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 }, picture(5, "image.png", { words: [""] })];
  const sent = toSentMessage("[Image 5] then [Image 3: first] and [Image 5]", files);
  assert.equal(sent.text, "![Picture](t3-context://v1/image/image_1_a) then ![first](t3-context://v1/image/image_2_a) and ![Picture](t3-context://v1/image/image_1_a)");
  assert.deepEqual(sent.attachments.map(({ key, contextId }) => [key, contextId]), [["key5", "image_1_a"], ["key3", "image_2_a"], ["key1", "image_3_a"], ["doc", "file_1"]]);
  assert.equal(files[1]!.contextId, "image_3_a", "the draft keeps its own");
});
test("A removed picture leaves the user's words, not its file's name", () => {
  const file = picture(2, "a.png", { words: ["a.png", "the axis"], given: ["the axis"] });
  assert.equal(withoutPicture("see [Image 2: the axis], [Image 2: a.png] and [Image 1: x]", file), "see the axis,  and [Image 1: x]");
  assert.equal(withoutPicture("see [Image 2] here", picture(2, "image.png", { words: [""] })), "see  here");
});
test("Words that only look like ours stay the user's, also in a draft from an earlier version", () => {
  for (const words of ["image", "Picture", "Picture 8"]) {
    const { text, files } = insertAttachmentReferences(`see ${words}!`, [picture(1)], { start: 4, end: 4 + words.length }, described);
    assert.equal(text, `see [Image 1: ${words}]!`); assert.equal(withoutPicture(text, files[0]!), `see ${words}!`);
    const old = { key: "k", contextId: "image_old", name: "image.png", mimeType: "image/png", sizeBytes: 3 };
    const restored = toShortText(`a ![${words}](t3-context://v1/image/image_old)`, [old]); assert.equal(restored.text, `a [Image 1: ${words}]`); assert.equal(withoutPicture(restored.text, restored.attachments[0]!), `a ${words}`);
  }
});
test("Marked text that no label can hold stays as it is, with the picture after it", () => {
  for (const marked of ["a".repeat(4001), "two\nlines", "foo[1]\\bar", "two  spaces"]) {
    assert.equal(fitsLabel(marked), false); const { text } = insertAttachmentReferences(`x ${marked} y`, [picture(1)], { start: 2, end: 2 + marked.length }, described);
    assert.equal(text, `x ${marked} [Image 1] y`);
  }
  const file = { key: "f", contextId: "file_1", name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 };
  assert.equal(insertAttachmentReferences("read this", [file], { start: 5, end: 9 }, described).text, "read this [a.pdf](t3-context://v1/file/file_1)");
  assert.equal(insertAttachmentReferences("read  this  ", [picture(1)], { start: 4, end: 12 }, described).text, "read  [Image 1: this]  ");
});
test("A label edited by hand is text: a file goes inside it and takes nothing", () => {
  assert.equal(insertAttachmentReferences("[Image 1: clo] x", [picture(2)], { start: 5, end: 5 }, described, [withWords(picture(1), "close", true)]).text, "[Imag[Image 2]e 1: clo] x");
});
test("A queued message edited to another order is numbered anew, in the text, its records and its files", () => {
  const record = (n: number, attachmentId: string) => ({ kind: "image", contextId: `image_${n}_a`, attachmentId }), context = { version: 1, records: [record(1, "x"), { kind: "thread", contextId: "thread_1" }, record(2, "y")] };
  const edited = renumberSent(`${link(2, "b")} ${link(1, "a")}`, context);
  assert.equal(edited.text, `${link(1, "b")} ${link(2, "a")}`); assert.deepEqual(edited.context.records.map((entry) => [entry.contextId, (entry as { attachmentId?: string }).attachmentId]), [["image_1_a", "y"], ["image_2_a", "x"], ["thread_1", undefined]]);
  assert.deepEqual(inPictureOrder([{ id: "x", type: "image" }, { id: "doc", type: "file" }, { id: "y", type: "image" }], edited.context).map(({ id }) => id), ["y", "doc", "x"]);
});
test("Only the last ten replaced pictures are kept", () => {
  const files = Array.from({ length: 14 }, (_, at) => picture(at + 1, "a.png", { words: [`w${at}`], aside: true }));
  assert.deepEqual(forgottenPictures("[Image 2: w1]", files).map(({ number }) => number), [1, 3, 4]); assert.equal(cleanWords("a [b]"), "a b");
});
const given = (number: number, words: string, extra: Partial<DraftAttachment> = {}) => withWords(picture(number, "image.png", extra), words, true);
test("A file added inside a label goes behind it", () => {
  const files = [given(1, "axis")], file = { key: "f", contextId: "file_1", name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 };
  assert.equal(insertAttachmentReferences("[Image 1: axis] x", [file], { start: 5, end: 5 }, described, files).text, "[Image 1: axis][a.pdf](t3-context://v1/file/file_1) x");
});
test("Replaced pictures make room when the draft is nearly full", () => {
  const live = Array.from({ length: 96 }, (_, at) => picture(at + 1, "a.png", { words: [`w${at}`] })), aside = Array.from({ length: 9 }, (_, at) => picture(at + 200, "a.png", { words: [`o${at}`], aside: true }));
  assert.equal(forgottenPictures("", [...live, ...aside]).length, 5); assert.equal(forgottenPictures("", [...live, ...live.slice(0, 4).map((file, at) => ({ ...file, key: `x${at}` })), ...aside]).length, 9);
});
test("Marked text with a reference of any kind in it, or right beside it, stays as it is, with the picture after it", () => {
  const at = (line: number) => ({ line, column: 1 }), whole: FileReference = { type: "file", uri: "file:///w/a.ts", path: "a.ts", label: "a.ts", inlineText: "@a.ts" }, range: FileReference = { ...whole, uri: "file:///w/b.ts", path: "b.ts", label: "b.ts", inlineText: "@b.ts:3", range: { start: at(3), end: at(4) }, text: "const b = 1;" };
  const put = (text: string, marked: string) => { const start = text.indexOf(marked), next = insertAttachmentReferences(text, [picture(1)], { start, end: start + marked.length }, described, [], [whole, range]); return { ...next, sent: formatComposerMessage(toSentMessage(next.text, next.files).text, [whole, range]) }; };
  const file = put("fix @a.ts now", "fix @a.ts"); assert.equal(file.text, "fix @a.ts [Image 1] now"); assert.match(file.sent, /\[@a\.ts\]\(file:\/\/\/w\/a\.ts\)/);
  const lines = put("fix @b.ts:3 now", "fix @b.ts:3"); assert.equal(lines.text, "fix @b.ts:3 [Image 1] now"); assert.match(lines.sent, /\(file:\/\/\/w\/b\.ts#L3\)/); assert.match(lines.sent, /const b = 1;/);
  assert.equal(put("fix @b.ts:3 now", "x @b.t").text, "fix @b.ts:3 [Image 1] now", "a part of one"); assert.equal(put("see @b.ts:3, then", ", then").text, "see @b.ts:3, then [Image 1]", "right beside one");
  const key = "TOKEN (saved in `/h/secrets/files/0123456789abcdef0123456789abcdef`; read it inside commands and never print it)";
  for (const reference of ["$review", "[a b.ts](./a%20b.ts)", key, "[❝1 Hi](t3-context://v1/assistant-quote/q)", "[doc](t3-context://v1/file/f)"]) assert.equal(put(`use ${reference} here`, `use ${reference}`).text, `use ${reference} [Image 1] here`, reference);
  assert.equal(put("use the word here", "the word").text, "use [Image 1: the word] here");
});
test("Search finds every label of a picture", () => {
  const item = { type: "user_message", text: `${link(1, "axis")} and ${link(1, "legend")}`, attachments: [{ type: "image", id: "att", name: "shot.png", mimeType: "image/png", sizeBytes: 3 }], context: { version: 1, records: [{ contextId: "image_1_a", attachmentId: "att" }] } };
  for (const query of ["axis", "legend", "shot.png"]) assert.equal(findSessionMatches({ key: "r", item } as unknown as TranscriptItem, { query, caseSensitive: false, wholeWord: false, scope: "all" }).total, 1, query);
});

test("Cut and delete take pictures along: with their label, and without one only when everything goes", () => {
  const file = (key: string, number: number, aside?: true) => ({ key, name: `${key}.png`, mimeType: "image/png", sizeBytes: 1, number, words: [key], ...(aside ? { aside } : {}) });
  const files = [file("named", 1), file("loose", 2), { key: "notes", name: "notes.txt", mimeType: "text/plain", sizeBytes: 1 }], all = { named: true, unnamed: true };
  const moved = (before: string, after: string, everything: boolean, takes = all, attachments: Parameters<typeof picturesMovedBy>[1] = files) => picturesMovedBy({ before, after, everything }, attachments, takes);
  assert.deepEqual(moved("a [Image 1: named] b", "a  b", false), [{ pictureIds: ["named"], joins: false }]);
  assert.deepEqual(moved("a [Image 1: named]", "", true), [{ pictureIds: ["named", "loose"], joins: false }], "a file without a label stays");
  assert.deepEqual(moved("a", "", false), [], "the last letter is not everything"); assert.deepEqual(moved("a", "b", true), [], "written over"); assert.deepEqual(moved("", "", true), [{ pictureIds: ["named", "loose"], joins: false }]);
  assert.deepEqual(moved("[Image 1: named] [Image 1: named]", "[Image 1: named]", false), [], "its other label is still there");
  assert.deepEqual(moved("a [Image 1: named]", "", true, { named: false, unnamed: true }), [{ pictureIds: ["loose"], joins: false }]); assert.deepEqual(moved("a [Image 1: named]", "", true, { named: true, unnamed: false }), [{ pictureIds: ["named"], joins: false }]);
  // One that was cut and pasted back is only there by its label: it leaves again without a word, or stays for good.
  const back = [file("named", 1, true)]; assert.deepEqual(moved("[Image 1: named]!", "!", false, all, back), []); assert.deepEqual(moved("[Image 1: named]!", "!", false, { named: false, unnamed: false }, back), [{ pictureIds: ["named"], joins: true }]);
  const gone = withMoves(files, [{ pictureIds: ["loose"], joins: false }]); assert.deepEqual(gone.map(({ aside }) => !!aside), [false, true, false]); assert.deepEqual(withMoves(gone, [{ pictureIds: ["loose", "unknown"], joins: true }]), files);
  assert.deepEqual(movesBetween(files, [...gone, file("new", 3)]), [{ pictureIds: ["loose"], joins: false }, { pictureIds: ["new"], joins: true }]); assert.deepEqual(movesBetween(files, files.slice(1)), [], "one that was removed for good does not come back");
});
test("Words typed in a label are the picture's at once, what was typed over is not kept, and an undo teaches old words again", () => {
  const file = { key: "a", contextId: "image_1_a", number: 1, words: ["a.png", "cat"], given: ["cat"], name: "a.png", mimeType: "image/png", sizeBytes: 1 };
  const [typed] = withNames("[Image 1: cats]", [file], [{ key: "a", words: "cats" }]), [on] = withNames("[Image 1: cats!]", [typed!], [{ key: "a", words: "cats!", over: "cats" }]);
  assert.deepEqual([on!.words, on!.given], [["a.png", "cat", "cats!"], ["cat", "cats!"]]);
  assert.deepEqual(withNames("[Image 1: cats!] [Image 1: cats]", [typed!], [{ key: "a", words: "cats!", over: "cats" }])[0]!.words, ["a.png", "cat", "cats", "cats!"], "Another label says them");
  assert.deepEqual(withNames("[Image 1: old]", [file], [{ key: "a", words: "old" }])[0]!.given, ["cat", "old"]); assert.equal(withNames("[Image 1: cat]", [file], [{ key: "a", words: "cat" }])[0], file);
});
test("A description at the limit comes back whole", () => {
  const words = `${"a word ".repeat(600).slice(0, 3999)}z`, text = `See [Image 1: ${words}] now`, files = [{ key: "a", contextId: "image_1_a", number: 1, words: [words], given: [words], name: "a.png", mimeType: "image/png", sizeBytes: 1 }];
  assert.equal(words.length, 4000); assert.equal(toShortText(toWireText(text, files), files).text, text);
});
test("A picture that the comment on a quote names keeps its number, its link and the words it gets there", () => {
  const quote = (comment: string) => ({ type: "assistant" as const, contextId: "quote_1", citation: { version: 1 as const, environmentId: "e", threadId: "t", messageId: "m", text: "said", start: 0, end: 4, prefix: "", suffix: "", comment } }) as unknown as ComposerContext;
  const files = [picture(1, "a.png", { contextId: "image_1_plan", words: ["a.png"] }), picture(2, "b.png", { contextId: "image_2_b", words: ["b"] }), picture(3, "c.png", { contextId: "image_3_c", words: ["c"] })];
  const comment = "like ![the plan](t3-context://v1/image/image_1_plan), not ![old](t3-context://v1/image/image_gone)", sent = toSentMessage("[Image 2: b] [❝1](t3-context://v1/assistant-quote/quote_1) [Image 3: c]", files, [quote(comment)]);
  assert.deepEqual(sent.attachments.map(({ key, contextId }) => [key, contextId]), [["key2", "image_1_b"], ["key1", "image_2_plan"], ["key3", "image_3_c"]]); assert.deepEqual(sent.contexts, [quote("like ![the plan](t3-context://v1/image/image_2_plan), not old")]);
  const field = editableComment(comment, files); assert.equal(field.text, "like [Image 1: the plan], not old"); assert.equal(field.restore("[Image 1: my plan] [Image 2: b]"), "![my plan](t3-context://v1/image/image_1_plan) [Image 2: b]");
});
test("A bar and the backslashes before it come back from a cell", () => {
  for (const text of ["\\|", "\\\\|", "a|b\\\\\\|"]) assert.equal(unescapeBars(escapeBars(text)), text);
});
