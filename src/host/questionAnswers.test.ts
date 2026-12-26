import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { reopenedRequestId } from "@t3tools/contracts/orchestrationV2";
import { CommandId } from "@t3tools/contracts/baseSchemas";
import { firstRequestId } from "../shared/reopenedQuestions.js";
import { answerParagraphs } from "../shared/questionAnswers.js";
import { QuestionAnswerStore } from "./questionAnswerStore.js";
import { item, publish, request } from "./testing/requests.js";
import { v2Now } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { viewsHarness, type FakeTransport } from "./testing/fakeTransport.js";

const ask = { id: "q", header: "Edit", question: "Use this text?", options: [] };
const asked = item({ id: "q", type: "user_input_request", requestId: "ask", questions: [ask] });
const open = request({ id: "ask", kind: "user_input" }), dismissed = request({ id: "ask", kind: "user_input", status: "resolved", decision: "cancel", resolvedAt: v2Now });
const typed = { index: 1, answers: { q: { customAnswer: "Not yet" } }, questions: { q: "Use this text?" } };
const file = { key: "k", question: "q", name: "plan.txt", type: "text/plain" }, bytes = new TextEncoder().encode("the plan");
const can = (client: FakeTransport, capabilities: object) => { client.config = { ...client.config, environment: { ...client.config.environment, capabilities: { repositoryIdentity: false, ...capabilities } } as NonNullable<typeof client.config.environment> }; };

test("An unsent answer with its file is there after a reload, also for the request that opens its question again", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "t3-answers-")); t.after(() => rm(directory, { recursive: true, force: true }));
  const first = await viewsHarness({ forkFeaturesEnabled: () => true, answerStore: new QuestionAnswerStore(directory) }); await first.host.selectThread("first");
  first.host.saveAnswer("first", "ask", typed); first.host.keepAnswerFile("first", "ask", file, bytes); await first.host.dispose();
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true, answerStore: new QuestionAnswerStore(directory) }); t.after(() => host.dispose()); await host.selectThread("first");
  assert.deepEqual(host.loadAnswer("first", "ask:reopened:c1"), { ...typed, files: [{ ...file, base64: Buffer.from(bytes).toString("base64") }] });
  assert.equal(host.loadAnswer("second", "ask"), null);
  publish(client, [asked], [open]); assert.deepEqual(host.snapshot().answerDrafts, { files: { ask: 1 }, left: [] });
  host.dropAnswerFile("first", "ask", "k"); host.saveAnswer("first", "ask", { ...typed, answers: {} });
  assert.deepEqual(await readdir(directory), [], "nothing stays behind for an empty answer");
});

test("A reopened request is read as T3 Code names it", () => { assert.equal(firstRequestId(reopenedRequestId(reopenedRequestId("ask", CommandId.make("a")), CommandId.make("b"))), "ask"); });

test("A dismissed question keeps its answer where it can be opened again, and gives it back to one view where it cannot", async (t) => {
  let on = true;
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => on }); t.after(() => host.dispose()); await host.selectThread("first");
  publish(client, [asked], [open]); host.saveAnswer("first", "ask", typed); host.keepAnswerFile("first", "ask", file, bytes);
  can(client, { questionReopen: true }); publish(client, [asked], [dismissed]);
  assert.equal(host.snapshot().fork?.questionReopen, true); assert.equal(host.snapshot().answerDrafts, undefined);
  await host.reopenQuestion("first", "ask");
  const { commandId: _, ...command } = client.commands.at(-1)!; assert.deepEqual(command, { type: "thread.user-input.reopen", threadId: "first", requestId: "ask" });
  // Answered on another device since it was opened again.
  publish(client, [asked], [dismissed, request({ id: "ask:reopened:c1", kind: "user_input", status: "resolved", answers: { q: "yes" }, resolvedAt: v2Now })]);
  assert.deepEqual(host.snapshot().answerDrafts, { files: {}, left: ["ask"] });
  // An official server, and fork features off: still not lost.
  can(client, {}); publish(client, [asked], [dismissed]); assert.deepEqual(host.snapshot().answerDrafts?.left, ["ask"]);
  on = false; assert.deepEqual(host.snapshot().answerDrafts?.left, ["ask"]); assert.equal(host.snapshot().fork, undefined);
  await assert.rejects(host.reopenQuestion("first", "ask"), /Fork Features/); on = true; await assert.rejects(host.reopenQuestion("first", "ask"), /cannot open/);
  host.registerView("tab");
  assert.equal(host.claimAnswer("first", "ask", "sidebar")?.files.length, 1); assert.equal(host.claimAnswer("first", "ask", "tab"), null, "one view at a time");
  host.settleAnswer("first", "ask", false, "sidebar"); assert.deepEqual(host.snapshot().answerDrafts?.left, ["ask"], "the message box refused it");
  assert.ok(host.claimAnswer("first", "ask", "tab")); host.settleAnswer("first", "ask", true, "tab");
  assert.equal(host.snapshot().answerDrafts, undefined); assert.equal(host.loadAnswer("first", "ask"), null);
});

test("A sent answer is forgotten here and its file stays on the server; a refused one is kept", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); can(client, { questionAttachments: true, attachmentUploads: true });
  host.registerView("tab"); await host.selectThread("first", "tab"); publish(client, [asked], [open]);
  host.saveAnswer("first", "ask", typed); host.keepAnswerFile("first", "ask", file, bytes);
  const { attachment } = await host.uploadAttachment(file.name, file.type, bytes, "tab", "first", undefined, true), answer = { threadId: "first", requestId: "ask", answers: { q: "Not yet" }, attachmentIds: { q: [attachment!.id] } };
  const dispatch = client.dispatch.bind(client); let during: unknown;
  client.dispatch = async () => { publish(client, [asked], [request({ id: "ask", kind: "user_input", status: "resolved", answers: { q: "x" }, resolvedAt: v2Now })]); during = host.snapshot("tab").answerDrafts; publish(client, [asked], [open]); throw new Error("offline"); };
  await assert.rejects(host.respondToRequest(answer, "tab"), /offline/); assert.equal(during, undefined, "not left over while it is on its way"); assert.ok(host.loadAnswer("first", "ask"));
  client.dispatch = dispatch; await host.respondToRequest(answer, "tab"); assert.equal(host.loadAnswer("first", "ask"), null);
  await host.removeView("tab"); assert.deepEqual(client.deletedAttachments, []);
});

test("Text sent without fork features leaves the files for the message box", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => false }); t.after(() => host.dispose()); await host.selectThread("first"); publish(client, [asked], [open]);
  host.saveAnswer("first", "ask", typed); host.keepAnswerFile("first", "ask", file, bytes); assert.deepEqual(host.snapshot().answerDrafts, { files: { ask: 1 }, left: [] });
  await host.respondToRequest({ threadId: "first", requestId: "ask", answers: { q: "Not yet" } });
  publish(client, [asked], [request({ id: "ask", kind: "user_input", status: "resolved", answers: { q: "Not yet" }, resolvedAt: v2Now })]);
  const left = host.claimAnswer("first", "ask", "sidebar")!; assert.deepEqual([left.answers, left.files.length], [{}, 1]);
  assert.deepEqual(answerParagraphs(left, new Set(["q"])), ["> Use this text?"]); assert.deepEqual(answerParagraphs(typed, new Set()), ["> Use this text?\n\nNot yet"]);
});
