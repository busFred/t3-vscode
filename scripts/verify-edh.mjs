/** Verify both real VS Code surfaces against an explicitly isolated T3 server. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createWriteStream, watch } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { message } from "./messageBox.mjs";

const flag = process.argv.indexOf("--base-dir");
if (flag < 0 || !process.argv[flag + 1]) throw new Error("Usage: node scripts/verify-edh.mjs --base-dir <isolated-home>");
const home = await realpath(resolve(process.argv[flag + 1]));
const live = await realpath(join(homedir(), ".t3")).catch(() => join(homedir(), ".t3"));
if (home === live || home.startsWith(`${live}/`)) throw new Error("Never run verification against live ~/.t3.");
const setupOnly = process.argv.includes('--setup-only');
const requestsOnly = process.argv.includes('--requests-only');
const referencesOnly = process.argv.includes('--references-only');
const visualsOnly = process.argv.includes('--visuals-only');
const cleanupOnly = process.argv.includes('--cleanup-only');
const editorControlsOnly = process.argv.includes('--editor-controls-only');
const undoOnly = process.argv.includes('--undo-only');
const answersOnly = process.argv.includes('--answers-only');
const t3017Only = process.argv.includes('--t3-017-only');
// An empty window, where No project chats are listed.
const moveOnly = process.argv.includes('--move-only');
const screenshotsOnly = process.argv.includes('--screenshots-only');
const testModel = process.env.T3_VSCODE_TEST_MODEL || 'gpt-6-luna';
if (!setupOnly) {
  const runtime = JSON.parse(await readFile(join(home, "userdata/server-runtime.json"), "utf8"));
  assert.ok(runtime.pid && runtime.origin, "Start an isolated T3 server first.");
  process.kill(runtime.pid, 0);
}
const profile = await mkdtemp(join(tmpdir(), "t3-vscode-edh-"));
const evidence = process.env.T3_VSCODE_UI_EVIDENCE ?? "/tmp/t3-vscode-ui";
await mkdir(evidence, { recursive: true });
await mkdir(join(profile, "User"));
await mkdir(join(home, "workspace"), { recursive: true });
if (process.argv.includes("--deep")) await rm(join(home, "workspace/roundtrip.txt"), { force: true });
// Carry Default preferences into disposable storage; never share its extension catalog.
for (const file of screenshotsOnly || undoOnly || answersOnly || t3017Only || moveOnly ? [] : ["settings.json", "keybindings.json"]) {
  await cp(join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "Code/User", file), join(profile, "User", file)).catch((error) => { if (error.code !== "ENOENT") throw error; });
}
const require = createRequire(import.meta.url);
const jsonc = createRequire(require.resolve("@vscode/vsce"))("jsonc-parser");
const settingsFile = join(profile, "User/settings.json");
let settingsText = await readFile(settingsFile, "utf8").catch(() => "{}");
// `t3-vscode.t3Home` is machine-scoped, so a workspace file cannot set it -- that is deliberate,
// since it decides which server receives this machine's credential. It belongs in this isolated
// profile's user settings, which is still fully contained in the temporary profile directory.
for (const [key, value] of Object.entries({ "t3-vscode.t3Home": home, "update.mode": "none", "extensions.autoCheckUpdates": false, "extensions.autoUpdate": false, "window.zoomLevel": 0, "window.dialogStyle": "custom", "t3-vscode.fontSizeInterface": 16, "t3-vscode.fontSizePrompt": 14, "t3-vscode.fontSizeCode": 13, "security.workspace.trust.enabled": false })) {
  settingsText = jsonc.applyEdits(settingsText, jsonc.modify(settingsText, [key], value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
}
if (visualsOnly) settingsText = jsonc.applyEdits(settingsText, jsonc.modify(settingsText, ['files.simpleDialog.enable'], true, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
await writeFile(settingsFile, settingsText);
await mkdir(join(home, "workspace/.vscode"), { recursive: true });
await writeFile(join(home, "workspace/.vscode/settings.json"), JSON.stringify({
  "workbench.startupEditor": "none", "workbench.colorTheme": "Default Dark Modern",
  "workbench.iconTheme": null,
  "diffEditor.renderSideBySide": true, "diffEditor.useInlineViewWhenSpaceIsLimited": false,
  "chat.disableAIFeatures": true,
  ...(undoOnly || answersOnly || t3017Only ? { "t3-vscode.chatLocation": "editor" } : {}),
  ...(screenshotsOnly ? { "t3-vscode.usage.followActiveConversation": false } : {}),
}));
const portServer = createServer();
await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
const port = portServer.address().port;
await new Promise((resolve) => portServer.close(resolve));
const log = createWriteStream(join(profile, "code.log"));
const baseEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("T3") && !["ELECTRON_RUN_AS_NODE", "VITE_HTTP_URL", "VITE_WS_URL"].includes(key)));
// Never drive the owner's desktop: windows would pop up, their focus breaks the test, and OS-clipboard checks would
// overwrite their clipboard. Use T3_VSCODE_TEST_DISPLAY, else start an invisible Xvfb display.
const { startIsolatedDisplay, isolatedDisplayEnvironment, startVSCode, vscodeBinary } = await import("./isolatedDisplay.mjs");
const isolated = await startIsolatedDisplay(process.env.T3_VSCODE_TEST_DISPLAY);
const environment = isolatedDisplayEnvironment(isolated.display, baseEnvironment);
process.on("exit", () => isolated.stop());
const child = startVSCode(["--new-window", "--profile=Default",
  `--user-data-dir=${profile}`, `--extensions-dir=${profile}/extensions`, `--shared-data-dir=${profile}/shared-data`, `--remote-debugging-port=${port}`,
  `--extensionDevelopmentPath=${fileURLToPath(new URL("..", import.meta.url))}`, ...(moveOnly ? [] : [join(home, "workspace")]),
], { environment, stdio: ["ignore", "pipe", "pipe"] });
child.stdout.pipe(log); child.stderr.pipe(log);
let launchError;
child.on("error", (error) => { launchError = error; });
const origin = `http://127.0.0.1:${port}`;

// Electron exposes webviews as separate iframe CDP targets. Playwright controls
// the workbench; these sessions exercise the actual postMessage app inside it.
class WebviewSession {
  constructor(socket) {
    this.socket = socket; this.nextId = 0; this.pending = new Map(); this.contexts = [];
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === "Runtime.executionContextCreated" && message.params.context.auxData?.isDefault) this.contexts.push(message.params.context.id);
      if (!message.id) return;
      const pending = this.pending.get(message.id); if (!pending) return;
      this.pending.delete(message.id); clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message)); else pending.resolve(message.result);
    };
    socket.onclose = () => {
      for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error("CDP target closed")); }
      this.pending.clear();
    };
  }
  async send(method, params = {}) {
    if (this.socket.readyState !== WebSocket.OPEN) throw new Error("CDP target closed");
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP ${method} timed out`)); }, 160_000);
      this.pending.set(id, { resolve, reject, timer }); this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, contextId = this.contextId) {
    const result = await this.send("Runtime.evaluate", { expression, contextId, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  wait(expression, timeout = 30_000) {
    return this.evaluate(`new Promise((resolve, reject) => {
      let timer, poll; const observer = new MutationObserver(check);
      function check() { if (${expression}) { clearTimeout(timer); clearInterval(poll); observer.disconnect(); resolve(true); } }
      timer = setTimeout(() => { clearInterval(poll); observer.disconnect(); reject(new Error('Webview condition timed out: ' + ${JSON.stringify(expression.slice(0, 200))})); }, ${timeout});
      // Form values and computed theme styles can change without a DOM mutation.
      poll = setInterval(check, 100);
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true }); check();
    })`);
  }
  close() { this.socket.close(); }
}
function preferenceWritten(key, value) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { watcher.close(); reject(new Error(`Native setting ${key} was not saved`)); }, 10_000);
    const watcher = watch(join(profile, "User"), async () => {
      const settings = await readFile(settingsFile, "utf8").then((text) => jsonc.parse(text)).catch(() => null);
      if (settings?.[key] === value) { clearTimeout(timer); watcher.close(); resolve(); }
    });
  });
}
const sessions = [];
async function findWebview(surface) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const targets = await (await fetch(`${origin}/json/list`)).json();
    for (const target of targets.filter((target) => target.url.startsWith("vscode-webview:") && !sessions.some((session) => session.targetId === target.id))) {
      const socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      const session = new WebviewSession(socket); await session.send("Runtime.enable");
      for (const contextId of session.contexts) {
        if (await session.evaluate(`document.body?.dataset.surface === ${JSON.stringify(surface)}`, contextId).catch(() => false)) {
          session.contextId = contextId; session.targetId = target.id; session.surface = surface; sessions.push(session);
          await session.evaluate(`window.__bridgeSeen=[];window.addEventListener('message',event=>window.__bridgeSeen.push({event:event.data?.event,id:event.data?.id,parent:event.source===window.parent,self:event.source===window,origin:event.origin}));`);
          return session;
        }
      }
      session.close();
      // Content frames may still be loading, so an unmatched target is retried.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No ${surface} webview. Inspect ${profile}/logs.`);
}
/** The viewer of VS Code that shows a PDF with these words. */
async function findPdf(words) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    for (const target of (await (await fetch(`${origin}/json/list`)).json()).filter((target) => target.url.startsWith("vscode-webview:"))) {
      const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      const session = new WebviewSession(socket); await session.send("Runtime.enable");
      for (const contextId of session.contexts) if (await session.evaluate(`document.visibilityState === "visible" && !!document.querySelector(".textLayer")?.textContent.includes(${JSON.stringify(words)})`, contextId).catch(() => false)) { session.contextId = contextId; sessions.push(session); return session; }
      session.close();
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No PDF viewer shows "${words}". Inspect ${profile}/logs.`);
}
let browser; let workbench;
async function chooseLiveTestModel(view, favorite = false) {
  await view.evaluate('document.querySelector(\'[aria-label="Choose model"]\').click()');
  await view.wait('document.querySelector(".model-picker")');
  await view.evaluate(`(() => {
    const input = document.querySelector('input[aria-label="Search models"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(testModel)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const selector = `.model-choice[title=${JSON.stringify(testModel)}]:not(:disabled)`;
  await view.wait(`document.querySelector(${JSON.stringify(selector)})`);
  if (favorite) {
    await view.evaluate(`(() => { const button=document.querySelector(${JSON.stringify(selector)}).closest('.model-row').querySelector('.model-favorite');if(button.getAttribute('aria-pressed') !== 'true')button.click(); })()`);
    await view.wait(`document.querySelector(${JSON.stringify(selector)})?.closest('.model-row').querySelector('.model-favorite').getAttribute('aria-pressed') === 'true'`);
  }
  await view.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  await view.wait('!document.querySelector(".model-picker")');
  // Effort lives in the model picker's Reasoning column: reopen it and choose the cheapest level the model offers.
  await view.evaluate(`document.querySelector('.model-trigger').click()`);
  await view.wait('document.querySelector(".model-picker")');
  await view.wait(`document.querySelector(${JSON.stringify(selector)})?.getAttribute('aria-pressed') === 'true'`);
  const low = `[aria-label="Effort level"] .model-choice[data-value="low"]`;
  if (await view.evaluate(`!!document.querySelector(${JSON.stringify(low)})`)) {
    await view.evaluate(`document.querySelector(${JSON.stringify(low)}).click()`);
    await view.wait(`document.querySelector(${JSON.stringify(low)})?.getAttribute('aria-pressed') === 'true' && !document.querySelector(${JSON.stringify(low)}).disabled && document.querySelector('.model-trigger').dataset.effort === 'low'`);
  }
  await view.evaluate(`document.querySelector('.model-trigger').click()`);
  await view.wait('!document.querySelector(".model-picker")');
}
async function forkFeatures(on) {
  const text = await readFile(settingsFile, "utf8");
  await writeFile(settingsFile, jsonc.applyEdits(text, jsonc.modify(text, ["t3-vscode.forkFeatures.enabled"], on, { formattingOptions: { insertSpaces: true, tabSize: 2 } })));
}
async function runCommand(label) {
  await workbench.bringToFront();
  await workbench.keyboard.press('F1');
  await workbench.locator('.quick-input-widget input').filter({ visible: true }).fill(`>${label}`);
  await workbench.locator('.quick-input-list .monaco-list-row').filter({ hasText: label }).first().waitFor();
  await workbench.keyboard.press('Enter');
}
try {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (launchError) throw launchError;
    if (child.exitCode !== null) throw new Error(`VS Code exited; inspect ${profile}/code.log`);
    try { await fetch(`${origin}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 200)); }
  }
  browser = await chromium.connectOverCDP(origin);
  // The debugging port answers before the window is there.
  while (!(workbench = browser.contexts().flatMap((context) => context.pages()).find((page) => page.url().includes("workbench")))) {
    assert.ok(Date.now() < deadline, "VS Code opened no window");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  await workbench.locator('.action-label[aria-label="T3 VSCode"]').first().click();
  const sidebar = await findWebview("sidebar");
  if (setupOnly) {
    await sidebar.wait('document.querySelector(".server-setup")');
    assert.equal(await sidebar.evaluate('document.querySelector(".server-setup h1").textContent'), 'T3 Code isn’t running');
    assert.equal(await sidebar.evaluate('[...document.querySelectorAll(".setup-actions button")].some((button) => button.textContent === "Start T3 Code")'), true);
    assert.equal(await sidebar.evaluate('document.querySelectorAll(".setup-command").length'), 2);
    assert.equal(await sidebar.evaluate('document.querySelectorAll(".setup-service").length'), 0);
    assert.ok((await sidebar.evaluate('document.querySelector(".setup-command code").textContent')).includes(home));
    assert.ok((await sidebar.evaluate('document.querySelector(".server-setup").textContent')).includes('Other machines can be added after connecting'));
    await workbench.screenshot({ path: join(evidence, 'edh-server-setup.png') });
    await sidebar.evaluate(`new Promise((resolve, reject) => {
      const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Retry did not finish')); }, 30_000);
      function receive(event) { if (event.data?.id && event.data.result?.phase === 'no-server') { clearTimeout(timer); window.removeEventListener('message', receive); resolve(true); } }
      window.addEventListener('message', receive);
      [...document.querySelectorAll('.setup-actions button')].find((button) => button.textContent === 'Retry connection').click();
    })`);
    await sidebar.wait('document.querySelector(".server-setup")');
    await sidebar.evaluate(`[...document.querySelectorAll('.setup-actions button')].find((button) => button.textContent === 'Connection settings').click()`);
    await workbench.locator('.settings-editor').waitFor();
    assert.equal(await workbench.getByText('Unable to write to User Settings', { exact: false }).count(), 0);
    console.log('PASS: native onboarding preserves the isolated home, manual startup, Retry and extension Settings');
  } else if (referencesOnly) {
    const { verifyNativeReferences } = await import('./verify-native-references.mjs');
    await verifyNativeReferences({ home, evidence, workbench, sidebar, findWebview, runCommand });
  } else if (requestsOnly) {
    await writeFile(join(home, 'workspace/example.ts'), '', { flag: 'a' }); await forkFeatures(false);
    await sidebar.wait('document.querySelector(".dedicated-sessions:not(.low-rows)")');
    // Remove notifications replayed on startup before generating a fresh request.
    await workbench.keyboard.press('F1');
    await workbench.locator('.quick-input-widget input').filter({ visible: true }).fill('>Notifications: Clear All Notifications');
    await workbench.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'Notifications: Clear All Notifications' }).waitFor();
    await workbench.keyboard.press('Enter');
    const helperCode = `import { HostState } from './src/host/hostState.ts'; import { T3Client } from './src/host/t3Client.ts'; import { configureLiveTestModel } from './scripts/liveTestModel.ts';
      let session = null; const host = new HostState({ home: ${JSON.stringify(home)}, workspaceRoot: () => ${JSON.stringify(join(home, 'workspace'))}, credentials: { get: async () => session, save: async value => { session = value; }, clear: async () => { session = null; } } }, new T3Client());
      try { await host.start(); if (host.snapshot().phase !== 'ready') throw new Error(host.snapshot().notice); for (const thread of host.snapshot().threads.filter(thread => thread.pendingRuntimeRequest)) { await host.selectThread(thread.id); await host.interrupt(thread.id); } await configureLiveTestModel(host); const id = await host.newThread(); await host.threadAction(id, 'rename', 'Notification verification'); await host.setModes(id, { interactionMode: 'plan' });
      await host.sendMessage('This is a UI verification. Use your request_user_input tool to ask exactly one required question: choose A or B, with two options A and B. Wait for my answer. Do not ask in plain text, edit files or perform any other work. After I answer, reply exactly NOTIFICATION-ANSWERED.', id); console.log(id); } finally { await host.dispose(); }`;
    const helper = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', helperCode], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'pipe', 'pipe'] });
    let helperOutput = '', helperError = ''; helper.stdout.on('data', data => { helperOutput += data; }); helper.stderr.on('data', data => { helperError += data; });
    const helperExit = await new Promise((resolve, reject) => { helper.on('error', reject); helper.on('exit', resolve); });
    assert.equal(helperExit, 0, helperError);
    const inputId = helperOutput.trim().split('\n').at(-1); assert.match(inputId, /^[a-z0-9-]+$/);
    await sidebar.wait(`document.querySelector('.thread[data-thread-id="${inputId}"] .thread-input')`, 90_000);
    assert.equal(await sidebar.evaluate(`document.querySelector('.thread[data-thread-id="${inputId}"]').getAttribute('aria-current')`), null, 'Request must notify for an unopened session');
    const notification = workbench.locator('.notification-list-item').filter({ hasText: 'needs your input' }).filter({ visible: true }).last();
    await notification.waitFor(); assert.ok((await notification.textContent()).includes('needs your input'));
    await workbench.screenshot({ path: join(evidence, 'edh-input-notification.png') });
    await sidebar.evaluate(`document.querySelector('.thread[data-thread-id="${inputId}"]').click()`);
    const inputPanel = await findWebview('panel');
    const inputTabs = workbench.locator('.tab');
    await inputTabs.first().waitFor(); assert.equal(await inputTabs.count(), 1);
    await workbench.keyboard.press('Control+p');
    await workbench.locator('.quick-input-widget input').filter({ visible: true }).fill(join(home, 'workspace/example.ts'));
    await workbench.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'example.ts' }).first().waitFor();
    await workbench.keyboard.press('Enter');
    await workbench.locator('.monaco-editor').filter({ visible: true }).first().waitFor();
    assert.equal(await inputTabs.count(), 2);
    await notification.getByRole('button', { name: 'Open session', exact: true }).click();
    await inputPanel.wait('document.querySelector(".chat-heading strong")');
    const title = await inputPanel.evaluate('document.querySelector(".chat-heading strong").textContent');
    await workbench.waitForFunction(title => document.querySelector('.tab[aria-selected="true"]')?.textContent.includes(title), title);
    assert.equal(await inputTabs.count(), 2, 'Notification must reveal the existing tab instead of duplicating it');
    await inputPanel.wait(`document.querySelector('.chat-main')?.dataset.threadId === ${JSON.stringify(inputId)} && document.querySelector('.question-card')`);
    await inputPanel.evaluate(`document.querySelector('.question-card input[type=radio]').click()`);
    await inputPanel.wait('!document.querySelector(".question-card button[type=submit]").disabled');
    await inputPanel.evaluate(`document.querySelector('.question-card button[type=submit]').click()`);
    await sidebar.wait(`!document.querySelector('.thread[data-thread-id="${inputId}"] .thread-input')`);
    await inputPanel.wait(`[...document.querySelectorAll('.assistant-message')].some(node => node.textContent.includes('NOTIFICATION-ANSWERED') && !node.querySelector('.streaming-label'))`, 90_000);
    await workbench.screenshot({ path: join(evidence, 'edh-input-answered.png') });
    console.log('PASS: workspace Input badge and native notification; Open session reveals the existing conversation tab without duplication; answering clears the badge and resumes the provider');

    // Typed answers survive Stop (T3 Code 0.1.10): what was typed into an open question card moves to the composer
    // when Stop cancels the question, as one native edit after the draft, and the earlier typing stays undoable.
    // Only a question the agent waits for: T3 Code 0.1.18 leaves one that does not hold the agent open after Stop.
    // Real clicks and keystrokes only: the carry runs through VS Code's focus and key routing, which harnesses miss.
    const realClick = async (view, selector) => {
      await workbench.bringToFront();
      await view.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest'})`);
      await view.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      const inner = await view.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: innerWidth, h: innerHeight }; })()`);
      const frames = await workbench.locator('iframe.webview').evaluateAll((elements) => elements.filter(element => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden'
          && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
      }).map(element => { const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
      const frame = frames.find((box) => Math.abs(box.width - inner.w) < 2 && Math.abs(box.height - inner.h) < 2); assert.ok(frame, `webview frame for ${selector}`);
      await workbench.mouse.click(frame.x + inner.x, frame.y + inner.y);
    };
    const composer = message;
    const composerValue = () => inputPanel.evaluate(`document.querySelector('${composer}').messageField.value`);
    await realClick(inputPanel, composer);
    await inputPanel.wait(`document.activeElement === document.querySelector('${composer}') && document.hasFocus()`, 10_000);
    await workbench.keyboard.insertText('This is a UI verification. Use the request_user_input tool that blocks until I answer, never an asynchronous or non-blocking one such as ask_user, to ask exactly one question: what is your favourite colour? Give two options, Red and Blue. Wait for my answer and do no other work.');
    await workbench.keyboard.press('Enter');
    await inputPanel.wait('document.querySelector(".question-card textarea")', 120_000);
    const draft = 'Draft before stop.';
    await realClick(inputPanel, composer);
    await inputPanel.wait(`document.activeElement === document.querySelector('${composer}')`, 10_000);
    await workbench.keyboard.type(draft, { delay: 20 });
    await inputPanel.wait(`document.querySelector('${composer}').messageField.value === ${JSON.stringify(draft)}`, 10_000);
    const answer = 'Carried answer text';
    await realClick(inputPanel, '.question-card textarea');
    await inputPanel.wait(`document.activeElement === document.querySelector('.question-card textarea')`, 10_000);
    await workbench.keyboard.type(answer, { delay: 20 });
    await inputPanel.wait(`document.querySelector('.question-card textarea').value === ${JSON.stringify(answer)}`, 10_000);
    // The question's "needs your input" notification covers the composer's corner where Stop sits; a real click
    // would land on the toast, so clear notifications first.
    await workbench.keyboard.press('F1');
    await workbench.locator('.quick-input-widget input').filter({ visible: true }).fill('>Notifications: Clear All Notifications');
    await workbench.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'Notifications: Clear All Notifications' }).waitFor();
    await workbench.keyboard.press('Enter');
    await workbench.locator('.notification-list-item').filter({ visible: true }).first().waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    try { await inputPanel.wait(`document.querySelector('button.stop-button[aria-label="Stop generation"]')`, 30_000); }
    catch { throw new Error(`Stop must be offered while the question is open; send controls: ${await inputPanel.evaluate(`document.querySelector('.composer-send-controls')?.outerHTML.slice(0, 1500)`)}`); }
    await realClick(inputPanel, 'button.stop-button[aria-label="Stop generation"]');
    const carried = `${draft}\n\n${answer}`;
    try { await inputPanel.wait(`!document.querySelector('.question-card') && document.querySelector('${composer}').messageField.value === ${JSON.stringify(carried)}`, 60_000); }
    catch { throw new Error(`Stop must carry the typed answer into the composer; composer ${JSON.stringify(await composerValue())}, card ${await inputPanel.evaluate('!!document.querySelector(".question-card")')}`); }
    await workbench.screenshot({ path: join(evidence, 'edh-answer-carried.png') });
    await realClick(inputPanel, composer);
    await inputPanel.wait(`document.activeElement === document.querySelector('${composer}') && document.hasFocus()`, 10_000);
    await workbench.keyboard.press('Control+z');
    try { await inputPanel.wait(`document.querySelector('${composer}').messageField.value === ${JSON.stringify(draft)}`, 5_000); }
    catch { throw new Error(`One Ctrl+Z must remove only the carried answer; got ${JSON.stringify(await composerValue())}`); }
    await workbench.keyboard.press('Control+Shift+z');
    await inputPanel.wait(`document.querySelector('${composer}').messageField.value === ${JSON.stringify(carried)}`, 5_000);
    await workbench.keyboard.press('Control+z'); await workbench.keyboard.press('Control+y');
    await inputPanel.wait(`document.querySelector('${composer}').messageField.value === ${JSON.stringify(carried)}`, 5_000);
    // Earlier typing is still undoable behind the carried answer.
    await workbench.keyboard.press('Control+z'); await workbench.keyboard.press('Control+z');
    try { await inputPanel.wait(`document.querySelector('${composer}').messageField.value.length < ${draft.length}`, 5_000); }
    catch { throw new Error(`Typing before the carry must stay undoable; got ${JSON.stringify(await composerValue())}`); }
    console.log('PASS: Stop moves an unsent typed question answer into the composer after the draft; one Ctrl+Z removes it, redo restores it, and earlier typing stays undoable');
  } else if (screenshotsOnly) {
    const { captureReadme } = await import('./capture-readme.mjs');
    await captureReadme({ home, workbench, sidebar, findWebview, runCommand });
  } else if (undoOnly) {
    const { verifyNativeUndo } = await import('./verify-native-undo.mjs');
    await verifyNativeUndo({ home, workbench, sidebar, findWebview, findPdf, runCommand, environment, forkFeatures });
    console.log('PASS: Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y undo and redo one step in a new chat panel, a session custom-editor tab and the secondary sidebar');
    // Unlocks `pnpm package` for exactly this source (scripts/nativeUndoGate.mjs).
    const { recordNativeUndoPass } = await import('./nativeUndoGate.mjs');
    await recordNativeUndoPass(fileURLToPath(new URL('..', import.meta.url)), { vscode: vscodeBinary });
  } else if (answersOnly) {
    const { verifyAnswerUndo } = await import('./verify-native-undo.mjs');
    await verifyAnswerUndo({ home, workbench, sidebar, findWebview, runCommand, forkFeatures, chooseLiveTestModel });
    await workbench.screenshot({ path: join(evidence, 'edh-answer-undo.png') });
    console.log('PASS: with Fork Features an answer keeps its own undo and redo over the message and the large window, and the message keeps its own');
  } else if (moveOnly) {
    const { verifyNativeMove } = await import('./verify-native-move.mjs');
    await verifyNativeMove({ home, workbench, sidebar, findWebview, chooseLiveTestModel, expectHidden: process.argv.includes('--expect-hidden'), typeFirst: process.argv.includes('--type-first') });
  } else if (t3017Only) {
    const { verifyNative017 } = await import('./verify-native-017.mjs');
    await verifyNative017({ home, workbench, sidebar, findWebview, runCommand, environment });
  } else if (editorControlsOnly) {
    const { verifyNativeEditorControls } = await import('./verify-native-editor-controls.mjs');
    await verifyNativeEditorControls({ evidence, workbench, sidebar, findWebview, chooseLiveTestModel, runCommand });
    const { verifyEmptyChat } = await import('./verify-rich-chat.mjs');
    await verifyEmptyChat({ workbench, sidebar, findWebview });
  } else if (cleanupOnly) {
    const { verifyEmptyChat } = await import('./verify-rich-chat.mjs');
    await verifyEmptyChat({ workbench, sidebar, findWebview });
  } else if (visualsOnly) {
    const { verifyRichChat } = await import('./verify-rich-chat.mjs');
    await verifyRichChat({ home, evidence, workbench, sidebar, findWebview, chooseLiveTestModel, runCommand, environment, async findVisualFrame() {
      const runtime = JSON.parse(await readFile(join(home, 'userdata/server-runtime.json'), 'utf8'));
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        const targets = await (await fetch(`${origin}/json/list`)).json();
        for (const target of targets.filter(target => target.type === 'iframe' && target.url.startsWith(runtime.origin))) {
          const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
          const session = new WebviewSession(socket); await session.send('Runtime.enable');
          for (const contextId of session.contexts) if (await session.evaluate('!!document.querySelector(".mock")', contextId).catch(() => false)) {
            session.contextId = contextId; session.targetId = target.id; sessions.push(session); return session;
          }
          session.close();
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error('No native HTML visualization frame');
    } });
  } else {
    const { verifyEditorChat } = await import('./verify-editor-chat.mjs');
    await verifyEditorChat({ home, evidence, profile, workbench, sidebar, findWebview, chooseLiveTestModel, runCommand, preferenceWritten });
  }
  console.log(`Evidence: ${evidence}; isolated VS Code profile: ${profile}`);
} catch (error) {
  await workbench?.screenshot({ path: join(evidence, "edh-failure.png") }).catch(() => {});
  console.error(`Inspect ${profile}/code.log and ${evidence}/edh-failure.png`);
  for(const session of sessions.filter(session => session.surface)) console.error(await session.evaluate('JSON.stringify({surface:document.body.dataset.surface,text:document.body.textContent.slice(0,1200),bridge:window.__bridgeSeen?.slice(-20)})').catch(()=>''));
  throw error;
} finally {
  for (const session of sessions) session.close();
  await browser?.close();
  if (child.pid && child.exitCode === null) child.kill("SIGTERM");
  log.end();
  isolated.stop();
}
