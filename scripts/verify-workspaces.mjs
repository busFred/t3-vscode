/** Workspaces in real, hidden VS Code: made, filled in, opened here and in a new window, changed while open; VS Code's own menu. */
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { startIsolatedDisplay, isolatedDisplayEnvironment, startVSCode } from "./isolatedDisplay.mjs";

const require = createRequire(import.meta.url), { build } = createRequire(require.resolve("vite"))("esbuild");
const root = resolve(import.meta.dirname, ".."), scratch = await mkdtemp(join(tmpdir(), "t3-vscode-workspaces-")), dir = (name) => join(scratch, name);
const evidence = process.env.T3_VSCODE_UI_EVIDENCE;
for (const directory of ["user/User", "extensions/t3-fixture/dist", "shared", "home", "code/app", "code/docs", "storage", ...(evidence ? [] : [])]) await mkdir(dir(directory), { recursive: true });
const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8")), fixture = "extensions/t3-fixture";
// Installed rather than under development, so it also runs in the windows this check opens.
await writeFile(dir(`${fixture}/package.json`), JSON.stringify({ ...manifest, main: "./fixture.cjs", activationEvents: ["onStartupFinished"] }));
await cp(join(root, "resources"), dir(`${fixture}/resources`), { recursive: true }); await cp(join(root, "dist/webview.js"), dir(`${fixture}/dist/webview.js`));
await writeFile(dir("user/User/settings.json"), JSON.stringify({ "t3-vscode.forkFeatures.enabled": true, "telemetry.telemetryLevel": "off", "update.mode": "none", "workbench.startupEditor": "none", "workbench.colorTheme": "Dark Modern",
  "workbench.secondarySideBar.defaultVisibility": "hidden", "window.dialogStyle": "custom", "window.menuStyle": "custom", "window.titleBarStyle": "custom", "chat.disableAIFeatures": true, "security.workspace.trust.enabled": false }));
await build({ entryPoints: [join(root, "scripts/verify-workspaces.native.ts")], outfile: dir(`${fixture}/fixture.cjs`), bundle: true, platform: "node", format: "cjs", external: ["vscode"], logLevel: "warning" });
const display = await startIsolatedDisplay(process.env.T3_VSCODE_TEST_DISPLAY);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("T3") && !["ELECTRON_RUN_AS_NODE", "VITE_HTTP_URL", "VITE_WS_URL"].includes(key)));
const child = startVSCode(["--remote-debugging-port=0", `--user-data-dir=${dir("user")}`, `--extensions-dir=${dir("extensions")}`, `--shared-data-dir=${dir("shared")}`],
  { environment: isolatedDisplayEnvironment(display.display, { ...env, HOME: dir("home"), XDG_CONFIG_HOME: dir("home/config"), XDG_CACHE_HOME: dir("home/cache"), XDG_DATA_HOME: dir("home/data"), T3CODE_HOME: dir("t3"), T3_WORKSPACES_FIXTURE: scratch }), stdio: ["ignore", "pipe", "pipe"] });
