import * as vscode from "vscode";
import * as nativeUi from "./nativeUi.js";
import type { AuthMcpClientAccess } from "@t3tools/contracts/auth";
import type { HostStateSnapshot } from "../shared/bridge.js";
import { machinePickerRow, mergeMachines, type MachineAction, type MachineRow } from "../shared/machines.js";
import { PEER_LINK_REFRESH_MS, peerAccessLabels } from "../shared/peerLinks.js";
import type { registerEnvironmentCommands } from "./environmentCommands.js";
import type { HostState } from "./hostState.js";

type MachinesHost = Pick<HostState, "snapshot" | "onDidChangeState" | "refreshPeerLinks" | "linkPeer" | "unlinkPeer" |
  "listCopyableFiles" | "cloneToMachine" | "machineCloneAction">;
type EnvironmentControls = Pick<ReturnType<typeof registerEnvironmentCommands>, "addMachine" | "environmentAction">;
type Row = ReturnType<typeof machinePickerRow>;

const labels: Record<MachineAction, string> = {
  rename: "Rename", reconnect: "Reconnect", disable: "Disable", remove: "Remove…",
  pairAgain: "Pair again", enable: "Enable", ignore: "Ignore warning", unignore: "Restore warning",
  pairConversations: "Pair conversations", enableAgents: "Enable agent access", renewAgents: "Renew agent access",
  addProject: "Add this project…", cancelClone: "Cancel clone", retryClone: "Retry clone",
  clearClone: "Clear failed clone", details: "Machine details",
};

const icons: Record<MachineAction, string> = {
  rename: "edit", reconnect: "refresh", disable: "debug-disconnect", remove: "trash",
  pairAgain: "link", enable: "play", ignore: "bell-slash", unignore: "bell",
  pairConversations: "link", enableAgents: "hubot", renewAgents: "hubot",
  addProject: "new-folder", cancelClone: "debug-stop", retryClone: "refresh",
  clearClone: "trash", details: "info",
};
const actionIcon = (action: MachineAction) => new vscode.ThemeIcon(icons[action]);
const actionButtons = new Map<MachineAction, vscode.QuickInputButton>(
  (["rename", "reconnect", "disable", "remove"] as const).map(action =>
    [action, { iconPath: actionIcon(action), tooltip: labels[action] }]),
);
const errorMessage = (cause: unknown) => nativeUi.showErrorMessage(cause instanceof Error ? cause.message : "Machine action failed.");

type Choice = { readonly id: string; readonly action?: MachineAction };

