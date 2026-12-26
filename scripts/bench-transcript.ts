// pnpm exec tsx scripts/bench-transcript.ts
import assert from "node:assert/strict";
import * as Schema from "effect/Schema";
import { OrchestrationV2RuntimeRequest, OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { v2Now } from "../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { BridgeHandler, WebviewRegistry } from "../src/host/bridge.js";
import { SIDEBAR_VIEW_ID } from "../src/host/hostState.js";
import { publishText, viewsHarness } from "../src/host/testing/fakeTransport.js";
import { FakeWebview } from "../src/host/testing/fakeWebview.js";
import { TranscriptEncoder } from "../src/shared/transcriptWire.js";

const decode = Schema.decodeUnknownSync(OrchestrationV2TurnItem);
function item(ordinal: number, fields: object) {
  return decode({ id: "item-" + ordinal, threadId: "first", runId: null, nodeId: null, providerThreadId: null,
    providerTurnId: null, nativeItemRef: null, parentItemId: null, ordinal, status: "completed", title: null,
    startedAt: v2Now, completedAt: v2Now, updatedAt: v2Now, ...fields });
}
function history(index: number) {
  const messageId = "msg-" + index;
  switch (index % 5) {
    case 0: return item(index, { type: "user_message", messageId, text: "Check the build", attachments: [], createdBy: "user", creationSource: "web", inputIntent: "turn_start" });
    case 1: return item(index, { type: "reasoning", text: "Checking the build", streaming: false });
    case 2: return item(index, { type: "command_execution", input: "make", output: "Build complete", exitCode: 0 });
    case 3: return item(index, { type: "subagent", subagentId: "agent-" + index, origin: "app_owned", driver: "acp", providerInstanceId: "codex", childThreadId: "second", prompt: "Check tests", result: null });
    default: return item(index, { type: "assistant_message", messageId, text: "Build passed", streaming: false });
  }
}
const approval = { type: "approval_request", requestKind: "command", prompt: "Run make?" };
const question = { type: "user_input_request", questions: [{ id: "q", header: "Test", question: "Which tests?",
  options: [{ label: "All", description: "Full suite" }, { label: "Quick", description: "Smoke test" }] }] };
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

// Include JSON serialization and count aggregate outgoing UTF-8 bytes across all views.
// Draft saves reply to one sender without a state push. Separate wall time from CPU
// time on a busy host (older Node versions report CPU time for the whole process).
const cpuUsage = process.threadCpuUsage ?? process.cpuUsage;
console.log("rows views scenario wall-p50-ms wall-p95-ms bytes pushes cpu-p50-ms cpu-p95-ms max-wall-ms");
console.log("initial rows views scenario wall-ms bytes keyed-patches cpu-ms");
for (const size of [2000, 5000]) {
  const rows = Array.from({ length: size - 1 }, (_, i) => history(i));
  for (const count of [1, 3, 10]) {
    const { host, client } = await viewsHarness();
    await host.selectThread("first");
    const registry = new WebviewRegistry(), view = new FakeWebview();
    registry.add(SIDEBAR_VIEW_ID, view.webview);
    new BridgeHandler(host, registry).attach(view.webview, SIDEBAR_VIEW_ID);
    let pushes = 0, keys = 0, sent = 0, length = 0;
    for (let i = 0; i < count; i++) {
      const id = i ? "tab-" + i : SIDEBAR_VIEW_ID;
      if (i) host.registerView(id, SIDEBAR_VIEW_ID);
      const encoder = new TranscriptEncoder();
      host.onDidChangeState(state => {
        const wire = encoder.encode(state);
        pushes++;
        if ("transcriptPatch" in wire && wire.transcriptPatch.keys) keys++;
        sent += bytes(wire);
        const last = state.transcript.at(-1)?.item;
        length = last?.type === "assistant_message" ? last.text.length : 0;
      }, id);
    }
    for (const scenario of ["stream", "approval", "question", "typing"]) {
      const streaming = scenario === "stream", typing = scenario === "typing";
      const last = item(size - 1, { id: scenario, status: streaming ? "running" : "pending", completedAt: null,
        ...(streaming ? { type: "assistant_message", messageId: "last", text: "a", streaming: true }
          : { requestId: "card", ...(scenario === "approval" ? approval : question) }) });
      const turnItems = [...rows, last];
      const runtimeRequests = streaming ? [] : [Schema.decodeUnknownSync(OrchestrationV2RuntimeRequest)({
        id: "card", nodeId: "node", providerTurnId: null, nativeRequestRef: null, kind: scenario === "approval" ? "command" : "user_input",
        status: "pending", responseCapability: { type: "live", providerSessionId: "session" }, createdAt: v2Now, resolvedAt: null })];
      publishText(client, "first", "", 1, {}, { turnItems, runtimeRequests,
        visibleTurnItems: turnItems.map((item, position) => ({ item, position, sourceItemId: item.id, sourceThreadId: item.threadId, visibility: "local" })) });
      keys = sent = 0;
      const initialCpu = cpuUsage(), start = performance.now();
      host.refreshAppearance();
      const initialCost = cpuUsage(initialCpu);
      if (!typing) console.log("initial", size, count, scenario, (performance.now() - start).toFixed(3), sent, keys, ((initialCost.user + initialCost.system) / 1000).toFixed(3));
      if (!streaming) assert.equal(keys, count);
      const state = host.snapshot();
      assert.equal(state.transcript.length, size);
      assert.equal(state.pending.approvals.length + state.pending.userInputs.length, streaming ? 0 : 1);
      const samples: number[] = [], cpu: number[] = [];
      let total = 0;
      for (let i = 1; i <= 35; i++) {
        pushes = keys = sent = 0;
        const usage = cpuUsage(), start = performance.now();
        if (typing) {
          const reply = await view.receive({ id: "save", method: "saveComposerDraft", params: { draftKey: "first", draft: { text: "x".repeat(i), contexts: [] } } });
          sent += bytes(reply);
          assert.equal(reply.result, true, reply.error);
        } else {
          if (streaming) client.threadHandlers.get("first")!({ kind: "text-delta", target: "turn-item",
            id: last.id, sequence: i + 1, offset: i, chunk: "a", occurredAt: v2Now });
          host.refreshAppearance(); // Synchronous emit, excluding the coalescing timer.
        }
        const ms = performance.now() - start;
        const cost = cpuUsage(usage);
        assert.equal(pushes, typing ? 0 : count);
        if (streaming) assert.equal(length, i + 1);
        if (i > 5) {
          assert.equal(keys, 0);
          samples.push(ms); cpu.push((cost.user + cost.system) / 1000); total += sent;
        }
      }
      samples.sort((a, b) => a - b); cpu.sort((a, b) => a - b);
      console.log(size, count, scenario, samples[14]!.toFixed(3), samples[28]!.toFixed(3), Math.round(total / samples.length), pushes,
        cpu[14]!.toFixed(3), cpu[28]!.toFixed(3), samples.at(-1)!.toFixed(3));
    }
    await host.dispose();
  }
}
