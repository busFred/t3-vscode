import assert from "node:assert/strict";
import test from "node:test";
import { reopenedRequestId } from "@t3tools/contracts/orchestrationV2";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import { answerWords, parseAnswerEdit, type AnswerEdit } from "../shared/heldAnswers.js";
import { AnswerRefused, HeldAnswers, type AnswerPort, type AnswerRef } from "./heldAnswers.js";

const ref: AnswerRef = { machine: "here", threadId: "t", requestId: "ask" }, still = () => {};
const text = (customAnswer: string, question = "q"): AnswerEdit => ({ type: "answer", question, answer: { customAnswer } });
const file = (key: string, question = "q"): AnswerEdit => ({ type: "add", file: { key, question, name: `${key}.txt`, type: "text/plain" }, base64: Buffer.from(key).toString("base64") });
type Saved = ReturnType<AnswerPort<string>["saved"]>;
function book(saved: Saved = [], upload = async (key: string) => `up-${key}`) {
  const log = { uploads: [] as string[], released: [] as string[], saved };
  const answers = new HeldAnswers<string>({ upload: (entry, bytes, machine) => { log.uploads.push(`${machine}:${entry.key}:${Buffer.from(bytes)}`); return upload(entry.key); },
    release: (id) => { log.released.push(id); }, changed: () => {}, saved: () => log.saved, save: (all) => { log.saved = JSON.parse(JSON.stringify(all)) as Saved; } });
  const at = (where = ref) => answers.ofThread(where.machine, where.threadId).ask;
  return { answers, log, at, edit: (...edits: AnswerEdit[]) => edits.reduce((_, edit) => answers.edit(ref, at()?.revision ?? 0, edit), 0) };
}

test("Nothing leaves before Submit; a file taken out never does", async () => {
  const { answers, log, edit, at } = book(); const revision = edit(file("a"), text("one"), { type: "remove", key: "a" }, file("b")); assert.deepEqual(log.uploads, []);
  const sent: unknown[] = []; await answers.submit(ref, revision, still, async (...all) => { sent.push(all); });
  assert.deepEqual([sent, log, at()], [[[{ q: { customAnswer: "one" } }, { q: ["up-b"] }]], { uploads: ["here:b:b"], released: [], saved: [] }, undefined]);
});

test("Files stand in the order in which they were added, each once, whichever view sends them and when", () => {
  const { edit, at } = book(), added = (key: string, added: number): AnswerEdit => { const add = file(key) as Extract<AnswerEdit, { type: "add" }>; return { ...add, file: { ...add.file, added } }; }, keys = () => at()!.files.map(({ key }) => key);
  // The second one is there first, is taken out by another view, and comes back after the first one.
  edit(added("b", 2), { type: "remove", key: "b" }, added("a", 1), added("b", 2), added("c", 3)); assert.deepEqual(keys(), ["a", "b", "c"]); edit(added("a", 1)); assert.deepEqual(keys(), ["a", "b", "c"]);
  // Of an older state: in front, in their own order.
  edit(file("old"), file("older")); assert.deepEqual(keys(), ["old", "older", "a", "b", "c"]);
  assert.deepEqual([parseAnswerEdit(added("a", 1)), parseAnswerEdit(file("old"))], [added("a", 1), file("old")]); assert.throws(() => parseAnswerEdit(added("a", Number.NaN)), /Invalid answer/);
});

test("Of two views only the one that has seen everything can change or send", async () => {
  const { answers, log, edit, at } = book(), seen = edit(text("one"), file("a")), now = edit({ type: "remove", key: "a" });
  assert.throws(() => answers.edit(ref, seen, text("old")), /another place/); await assert.rejects(answers.submit(ref, seen, still, async () => assert.fail()), /another place/);
  let during: unknown; await answers.submit(ref, now, still, async () => { during = at()?.sending; assert.throws(() => answers.edit(ref, now, text("late")), /being sent/); });
  assert.deepEqual([during, log.uploads], [true, []]);
});

test("A reload keeps text, choices and page, also a cleared text, and names the files it lost", async () => {
  const first = book(); first.edit(text(""), { type: "answer", question: "pick", answer: { selectedOptionValues: ["Left"] } }, file("a"), { type: "show", index: 1 });
  assert.doesNotMatch(JSON.stringify(first.log.saved), /base64|bytes/);
  const { answers, log, edit, at } = book(first.log.saved), held = at()!;
  assert.deepEqual([held.answers, held.index, held.files], [{ q: { customAnswer: "" }, pick: { selectedOptionValues: ["Left"] } }, 1, [{ key: "a", question: "q", name: "a.txt", type: "text/plain", missing: true }]]);
  await assert.rejects(answers.submit(ref, held.revision, still, async () => assert.fail()), /a\.txt was not kept/);
  const again: AnswerEdit = { type: "add", file: { key: "new", question: "q", name: "a.txt", type: "text/plain" }, base64: "eA==" }; edit(again);
  assert.deepEqual(at()!.files.map(({ key, missing }) => [key, missing]), [["new", undefined]]); await answers.submit(ref, at()!.revision, still, async () => {}); assert.deepEqual(log.uploads, ["here:new:x"]);
  assert.equal(book(first.log.saved.map((entry) => ({ ...entry, updatedAt: Date.now() - 91 * 86_400_000 }))).at(), undefined, "ninety days");
});

