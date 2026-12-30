/** Native Machines, usage and Sessions checks in disposable VS Code storage, with deterministic T3 fixtures. */
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { startIsolatedDisplay, isolatedDisplayEnvironment, startVSCode } from "./isolatedDisplay.mjs";

const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve("vite"))("esbuild");
const root = resolve(import.meta.dirname, "..");
const scratch = await mkdtemp(join(tmpdir(), "t3-vscode-picker-"));
const dir = name => join(scratch, name);
const evidence = process.env.T3_VSCODE_UI_EVIDENCE ?? dir("evidence");
for (const directory of [dir("user/User"), dir("extensions"), dir("shared"), dir("home"), dir("t3"), dir("fixture/dist"), evidence]) {
  await mkdir(directory, { recursive: true });
}
const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
await writeFile(dir("fixture/package.json"), JSON.stringify({ ...manifest, main: "./fixture.cjs" }));
await cp(join(root, "resources"), dir("fixture/resources"), { recursive: true });
await cp(join(root, "dist/webview.js"), dir("fixture/dist/webview.js"));
await writeFile(dir("user/User/settings.json"), JSON.stringify({
  "t3-vscode.t3Home": dir("t3"), "t3-vscode.usage.pinnedProviders": ["codex"], "t3-vscode.refresh.defaultIntervalMinutes": 0,
  "telemetry.telemetryLevel": "off", "update.mode": "none", "workbench.startupEditor": "none", "workbench.hover.delay": 100,
  "workbench.colorTheme": "Dark Modern", "workbench.secondarySideBar.defaultVisibility": "hidden",
  "workbench.experimental.modernUI": false, "window.dialogStyle": "custom", "chat.disableAIFeatures": true,
}));
await build({
  entryPoints: [join(root, "scripts/verify-machines-picker.native.ts")], outfile: dir("fixture/fixture.cjs"),
  bundle: true, platform: "node", format: "cjs", external: ["vscode"], logLevel: "warning",
});
const display = await startIsolatedDisplay(process.env.T3_VSCODE_TEST_DISPLAY);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !key.startsWith("T3") && !["ELECTRON_RUN_AS_NODE", "VITE_HTTP_URL", "VITE_WS_URL"].includes(key)));
const child = startVSCode([
  "--remote-debugging-port=0", `--user-data-dir=${dir("user")}`,
  `--extensions-dir=${dir("extensions")}`, `--shared-data-dir=${dir("shared")}`,
  `--extensionDevelopmentPath=${dir("fixture")}`, `--extensionTestsPath=${dir("fixture/fixture.cjs")}`,
], { environment: isolatedDisplayEnvironment(display.display, {
  ...env, HOME: dir("home"), XDG_CONFIG_HOME: dir("home/config"), XDG_CACHE_HOME: dir("home/cache"),
  XDG_DATA_HOME: dir("home/data"), T3CODE_HOME: dir("t3"), T3_PICKER_FIXTURE: scratch,
}), stdio: ["ignore", "pipe", "pipe"] });
let output = "";
let launchError;
child.on("error", error => { launchError = error; });
for (const stream of [child.stdout, child.stderr]) stream.on("data", data => { output += data.toString(); });
const exited = new Promise(resolveExit => child.once("exit", resolveExit));
const until = async (description, read) => {
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline && child.exitCode === null) {
    if (launchError) throw launchError;
    const value = await read();
    if (value) return value;
    await delay(100);
  }
  throw new Error(`Could not find ${description}`);
};

