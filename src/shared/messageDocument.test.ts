import test from "node:test";
import assert from "node:assert/strict";
import { getSchema } from "@tiptap/core";
import { serializeEditorDoc } from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import { messageExtensions } from "../webview/messageEditor/extensions.js";
import { buildMessage, REFERENCE_NODE, type MessageParts } from "./messageDocument.js";
import { asideWithLabel, liveAttachments } from "./pictureLabels.js";
import type { DraftAttachment } from "./composerAttachments.js";

const schema = getSchema(messageExtensions(() => { throw new Error("Nothing is drawn here."); }, () => undefined));
const picture: DraftAttachment = { key: "a", contextId: "image_1_a", number: 1, name: "a.png", words: ["close button"], mimeType: "image/png", sizeBytes: 3 };
const parts: MessageParts = { attachments: [picture], contexts: [{ type: "file", uri: "file:///w/src/a b.ts", path: "src/a b.ts", label: "src/a b.ts", inlineText: "@src/a b.ts:4-9", range: { start: { line: 4, column: 1 }, end: { line: 9, column: 1 } }, text: "code" }],
  skill: (name) => name === "review" ? { label: "Review", description: null } : null };
const written = (text: string) => serializeEditorDoc(buildMessage(schema, text, parts)).value;
const chips = (text: string) => { const found: string[] = []; buildMessage(schema, text, parts).descendants((node) => { if (node.type.name === REFERENCE_NODE) found.push(`${node.attrs.kind}:${node.attrs.source}`); else if (node.type.name === "composer-skill") found.push(`skill:${node.attrs.skillName}`); }); return found; };

test("Labels stand in the message as one piece each, and come back as they were written", () => {
  const text = "The [Image 1: close button] in @src/a b.ts:4-9 and [log](t3-context://v1/environment/environment_x) with $review now";
  assert.deepEqual(chips(text), ["picture:[Image 1: close button]", "editor-file:@src/a b.ts:4-9", "environment:[log](t3-context://v1/environment/environment_x)", "skill:review"]);
  assert.equal(written(text), text);
  assert.deepEqual(chips("`[Image 1: close button]` [Image 2: other] [Image 1: closed]"), [], "Not in code, nor for a picture or words that are not there");
  assert.deepEqual(chips("- **[Image 1: close button]**\n> @src/a b.ts:4-9"), ["picture:[Image 1: close button]", "editor-file:@src/a b.ts:4-9"]);
});
test("Whatever a message holds, what is stored and sent stays the same letter by letter", () => {
  const pieces = ["a", "word ", " ", "  ", "\n", "\n\n", "\n\n\n", "\t", "\r", "- ", "* ", "+ ", "-\n", "- [ ] ", "- [x] ", "- [X]  ", "1. ", "7) ", "10. ", "  - ", "\t1. ", "> ", ">", ">> ", "# ", "###### ", "#", "**", "__", "*", "_", "~~", "~", "`", "``", "```", "```ts\n", "\n```\n", "~~~\n", "---", "\n---\n", "***", "***\n", "\\", "\\*", "\\n", "[a](b)", "[", "](", "<u>x</u>", "<br>", "&amp;", "$", "$$", "$x$", "$review ", "/side ", "@", "@src/a b.ts:4-9", "@file.md ", "[Image 1: close button]", "[Image 1]", "[log](t3-context://v1/environment/environment_x)", "![p](t3-context://v1/image/image_1_a)", "[own](t3-context://v1/file/own_0_own)", "|a|b|\n|-|-|\n", "https://a.b/c_d_e", "é", "👩‍👩‍👧", "مرحبا ", "\u200b", "\u00a0", "\ufeff"];
  let seed = 7; const next = (below: number) => { seed = seed * 48271 % 2147483647; return seed % below; };
  for (let round = 0; round < 4000; round += 1) {
    const text = Array.from({ length: 1 + next(14) }, () => pieces[next(pieces.length)]).join("");
    const back = written(text); if (back === text) continue;
    // Only a table is written anew, once and for all: no letter goes or comes, only its bars, its dashes and the space around them.
    const letters = (text: string) => text.replace(/^\s*\|(?:[ \t]*-*[ \t]*\|)+[ \t]*$/gm, "").replace(/[\s|]/g, "");
    assert.ok(text.includes("|a|b|\n|-|-|\n"), JSON.stringify(text)); assert.equal(letters(back), letters(text), JSON.stringify(text)); assert.equal(written(back), back, JSON.stringify(text));
  }
});
test("A table is written in one way, with everything a cell can hold", () => {
  const inside = (text: string) => { let found = false; buildMessage(schema, text, parts).descendants((node) => { found ||= node.type.name === "table"; return !found; }); return found; };
  assert.equal(written("Look\n|a|b|\n|:-|-:|\n| `x\\|y` |**b** <br/> c|\nplain"), "Look\n\n| a | b |\n| :--- | ---: |\n| `x\\|y` | **b** <br> c |\n| plain |  |\n");
  for (const text of ["| [Image 1: close button] | @src/a b.ts:4-9 |\n| --- | --- |\n| [log](t3-context://v1/environment/environment_x) | $review |\n", "- a\n\n| a |\n| --- |\n\n1. b"]) { assert.equal(written(text), text); assert.ok(inside(text)); }
  assert.deepEqual(chips("| [Image 1: close button] | @src/a b.ts:4-9 |\n| --- | --- |\n"), ["picture:[Image 1: close button]", "editor-file:@src/a b.ts:4-9"]);
  for (const text of ["```\n| a |\n| --- |\n```", "a | b\nc | d"]) { assert.equal(written(text), text); assert.ok(!inside(text), text); }
});
test("A picture leaves the message with its label and comes back with it", () => {
  const label = "See [Image 1: close button].", gone = asideWithLabel([picture], label, "See .");
  assert.equal(gone[0]!.aside, true); assert.deepEqual(liveAttachments("See .", gone), []);
  assert.deepEqual(liveAttachments(label, gone).map(({ key }) => key), ["a"]);
});
