import test from "node:test";
import assert from "node:assert/strict";
import * as Schema from "effect/Schema";
import { OrchestrationV2TurnItem, OrchestrationV2RuntimeRequest } from "@t3tools/contracts/orchestrationV2";
import { PeerLinkRequestAnswerInput } from "@t3tools/contracts/peerLink";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { seedUserInputDraftAnswers } from "@t3tools/client-runtime/state/thread-requests";
import { resolvePendingUserInputAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import { linkRequestAnswerInput, linkRequestDisplay } from "@t3tools/client-runtime/link-request";
import { v2Now, v2Projection } from "../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { viewsHarness, type FakeTransport } from "./testing/fakeTransport.js";
import { BridgeHandler, WebviewRegistry } from "./bridge.js";
import { TranscriptEncoder, TranscriptDecoder } from "../shared/transcriptWire.js";
import { SIDEBAR_VIEW_ID } from "./hostState.js";
import { FakeWebview } from "./testing/fakeWebview.js";

const base = { threadId: "first", runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null,
  ordinal: 0, status: "pending", title: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now };
const item = (fields: object) => Schema.decodeUnknownSync(OrchestrationV2TurnItem)({ ...base, ...fields });
const request = (fields: object = {}) => Schema.decodeUnknownSync(OrchestrationV2RuntimeRequest)({ id: "approval", nodeId: "node", providerTurnId: null, nativeRequestRef: null,
  kind: "command", status: "pending", responseCapability: { type: "live", providerSessionId: "session", supportsFeedback: true }, createdAt: v2Now, resolvedAt: null, ...fields });
function publish(client: FakeTransport, items: OrchestrationV2TurnItem[], requests: OrchestrationV2RuntimeRequest[] = [], visibility: "local" | "inherited" | "synthetic" = "local") {
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, thread: { ...v2Projection.thread, id: ThreadId.make("first") }, turnItems: items, runtimeRequests: requests,
    visibleTurnItems: items.map((item, position) => ({ item, position, sourceItemId: item.id, sourceThreadId: item.threadId, visibility })) } });
}

test("Host derivation retains approval metadata, question previews/defaults and secret delivery", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const question = { id: "q", header: "Edit", question: "Use this text?", options: [{ label: "Yes", description: "Use it", preview: "Preview content" }], initialAnswer: "  draft\ntext  " };
  publish(client, [item({ id: "a", type: "approval_request", requestId: "approval", requestKind: "command", prompt: "rm file", reason: "Remove generated output", fullAccessOverride: "ask_rule" }),
    item({ id: "q", type: "user_input_request", requestId: "questions", questions: [question] }),
    item({ id: "s", type: "secret_request", label: "Token", reason: "Authenticate", delivery: "file", secretStatus: "pending" })], [request(), request({ id: "questions", kind: "user_input" })]);
  const pending = host.snapshot().pending;
  assert.equal(pending.approvals[0]?.reason, "Remove generated output"); assert.equal(pending.approvals[0]?.fullAccessOverride, "ask_rule"); assert.equal(pending.approvals[0]?.supportsFeedback, true);
  const q = pending.userInputs[0]!.questions[0]!;
  assert.equal(q.options[0]?.preview, "Preview content");
  assert.equal(resolvePendingUserInputAnswer(q, seedUserInputDraftAnswers([q], {})[q.id]), question.initialAnswer);
  assert.deepEqual(seedUserInputDraftAnswers([{ ...q, allowCustomAnswer: false }], {}), {});
  assert.equal(pending.secrets[0]?.delivery, "file");
});

