import * as Schema from "effect/Schema";
import { OrchestrationV2TurnItem, OrchestrationV2RuntimeRequest } from "@t3tools/contracts/orchestrationV2";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { v2Now, v2Projection } from "../../../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import type { FakeTransport } from "./fakeTransport.js";

const base = { threadId: "first", runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null,
  ordinal: 0, status: "pending", title: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now };
export const item = (fields: object) => Schema.decodeUnknownSync(OrchestrationV2TurnItem)({ ...base, ...fields });
export const request = (fields: object = {}) => Schema.decodeUnknownSync(OrchestrationV2RuntimeRequest)({ id: "approval", nodeId: "node", providerTurnId: null, nativeRequestRef: null,
  kind: "command", status: "pending", responseCapability: { type: "live", providerSessionId: "session", supportsFeedback: true }, createdAt: v2Now, resolvedAt: null, ...fields });
export function publish(client: FakeTransport, items: OrchestrationV2TurnItem[], requests: OrchestrationV2RuntimeRequest[] = [], visibility: "local" | "inherited" | "synthetic" = "local") {
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 1, projection: { ...v2Projection, thread: { ...v2Projection.thread, id: ThreadId.make("first") }, turnItems: items, runtimeRequests: requests,
    visibleTurnItems: items.map((item, position) => ({ item, position, sourceItemId: item.id, sourceThreadId: item.threadId, visibility })) } });
}
