import { peerLinksDenial, peerReachableUrls } from "../shared/peerLinks.js";
import { mintPeerPairingCode } from "./peerPairingCode.js";
import { bootstrapDpopSession, recordAuth, recordKey } from "./environmentAuth.js";
import { AuthMcpClientAccess } from "@t3tools/contracts/auth";
import { ENVIRONMENT_NAME_MAX_LENGTH } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
/** Commands that pair, enable, disable and remove remote T3 environments. */
import * as vscode from "vscode";
import * as nativeUi from "./nativeUi.js";
import { EnvironmentCatalog, EnvironmentPairingError, pairRemoteEnvironment, type EnvironmentPairingDeps } from "./environmentCatalog.js";
import type { MultiEnvironmentClient } from "./multiEnvironmentClient.js";
import { environmentDisplayStatus } from "../shared/environmentStatus.js";
import { ignoreChange } from "../shared/environmentActions.js";

const stateLabel = { connecting: "Connecting…", connected: "Connected", error: "Reconnecting…", expired: "Expired", disabled: "Disabled" } as const;

export function registerEnvironmentCommands(input: {
  readonly catalog: EnvironmentCatalog; readonly client: MultiEnvironmentClient; readonly localEnvironmentId: () => string | undefined;
  /** Set while T3 Code's own Machines page adds and removes machines: nothing here offers to. */
  readonly managedInT3Code?: () => boolean;
  readonly signIn?: (environmentId: string) => Promise<boolean>;
  readonly linkedMachines?: () => ReadonlyArray<Pick<import("@t3tools/contracts/peerLink").PeerLinkSummary, "environmentId" | "label" | "urls">>;
}): { readonly addMachine: (input: unknown) => Promise<void>; readonly environmentAction: (action: string, environmentId?: string) => Promise<void>; readonly clearRecoveredIgnores: () => void; readonly signInAgain: (environmentId: string) => Promise<void>; readonly disposables: vscode.Disposable[] } {
  const { catalog, client } = input;
  // Machines that renew sessions get one bound to this computer's key; older machines keep 30-day bearer pairings.
  const pairingDeps: Partial<EnvironmentPairingDeps> = { bootstrapDpop: async (request) => bootstrapDpopSession({ ...request, deviceKey: await catalog.deviceKey() }) };
  const managed = () => input.managedInT3Code?.() === true;
  const signIn = async (environmentId: string, label: string) => {
    const signedIn = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Signing in to ${label}…` }, async () => await input.signIn?.(environmentId) === true);
    if (!signedIn) void nativeUi.showErrorMessage(`T3 VSCode: could not sign in to ${label}. Check in T3 Code, under Settings → Machines, that it is on and linked with this computer.`);
  };
  const addEnvironment = async (linked?: { environmentId: string; urls: ReadonlyArray<string> }) => {
    const host = linked?.urls[0];
    let prefilled: string | undefined;
    try { if (host) prefilled = new URL("pair", `${host.replace(/\/$/, "")}/`).href + "#token="; } catch { /* A bad address can still be replaced with a fresh link. */ }
    const link = await nativeUi.showInputBox({
      title: "Add T3 Environment",
      prompt: "Paste a pairing link created with \"Create link\" in T3 Code on the other machine.",
      placeHolder: "https://machine.tailnet.ts.net/pair#token=…", ...(prefilled ? { value: prefilled } : {}), password: true, ignoreFocusOut: true,
    });
    if (!link?.trim()) return;
    try {
      const record = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "Pairing with T3 environment…" },
        () => pairRemoteEnvironment(link.trim(), { deps: pairingDeps, ...(input.localEnvironmentId() ? { localEnvironmentId: input.localEnvironmentId()! } : {}), ...(linked ? { expectedEnvironmentId: linked.environmentId } : {}) }));
      await catalog.upsert(record);
      void nativeUi.showInformationMessage(`T3 VSCode: paired with ${record.label}. Its sessions for this repository appear in Sessions.`);
    } catch (cause) {
      void nativeUi.showErrorMessage(`T3 VSCode: ${cause instanceof EnvironmentPairingError ? cause.message : "Pairing failed. Create a new link and try again."}`);
    }
  };
  const addMachine = async (value: unknown): Promise<void> => {
    const request = value as { address: string; code: string; conversations: boolean; agents: boolean; access: unknown; environmentId?: string };
    if (!request.conversations && !request.agents) throw new Error("Choose a capability.");
    if (request.agents) {
      const denial = peerLinksDenial(client.config);
      if (denial) throw new Error(denial);
    }
    try {
      const access = Schema.decodeUnknownSync(AuthMcpClientAccess)(request.access);
      const address = new URL(request.address);
      if (!["https:", "http:"].includes(address.protocol) || address.username || address.password || address.search || address.hash) throw new Error("Invalid address");
      if (request.conversations) {
        const pairingUrl = new URL("pair", `${address.href.replace(/\/$/, "")}/`);
        pairingUrl.hash = `token=${encodeURIComponent(request.code)}`;
        const record = await pairRemoteEnvironment(pairingUrl.href, { deps: pairingDeps, ...(input.localEnvironmentId() ? { localEnvironmentId: input.localEnvironmentId()! } : {}), ...(request.environmentId ? { expectedEnvironmentId: request.environmentId } : {}) });
        await catalog.upsert(record);
        if (request.agents) {
          // The local T3 server dials this address itself, so loopback or tunnel addresses are not usable for it.
          const urls = peerReachableUrls([...(client.configForEnvironment?.(record.environmentId)?.directEndpoints ?? []).map(endpoint => endpoint.httpBaseUrl), record.httpBaseUrl]);
          if (!urls[0]) throw new Error("No address the local server can reach");
          const pairingCode = await mintPeerPairingCode(record.httpBaseUrl, recordAuth(record, await recordKey(record)), access);
          await client.linkPeer({ url: urls[0], alternateUrls: urls.slice(1), expectedEnvironmentId: record.environmentId, expectedLabel: record.label, pairingCode, access });
        }
      } else await client.linkPeer({ url: address.href, pairingCode: request.code, access });
    } catch { throw new Error("Could not finish adding capabilities. Conversations already added are kept. Check the address and use a fresh code."); }
  };
  const removeEnvironment = async (environmentId: string) => {
    const record = (await catalog.list()).find((entry) => entry.environmentId === environmentId);
    if (!record) return;
    const confirmed = await nativeUi.showWarningMessage(`Remove ${record.label}?`, {
      modal: true, detail: "Its sessions disappear from every VS Code profile on this machine. Revoke the client in T3 Code on that machine to invalidate the pairing there.",
    }, "Remove");
    if (confirmed === "Remove") await catalog.remove(record.environmentId);
  };
  const manageEnvironments = async () => {
    const records = await catalog.list();
    const statuses = new Map(client.remoteStatuses().map((status) => [status.environmentId, status] as const));
    type Item = vscode.QuickPickItem & { readonly environmentId?: string; readonly linked?: { environmentId: string; urls: ReadonlyArray<string> } };
    const items: Item[] = [
      ...records.map((record): Item => {
        const status = statuses.get(record.environmentId);
        return { label: record.label, environmentId: record.environmentId, description: `${new URL(record.httpBaseUrl).host}${record.autoAddedVia ? " · Added automatically" : ""}`,
          detail: record.enabled ? `${stateLabel[status?.state ?? "connecting"]}${status?.error ? ` — ${status.error}` : ""}` : stateLabel.disabled };
      }),
      ...(input.linkedMachines?.() ?? []).filter(link => !records.some(record => record.environmentId === link.environmentId)).map((link): Item => ({
        label: link.label, description: managed() ? "Signed out here — Sign in" : "Linked — Connect", linked: link, detail: link.urls[0] ?? (managed() ? "Linked in T3 Code." : "Pair with a link from this machine."),
      })),
      ...(managed() ? [] : [{ label: "$(add) Add environment…" }]),
    ];
    if (!items.length) { void nativeUi.showInformationMessage("T3 VSCode: no other machines yet. Add them in T3 Code, under Settings → Machines."); return; }
    const picked = await nativeUi.showQuickPick(items, { title: "T3 Environments", placeHolder: records.length ? "Choose an environment" : "No paired environments" });
    if (!picked) return;
    if (picked.linked && managed()) { await signIn(picked.linked.environmentId, picked.label); return; }
    if (!picked.environmentId) { await addEnvironment(picked.linked); return; }
    const record = records.find((entry) => entry.environmentId === picked.environmentId);
    if (!record) return;
    const canSignIn = managed() && input.linkedMachines?.().some(link => link.environmentId === record.environmentId) === true;
    const actions = [...(canSignIn && statuses.get(record.environmentId)?.state === "expired" ? ["Sign in again"] : []), record.enabled ? "Disable" : "Enable", ...(record.enabled ? ["Reconnect"] : []), "Remove"];
    const action = await nativeUi.showQuickPick(actions, { title: record.label });
    if (action === "Enable" || action === "Disable") await catalog.setEnabled(record.environmentId, action === "Enable");
    else if (action === "Sign in again") await signIn(record.environmentId, record.label);
    else if (action === "Reconnect") client.reconnectRemote(record.environmentId);
    else if (action === "Remove") await removeEnvironment(record.environmentId);
  };
  /** The name lives on the machine's server, so every device that connects to it shows the new one. */
  const renameEnvironment = async (environmentId: string | undefined) => {
    const current = client.configForEnvironment(environmentId)?.environment.label ?? "";
    const name = await nativeUi.showInputBox({
      title: `Rename ${current || "machine"}`, value: current, ignoreFocusOut: true,
      prompt: "Every device connected to this machine shows the new name. Leave it empty to use the computer's own name.",
      validateInput: (value) => value.trim().length > ENVIRONMENT_NAME_MAX_LENGTH ? `Use at most ${ENVIRONMENT_NAME_MAX_LENGTH} characters.` : undefined,
    });
    if (name === undefined || name.trim() === current) return;
    await client.renameEnvironment(environmentId, name);
  };
  const environmentAction = async (action: string, environmentId?: string): Promise<void> => {
    if (action === "add" || action === "pairAgain") { await addEnvironment(); return; }
    // The local machine has no catalog entry, so its rename names no environment.
    if (action === "rename") { await renameEnvironment(environmentId); return; }
    if (!environmentId) throw new Error("Choose a machine first.");
    if (action === "enable" || action === "disable") await catalog.setEnabled(environmentId, action === "enable");
    else if (action === "reconnect") client.reconnectRemote(environmentId);
    else if (action === "remove") await removeEnvironment(environmentId);
    else if (action === "ignore" || action === "unignore") {
      const status = client.remoteStatuses().find((entry) => entry.environmentId === environmentId);
      await catalog.setIgnored(environmentId, ignoreChange(action, status ? environmentDisplayStatus(status, Date.now()) : undefined));
    } else throw new Error("Unknown environment action.");
  };
  client.onRemoteLabel = (environmentId, label) => { void catalog.setLabel(environmentId, label).catch(() => undefined); };
  // A machine that revoked this computer is removed from every profile, with a way back.
  client.onRemoteRevoked = (record) => {
    void catalog.removeIfToken(record.environmentId, record.accessToken).then(async (removed) => {
      if (!removed) return; // Already re-paired elsewhere.
      if (managed()) {
        // Removed from T3 Code's list as a whole, or only this VS Code was signed out there.
        const choice = await nativeUi.showInformationMessage(`T3 VSCode: ${record.label} signed VS Code out.`, "Sign in again");
        if (choice) await signIn(record.environmentId, record.label);
        return;
      }
      const choice = await nativeUi.showWarningMessage(`T3 VSCode: ${record.label} revoked this computer's access and was removed.`, "Pair again");
      if (choice === "Pair again") await addEnvironment();
    }).catch(() => undefined);
  };
  /** An ignored outage ends when this window sees its machine come back, so a later failure counts again. */
  const previousStates = new Map<string, string>();
  const clearRecoveredIgnores = () => {
    for (const status of client.remoteStatuses()) {
      // A retry passes through "connecting"; only the last settled state tells whether the machine recovered.
      if (status.state === "connecting") continue;
      const recovered = previousStates.get(status.environmentId) === "error" && status.state === "connected";
      previousStates.set(status.environmentId, status.state);
      if (recovered && status.ignoredStatus === "reconnecting") void catalog.setIgnored(status.environmentId, null).catch(() => undefined);
    }
  };
  /** A sign-in through T3 Code's own link where there is one, else a new pairing link. */
  const signInAgain = async (environmentId: string) => {
    const linked = input.linkedMachines?.().find((link) => link.environmentId === environmentId);
    const label = client.remoteStatuses().find((status) => status.environmentId === environmentId)?.label ?? linked?.label ?? "that machine";
    if (managed() && linked) await signIn(environmentId, label); else await addEnvironment(linked);
  };
  return { addMachine, environmentAction, clearRecoveredIgnores, signInAgain, disposables: [
    vscode.commands.registerCommand("t3-vscode.addEnvironment", () => addEnvironment()),
    vscode.commands.registerCommand("t3-vscode.manageEnvironments", manageEnvironments),
  ] };
}
