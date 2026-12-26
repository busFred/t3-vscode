import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { v2Now } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { item, publish, request } from "./testing/requests.js";
import { viewsHarness, type FakeTransport } from "./testing/fakeTransport.js";

const ask = { id: "q", header: "Edit", question: "Use this text?", options: [] };
const asked = item({ id: "q", type: "user_input_request", requestId: "ask", questions: [ask] }), open = request({ id: "ask", kind: "user_input" });
const text = (customAnswer: string) => ({ type: "answer", question: "q", asked: ask.question, answer: { customAnswer } }), file = { type: "add", asked: ask.question, file: { key: "k", question: "q", name: "plan.txt", type: "text/plain" }, base64: "eA==" };
const can = (client: FakeTransport, capabilities: object) => { client.config = { ...client.config, environment: { ...client.config.environment, capabilities: { repositoryIdentity: false, ...capabilities } } as NonNullable<typeof client.config.environment> }; };

test("The extension sends what it holds, once, and keeps the file on the server", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); can(client, { questionAttachments: true });
  host.registerView("tab"); await host.selectThread("first", "tab"); await host.selectThread("first"); publish(client, [asked], [open]);
  host.editAnswer("first", "ask", file); const revision = host.editAnswer("first", "ask", text("Yes"));
  assert.deepEqual(host.snapshot("tab").answers?.ask, host.snapshot().answers?.ask); assert.equal(host.snapshot().answers?.ask?.memory, true, "a window without a folder says so");
  await assert.rejects(host.respondToRequest({ threadId: "first", requestId: "ask", held: revision - 1 }, "tab"), /another place/);
  await host.respondToRequest({ threadId: "first", requestId: "ask", held: revision }, "tab");
  const command = client.commands.at(-1)!; assert.ok(command.type === "runtime-request.respond"); assert.deepEqual([command.answers, command.attachmentsByQuestionId?.q?.length], [{ q: "Yes" }, 1]);
  await host.removeView("tab"); assert.deepEqual([host.snapshot().answers, client.uploads.length, client.deletedAttachments], [undefined, 1, []]);
});

test("A closed question opens again only with fork features on a server that can; deleting the chat deletes the answer", async (t) => {
  let on = true; const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => on }); t.after(() => host.dispose()); await host.selectThread("first");
  publish(client, [asked], [open]); host.editAnswer("first", "ask", text("Not yet"));
  await assert.rejects(host.reopenQuestion("first", "ask"), /cannot open/); can(client, { questionReopen: true }); assert.equal(host.snapshot().fork?.questionReopen, true);
  await host.reopenQuestion("first", "ask"); const { commandId: _, ...command } = client.commands.at(-1)!; assert.deepEqual(command, { type: "thread.user-input.reopen", threadId: "first", requestId: "ask" });
  publish(client, [asked], [request({ id: "ask", kind: "user_input", status: "resolved", decision: "cancel", resolvedAt: v2Now })]); assert.equal(host.snapshot().answers?.ask?.answers.q?.customAnswer, "Not yet");
  assert.throws(() => host.deleteAnswer("first", "ask", "sidebar", { revision: 1, text: "Not yet", files: [] }), /has not saved it/); assert.ok(host.snapshot().answers?.ask);
  // Saved in the message box, text and file: now it may go.
  host.editAnswer("first", "ask", file); const { revision, text: words, files } = host.answerForMessage("first", "ask"); await host.restoreComposerDraft("first");
  const { attachment } = await host.uploadAttachment(files[0]!.name, files[0]!.type, new Uint8Array([120]), undefined, "first", "own"), draft = { text: `Before\n\n${words}`, contexts: [], attachments: [{ key: "own", name: "plan.txt", mimeType: "text/plain", sizeBytes: 1, attachment: attachment! }] };
  assert.throws(() => host.deleteAnswer("first", "ask", "sidebar", { revision, text: words, files: ["own"] }), /has not saved it/); host.saveComposerDraft("first", draft, undefined);
  assert.throws(() => host.deleteAnswer("first", "ask", "sidebar", { revision, text: words, files: ["own", "other"] }), /has not saved it/); host.deleteAnswer("first", "ask", "sidebar", { revision, text: words, files: ["own"] }); assert.equal(host.snapshot().answers, undefined);
  host.editAnswer("first", "ask", text("Again")); await host.threadAction("first", "delete"); assert.throws(() => host.answerForMessage("first", "ask"), /no longer here/);
  on = false; await assert.rejects(host.reopenQuestion("first", "ask"), /Fork Features/);
});

test("With the switch off nothing is made, read or uploaded, and what is on disk waits", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "t3-off-")), answerDirectory = join(root, "answers"); t.after(() => rm(root, { recursive: true, force: true })); let on = false;
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => on, answerDirectory }); t.after(() => host.dispose()); await host.selectThread("first"); publish(client, [asked], [open]);
  assert.equal(host.snapshot().answers, undefined); assert.throws(() => host.editAnswer("first", "ask", text("x")), /Fork Features/); assert.equal(existsSync(answerDirectory), false);
  on = true; host.editAnswer("first", "ask", file); assert.equal((await readdir(answerDirectory)).length, 2);
  // Switched off with the card open: it says that a file waits, and sends text alone.
  on = false; assert.equal(host.snapshot().answers?.ask?.files.length, 1); await host.respondToRequest({ threadId: "first", requestId: "ask", answers: { q: "Yes" } }); assert.equal((await readdir(answerDirectory)).length, 2);
});
