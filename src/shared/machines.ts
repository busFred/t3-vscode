import type { HostStateSnapshot } from "./bridge.js";
import { environmentRowActions, type EnvironmentActionName } from "./environmentActions.js";
import type { EnvironmentRow } from "./environmentStatus.js";
import { peerAccessLabels, type PeerLinksState } from "./peerLinks.js";
export interface MachineRow {
  readonly environmentId: string; readonly label: string; readonly local: boolean;
  readonly conversations: boolean; readonly conversation?: EnvironmentRow;
  readonly agents?: PeerLinksState["links"][number]; readonly address?: string | undefined;
}
/** Identity, rather than display name or address, joins the two independent capabilities. */
export function mergeMachines(environments: HostStateSnapshot["environments"], peers?: PeerLinksState): MachineRow[] {
  const rows = new Map<string, MachineRow>();
  if (environments?.local) rows.set(peers?.environmentId ?? "local", { environmentId: peers?.environmentId ?? "local", label: environments.local.label, local: true, conversations: true });
  for (const row of environments?.rows ?? []) rows.set(row.environmentId, { environmentId: row.environmentId, label: row.label, local: false, conversations: true, conversation: row });
  for (const link of peers?.links ?? []) {
    const row = rows.get(link.environmentId);
    if (row?.local) continue;
    rows.set(link.environmentId, { ...row, environmentId: link.environmentId, label: row?.label ?? link.label, local: false, conversations: row?.conversations ?? false, agents: link });
  }
  return [...rows.values()].map(row => ({ ...row, address: peers?.machines.find(machine => machine.environmentId === row.environmentId)?.urls[0] }));
}

export type MachineAction = Exclude<EnvironmentActionName, "add"> |
  "pairConversations" | "enableAgents" | "renewAgents" |
  "addProject" | "cancelClone" | "retryClone" | "clearClone" | "details";

type MachineTone = "ok" | "warn" | "error" | "off";
interface MachineStatus { readonly tone: MachineTone; readonly label: string }

const conversationStatus: Record<EnvironmentRow["status"], MachineStatus> = {
  connected: { tone: "ok", label: "Connected" },
  connecting: { tone: "warn", label: "Connecting" },
  reconnecting: { tone: "warn", label: "Reconnecting" },
  expiring: { tone: "warn", label: "Pairing expires soon" },
  expired: { tone: "error", label: "Pairing expired" },
  disabled: { tone: "off", label: "Disabled" },
};
const agentStatus: Record<string, MachineStatus> = {
  reachable: { tone: "ok", label: "Agent link reachable" },
  failing: { tone: "warn", label: "Agent link degraded" },
  unreachable: { tone: "error", label: "Agent link unreachable" },
  expired: { tone: "error", label: "Agent link expired" },
};
const severity: Record<MachineTone, number> = { off: 0, ok: 0, warn: 1, error: 2 };

export function machinePickerRow(machine: MachineRow, state: Pick<HostStateSnapshot, "phase" | "environments" | "peerLinks" | "projectMachines" | "localManagedPolicy">) {
  const { conversation, local, agents, environmentId } = machine;
  const peers = state.peerLinks;
  const localEnvironment = local ? state.environments?.local : undefined;
  const conversationHealth = local
    ? state.phase === "ready" ? conversationStatus.connected
      : state.phase === "error" || state.phase === "no-server" ? { tone: "error" as const, label: "Disconnected" }
      : conversationStatus.connecting
    : conversation ? conversationStatus[conversation.status] : undefined;
  const agentHealth = agents ? agentStatus[agents.status] ?? agentStatus.unreachable! : undefined;
  // A machine the user turned off shows grey, whatever its agent link reports.
  const status = conversationHealth && (conversationHealth.tone === "off" || !agentHealth || severity[conversationHealth.tone] >= severity[agentHealth.tone])
    ? conversationHealth : agentHealth ?? conversationStatus.connecting;
  const description = local ? "This computer"
    : [machine.conversations ? "Conversations" : undefined, agents ? `Agents: ${peerAccessLabels[agents.access]}` : undefined].filter(Boolean).join(" · ");
  const buttons: MachineAction[] = [];
  const actions: MachineAction[] = [];
  if (conversation) {
    const offered = environmentRowActions(conversation);
    buttons.push(...offered.icons);
    actions.push(...offered.text);
  } else if (localEnvironment?.canRename) buttons.push("rename");
  const canRemoveAgents = !!agents && !peers?.denial;
  if (!local && !conversation && canRemoveAgents) buttons.push("remove");

  if (!machine.conversations) actions.push("pairConversations");
  if (!local && peers?.loaded && !peers.denial) {
    if (!agents) actions.push("enableAgents");
    else if (agents.status === "expired") actions.push("renewAgents");
  }

  const project = state.projectMachines;
  const missingProject = project && !local && !project.present.includes(environmentId) && conversation?.status === "connected";
  const clone = project?.clones.find(item => item.environmentId === environmentId);
  const target = project?.targets.find(item => item.environmentId === environmentId);
  const source = project?.cloneSource;
  const cloneFailed = clone && (clone.phase === "failed" || clone.phase === "cancelled" || clone.copy?.phase === "failed");
  const cloneDetail = cloneFailed ? clone.error ?? clone.copy?.error ?? "Clone did not finish"
    : clone?.phase === "running" ? `${clone.stage}${clone.percent === null ? "" : ` · ${clone.percent}%`}`
    : clone?.copy ? "Copying ignored files" : undefined;
  if (cloneFailed) actions.push("retryClone", "clearClone");
  else if (clone?.phase === "running") actions.push("cancelClone");
  else if (target?.available && source && !clone && conversation) actions.push("addProject");

  const host = localEnvironment ?? conversation;
  const managed = conversation?.managedOrganization ?? (local ? state.localManagedPolicy?.organization : undefined);
  const detail = [status.tone !== "ok" ? status.label : undefined, conversation?.ignored ? "Warning ignored" : undefined,
    clone ? cloneFailed ? "Clone failed" : cloneDetail : missingProject ? "Project missing" : undefined].filter(Boolean).join(" · ") || undefined;
  const details = [status.label, conversationHealth && status !== conversationHealth ? conversationHealth.label : undefined,
    agentHealth && status !== agentHealth ? agentHealth.label : undefined, host?.host, host?.serverVersion ? `T3 Code ${host.serverVersion}` : undefined,
    conversation?.detail, managed ? `Managed by ${managed}` : undefined, missingProject ? `${project.title} is missing` : undefined,
    target?.reason ? `Clone unavailable: ${target.reason}` : undefined, cloneDetail].filter(Boolean).join("\n");
  return { machine, status, description, detail, details, cloneDetail, buttons,
    actions: [...actions, ...buttons, "details" as const], canRemoveAgents };
}
