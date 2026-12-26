import assert from "node:assert/strict";
import test from "node:test";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { buildComposerClipboard, parseComposerClipboardHtml, planComposerPaste } from "./composerClipboard.js";
import type { AssistantQuoteContext, FileReference } from "./composerContext.js";

const quote: AssistantQuoteContext = { type: "assistant", contextId: "quote_a", citation: { version: 1, environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("thread"), messageId: MessageId.make("message"), start: 0, end: 5, text: "Hello", prefix: "", suffix: "" } as AssistantQuoteContext["citation"] };
const file: FileReference = { type: "file", uri: "file:///w/a.ts", path: "a.ts", label: "a.ts", inlineText: "@a.ts" };
const counter = () => { let n = 0; return () => `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`; };
const NONCE = "session-nonce";
const QUOTE = "[❝1 Hello](t3-context://v1/assistant-quote/quote_a)";
const copy = (text: string, contexts: Array<AssistantQuoteContext | FileReference> = [], selection = { start: 0, end: text.length }) => buildComposerClipboard({ text, contexts }, selection, NONCE);
const encode = (value: unknown) => btoa(JSON.stringify(value));

test("A copied label puts exactly its characters on the clipboard, by the browser and not by us", () => {
  assert.equal(copy("just words"), undefined); assert.equal(copy("see [Image 1: close button] here"), undefined); assert.equal(copy("[Image 1: close button]"), undefined);
  const mixed = copy(`[Image 1: my words] ${QUOTE}`, [quote])!; assert.equal(mixed.plain, "[Image 1: my words] ❝1 Hello");
  assert.deepEqual(Object.keys(JSON.parse(Buffer.from(/data-t3-composer="([^"]+)"/.exec(mixed.html)![1]!, "base64").toString())).sort(), ["contexts", "nonce", "text", "v"]); assert.equal(mixed.html.includes("<img"), false);
  const pasted = planComposerPaste(parseComposerClipboardHtml(mixed.html, NONCE)!, { text: "", contexts: [] }, { start: 0, end: 0 }, counter()); assert.equal(pasted.text, `[Image 1: my words] ${QUOTE}`);
});
test("A half-selected quote is widened to the whole of it", () => {
  assert.equal(copy(QUOTE, [quote], { start: 3, end: 3 }), undefined);
  const text = `ab ${QUOTE} cd`; assert.deepEqual(copy(text, [quote], { start: 1, end: text.indexOf("(t3-") + 4 })!.range, { start: 1, end: text.indexOf(" cd") });
});
test("A file's link copies as its name, and stays a link only where the draft has the file", () => {
  const link = "[doc.pdf](t3-context://v1/file/file_1)", clip = copy(`${link}!`)!; assert.equal(clip.plain, "doc.pdf!"); assert.ok(!clip.html.includes("t3-context://"));
  const payload = parseComposerClipboardHtml(clip.html)!, own = { key: "f", contextId: "file_1", name: "doc.pdf", mimeType: "application/pdf", sizeBytes: 1 };
  assert.equal(planComposerPaste(payload, { text: link, contexts: [], attachments: [own] }, { start: 0, end: 0 }, counter()).text, `${link}!${link}`);
  assert.equal(planComposerPaste(payload, { text: "", contexts: [] }, { start: 0, end: 0 }, counter()).text, "doc.pdf!");
});
test("Quotes and @ file references travel in the payload with only what the selection holds", () => {
  const other = { ...quote, contextId: "quote_b" };
  const clip = copy(`See [❝1 Hello](t3-context://v1/assistant-quote/quote_a) and @a.ts`, [quote, other, file])!;
  const payload = parseComposerClipboardHtml(clip.html, NONCE)!;
  assert.deepEqual(payload.contexts.map((context) => context.type === "assistant" ? context.contextId : context.type === "file" ? context.inlineText : context.type), ["quote_a", "@a.ts"]);
  assert.equal(clip.plain, "See ❝1 Hello and @a.ts");
});
test("Hostile or malformed clipboard HTML is ignored or rejected", () => {
  assert.equal(parseComposerClipboardHtml("<b>plain html</b>"), undefined);
  assert.equal(parseComposerClipboardHtml('<span data-t3-composer="bm90IGpzb24="></span>'), undefined);
  assert.equal(parseComposerClipboardHtml(`<span data-t3-composer="${encode({ v: 1, nonce: NONCE, text: "x", contexts: [{ type: "file" }]})}"></span>`, NONCE), undefined);
});

test("Quotes keep their id in a new draft, get a fresh one when it is in use, and file tokens never hijack another file", () => {
  const payload = parseComposerClipboardHtml(copy("[❝1 Hello](t3-context://v1/assistant-quote/quote_a) @a.ts", [quote, file])!.html, NONCE)!;
  const empty = planComposerPaste(payload, { text: "", contexts: [] }, { start: 0, end: 0 }, counter());
  assert.deepEqual(empty.contexts.map((context) => context.type === "assistant" ? context.contextId : context.type === "file" ? context.inlineText : context.type), ["quote_a", "@a.ts"]);
  assert.equal(empty.text, payload.text);
  const both = planComposerPaste(payload, { text: empty.text, contexts: empty.contexts }, { start: empty.text.length, end: empty.text.length }, counter());
  const ids = collectComposerContextReferences(both.text).map((reference) => reference.contextId);
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(both.contexts.filter((context) => context.type === "assistant").map((context) => context.contextId), ids);
  assert.equal(both.contexts.filter((context) => context.type === "file").length, 1);
  const elsewhere = planComposerPaste(payload, { text: "", contexts: [{ ...file, uri: "file:///w/other/a.ts" }] }, { start: 0, end: 0 }, counter());
  assert.deepEqual(elsewhere.contexts.filter((context) => context.type === "file").map((context) => context.inlineText), ["@a.ts", undefined]);
});
test("Pasting replaces the selected text and never splits a reference in the destination", () => {
  const payload = parseComposerClipboardHtml(copy("new @a.ts", [file])!.html, NONCE)!, text = `keep ${QUOTE} end`, inside = text.indexOf("Hello");
  assert.equal(planComposerPaste(payload, { text, contexts: [quote] }, { start: inside, end: inside }, counter()).text, `keep ${QUOTE}new @a.ts end`);
  assert.equal(planComposerPaste(payload, { text, contexts: [quote] }, { start: 0, end: 4 }, counter()).text, `new @a.ts ${QUOTE} end`);
});
test("What an earlier version put on the clipboard is read without its pictures: they stay as their words", () => {
  const html = `<span data-t3-composer="${encode({ v: 1, text: "see ![close button](t3-context://v1/image/image_a)", contexts: [], attachments: [{ key: "k", contextId: "image_a", name: "a.png", mimeType: "image/png", sizeBytes: 5 }] })}"><img data-t3-context-id="image_a" src="data:image/png;base64,AAAA"></span>`;
  const payload = parseComposerClipboardHtml(html)!; assert.deepEqual(Object.keys(payload), ["text", "contexts"]);
  assert.equal(planComposerPaste(payload, { text: "", contexts: [] }, { start: 0, end: 0 }, counter()).text, "see close button");
});
test("A payload without this session's nonce pastes only visible text, never hidden file or quote contexts", () => {
  const text = "[❝1 Hello](t3-context://v1/assistant-quote/quote_a) @a.ts";
  const unsigned = buildComposerClipboard({ text, contexts: [quote, file] }, { start: 0, end: text.length })!.html;
  const otherSession = buildComposerClipboard({ text, contexts: [quote, file] }, { start: 0, end: text.length }, "other-session")!.html;
  for (const [html, nonce] of [[unsigned, NONCE], [otherSession, NONCE], [copy(text, [quote, file])!.html, undefined]] as const) {
    const payload = parseComposerClipboardHtml(html, nonce)!;
    assert.deepEqual(payload.contexts, []);
    const pasted = planComposerPaste(payload, { text: "", contexts: [] }, { start: 0, end: 0 }, counter());
    assert.deepEqual(pasted.contexts, []);
    assert.equal(pasted.text, "❝1 Hello @a.ts");
  }
  assert.equal(parseComposerClipboardHtml(`<span data-t3-composer="${encode({ v: 1, text: "x".repeat(200_001), contexts: [] })}"></span>`), undefined);
});
