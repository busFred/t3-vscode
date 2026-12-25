import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isolatedDisplayEnvironment, launchBrowser, startIsolatedDisplay, startVSCode } from "./isolatedDisplay.mjs";

test("GUI helpers share the private X display without a way back to the desktop", () => {
  const desktop = { DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0", XDG_SESSION_TYPE: "wayland", XDG_RUNTIME_DIR: "/run/user/1000", DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus", PATH: "/usr/bin" };
  const environment = isolatedDisplayEnvironment(":90", desktop), runtime = environment.XDG_RUNTIME_DIR;
  assert.deepEqual(environment, { DISPLAY: ":90", XDG_SESSION_TYPE: "x11", XDG_RUNTIME_DIR: runtime, DBUS_SESSION_BUS_ADDRESS: "disabled:", PATH: `${join(runtime, "bin")}:/usr/bin` });
  assert.deepEqual(readdirSync(runtime), ["bin"], "no Wayland, sound or bus socket");
  assert.equal(execFileSync("sh", ["-c", "command -v xdg-open"], { env: environment, encoding: "utf8" }).trim(), join(runtime, "bin/xdg-open"), "links do not reach the owner's browser");
  assert.equal(desktop.WAYLAND_DISPLAY, "wayland-0", "Do not mutate the parent's environment");
  assert.equal("DISPLAY" in isolatedDisplayEnvironment(undefined, desktop), false, "a headless browser gets no display");
});

test("VS Code and browser windows cannot start on anything but the private display", () => {
  const flags = ["--user-data-dir=/x", "--extensions-dir=/x", "--shared-data-dir=/x"];
  assert.throws(() => startVSCode(flags, { environment: { ...process.env } }), /isolatedDisplayEnvironment/);
  assert.throws(() => startVSCode(flags.slice(1), { environment: isolatedDisplayEnvironment(":90") }), /disposable --user-data-dir/);
  assert.throws(() => launchBrowser({ environment: { ...process.env } }), /isolatedDisplayEnvironment/);
  assert.throws(() => launchBrowser({ environment: isolatedDisplayEnvironment(undefined) }), /isolatedDisplayEnvironment/);
});

test("no script starts VS Code or a browser another way", async () => {
  const own = ["isolatedDisplay.mjs", "isolatedDisplay.test.mjs"];
  for (const file of (await readdir(import.meta.dirname, { recursive: true })).filter((name) => /\.(?:mjs|ts|js|py|sh)$/.test(name) && !own.includes(name)))
    assert.doesNotMatch(await readFile(join(import.meta.dirname, file), "utf8"), /\.launch\(|launchPersistentContext|launchServer|_electron\b|share\/code|VSCODE_BIN|headless: false|spawn\w*\(\s*["'](?:code|chrom|google-chrome|firefox|electron|xdg-open)/, file);
});

test("an explicit display cannot point at the desktop, including screen aliases", async () => {
  const previous = process.env.DISPLAY;
  process.env.DISPLAY = ":0";
  try {
    for (const display of [":0", ":0.0", ":00.1", "localhost:0"])
      await assert.rejects(startIsolatedDisplay(display), /other than the desktop display/);
    const privateDisplay = await startIsolatedDisplay(":90");
    assert.equal(privateDisplay.display, ":90");
    privateDisplay.stop();
    process.env.DISPLAY = "localhost:0.0";
    await assert.rejects(startIsolatedDisplay(":0"), /other than the desktop display/);
  } finally {
    if (previous === undefined) delete process.env.DISPLAY;
    else process.env.DISPLAY = previous;
  }
});
