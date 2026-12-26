import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { managedCapabilityDenial } from "@t3tools/contracts/managedPolicy";
import { type AuthMcpClientAccess } from "@t3tools/contracts/auth";
import { type ServerConfig } from "@t3tools/contracts/server";
import { linkRequestAnswerInput, type LinkRequestItem } from "@t3tools/client-runtime/link-request";
import { parseSemver } from "@t3tools/shared/semver";

export const PEER_LINK_REFRESH_MS = 30_000;

export const peerAccessLabels: Record<AuthMcpClientAccess, string> = { "read-only": "Read only", "approval-required": "Supervised", "auto-accept-edits": "Auto accept edits", auto: "Auto", "full-access": "Full access" };
type LinkConfig = Partial<Pick<ServerConfig, "environment" | "settings" | "managedPolicy">> | null | undefined;
export function peerLinksDenial(config: LinkConfig): string | undefined {
  const policy = managedCapabilityDenial(config?.managedPolicy, "remoteClients");
  if (policy) return policy;
  if (config?.environment?.capabilities.peerLinks !== true) return "This server doesn’t support agent links.";
  const version = config.environment.serverVersion ? parseSemver(config.environment.serverVersion) : null;
  const alwaysOn = version && (version.major > 0 || version.minor > 1 || (version.minor === 1 && version.patch >= 16));
  if (!alwaysOn && !config.settings?.linkedEnvironmentsEnabled) return "Enable Linked environments in T3 Code Settings → Labs.";
  return undefined;
}
export interface PeerMachine {
  readonly environmentId: string; readonly label: string; readonly urls: ReadonlyArray<string>;
  readonly linked: boolean; readonly paired: boolean;
}
export interface PeerLinksState {
  readonly environmentId: string; readonly denial?: string; readonly loaded: boolean; readonly error?: string;
  readonly links: ReadonlyArray<{ readonly environmentId: string; readonly label: string; readonly status: string; readonly access: AuthMcpClientAccess; readonly paired: boolean }>;
  readonly machines: ReadonlyArray<PeerMachine>;
}
/** Loopback routes are client-local; another T3 server must not be sent there. */
export function peerReachableUrls(urls: ReadonlyArray<string>): string[] {
  return [...new Set(urls.filter(value => {
    try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && !["localhost", "[::1]", "0.0.0.0", "[::]"].includes(url.hostname.toLowerCase()) && !/^127\./.test(url.hostname); } catch { return false; }
  }))];
}
/** One payload builder shared by the picker and its deterministic checks. */
export function peerChoiceAnswer(item: Pick<LinkRequestItem, "id" | "threadId" | "environmentId" | "label" | "url">, machine: PeerMachine | undefined, address: string, pairingCode: string, access: AuthMcpClientAccess) {
  return linkRequestAnswerInput(item, machine?.linked ? { type: "use-existing", environmentId: EnvironmentId.make(machine.environmentId) } : {
    type: "link", target: machine ? { environmentId: EnvironmentId.make(machine.environmentId), label: machine.label, urls: machine.urls.length ? machine.urls : [address.trim()] }
      : item.environmentId ? { environmentId: item.environmentId, label: item.label?.trim() || "a machine", urls: [address.trim()] } : { url: address }, pairingCode, access,
  });
}
