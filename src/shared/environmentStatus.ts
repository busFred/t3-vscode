import type { HostPhase } from "./bridge.js";
import type { PeerLinksState } from "./peerLinks.js";
import { AuthSettingsWriteScope } from "@t3tools/contracts/auth";

/**
 * Whether a session's granted scopes allow saving server settings; a pairing recorded without scopes is left to the server.
 * Only servers that check `settings:write` itself offer what needs this (T3 Code 0.1.15 rename), so the legacy rule that
 * `orchestration:operate` implies it does not apply.
 */
export function grantsSettingsWrite(scopes: ReadonlyArray<string>): boolean {
  return !scopes.length || scopes.includes(AuthSettingsWriteScope);
}

export type RemoteConnectionState = "connecting" | "connected" | "error" | "expired" | "disabled";
export type EnvironmentDisplayStatus = "connected" | "connecting" | "reconnecting" | "expiring" | "expired" | "disabled";
export type EnvironmentIndicator = "ok" | "warn" | "error";
export interface EnvironmentRow {
  readonly environmentId: string; readonly label: string; readonly host: string; readonly serverVersion?: string;
  readonly managedOrganization?: string;
  readonly status: EnvironmentDisplayStatus; readonly detail?: string; readonly expiresAt: number | null;
  /** The user ignored this exact problem; it no longer colours the toolbar dot. */
  readonly ignored: boolean;
  /** Connected to a server that takes a new name (T3 0.1.15). */
  readonly canRename?: boolean;
  /** Out of reach since then; kept while a new try runs. */
  readonly awaySince?: number;
  /** The user ignored this outage; unlike `ignored`, it stays so while a new try runs. */
  readonly ignoresAway?: boolean;
}

/** T3 pairings last a fixed 30 days; warn during the last three. */
export const EXPIRY_WARNING_MS = 3 * 24 * 60 * 60 * 1000;

export function environmentDisplayStatus(input: { readonly state: RemoteConnectionState; readonly enabled: boolean; readonly expiresAt: number | null }, now: number): EnvironmentDisplayStatus {
  if (!input.enabled || input.state === "disabled") return "disabled";
  if (input.state === "expired") return "expired";
  if (input.state === "error") return "reconnecting";
  if (input.state === "connecting") return "connecting";
  return input.expiresAt !== null && input.expiresAt - now <= EXPIRY_WARNING_MS ? "expiring" : "connected";
}

export function environmentIndicator(
  phase: HostPhase,
  rows: ReadonlyArray<Pick<EnvironmentRow, "status" | "ignored"> & { readonly disconnected: boolean }>,
  peers: Pick<PeerLinksState, "links" | "error">,
): EnvironmentIndicator {
  const open = rows.filter(row => !row.ignored && row.status !== "disabled");
  if (phase === "error" || phase === "no-server"
    || open.some(row => row.disconnected || row.status === "expired")
    || peers.links.some(link => link.status !== "reachable")) return "error";
  return phase !== "ready" || peers.error || open.some(row => row.status !== "connected") ? "warn" : "ok";
}

export function expiryLabel(expiresAt: number, now: number): string {
  const hours = Math.max(0, Math.floor((expiresAt - now) / 3_600_000));
  if (hours >= 48) return `Expires in ${Math.floor(hours / 24)} days`;
  if (hours >= 24) return "Expires in 1 day";
  return hours >= 1 ? `Expires in ${hours} hour${hours === 1 ? "" : "s"}` : "Expires within an hour";
}
