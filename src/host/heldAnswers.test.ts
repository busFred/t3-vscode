import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { reopenedRequestId } from "@t3tools/contracts/orchestrationV2";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import type { AnswerEdit } from "../shared/heldAnswers.js";
import { HeldAnswers, type AnswerRef } from "./heldAnswers.js";

const ref: AnswerRef = { machine: "here", threadId: "t", requestId: "ask" };
const text = (customAnswer: string, question = "q"): AnswerEdit => ({ type: "answer", question, asked: `What about ${question}?`, answer: { customAnswer } });
const file = (key: string, question = "q"): AnswerEdit => ({ type: "add", asked: `What about ${question}?`, file: { key, question, name: `${key}.txt`, type: "text/plain" }, base64: Buffer.from(key).toString("base64") });
const REFUSED = new Error("refused"), LOST = new Error("lost");
function book(directory?: string, online = () => true) {
  const uploads: string[] = [], released: string[] = [];
  const answers = new HeldAnswers<string>({ upload: async (entry, bytes, { machine }) => { if (!online()) throw new Error("offline"); uploads.push(`${machine}:${entry.key}:${Buffer.from(bytes)}`); return `up-${entry.key}`; },
    release: (id) => { released.push(id); }, changed: () => {}, refused: (cause) => cause === REFUSED }, directory);
  return { answers, uploads, released };
}
async function folder(t: TestContext) { const directory = await mkdtemp(join(tmpdir(), "t3-answers-")); t.after(() => rm(directory, { recursive: true, force: true })); return directory; }
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("Two views change one answer, and only one that has seen all of it can send it", async () => {
  const { answers, uploads, released } = book();
  answers.edit(ref, file("a")); const seen = answers.edit(ref, text("one")); await tick();
  // The other view takes the file out and adds another; the first one still shows it.
  answers.edit(ref, { type: "remove", key: "a" }); const now = answers.edit(ref, file("b")); await tick();
  assert.deepEqual([uploads, released], [["here:a:a", "here:b:b"], ["up-a"]], "one upload for a file, taken back with it");
  const sent: unknown[] = [];
  await assert.rejects(answers.submit(ref, seen, async (...all) => { sent.push(all); }), /changed in another place/);
  await answers.submit(ref, now, async (...all) => { sent.push(all); });
  assert.deepEqual(sent, [[{ q: { customAnswer: "one" } }, { q: ["up-b"] }]]); assert.equal(answers.get(ref), undefined); assert.deepEqual([uploads.length, released], [2, ["up-a"]], "a sent file stays on the server");
});

test("After a move, a reload and opening the question again the answer is there; text is on disk at once when it counts", async (t) => {
  const directory = await folder(t), first = book(directory);
  first.answers.edit(ref, text("half")); first.answers.edit(ref, file("a")); first.answers.edit(ref, text("whole")); first.answers.edit(ref, { type: "show", index: 1 }); first.answers.flush();
  const again = { ...ref, requestId: reopenedRequestId("ask", CommandId.make("c1")) }, { answers, uploads } = book(directory), held = answers.get(again)!;
  assert.deepEqual([held.answers, held.files.map(({ key }) => key), held.index, held.memory], [{ q: { customAnswer: "whole" } }, ["a"], 1, undefined]); assert.equal(Buffer.from(answers.bytes(again, "a")).toString(), "a");
  await tick(); assert.deepEqual(uploads, [], "nothing goes out before it is sent");
  answers.edit(again, text("last words")); await answers.submit(again, answers.get(again)!.revision, async () => { assert.match(readFileSync(join(directory, readdirSync(directory).find((name) => name.endsWith(".json"))!), "utf8"), /last words.*"unsure":true/); });
  assert.deepEqual([uploads, await readdir(directory)], [["here:a:a"], []]);
});

test("Another machine with the same chat has no such answer", () => {
  const { answers } = book(); answers.edit(ref, file("a"));
  assert.equal(answers.get({ ...ref, machine: "copy" }), undefined); assert.throws(() => answers.bytes({ ...ref, machine: "copy" }, "a"));
  assert.deepEqual([Object.keys(answers.ofThread("here", "t")), Object.keys(answers.ofThread("copy", "t"))], [["ask"], []]);
});