let output = ""; for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => { output += data; });
const exited = new Promise((done) => child.once("exit", done));
const until = async (what, read, timeout = 25_000) => { for (const end = Date.now() + timeout; Date.now() < end && child.exitCode === null; await delay(100)) { const value = await read(); if (value) return value; } throw new Error(`Could not find ${what}`); };
const windows = async () => Promise.all((await readdir(scratch)).filter((name) => name.startsWith("window-")).map(async (name) => ({ name, ...JSON.parse(await readFile(dir(name), "utf8").catch(() => "{}") || "{}") })));
let browser, page;
try {
  browser = await chromium.connectOverCDP(await until("VS Code", () => output.match(/DevTools listening on (ws:\S+)/)?.[1]));
  const pages = () => browser.contexts().flatMap((context) => context.pages()).filter((entry) => entry.url().includes("workbench"));
  page = await until("the workbench", () => pages()[0]); page.setDefaultTimeout(15_000);
  const inSidebar = (target, selector) => until(selector, async () => { for (const frame of target.frames()) { const found = frame.locator(selector); if (await found.first().isVisible().catch(() => false)) return found; } });
  const quick = (target) => { const widget = target.locator(".quick-input-widget").filter({ visible: true }); return { widget, input: widget.locator(".quick-input-box input"), row: (name) => widget.locator(".monaco-list-row").filter({ hasText: name }), title: (text) => widget.locator(".quick-input-title").filter({ hasText: text }).waitFor() }; };
  const dialog = (target) => target.locator(".monaco-dialog-box");

  // No folder open: projects, and a new workspace in two native steps.
  const tabs = await inSidebar(page, ".sidebar-tabs [role=tab]");
  assert.deepEqual((await tabs.allTextContents()).map((text) => text.replace(/[\s\d]+$/, "")), ["Projects", "Workspaces", "Scheduled"]);
  await tabs.nth(1).click(); await (await inSidebar(page, '[aria-label="New workspace"]')).click();
  let step = quick(page); await step.title("New workspace"); await step.input.fill("Release work"); await step.input.press("Enter");
  await step.title("Release work: projects");
  for (const name of ["app", "site"]) await step.row(name).locator(".monaco-checkbox, input[type=checkbox]").first().click();
  assert.match(await step.row("site").innerText(), /not on this computer/);
  await step.widget.getByRole("button", { name: "OK" }).click();
  const entry = await inSidebar(page, "[data-workspace-id]"); await until("the missing project", async () => /1 project missing/.test(await entry.innerText()));

  // VS Code's own menu: on a row the extension's, on nothing none, in a field VS Code's.
  await entry.click({ button: "right" }); await (await inSidebar(page, '[role=menuitem]')).first().waitFor(); await page.keyboard.press("Escape");
  const native = page.locator(".monaco-menu, .context-view .monaco-menu-container").filter({ visible: true });
  await (await inSidebar(page, "#workspaces-manager .tree-list")).click({ button: "right", position: { x: 100, y: 200 } }); await delay(500); assert.equal(await native.count(), 0, "No menu where there is nothing for it");
  await (await inSidebar(page, '[aria-label="Search workspaces"]')).click({ button: "right" }); await native.getByText("Paste").first().waitFor(); await page.keyboard.press("Escape");

  // Opening it: the missing project is offered, copied after OK, then the question, with Open first in an empty window.
  await entry.click(); step = quick(page); await step.title("Release work: 1 of 2 projects is not on this computer");
  assert.match(await step.row("site").innerText(), /from GitHub to .*site/);
  if (evidence) await step.widget.screenshot({ path: join(evidence, "workspace-missing.png") });
  await step.widget.getByRole("button", { name: "OK" }).click();
  await dialog(page).getByText("Open the workspace “Release work”?").waitFor();
  if (evidence) await dialog(page).screenshot({ path: join(evidence, "workspace-open.png") });
  assert.equal(await readFile(dir("log"), "utf8"), "clone site\n");
  await dialog(page).getByRole("button", { name: "Open", exact: true }).click();
  const here = await until("the workspace in this window", async () => (await windows()).find((entry) => entry.folders?.length === 2));
  assert.deepEqual(here.folders, [dir("code/app"), dir("code/site")]); assert.match(here.file, /storage\/workspaces\/[0-9a-f-]+\/Release work\.code-workspace$/);
  assert.equal(pages().length, 1, "It took the empty window");

  // Another device takes docs in while it is open: the folder arrives, the settings a person wrote stay, nothing restarts.
  await until("the first tab named Projects", async () => (await (await inSidebar(pages()[0], ".sidebar-tabs [role=tab]")).allTextContents())[0] === "Projects");
  page = pages()[0]; const file = JSON.parse(await readFile(here.file, "utf8")); await writeFile(here.file, JSON.stringify({ ...file, settings: { "editor.tabSize": 7 }, folders: [...file.folders, { path: dir("home") }] }, null, 2));
  await until("the folder added by hand", async () => (await windows()).find((entry) => entry.folders?.length === 3));
  const starts = await readFile(dir("started"), "utf8"), id = here.file.split("/").at(-2), entries = JSON.parse(await readFile(dir("everywhere.json"), "utf8"));
  const at = new Date().toISOString(); entries[`workspace.${id}.project@item:folder/docs`] = { value: { name: "docs", copies: [{ machine: "audit", label: "Studio", projectId: "docs" }] }, setAt: at }; await writeFile(dir("everywhere.json"), JSON.stringify(entries));
  const grown = await until("the new folder", async () => (await windows()).find((entry) => entry.folders?.length === 4)); assert.deepEqual([...grown.folders].sort(), [dir("code/app"), dir("code/docs"), dir("code/site"), dir("home")].sort());
  assert.equal(JSON.parse(await readFile(here.file, "utf8")).settings["editor.tabSize"], 7); assert.equal(await readFile(dir("started"), "utf8"), starts, "The extension host was not restarted");
  assert.equal(JSON.stringify(entries).includes("tabSize"), false, "Settings stay on this computer");

  // A second one from here: New Window comes first, and this window stays.
  await tabsOf(page, "Workspaces"); await (await inSidebar(page, '[aria-label="New workspace"]')).click(); step = quick(page); await step.input.fill("Docs only"); await step.input.press("Enter"); await step.title("Docs only: projects");
  await step.row("docs").locator(".monaco-checkbox, input[type=checkbox]").first().click(); await step.widget.getByRole("button", { name: "OK" }).click();
  await (await inSidebar(page, '[data-workspace-id][aria-label^="Docs only"]')).click();
  await dialog(page).getByRole("button", { name: "Open in New Window", exact: true }).click();
  await until("a second window", async () => pages().length === 2 && (await windows()).find((entry) => entry.file?.endsWith("Docs only.code-workspace")));
  assert.equal((await windows()).filter((entry) => entry.file === here.file).length >= 1, true);
  // It has one project, so no Workspaces tab; the Command Palette still leads to every workspace, to a new one and to editing its own.
  const single = pages().find((entry) => entry !== page), names = await inSidebar(single, ".sidebar-tabs [role=tab]");
  assert.deepEqual((await names.allTextContents()).map((text) => text.replace(/[\s\d]+$/, "")), ["Sessions", "Worktrees", "Scheduled"]);
  const openWorkspace = async () => { await single.keyboard.press("F1"); const palette = quick(single); await palette.input.fill(">T3 VSCode: Open Workspace"); await palette.row("Open Workspace").first().click(); await quick(single).title("Open workspace"); return quick(single); };
  step = await openWorkspace(); await step.row("Release work").first().waitFor(); await step.row("Docs only").getByText("Open here").waitFor();
  if (evidence) await step.widget.screenshot({ path: join(evidence, "workspace-one-project.png") });
  await step.row("New workspace…").click(); step = quick(single); await step.title("New workspace"); await single.keyboard.press("Escape");
  step = await openWorkspace(); await step.row("Docs only").click(); await single.getByRole("button", { name: "Edit", exact: true }).click(); step = quick(single); await step.title("Edit workspace"); await single.keyboard.press("Escape");
  console.log("PASS: workspaces in real VS Code: made in two steps, a missing project copied after OK, opened here and in a new window, followed while open with settings and hand-added folders kept, and VS Code's own menu only where it does something.");
  async function tabsOf(target, name) { await (await inSidebar(target, `.sidebar-tabs [data-tab=${name.toLowerCase()}]`)).click(); }
} catch (error) {
  console.error(`Isolated VS Code fixture: ${scratch}\n${output.slice(-2500)}`); await page?.screenshot({ path: dir("failure.png") }).catch(() => {}); throw error;
} finally { await browser?.close().catch(() => {}); child.kill("SIGTERM"); await Promise.race([exited, delay(5000, undefined, { ref: false })]); display.stop(); }
