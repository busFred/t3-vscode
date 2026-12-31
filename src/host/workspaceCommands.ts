import * as vscode from "vscode";
import { homedir } from "node:os";
import * as nativeUi from "./nativeUi.js";
import { missingCopies, type CopySource } from "../shared/workspaceCopies.js";
import type { ProjectRow } from "../shared/workspaceProjects.js";
import { coalescedRun } from "./coalescedRun.js";
import { CloneFailure, type CloneAttempt } from "./localClone.js";
import type { HostState } from "./hostState.js";
import { EmptyWorkspace } from "./workspaceStore.js";
import { writeWorkspaceFile, workspaceIdOf, type WorkspaceFolder } from "./workspaceFile.js";

type Host = Pick<HostState, "workspaces" | "workspacesReady" | "localCloneDestination" | "cloneHere" | "onDidChangeState">;
type Open = "ask" | "open" | "openNew";
const home = (path: string) => path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path;
const plural = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

/** One native step: a list that closes with OK, Back or Escape. */
function pickMany<T extends vscode.QuickPickItem>(options: { readonly title: string; readonly placeholder: string; readonly items: ReadonlyArray<T>; readonly back?: boolean; readonly step?: number; readonly totalSteps?: number; readonly button?: (item: T, chosen: ReadonlyArray<T>) => void }): Promise<ReadonlyArray<T> | "back" | "button" | undefined> {
  return new Promise((resolve) => {
    const picker = vscode.window.createQuickPick<T>();
    let result: ReadonlyArray<T> | "back" | "button" | undefined;
    const shown = options.items.map(nativeUi.maskPick), original = (items: ReadonlyArray<T>) => items.flatMap((item) => options.items[shown.indexOf(item)] ?? []);
    picker.title = nativeUi.mask(options.title); picker.placeholder = nativeUi.mask(options.placeholder);
    picker.canSelectMany = true; picker.ignoreFocusOut = true; picker.matchOnDescription = true;
    picker.step = options.step; picker.totalSteps = options.totalSteps;
    if (options.back) picker.buttons = [vscode.QuickInputButtons.Back];
    picker.items = shown; picker.selectedItems = shown.filter((item) => item.picked);
    picker.onDidAccept(() => { result = original(picker.selectedItems); picker.hide(); });
    picker.onDidTriggerButton(() => { result = "back"; picker.hide(); });
    picker.onDidTriggerItemButton(({ item }) => { options.button?.(options.items[shown.indexOf(item)]!, original(picker.selectedItems)); result = "button"; picker.hide(); });
    picker.onDidHide(() => { picker.dispose(); resolve(result); });
    picker.show();
  });
}
function askName(title: string, value: string, placeholder: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const input = vscode.window.createInputBox();
    let result: string | undefined;
    input.title = title; input.step = 1; input.totalSteps = 2; input.value = value; input.placeholder = placeholder;
    input.prompt = "Press Enter to go on to the projects"; input.ignoreFocusOut = true;
    input.onDidChangeValue((text) => { input.validationMessage = text.trim().length > 200 ? "Use at most 200 characters." : undefined; });
    input.onDidAccept(() => { if (input.value.trim().length > 200) return; result = input.value.trim(); input.hide(); });
    input.onDidHide(() => { input.dispose(); resolve(result); });
    input.show();
  });
}

