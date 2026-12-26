import test from "node:test";
import assert from "node:assert/strict";
import { insertAttachmentReferences, type DraftAttachment } from "./composerAttachments.js";
import { buildComposerClipboard, parseComposerClipboardHtml, planComposerPaste, type ComposerClipboardPayload } from "./composerClipboard.js";
import { liveAttachments, pictureId, pictureLabels, toSentMessage, withoutPicture, withWords } from "./pictureLabels.js";
import * as model from "./testing/draftModel.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a53sAAAAASUVORK5CYII=";
/** The draft as the extension keeps it. */
class Real {
  text = ""; files: ReadonlyArray<DraftAttachment> = []; private last = 0;
  number = () => ++this.last;
  private place(next: { text: string; replaced?: string }, files: ReadonlyArray<DraftAttachment>) { this.text = next.text; this.files = files.map((file) => file.key === next.replaced ? { ...file, aside: true } : file); }
  add(marked: model.ModelRange, incoming: ReadonlyArray<model.Incoming>) {
    const files = incoming.map((file): DraftAttachment => file.picture ? (() => { const number = this.number(); return { key: file.id, number, contextId: pictureId(number), name: file.name, mimeType: "image/png", sizeBytes: 67, previewUrl: PNG }; })() : { key: file.id, contextId: file.id, name: file.name, mimeType: "text/plain", sizeBytes: 3 });
    const next = insertAttachmentReferences(this.text, files, { start: marked.from, end: marked.to }, { useSelectedTextAsImageDescription: true }, this.files);
    this.place(next, [...this.files, ...next.files]);
  }
  paste(marked: model.ModelRange, clip: ComposerClipboardPayload, fits: boolean, id: () => string) {
    const plan = planComposerPaste(clip, { text: this.text, contexts: [], attachments: this.files }, { start: marked.from, end: marked.to }, id, fits, this.number);
    this.place(plan, [...plan.present, ...plan.attachments]);
  }
}
const typed = ["word", "word", " ", "  ", "\n", "\t", "two words", "[", "]", "foo[1]\\bar", "image", "Picture", "Picture 8", "chart.png", "👩‍💻 ok", "صورة الزر", "a\r\nb", "x".repeat(201), "end.", "[Image 1: word]"];

