/**
 * Start for "T3 Code isn't running". It asks something that already owns T3 Code to start it: the
 * installed background service, or the desktop app through its own link. The extension never runs
 * `t3 serve` itself: that process would end with VS Code, or stay behind with nobody to stop it.
 */
import { runT3Command, type PairingCommandRuntime } from "./pairing.js";

const COMMAND_TIMEOUT_MS = 30_000;
/** Opens the desktop app, or brings it forward. It carries no request. */
export const DESKTOP_APP_LINK = "t3code://app/";
/** The same, at Settings → Machines in versions that know the page; the others only come forward. */
export const MACHINES_APP_LINK = `${DESKTOP_APP_LINK}settings/connections`;

export type StartOutcome = "service" | "app" | "unavailable";

/** Whether the background service can start T3 for `home`. A service of another home never counts. */
async function serviceServes(home: string, runtime?: PairingCommandRuntime): Promise<boolean> {
  try {
    const output = await runT3Command(["service", "status", "--json", "--base-dir", home], COMMAND_TIMEOUT_MS, runtime);
    const status = JSON.parse(output.slice(output.indexOf("{"))) as { installed?: unknown; otherBaseDir?: unknown };
    return status.installed === true && status.otherBaseDir === undefined;
  } catch {
    // No `t3` command, or one too old to say.
    return false;
  }
}

export async function startT3(input: {
  readonly home: string;
  /** Null where a link would open an app on another computer, or one that keeps its state elsewhere. */
  readonly openApp: ((link: string) => PromiseLike<boolean>) | null;
  readonly runtime?: PairingCommandRuntime;
}): Promise<StartOutcome> {
  if (await serviceServes(input.home, input.runtime)) {
    await runT3Command(["service", "start", "--base-dir", input.home], COMMAND_TIMEOUT_MS, input.runtime);
    return "service";
  }
  return input.openApp && await input.openApp(DESKTOP_APP_LINK) ? "app" : "unavailable";
}
