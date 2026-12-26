import assert from "node:assert/strict";
import test from "node:test";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { v2Now } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { item, publish, request } from "./testing/requests.js";
import { viewsHarness, type FakeTransport } from "./testing/fakeTransport.js";

const ask = { id: "q", header: "Edit", question: "Use this text?", options: [] };
const asked = item({ id: "q", type: "user_input_request", requestId: "ask", questions: [ask] }), open = request({ id: "ask", kind: "user_input" });
const closed = request({ id: "ask", kind: "user_input", status: "resolved", decision: "cancel", resolvedAt: v2Now });
const text = (customAnswer: string) => ({ type: "answer", question: "q", answer: { customAnswer } }), file = (key = "k") => ({ type: "add", file: { key, question: "q", name: "plan.txt", type: "text/plain" }, base64: "eA==" });
const can = (client: FakeTransport, capabilities: object) => { client.config = { ...client.config, environment: { ...client.config.environment, capabilities: { repositoryIdentity: false, ...capabilities } } as NonNullable<typeof client.config.environment> }; };
type Host = Awaited<ReturnType<typeof viewsHarness>>["host"];
const card = (host: Host, viewId?: string) => { const { answering } = host.snapshot(viewId); return { ref: { machine: answering?.machine ?? "", threadId: "first", requestId: "ask" }, held: answering?.held.ask }; };
const edit = (host: Host, change: object) => { const { ref, held } = card(host); return host.editAnswer("sidebar", ref, held?.revision ?? 0, change); };
/** The chat runs on another machine, which `away` switches off. */
function remote(client: FakeTransport) {
  const at = { machine: "far" as string | undefined, away: false }, targets: Array<string | undefined> = [], upload = client.uploadAttachment.bind(client);
  client.threadEnvironment = () => at.machine ? { environmentId: at.machine, label: at.machine } : undefined; client.ownsThread = () => false; client.configForThread = () => client.config as never;
  client.remoteStatuses = () => [{ environmentId: "far", state: at.away ? "disconnected" : "connected" }, { environmentId: "copy", state: "connected" }] as never;
  client.uploadAttachment = (input, _bytes?: Uint8Array, machine?: string) => { targets.push(machine); return upload(input); };
  return { at, targets };
}

test("The extension sends what it holds, once, and keeps the file on the server", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); can(client, { questionAttachments: true, attachmentUploads: true });
  host.registerView("tab"); await host.selectThread("first", "tab"); await host.selectThread("first"); publish(client, [asked], [open]); assert.equal(host.snapshot().answering?.files, true);
  edit(host, file()); const revision = edit(host, text("Yes")); assert.deepEqual([card(host, "tab").held, client.uploads], [card(host).held, []]);
  await assert.rejects(host.submitAnswer("tab", card(host).ref, revision - 1), /another place/); await host.submitAnswer("tab", card(host).ref, revision);
  const command = client.commands.at(-1)!; assert.ok(command.type === "runtime-request.respond"); assert.deepEqual([command.answers, command.attachmentsByQuestionId?.q?.length], [{ q: "Yes" }, 1]);
  await host.removeView("tab"); assert.deepEqual([card(host).held, client.uploads.length, client.deletedAttachments], [undefined, 1, []]);
});

test("A machine that goes away, or another one with the same chat, gets nothing, and neither does this computer", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); can(client, { questionAttachments: true });
  const { at, targets } = remote(client); await host.selectThread("first"); publish(client, [asked], [open]); const { ref } = card(host); assert.equal(ref.machine, "far");
  can(client, {}); await assert.rejects(host.submitAnswer("sidebar", ref, edit(host, file())), /takes no files/); can(client, { questionAttachments: true }); const revision = edit(host, text("Private"));
  // Switched off while a second file is read.
  at.machine = undefined; assert.throws(() => host.editAnswer("sidebar", ref, revision, file("late")), /not open here on that machine/); await assert.rejects(host.submitAnswer("sidebar", ref, revision), /not open here/); assert.equal(host.snapshot().answering, undefined);
  at.machine = "copy"; assert.equal(host.snapshot().answering, undefined, "the data is still from the other machine"); assert.throws(() => host.editAnswer("sidebar", ref, revision, file("late")), /not open here/);
  at.machine = "far"; at.away = true; await assert.rejects(host.submitAnswer("sidebar", ref, revision), /not connected/); at.away = false;
  await assert.rejects(host.submitAnswer("sidebar", { ...ref, threadId: "second" }, revision), /not open here/); assert.deepEqual([targets, card(host).held?.answers.q?.customAnswer], [[], "Private"]);
  // It goes while the first of two files is on its way.
  const both = edit(host, file("more")), upload = client.uploadAttachment; client.uploadAttachment = async (...input) => { const done = await upload(...input); at.machine = undefined; return done; };
  const commands = client.commands.length; await assert.rejects(host.submitAnswer("sidebar", ref, both), /kept/); at.machine = "far"; assert.deepEqual([targets, client.commands.length, card(host).held?.files.length], [["far"], commands, 2]);
});

