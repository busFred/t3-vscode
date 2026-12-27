/** How checks start VS Code and browsers: on a private X display or none, so they never take over the owner's desktop, focus or clipboard. */
import { withMessageBox } from "./messageBox.mjs";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const has = (command) => { try { execFileSync("which", [command], { stdio: "ignore" }); return true; } catch { return false; } };

const isolated = new WeakSet();
let privateDirectory;
/** Stands in for the session's runtime directory, so the desktop's Wayland, sound and D-Bus sockets are not there to be found. */
function runtimeDirectory() {
  if (privateDirectory) return privateDirectory;
  const directory = privateDirectory = mkdtempSync(join(tmpdir(), "t3-display-"));
  // A link opened from a check would otherwise reach the owner's running browser, whatever the display.
  mkdirSync(join(directory, "bin"));
  for (const opener of ["xdg-open", "xdg-email", "gio"]) writeFileSync(join(directory, "bin", opener), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  process.on("exit", () => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

/** Every GUI child, including clipboard helpers, must share the private X display. */
export function isolatedDisplayEnvironment(display, base = process.env) {
  const runtime = runtimeDirectory();
  // Chromium and Electron pick their screen by the session type, and find the desktop's Wayland socket without WAYLAND_DISPLAY.
  const environment = { ...base, DISPLAY: display, XDG_SESSION_TYPE: "x11", XDG_RUNTIME_DIR: runtime,
    // File dialogs and notifications go over the session bus to the desktop.
    DBUS_SESSION_BUS_ADDRESS: "disabled:", PATH: `${join(runtime, "bin")}:${base.PATH ?? ""}` };
  delete environment.WAYLAND_DISPLAY;
  if (display === undefined) delete environment.DISPLAY;
  isolated.add(environment);
  return environment;
}

export const vscodeBinary = process.env.VSCODE_BIN ?? "/usr/share/code/code";
/** The only way a check starts VS Code: on a private display, with a disposable profile, never the owner's keyring. */
export function startVSCode(args, { environment, stdio }) {
  if (!isolated.has(environment)) throw new Error("Start VS Code with an environment from isolatedDisplayEnvironment.");
  for (const flag of ["--user-data-dir=", "--extensions-dir=", "--shared-data-dir="])
    if (!args.some((arg) => arg.startsWith(flag))) throw new Error(`Start VS Code with a disposable ${flag}…`);
  // An invisible display has no keyring daemon, so VS Code blocks on a modal about storing encrypted data before any
  // webview loads, and this extension keeps its credential in SecretStorage. Basic storage keeps it in the profile.
  return spawn(vscodeBinary, ["--no-sandbox", "--disable-gpu", "--password-store=basic", "--skip-welcome", "--skip-release-notes", "--disable-workspace-trust", ...args], { env: environment, stdio });
}

/** The only way a check starts a browser: without any display, or in a window on the private one `environment` names. */
export function launchBrowser({ environment, args = [], executablePath = process.env.CHROMIUM_PATH ?? "/usr/bin/chromium" } = {}) {
  if (environment && !(isolated.has(environment) && environment.DISPLAY)) throw new Error("Open a browser window with an environment from isolatedDisplayEnvironment.");
  return chromium.launch({ executablePath, headless: !environment, args: ["--no-sandbox", ...args], env: environment ?? isolatedDisplayEnvironment(undefined) }).then(withMessageBox);
}

export async function startIsolatedDisplay(requested) {
  if (requested) {
    const numberOf = (display) => /:(\d+)(?:\.\d+)?$/.exec(display ?? "")?.[1];
    if (!/^:\d+(?:\.\d+)?$/.test(requested) || Number(numberOf(requested)) === Number(numberOf(process.env.DISPLAY)))
      throw new Error("T3_VSCODE_TEST_DISPLAY must name a local X display other than the desktop display.");
    return { display: requested, stop() {} };
  }
  const server = "Xvfb";
  if (!has(server)) throw new Error("No invisible X server: install Xvfb, or set T3_VSCODE_TEST_DISPLAY to an existing private X display. Xephyr is not started automatically because it opens a desktop window.");
  let number = 90; while (existsSync(`/tmp/.X11-unix/X${number}`) || existsSync(`/tmp/.X${number}-lock`)) number += 1;
  const display = `:${number}`;
  const child = spawn(server, [display, "-screen", "0", "1600x1000x24", "-nolisten", "tcp"], { stdio: "ignore" });
  let launchError;
  child.on("error", error => { launchError = error; });
  for (let waited = 0; !existsSync(`/tmp/.X11-unix/X${number}`); waited += 100) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw new Error(`${server} exited before starting on ${display}`);
    if (waited > 10_000) { child.kill(); throw new Error(`${server} did not start on ${display}`); }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  console.log(`Isolated display ${display} (${server}; invisible)`);
  return { display, stop() { child.kill(); } };
}
