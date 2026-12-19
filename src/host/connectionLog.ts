import { createHash } from "node:crypto";
import type { LogOutputChannel } from "vscode";
import { ConnectionBlockedReason, ConnectionTransientReason } from "@t3tools/client-runtime/connection/model";
import * as Schema from "effect/Schema";

export type ConnectionLog = Pick<LogOutputChannel, "info" | "warn" | "error">;

export function pairedMachine(environmentId: string): string {
  return "Paired machine " + createHash("sha256").update(environmentId).digest("hex").slice(0, 8);
}

// Server messages, socket reasons and exception text can contain private data. Only emit known categories.
const knownReason = Schema.is(Schema.Union([ConnectionBlockedReason, ConnectionTransientReason]));
export function connectionFailure(cause: unknown): string {
  if (!cause || typeof cause !== "object") return "connection failed";
  if ("detail" in cause && typeof cause.detail === "string" && / stopped responding for \d+s\./.test(cause.detail)) return "ping timeout";
  if ("reason" in cause && knownReason(cause.reason)) return cause.reason;
  if ("status" in cause && typeof cause.status === "number") return `HTTP ${cause.status}`;
  if ("code" in cause && typeof cause.code === "string" && /^(?:ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|EPIPE)$/.test(cause.code)) return cause.code;
  if (cause instanceof Error && /timed out|timeout/i.test(cause.message)) return "connection timed out";
  return "connection failed";
}

const closeReasons = new Map([
  [1000, "normal closure"], [1001, "going away"], [1002, "protocol error"], [1005, "no status"],
  [1006, "abnormal closure"], [1008, "policy violation"], [1009, "message too large"],
  [1011, "server error"], [1012, "service restart"], [1013, "try again later"], [1015, "TLS failure"],
]);
export function socketClose(event: { readonly code?: number; readonly reason?: string }): string {
  const code = typeof event.code === "number" ? event.code : 1005;
  const reason = event.reason?.toLowerCase();
  return `${code} (${reason && [...closeReasons.values()].includes(reason) ? reason : closeReasons.get(code) ?? "unknown reason"})`;
}