export function createMachinesPicker(host: MachinesHost, controls: EnvironmentControls, extensionUri: vscode.Uri): () => Promise<void> {
  type Item = vscode.QuickPickItem & { readonly choice: Choice };
  const optionalDetail = (detail: string | undefined) => detail ? { detail } : {};
  type Page = { readonly title: string; readonly placeholder: string; readonly items: readonly Item[] };
  const rows = (state: HostStateSnapshot) => mergeMachines(state.environments, state.peerLinks).map(machine => machinePickerRow(machine, state));
  const rowById = (id: string, state = host.snapshot()) => rows(state).find(row => row.machine.environmentId === id);

  const pick = (page: (state: HostStateSnapshot) => Page | undefined, back: boolean, current?: string): Promise<Choice | "back" | undefined> =>
    new Promise(resolve => {
      const picker = vscode.window.createQuickPick<Item>();
      picker.buttons = back ? [vscode.QuickInputButtons.Back] : [];
      picker.matchOnDescription = true;
      picker.keepScrollPosition = true;
      let previousPresentation = "";
      let result: Choice | "back" | undefined;
      let visible = false;
      let missing = false;
      let stop = () => {};
      const accept = (choice: Choice | "back") => { result = choice; picker.hide(); };
      picker.onDidHide(() => { stop(); picker.dispose(); resolve(result); });
      picker.onDidAccept(() => {
        const item = picker.selectedItems[0];
        if (item) accept(item.choice);
      });
      picker.onDidTriggerButton(() => accept("back"));
      picker.onDidTriggerItemButton(({ button, item }) => {
        const action = [...actionButtons].find(([, candidate]) => candidate === button)?.[0];
        if (action) accept({ ...item.choice, action });
      });
      stop = host.onDidChangeState(state => {
        const raw = page(state);
        // Broadcast mode masks what is drawn; each item's `choice` still names the machine.
        const next = raw && { ...raw, title: nativeUi.mask(raw.title), placeholder: nativeUi.mask(raw.placeholder), items: raw.items.map(nativeUi.maskPick) };
        if (!next) {
          missing = true;
          if (visible) accept("back");
          return;
        }
        const presentation = JSON.stringify(next);
        if (presentation === previousPresentation) return;
        const active = picker.activeItems[0]?.choice ?? (current ? { id: current } : undefined);
        const focused = next.items.find(item => item.choice.id === active?.id && item.choice.action === active.action);
        previousPresentation = presentation;
        picker.title = next.title;
        picker.placeholder = next.placeholder;
        picker.items = next.items;
        if (focused) picker.activeItems = [focused];
      });
      if (missing) { stop(); picker.dispose(); resolve("back"); }
      else { visible = true; picker.show(); }
    });

  const list = (state: HostStateSnapshot): Page => ({
    title: "Machines",
    placeholder: "Find a machine",
    items: [
      ...rows(state).map(({ machine, description, detail, status, buttons }): Item => ({
        label: machine.label, description, ...optionalDetail(detail),
        // VS Code's Quick Pick bridge forwards ThemeIcon's class but drops its ThemeColor.
        iconPath: {
          light: vscode.Uri.joinPath(extensionUri, "resources", `machines-${status.tone}-light.svg`),
          dark: vscode.Uri.joinPath(extensionUri, "resources", `machines-${status.tone}-dark.svg`),
        },
        buttons: buttons.map(action => actionButtons.get(action)!),
        choice: { id: machine.environmentId },
      })),
      { label: "Add machine…", iconPath: new vscode.ThemeIcon("add"),
        ...optionalDetail(state.peerLinks?.denial ?? state.peerLinks?.error), choice: { id: "" } },
    ],
  });
  const actions = (id: string, state: HostStateSnapshot): Page | undefined => {
    const row = rowById(id, state);
    if (!row) return undefined;
    return {
      title: row.machine.label,
      placeholder: row.status.label,
      items: row.actions.map(action => ({
        label: labels[action], iconPath: actionIcon(action), choice: { id, action },
        ...optionalDetail(action === "addProject" ? state.projectMachines?.title
          : action === "cancelClone" || action === "retryClone" ? row.cloneDetail
          : action === "details" ? row.detail ?? (row.machine.local ? "This computer" : row.description) : undefined),
      })),
    };
  };

  const remove = async ({ machine, canRemoveAgents }: Row) => {
    const choice = await nativeUi.showQuickPick([
      ...(machine.conversations ? [{ label: "Remove from VS Code", detail: "Hide conversations and Run on access. Agent access stays.", agents: false }] : []),
      ...(canRemoveAgents ? [{ label: "Remove agent access", detail: "Unlink agents. Conversations stay.", agents: true }] : []),
    ], { title: `Remove ${machine.label}` });
    if (!choice) return;
    if (!choice.agents) { await controls.environmentAction("remove", machine.environmentId); return; }
    const confirmed = await nativeUi.showWarningMessage("Remove agent access?", {
      modal: true, detail: `Agents here lose access to ${machine.label}. Its conversations stay in VS Code.`,
    }, "Remove");
    if (confirmed === "Remove") await host.unlinkPeer(machine.environmentId);
  };
  const addProject = async (id: string) => {
    const project = host.snapshot().projectMachines;
    const target = project?.targets.find(entry => entry.environmentId === id && entry.available);
    const source = project?.cloneSource;
    if (!target || !source) return;
    const destinationPath = await nativeUi.showInputBox({
      title: "Destination folder", value: target.defaultDestination, ignoreFocusOut: true,
      validateInput: required("Enter a destination folder."),
    });
    if (!destinationPath) return;
    const protocols = [
      ...(source.sshUrl ? [{ label: "SSH", protocol: "ssh" as const, detail: source.sshUrl }] : []),
      ...(source.httpsUrl ? [{ label: "HTTPS", protocol: "https" as const, detail: source.httpsUrl }] : []),
    ];
    protocols.sort((left, right) => Number(right.protocol === source.protocol) - Number(left.protocol === source.protocol));
    const protocol = protocols.length > 1
      ? (await nativeUi.showQuickPick(protocols, { title: "Clone protocol", ignoreFocusOut: true }))?.protocol
      : protocols[0]?.protocol;
    if (!protocol) return;
    const candidates = await host.listCopyableFiles(undefined, true).catch(() => undefined);
    if (!candidates) {
      const choice = await nativeUi.showWarningMessage("Could not list ignored files.", { modal: true }, "Clone without files");
      if (!choice) return;
    }
    const files = candidates?.length ? await nativeUi.showQuickPick(candidates.map(file => ({ label: file.path, picked: file.checked })), {
      title: "Copy ignored files", placeHolder: "Select files, then press Enter", canPickMany: true, ignoreFocusOut: true,
    }) : [];
    if (!files) return;
    await host.cloneToMachine({ environmentId: id, destinationPath: destinationPath.trim(), protocol, files: files.map(file => file.label) });
  };

  const add = async (machine?: MachineRow) => {
    const address = await askAddress(machine?.address);
    if (!address) return;
    const peers = host.snapshot().peerLinks;
    const modes = [{ label: "Conversations", conversations: true, agents: false }];
    if (!peers?.denial && !machine) {
      modes.unshift({ label: "Conversations and agents", conversations: true, agents: true });
      modes.push({ label: "Agents only", conversations: false, agents: true });
    }
    const mode = modes.length > 1 ? await nativeUi.showQuickPick(modes, { title: "Machine access", ignoreFocusOut: true }) : modes[0];
    if (!mode) return;
    const access = mode.agents ? await askAccess() : "approval-required";
    if (!access) return;
    const code = await askCode();
    if (!code) return;
    await controls.addMachine({ address, code, conversations: mode.conversations, agents: mode.agents, access, environmentId: machine?.environmentId });
    await host.refreshPeerLinks();
  };
  const linkAgents = async (machine: MachineRow) => {
    const access = await askAccess();
    if (!access) return;
    if (machine.conversations) {
      try { await host.linkPeer({ environmentId: machine.environmentId, access }); return; }
      catch { void nativeUi.showWarningMessage("Try a fresh pairing code."); }
    }
    const url = await askAddress(machine.address);
    if (!url) return;
    const pairingCode = await askCode();
    if (pairingCode) await host.linkPeer({ url, pairingCode, access });
  };

  const run = async (row: Row, action: MachineAction) => {
    const { machine } = row;
    switch (action) {
      case "remove": return remove(row);
      case "pairConversations": return add(machine);
      case "enableAgents": case "renewAgents": return linkAgents(machine);
      case "addProject": return addProject(machine.environmentId);
      case "cancelClone": case "retryClone": case "clearClone":
        return host.machineCloneAction(machine.environmentId, action === "cancelClone" ? "cancel" : action === "retryClone" ? "retry" : "remove");
      case "details": await nativeUi.showInformationMessage(machine.label, { modal: true, detail: row.details }); return;
      default: return controls.environmentAction(action, machine.local ? undefined : machine.environmentId);
    }
  };
  let refreshingPeers = false;
  const refreshPeers = async () => {
    const state = host.snapshot();
    if (refreshingPeers || state.phase !== "ready" || !state.peerLinks?.environmentId || state.peerLinks.denial) return;
    refreshingPeers = true;
    try { await host.refreshPeerLinks(); }
    catch (cause) { void errorMessage(cause); }
    finally { refreshingPeers = false; }
  };
  const open = async () => {
    let selected: string | undefined;
    let onActions = false;
    for (;;) {
      const id: string | undefined = onActions ? selected : undefined;
      const choice = await pick(id ? state => actions(id, state) : list, !!id, selected);
      if (!choice) return;
      if (choice === "back") { onActions = false; continue; }
      selected = choice.id || undefined;
      try {
        if (!selected) await add();
        else if (!choice.action) onActions = true;
        else {
          // Resolve against the latest permissions and connection state before acting.
          const row = rowById(selected);
          if (row?.actions.includes(choice.action)) await run(row, choice.action);
        }
      } catch (cause) { void errorMessage(cause); }
    }
  };
  let opening: Promise<void> | undefined;
  return () => opening ??= (async () => {
    void refreshPeers();
    // Agent-link health is only available through a list call that probes peers.
    const peerPoll = setInterval(() => { void refreshPeers(); }, PEER_LINK_REFRESH_MS);
    try { await open(); }
    finally { clearInterval(peerPoll); opening = undefined; }
  })();
}

const required = (message: string) => (value: string) => value.trim() ? undefined : message;

async function askAddress(value?: string): Promise<string | undefined> {
  return (await nativeUi.showInputBox({
    title: "Machine address", value: value ?? "", placeHolder: "https://machine.example.net", ignoreFocusOut: true,
    validateInput: input => {
      const url = URL.canParse(input.trim()) ? new URL(input.trim()) : undefined;
      return url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
        ? undefined : "Enter an HTTP or HTTPS address.";
    },
  }))?.trim();
}

async function askCode(): Promise<string | undefined> {
  return (await nativeUi.showInputBox({
    title: "Pairing code", prompt: "Connections → Create link, or t3 pair", password: true, ignoreFocusOut: true,
    validateInput: required("Enter a pairing code."),
  }))?.trim();
}

async function askAccess(): Promise<AuthMcpClientAccess | undefined> {
  const levels = Object.entries(peerAccessLabels) as [AuthMcpClientAccess, string][];
  levels.sort(([left], [right]) => Number(right === "approval-required") - Number(left === "approval-required"));
  return (await nativeUi.showQuickPick(levels.map(([access, label]) => ({ label, access })), {
    title: "Agent access", ignoreFocusOut: true,
  }))?.access;
}
