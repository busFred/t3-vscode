import test from "node:test";
import assert from "node:assert/strict";
import { insertAttachmentReferences, type DraftAttachment } from "./composerAttachments.js";
import { buildComposerClipboard, parseComposerClipboardHtml, planComposerPaste } from "./composerClipboard.js";
import { cleanWords, editableText, fitsLabel, forgottenPictures, inPictureOrder, isGiven, liveAttachments, namedWords, pictureLabels, readableText, renumberSent, sentPictures, toShortText, toSentMessage, toWireText, withoutPicture, withWords } from "./pictureLabels.js";
import { markdownMarks } from "./markdownMarks.js";
import { parseDraftTransfer } from "./viewDraft.js";
import { searchableFields } from "./sessionSearch.js";
import { messageExchanges } from "./messageNavigation.js";
import type { TranscriptItem } from "./bridge.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a53sAAAAASUVORK5CYII=";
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
test("A label that was cut comes back as the same picture, and in another draft as a new one", () => {
  const files = [picture(3, "a.png", { words: ["plot"] })], text = "x [Image 3: plot] y";
  const clip = buildComposerClipboard({ text, contexts: [], attachments: files }, { start: 5, end: 8 })!;
  assert.deepEqual(clip.range, { start: 2, end: 17 }); assert.equal(clip.plain, "plot"); assert.equal(clip.image?.name, "a.png");
  const payload = parseComposerClipboardHtml(clip.html)!; let id = 0;
  const back = planComposerPaste(payload, { text: "x  y", contexts: [], attachments: files }, { start: 2, end: 2 }, () => `id${++id}`);
  assert.equal(back.text, text); assert.equal(back.attachments.length, 0);
  const second = planComposerPaste(payload, { text, contexts: [], attachments: files }, { start: 0, end: 0 }, () => `id${++id}`);
  assert.equal(second.text, "[Image 4: plot]x [Image 3: plot] y"); assert.equal(second.attachments[0]!.number, 4);
  assert.equal(planComposerPaste(payload, { text: "", contexts: [], attachments: [] }, { start: 0, end: 0 }, () => `id${++id}`).text, "[Image 1: plot]");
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
test("Only what formats is a mark, never the inside of a label", () => {
  const marked = (text: string, taken: ReadonlyArray<{ start: number; end: number }> = []) => markdownMarks(text, taken).map(({ start, end }) => `${start}:${text.slice(start, end)}`);
  assert.deepEqual(marked("a **b** `c`"), ["2:**", "5:**", "8:`", "10:`"]);
  assert.deepEqual(marked("- [ ] x\n1. y\n# z\n> q\n2 * 3 ** 4"), ["0:- [ ]", "8:1.", "13:#", "17:>"]);
  assert.deepEqual(marked("[Image 1: **b**]", [{ start: 0, end: 16 }]), []);
  assert.deepEqual(marked("**a** ".repeat(5000)), []);
  const files = [picture(1, "a.png", { words: ["x"] })]; assert.equal(pictureLabels("[Image 1: x]", files)[0]!.end, 12);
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
test("Words that only look like ours stay the user's: over cut and paste, and in a draft from an earlier version", () => {
  for (const words of ["image", "Picture", "Picture 8"]) {
    const { text, files } = insertAttachmentReferences(`see ${words}!`, [picture(1)], { start: 4, end: 4 + words.length }, described); let id = 0;
    assert.equal(text, `see [Image 1: ${words}]!`);
    const cut = buildComposerClipboard({ text, contexts: [], attachments: files }, { start: 4, end: text.length - 1 })!, payload = parseComposerClipboardHtml(cut.html)!;
    assert.equal(planComposerPaste(payload, { text: "see !", contexts: [], attachments: files }, { start: 4, end: 4 }, () => `id${++id}`).text, text);
    assert.equal(planComposerPaste(payload, { text: "", contexts: [], attachments: [] }, { start: 0, end: 0 }, () => `id${++id}`).text, `[Image 1: ${words}]`);
    const old = { key: "k", contextId: "image_old", name: "image.png", mimeType: "image/png", sizeBytes: 3 };
    const restored = toShortText(`a ![${words}](t3-context://v1/image/image_old)`, [old]); assert.equal(restored.text, `a [Image 1: ${words}]`); assert.equal(withoutPicture(restored.text, restored.attachments[0]!), `a ${words}`);
  }
  const unnamed = insertAttachmentReferences("", [picture(1)], { start: 0, end: 0 }), clip = buildComposerClipboard({ text: unnamed.text, contexts: [], attachments: unnamed.files }, { start: 0, end: unnamed.text.length })!;
  assert.equal(planComposerPaste(parseComposerClipboardHtml(clip.html)!, { text: "", contexts: [], attachments: [] }, { start: 0, end: 0 }, () => "id").text, "[Image 1]", "and a picture without words gets none");
});
test("A copied picture pasted over a marked label takes its words and its place", () => {
  const files = [withWords(picture(1), "axis", true), withWords(picture(2), "legend", true)], text = "see [Image 1: axis] and [Image 2: legend]"; let id = 0;
  const payload = parseComposerClipboardHtml(buildComposerClipboard({ text, contexts: [], attachments: files }, { start: 24, end: text.length })!.html)!;
  const plan = planComposerPaste(payload, { text, contexts: [], attachments: files }, { start: 4, end: 19 }, () => `id${++id}`);
  assert.equal(plan.text, "see [Image 3: axis] and [Image 2: legend]"); assert.equal(plan.replaced, "key1");
  assert.equal(planComposerPaste(payload, { text: "see it now", contexts: [], attachments: files }, { start: 4, end: 6 }, () => `id${++id}`).text, "see it [Image 2: legend] now", "marked text and given words both stay");
});
test("Marked text that no label can hold stays as it is, with the picture after it", () => {
  for (const marked of ["a".repeat(201), "two\nlines", "foo[1]\\bar", "two  spaces"]) {
    assert.equal(fitsLabel(marked), false); const { text } = insertAttachmentReferences(`x ${marked} y`, [picture(1)], { start: 2, end: 2 + marked.length }, described);
    assert.equal(text, `x ${marked} [Image 1] y`);
  }
  const file = { key: "f", contextId: "file_1", name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 };
  assert.equal(insertAttachmentReferences("read this", [file], { start: 5, end: 9 }, described).text, "read this [a.pdf](t3-context://v1/file/file_1)");
  assert.equal(insertAttachmentReferences("read  this  ", [picture(1)], { start: 4, end: 12 }, described).text, "read  [Image 1: this]  ");
});
test("A label edited by hand is text: a paste goes inside it and takes nothing", () => {
  const files = [withWords(picture(1), "close", true)], text = "[Image 1: clo] x"; let id = 0;
  assert.equal(insertAttachmentReferences(text, [picture(2)], { start: 5, end: 5 }, described, files).text, "[Imag[Image 2]e 1: clo] x");
  const payload = { text: "Q", contexts: [], attachments: [] };
  assert.equal(planComposerPaste(payload, { text, contexts: [], attachments: files }, { start: 1, end: 6 }, () => `id${++id}`).text, "[Q 1: clo] x");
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
const copied = (text: string, files: ReadonlyArray<DraftAttachment>, start = 0, end = text.length) => parseComposerClipboardHtml(buildComposerClipboard({ text, contexts: [], attachments: files }, { start, end })!.html)!;
const pasted = (payload: ReturnType<typeof copied>, text: string, marked: [number, number], files: ReadonlyArray<DraftAttachment> = [], attach = true) => { let id = 0; return planComposerPaste(payload, { text, contexts: [], attachments: files }, { start: marked[0], end: marked[1] }, () => `id${++id}`, attach); };
test("A paste of pictures alone keeps every space around them, and what is marked", () => {
  const files = [given(1, "axis"), given(2, "صورة الزر")], text = " \r\n [Image 1: axis]\n\n\t[Image 2: صورة الزر]  ", payload = copied(text, files);
  assert.equal(pasted(payload, "a👩‍💻b", [1, 6]).text, `a👩‍💻  \r\n [Image 1: axis]\n\n\t[Image 2: صورة الزر]  b`);
  assert.equal(pasted(payload, "ab", [1, 1]).text, `a${text}b`);
  const unnamed = copied(" [Image 1]\n", [withWords(picture(1), "")]);
  assert.equal(pasted(unnamed, "see the axis now", [4, 12]).text, "see  [Image 1: the axis]\n now", "marked words describe a picture that has none");
  assert.equal(pasted(payload, "see [Image 7: old] now", [4, 18], [given(7, "old")]).text, "see  \r\n [Image 8: old]\n\n\t[Image 9: صورة الزر]   now");
});
test("With other text it is an ordinary paste, which replaces what is marked and nothing else", () => {
  const payload = copied("  see [Image 1: axis] \r\n", [given(1, "axis")]);
  assert.equal(pasted(payload, "one two three", [4, 7]).text, "one   see [Image 1: axis] \r\n three");
});
test("Pictures there is no room for leave their words and replace nothing", () => {
  const plan = pasted(copied("[Image 1: axis] ", [given(1, "axis")]), "see this now", [4, 8], [], false);
  assert.equal(plan.text, "see this axis  now"); assert.equal(plan.attachments.length, 0);
  assert.equal(pasted(copied("[Image 1: axis]", [given(1, "axis")]), "[Image 2: old]", [0, 14], [given(2, "old")], false).text, "[Image 2: old] axis");
});
test("The clipboard holds what is seen in the marked part, and nothing that was deleted", () => {
  const secret = withWords(given(1, "my password"), "axis", true), files = [secret, given(2, "other picture"), given(3, "replaced", { aside: true })], clip = buildComposerClipboard({ text: "[Image 1: axis] [Image 2: other picture]", contexts: [], attachments: files }, { start: 0, end: 15 })!;
  const raw = Buffer.from(/data-t3-composer="([^"]+)"/.exec(clip.html)![1]!, "base64").toString();
  for (const hidden of ["my password", "other picture", "replaced", "given", "aside"]) assert.equal(`${raw}${clip.html}${clip.plain}`.includes(hidden), false, hidden);
  assert.deepEqual(JSON.parse(raw).attachments.map((file: { words: string[] }) => file.words), [["axis"]]);
});
test("A cleared description stays cleared over copying, here and in another draft", () => {
  const file = withWords(withWords(picture(1, "chart.png"), "axis", true), "", true), payload = copied("[Image 1]", [file]);
  assert.equal(pasted(payload, "", [0, 0]).text, "[Image 1]"); assert.equal(pasted(payload, "", [0, 0], [file]).text, "[Image 1]");
});
test("A file added inside a label goes behind it", () => {
  const files = [given(1, "axis")], file = { key: "f", contextId: "file_1", name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 };
  assert.equal(insertAttachmentReferences("[Image 1: axis] x", [file], { start: 5, end: 5 }, described, files).text, "[Image 1: axis][a.pdf](t3-context://v1/file/file_1) x");
});
test("Replaced pictures make room when the draft is nearly full", () => {
  const live = Array.from({ length: 96 }, (_, at) => picture(at + 1, "a.png", { words: [`w${at}`] })), aside = Array.from({ length: 9 }, (_, at) => picture(at + 200, "a.png", { words: [`o${at}`], aside: true }));
  assert.equal(forgottenPictures("", [...live, ...aside]).length, 5); assert.equal(forgottenPictures("", [...live, ...live.slice(0, 4).map((file, at) => ({ ...file, key: `x${at}` })), ...aside]).length, 9);
});