test("The page is kept before the first edit too, and is no answer by itself", () => {
  const first = book(); first.answers.edit(ref, 0, { type: "show", index: 2 }); const { answers, at, edit } = book(first.log.saved);
  assert.deepEqual([at()?.index, answers.has(ref)], [2, false]); edit(text("there")); assert.deepEqual([at()?.index, answers.has(ref)], [2, true]);
});

test("Opened again under a new request, text and files are there; another machine with the same chat has neither", () => {
  const { answers, edit, at } = book(); edit(text("half"), file("a"));
  assert.equal(Buffer.from(answers.bytes({ ...ref, requestId: reopenedRequestId("ask", CommandId.make("c1")) }, "a")).toString(), "a");
  const copy = { ...ref, machine: "copy" }; assert.equal(at(copy), undefined); assert.throws(() => answers.bytes(copy, "a")); answers.edit(copy, 0, text("there"));
  answers.removeThreads("here", new Set(["t"])); assert.deepEqual([at(), at(copy)?.answers.q?.customAnswer], [undefined, "there"]);
});

test("When the second upload fails, or something changed after the first, nothing is sent and all stays", async () => {
  const { answers, log, edit, at } = book([], async (key) => { if (key === "b") throw new Error("offline"); return `up-${key}`; }), revision = edit(text("one"), file("a"), file("b"));
  await assert.rejects(answers.submit(ref, revision, still, async () => assert.fail()), /offline/); assert.deepEqual([log.uploads.length, log.released], [2, ["up-a"]]);
  let on = true; const check = () => { if (!on) throw new Error("off"); }, slow = book([], async (key) => { on = false; return key; }), before = slow.edit(file("a"), file("b"));
  await assert.rejects(slow.answers.submit(ref, before, check, async () => assert.fail()), /off/); assert.deepEqual(slow.log.uploads, ["here:a:a"]);
  assert.deepEqual([at()?.files.length, at()?.answers.q?.customAnswer, at()?.revision, at()?.sending, at()?.unsure], [2, "one", revision, undefined, undefined]);
});

test("A lost reply is said until the answer goes, over edits, a refusal and a reload; a refusal alone is not one", async () => {
  const { answers, log, edit, at } = book(), revision = edit(text("one"), file("a")), refusal = Object.assign(new Error("no"), { _tag: "OrchestratorDispatchError" });
  for (const cause of [refusal, new Error("no", { cause: refusal }), new AnswerRefused("no")]) { await assert.rejects(answers.submit(ref, revision, still, async () => { throw cause; }), /no/); assert.equal(at()?.unsure, undefined); }
  log.released.length = 0; await assert.rejects(answers.submit(ref, revision, still, async () => { throw Object.assign(new Error("lost"), { _tag: "RpcClientError" }); }), /lost/);
  assert.deepEqual([at()?.unsure, log.released, book(log.saved).at()?.unsure], [true, [], true], "the server may use the file");
  edit(text("two")); await assert.rejects(answers.submit(ref, at()!.revision, still, async () => { throw refusal; }), /no/); assert.equal(at()?.unsure, true);
});

test("A side question sends its own text and leaves the rest; with a file it is refused", async () => {
  const { answers, edit, at } = book(); let revision = edit(text("/side Why?", "side"), text("mine"), file("a", "side"));
  await assert.rejects(answers.submit(ref, revision, still, async () => assert.fail(), "side"), /takes no files/);
  revision = edit({ type: "remove", key: "a" }, file("b")); await answers.submit(ref, revision, still, async (held, files) => { assert.deepEqual([held.side?.customAnswer, files], ["/side Why?", {}]); }, "side");
  assert.deepEqual([at()?.answers, at()?.files.length], [{ side: {}, q: { customAnswer: "mine" } }, 1]);
  revision = edit({ type: "answer", question: "side", answer: { customAnswer: "/side Why?", selectedOptionValues: ["Left"], notes: { Left: "near the door" } } }); await answers.submit(ref, revision, still, async () => {}, "side");
  assert.deepEqual(at()?.answers.side, { selectedOptionValues: ["Left"], notes: { Left: "near the door" } }, "only what was sent is gone");
});

test("Two lost files of one name come back one by one, and Submit waits for both", async () => {
  const picture = (key: string): AnswerEdit => ({ type: "add", file: { key, question: "q", name: "image.png", type: "image/png", option: "Left" }, base64: "eA==" });
  const first = book(); first.edit(picture("a"), picture("b")); const { answers, edit, at } = book(first.log.saved);
  edit(picture("c")); assert.deepEqual(at()!.files.map(({ key, missing }) => [key, missing]), [["b", true], ["c", undefined]]);
  await assert.rejects(answers.submit(ref, at()!.revision, still, async () => assert.fail()), /image\.png was not kept/);
  const revision = edit(picture("d")); assert.deepEqual(at()!.files.map(({ key }) => key), ["c", "d"]); await answers.submit(ref, revision, still, async (_, files) => { assert.equal(files.q?.length, 2); });
});

test("The words of edits that could not be saved are there to copy", () => {
  assert.equal(answerWords([{ type: "answer", question: "q", answer: { customAnswer: "Mine", notes: { one: "On one", two: " " } } }, { type: "remove", key: "k" }]), "Mine\n\nOn one");
  assert.equal(answerWords([{ type: "answer", question: "q", answer: { selectedOptionValues: ["one"] } }]), "");
});
