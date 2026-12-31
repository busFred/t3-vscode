import test from "node:test";
import assert from "node:assert/strict";
import type { DraftAttachment } from "./composerAttachments.js";
import { fileReferenceLink, formatComposerMessage, freeFileToken, insertFileReference, responseContextRecord, type ComposerContext, type FileReference } from "./composerContext.js";
import { besideDraft, joinDrafts } from "./joinContexts.js";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { fileReferenceOccurrences } from "./references.js";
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
test("The same words on two pages of a PDF stay two quotes when drafts are joined", () => {
  const quoted = (start: string, page: number): ViewDraft => insertFileReference(start, [], { type: "file", uri: "file:report.pdf?attachment=a", path: "report.pdf", label: "report.pdf", text: "the result", pages: { start: page, end: page } }, { start: start.length, end: start.length });
  const own = quoted("Mine ", 2), other = quoted("Theirs ", 8);
  for (const joined of [joinDrafts(own, other), joinUnsent(own, other), joinDrafts(besideDraft(other, own), other)]) {
    assert.equal(joined.text.trim().replace(/\s+/g, " "), 'Mine @"report.pdf (page 2)" Theirs @"report.pdf (page 8)"'); assert.deepEqual(joined.contexts.map((context) => context.type === "file" && context.pages?.start), [2, 8]);
    const sent = formatComposerMessage(joined.text, joined.contexts); for (const page of [2, 8]) assert.equal(sent.split(`[@report.pdf (page ${page})](file:report.pdf?attachment=a)`).length, 3, "In the text and above its words");
  }
  const again = joinDrafts(own, quoted("Theirs ", 2)); assert.equal(again.contexts.length, 1, "The same page is the same quote");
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

/** The text with what each label stands for in its place. */
const said = ({ text, contexts }: Pick<ViewDraft, "text" | "contexts">): string => {
  const labels = [...fileReferenceOccurrences(text, contexts).map(({ start, end, context }) => ({ start, end, of: [context.uri, context.range?.start.column ?? 0, context.text ?? "whole"].join("|") })),
    ...collectComposerContextReferences(text).map(({ start, end, contextId }) => { const found = contexts.filter((context) => context.type === "assistant" && context.contextId === contextId); assert.equal(found.length, 1, contextId); const { citation } = found[0] as { citation: { text: string; comment?: string } }; return { start, end, of: `${citation.text}|${citation.comment ?? "no comment"}` }; })];
  return labels.sort((a, b) => b.start - a.start).reduce((text, { start, end, of }) => `${text.slice(0, start)}<${of}>${text.slice(end)}`, text).replace(/ +$/gm, "").trim();
};
const selected = (name: string, column: number, text: string): FileReference => ({ type: "file", uri: `file:///work/${name}`, path: name, label: "index.ts", range: { start: { line: 1, column }, end: { line: 1, column: column + 3 } }, text });
const placed = (text: string, contexts: ReadonlyArray<ComposerContext>, file: FileReference) => insertFileReference(text, contexts, file, { start: text.length, end: text.length });

test("Two quotes of the same words keep a comment each", () => {
  const mine = reopened(`One. ${quoteWith("only cost")} and ${quoteWith("only cost")}`, []), joined = joinUnsent(mine, reopened(`One. Two ${quoteWith("only cost")}`, []));
  assert.equal(joined.contexts.length, 3); assert.equal(said(joined), "One. <said|only cost> and <said|only cost>\n\nTwo <said|only cost>");
  for (const draft of [joined, joinDrafts(mine, reopened(quoteWith("only cost"), []))]) for (const at of draft.contexts.keys()) assert.equal(said({ ...draft, contexts: draft.contexts.map((context, index) => index === at && context.type === "assistant" ? { ...context, citation: { ...context.citation, comment: "changed" } } : context) as never }).split("changed").length, 2);
});
test("A selection named twice and a later text of the same lines come back as they were, and are three plain links to the agent", () => {
  const older = selected("a/index.ts", 1, "old"), first = placed("See ", [], older), twice = placed(first.text, first.contexts, older), joined = joinUnsent(twice, placed("Theirs ", [], selected("a/index.ts", 1, "new")));
  const sent = formatComposerMessage(joined.text, joined.contexts), again = reopened(joined.text, joined.contexts), old = "<file:///work/a/index.ts|1|old>"; assert.equal(said(again), `See ${old} ${old}\n\nTheirs <file:///work/a/index.ts|1|new>`); assert.equal(again.text.trim(), joined.text.trim()); assert.equal(formatComposerMessage(again.text, again.contexts), sent);
  const below = (file: FileReference) => `${fileReferenceLink(file)}\nSelected range: 1:1–1:4 (end exclusive). Snapshot from the editor, including unsaved changes.\n\`\`\`\n${file.text}\n\`\`\``, link = "[@index.ts:1](file:///work/a/index.ts#L1)", other = "[@index.ts (2):1](file:///work/a/index.ts#L1)";
  assert.equal(sent, `See ${link} ${link}\n\nTheirs ${other}\n\n${below(older)}\n\n${below({ ...older, label: "index.ts (2)", text: "new" })}`);
  // As 0.3.26 wrote it, where one link could stand for two selections of a line: it reads the first one.
  const before = `See ${link} and ${link}\n\n${below(older)}\n\n${below(older).replace("1:1–1:4", "1:5–1:8").replace("old", "end")}`; assert.equal(said(reopenMessage("unsent", { text: before, attachments: [] })!), `See ${old} and ${old}`);
});
test("The same selection put in again takes the place of its own label only", () => {
  const joined = joinUnsent(placed("Mine ", [], selected("a/index.ts", 1, "old")), placed("Theirs ", [], selected("a/index.ts", 1, "new"))), before = said(joined);
  for (const text of ["old", "new"]) { const { text: next, contexts } = placed(joined.text, joined.contexts, selected("a/index.ts", 1, text)); assert.equal(contexts.length, 2); assert.equal(said({ text: next, contexts }), `${before} <file:///work/a/index.ts|1|${text}>`); }
  const changed = placed(joined.text, joined.contexts, selected("a/index.ts", 1, "newest")); assert.equal(said(changed), `${before.replace("old", "newest")} <file:///work/a/index.ts|1|newest>`);
});
test("Whatever two messages hold, each label of the joined one means what it meant, also after it was saved and opened again", () => {
  let seed = 1; const below = (count: number): number => { seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0; return ((seed ^ seed >>> 13) >>> 0) % count; }, one = <T>(of: ReadonlyArray<T>): T => of[below(of.length)]!;
  type Label = FileReference | { readonly quote: string; readonly comment?: string };
  const label = (): Label => below(2) ? { quote: one(["cost", "speed"]), ...one([{}, { comment: "only this" }, { comment: "not this" }]) } : below(6) ? selected(one(["a/index.ts", "b/index.ts"]), one([1, 5]), one(["old", "new"])) : { type: "file", uri: "file:///work/a/index.ts", path: "a/index.ts", label: "index.ts" };
  const words = (first: string): Array<string | Label> => [first, ...Array.from({ length: below(4) }, () => below(4) ? label() : "and")], block = (first: string) => Array.from({ length: below(3) }, (_, index) => words(`${first} ${index}`));
  // Both boxes give the same names, as each knows only its own text.
  const box = (blocks: ReadonlyArray<ReadonlyArray<string | Label>>): ViewDraft => {
    const contexts: ComposerContext[] = [], files: FileReference[] = []; let quotes = 0;
    const text = blocks.map((words) => words.map((word) => {
      if (typeof word === "string") return word;
      if ("quote" in word) { const contextId = `quote_${quotes += 1}`; contexts.push({ type: "assistant", contextId, citation: { version: 1, environmentId: "e", threadId: "t", messageId: "m", text: word.quote, start: 0, end: word.quote.length, prefix: "", suffix: "", ...(word.comment ? { comment: word.comment } : {}) } as never }); return `[quote](t3-context://v1/assistant-quote/${contextId})`; }
      const known = files.find(({ uri, range, text }) => uri === word.uri && range?.start.column === word.range?.start.column && text === word.text), file = known ?? { ...word, inlineText: freeFileToken(word, files) }; if (!known) { files.push(file); contexts.push(file); } return file.inlineText!;
    }).join(" ")).join("\n\n");
    return below(2) ? reopened(text, contexts) : { text, contexts };
  };
  for (let turn = 0; turn < 150; turn += 1) {
    const at = `seed ${seed}`, common = block("Both"), mine = [...common, words("Mine"), ...block("Mine")], theirs = [...common, words("Theirs"), ...block("Theirs")], own = box(mine), other = box(theirs), rest = said(box(theirs.slice(common.length)));
    const check = (joined: ViewDraft, expected: string) => {
      assert.equal(said(joined), expected, at); const again = reopened(joined.text, joined.contexts); assert.equal(said(again), expected, at); assert.equal(reopened(again.text, again.contexts).text, again.text, at);
      for (const draft of [joined, again]) for (const changed of draft.contexts) if (changed.type === "assistant") assert.equal(said({ ...draft, contexts: draft.contexts.map((context) => context === changed ? { ...changed, citation: { ...changed.citation, comment: "changed" } } : context) }).split("changed").length, 2, at);
    };
    check(joinUnsent(own, other), `${said(own)}\n\n${rest}`); for (const joined of [joinDrafts(own, other), joinDrafts(besideDraft(other, own), other)]) check(joined, `${said(own)}\n\n${said(other)}`);
  }
});
