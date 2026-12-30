import test from "node:test";
import assert from "node:assert/strict";
import * as DateTime from "effect/DateTime";
import { viewsHarness } from "./testing/fakeTransport.js";
import { activityFixture, publishActivity } from "./testing/activityFixture.js";
import { conversationActivity } from "./conversationActivity.js";

test("The queue and task banner follow the current run and do not reuse an earlier turn's task list", () => {
  const projection = activityFixture("first"); const activity = conversationActivity(projection);
  assert.equal(activity.queue?.canSteer, true); assert.deepEqual(activity.queue?.entries.map((entry) => entry.text), ["Queued follow-up 1", "Queued follow-up 2"]);
  assert.equal(activity.tasks?.steps[1]?.text, "Implement the approved design");
  assert.equal(conversationActivity({ ...projection, plans: projection.plans.map((plan) => ({ ...plan, runId: projection.runs[0]!.id })) }).tasks, null);
  assert.equal(conversationActivity({ ...projection, runs: projection.runs.map((run) => ({ ...run, status: "completed" })) }).tasks, null);
  assert.equal(conversationActivity(activityFixture("first", false)).queue?.canSteer, false);
});
test("Queue and steer submissions are explicit and remain with their originating conversation", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); host.registerView("other"); await host.selectThread("second", "other");
  await host.sendMessage("queued", "first", undefined, "queue"); await host.sendMessage("steering", "first", undefined, "steer");
  const commands = client.commands.filter((command) => command.type === "message.dispatch");
  assert.deepEqual(commands[0]?.dispatchMode, { type: "queue_after_active" }); assert.equal(commands[0]?.deliveryIntent, undefined);
  assert.equal(commands[1]?.deliveryIntent, "steer"); assert.equal(host.snapshot("other").activeThreadId, "second");
  await assert.rejects(host.sendMessage("bad", "first", undefined, "invented"), /delivery mode/);
});
test("A queued message whose pictures were swapped goes out numbered in its new order, with its records and files", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const image = (n: number) => ({ type: "image" as const, id: `file${n}`, name: `${n}.png`, mimeType: "image/png", sizeBytes: 3 }), record = (n: number) => ({ version: 1 as const, kind: "image" as const, contextId: `image_${n}_x`, label: `p${n}`, attachmentId: `file${n}`, name: `${n}.png`, mimeType: "image/png", sizeBytes: 3 });
  publishActivity(client, "first"); const projection = activityFixture("first"), run = projection.runs.find(({ id }) => id === "queued-first-1")!;
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 21, projection: { ...projection, messages: projection.messages.map((message) => message.id === run.userMessageId ? { ...message, attachments: [image(1), image(2)], context: { version: 1, records: [record(1), record(2)] } } as never : message) } } as never);
  await host.queueAction("first", "edit", "queued-first-1", "![b](t3-context://v1/image/image_2_x) then ![a](t3-context://v1/image/image_1_x)", undefined);
  const edit = client.commands.find((command) => command.type === "queued-run.edit") as unknown as { text: string; context: { records: Array<{ contextId: string; attachmentId: string }> }; attachments: Array<{ id: string }> };
  assert.equal(edit.text, "![b](t3-context://v1/image/image_1_x) then ![a](t3-context://v1/image/image_2_x)");
  assert.deepEqual(edit.context.records.map(({ contextId, attachmentId }) => [contextId, attachmentId]), [["image_1_x", "file2"], ["image_2_x", "file1"]]); assert.deepEqual(edit.attachments.map(({ id }) => id), ["file2", "file1"]);
});
test("A waiting message shows a file of another machine once, keeps it through an edit, and loses its copy with its chip", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const file = (id: string) => ({ type: "file" as const, id, name: `${id}.txt`, mimeType: "text/plain", sizeBytes: 3 });
  const chip = { version: 1, kind: "environment", contextId: "environment_one", label: "app.ts", environmentId: "studio", file: { cwd: "/srv/app", path: "app.ts", kind: "file", machine: "Studio", copy: { contextId: "file_copy", name: "copy.txt" } } };
  const context = { version: 1, records: [chip, { version: 1, kind: "file", contextId: "file_copy", label: "copy", attachmentId: "copy", name: "copy.txt", mimeType: "text/plain", sizeBytes: 3 }] };
  publishActivity(client, "first"); const projection = activityFixture("first"), run = projection.runs.find(({ id }) => id === "queued-first-1")!;
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 21, projection: { ...projection, messages: projection.messages.map((message) => message.id === run.userMessageId ? { ...message, attachments: [file("own"), file("copy")], context } as never : message) } } as never);
  assert.deepEqual(host.snapshot().queue?.entries[0]?.attachmentNames, ["own.txt"]);
  const edits = () => client.commands.filter((command) => command.type === "queued-run.edit") as unknown as Array<{ context: { records: Array<{ contextId: string }> }; attachments?: Array<{ id: string }> }>;
  await host.queueAction("first", "edit", "queued-first-1", "Now [app.ts](t3-context://v1/environment/environment_one)", undefined);
  assert.deepEqual(edits()[0]!.context, context); assert.equal(edits()[0]!.attachments, undefined);
  await host.queueAction("first", "edit", "queued-first-1", "Without it", undefined);
  assert.deepEqual(edits()[1]!.context.records, []); assert.deepEqual(edits()[1]!.attachments?.map(({ id }) => id), ["own"]);
});
test("Queue edits retain attachments/context, and promotion uses the host's active run instead of a renderer target", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first"); publishActivity(client, "first");
  await host.queueAction("first", "edit", "queued-first-1", "Edited follow-up", undefined);
  const edit = client.commands.find((command) => command.type === "queued-run.edit")!;
  assert.equal(edit.type, "queued-run.edit"); if (edit.type === "queued-run.edit") { assert.deepEqual(edit.context, { version: 1, records: [] }); assert.equal(edit.attachments, undefined); }
  await host.queueAction("first", "reorder", "queued-first-2", undefined, "queued-first-1"); assert.equal(host.snapshot().queue?.entries[0]?.runId, "queued-first-2");
  await host.queueAction("first", "steer", "queued-first-1", undefined, undefined);
  const steer = client.commands.find((command) => command.type === "queued-message.promote-to-steer")!;
  assert.equal(steer.type, "queued-message.promote-to-steer"); if (steer.type === "queued-message.promote-to-steer") assert.equal(steer.targetRunId, "active-first");
  await assert.rejects(host.queueAction("first", "cancel", "queued-first-1", undefined, undefined), /no longer queued/);
  await assert.rejects(host.queueAction("first", "cancel", "invented", undefined, undefined), /no longer queued/);
  await assert.rejects(host.queueAction("outside-thread", "cancel", "queued-first-2", undefined, undefined), /workspace/);
  await host.queueAction("first", "cancel", "queued-first-2", undefined, undefined); assert.equal(host.snapshot().queue?.entries.length, 0);
});
test("A held queue can resume, but unsupported steering and stale reordering cannot mutate it", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const projection = activityFixture("first", false);
  client.threadHandlers.get("first")?.({ kind: "snapshot", snapshotSequence: 1, projection: { ...projection, runs: projection.runs.map((run) => run.status === "queued" ? { ...run, queueHeld: true } : run) } });
  assert.equal(host.snapshot().queue?.held, true);
  await assert.rejects(host.queueAction("first", "steer", "queued-first-1", undefined, undefined), /cannot steer/);
  await assert.rejects(host.queueAction("first", "reorder", "queued-first-1", undefined, "missing"), /destination/);
  assert.equal(client.commands.length, 0);
  await host.queueAction("first", "resume", undefined, undefined, undefined);
  assert.equal(host.snapshot().queue?.held, false);
  await assert.rejects(host.queueAction("first", "resume", undefined, undefined, undefined), /not paused/);
});
test("Messages an idle session keeps for later say until when, and are not a paused queue", () => {
  const projection = activityFixture("first"); const heldUntil = DateTime.makeUnsafe("2026-12-24T18:00:00Z");
  const later = projection.runs.filter((run) => run.status !== "running").map((run) => run.status === "queued" ? { ...run, heldUntil, queueHeld: true } : run);
  const queue = conversationActivity({ ...projection, runs: later }).queue;
  assert.equal(queue?.heldUntil, "2026-12-24T18:00:00.000Z"); assert.equal(queue?.held, false);
  assert.equal(conversationActivity(projection).queue?.heldUntil, undefined);
});
test("A message that is edited waits on its server, and is let go when the edit or its page ends", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); host.registerView("tab"); await host.selectThread("first", "tab"); publishActivity(client, "first");
  // An older server shows and does what it always did.
  assert.deepEqual(Object.keys(host.snapshot("tab").queue!.entries[0]!), ["runId", "text", "attachmentNames"]); assert.equal(host.snapshot("tab").queue!.holdsEdits, undefined); assert.equal(host.snapshot("tab").queue!.together, undefined);
  await assert.rejects(host.queueAction("first", "together", undefined, undefined, undefined, "tab", "all"), /together/);
  client.config = { ...client.config, environment: { ...client.config?.environment, capabilities: { ...client.config?.environment?.capabilities, queuedRunEditHold: true, queueSendTogether: true } } as never };
  assert.equal(host.snapshot("tab").queue!.holdsEdits, true);
  const holds = () => client.commands.flatMap((command) => command.type === "queued-run.hold-for-edit" ? [[command.runId, command.held]] : []);
  const opened = DateTime.makeUnsafe("2026-12-27T10:00:00Z"), publish = (written: DateTime.Utc) => { const projection = activityFixture("first"), run = projection.runs.find(({ id }) => id === "queued-first-1")!;
    client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 21, projection: { ...projection, runs: projection.runs.map((entry) => entry.id === run.id ? { ...entry, editingSince: opened } : entry), messages: projection.messages.map((message) => message.id === run.userMessageId ? { ...message, updatedAt: written } : message) } }); };
  publish(opened); await host.queueAction("first", "hold", "queued-first-1", undefined, undefined, "tab");
  const [edited, behind] = host.snapshot("tab").queue!.entries; assert.equal(edited!.editHold, "edited"); assert.equal(edited!.editingSince, "2026-12-27T10:00:00.000Z"); assert.equal(behind!.editHold, "behind");
  assert.equal(edited!.writtenAt, "2026-12-27T10:00:00.000Z");
  await host.queueAction("first", "edit", "queued-first-1", "Edited follow-up", undefined, "tab", undefined, edited!.writtenAt);
  const edit = client.commands.find((command) => command.type === "queued-run.edit"); assert.ok(edit?.type === "queued-run.edit" && edit.openedMessageUpdatedAt && DateTime.Equivalence(edit.openedMessageUpdatedAt, opened));
  // Written elsewhere meanwhile: it says so instead of overwriting.
  publish(opened); const { writtenAt } = host.snapshot("tab").queue!.entries[0]!; publish(DateTime.makeUnsafe("2026-12-27T11:00:00Z")); await host.queueAction("first", "hold", "queued-first-1", undefined, undefined, "tab");
  const dispatch = client.dispatch.bind(client); client.dispatch = (async (command: { type: string }) => { if (command.type === "queued-run.edit") { const { openedMessageUpdatedAt: version } = command as { openedMessageUpdatedAt?: DateTime.Utc }; assert.ok(version && DateTime.Equivalence(version, opened), "The version of the text the user saw"); throw new Error("Conflict"); } return dispatch(command as never); }) as typeof client.dispatch;
  await assert.rejects(host.queueAction("first", "edit", "queued-first-1", "Mine", undefined, "tab", undefined, writtenAt), /changed in another window or device/);
  await host.queueAction("first", "release", "queued-first-1", undefined, undefined, "tab"); assert.deepEqual(holds(), [["queued-first-1", true], ["queued-first-1", true], ["queued-first-1", false]]);
  await host.queueAction("first", "hold", "queued-first-1", undefined, undefined, "tab"); await host.queueAction("first", "hold", "queued-first-2", undefined, undefined, "tab"); assert.deepEqual(holds().slice(3), [["queued-first-1", true], ["queued-first-1", false], ["queued-first-2", true]]);
  await host.removeView("tab"); assert.deepEqual(holds().at(-1), ["queued-first-2", false]);
});
test("Waiting messages go out together, all or one author's", async (t) => {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose()); await host.selectThread("first");
  client.config = { ...client.config, environment: { ...client.config?.environment, capabilities: { ...client.config?.environment?.capabilities, queueSendTogether: true } } as never };
  const projection = activityFixture("first"), second = projection.runs.find(({ id }) => id === "queued-first-2")!;
  const publish = (createdBy: "user" | "agent") => client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 21, projection: { ...projection, messages: projection.messages.map((message) => message.id === second.userMessageId ? { ...message, createdBy } : message) } });
  publish("user"); assert.deepEqual(host.snapshot().queue!.together, { choices: ["all"], now: "steer" });
  publish("agent"); const queue = host.snapshot().queue!; assert.deepEqual(queue.together!.choices, ["all", "mine", "agents"]); assert.deepEqual(queue.entries.map(({ author }) => author), ["you", "agent"]); assert.equal(queue.holdsEdits, undefined);
  await host.queueAction("first", "together", undefined, undefined, undefined, undefined, "agents"); const command = client.commands.at(-1)!; assert.ok(command.type === "queue.send-together" && command.choice === "agents");
  await assert.rejects(host.queueAction("first", "together", undefined, undefined, undefined, undefined, "theirs"), /together/);
});
test("An answer in the queue is shown as it will be sent, with the card to open", () => {
  const projection = activityFixture("first"), messageId = projection.runs.find(({ id }) => id === "queued-first-1")!.userMessageId, source = projection.visibleTurnItems[0]!;
  const quote = "> Which tree?\n>\n> Options: Oak · Elm\n>\n> Asked in item asked", item = { ...source.item, id: "asked", type: "user_input_request", requestId: "ask", questions: [{ id: "tree", header: "Tree", question: "Which tree?", options: [{ label: "Oak", description: "" }, { label: "Elm", description: "" }] }],
    questionAnswer: { requestId: "ask", answers: { tree: "Oak" }, attachmentsByQuestionId: {} } };
  const queued = (text: string, asked = true) => { const id = "async-answer:ask"; return conversationActivity({ ...projection, runs: projection.runs.map((run) => run.userMessageId === messageId ? { ...run, userMessageId: id } : run), messages: projection.messages.map((message) => message.id === messageId ? { ...message, id, text } : message),
    visibleTurnItems: asked ? [{ ...source, sourceItemId: "asked", item }] : [] } as never).queue!.entries[0]!.answer!; };
  const picked = (answer: ReturnType<typeof queued>) => answer.place?.card.questions[0]!.options.filter(({ picked }) => picked).map(({ label }) => label);
  assert.deepEqual([queued(`Oak\n\n${quote}`).text, picked(queued(`Oak\n\n${quote}`))], ["Oak", ["Oak"]]); assert.deepEqual([queued(`Elm\n\n${quote}`).text, picked(queued(`Elm\n\n${quote}`))], ["Elm", ["Elm"]], "changed elsewhere");
  const alone = queued(`Elm\n\n${quote}`, false); assert.deepEqual([alone.text, alone.place?.question.itemId], ["Elm", "asked"]); assert.equal(queued("Something else", false).place, undefined, "nothing to open");
  assert.doesNotThrow(() => JSON.stringify(alone));
});