test("Pending cards and unchanged rows survive coalesced text updates, a skipped push and question resolution", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  await host.selectThread("first");
  host.registerView("tab", SIDEBAR_VIEW_ID);
  const q = item({ id: "q", type: "user_input_request", requestId: "questions",
    questions: [{ id: "choice", header: "Scope", question: "Which tests?", options: [{ label: "All", description: "Full suite" }] }] });
  const preparation = item({ id: "hidden", type: "command_execution", input: "Preparing workspace", output: "", exitCode: 0 });
  const a = item({ id: "a", type: "assistant_message", messageId: "answer", text: "a", status: "running", streaming: true });
  const b = item({ id: "b", type: "reasoning", text: "b", status: "running", streaming: true });
  const pending = request({ id: "questions", kind: "user_input" });
  publish(client, [q, preparation, a, b], [pending]);
  const original = host.snapshot();
  const encoder = new TranscriptEncoder(), decoder = new TranscriptDecoder();
  decoder.decode(encoder.encode(original));
  host.refreshAppearance();
  const next = host.snapshot("tab");
  assert.equal(next.transcript, original.transcript);
  assert.equal(next.pending, original.pending);
  assert.equal(next.transcript.length, 3);
  decoder.decode(encoder.encode(next));
  const delta = (row: OrchestrationV2TurnItem, sequence: number, offset: number, chunk: string) =>
    client.threadHandlers.get("first")!({ kind: "text-delta", target: "turn-item", id: row.id, sequence, offset, chunk, occurredAt: v2Now });
  delta(b, 2, 1, "1"); delta(a, 3, 1, "2"); delta(b, 4, 2, "3");
  const changed = host.snapshot();
  assert.equal(changed.pending, original.pending);
  assert.equal(changed.transcript[0], original.transcript[0]);
  assert.equal(changed.transcript, host.snapshot("tab").transcript);
  const wire = encoder.encode(changed);
  assert.ok("transcriptPatch" in wire);
  assert.equal(wire.transcriptPatch.keys, undefined);
  assert.equal(wire.transcriptPatch.rows.length, 2);
  assert.deepEqual(decoder.decode(wire).state.transcript, changed.transcript);
  const texts = (rows: typeof original.transcript) => rows.map(({ item }) => "text" in item ? item.text : null);
  assert.deepEqual(texts(original.transcript), [null, "a", "b"]);
  assert.deepEqual(texts(changed.transcript), [null, "a2", "b13"]);
  delta(a, 5, 2, "4"); host.snapshot();
  delta(b, 6, 3, "5");
  assert.deepEqual(texts(decoder.decode(encoder.encode(host.snapshot())).state.transcript), [null, "a24", "b135"]);
  publish(client, [q], [{ ...pending, status: "resolved", resolvedAt: v2Now, answers: { choice: { answers: ["All"] } } }]);
  const resolved = host.snapshot("tab");
  assert.equal(resolved.pending.userInputs.length, 0);
  const question = resolved.transcript[0]!.item;
  assert.ok(question.type === "user_input_request");
  assert.deepEqual(question.questionAnswer?.answers, { choice: { answers: ["All"] } });
});

test("A question that Stop cancelled or the provider expired is reported as unanswered, an answered one is not", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const question = { id: "q", header: "Edit", question: "Use this text?", options: [] };
  const asked = item({ id: "q", type: "user_input_request", requestId: "questions", questions: [question] });
  publish(client, [asked], [request({ id: "questions", kind: "user_input" })]);
  assert.equal(host.snapshot().pending.userInputs.length, 1);
  assert.equal(host.snapshot().pending.unansweredUserInputIds, undefined, "a pending question is not unanswered");
  for (const status of ["cancelled", "expired"] as const) {
    publish(client, [asked], [request({ id: "questions", kind: "user_input", status, resolvedAt: v2Now })]);
    assert.equal(host.snapshot().pending.userInputs.length, 0);
    assert.deepEqual(host.snapshot().pending.unansweredUserInputIds, ["questions"], status);
  }
  publish(client, [asked], [request({ id: "questions", kind: "user_input", status: "resolved", resolvedAt: v2Now, answers: { q: { answers: ["yes"] } } })]);
  assert.equal(host.snapshot().pending.unansweredUserInputIds, undefined, "an answered question keeps its text out of the composer");
});

test("Decline feedback crosses the bridge only for a live approval advertising support", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const registry = new WebviewRegistry(), bridge = new BridgeHandler(host, registry), view = new FakeWebview(); registry.add(SIDEBAR_VIEW_ID, view.webview); bridge.attach(view.webview, SIDEBAR_VIEW_ID);
  for (const [decision, supportsFeedback, feedback, expected] of [["decline", true, "  try another way  ", "try another way"], ["accept", true, "why", undefined], ["decline", false, "why", undefined], ["decline", true, "  ", undefined]] as const) {
    publish(client, [], [request({ responseCapability: { type: "live", providerSessionId: "session", supportsFeedback } })]);
    await view.request("respondToRequest", { threadId: "first", requestId: "approval", decision, feedback });
    const command = client.commands.at(-1)!; assert.equal(command.type, "runtime-request.respond");
    assert.equal(command.type === "runtime-request.respond" ? command.feedback : null, expected);
  }
  await assert.rejects(view.request("respondToRequest", { threadId: "first", requestId: "approval", decision: "decline", feedback: 1 }), /feedback/);
});

