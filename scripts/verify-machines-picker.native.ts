import * as vscode from "vscode";
import { appendFile, readFile, watch, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync } from "node:fs";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type ServerConfig, type ServerProvider } from "@t3tools/contracts/server";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";
import { FakeTransport, credentials, provider, server } from "../src/host/testing/fakeTransport.js";
import { HostState } from "../src/host/hostState.js";
import { BridgeHandler, WebviewRegistry } from "../src/host/bridge.js";
import { T3WebviewProvider } from "../src/host/editorProvider.js";
import { createMachinesPicker } from "../src/host/machinesPicker.js";
import { MachineStatusBar } from "../src/host/machineStatusBar.js";
import { UsageStatusBar } from "../src/host/usageStatusBar.js";
import { PICK_USAGE_PROVIDER, TOGGLE_USAGE_CHOICES } from "../src/shared/usageHover.js";
import type { HostStateSnapshot } from "../src/shared/bridge.js";
import { v2ThreadShell } from "../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";

const scratch = process.env.T3_PICKER_FIXTURE!;
const record = (...values: unknown[]) => appendFile(join(scratch, "actions.jsonl"), JSON.stringify(values) + "\n");

export async function activate(context: vscode.ExtensionContext) {
  const now = Date.now();
  const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
  const account = (name: string, session: number, sessionHours: number, week: number, weekHours: number): ServerProvider => ({
    ...provider, instanceId: ProviderInstanceId.make(name), driver: ProviderDriverKind.make("codex"), displayName: "Codex",
    auth: { status: "authenticated", label: "Pro", email: `${name}@example.test` },
    models: [{ slug: "gpt-6-luna", name: "GPT-6 Luna", isCustom: false, capabilities: null }],
    usageLimits: { checkedAt: at(0), externalUsage: { label: "Manage", url: "https://example.test/usage" }, windows: [
      { id: "five_hour", kind: "session", label: "Session", usedPercent: session, resetsAt: at(sessionHours) },
      { id: "seven_day", kind: "weekly", label: "Week", usedPercent: week, resetsAt: at(weekHours) },
    ] },
  });
  const descriptor = Schema.decodeUnknownSync(PeerLinkSummary);
  const peer = (id: string, label: string, access: string, status: string) => descriptor({
    environmentId: id, label, access, status, urls: [`https://${id}.example.test`],
    linkedAt: DateTime.makeUnsafe(at(-72)), expiresAt: DateTime.makeUnsafe(at(24 * 20)), lastReachedAt: null, lastError: null,
  });
  const config: ServerConfig = {
    providers: [account("personal", 25, 2, 30, 124), account("studio", 65, 3, 60, 150), account("team", 90, 4, 100, -2),
      { ...account("claude", 10, 2, 46, 30), driver: ProviderDriverKind.make("claudeAgent"), displayName: "Claude" }],
    environment: { environmentId: EnvironmentId.make("audit"), label: "Studio workstation", serverVersion: "0.1.16",
      platform: { os: "linux", arch: "x64" }, capabilities: { repositoryIdentity: false, peerLinks: true, environmentName: true } },
    auth: { policy: "loopback-browser", bootstrapMethods: [], sessionMethods: [], sessionCookieName: "fixture" },
    cwd: scratch, keybindingsConfigPath: join(scratch, "keybindings.json"), keybindings: [], issues: [], availableEditors: [],
    observability: { logsDirectoryPath: scratch, localTracingEnabled: false, otlpTracesEnabled: false, otlpMetricsEnabled: false, otlpLogsEnabled: false },
    settings: DEFAULT_SERVER_SETTINGS,
  };
  const client = Object.assign(new FakeTransport(), { configForEnvironment: () => config });
  client.config = config;
  const modelSelection = { instanceId: config.providers[0]!.instanceId, model: "gpt-6-luna" };
  client.shell = { ...client.shell, threads: [
    { ...v2ThreadShell, title: "Refactor the search index", branch: "feature/search", modelSelection, status: "running",
      activityRunStatus: "running", activityRunStartedAt: DateTime.makeUnsafe(at(-0.1)),
      updatedAt: DateTime.makeUnsafe(at(0)), runningSubagentCount: 3 },
    { ...v2ThreadShell, id: ThreadId.make("api"), title: "Review the API handlers", branch: "main", modelSelection, status: "running",
      activityRunStatus: "running", activityRunStartedAt: DateTime.makeUnsafe(at(-0.3)),
      updatedAt: DateTime.makeUnsafe(at(-0.2)), runningSubagentCount: 1 },
    { ...v2ThreadShell, id: ThreadId.make("docs"), title: "Update the setup guide", branch: "main", modelSelection,
      updatedAt: DateTime.makeUnsafe(at(-0.8)), runningSubagentCount: 0 },
  ] };
  let connecting = true;
  /** What the check says about the Render server. */
  let told: object = {};
  client.remoteStatuses = () => [
    { environmentId: "build", label: "Build workstation", httpBaseUrl: "https://build.example.test", enabled: true,
      state: "connected", expiresAt: null, serverVersion: "0.1.16" },
    { environmentId: "render", label: "Render server", httpBaseUrl: "https://render.example.test", enabled: true,
      state: connecting ? "connecting" : "connected", expiresAt: null, serverVersion: "0.1.16", ...told },
  ];
  let links = [peer("build", "Build workstation", "approval-required", "reachable"),
    peer("review", "Review VM", "read-only", "unreachable")];
  client.listPeerLinks = async () => ({ links });
  client.unlinkPeer = async (input) => {
    await record("unlinkPeer", input);
    links = links.filter(link => link.environmentId !== (input as { environmentId: string }).environmentId);
  };
  const host = new HostState({ home: join(scratch, "t3"), credentials, timeFormat: () => "24-hour",
    discover: async () => ({ ok: true, server: { ...server, descriptor: config.environment } }),
  }, client);
  const registry = new WebviewRegistry();
  const bridge = new BridgeHandler(host, registry, async () => {});
  const webview = new T3WebviewProvider(context.extensionUri, registry, bridge, host);
  const saved = new Map<string, unknown>();
  const meters = new UsageStatusBar(() => host.snapshot(), async () => {}, () => false, { get: <T>(key: string) => saved.get(key) as T | undefined, update: async (key, value) => { saved.set(key, value); } });
  const machineBar = new MachineStatusBar({ state: () => host.snapshot(), managed: () => true,
    storage: { get: <T>(key: string, fallback?: T) => (saved.get(key) ?? fallback) as T, update: async (key, value) => { saved.set(key, value); } },
    check: async () => { await record("check"); return "silent" in told ? ["render"] : []; }, open: () => record("openMachines"), signIn: (id) => record("signIn", id),
    setIgnored: (id, ignored) => record("setIgnored", id, ignored) });
  const projectMachines = {
    title: "Dashboard", present: ["build"], clones: [],
    targets: [{ environmentId: "render", label: "Render server", available: true, defaultDestination: "~/code/dashboard" }],
    cloneSource: { title: "Dashboard", sshUrl: "git@example.test:demo/dashboard.git", httpsUrl: "https://example.test/demo/dashboard.git", protocol: "ssh" },
  } satisfies NonNullable<HostStateSnapshot["projectMachines"]>;
  const projectState = (state: HostStateSnapshot) => ({ ...state, projectMachines });
  const show = createMachinesPicker({
    snapshot: () => projectState(host.snapshot()),
    onDidChangeState: listener => host.onDidChangeState(state => listener(projectState(state))),
    refreshPeerLinks: () => host.refreshPeerLinks(),
    linkPeer: value => host.linkPeer(value),
    unlinkPeer: id => host.unlinkPeer(id),
    listCopyableFiles: async () => [{ path: ".env", checked: true }, { path: "scratch.txt", checked: false }],
    cloneToMachine: input => record("cloneToMachine", input),
    machineCloneAction: (id, action) => record("machineCloneAction", id, action),
  }, {
    addMachine: async (input) => { await record("addMachine", input); },
    environmentAction: async (...args) => { await record("environmentAction", ...args); },
  }, context.extensionUri);
  await host.start();
  await host.refreshPeerLinks();
  const off = host.onDidChangeState(state => {
    bridge.pushState();
    void vscode.commands.executeCommand("setContext", "t3-vscode.machinesStatus", state.environments?.indicator);
    meters.update(); machineBar.update();
  });
  const stop = new AbortController();
  const watchChanges = async () => {
    for await (const { filename } of watch(scratch, { signal: stop.signal })) {
      if (filename === "busy" && existsSync(join(scratch, filename))) {
        // As while agents work: many state changes that leave the usage as it is.
        for (let step = 0; step < 40; step++) { meters.update(); machineBar.update(); await delay(50); }
        await writeFile(join(scratch, "calm"), "");
      }
      if (filename === "light") await vscode.workspace.getConfiguration("workbench").update("colorTheme", "Light Modern", vscode.ConfigurationTarget.Global);
      if (filename === "gray") await vscode.workspace.getConfiguration("workbench").update("colorCustomizations", { "statusBar.background": "#dbdbdb", "editorHoverWidget.background": "#e6e6e6", "editorHoverWidget.foreground": "#202020", "editorHoverWidget.border": "#b4b4b4" }, vscode.ConfigurationTarget.Global);
      if (filename === "broadcast") { await vscode.workspace.getConfiguration("t3-vscode").update("broadcastMode", true, vscode.ConfigurationTarget.Global); meters.update(); }
      if (filename === "render.json") {
        // Written in two steps, the file can be empty for a moment.
        try { told = JSON.parse(await readFile(join(scratch, filename), "utf8")) as object; host.remoteEnvironmentsChanged(); } catch { /* the next change has it */ }
      }
      if (filename !== "connect" || !existsSync(join(scratch, filename))) continue;
      connecting = false;
      host.remoteEnvironmentsChanged();
    }
  };
  void watchChanges().catch(cause => { if (!stop.signal.aborted) console.error(cause); });
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("t3.webview", webview),
    ...["t3-vscode.showMachines", "t3-vscode.showMachines.ok", "t3-vscode.showMachines.warn", "t3-vscode.showMachines.error"]
      .map(command => vscode.commands.registerCommand(command, show)),
    vscode.commands.registerCommand(TOGGLE_USAGE_CHOICES, () => meters.toggleChoices()),
    vscode.commands.registerCommand(PICK_USAGE_PROVIDER, (driver?: unknown, account?: unknown) => meters.pickProvider(driver, account)),
    ...["openWebUi", "settings", "reconnect", "showUsage", "configureUsage"]
      .map(command => vscode.commands.registerCommand(`t3-vscode.${command}`, () => {})),
    meters, machineBar, { dispose: off }, { dispose: () => { stop.abort(); void host.dispose(); } },
  );
}

export async function run() {
  await vscode.extensions.getExtension("hungtienhuang.t3-vscode")!.activate();
  await vscode.commands.executeCommand("t3.webview.focus");
  await writeFile(join(scratch, "ready"), "");
  for (let step = 0; step < 1200 && !existsSync(join(scratch, "done")); step++) await delay(100);
}