test("When another machine takes over a chat, nothing of the old one shows, clears or sends an answer until its own data is there", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); can(client, { questionAttachments: true });
  const { at, targets } = remote(client), streams: Array<{ machine: string; handler: (item: never) => void; stopped?: true }> = [];
  client.subscribeThread = async (_id, handler) => { const stream: (typeof streams)[number] = { machine: at.machine!, handler: handler as never }; streams.push(stream); return async () => { stream.stopped = true; }; };
  const show = (index: number, items: Parameters<typeof publish>[1], requests: Parameters<typeof publish>[2]) => { client.threadHandlers.set("first", streams[index]!.handler as never); publish(client, items, requests); };
  const take = async (machine: string) => { at.machine = machine; host.remoteEnvironmentsChanged(); while (streams.at(-1)!.machine !== machine) await new Promise((resolve) => setTimeout(resolve, 2)); await host.selectThread("first"); };
  at.machine = "copy"; await host.selectThread("first"); show(0, [asked], [open]); edit(host, text("For the copy"));
  await take("far"); assert.deepEqual([streams[0]!.stopped, host.snapshot().answering, host.snapshot().pending.userInputs], [true, undefined, []]);
  show(1, [asked], [open]); edit(host, file()); const revision = edit(host, text("For far")), { ref } = card(host); assert.equal(ref.machine, "far");
  // Taken over: at once, before the new stream is open, and until its first data.
  at.machine = "copy"; const copy = { ...ref, machine: "copy" };
  for (const wait of [async () => {}, () => take("copy")]) {
    await wait(); assert.deepEqual([host.snapshot().answering, host.snapshot().pending.userInputs], [undefined, []]);
    for (const wrong of [ref, copy]) { assert.throws(() => host.editAnswer("sidebar", wrong, revision, text("x")), /not open here/); await assert.rejects(host.submitAnswer("sidebar", wrong, revision), /not open here/); }
    await assert.rejects(host.respondToRequest({ threadId: "first", requestId: "ask", answers: { q: "x" } }));
  }
  // The old machine's finished question is no word about the new one's.
  show(1, [item({ ...asked, status: "completed" })], []); show(2, [asked], [open]);
  assert.deepEqual([card(host).ref.machine, card(host).held?.answers.q?.customAnswer, card(host).held?.files, targets, client.commands.filter(({ type }) => type === "runtime-request.respond")], ["copy", "For the copy", [], [], []]);
});

test("Closing keeps the answer; it goes once the server shows it answered, on Delete and with the chat or its parent", async (t) => {
  let on = true; const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => on }); t.after(() => host.dispose()); await host.selectThread("first");
  publish(client, [asked], [open]); edit(host, file()); edit(host, text("Not yet")); await assert.rejects(host.reopenQuestion("first", "ask"), /cannot open/); can(client, { questionReopen: true }); assert.equal(host.snapshot().answering?.reopen, true);
  await host.dismissRequest("first", "ask"); publish(client, [item({ ...asked, status: "cancelled" })], [closed]); assert.equal(card(host).held?.files.length, 1);
  // Also with the switch off, for a question that still has an answer here.
  on = false; await host.reopenQuestion("first", "ask"); const { commandId: _, ...command } = client.commands.at(-1)!; assert.deepEqual(command, { type: "thread.user-input.reopen", threadId: "first", requestId: "ask" });
  await assert.rejects(host.reopenQuestion("first", "other"), /Fork Features/); on = true;
  publish(client, [item({ ...asked, status: "completed" })], []); assert.equal(card(host).held, undefined); assert.ok(host.snapshot().answering);
  publish(client, [asked], [open]); edit(host, text("Again")); host.deleteAnswer("sidebar", card(host).ref); assert.equal(card(host).held, undefined);
  edit(host, text("Again")); const parents = client.shell.threads.map((thread) => thread.id === "second" ? { ...thread, lineage: { ...thread.lineage, parentThreadId: ThreadId.make("third"), relationshipToParent: "subagent" as const } } : thread.id === "first" ? { ...thread, lineage: { ...thread.lineage, parentThreadId: ThreadId.make("second"), relationshipToParent: "subagent" as const } } : thread);
  client.shell = { ...client.shell, threads: parents }; client.shellHandler!({ kind: "snapshot", snapshot: client.shell } as never); assert.ok(card(host).held); await host.threadAction("third", "delete"); assert.equal(card(host).held, undefined);
});