test("Link answers use the dedicated RPC, preserve payloads and reject non-local/resolved cards", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); await host.selectThread("first");
  const card = item({ id: "link", type: "link_request", reason: "Work on build machine", url: "https://build.example", linkStatus: "pending" });
  assert.equal(card.type, "link_request"); if (card.type !== "link_request") return;
  const registry = new WebviewRegistry(), bridge = new BridgeHandler(host, registry), view = new FakeWebview(); registry.add(SIDEBAR_VIEW_ID, view.webview); bridge.attach(view.webview, SIDEBAR_VIEW_ID);
  for (const answer of [{ type: "decline" }, { type: "use-existing", environmentId: "build" }, { type: "link", urls: ["https://build.example"], access: "approval-required", pairingCode: "private-code" }]) {
    publish(client, [card]);
    const input = Schema.decodeUnknownSync(PeerLinkRequestAnswerInput)({ threadId: "first", turnItemId: "link", answer });
    await view.request("answerLinkRequest", input); assert.deepEqual(client.linkAnswers.at(-1), input);
    assert.equal(JSON.stringify(host.snapshot()).includes("private-code"), false);
  }
  assert.equal(client.linkAnswers.length, 3);
  assert.equal(client.commands.length, 0);
  for (const visibility of ["inherited", "synthetic"] as const) {
    publish(client, [card], [], visibility); assert.equal(host.snapshot().transcript[0]?.visibility, visibility);
    await assert.rejects(view.request("answerLinkRequest", { threadId: "first", turnItemId: "link", answer: { type: "decline" } }), /pending here/);
    assert.equal(linkRequestDisplay(card, visibility, String).kind, "pending-elsewhere");
  }
  for (const status of ["linked", "declined", "failed", "cancelled"] as const) {
    const resolved: Extract<OrchestrationV2TurnItem, { type: "link_request" }> = { ...card, linkStatus: status }; publish(client, [resolved]);
    assert.equal(linkRequestDisplay(resolved, "local", String).kind, "answered");
    await assert.rejects(view.request("answerLinkRequest", { threadId: "first", turnItemId: "link", answer: { type: "decline" } }), /pending here/);
  }
  await assert.rejects(view.request("answerLinkRequest", { threadId: "first", turnItemId: "link", answer: { type: "link", pairingCode: "private-code" } }), error => error instanceof Error && !error.message.includes("private-code"));
  assert.equal(linkRequestAnswerInput(card, { type: "link", target: { url: card.url! }, access: "full-access", pairingCode: " " }), null);
});

test("A child's approval is answerable from its parent, and only that", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  // "second" is a delegated child of "first" holding a pending approval, as the shell reports it.
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1,
    threads: client.shell.threads.map((entry) => entry.id === "second" ? { ...entry,
      lineage: { ...entry.lineage, parentThreadId: ThreadId.make("first"), relationshipToParent: "subagent" as const },
      pendingRuntimeRequest: { id: "child-approval", kind: "command", createdAt: v2Now } } : entry) as never };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  await host.selectThread("first");
  assert.equal(client.threadHandlers.has("second"), false, "the child is not subscribed");
  client.seedProjection("second", { ...v2Projection,
    thread: { ...v2Projection.thread, id: ThreadId.make("second") },
    runtimeRequests: [request({ id: "child-approval" })] });

  // What is being approved is readable on demand, so the card need not approve blind.
  const detail = await host.childRequestDetail("second", "child-approval");
  assert.equal(detail.requestKind, "command");

  await host.respondToRequest({ threadId: "second", requestId: "child-approval", decision: "accept" });
  const command = client.commands.at(-1)!;
  assert.equal(command.type, "runtime-request.respond");
  assert.deepEqual([(command as { threadId: string }).threadId, (command as { requestId: string }).requestId], ["second", "child-approval"]);

  // The on-demand path is narrower than a subscribed thread's: only accept or decline, never a
  // standing grant, and never a request this parent does not actually surface.
  await assert.rejects(host.respondToRequest({ threadId: "second", requestId: "child-approval", decision: "acceptForSession" }), /only be approved or declined/);
  await assert.rejects(host.respondToRequest({ threadId: "second", requestId: "child-approval", answers: {} }), /only be approved or declined/);
  await assert.rejects(host.respondToRequest({ threadId: "second", requestId: "absent", decision: "accept" }), /Open this conversation/);
  await assert.rejects(host.childRequestDetail("second", "absent"), /does not belong/);
  // A thread outside this workspace cannot be answered at all.
  await assert.rejects(host.respondToRequest({ threadId: "outside-thread", requestId: "child-approval", decision: "accept" }), /not available/);

  // An unrelated conversation in the workspace is not a delegated child, so it keeps its own tab.
  await assert.rejects(host.respondToRequest({ threadId: "third", requestId: "child-approval", decision: "accept" }), /Open this conversation/);
});