let browser, page;
try {
  const websocket = await until("VS Code CDP", () => output.match(/DevTools listening on (ws:\S+)/)?.[1]);
  browser = await chromium.connectOverCDP(websocket);
  page = await until("VS Code workbench", () => browser.contexts().flatMap(context => context.pages()).find(p => p.url().includes("workbench")));
  page.setDefaultTimeout(25_000);
  await until("extension test activation", () => stat(dir("ready")).catch(() => undefined));
  await page.bringToFront();
  const sessions = await until("Sessions webview", async () => {
    for (const frame of page.frames()) {
      const list = frame.locator(".session-list");
      if (await list.isVisible().catch(() => false)) return list;
    }
  });
  const searchSession = sessions.getByRole("button", { name: "Refactor the search index", exact: true });
  const apiSession = sessions.getByRole("button", { name: "Review the API handlers", exact: true });
  const docsSession = sessions.getByRole("button", { name: "Update the setup guide", exact: true });
  await searchSession.locator('.thread-subagents[title="3 subagents running"]').waitFor();
  await apiSession.locator('.thread-subagents[title="1 subagent running"]').waitFor();
  await docsSession.locator(".provider-icon").waitFor();
  assert.equal(await searchSession.locator(".thread-subagents + .provider-icon").count(), 1);
  assert.equal(await docsSession.locator(".thread-subagents, .thread-meta > .lucide-message-square").count(), 0);
  const sidebar = await page.locator(".part.sidebar").boundingBox();
  const lastSession = await docsSession.boundingBox();
  assert.ok(sidebar && lastSession);
  await page.screenshot({ path: join(evidence, "08-session-rows.png"), animations: "disabled", clip: {
    x: sidebar.x, y: sidebar.y, width: sidebar.width, height: Math.ceil(lastSession.y + lastSession.height - sidebar.y + 4),
  } });
  const widget = page.locator(".quick-input-widget").filter({ visible: true });
  const input = widget.locator(".quick-input-box input");
  const title = text => widget.locator(".quick-input-title").getByText(text, { exact: true });
  const row = name => widget.locator(".monaco-list-row").filter({ has: widget.page().getByText(name, { exact: true }) });
  const select = async name => { await input.fill(name); await row(name).waitFor(); await input.press("Enter"); };
  const seen = async (name) => {
    const lines = (await readFile(dir("actions.jsonl"), "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    return lines.map(line => JSON.parse(line)).find(call => call[0] === name);
  };
  const launch = page.getByRole("button", { name: "Machines: Disconnected", exact: true });
  await launch.click();
  await title("Machines").waitFor();
  const buildMachine = row("Build workstation"), render = row("Render server"), review = row("Review VM");
  await row("Studio workstation").getByText("This computer", { exact: true }).waitFor();
  await buildMachine.getByText("Conversations · Agents: Supervised", { exact: true }).waitFor();
  await review.getByText("Agents: Read only", { exact: true }).waitFor();
  const status = r => r.locator(".quick-input-list-icon").evaluate(icon => getComputedStyle(icon).backgroundImage);
  assert.match(await status(buildMachine), /machines-ok-dark\.svg/);
  assert.match(await status(render), /machines-warn-dark\.svg/);
  assert.match(await status(review), /machines-error-dark\.svg/);
  await row("Add machine…").waitFor();
  await input.press("ArrowDown");
  await buildMachine.getByRole("button", { name: "Rename", exact: true }).waitFor();
  await widget.screenshot({ path: join(evidence, "05-machines-picker.png"), animations: "disabled" });

  await input.fill("Render");
  await render.waitFor();
  await render.getByText("Connecting", { exact: true }).waitFor();
  await writeFile(dir("connect"), "");
  await render.getByRole("button", { name: "Reconnect", exact: true }).waitFor();
  assert.match(await status(render), /machines-ok-dark\.svg/);
  assert.equal(await input.inputValue(), "Render", "Live updates preserve the filter");
  await select("Render server");
  await title("Render server").waitFor();
  await row("Enable agent access").waitFor();
  await widget.screenshot({ path: join(evidence, "06-machine-actions.png"), animations: "disabled" });
  await select("Add this project…");
  await title("Destination folder").waitFor();
  assert.equal(await input.inputValue(), "~/code/dashboard");
  await input.press("Enter");
  await select("HTTPS");
  await title("Copy ignored files").waitFor();
  await input.press("Enter");
  assert.deepEqual(await until("clone action", () => seen("cloneToMachine")), ["cloneToMachine", {
    environmentId: "render", destinationPath: "~/code/dashboard", protocol: "https", files: [".env"],
  }]);
  await title("Render server").waitFor();
  await widget.getByRole("button", { name: /Back/ }).click();
  await title("Machines").waitFor();

  await input.fill("Build workstation");
  await buildMachine.getByRole("button", { name: "Rename", exact: true }).click();
  assert.deepEqual(await until("rename action", () => seen("environmentAction")), ["environmentAction", "rename", "build"]);
  await title("Machines").waitFor();
  await input.fill("Build workstation");
  await buildMachine.getByRole("button", { name: "Remove…", exact: true }).click();
  await row("Remove from VS Code").waitFor();
  await row("Remove agent access").waitFor();
  await input.press("Escape");
  await title("Machines").waitFor();

  await select("Add machine…");
  await title("Machine address").waitFor();
  await input.fill("https://fixture.example.test");
  await input.press("Enter");
  await select("Conversations and agents");
  await select("Supervised");
  await title("Pairing code").waitFor();
  assert.equal(await input.getAttribute("type"), "password");
  await input.fill("fixture-code");
  await input.press("Enter");
  assert.deepEqual(await until("pairing action", () => seen("addMachine")), ["addMachine", {
    address: "https://fixture.example.test", code: "fixture-code", conversations: true, agents: true, access: "approval-required",
  }]);
  await title("Machines").waitFor();
  await input.press("Escape");
  await widget.waitFor({ state: "hidden" });

  const meter = page.locator(".statusbar-item").filter({ hasText: /W \d+%/ });
  await meter.hover();
  const hover = page.locator(".monaco-hover").filter({ hasText: "Week · 55% left" });
  const week = hover.locator("p").filter({ has: page.locator("strong").getByText("Week", { exact: true }) });
  await week.waitFor();
  assert.match(await week.innerText(), /^Week · 55% left\s+Resets [^@]*$/, "The hover names no account");
  assert.deepEqual(await hover.locator("p > img").evaluateAll(images => images.map(bar => [bar.alt, bar.naturalWidth, bar.getBoundingClientRect().height > 0])), [
    ["Session left, 75%, 35%, 10%", 300, true], ["Week left, 70%, 40%, waiting", 300, true],
  ]);
  await hover.getByRole("link", { name: "Manage", exact: true }).waitFor();
  await hover.screenshot({ path: join(evidence, "07-usage-hover.png"), animations: "disabled" });
  const moves = [];
  const closeHover = async (text) => {
    // VS Code draws an open hover anew when its text changes; when the mouse leaves just then, it closes on the next movement.
    await until("the hover to close", async () => {
      await page.mouse.move(400, 300);
      await delay(400);
      if (!await page.locator(".monaco-hover").isVisible()) return true;
      moves.push(text);
      const box = await page.locator(".monaco-hover").boundingBox();
      if (box) await page.mouse.move(box.x + 20, box.y + 12, { steps: 3 });
    });
  };
  // A screenshot counts as the mouse leaving, so each one is followed by pointing at the meter again.
  const onHover = async (text) => {
    await closeHover(text);
    await meter.hover();
    const shown = page.locator(".monaco-hover").filter({ hasText: text });
    await shown.waitFor();
    const box = await shown.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40, { steps: 4 });
    return shown;
  };
  await onHover("Week · 55% left");
  // Nothing changed for the user, so the open hover must be the very same element afterwards.
  await hover.evaluate(element => { element.dataset.kept = "yes"; });
  await writeFile(dir("busy"), "");
  await until("the busy phase to end", () => stat(dir("calm")).catch(() => undefined));
  await delay(200);
  assert.deepEqual(await page.locator(".monaco-hover").evaluateAll(all => all.map(element => element.dataset.kept)), ["yes"], "State changes without new usage must not redraw the hover");
  const listed = page.locator(".monaco-hover").getByRole("link", { name: /Claude · 1 account/ });
  await hover.getByRole("link", { name: /Codex · 3 accounts/ }).first().click();
  await listed.waitFor();
  const rows = await page.locator(".monaco-hover a img").evaluateAll(images => images.map(image => { const { x, y, width, height } = image.getBoundingClientRect(); return { name: image.alt, x, y, width, height }; }));
  assert.deepEqual(rows.map(row => row.name), ["Codex · 3 accounts", "Codex · 3 accounts", "personal@example.test", "studio@example.test", "team@example.test", "Claude · 1 account", "Automatic, chosen"]);
  for (const [index, row] of rows.entries()) if (index) {
    assert.equal(row.x, rows[0].x); assert.ok(Math.abs(row.y - rows[index - 1].y - rows[index - 1].height) < 1, "The rows stand below each other without a gap");
  }
  await page.locator(".monaco-hover").screenshot({ path: join(evidence, "08-usage-hover-list.png"), animations: "disabled" });
  await onHover("Week · 55% left");
  await listed.waitFor();
  await listed.click();
  await page.locator(".statusbar-item").filter({ hasText: "W 54%" }).waitFor();
  const other = page.locator(".monaco-hover").filter({ hasText: "Week · 54% left" });
  await other.waitFor();
  assert.equal(await page.locator(".monaco-hover").getByRole("link", { name: "Automatic" }).count(), 0, "Choosing closes the list");
  const box = await other.boundingBox();
  await page.mouse.move(box.x + 100, box.y + 60, { steps: 5 });
  await onHover("Week · 54% left");
  await other.screenshot({ path: join(evidence, "09-usage-hover-claude.png"), animations: "disabled" });

  // The machines' item: a bare icon while all is well, words and a first block for the machine that needs the user.
  const machines = page.locator('.statusbar-item[id="hungtienhuang.t3-vscode.t3-vscode.machines"]');
  const words = async () => (await machines.innerText()).trim();
  const machineHover = async (text) => {
    await closeHover(text);
    await machines.hover();
    const shown = page.locator(".monaco-hover").filter({ hasText: text });
    await shown.waitFor();
    return shown;
  };
  const click = async (text, name) => { await (await machineHover(text)).getByRole("link", { name, exact: true }).click(); };
  const lines = async box => (await box.innerText()).split("\n").map(line => line.trim()).filter(Boolean);
  const shoot = async (box, name) => {
    const top = await box.boundingBox(), bar = await page.locator(".part.statusbar").boundingBox();
    const x = Math.max(0, top.x - 40), y = top.y - 16;
    await page.screenshot({ path: join(evidence, name), animations: "disabled", clip: { x, y, width: bar.x + bar.width - x, height: bar.y + bar.height - y } });
  };
  const tell = value => writeFile(dir("render.json"), JSON.stringify(value));
  assert.ok((await machines.boundingBox()).x < (await meter.boundingBox()).x, "Machines stand left of the usage");
  assert.equal(await words(), "");
  const fine = await machineHover("All 3 machines are connected");
  assert.deepEqual(await lines(fine), ["All 3 machines are connected", "Studio workstation", "Build workstation", "Render server", "Machines in T3 Code · Check now"]);
  await shoot(fine, "10-machines-fine.png");
  await (await machineHover("All 3 machines")).evaluate(element => { element.dataset.kept = "machines"; });
  await rm(dir("calm")); await rm(dir("busy")); await writeFile(dir("busy"), "");
  await until("the second busy phase to end", () => stat(dir("calm")).catch(() => undefined));
  assert.equal(await page.locator('.monaco-hover[data-kept="machines"]').count(), 1, "State changes without a new machine state must not redraw the window");

  await tell({ state: "error", error: "No route to host", awaySince: Date.now() - 20_000 });
  await delay(1000);
  assert.equal(await words(), "", "A short break does not show");
  await machines.getByText("Render server away").waitFor();
  const gone = await machineHover("Render server is away");
  assert.match((await lines(gone))[1], /^Last seen \d{4}-\d\d-\d\d \d\d:\d\d$/);
  await shoot(gone, "11-machines-away.png");
  await click("Render server is away", "Ignore until it is back");
  assert.deepEqual(await until("ignoring", () => seen("setIgnored")), ["setIgnored", "render", true]);
  await tell({ state: "error", awaySince: Date.now() - 60_000, ignoredStatus: "reconnecting" });
  await until("a bare icon again", async () => await words() === "");
  await shoot(await machineHover("2 of 3 machines are connected"), "12-machines-ignored.png");

  await writeFile(dir("light"), "");
  await page.locator(".monaco-workbench.vs").waitFor();
  await tell({ serverVersion: "0.1.15" });
  await machines.getByText("Render server: update").waitFor();
  const old = await machineHover("Render server needs an update");
  assert.equal((await lines(old))[1], "It has 0.1.15, the others have 0.1.16");
  await shoot(old, "13-machines-update-light.png");
  await click("Render server needs an update", "Update it in T3 Code");
  await until("T3 Code's page", () => seen("openMachines"));
  await click("Render server needs an update", "Check now");
  await until("a check", () => seen("check"));
  await page.locator(".statusbar-item").getByText("All 3 machines answered").waitFor();
  await tell({ silent: true });
  await until("all machines connected", async () => await words() === "");
  await click("All 3 machines are connected", "Check now");
  await page.locator(".statusbar-item").getByText("Render server did not answer").waitFor();
  await tell({ state: "expired", error: "This pairing expired." });
  await machines.getByText("Render server: sign in").waitFor();
  await shoot(await machineHover("Render server needs a new sign-in"), "14-machines-signed-out-light.png");
  await click("Render server needs a new sign-in", "Sign in again");
  assert.deepEqual(await until("signing in", () => seen("signIn")), ["signIn", "render"]);

  // The single accounts of a provider, in the gray theme and in broadcast mode.
  await writeFile(dir("gray"), "");
  const names = () => page.locator(".monaco-hover a img").evaluateAll(images => images.map(image => image.alt));
  /** Opens the list by its heading, which names what is shown. */
  const openList = async (text) => { const shown = await onHover(text); await shown.locator("a img").first().click(); await page.locator(".monaco-hover").getByRole("link", { name: "Automatic" }).waitFor(); return page.locator(".monaco-hover"); };
  const pick = async (text, name) => { await (await openList(text)).getByRole("link", { name }).last().click(); };
  await pick("Week · 54% left", "studio@example.test");
  await page.locator(".statusbar-item").filter({ hasText: "S 35% · W 40%" }).waitFor();
  const one = await onHover("Week · 40% left");
  assert.deepEqual(await names(), ["studio@example.test"]); await one.getByText("Codex · Pro", { exact: true }).waitFor();
  await one.screenshot({ path: join(evidence, "15-usage-account-gray.png"), animations: "disabled" });
  const all = await openList("Week · 40% left");
  assert.deepEqual((await names()).filter(name => name.endsWith(", chosen")), ["studio@example.test, chosen"]);
  await all.screenshot({ path: join(evidence, "16-usage-accounts-gray.png"), animations: "disabled" });
  await writeFile(dir("broadcast"), "");
  await until("masked accounts", async () => { await onHover("Week · 40% left"); return (await names())[0]?.startsWith("•••••"); });
  const masked = await onHover("Week · 40% left");
  assert.doesNotMatch(await masked.innerHTML(), /(@|%40)example/);
  await masked.screenshot({ path: join(evidence, "17-usage-accounts-broadcast.png"), animations: "disabled" });
  if (moves.length) console.log(`Closed by a second movement: ${moves.join(", ")}`);
  console.log(`PASS: native Machines picker, the machines' item in the bar at the bottom, live status, keyboard selection, Back, item actions, masked pairing, and a usage hover that stays still and switches providers. Evidence: ${evidence}`);
} catch (error) {
  console.error(`Isolated VS Code fixture: ${scratch}\n${output.slice(-5000)}`);
  await page?.screenshot({ path: dir("failure.png") }).catch(() => {});
  throw error;
} finally {
  await writeFile(dir("done"), "");
  await browser?.close();
  const code = await Promise.race([exited, delay(6000, undefined, { ref: false })]);
  if (code == null) child.kill("SIGTERM");
  display.stop();
}
