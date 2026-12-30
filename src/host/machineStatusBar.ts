import * as vscode from "vscode";
import { deadlineStore } from "@t3tools/client-runtime/clock";
import * as nativeUi from "./nativeUi.js";
import type { HostStateSnapshot } from "../shared/bridge.js";
import { CHECK_MACHINES, IGNORE_MACHINE, machineStatus, machineStatusHover, machineStatusSummary, machineStatusText, OPEN_MACHINES, SIGN_IN_MACHINE } from "../shared/machineStatus.js";

const SEEN = "machinesLastSeen", SAVE_SEEN_EVERY_MS = 10 * 60_000, CHECK_LIMIT_MS = 15_000;

interface MachineStatusActions {
  readonly state: () => HostStateSnapshot;
  /** Machines are added and removed in T3 Code itself. */
  readonly managed: () => boolean;
  readonly storage: Pick<vscode.Memento, "get" | "update">;
  readonly check: () => Promise<void>;
  readonly open: () => Promise<void>;
  readonly setIgnored: (environmentId: string, ignored: boolean) => Promise<void>;
  readonly signIn: (environmentId: string) => Promise<void>;
}

/** One item in the bar at the bottom: an icon, with words only while a machine needs the user. */
export class MachineStatusBar implements vscode.Disposable {
  private readonly input: MachineStatusActions;
  private item: vscode.StatusBarItem | undefined;
  private shown = "";
  private seen: Record<string, number>;
  private savedAt = 0;
  private readonly up = new Set<string>();
  private nextChange: number | null = null;
  private stopWaiting: (() => void) | undefined;
  private checking = false;
  private readonly disposables: vscode.Disposable[];

  constructor(input: MachineStatusActions) {
    this.input = input;
    this.seen = { ...input.storage.get<Record<string, number>>(SEEN, {}) };
    const command = (id: string, run: (...args: ReadonlyArray<unknown>) => Promise<void>) => vscode.commands.registerCommand(id, async (...args: unknown[]) => {
      try { await run(...args); }
      catch (cause) { void nativeUi.showErrorMessage(cause instanceof Error ? cause.message : String(cause)); }
    });
    this.disposables = [
      vscode.window.onDidChangeActiveColorTheme(() => this.update()),
      command(OPEN_MACHINES, () => input.open()),
      command(CHECK_MACHINES, () => this.check()),
      command(IGNORE_MACHINE, async (id, action) => { if (typeof id === "string") await input.setIgnored(id, action === "ignore"); }),
      command(SIGN_IN_MACHINE, async (id) => { if (typeof id === "string") await input.signIn(id); }),
    ];
  }

  /** Notes when each machine was last there. Saved now and then as well, for the time after a restart. */
  private noteSeen(state: HostStateSnapshot, now: number): void {
    let changed = false;
    for (const { environmentId, status, awaySince } of state.environments?.rows ?? []) {
      if (status === "connected" || status === "expiring") { this.up.add(environmentId); this.seen[environmentId] = now; }
      else if (this.up.delete(environmentId)) { this.seen[environmentId] = awaySince ?? now; changed = true; }
    }
    if (!changed && (now - this.savedAt < SAVE_SEEN_EVERY_MS || !this.up.size)) return;
    this.savedAt = now;
    const known = new Set(state.environments?.rows.map((row) => row.environmentId));
    // Another window may have seen a machine later than this one.
    const saved = this.input.storage.get<Record<string, number>>(SEEN, {});
    this.seen = Object.fromEntries([...known].flatMap((id) => {
      const at = Math.max(this.seen[id] ?? 0, saved[id] ?? 0);
      return at ? [[id, at]] : [];
    }));
    void this.input.storage.update(SEEN, this.seen);
  }

  update(state = this.input.state()): void {
    const now = Date.now();
    this.noteSeen(state, now);
    const status = state.phase === "ready" ? machineStatus(state, this.seen, now) : undefined;
    const next = status?.nextChange ?? null;
    if (next !== this.nextChange) {
      this.stopWaiting?.();
      this.nextChange = next;
      this.stopWaiting = next === null ? undefined : deadlineStore(next).subscribe(() => { this.nextChange = null; this.stopWaiting?.(); this.stopWaiting = undefined; this.update(); });
    }
    if (!status) { this.item?.dispose(); this.item = undefined; this.shown = ""; return; }
    const dark = [vscode.ColorThemeKind.Dark, vscode.ColorThemeKind.HighContrast].includes(vscode.window.activeColorTheme.kind);
    const words = nativeUi.mask(machineStatusText(status));
    const hover = machineStatusHover(status, { dark, managed: this.input.managed(), mask: nativeUi.mask });
    const label = nativeUi.mask(`Machines: ${machineStatusSummary(status)}`);
    // Setting any field, even to the same value, makes VS Code close and reopen an open hover.
    const shown = JSON.stringify([words, hover, label]);
    if (shown === this.shown) return;
    this.shown = shown;
    const first = !this.item;
    // Left of the usage meters, which count down from 100.
    const item = this.item ??= vscode.window.createStatusBarItem("t3-vscode.machines", vscode.StatusBarAlignment.Right, 101);
    item.name = "T3 VSCode · Machines";
    item.text = words ? `$(server) ${words.replaceAll("$(", "$ (")}` : "$(server)";
    const tooltip = new vscode.MarkdownString(hover);
    tooltip.isTrusted = { enabledCommands: [OPEN_MACHINES, CHECK_MACHINES, IGNORE_MACHINE, SIGN_IN_MACHINE] };
    item.tooltip = tooltip;
    item.command = OPEN_MACHINES;
    item.accessibilityInformation = { label };
    if (first) item.show();
  }

  private async check(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "Checking your machines" }, async () => {
        await this.input.check();
        const until = Date.now() + CHECK_LIMIT_MS;
        const trying = () => this.input.state().environments?.rows.some(({ status }) => status === "connecting");
        while (trying() && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 200));
      });
      const state = this.input.state(), rows = state.environments?.rows.filter(({ status }) => status !== "disabled") ?? [];
      const missing = rows.filter(({ status }) => status !== "connected" && status !== "expiring");
      vscode.window.setStatusBarMessage(nativeUi.mask(!missing.length ? `All ${rows.length + 1} machines answered` : missing.length === 1 ? `${missing[0]!.label} did not answer` : `${missing.length} machines did not answer`), 5000);
    } finally { this.checking = false; }
  }

  dispose(): void {
    this.stopWaiting?.();
    this.item?.dispose();
    for (const disposable of this.disposables) disposable.dispose();
  }
}