/** Workspaces of T3 Code in VS Code: their file, and the native steps to open, edit and delete them. */
export function createWorkspaceCommands(host: Host, storage: vscode.Uri) {
  const root = vscode.Uri.joinPath(storage, "workspaces").fsPath;
  const openId = () => workspaceIdOf(root, vscode.workspace.workspaceFile?.fsPath);
  const placesOf = (id: string) => { const places = host.workspaces.places(id); if (!places) throw new Error("This workspace is gone. It may have been deleted in T3 Code."); return places; };

  /** Copies the ticked projects one after the other. Null when the person stops. */
  const copy = async (sources: ReadonlyArray<CopySource & { readonly destination: string }>): Promise<WorkspaceFolder[] | null> => {
    const folders: WorkspaceFolder[] = [];
    for (const source of sources) {
      for (let retry: CloneAttempt | undefined, done = false; !done;) {
        try {
          const { folder } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: nativeUi.mask(`Copying ${source.name}`), cancellable: true }, (progress, token) => {
            const stop = new AbortController(); token.onCancellationRequested(() => stop.abort());
            let last = 0;
            return host.cloneHere({ title: source.name, url: source.url, destination: source.destination }, ({ stage, percent }) => {
              const step = percent === null ? 0 : Math.max(0, percent - last); last += step;
              progress.report({ message: percent === null ? stage : `${stage} ${Math.round(percent)}%`, ...(step ? { increment: step } : {}) });
            }, stop.signal, retry);
          });
          folders.push({ name: source.name, folder }); done = true;
        } catch (cause) {
          const failed = cause instanceof CloneFailure ? cause : undefined;
          const choice = await nativeUi.showWarningMessage(`Could not copy “${source.name}” to this computer.`, { modal: true, detail: cause instanceof Error ? cause.message : String(cause) }, "Retry", "Skip");
          if (choice === "Retry") { retry = failed?.attempt; continue; }
          // Its project stays, whatever became of it: T3 Code can be copying there again.
          if (choice !== "Skip") return null;
          done = true;
        }
      }
    }
    return folders;
  };
  /** Asks which missing projects to copy. Nothing is copied without a tick and OK. */
  const fillIn = async (places: ReturnType<typeof placesOf>): Promise<WorkspaceFolder[] | null> => {
    const missing = places.absent.length + places.away.length, { sources, without } = missingCopies(places.absent, places.away);
    if (!missing) return [];
    const total = places.present.length + missing;
    if (!sources.length) return [];
    const change: vscode.QuickInputButton = { iconPath: new vscode.ThemeIcon("folder-opened"), tooltip: "Change folder…" };
    let rows = sources.map((source) => ({ ...source, destination: host.localCloneDestination(source.url), ticked: true }));
    for (;;) {
      type Item = vscode.QuickPickItem & { readonly at?: number };
      const items: Item[] = [...rows.map((row, at): Item => ({ label: row.name, description: `from ${row.from} to ${home(row.destination)}`, picked: row.ticked, buttons: [change], at })),
        ...without.map(({ name, reason }): Item => ({ kind: vscode.QuickPickItemKind.Separator, label: `Without ${name}: ${reason}` }))];
      let changing: number | undefined;
      const chosen = await pickMany<Item>({ title: `${places.name}: ${missing} of ${plural(total, "project")} ${missing === 1 ? "is" : "are"} not on this computer`, items,
        placeholder: "Tick what to copy to this computer. Untick a project to open the workspace without it.",
        button: (item, ticked) => { changing = item.at; rows = rows.map((row, at) => ({ ...row, ticked: ticked.some((entry) => entry.at === at) })); } });
      if (chosen === undefined || chosen === "back") return null;
      if (chosen !== "button") return copy(rows.filter((_, at) => chosen.some((item) => item.at === at)));
      const row = rows[changing!]!;
      const destination = await nativeUi.showInputBox({ title: `Folder for ${row.name}`, value: row.destination, ignoreFocusOut: true, validateInput: (value) => value.trim() ? null : "Enter a folder." });
      if (destination) rows = rows.map((entry, at) => at === changing ? { ...entry, destination: destination.trim() } : entry);
    }
  };
  const open = async (id: string, how: Open): Promise<void> => {
    if (openId() === id) { if (await nativeUi.showInformationMessage(`This window shows “${placesOf(id).name}”.`, "Edit") === "Edit") await edit(id); return; }
    const copied = await fillIn(placesOf(id));
    if (!copied) return;
    const places = placesOf(id), known = new Set(places.present.map(({ folder }) => folder)), folders = [...places.present, ...copied.filter(({ folder }) => !known.has(folder))];
    if (!folders.length) throw new Error(`No project of “${places.name}” is on this computer.`);
    let here = how === "open";
    if (how === "ask") {
      const empty = !vscode.workspace.workspaceFolders?.length;
      // The first button is the one Enter takes: a window with something in it is not replaced by accident.
      const buttons = empty ? ["Open", "Open in New Window"] as const : ["Open in New Window", "Open"] as const;
      const choice = await nativeUi.showInformationMessage(`Open the workspace “${places.name}”?`, { modal: true, detail: folders.length === 1 ? "It has one folder on this computer." : `Its ${folders.length} folders open together in one window.` }, ...buttons);
      if (!choice) return;
      here = choice === "Open";
    }
    const { file } = await writeWorkspaceFile(root, { id, name: places.name, folders });
    await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(file), here ? { forceReuseWindow: true } : { forceNewWindow: true });
  };

  const edit = async (id?: string): Promise<void> => {
    const before = id === undefined ? undefined : host.workspaces.view(id);
    if (id !== undefined && !before) throw new Error("This workspace is gone. It may have been deleted in T3 Code.");
    let name = before?.name ?? "";
    for (;;) {
      const typed = await askName(before ? "Edit workspace" : "New workspace", name, "Leave empty to use the names of its projects");
      if (typed === undefined) return;
      name = typed;
      const { rows, away } = before ? host.workspaces.view(id!) ?? before : host.workspaces.all();
      type Item = vscode.QuickPickItem & { readonly row?: ProjectRow; readonly gone?: ReadonlyArray<string> };
      const items: Item[] = [...rows.map((row): Item => ({ label: row.name, picked: row.held, row,
        description: [row.difference, host.workspaces.isHere(row) ? undefined : "not on this computer"].filter(Boolean).join(" · ") })),
        ...away.filter(({ machine }) => !machine).map((project): Item => ({ label: project.name, description: "not found any more", picked: true, gone: project.keys })),
        // Nobody here can say what it is while its machine is away, so it is shown but cannot be taken out.
        ...away.flatMap(({ name, machine }): Item[] => machine ? [{ kind: vscode.QuickPickItemKind.Separator, label: `${name} stays: on ${machine.label}, not connected` }] : [])];
      const chosen = await pickMany<Item>({ title: `${name || (before ? "Edit workspace" : "New workspace")}: projects`, placeholder: "Search projects", items, back: true, step: 2, totalSteps: 2 });
      if (chosen === undefined || chosen === "button") return;
      if (chosen === "back") continue;
      const ticked = new Set(chosen), kept = away.filter((project) => project.machine || items.some((item) => item.gone === project.keys && ticked.has(item)));
      const tickedRows = items.flatMap((item) => item.row && ticked.has(item) ? [item.row] : []), names = [...tickedRows, ...kept].map((project) => project.name);
      const singles = id !== undefined && (host.workspaces.records().find((record) => record.id === id)?.threads.size ?? 0) > 0;
      if (!names.length && !singles) { await nativeUi.showWarningMessage("Tick at least one project."); continue; }
      const title = name || names.join(" + ").slice(0, 200) || before!.name;
      if (id === undefined) await host.workspaces.create(title, tickedRows);
      else {
        // Only a name that was changed here: another window or device may have renamed it meanwhile.
        const renamed = title === before!.name ? undefined : title, now = host.workspaces.view(id)?.name;
        if (renamed !== undefined && now !== undefined && now !== before!.name && now !== renamed
          && await nativeUi.showWarningMessage(`This workspace was renamed to “${now}” meanwhile.`, { modal: true, detail: `Your name for it is “${renamed}”.` }, "Use my name") !== "Use my name") return;
        try {
          await host.workspaces.edit(id, renamed, items.flatMap((item) => item.row ? [{ ...item.row, ticked: ticked.has(item) }] : []), items.flatMap((item) => item.gone && !ticked.has(item) ? item.gone : []));
        } catch (cause) {
          // The list shows what it holds now.
          if (!(cause instanceof EmptyWorkspace)) throw cause;
          await nativeUi.showWarningMessage(cause.message); continue;
        }
      }
      return;
    }
  };
  const remove = async (id: string): Promise<void> => {
    const { name } = placesOf(id);
    if (await nativeUi.showWarningMessage(`Delete the workspace “${name}”?`, { modal: true, detail: "Only the grouping goes, here and in T3 Code. Its projects, sessions and folders stay." }, "Delete") === "Delete") await host.workspaces.delete(id);
  };
  const pick = async (): Promise<void> => {
    const list = host.workspaces.summaries(openId());
    if (!list) throw new Error("Workspaces need Fork Features and a T3 Code that keeps them.");
    if (!list.length) {
      if (await nativeUi.showInformationMessage("There are no workspaces yet. A workspace opens several projects together in one window.", "New Workspace") === "New Workspace") await edit();
      return;
    }
    // A window with one project has no Workspaces tab, so making and editing one start here too.
    const items: Array<vscode.QuickPickItem & { readonly id?: string }> = [...list.map((entry) => ({ label: entry.name, description: entry.here ? "Open here" : entry.missing.length ? `${plural(entry.missing.length, "project")} missing` : "", detail: entry.projects.join(", "), id: entry.id })), { label: "New workspace…" }];
    const choice = await nativeUi.showQuickPick(items, { title: "Open workspace", matchOnDetail: true });
    if (choice) await (choice.id === undefined ? edit() : open(choice.id, "ask"));
  };
  /** The window's own file follows T3 Code while it is open; other windows see to theirs. */
  const follow = coalescedRun(async () => {
    const id = openId();
    if (!id || !host.workspacesReady) return;
    const places = host.workspaces.places(id);
    // Deleted there, or none of it is here for the moment: the window keeps what it shows.
    if (!places?.present.length) return;
    await writeWorkspaceFile(root, { id, name: places.name, folders: places.present });
  });
  let followed: unknown;
  const stop = host.onDidChangeState(() => {
    const id = openId(), summaries = id && host.workspacesReady ? host.workspaces.summaries(id) : undefined;
    if (!summaries || summaries === followed) return;
    followed = summaries;
    void follow().catch((cause: unknown) => nativeUi.showWarningMessage(`Could not update this workspace's folders: ${cause instanceof Error ? cause.message : String(cause)}`));
  });
  return { openId, pick, dispose: stop, act: async (action: string, id?: string): Promise<void> => {
    if (action === "new") return edit();
    if (id === undefined) throw new Error("Choose a workspace.");
    if (action === "ask" || action === "open" || action === "openNew") return open(id, action);
    if (action === "edit") return edit(id);
    if (action === "delete") return remove(id);
    throw new Error("Unknown workspace action.");
  } };
}
