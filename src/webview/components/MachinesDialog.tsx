import { mergeMachines, type MachineRow } from "../machines";
import { AddMachineForm, MachineCapabilities, peerHealthLabel } from "./PeerLinksSection";
import { MachineRemoveButton } from "./MachineRemoveMenu";
import { MachineCloneStatus, MachineProject } from "./MachineProject";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BellIcon, BellOffIcon, LaptopMinimalIcon, LinkIcon, PencilIcon, PlayIcon, PlusIcon, PowerIcon, RefreshCwIcon, ServerIcon, Trash2Icon, XIcon } from "lucide-react";
import type { HostStateSnapshot } from "../../shared/bridge";
import type { EnvironmentRow } from "../../shared/environmentStatus";
import { environmentRowActions, type EnvironmentActionName, type EnvironmentIconAction } from "../../shared/environmentActions";
import { useActions } from "../actions";

const meta = (...parts: ReadonlyArray<string | undefined>) => parts.filter(Boolean).join(" · ");

function Dot({ tone }: { readonly tone: "ok" | "warn" | "error" | "off" }) {
  return <i className={`env-dot ${tone}`} aria-hidden="true" />;
}

/** The light on a machine's icon: its conversation connection, or for agent-only machines the link's health. */
function machineStatus(machine: MachineRow, phase: HostStateSnapshot["phase"]): { tone: "ok" | "warn" | "error" | "off"; label: string } {
  if (machine.local) return phase === "ready" ? { tone: "ok", label: "Connected" }
    : phase === "error" || phase === "no-server" ? { tone: "error", label: "Disconnected" } : { tone: "warn", label: "Connecting…" };
  const status = machine.conversation?.status;
  if (status) return { connected: { tone: "ok", label: "Connected" }, connecting: { tone: "warn", label: "Connecting…" }, reconnecting: { tone: "warn", label: "Reconnecting…" },
    expiring: { tone: "warn", label: machine.conversation?.detail ?? "Expiring soon" }, expired: { tone: "error", label: "Pairing expired" }, disabled: { tone: "off", label: "Disabled" } }[status] as { tone: "ok" | "warn" | "error" | "off"; label: string };
  const health = machine.agents?.status;
  return health === "reachable" ? { tone: "ok", label: "Reachable" } : health === "expired" ? { tone: "error", label: "Agent access expired" } : { tone: "error", label: peerHealthLabel(health ?? "unreachable") };
}
export function MachinesDialog({ state, error, onClose }: { readonly state: HostStateSnapshot | null; readonly error: string | null; readonly onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return createPortal(<dialog ref={dialog} className="machines-dialog" aria-labelledby="machines-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="machines-content">
      <header>
        <h2 id="machines-title">Machines</h2>
        <button type="button" className="icon-button" aria-label="Close Machines" onClick={onClose}><XIcon size={16} /></button>
      </header>
      <div className="machines-body">
        {error ? <p role="alert" className="machines-error">{error}</p> : null}
        {state ? <MachinesList state={state} /> : <p className="env-hint">Loading machines…</p>}
      </div>
    </div>
  </dialog>, document.body);
}

function MachinesList({ state }: { readonly state: HostStateSnapshot }) {
  const run = useActions();
  const [adding, setAdding] = useState<MachineRow | true | null>(null);
  const peers = state.peerLinks;
  useEffect(() => {
    if (state.phase === "ready" && peers?.environmentId && !peers.denial) void run("refreshPeerLinks");
  }, [state.phase, peers?.environmentId, peers?.denial, run]);
  const environments = state.environments;
  const machines = mergeMachines(environments, peers);
  const act = (action: EnvironmentActionName, environmentId?: string) => { void run("environmentAction", { action, environmentId }); };
  const iconButton = (title: string, action: EnvironmentActionName, row: EnvironmentRow, icon: ReactNode, danger = false) =>
    <button className={`icon-button${danger ? " danger" : ""}`} title={title} aria-label={`${title} ${row.label}`} onClick={() => act(action, row.environmentId)}>{icon}</button>;
  const iconOf: Record<EnvironmentIconAction, (row: EnvironmentRow) => ReactNode> = {
    rename: (row) => iconButton("Rename", "rename", row, <PencilIcon size={13} />),
    reconnect: (row) => iconButton("Reconnect", "reconnect", row, <RefreshCwIcon size={13} />),
    disable: (row) => iconButton("Disable", "disable", row, <PowerIcon size={13} />),
    // One remove per machine: it asks whether to remove the VS Code conversations, the agent access, or (in turn) both.
    remove: (row) => { const machine = machines.find((item) => item.environmentId === row.environmentId);
      return machine ? <MachineRemoveButton machine={machine} peers={peers} removeConversations={() => act("remove", row.environmentId)} /> : iconButton("Remove", "remove", row, <Trash2Icon size={13} />, true); },
  };
  // Beside the status, each is an icon button like the hover icons; the title and the machine-named label keep it readable.
  const inlineOf = {
    pairAgain: { label: "Pair again", icon: <LinkIcon size={13} /> }, enable: { label: "Enable", icon: <PlayIcon size={13} /> },
    ignore: { label: "Ignore", icon: <BellOffIcon size={13} /> }, unignore: { label: "Unignore", icon: <BellIcon size={13} /> },
  } as const;
  /** Actions sit on the name line, always visible: problem fixes first, then reconnect, disable and remove. */
  const actionsOf = (row: EnvironmentRow): ReactNode => {
    const { text, icons } = environmentRowActions(row);
    return <>{text.map((action) => <Fragment key={action}>{iconButton(inlineOf[action].label, action, row, inlineOf[action].icon)}</Fragment>)}
      {icons.map((action) => <Fragment key={action}>{iconOf[action](row)}</Fragment>)}</>;
  };
  /** Only an unhealthy state is written out; a healthy machine is just its green light. */
  const statusTextOf = (row: EnvironmentRow): ReactNode => ({
    connected: null, connecting: <span className="env-status">Connecting…</span>, reconnecting: <span className="env-status env-warn">Reconnecting…</span>,
    expiring: <span className="env-status env-warn">{row.detail ?? "Expiring soon"}</span>, expired: <span className="env-status env-error">Expired</span>, disabled: <span className="env-status">Disabled</span>,
  })[row.status];
  const local = environments?.local;
  return <>
      <p className="env-hint">Conversations appear in VS Code.</p>
      <p className="env-hint">Agents can work on linked machines.</p>
      {peers?.denial && <p className="env-hint">{peers.denial}</p>}
      {peers?.error && <p role="alert">{peers.error}</p>}
      {machines.map(machine => { const { tone, label } = machineStatus(machine, state.phase);
        const project = state.projectMachines;
        const missingProject = project && !machine.local && machine.conversation?.status === "connected" && !project.present.includes(machine.environmentId);
        const canAdd = project?.cloneSource && project.targets.some(target => target.environmentId === machine.environmentId && target.available)
          && !project.clones.some(clone => clone.environmentId === machine.environmentId);
        const projectHint = missingProject ? `${project.title} is not on ${machine.label}.${canAdd ? ` Click the Add ${project.title} to ${machine.label} button (folder +) to add it.` : ""}` : undefined;
        const iconLabel = [label, projectHint].filter(Boolean).join(". ");
        const host = machine.local ? meta(local?.host, local?.serverVersion) : meta(machine.conversation?.host, machine.conversation?.serverVersion);
        const managed = machine.conversation?.managedOrganization ?? (machine.local ? state.localManagedPolicy?.organization : undefined);
        const status = machine.conversation ? statusTextOf(machine.conversation) : !machine.local && machine.agents && machine.agents.status !== "reachable" ? <span className="env-status env-error">{peerHealthLabel(machine.agents.status)}</span> : null;
        return <div className={`env-row${machine.conversation?.ignored ? " ignored" : ""}`} key={machine.environmentId}>
          <span className="env-icon" role="img" aria-label={`${machine.local ? "This computer" : "Machine"}: ${iconLabel}`} title={iconLabel}>{machine.local ? <LaptopMinimalIcon size={14} aria-hidden="true" /> : <ServerIcon size={14} aria-hidden="true" />}{projectHint
            ? <svg className="env-project-missing" viewBox="0 0 20 20" aria-hidden="true"><title>{projectHint}</title><path d="M10 1.5 19 18H1Z" fill="currentColor" stroke="var(--sidebar, var(--vscode-sideBar-background))" strokeWidth="1.5" strokeLinejoin="round" /><path d="M10 7v5" stroke="#fff" strokeWidth="2" strokeLinecap="round" /><circle cx="10" cy="15" r="1" fill="#fff" /></svg>
            : <Dot tone={tone} />}</span>
          <div className="env-name" title={[machine.label, host, machine.conversation?.detail].filter(Boolean).join(" · ")}><span>{machine.label}</span>{machine.local && <span className="env-chip">This computer</span>}</div>
          <div className="env-actions"><MachineProject state={state} machine={machine} />{machine.local && local?.canRename ? <button className="icon-button" title="Rename" aria-label={`Rename ${machine.label}`} onClick={() => act("rename")}><PencilIcon size={13} /></button> : null}{machine.conversation ? actionsOf(machine.conversation) : !machine.local && machine.agents ? <MachineRemoveButton machine={machine} peers={peers} removeConversations={() => undefined} /> : null}</div>
          <MachineCapabilities machine={machine} peers={peers} pair={() => setAdding(machine)} lead={<>{status}{managed ? <span className="env-managed">Managed by {managed}</span> : null}<MachineCloneStatus state={state} machine={machine} /></>} />
      </div>; })}
      {adding ? <AddMachineForm key={adding === true ? "new" : adding.environmentId} peers={peers} machine={adding === true ? undefined : adding} close={() => setAdding(null)} /> : <button className="text-button env-add" onClick={() => setAdding(true)}><PlusIcon size={13} />Add machine…</button>}
  </>;
}