test("Offline edits are kept, and a file goes up when the answer is sent", async (t) => {
  const directory = await folder(t); let online = false;
  const { answers, uploads } = book(directory, () => online); answers.edit(ref, file("a")); const revision = answers.edit(ref, text("typed offline")); await tick();
  assert.equal(answers.get(ref)!.files[0]!.error, "offline"); await assert.rejects(answers.submit(ref, revision, async () => {}), /offline/);
  answers.flush(); assert.equal(book(directory).answers.get(ref)!.answers.q!.customAnswer, "typed offline");
  online = true; await answers.submit(ref, revision, async () => {}); assert.deepEqual(uploads, ["here:a:a"]);
});

test("A refused send changes nothing; a lost receipt says so and nothing more", async (t) => {
  const directory = await folder(t), { answers, released } = book(directory); answers.edit(ref, file("a")); const revision = answers.edit(ref, text("one"));
  await assert.rejects(answers.submit(ref, revision, async () => { throw REFUSED; }), REFUSED); assert.equal(answers.get(ref)!.unsure, undefined);
  let during; await assert.rejects(answers.submit(ref, revision, async () => { during = answers.get(ref)!.sending; assert.throws(() => answers.edit(ref, text("two")), /being sent/); throw LOST; }), LOST);
  assert.equal(during, true); assert.equal(answers.get(ref)!.unsure, true); assert.equal(book(directory).answers.get(ref)!.unsure, true, "also for the next window");
  answers.remove(ref); await tick(); assert.deepEqual([released, await readdir(directory)], [[], []], "the server may use the file");
});

test("A side question takes its own text and files along, and leaves the rest", async () => {
  const { answers } = book(); answers.edit(ref, file("a", "side")); answers.edit(ref, text("/side Why?", "side")); answers.edit(ref, file("b")); const revision = answers.edit(ref, text("mine")), sent: unknown[] = [];
  await answers.submit(ref, revision, async (...all) => { sent.push(all); }, "side");
  assert.deepEqual(sent, [[{ side: { customAnswer: "/side Why?" } }, { side: ["up-a"] }]]); const held = answers.get(ref)!;
  assert.deepEqual([held.answers, held.files.map(({ key }) => key)], [{ side: {}, q: { customAnswer: "mine" } }, ["b"]]);
});

test("The message box gets text, chosen options and files under their questions", () => {
  const { answers } = book(); answers.edit(ref, { type: "answer", question: "q", asked: "Which?", answer: { selectedOptionValues: ["Left", "Right"] } }); answers.edit(ref, text("because", "why")); answers.edit(ref, file("a", "pic"));
  const { text: words, files } = answers.forMessage(ref); assert.equal(words, "> Which?\n\nChosen: Left, Right\n\n> What about why?\n\nbecause\n\n> What about pic?"); assert.deepEqual(files.map(({ key }) => key), ["a"]); assert.ok(answers.get(ref), "it stays until it is deleted");
});

test("Deleting a chat, ninety days and a file nobody names clear the folder; a damaged record stays", async (t) => {
  const directory = await folder(t), first = book(directory); first.answers.edit(ref, file("a")); first.answers.edit({ ...ref, threadId: "other" }, file("b"));
  first.answers.removeThread("here", "t"); assert.equal((await readdir(directory)).length, 2);
  await writeFile(join(directory, `${"0".repeat(40)}-x.bin`), "lost"); await writeFile(join(directory, `${"1".repeat(40)}.json`), "{"); await writeFile(join(directory, `${"1".repeat(40)}-x.bin`), "its file");
  assert.equal(Object.keys(book(directory).answers.ofThread("here", "other")).length, 1); assert.equal((await readdir(directory)).length, 4);
  const name = (await readdir(directory)).find((entry) => entry.endsWith(".json") && !entry.startsWith("111"))!, stored = JSON.parse(readFileSync(join(directory, name), "utf8"));
  writeFileSync(join(directory, name), JSON.stringify({ ...stored, updatedAt: Date.now() - 91 * 86_400_000 })); book(directory); assert.deepEqual((await readdir(directory)).filter((entry) => !entry.startsWith("111")), []);
});