test("The switch: off, a held answer keeps its card and goes on, also after a reload; nothing else runs", async (t) => {
  let on = false, saved: ReadonlyArray<never> = [], reads = 0, writes = 0; const answerStore = { saved: () => { reads++; return saved; }, save: (all: unknown) => { writes++; saved = JSON.parse(JSON.stringify(all)); } };
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => on, answerStore }); t.after(() => host.dispose()); await host.selectThread("first"); publish(client, [asked], [open]);
  const ref = { machine: "test-environment", threadId: "first", requestId: "ask" };
  assert.equal(host.snapshot().answering, undefined); on = true; assert.equal(card(host).ref.machine, host.snapshot().environment?.environmentId); Object.assign(ref, card(host).ref); on = false;
  assert.throws(() => host.editAnswer("sidebar", ref, 0, text("x")), /Fork Features/); await assert.rejects(host.submitAnswer("sidebar", ref, 0), /Fork Features/); assert.deepEqual([reads, writes], [1, 0]);
  on = true; edit(host, text("First")); on = false; edit(host, text("Changed while off")); on = true; assert.equal(card(host).held?.answers.q?.customAnswer, "Changed while off"); on = false;
  const again = await viewsHarness({ forkFeaturesEnabled: () => false, answerStore }); t.after(() => again.host.dispose()); await again.host.selectThread("first"); publish(again.client, [asked], [open]);
  assert.equal(card(again.host).held?.answers.q?.customAnswer, "Changed while off"); await again.host.submitAnswer("sidebar", ref, card(again.host).held!.revision); assert.deepEqual([again.host.snapshot().answering, saved], [undefined, []]);
});

test("After a lost reply a second try sends no second answer, and the switch stops one on its way", async (t) => {
  let on = true; const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => on }); t.after(() => host.dispose()); can(client, { questionAttachments: true }); await host.selectThread("first"); publish(client, [asked], [open]);
  edit(host, file()); const revision = edit(host, text("Yes")), { ref } = card(host), upload = client.uploadAttachment.bind(client), dispatch = client.dispatch.bind(client);
  client.uploadAttachment = async (input) => { on = false; return upload(input); }; await assert.rejects(host.submitAnswer("sidebar", ref, revision), /switched/); on = true; client.uploadAttachment = upload; assert.deepEqual([client.commands.length, client.deletedAttachments.length, card(host).held?.unsure], [0, 1, undefined]);
  client.dispatch = async (command) => { await dispatch(command); publish(client, [asked], []); throw Object.assign(new Error("lost"), { _tag: "RpcClientError" }); };
  await assert.rejects(host.submitAnswer("sidebar", ref, revision), /lost/); assert.equal(card(host).held?.unsure, true); await assert.rejects(host.submitAnswer("sidebar", ref, revision), /no longer open/);
  assert.equal(client.commands.filter(({ type }) => type === "runtime-request.respond").length, 1); publish(client, [item({ ...asked, status: "completed" })], []); assert.equal(card(host).held, undefined);
});

test("An option with own words goes out by its label until the server can take them apart", async (t) => {
  for (const [serverVersion, expected] of [["0.1.18-rev.0", "Blue one\n\nfor buttons"], ["0.1.18", "Blue one\n\nfor buttons"], ["0.1.18-rev.1", "opt_42\n\nfor buttons"]] as const) {
    const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose());
    client.config = { ...client.config, environment: { ...client.config.environment, serverVersion, capabilities: { repositoryIdentity: false } } as NonNullable<typeof client.config.environment> };
    const choice = item({ id: "q", type: "user_input_request", requestId: "ask", questions: [{ ...ask, options: [{ label: "Blue one", value: "opt_42", description: "The blue one" }] }] });
    await host.selectThread("first"); publish(client, [choice], [open]); assert.equal(host.snapshot().answersByLabel, serverVersion === "0.1.18-rev.1" ? undefined : true, serverVersion);
    const revision = edit(host, { type: "answer", question: "q", answer: { customAnswer: "for buttons", selectedOptionValues: ["opt_42"] } }); await host.submitAnswer("sidebar", card(host).ref, revision);
    const command = client.commands.at(-1)!; assert.ok(command.type === "runtime-request.respond"); assert.deepEqual(command.answers, { q: expected });
  }
});
