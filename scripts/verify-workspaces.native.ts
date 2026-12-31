import * as vscode from "vscode";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type EverywhereSettings } from "@t3tools/contracts/everywhereSettings";
import { mergeEverywhere } from "@t3tools/shared/everywhereSettings";
import { readFileSync, writeFileSync } from "node:fs";
import { FakeTransport, credentials, provider, server } from "../src/host/testing/fakeTransport.js";
import { HostState } from "../src/host/hostState.js";
import { BridgeHandler, WebviewRegistry } from "../src/host/bridge.js";
import { T3WebviewProvider } from "../src/host/editorProvider.js";
import { createWorkspaceCommands } from "../src/host/workspaceCommands.js";
import { getWorkspaceContext } from "../src/host/workspaceContext.js";
import { v2Project, v2ThreadShell } from "../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";

const scratch = process.env.T3_WORKSPACES_FIXTURE!, shared = join(scratch, "everywhere.json");
const read = (): EverywhereSettings => { try { return JSON.parse(readFileSync(shared, "utf8")); } catch { return {}; } };
const repository = (name: string) => ({ canonicalKey: `github.com/team/${name}`, owner: "team", name, displayName: `team/${name}`, rootPath: `/away/${name}`, locator: { source: "git-remote", remoteName: "origin", remoteUrl: `https://github.com/team/${name}.git` } });
const project = (id: string, fields: object = {}) => ({ ...v2Project, id: ProjectId.make(id), title: id, workspaceRoot: join(scratch, "code", id), ...fields });

/** The real host, bridge, webview and native steps over a fake T3 whose entries every window of the fixture shares. */
export async function activate(context: vscode.ExtensionContext) {
  const client = new FakeTransport(), cloned = () => existsSync(join(scratch, "code", "site")) ? [project("site-here", { title: "site", workspaceRoot: join(scratch, "code", "site"), repositoryIdentity: repository("site") })] : [];
  const config = () => ({ providers: [provider], environment: { environmentId: EnvironmentId.make("audit"), label: "Studio", serverVersion: "0.1.17-rev.7", capabilities: { repositoryIdentity: true, everywhereSettings: true, projectCloneTracking: true } }, settings: { ...DEFAULT_SERVER_SETTINGS, addProjectBaseDirectory: join(scratch, "code"), everywhere: read() } });
  const load = () => { client.config = config() as never; client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, projects: [project("app"), project("docs"), project("site", { workspaceRoot: "/away/site", repositoryIdentity: repository("site") }), ...cloned()] as never,
    threads: ["app", "docs"].map((id) => ({ ...v2ThreadShell, id: ThreadId.make(`t-${id}`), projectId: ProjectId.make(id), title: `Work on ${id}` })) }; };
  load();
  let notify: ((list: never) => void) | undefined;
  Object.assign(client, { projectEnvironment: (id?: string) => id === "site" ? { environmentId: "laptop", label: "Laptop" } : undefined, threadEnvironment: () => undefined, configForEnvironment: () => null,
    remoteStatuses: () => [{ environmentId: "laptop", label: "Laptop", enabled: true, state: "connected", httpBaseUrl: "https://laptop.example.test", expiresAt: null }],
    updateSettings: async (patch: { everywhere: EverywhereSettings }) => { writeFileSync(shared, JSON.stringify(mergeEverywhere(read(), patch.everywhere, Date.now()))); load(); client.onConfig?.(client.config as never); },
    localCalls: () => ({ subscribeProjectClones: async (handler: typeof notify) => { notify = handler; handler!([] as never); return async () => {}; }, cancelProjectClone: async () => ({ applied: true }), retryProjectClone: async () => ({ applied: true }), deleteProject: async () => {},
      startProjectClone: async (input: { projectId: string; destinationPath: string }) => { await mkdir(input.destinationPath, { recursive: true }); await appendFile(join(scratch, "log"), `clone ${basename(input.destinationPath)}\n`); setTimeout(() => { load(); notify?.([{ projectId: input.projectId, phase: "done", startedAt: "2026-12-01T00:00:00Z" }] as never); }, 300); return { projectId: input.projectId, cwd: input.destinationPath }; } }) });
  let workspaces: ReturnType<typeof createWorkspaceCommands> | undefined;
  const host = new HostState({ home: join(scratch, "t3"), credentials, forkFeaturesEnabled: () => true, workspaceRoots: () => getWorkspaceContext().roots, openWorkspaceId: () => workspaces?.openId(),
    rendersTranscript: () => false, discover: async () => ({ ok: true, server: { ...server, descriptor: config().environment as never } }) }, client);
  workspaces = createWorkspaceCommands(host, vscode.Uri.file(join(scratch, "storage")));
  const registry = new WebviewRegistry(), bridge = new BridgeHandler(host, registry, async () => {}, undefined, undefined, { workspaceAction: (action, id) => workspaces!.act(action, id) });
  const view = new T3WebviewProvider(context.extensionUri, registry, bridge, host);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider("t3.webview", view, { webviewOptions: { retainContextWhenHidden: true } }), vscode.commands.registerCommand("t3-vscode.openWorkspace", () => workspaces!.pick()),
    { dispose: host.onDidChangeState(() => bridge.pushState()) }, workspaces, vscode.workspace.onDidChangeWorkspaceFolders(() => host.workspaceChanged()));
  await host.start();
  // Another device changes a workspace now and then.
  let seen = JSON.stringify(read());
  const timer = setInterval(() => { const next = JSON.stringify(read()); if (next !== seen) { seen = next; load(); client.onConfig?.(client.config as never); } }, 200);
  context.subscriptions.push({ dispose: () => { clearInterval(timer); void host.dispose(); } });
  const started = `${process.pid} ${vscode.workspace.workspaceFile?.fsPath ?? "empty"}\n`;
  await appendFile(join(scratch, "started"), started);
  void vscode.commands.executeCommand("setContext", "t3-vscode.keepsWorkspaces", true); void vscode.commands.executeCommand("t3.webview.focus");
  const report = () => writeFile(join(scratch, `window-${process.pid}.json`), JSON.stringify({ file: vscode.workspace.workspaceFile?.fsPath ?? null, folders: vscode.workspace.workspaceFolders?.map((folder) => folder.uri.fsPath) ?? [] }));
  await report(); context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(report));
  await delay(0);
}