/** Does the same to both, at random, and compares the whole text and what is sent after each step. */
function run(seed: number, steps: number): void {
  let state = seed * 7919 + 1; const random = (below: number) => { state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff; return (state >> 8) % below; };
  const tabs = [0, 1].map(() => ({ real: new Real(), model: { text: "", pictures: [], next: 1, files: new Set() } as model.ModelDraft, past: [""] })), log: string[] = [];
  let clip: { real?: ComposerClipboardPayload; model: model.ModelClip } | undefined, count = 0; const id = () => `new${++count}`;
  for (let step = 0; step < steps; step++) {
    const tab = tabs[random(4) ? 0 : 1]!, { real, model: draft, past } = tab, labels = model.labelsOf(draft), text = draft.text;
    // Never between the halves of one character, nor inside the address of a link, which only its own checks need.
    const whole = (at: number) => /[\uDC00-\uDFFF]/.test(text[at] ?? "") ? at + 1 : at, point = () => { const at = whole(random(text.length + 1)), link = [...text.matchAll(/\]\(t3-context:[^)]*\)/g)].find((match) => match.index < at && at < match.index + match[0].length); return link ? link.index + link[0].length : at; };
    const label = labels.length ? labels[random(labels.length)] : undefined;
    const mark = (): model.ModelRange => { const kind = random(6); if (label && kind < 2) return { from: Math.max(0, label.from - (kind && text[label.from - 1] === " " ? 1 : 0)), to: label.to }; if (kind === 2) { const words = [...text.matchAll(/[^\s[\]\\]+(?: [^\s[\]\\]+)?/g)]; const word = words[random(Math.max(1, words.length))]; if (word) return { from: word.index, to: word.index + word[0].length }; } const a = point(), b = random(2) ? a : point(); return { from: Math.min(a, b), to: Math.max(a, b) }; };
    const action = random(13), before = text; let what = "";
    if (action <= 3) { const at = action ? { from: point(), to: 0 } : mark(), range = { from: at.from, to: Math.max(at.from, at.to) }, words = typed[random(typed.length)]!; what = `type ${JSON.stringify(words)} ${range.from}-${range.to}`; model.type(draft, range, words); real.text = real.text.slice(0, range.from) + words + real.text.slice(range.to); }
    else if (action <= 5) { const range = mark(), incoming = Array.from({ length: 1 + random(3) }, () => ({ id: `file_${++count}`, name: ["image.png", "chart.png", "word"][random(3)]!, picture: random(4) > 0 })); what = `files ${JSON.stringify(incoming)} ${range.from}-${range.to}`; model.addFiles(draft, range, incoming.map((file) => ({ ...file }))); real.add(range, incoming); }
    else if (action <= 7) {
      const range = mark(); if (range.from === range.to) continue; what = `${action === 7 ? "cut" : "copy"} ${range.from}-${range.to}`; const expected = model.copy(draft, range), built = buildComposerClipboard({ text: real.text, contexts: [], attachments: real.files }, { start: range.from, end: range.to });
      if (built) { assert.deepEqual(built.range, { start: expected.range.from, end: expected.range.to }, what); const payload = parseComposerClipboardHtml(built.html)!; assert.equal(payload.text, expected.clip.text); clip = { real: payload, model: expected.clip }; }
      else { assert.equal(expected.clip.labels.length, 0, what); clip = { model: expected.clip }; }
      if (action === 7) { model.type(draft, expected.range, ""); real.text = real.text.slice(0, expected.range.from) + real.text.slice(expected.range.to); }
    } else if (action <= 9 && clip) {
      const range = mark(), fits = random(5) > 0; what = `paste ${JSON.stringify(clip.model)} ${range.from}-${range.to}${fits ? "" : " full"}`;
      if (clip.real) { model.paste(draft, range, clip.model, fits, id); real.paste(range, clip.real, fits, id); } else { model.type(draft, range, clip.model.text); real.text = real.text.slice(0, range.from) + clip.model.text + real.text.slice(range.to); }
    } else if (action === 10 && label) { const words = ["", "word", "new words", "chart.png"][random(4)]!, file = real.files.find((entry) => entry.number === label.picture.number)!; what = `describe ${label.from} ${words}`; model.describe(draft, label, words); real.files = real.files.map((entry) => entry === file ? withWords(entry, words, true) : entry); real.text = real.text.slice(0, label.from) + (words ? `[Image ${file.number}: ${words}]` : `[Image ${file.number}]`) + real.text.slice(label.to); }
    else if (action === 11) { const shown = model.shownPictures(draft); if (!shown.length) continue; const picture = shown[random(shown.length)]!, file = real.files.find((entry) => entry.number === picture.number)!; what = `remove ${picture.number}`; model.remove(draft, picture); real.text = withoutPicture(real.text, file); real.files = real.files.filter((entry) => entry !== file); }
    else if (action === 12) { const back = past[random(past.length)]!; what = "undo"; draft.text = back; real.text = back; }
    if (!what) continue; past.push(before); log.push(what);
    const where = () => `seed ${seed}, step ${step}, from ${JSON.stringify(before)}\n${log.slice(-3).join("\n")}`;
    assert.equal(real.text, draft.text, where());
    assert.deepEqual(liveAttachments(real.text, real.files).flatMap(({ number }) => number ?? []).sort((a, b) => a - b), model.shownPictures(draft).map(({ number }) => number).sort((a, b) => a - b), where());
    assert.equal(toSentMessage(real.text, liveAttachments(real.text, real.files)).text.replace(/\]\(t3-context:\/\/v1\/image\/image_(\d+)_[^)]*\)/g, "](picture $1)"), model.sent(draft), where());
    assert.equal(pictureLabels(real.text, real.files).length, model.labelsOf(draft).length, where());
  }
}
test("Whatever is done to two drafts, the whole text is what the rules say, and that is what is sent", () => {
  // More, once: DRAFT_MODEL_SEEDS=20001-25000.
  const [from, to] = (process.env.DRAFT_MODEL_SEEDS ?? "1-400").split("-").map(Number); for (let seed = from!; seed <= to!; seed++) run(seed, 40);
});
