/** Built webview + real HostState/BridgeHandler, shared across three pages; no VS Code launch or live T3 service. */
import { removeLabel } from "./messageBox.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import type { Page } from "playwright-core";
import { launchBrowser } from "./isolatedDisplay.mjs";
import { BridgeHandler, WebviewRegistry } from "../src/host/bridge.js";
import { SIDEBAR_VIEW_ID } from "../src/host/hostState.js";
import { FakeWebview } from "../src/host/testing/fakeWebview.js";
import { viewsHarness, publishText, seedSideChatParent } from "../src/host/testing/fakeTransport.js";
import { Events, type RpcMessage } from "../src/shared/bridge.js";
import { DEFAULT_APPEARANCE, type AppearanceSettings } from "../src/shared/appearance.js";
import type { ModelPickerPreferences } from "../src/shared/modelPreferences.js";
import type { SendShortcut } from "../src/shared/sendShortcut.js";
import { nextActiveSession } from "../src/shared/sessionTree.js";
import { ProviderInstanceId, ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { EnvironmentId, MessageId, RunId, ThreadId, ProjectId, RuntimeRequestId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import { v2Now } from "../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";
import { collectAssistantCitations, serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { turnFixture, publishTurn, turnPatch } from "../src/host/testing/turnFixture.js";
import { publishActivity } from "../src/host/testing/activityFixture.js";
import type { TurnDiff } from "../src/host/turnDiff.js";
import { verifySearchPanel } from "./verify-session-find.js";
import { verifyResponseLayout } from "./verify-response-layout.js";
import { verifyStreamingLayout } from "./verify-streaming-layout.js";
import { verifyScheduledTasks } from "./verify-scheduled-tasks.js";
import type { TaskOrigin } from "../src/shared/scheduledTasks.js";
import { verifyModelReordering } from "./verify-model-reordering.js";
import { verifyComposerEditing } from "./verify-composer-editing.js";
import { verifyComposerUndo } from "./verify-composer-undo.js";
import { verifyComposerClipboard } from "./verify-composer-clipboard.js";

const evidence = process.env.T3_VSCODE_UI_EVIDENCE ?? "/tmp/t3-vscode-views-ui";
await mkdir(evidence, { recursive: true });
const taskOrigins: TaskOrigin[] = [];
let preferences = DEFAULT_APPEARANCE;
let modelPreferences: ModelPickerPreferences = { favoriteModels: [], providerModelPreferences: {} };
let sendShortcut: SendShortcut = "enter";
const { host, client } = await viewsHarness({ sendShortcut: () => sendShortcut, taskOrigins: () => taskOrigins, saveTaskOrigin: async (origin) => { taskOrigins.push(origin); }, appearance: () => preferences, modelPreferences: () => modelPreferences, saveModelPreferences: async (value) => { modelPreferences = value; } });
const firstProvider = client.config.providers[0]!;
const capabilities = { optionDescriptors: [{ id: "reasoningEffort", label: "Effort", type: "select" as const,
  options: [{ id: "high", label: "High" }, { id: "max", label: "Max", isDefault: true }] }] };
client.config = { providers: [
  { ...firstProvider, models: [{ ...firstProvider.models[0]!, capabilities }, { ...firstProvider.models[0]!, slug: "old-kimi", name: "Legacy Kimi", isLegacy: true }] },
  ...["Personal", "Work"].map((name) => ({ ...firstProvider, instanceId: ProviderInstanceId.make(`codex-${name.toLowerCase()}`), driver: ProviderDriverKind.make("codex"), displayName: `Codex ${name}`,
    models: [{ slug: "gpt-6-astra", name: "GPT-6 Astra", isCustom: false, capabilities }] })),
  { ...firstProvider, instanceId: ProviderInstanceId.make("unavailable"), displayName: "Unavailable provider", installed: false, models: [{ ...firstProvider.models[0]!, name: "Unavailable model" }] },
  { ...firstProvider, instanceId: ProviderInstanceId.make("claude"), driver: ProviderDriverKind.make("claudeAgent"), displayName: "Claude", models: [{ slug: "claude-sonnet", name: "Claude Sonnet", isCustom: false, capabilities: { optionDescriptors: [{ id: "effort", type: "select", label: "Effort", promptInjectedValues: ["ultrathink"], options: [{ id: "high", label: "High", isDefault: true }, { id: "ultrathink", label: "Ultrathink" }] }] } }] },
] };
let settingsOpened = 0;
let renamesRequested = 0;
let deleteConfirmed = false;
const keptTabs: string[] = []; const closedTaskTabs: string[] = [];
const openedSessions: Array<string | undefined> = [];
const newChatTabs: string[] = [];
const openedDiffs: Array<{ turn: number; path: string; old: string; current: string }> = [];
let sideChatTestTabs: Map<string, string> | undefined;
const registry = new WebviewRegistry(); const bridge = new BridgeHandler(host, registry, async () => { settingsOpened += 1; }, {
  rename: async () => { renamesRequested += 1; return "Renamed through history"; }, confirmDelete: async () => deleteConfirmed,
}, async (diff: TurnDiff, load, path) => { const file = diff.files.find((file) => path === undefined || file.newPath === path)!; const result = await load(file); openedDiffs.push({ turn: diff.turnNumber, path: file.newPath, old: result.oldContents, current: result.newContents }); }, { openSessionTab: async (threadId) => {
  const target = sideChatTestTabs?.get(threadId);
  if (target) { await host.selectThread(threadId, target); return target; }
  openedSessions.push(threadId); await host.selectThread(threadId);
}, keepTab: async (id) => { keptTabs.push(id); }, closeTaskTab: id => { closedTaskTabs.push(id); }, openInTab: (id) => { openedSessions.push(host.snapshot(id).activeThreadId); }, newChatTab: (id) => { newChatTabs.push(id); }, showUsage: (_id, key) => { registry.postWhenReady(SIDEBAR_VIEW_ID, Events.showUsage, key); } });
const views = new Map<string, FakeWebview>(); const sinks = new Map<string, Set<ServerResponse>>();
for (const id of [SIDEBAR_VIEW_ID, "tab-one", "tab-two", "tab-three", "tab-narrow", "task-tab-one", "task-tab-two"]) {
  if (id !== SIDEBAR_VIEW_ID) host.registerView(id);
  const view = new FakeWebview(); const listeners = new Set<ServerResponse>();
  view.onPostMessage = (message) => {
    if (typeof message === "object" && message !== null && "event" in message) {
      for (const response of listeners) response.write(`data: ${JSON.stringify(message)}\n\n`);
    }
  };
  views.set(id, view); sinks.set(id, listeners);
  registry.add(id, view.webview, id !== SIDEBAR_VIEW_ID); bridge.attach(view.webview, id);
}
host.onDidChangeState(() => bridge.pushState());
const bundle = await readFile(new URL("../dist/webview.js", import.meta.url)), diagrams = await readFile(new URL("../dist/mermaid.js", import.meta.url));
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", "http://fixture.invalid");
    const id = url.searchParams.get("view") ?? "tab-one";
    const view = views.get(id);
    if (url.pathname === "/mermaid.js") { response.setHeader("content-type", "text/javascript"); response.end(diagrams); return; }
    if (!view) { response.writeHead(404); response.end(); return; }
    if (url.pathname === "/webview.js") { response.setHeader("content-type", "text/javascript"); response.end(bundle); return; }
    if (url.pathname === "/events") {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      response.write(": connected\n\n"); sinks.get(id)!.add(response);
      request.on("close", () => sinks.get(id)!.delete(response)); return;
    }
    if (url.pathname === "/rpc" && request.method === "POST") {
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const result = await view.receive(JSON.parse(Buffer.concat(chunks).toString()) as RpcMessage);
      response.setHeader("content-type", "application/json"); response.end(JSON.stringify(result)); return;
    }
    response.setHeader("content-type", "text/html");
    response.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
      <body class="vscode-light" data-surface="${id === SIDEBAR_VIEW_ID ? "sidebar" : id.startsWith("task-tab-") ? "task" : "panel"}"><div id="root"></div><script>
      const viewId = ${JSON.stringify(id)}; window.__completed = [];
      window.acquireVsCodeApi = () => ({ postMessage: (message) => {
        fetch('/rpc?view=' + viewId, { method: 'POST', body: JSON.stringify(message) }).then(response => response.json()).then(data => {
          window.__completed.push({ method: message.method, data });
          window.dispatchEvent(new MessageEvent('message', { data, source: window, origin: window.location.origin }));
        });
      }, getState: () => JSON.parse(sessionStorage.getItem("viewState") || "null"), setState: value => sessionStorage.setItem("viewState", JSON.stringify(value)) });
      new EventSource('/events?view=' + viewId).onmessage = event => window.dispatchEvent(new MessageEvent('message', { data: JSON.parse(event.data), source: window, origin: window.location.origin }));
      </script><script src="/webview.js?view=${id}"></script></body></html>`);
  } catch (cause) { response.writeHead(500); response.end(String(cause)); }
});
let browser: Awaited<ReturnType<typeof launchBrowser>> | undefined;
const errors: string[] = [];
let debugPages: Page[] = [];

/** Effort now lives in the model picker's Reasoning column; open it, choose, and close it again. */
async function chooseEffort(page: Page, value: string) {
  if (!(await page.locator(".model-picker").count())) await page.getByRole("button", { name: "Choose model", exact: true }).click();
  await page.locator(`[aria-label="Effort level"] .model-choice[data-value="${value}"]`).click();
  // Ultrathink edits the prompt and closes the picker itself; any other level leaves it open.
  if (await page.locator(".model-picker").count()) {
    await page.locator(`[aria-label="Effort level"] .model-choice[data-value="${value}"][aria-pressed="true"]:not(:disabled)`).waitFor();
    await page.getByRole("button", { name: "Choose model", exact: true }).click();
  }
  await page.waitForFunction(() => !document.querySelector(".model-picker"));
}
/** The effort the composer shows, read from its model trigger. */
const effortValue = (page: Page) => page.locator(".model-trigger:not(.permission-trigger)").getAttribute("data-effort");

async function expectFonts(page: Page, expected: AppearanceSettings) {
  await page.waitForFunction((value) => {
    const prompt = document.querySelector(".message-text");
    return prompt && getComputedStyle(document.documentElement).fontSize === `${value.fontSizeInterface}px`
      && getComputedStyle(prompt).fontSize === `${value.fontSizePrompt}px`
      && getComputedStyle(document.documentElement).getPropertyValue("--font-size-code").trim() === `${value.fontSizeCode}px`;
  }, expected);
}
async function selectAssistantText(page: Page, text: string) {
  const points = await page.evaluate(`(() => {
    const source = document.querySelector('.assistant-message [data-assistant-citation-source]'); const quote = ${JSON.stringify(text)};
    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT); const nodes = []; let node;
    while ((node = walker.nextNode())) if (!node.parentElement?.closest('button, [hidden], [aria-hidden=true]')) nodes.push(node);
    const content = nodes.map((node) => node.data).join(""); const start = content.indexOf(quote); if (start < 0) throw new Error('Quote missing');
    const position = (offset) => { for (const node of nodes) { if (offset < node.length) return { node, offset }; offset -= node.length; } throw new Error('Text position missing'); };
    const point = (offset, edge) => { const at = position(offset); const range = document.createRange(); range.setStart(at.node, at.offset); range.setEnd(at.node, at.offset + 1); const rect = range.getBoundingClientRect(); return { x: edge === 'left' ? rect.left + 0.2 : rect.right - 0.2, y: rect.top + rect.height / 2 }; };
    return { start: point(start, 'left'), end: point(start + quote.length - 1, 'right') };
  })()`) as { start: { x: number; y: number }; end: { x: number; y: number } };
  await page.mouse.move(points.start.x, points.start.y); await page.mouse.down();
  await page.mouse.move(points.end.x, points.end.y, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(() => !!window.getSelection()?.toString());
  assert.equal(await page.locator(".citation-selection-button").count(), 0);
  return points;
}
async function checkSessionFind(second: Page, third: Page, selectInView: (page: Page, id: string) => Promise<void>) {
  // Search pages older history separately and reveals one result without replacing the draft.
  await selectInView(second, "first");
  await selectInView(third, "second");
  await second.getByRole("textbox", { name: "Message", exact: true }).fill("Keep my search draft");
  publishText(client, "first", "Rate rate rates $\\eta=0.01$", 60);
  const searchProjection = await client.getThreadProjection("first"), seed = searchProjection.visibleTurnItems[0]!;
  if (seed.item.type !== "assistant_message") throw new Error("Expected message fixture");
  const oldId = TurnItemId.make("search-old-command");
  const oldRow = { ...seed, sourceItemId: oldId, position: 0, item: { ...seed.item, id: oldId, type: "command_execution" as const, title: "Training output", input: "train model", output: "rate 0.01", ordinal: 0, exitCode: 0 } };
  client.getHistory = async () => ({ snapshotSequence: 61, items: [oldRow], hasMoreHistory: false, nextCursor: null });
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 61, projection: searchProjection, hasMoreHistory: true, historyCursor: "older-search" });
  await second.getByRole("button", { name: "Find in session", exact: true }).click();
  await second.getByRole("textbox", { name: "Find in this session", exact: true }).fill("rate");
  await second.waitForFunction(() => document.querySelector(".find-count")?.textContent === "1/4");
  assert.equal(await second.locator(".session-find").count(), 1, "Search and composer must retain distinct React identities across host updates");
  assert.equal(await second.locator(".find-count").textContent(), "1/4");
  assert.equal(await third.locator(".session-find").count(), 0);
  await second.getByRole("button", { name: "Next match", exact: true }).click();
  await second.locator(".session-match-row .tool-output").filter({ hasText: "rate 0.01" }).waitFor();
  await second.waitForFunction(() => CSS.highlights.has("t3-session-match"));
  await second.getByRole("button", { name: "Whole word", exact: true }).click();
  await second.waitForFunction(() => document.querySelector(".find-count")?.textContent === "1/3");
  await second.getByRole("button", { name: "Match case", exact: true }).click();
  await second.waitForFunction(() => document.querySelector(".find-count")?.textContent === "1/2");
  await second.getByRole("button", { name: "Search filters", exact: true }).click();
  for (const label of ["Commands / tools", "Thought process", "Files / diffs", "Other activity"]) await second.getByRole("checkbox", { name: label, exact: true }).uncheck();
  await second.getByRole("button", { name: "Done", exact: true }).click();
  await second.waitForFunction(() => document.querySelector(".find-count")?.textContent === "1/1");
  await second.getByRole("textbox", { name: "Find in this session", exact: true }).fill("\\eta");
  await second.waitForFunction(() => document.querySelector(".find-count")?.textContent === "1/1");
  await second.getByRole("button", { name: "Next match", exact: true }).click();
  await second.locator(".session-match-row .assistant-message").waitFor();
  await second.getByRole("button", { name: "Close session search", exact: true }).click();
  assert.equal(await second.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Keep my search draft");
  await second.waitForFunction(() => !CSS.highlights.has("t3-session-match"));
  await second.getByRole("textbox", { name: "Message", exact: true }).press("Control+f");
  await second.getByRole("textbox", { name: "Find in this session", exact: true }).waitFor();
  await second.getByRole("textbox", { name: "Find in this session", exact: true }).press("Escape");
  assert.equal(await second.locator(".session-find").count(), 0);
  const renamesBefore = renamesRequested;
  await second.locator(".chat-heading strong").dblclick();
  await second.locator(".chat-heading strong").filter({ hasText: "Renamed through history" }).waitFor();
  assert.equal(renamesRequested, renamesBefore + 1);
  assert.equal(host.snapshot("tab-three").activeThreadId, "second");
  assert.equal(await second.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Keep my search draft");
  await second.screenshot({ path: `${evidence}/session-search-preserved-draft.png` });
  await verifySearchPanel(second, third, host, client, evidence);
  // A quoted message is searched as it renders: the readable block and the percent-encoded href are not results,
  // and a hit behind the two-line clamp opens its card instead of falling back to the recorded-text notice.
  const quote = { version: 1 as const, environmentId: EnvironmentId.make("audit"), threadId: ThreadId.make("second"), messageId: MessageId.make("message"),
    text: "Telemetry shows scalloping", start: 0, end: 26, prefix: "", suffix: "", comment: "Why scalloping?" };
  const quoteId = TurnItemId.make("search-quote-message");
  const quoteRow = { ...seed, sourceItemId: quoteId, position: 1, item: { ...seed.item, id: quoteId, type: "user_message" as const, attachments: [], inputIntent: "turn_start" as const, createdBy: "user" as const, creationSource: "web" as const,
    text: `Discuss the baseline ${serializeAssistantCitation(quote)}\n\n> Assistant quote:\n> ${quote.text}\n\nComment: ${quote.comment}\n` } };
  // Later checks share this client and thread, so both overrides are restored at the end of the block.
  const restoreHistory = client.getHistory;
  client.getHistory = async () => ({ snapshotSequence: 72, items: [], hasMoreHistory: false, nextCursor: null });
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 72, hasMoreHistory: false, historyCursor: null,
    projection: { ...searchProjection, turnItems: [quoteRow.item], visibleTurnItems: [quoteRow] } });
  await second.locator(".citation-card").waitFor();
  assert.equal(await second.locator(".citation-card").getAttribute("data-expanded"), "false");
  await second.getByRole("button", { name: "Find in session", exact: true }).click();
  await second.getByRole("textbox", { name: "Find in this session", exact: true }).fill("scalloping");
  await second.waitForFunction(() => document.querySelector(".find-count")?.textContent === "1/2");
  await second.getByRole("button", { name: "Next match", exact: true }).click();
  await second.waitForFunction(() => document.querySelector(".citation-card")?.getAttribute("data-expanded") === "true" && CSS.highlights.has("t3-session-match"));
  assert.equal(await second.locator(".citation-source-notice").count(), 0, "A match inside a quote card must resolve in the rendered DOM");
  await second.getByRole("button", { name: "Close session search", exact: true }).click();
  await second.waitForFunction(() => !CSS.highlights.has("t3-session-match"));
  // Expansion outlives the search and the virtualized row, so returning to the message does not silently re-clamp it.
  assert.equal(await second.locator(".citation-card").getAttribute("data-expanded"), "true");
  await selectInView(second, "second"); await selectInView(second, "first");
  await second.locator('.citation-card[data-expanded="true"]').waitFor();
  client.getHistory = restoreHistory;
  client.threadHandlers.get("first")!({ kind: "snapshot", snapshotSequence: 73, hasMoreHistory: true, historyCursor: "older-search", projection: searchProjection });
  await second.waitForFunction(() => !document.querySelector(".citation-card"));
  console.log("PASS: full-session search, case/word/content filters, older command reveal and highlight, math source lookup, keyboard find and double-click renaming preserve per-tab state and drafts.");
}
try {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); assert.ok(address && typeof address !== "string");
  browser = await launchBrowser();
  const pages = await Promise.all(["tab-one", "tab-two", "tab-three"].map(async (id) => {
    const page = await browser!.newPage({ viewport: { width: 1280, height: 850 } });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(`http://127.0.0.1:${address.port}/?view=${id}`);
    await page.getByRole("textbox", { name: "Message", exact: true }).waitFor();
    assert.equal(await page.locator(".chat-heading strong").textContent(), "New conversation");
    assert.equal(await page.locator(".chat-empty h1").textContent(), "What would you like to build?");
    assert.equal(await page.locator(".projects-sidebar").count(), 0);
    assert.equal(await page.locator(".project-heading").count(), 0);
    assert.equal(await page.getByText("Outside workspace", { exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Outside conversation", exact: true }).count(), 0);
    return page;
  }));
  debugPages = pages;
  const verifyUndo = async () => {
    const first = pages[0]!, second = pages[1]!;
    await host.selectThread("first", "tab-one");
    seedSideChatParent(client);
    publishText(client, "first", "Live **reply** in first conversation\n\nInline \`value\`.\n\n\`\`\`ts\nconst value = 42;\n\`\`\`");
    const sideId = await host.sendMessage("/side fixture side question", "first", "tab-one");
    assert.ok(sideId);
    await host.selectThread(sideId, "tab-two");
    sideChatTestTabs = new Map([["first", "tab-one"], [sideId, "tab-two"]]);
    await verifyComposerUndo(first, host, client, "tab-one", selectAssistantText, second);
  };
  if (process.argv.includes("--composer-undo-only")) {
    await verifyUndo();
    assert.deepEqual(errors, []);
  } else if (process.argv.includes("--streaming-only")) {
    await verifyStreamingLayout(pages[1]!, host, client, evidence);
  } else if (process.argv.includes("--responses-only")) {
    await verifyResponseLayout(pages[1]!, host, client, evidence);
    await verifyStreamingLayout(pages[1]!, host, client, evidence);
  } else {
  const manager = await browser.newPage({ viewport: { width: 360, height: 820 } });
  // Settings and Reconnect moved to the view's title bar (VS Code commands); the sidebar sends the same requests a title-bar command would trigger.
  const sidebarRequest = (method: string) => manager.evaluate(([method, view]) => fetch(`/rpc?view=${view}`, { method: "POST", body: JSON.stringify({ id: `title-${method}`, method }) })
    .then((response) => response.json()).then((data) => { (window as unknown as { __completed: Array<{ method: string; data: unknown }> }).__completed.push({ method, data }); }), [method, SIDEBAR_VIEW_ID] as const);
  manager.on("pageerror", (error) => errors.push(error.message));
  await manager.goto(`http://127.0.0.1:${address.port}/?view=${SIDEBAR_VIEW_ID}`);
  await manager.locator(".dedicated-sessions").waitFor();
  assert.equal(await manager.locator(".sidebar-modes, textarea, .message-text, .chat-header").count(), 0);
  assert.equal(await manager.locator(".account-usage > summary").textContent(), "ACCOUNT & USAGE");
  await manager.getByRole("button", { name: "first conversation", exact: true }).click();
  await manager.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some((entry) => entry.method === "openSessionTab"));
  assert.deepEqual(openedSessions, ["first"]);
  const selectInView = async (page: Page, threadId: string) => {
    await host.selectThread(threadId, new URL(page.url()).searchParams.get("view")!);
    await page.waitForFunction(id => document.querySelector('.chat-main')?.getAttribute('data-thread-id') === id, threadId);
  };
  if (!process.argv.includes("--search-only") && !process.argv.includes("--tasks-only")) {
  for (const [index, name] of ["first", "second", "third"].entries()) {
    await selectInView(pages[index]!, name);
    await pages[index]!.locator(".chat-heading strong").filter({ hasText: `${name} conversation` }).waitFor();
    publishText(client, name, `Live **reply** in ${name} conversation\n\nInline \`value\`.\n\n\`\`\`ts\nconst value = 42;\n\`\`\``);
    await pages[index]!.getByText(`Live reply in ${name} conversation`, { exact: true }).waitFor();
    await pages[index]!.getByRole("textbox", { name: "Message", exact: true }).fill(`Draft in ${name} tab`);
  }
  const [first, second, third] = pages; assert.ok(first && second && third);
  await verifyComposerEditing(first, second, host, evidence, selectAssistantText);
  await verifyComposerUndo(first, host, client, "tab-one", selectAssistantText);
  await verifyComposerClipboard(first, second, client);
  await selectInView(first, "third");
  await first.locator(".chat-heading strong").filter({ hasText: "third conversation" }).waitFor();
  assert.equal(await first.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "");
  assert.equal(await second.locator(".chat-heading strong").textContent(), "second conversation");
  assert.equal(await second.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in second tab");
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in third tab");
  await selectInView(first, "first");
  await first.locator(".chat-heading strong").filter({ hasText: "first conversation" }).waitFor();
  assert.equal(await first.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in first tab");
  await host.newThread(undefined, "tab-one");
  await first.locator(".chat-heading strong").filter({ hasText: "New thread" }).waitFor();
  assert.deepEqual([host.snapshot("tab-two").activeThreadId, host.snapshot("tab-three").activeThreadId], ["second", "third"]);

  // Preferences are shared; conversation navigation, composer drafts and the server connection are not changed.
  const selections = ["tab-one", "tab-two", "tab-three"].map((id) => host.snapshot(id).activeThreadId);
  // verifyComposerUndo reconnects once (a composer remount), so the font change is compared with the count before it.
  const subscriptionsBeforeFonts = client.threadStarts; const commandsBeforeFonts = client.commands.length; const connectionsBeforeFonts = client.connections;
  const drafts = await Promise.all(pages.map((page) => page.getByRole("textbox", { name: "Message", exact: true }).inputValue()));
  assert.equal(await manager.locator(".dedicated-sessions .history-settings").count(), 0, "The sidebar has no footer; Settings and Reconnect are title-bar actions");
  await sidebarRequest("openSettings");
  await manager.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some((entry) => entry.method === "openSettings"));
  assert.equal(settingsOpened, 1); assert.equal(await first.getByRole("dialog").count(), 0);
  preferences = { fontSizeInterface: 20, fontSizePrompt: 18, fontSizeCode: 17 }; host.refreshAppearance();
  await Promise.all(pages.map((page) => expectFonts(page, preferences)));
  for (const page of [second, third]) {
    assert.equal(await page.locator(".markdown p").first().evaluate((element) => getComputedStyle(element).fontSize), "17.5px");
    assert.equal(await page.locator(".markdown pre code").first().evaluate((element) => getComputedStyle(element).fontSize), "17px");
  }
  assert.deepEqual(["tab-one", "tab-two", "tab-three"].map((id) => host.snapshot(id).activeThreadId), selections);
  assert.deepEqual(await Promise.all(pages.map((page) => page.getByRole("textbox", { name: "Message", exact: true }).inputValue())), drafts);
  assert.equal(client.connections, connectionsBeforeFonts); assert.equal(client.threadStarts, subscriptionsBeforeFonts); assert.equal(client.commands.length, commandsBeforeFonts);
  await first.reload(); await expectFonts(first, preferences);
  assert.equal(host.snapshot("tab-one").activeThreadId, selections[0]);
  const sidebar = manager;
  const searchGeometry = () => sidebar.locator('.sidebar-search-row:visible').evaluate(row => {
    const field = row.querySelector('.thread-search')!;
    const boxes = [row, field, field.querySelector('input')!, row.lastElementChild!].map(node => {
      const { x, y, width, height } = node.getBoundingClientRect(); return { x, y, width, height };
    });
    return { row: boxes[0]!, field: boxes[1]!, input: boxes[2]!, add: boxes[3]! };
  });
  const emptySearch = await searchGeometry();
  await sidebar.getByRole('textbox', { name: 'Search threads', exact: true }).fill('first');
  assert.deepEqual(await searchGeometry(), emptySearch, 'Typing must not resize or move the session search field, input or action buttons');
  await sidebar.getByRole('button', { name: 'Clear search', exact: true }).click();
  assert.deepEqual(await searchGeometry(), emptySearch, 'Clearing must preserve the same search geometry');
  await sidebar.getByRole('tab', { name: /^Scheduled/ }).click();
  const taskSearch = await searchGeometry();
  assert.deepEqual(taskSearch.row, emptySearch.row, 'Sessions and Scheduled search rows share their position and size');
  assert.equal(await sidebar.locator('#tasks-manager .sidebar-search-add').count(), 0, 'Scheduled create actions belong to their machine shelf');
  await sidebar.getByRole('button', { name: /^New task on / }).waitFor();
  assert.equal(taskSearch.field.x, emptySearch.field.x);
  assert.equal(taskSearch.field.y, emptySearch.field.y);
  assert.equal(taskSearch.field.height, emptySearch.field.height);
  await sidebar.getByRole('tab', { name: 'Sessions', exact: true }).click();
  const listTop = await sidebar.locator('.session-list').evaluate(node => node.getBoundingClientRect().top);
  await sidebar.getByRole('button', { name: 'Sort sessions', exact: true }).click();
  assert.equal(await sidebar.locator('.session-list').evaluate(node => node.getBoundingClientRect().top), listTop, 'Sort popup must not move the list');
  await sidebar.getByRole('menuitemradio', { name: 'Title · Z → A', exact: true }).click();
  const sorted = await sidebar.locator('.session-list > .session-tree-node > .session-tree-row .thread-title').allTextContents();
  assert.deepEqual(sorted, [...sorted].sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' })));
  await sidebar.reload();
  await sidebar.getByRole('button', { name: 'Sort sessions', exact: true }).click();
  assert.equal(await sidebar.getByRole('menuitemradio', { name: 'Title · Z → A', exact: true }).getAttribute('aria-checked'), 'true');
  await sidebar.getByRole('menuitemradio', { name: 'Date · newest first', exact: true }).click();
  assert.equal(await sidebar.locator(".account-usage").evaluate((element) => (element as HTMLDetailsElement).open), false);
  const originalShell = client.shell;
  client.shell = { ...client.shell, threads: client.shell.threads.map((thread) => thread.id === "second" ? { ...thread, pendingRuntimeRequest: { id: RuntimeRequestId.make("browser-input"), kind: "user_input", createdAt: v2Now } } : thread.id === "third" ? { ...thread, status: "running", activityRunStartedAt: DateTime.makeUnsafe(new Date(Date.now() - 20 * 60_000).toISOString()) } : thread) };
  client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  await sidebar.locator('[data-thread-id="second"] .thread-input').waitFor();
  await sidebar.locator('[data-thread-id="third"] .thread-working time').waitFor();
  assert.equal(await sidebar.locator('.thread-working svg').evaluate((node) => getComputedStyle(node).animationName), "none");
  assert.equal(await sidebar.locator('.thread .provider-icon').first().evaluate((node) => node.getBoundingClientRect().width), 12);
  assert.equal(await sidebar.locator('.thread-input svg').first().evaluate((node) => node.getBoundingClientRect().width), 13);
  assert.equal(await sidebar.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await sidebar.screenshot({ path: `${evidence}/sessions-input-working.png` });
  client.shell = originalShell; client.shellHandler!({ kind: "snapshot", snapshot: client.shell });
  const narrowChat = await browser.newPage({ viewport: { width: 360, height: 820 } });
  await narrowChat.goto(`http://127.0.0.1:${address.port}/?view=tab-narrow`);
  await selectInView(narrowChat, "first");
  await narrowChat.getByRole("textbox", { name: "Message", exact: true }).waitFor();
  await expectFonts(narrowChat, preferences);
  assert.equal(await narrowChat.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  preferences = DEFAULT_APPEARANCE; host.refreshAppearance();
  await Promise.all([...pages, narrowChat].map((page) => expectFonts(page, preferences)));
  assert.equal(await narrowChat.locator(".composer-box .composer-controls .model-trigger").count(), 2, "Model and permission mode belong inside the composer; effort moved into the model picker");
  assert.equal(await narrowChat.locator(".composer-box").evaluate((node) => getComputedStyle(node).borderRadius), "3px");
  assert.equal(await narrowChat.locator(".model-trigger:not(.permission-trigger) svg").count(), 1, "Model only needs its dropdown arrow");
  await narrowChat.setViewportSize({ width: 170, height: 820 });
  await chooseEffort(narrowChat, "high");
  await narrowChat.getByRole("button", { name: /^Permissions: / }).click(); await narrowChat.getByRole("menuitemradio", { name: /^Auto Supported/ }).click();
  await narrowChat.waitForFunction(() => (document.querySelector('.model-trigger') as HTMLElement).dataset.effort === "high");
  assert.equal(await effortValue(third), "max");
  await narrowChat.locator(".assistant-message p").first().click();
  assert.equal(await narrowChat.locator("details[open]").count(), 0);
  assert.equal(await narrowChat.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await narrowChat.screenshot({ path: `${evidence}/composer-170-light.png` });
  await narrowChat.evaluate(() => {
    document.body.className = "vscode-dark";
    const vars = { 'editor-background': '#1f1f1f', foreground: '#cccccc', 'sideBar-background': '#181818', 'input-background': '#313131', 'input-foreground': '#cccccc', 'descriptionForeground': '#9da5b4', 'textLink-foreground': '#4daafc', 'panel-border': '#444444', 'input-border': '#666666' };
    for (const [key, value] of Object.entries(vars)) document.documentElement.style.setProperty(`--vscode-${key}`, value);
  });
  await narrowChat.waitForFunction(() => document.documentElement.classList.contains("dark"));
  await narrowChat.screenshot({ path: `${evidence}/composer-170-dark.png` });
  await narrowChat.setViewportSize({ width: 360, height: 820 });
  await narrowChat.waitForFunction(() => !document.querySelector(".composer-options-overflow"));
  assert.equal(await effortValue(narrowChat), "high");
  console.log("PASS: footer selectors remain inside the compact input, narrow overflow retains permission settings, effort is kept from the picker and closes outside; light and dark layouts fit.");
  await narrowChat.close();
  // The quote spans bold and plain DOM nodes; native mouse selection captures rendered positions.
  const quoteInput = second.getByRole("textbox", { name: "Message", exact: true });
  await quoteInput.fill("Before replace after.");
  await quoteInput.press("Home");
  for (let index = 0; index < 7; index++) await quoteInput.press("ArrowRight");
  for (let index = 0; index < 7; index++) await quoteInput.press("Shift+ArrowRight");
  // The script marks the reply sooner than any hand could: before the browser has told the box of its last key.
  await second.waitForFunction(() => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.selectionEnd === 14);
  await selectAssistantText(second, "reply in second conversation");
  await second.keyboard.press("Shift+F10");
  await second.getByRole("menuitem", { name: "Quote", exact: true }).click();
  assert.equal(await second.locator(".context-chip").count(), 0, "Quote is inserted only when the optional-comment editor is saved");
  await second.getByRole("textbox", { name: "Comment on selected text" }).fill("Explain why this stays in the second tab.");
  await second.getByRole("button", { name: "Save", exact: true }).click();
  await second.getByRole("button", { name: "❝1 Explain why this stays in the second tab.", exact: true }).waitFor();
  const inlineText = await quoteInput.inputValue();
  const quoteReference = collectComposerContextReferences(inlineText)[0]!;
  assert.equal(quoteReference.kind, "assistant-quote");
  assert.equal(inlineText.slice(0, quoteReference.start), "Before ");
  assert.equal(inlineText.slice(quoteReference.end), " after.");
  await second.waitForFunction(cursor => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.selectionStart === cursor, quoteReference.end);
  assert.equal(await first.locator(".context-chip").count(), 0); assert.equal(await third.locator(".context-chip").count(), 0);
  await selectInView(second, "third");
  await second.locator(".chat-heading strong").filter({ hasText: "third conversation" }).waitFor();
  assert.equal(await second.locator(".context-chip").count(), 0);
  await selectInView(second, "second");
  assert.equal(await quoteInput.inputValue(), inlineText);
  // A label is one piece: no cursor goes into it. A click beside it opens nothing, Ctrl+click on it opens its comment.
  await quoteInput.evaluate((input, position) => { (input as HTMLTextAreaElement).setSelectionRange(position, position); }, quoteReference.start + 3);
  assert.ok([quoteReference.start, quoteReference.end].includes(await quoteInput.evaluate((input) => (input as HTMLTextAreaElement).selectionStart)));
  await quoteInput.click({ position: { x: 20, y: 14 } });
  assert.equal(await second.getByRole("textbox", { name: "Comment on selected text" }).count(), 0, "A click beside a label must not open it");
  await quoteInput.evaluate((input, position) => { (input as HTMLTextAreaElement).setSelectionRange(position, position); }, quoteReference.end);
  await second.locator(".context-chip .context-label").click({ modifiers: ["Control"] });
  await second.getByRole("textbox", { name: "Comment on selected text" }).fill("Changed comment");
  await second.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.ok((await second.locator(".message-text .context-chip").getAttribute("title"))?.includes("Explain why"));
  await second.getByRole("button", { name: "❝1 Explain why this stays in the second tab.", exact: true }).click();
  await second.getByRole("textbox", { name: "Comment on selected text" }).fill("Updated comment");
  await second.getByRole("button", { name: "Save", exact: true }).click();
  // The draft token's label shows the comment too, so saving rewrites it in place and the caret stays right behind it.
  await second.getByRole("button", { name: "❝1 Updated comment", exact: true }).waitFor();
  const updatedText = await quoteInput.inputValue();
  const updatedReference = collectComposerContextReferences(updatedText)[0]!;
  assert.equal(updatedReference.label, "❝1 Updated comment"); assert.equal(updatedReference.contextId, quoteReference.contextId);
  assert.equal(updatedText.slice(0, updatedReference.start), "Before "); assert.equal(updatedText.slice(updatedReference.end), " after.");
  await second.waitForFunction(cursor => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.selectionStart === cursor, updatedReference.end);
  await quoteInput.focus(); await quoteInput.press("Control+End");
  registry.postWhenReady("tab-two", Events.insertReference, { draftKey: "second", reference: { type: "file", uri: "file:///tmp/t3-vscode/example.ts", path: "/tmp/t3-vscode/example.ts", label: "example.ts", range: { start: { line: 5, column: 3 }, end: { line: 8, column: 1 } }, text: "unsaved selected text" } });
  await second.getByRole("button", { name: "example.ts:5-7", exact: true }).waitFor();
  assert.equal(await quoteInput.inputValue(), updatedText + " @example.ts:5-7 ");
  assert.equal(await first.locator(".context-chip").count(), 0); assert.equal(await third.locator(".context-chip").count(), 0);
  await second.getByRole("button", { name: "Send message", exact: true }).click();
  await second.waitForFunction(() => document.querySelectorAll(".context-chip").length === 0 && (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value === "");
  const message = client.commands.findLast((command) => command.type === "message.dispatch"); assert.ok(message);
  assert.equal(message.threadId, "second"); assert.ok(message.text.includes("unsaved selected text")); assert.ok(message.text.includes("5:3–8:1 (end exclusive)"));
  const citation = collectAssistantCitations(message.text)[0]?.citation; assert.ok(citation);
  assert.equal(citation.threadId, "second"); assert.equal(citation.environmentId, "audit"); assert.equal(citation.messageId, "message");
  assert.equal(citation.text, "reply in second conversation"); assert.equal(citation.comment, "Updated comment");
  const sentQuote = collectAssistantCitations(message.text)[0]!;
  assert.equal(message.text.slice(0, sentQuote.start), "Before ");
  assert.ok(message.text.slice(sentQuote.end).startsWith(" after."));
  assert.ok(!message.text.includes("t3-context://v1/assistant-quote"));
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in third tab");
  await second.getByRole("textbox", { name: "Message", exact: true }).fill("Draft after sending references");
  // A stray click preserves the last source selection so right-click can recover the quote.
  const stillSelected = await selectAssistantText(second, "reply in second conversation");
  await second.getByRole("button", { name: "Copy message", exact: true }).click();
  await second.waitForFunction(() => !document.querySelector(".citation-selection-button"));
  assert.equal(await second.evaluate(() => window.getSelection()?.toString()), "reply in second conversation", "A click on a transcript control keeps the selection the dismissed button could have quoted");
  await second.locator(".assistant-message [data-assistant-citation-source]").filter({ hasText: "reply in second conversation" }).first().click({ button: "right" });
  await second.getByRole("menu", { name: "Selected text", exact: true }).waitFor();
  assert.deepEqual(await second.getByRole("menuitem").allTextContents(), ["Copy as plain text", "Copy as Markdown", "Quote"], "One Quote action opens the optional-comment editor");
  await second.screenshot({ path: `${evidence}/selection-context-menu.png` });
  await second.keyboard.press("Escape");
  await second.waitForFunction(() => !document.querySelector(".selection-context-menu"));
  // Clear the actual DOM selection, then right-click the same passage: the old implementation cannot reopen.
  await second.locator(".chat-heading").click();
  await second.evaluate(() => window.getSelection()?.removeAllRanges());
  await second.locator(".assistant-message .markdown p").first().click({ button: "right", position: { x: 8, y: 8 } });
  await second.getByRole("menu", { name: "Selected text", exact: true }).waitFor();
  await second.keyboard.press("Escape");
  await second.getByRole("button", { name: "Copy message", exact: true }).focus();
  // Shift+F10 reaches the same menu; save an empty comment to insert just the quote.
  await second.keyboard.press("Shift+F10");
  await second.getByRole("menuitem", { name: "Quote", exact: true }).click();
  await second.getByRole("textbox", { name: "Comment on selected text" }).waitFor();
  await second.getByRole("button", { name: "Save", exact: true }).click();
  await second.getByRole("button", { name: "\u275d1 \u201creply in second conversation\u201d", exact: true }).waitFor();
  assert.equal(await second.getByRole("textbox", { name: "Comment on selected text" }).count(), 0, "Saving closes the optional-comment dialog");
  const menuQuoted = await second.getByRole("textbox", { name: "Message", exact: true }).inputValue();
  const menuReference = collectComposerContextReferences(menuQuoted).find((reference) => reference.kind === "assistant-quote");
  assert.ok(menuReference, menuQuoted);
  assert.equal(menuQuoted.slice(0, menuReference.start).trimEnd(), "Draft after sending references");
  await second.waitForFunction(cursor => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.selectionStart === cursor, menuReference.end);
  await removeLabel(second, second.locator(".context-chip"));
  await second.getByRole("textbox", { name: "Message", exact: true }).fill("Draft after sending references");
  await second.waitForFunction(() => !document.querySelector(".context-chip"));
  // Global search crosses provider instances, while effort changes stay with this conversation.
  await second.getByRole("button", { name: "Choose model", exact: true }).click();
  await second.getByRole("textbox", { name: "Search models" }).fill("personal asra");
  await second.getByRole("button", { name: "Favorite GPT-6 Astra", exact: true }).click();
  await second.getByRole("button", { name: "Unfavorite GPT-6 Astra", exact: true }).waitFor();
  await second.getByRole("textbox", { name: "Search models" }).press("ArrowDown");
  await second.keyboard.press("Enter");
  await second.getByRole("button", { name: "Choose model", exact: true }).filter({ hasText: "GPT-6 Astra" }).waitFor();
  await chooseEffort(second, "high");
  await second.waitForFunction(() => (document.querySelector('.model-trigger') as HTMLElement).dataset.effort === "high");
  assert.deepEqual(host.snapshot("tab-two").threads.find((thread) => thread.id === "second")?.modelSelection, { instanceId: "codex-personal", model: "gpt-6-astra", options: [{ id: "reasoningEffort", value: "high" }] });
  assert.equal(await effortValue(third), "max");
  assert.equal(await second.getByRole("combobox", { name: "Interaction mode" }).count(), 0);
  await third.getByRole("button", { name: "Choose model", exact: true }).click();
  await third.locator('.model-providers button[aria-pressed="true"]').filter({ hasText: "Favorites" }).waitFor();
  await third.getByRole("button", { name: "GPT-6 Astra", exact: true }).waitFor();
  await third.getByRole("button", { name: "All providers", exact: true }).click();
  assert.equal(await third.getByRole("button", { name: "Legacy Kimi", exact: true }).count(), 0);
  await third.getByRole("checkbox", { name: "Show legacy models" }).check();
  await third.getByRole("button", { name: "Legacy Kimi", exact: true }).waitFor();
  assert.equal(await third.getByRole("button", { name: "Unavailable model", exact: true }).isDisabled(), true);
  await third.getByRole("button", { name: "Manage models", exact: true }).click();
  await third.locator('.model-providers button').filter({ hasText: "Kimi" }).click();
  await third.getByRole("checkbox", { name: "Show Legacy Kimi", exact: true }).check();
  await third.getByRole("checkbox", { name: "Show Kimi", exact: true }).uncheck();
  await third.waitForFunction(() => !document.querySelector<HTMLButtonElement>('button[aria-label="Reorder Legacy Kimi"]')?.disabled);
  await third.getByRole("button", { name: "Reorder Legacy Kimi", exact: true }).focus();
  await third.keyboard.press("Alt+ArrowUp");
  await third.waitForFunction(() => document.querySelector(".model-row")?.getAttribute("data-model-slug") === "old-kimi");
  await verifyModelReordering(third);
  await third.getByRole("button", { name: "Done", exact: true }).click();
  await third.getByRole("button", { name: "Legacy Kimi", exact: true }).waitFor();
  assert.equal(await third.locator('.model-choice').filter({ hasText: /^Kimi$/ }).count(), 0);
  await third.getByRole("textbox", { name: "Search models" }).fill("kimi-for-coding");
  assert.equal(await third.locator('.model-options:not(.model-reasoning) .model-choice').count(), 1, "Hidden default-instance models stay hidden in search; unavailable instances remain disabled");
  await third.getByRole("button", { name: "Manage models", exact: true }).click();
  assert.equal(await third.getByRole("button", { name: "Import from T3 Web", exact: true }).count(), 0);
  await third.getByRole("checkbox", { name: "Show Kimi", exact: true }).check();
  await third.getByRole("button", { name: "Done", exact: true }).click();
  await third.locator('.model-providers button').filter({ hasText: "Kimi" }).click();
  assert.deepEqual(await third.locator('.model-options:not(.model-reasoning) .model-choice').allTextContents(), ["Legacy Kimi", "Kimi"]);
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in third tab");
  await second.getByRole("button", { name: "Choose model", exact: true }).click();
  await second.locator('.model-providers button').filter({ hasText: "Kimi" }).click();
  assert.deepEqual(await second.locator('.model-options:not(.model-reasoning) .model-choice').allTextContents(), ["Legacy Kimi", "Kimi"], "Local preferences broadcast to other chats");
  await second.keyboard.press("Escape");
  await third.keyboard.press("Escape");
  assert.equal(await third.getByRole("dialog").count(), 0);
  await third.getByRole("button", { name: "Choose model", exact: true }).click();
  await third.getByRole("textbox", { name: "Search models" }).fill("claude");
  await third.getByRole("button", { name: "Claude Sonnet", exact: true }).click();
  await third.getByRole("button", { name: "Choose model", exact: true }).filter({ hasText: "Claude Sonnet" }).waitFor();
  await chooseEffort(third, "ultrathink");
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Ultrathink:\nDraft in third tab");
  assert.equal(await effortValue(third), "ultrathink");
  assert.ok(!client.commands.some((command) => command.type === "thread.model-selection.set" && command.modelSelection.options?.some((option) => option.value === "ultrathink")));
  await chooseEffort(third, "high");
  await third.waitForFunction(() => (document.querySelector('.model-trigger') as HTMLElement).dataset.effort === "high");
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in third tab");
  publishText(client, "third", `Saved source: ${serializeAssistantCitation(citation)}`, 2);
  await third.locator(".citation-card").waitFor();
  assert.equal(await third.locator(".citation-card-badge").innerText(), "❝1");
  await third.getByRole("button", { name: "Expand quote", exact: true }).click();
  await third.getByRole("button", { name: "Collapse quote", exact: true }).waitFor();
  await third.getByRole("button", { name: "Open quote source", exact: true }).click();
  await third.locator(".chat-heading strong").filter({ hasText: "second conversation" }).waitFor();
  await third.waitForFunction(() => CSS.highlights?.has("t3-assistant-citation"));
  assert.equal(host.snapshot("tab-two").activeThreadId, "second"); assert.equal(host.snapshot("tab-three").activeThreadId, "second");
  await third.getByRole("textbox", { name: "Message", exact: true }).focus();
  await third.waitForFunction(() => !CSS.highlights?.has("t3-assistant-citation"));
  await selectInView(third, "third");
  await third.locator(".chat-heading strong").filter({ hasText: "third conversation" }).waitFor();
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft in third tab");
  console.log("PASS: mouse-selected assistant quotes across inline formatting, optional comments, cancel/edit, independent draft contexts, scoped file references and exact send payloads; provider-instance search, favorites, keyboard selection, effort, legacy and unavailable models.");
  for (const [index, page] of pages.entries()) await page.screenshot({ path: `${evidence}/tab-${index + 1}.png` });
  const [connectionsBeforeReconnect, shellsBeforeReconnect] = [client.connections, client.shellStarts];
  await sidebarRequest("reconnect");
  await manager.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some((entry) => entry.method === "reconnect"));
  await manager.getByRole("complementary", { name: "Sessions", exact: true }).waitFor();
  assert.equal(await manager.locator(".server-setup").count(), 0, "The ready connection returns directly to Sessions.");
  await second.getByRole("textbox", { name: "Message", exact: true }).waitFor();
  assert.equal(await second.locator(".chat-heading strong").textContent(), "second conversation");
  assert.equal(await second.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft after sending references");
  assert.equal(client.connections, connectionsBeforeReconnect + 1); assert.equal(client.shellStarts, shellsBeforeReconnect + 1);
  await first.close(); registry.remove("tab-one"); await host.removeView("tab-one");
  assert.equal(host.snapshot("tab-two").activeThreadId, "second");
  assert.equal(host.snapshot("tab-three").activeThreadId, "third");
  const contextTarget = manager.getByRole("button", { name: "third conversation", exact: true });
  await contextTarget.click({ button: "right" });
  await manager.getByRole("menuitem", { name: "Pin thread", exact: true }).click();
  await manager.waitForFunction(() => document.querySelector('[data-thread-id="third"] svg.lucide-pin'));
  assert.equal(host.snapshot("tab-two").activeThreadId, "second");
  await contextTarget.focus(); await contextTarget.press("Shift+F10");
  await manager.getByRole("menuitem", { name: "Rename thread", exact: true }).waitFor();
  await manager.keyboard.press("Escape"); assert.equal(await contextTarget.evaluate((node) => document.activeElement === node), true);
  await contextTarget.click({ button: "right" });
  await manager.getByRole("menuitem", { name: "Rename thread", exact: true }).click();
  await manager.getByRole("button", { name: "Renamed through history", exact: true }).waitFor();
  assert.equal(await third.locator(".chat-heading strong").textContent(), "Renamed through history");
  // Read state, snooze and auto-settle need a capable server; submenus open beside their item from keyboard and pointer.
  const configBeforeAttention = client.config;
  client.config = { ...client.config, environment: { ...client.config.environment, capabilities: { ...client.config.environment?.capabilities, threadSnooze: true, threadVisitedTracking: true, threadAutoSettleOptOut: true } } as NonNullable<typeof client.config.environment> };
  const finishedAt = DateTime.makeUnsafe(Date.now() - 1000);
  client.shell = { ...client.shell, snapshotSequence: client.shell.snapshotSequence + 1, threads: client.shell.threads.map((thread) => thread.id === "first"
    ? { ...thread, latestRunId: RunId.make("finished-run"), latestRunCompletedAt: finishedAt, lastVisitedAt: DateTime.makeUnsafe(Date.now() - 60_000) } : { ...thread, lastVisitedAt: DateTime.makeUnsafe(Date.now()) }) };
  client.shellHandler?.({ kind: "snapshot", snapshot: client.shell });
  const renamedTarget = manager.getByRole("navigation", { name: "Active conversations" }).locator('[data-thread-id="third"]');
  await manager.locator('[data-thread-id="first"] .thread-dot.done').waitFor();
  assert.equal(await manager.locator('[data-thread-id="first"] .thread-outcome.done').textContent(), "Done");
  assert.equal(await manager.locator('[data-thread-id="first"]').getAttribute("aria-description"), "Unread: finished");
  // Rows with nothing new keep the normal title colour; only the dot and status word mark what needs attention.
  assert.equal(await manager.locator('[data-thread-id="second"] .thread-dot').count(), 0);
  const titleColour = (id: string) => manager.locator(`[data-thread-id="${id}"] .thread-title`).evaluate((node) => getComputedStyle(node).color);
  assert.equal(await titleColour("second"), await manager.evaluate(() => getComputedStyle(document.querySelector(".session-list")!).color), "a read row's title keeps the list's own colour, not a muted one");
  await renamedTarget.click({ button: "right" });
  // Copy link sits in the menu itself, as in T3 0.1.17; the other values stay under Copy other.
  await manager.getByRole("menuitem", { name: "Copy link", exact: true }).waitFor();
  const copyItem = manager.getByRole("menuitem", { name: "Copy other", exact: true });
  await copyItem.focus(); await manager.keyboard.press("ArrowRight");
  await manager.getByRole("menu", { name: "Copy other", exact: true }).waitFor();
  assert.equal(await manager.evaluate(() => document.activeElement?.textContent), "Path");
  // Branch is absent without one.
  assert.deepEqual(await manager.getByRole("menu", { name: "Copy other", exact: true }).getByRole("menuitem").allTextContents(), ["Path", "Thread ID"]);
  await manager.keyboard.press("ArrowLeft");
  await manager.getByRole("menu", { name: "Copy other", exact: true }).waitFor({ state: "detached" });
  assert.equal(await copyItem.evaluate((node) => document.activeElement === node), true, "ArrowLeft returns to the parent item");
  await copyItem.press("ArrowRight"); await manager.keyboard.press("ArrowDown");
  assert.equal(await manager.evaluate(() => document.activeElement?.textContent), "Thread ID");
  await manager.keyboard.press("Escape"); await manager.keyboard.press("Escape");
  await manager.locator(".thread-actions-popup").waitFor({ state: "detached" });
  await renamedTarget.click({ button: "right" });
  for (const width of [240, 280]) {
    await manager.setViewportSize({ width, height: 820 });
    await renamedTarget.click({ button: "right" });
    const parent = manager.getByRole("menu", { name: /^Actions for / });
    const before = await parent.boundingBox();
    const rename = manager.getByRole("menuitem", { name: "Rename thread", exact: true });
    const target = (await rename.boundingBox())!;
    await manager.getByRole("menuitem", { name: "Snooze", exact: true }).hover();
    await manager.getByRole("menu", { name: "Snooze", exact: true }).waitFor();
    assert.deepEqual(await parent.boundingBox(), before);
    assert.equal(await manager.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.textContent, { x: target.x + target.width / 2, y: target.y + target.height / 2 }), "Rename thread", `${width}px: Snooze must not cover Rename`);
    await manager.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await manager.getByRole("menu", { name: "Snooze", exact: true }).waitFor({ state: "detached" });
    assert.deepEqual(await rename.boundingBox(), target);
    await manager.keyboard.press("Escape");
  }
  await manager.setViewportSize({ width: 360, height: 820 });
  await renamedTarget.click({ button: "right" });
  const parentMenu = manager.getByRole("menu", { name: /^Actions for / });
  const parentBefore = await parentMenu.boundingBox();
  const renameBefore = await manager.getByRole("menuitem", { name: "Rename thread", exact: true }).boundingBox();
  await manager.getByRole("menuitem", { name: "Snooze", exact: true }).hover();
  const snoozeMenu = manager.getByRole("menu", { name: "Snooze", exact: true });
  assert.equal((await snoozeMenu.getByRole("menuitem").allTextContents()).at(-1), "Custom…");
  const menuBox = (await manager.locator(".thread-actions-popup").first().boundingBox())!, submenuBox = (await snoozeMenu.boundingBox())!;
  assert.ok(submenuBox.x >= 0 && submenuBox.x + submenuBox.width <= (await manager.evaluate(() => innerWidth)), "the submenu stays inside a narrow sidebar");
  assert.deepEqual(await parentMenu.boundingBox(), parentBefore, "opening Snooze must not resize or move the parent");
  assert.ok(submenuBox.x >= menuBox.x + menuBox.width - 1 || submenuBox.x + submenuBox.width <= menuBox.x + 1, "Snooze opens beside the parent");
  await manager.getByRole("menuitem", { name: "Rename thread", exact: true }).hover();
  await snoozeMenu.waitFor({ state: "detached" });
  assert.deepEqual(await manager.getByRole("menuitem", { name: "Rename thread", exact: true }).boundingBox(), renameBefore, "Rename stays in place after passing Snooze");
  await manager.getByRole("menuitem", { name: "Auto-settle", exact: true }).hover();
  assert.equal(await manager.getByRole("menuitemradio", { name: "Enabled", exact: true }).getAttribute("aria-checked"), "true");
  await manager.screenshot({ path: `${evidence}/thread-menu-submenu.png` });
  await manager.getByRole("menuitem", { name: "Snooze", exact: true }).hover();
  await snoozeMenu.getByRole("menuitem", { name: /^In 1 hour/ }).click();
  await manager.getByRole("navigation", { name: "Active conversations" }).getByRole("button", { name: "Renamed through history", exact: true }).waitFor({ state: "detached" });
  const snoozedShelf = manager.locator(".history-shelf", { hasText: "Snoozed" });
  await snoozedShelf.locator("summary").click();
  // One hour by name, as this evening comes first between 17:00 and 18:00. T3 Code 0.1.10 counts clock minutes, so it reads "1h" (or "59m" once a minute turns).
  await snoozedShelf.locator('[data-thread-id="third"] .thread-snoozed').filter({ hasText: /wakes in (1h|59m)$/ }).waitFor();
  await manager.screenshot({ path: `${evidence}/sessions-unread-snoozed.png` });
  await snoozedShelf.getByRole("button", { name: "Renamed through history", exact: true }).click({ button: "right" });
  await manager.getByRole("menuitem", { name: "Wake thread", exact: true }).click();
  await manager.getByRole("navigation", { name: "Active conversations" }).getByRole("button", { name: "Renamed through history", exact: true }).waitFor();
  assert.deepEqual(client.commands.filter((command) => command.type === "thread.snooze" || command.type === "thread.unsnooze").map((command) => command.type), ["thread.snooze", "thread.unsnooze"]);
  client.config = configBeforeAttention;
  publishText(client, "third", "Response with a persisted run for forking", 3, { runId: RunId.make("fork-run") });
  await third.getByRole("button", { name: "Fork from this response", exact: true }).click();
  await third.locator(".chat-heading strong").filter({ hasText: "Fork of Renamed through history" }).waitFor();
  assert.equal(host.snapshot("tab-two").activeThreadId, "second");
  assert.equal(await second.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Draft after sending references");
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "");
  await third.getByText("Response with a persisted run for forking", { exact: true }).waitFor();
  const childId = host.snapshot("tab-three").activeThreadId!;
  const completedBeforeDelete = await third.evaluate(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.filter((entry) => entry.method === "threadAction").length);
  await third.getByRole("button", { name: "Thread actions", exact: true }).click();
  await third.getByRole("menuitem", { name: "Delete thread", exact: true }).click();
  await third.waitForFunction((count) => (window as unknown as { __completed: Array<{ method: string }> }).__completed.filter((entry) => entry.method === "threadAction").length > count, completedBeforeDelete);
  assert.equal(host.snapshot("tab-three").activeThreadId, childId, "Cancelled delete keeps the conversation");
  deleteConfirmed = true;
  await third.getByRole("button", { name: "Thread actions", exact: true }).click();
  await third.getByRole("menuitem", { name: "Delete thread", exact: true }).click();
  await third.locator(".chat-heading strong").filter({ hasText: "New conversation" }).waitFor();
  assert.equal(host.snapshot("tab-two").activeThreadId, "second");
  assert.equal(client.threadHandlers.has(childId), false);
  console.log("PASS: right-click and keyboard history menus target their row, native rename/cancelled delete preserve selections; response fork inherits history only in its own tab; confirmed delete releases the child's projection.");
  // New navigation, command menus and per-turn diffs use the same actual bridge.
  const weeklyResetAt = new Date(Date.now() + 7 * 24 * 3_600_000).toISOString();
  client.config = { providers: client.config.providers.map((provider) => ({ ...provider, workspaceSnapshots: [{ cwd: "/tmp/t3-vscode", checkedAt: "2026-10-06T12:00:00Z", slashCommands: [{ name: "compact", description: "Summarize the conversation" }], skills: [{ name: "Review", description: "Review code changes", path: "/tmp/review", enabled: true }] }],
    ...(provider.instanceId === "codex-personal" ? { usageLimits: { checkedAt: "2026-10-06T12:00:00Z", windows: [{ id: "weekly", kind: "weekly", label: "Weekly", usedPercent: 9, resetsAt: weeklyResetAt }] } } : {}) })) };
  client.onConfig?.(client.config as Parameters<NonNullable<typeof client.onConfig>>[0]);
  const accountSidebar = await browser.newPage({ viewport: { width: 360, height: 820 } });
  accountSidebar.on("pageerror", (error) => errors.push(error.message));
  await accountSidebar.goto(`http://127.0.0.1:${address.port}/?view=${SIDEBAR_VIEW_ID}`);
  await accountSidebar.locator(".dedicated-sessions").waitFor();
  assert.equal(await accountSidebar.locator(".account-usage").evaluate(element => (element as HTMLDetailsElement).open), false);
  await accountSidebar.locator(".account-usage > summary").click();
  await accountSidebar.getByRole("combobox", { name: "Usage provider" }).selectOption("group:codex");
  await accountSidebar.locator('.account-usage time[datetime="2026-10-06T12:00:00Z"]').waitFor();
  client.config = { ...client.config, providers: client.config.providers.map(provider => provider.instanceId === "codex-personal" ? { ...provider, usageLimits: { ...provider.usageLimits!, checkedAt: "2026-10-06T12:01:00Z" } } : provider) };
  const refreshesBefore = client.providerRefreshes.length;
  await accountSidebar.locator(".account-usage").getByRole("button", { name: "Refresh usage", exact: true }).click();
  await accountSidebar.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some((entry) => entry.method === "refreshUsage"));
  assert.equal(client.providerRefreshes.length, refreshesBefore + 1);
  await accountSidebar.locator('.account-usage time[datetime="2026-10-06T12:01:00Z"]').waitFor();
  assert.equal(await accountSidebar.locator(".account-usage").getByRole("button", { name: "Refresh usage", exact: true }).isEnabled(), true);
  // With no plan or source the update time joins the actions row rather than sitting alone.
  assert.deepEqual(await accountSidebar.evaluate(() => [document.querySelectorAll(".account-plan").length, document.querySelector(".account-usage [role=status]")?.parentElement?.className]), [0, "account-usage-update"]);
  const actionsAtRightEdge = () => accountSidebar.evaluate(() => {
    const row = document.querySelector(".account-usage-update")!.getBoundingClientRect(), meters = document.querySelector(".account-usage [aria-label='Status meters']")!.getBoundingClientRect();
    return Math.round(row.right - meters.right);
  });
  assert.equal(await actionsAtRightEdge(), 0, "Refresh and Status meters sit at the right edge");
  await accountSidebar.screenshot({ path: `${evidence}/sessions-usage-refresh.png` });
  // A local sign-in has a plan but no hub: the actions row then holds only the buttons, which must stay right-aligned.
  const configBeforePlan = client.config;
  client.config = { ...client.config, providers: client.config.providers.map((provider) => provider.instanceId === "codex-personal" ? { ...provider, auth: { ...provider.auth, label: "ChatGPT Plus" } } : provider) } as typeof client.config;
  client.onConfig?.(client.config as Parameters<NonNullable<typeof client.onConfig>>[0]);
  await accountSidebar.locator(".account-plan > p").filter({ hasText: "ChatGPT Plus" }).waitFor();
  assert.deepEqual(await accountSidebar.evaluate(() => [document.querySelectorAll(".account-source").length, document.querySelector(".account-usage [role=status]")?.parentElement?.className]), [0, "account-plan subtle"]);
  assert.equal(await actionsAtRightEdge(), 0, "Without a hub, Refresh and Status meters still sit at the right edge");
  client.config = configBeforePlan;
  client.onConfig?.(client.config as Parameters<NonNullable<typeof client.onConfig>>[0]);
  await accountSidebar.locator(".account-plan").waitFor({ state: "detached" });
  // Hub accounts join their provider: pooled by default, equal per-account bars on request, API-key probe errors silent.
  const hubChecked = Date.now();
  const hubTime = (hours: number) => new Date(hubChecked + hours * 3_600_000).toISOString();
  const hubWindow = (session: number, week: number, resetHours: number) => [
    { id: "five_hour", kind: "session" as const, label: "Session", usedPercent: session, resetsAt: hubTime(resetHours) },
    { id: "seven_day", kind: "weekly" as const, label: "Weekly", usedPercent: week, resetsAt: hubTime(144) },
  ];
  // A paired machine keeps the sidebar tabs reachable without an in-webview machine list.
  (client as unknown as { remoteStatuses: () => ReadonlyArray<object> }).remoteStatuses = () => [{ environmentId: "remote-fixture", label: "hungtien-x1yg5", httpBaseUrl: "https://hungtien-x1yg5.example.ts.net:8317", enabled: true, state: "connected", expiresAt: null }];
  const configBeforeHub = client.config;
  client.config = { ...client.config, providers: [...client.config.providers.map((provider) => provider.instanceId === "codex-personal" ? { ...provider, usageLimits: { checkedAt: hubTime(0), windows: [], unavailable: { reason: "probeFailed" as const, message: "Codex could not read usage (JSON-RPC -32600)." } } } : provider)],
    usageLimitSources: [{ id: "hub" as never, kind: "cliproxy", label: "CLI Proxy", checkedAt: hubTime(0), accounts: [
      { id: "a.json", driver: ProviderDriverKind.make("claudeAgent"), email: "a@example.test", plan: "Claude Subscription", usageLimits: { checkedAt: hubTime(0), windows: hubWindow(28, 60, 2) } },
      { id: "b.json", driver: ProviderDriverKind.make("claudeAgent"), email: "b@example.test", plan: "Claude Subscription", usageLimits: { checkedAt: hubTime(0), windows: hubWindow(72, 91, 3) } },
      { id: "c.json", driver: ProviderDriverKind.make("claudeAgent"), email: "c@example.test", plan: "Claude Subscription", usageLimits: { checkedAt: hubTime(0), windows: hubWindow(17, 8, 4) } },
    ] }] } as typeof client.config;
  client.onConfig?.(client.config as Parameters<NonNullable<typeof client.onConfig>>[0]);
  await accountSidebar.locator(".account-usage").getByText("unavailable").first().waitFor();
  assert.equal(await accountSidebar.locator(".account-usage .usage-notice").filter({ hasText: "-32600" }).count(), 0, "An API-key probe error stays silent");
  await accountSidebar.getByRole("combobox", { name: "Usage provider" }).selectOption({ label: "Claude · (3)" });
  await accountSidebar.getByText("Claude Subscription ×3", { exact: true }).waitFor();
  // Both choices share a row, the hub sits beside Refresh at the update time's size, and the update time is right-aligned beside the plan.
  const middle = async (selector: string) => { const box = await accountSidebar.locator(selector).first().boundingBox(); assert.ok(box, selector); return box.y + box.height / 2; };
  assert.ok(Math.abs(await middle("[aria-label='Usage provider']") - await middle("[aria-label='Multiple accounts']")) <= 1, "Provider and display choices share a row");
  assert.ok(Math.abs(await middle(".account-source") - await middle("[aria-label='Refresh usage']")) <= 1, "The hub sits beside Refresh");
  assert.ok(Math.abs(await middle(".account-plan > p") - await middle(".account-plan > [role=status]")) <= 2, "The update time shares the plan's row");
  assert.deepEqual(await accountSidebar.evaluate(() => {
    const source = document.querySelector(".account-source")!, status = document.querySelector(".account-plan > [role=status]")!, plan = document.querySelector(".account-plan")!;
    return [source.textContent, getComputedStyle(source).fontSize === getComputedStyle(status).fontSize, Math.round(plan.getBoundingClientRect().right - status.getBoundingClientRect().right)];
  }), ["CLI Proxy", true, 0]);
  // The folded chevron and title sit where a native view pane draws its twistie and title.
  const summaryBox = await accountSidebar.locator(".account-usage > summary").boundingBox(), titleBox = await accountSidebar.locator(".account-usage > summary > strong").boundingBox();
  assert.ok(summaryBox && titleBox && titleBox.x - summaryBox.x === 20, `Account & Usage title inset ${titleBox && summaryBox ? titleBox.x - summaryBox.x : "?"}px`);
  assert.equal(await accountSidebar.locator(".sidebar-front .env-row, .sidebar-front .environments").count(), 0);
  assert.equal(await accountSidebar.getByRole("dialog", { name: "Machines", exact: true }).count(), 0);
  await accountSidebar.getByText("61% left", { exact: true }).waitFor();
  await accountSidebar.screenshot({ path: `${evidence}/usage-hub-pooled.png` });
  await accountSidebar.getByRole("combobox", { name: "Multiple accounts" }).selectOption("perAccount");
  await accountSidebar.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some((entry) => entry.method === "setUsagePanelAccounts"));
  assert.equal(host.snapshot(SIDEBAR_VIEW_ID).usagePanelAccounts, "perAccount");
  const bars = accountSidebar.locator(".account-limit-account .account-limit-bar");
  assert.equal(await bars.count(), 6);
  const widths = await bars.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().width)));
  assert.equal(new Set(widths).size, 1, `Per-account bars share one length: ${widths}`);
  assert.match((await accountSidebar.locator(".account-limit-account").first().getAttribute("title")) ?? "", /^a@example\.test · 72% left/);
  await accountSidebar.screenshot({ path: `${evidence}/usage-hub-per-account.png` });
  client.config = { ...client.config, usageLimitSources: client.config.usageLimitSources!.map(source => ({
    ...source, accounts: source.accounts.map(account => ({
      ...account, usageLimits: { ...account.usageLimits, windows: account.usageLimits.windows.map(window =>
        window.kind === "session" ? { ...window, resetsAt: hubTime(-1) } : window) },
    })),
  })) };
  client.onConfig?.(client.config as Parameters<NonNullable<typeof client.onConfig>>[0]);
  const sessionUsage = accountSidebar.locator(".account-limit").filter({ has: accountSidebar.getByText("Session", { exact: true }) });
  await sessionUsage.getByText("Waiting to refresh", { exact: true }).first().waitFor();
  assert.equal(await sessionUsage.getByText("Waiting to refresh", { exact: true }).count(), 3);
  await accountSidebar.getByRole("combobox", { name: "Multiple accounts" }).selectOption("pooled");
  await sessionUsage.getByText("Waiting to refresh", { exact: true }).waitFor();
  assert.equal(await sessionUsage.getByRole("meter").count(), 0);
  client.config = configBeforeHub;
  client.onConfig?.(client.config as Parameters<NonNullable<typeof client.onConfig>>[0]);
  await accountSidebar.getByRole("combobox", { name: "Usage provider" }).selectOption("group:codex");
  await accountSidebar.locator(".account-usage > summary").click();
  client.pathEntries = { entries: [{ path: "src/example.ts", kind: "file" }, { path: "src/utils", kind: "directory" }], truncated: false };
  const input = second.getByRole("textbox", { name: "Message", exact: true });
  await input.fill("/");
  await second.getByRole("option").filter({ hasText: "/compact" }).waitFor();
  await second.getByRole("option").filter({ hasText: "/compact" }).click();
  assert.equal(await input.inputValue(), "/compact ");
  await input.fill("Please inspect @example");
  await second.getByRole("option").filter({ hasText: "example.ts" }).waitFor();
  // A chosen path is the same plain token an editor selection inserts, with a chip and a working click.
  await input.press("Enter"); assert.equal(await input.inputValue(), "Please inspect @src/example.ts ");
  // Enter still picks a suggestion when the send shortcut makes it a new-line key.
  sendShortcut = "mod-enter"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.endsWith(" · Enter for a new line"));
  await input.fill("Please inspect @example");
  await second.getByRole("option").filter({ hasText: "example.ts" }).waitFor();
  await input.press("Enter"); assert.equal(await input.inputValue(), "Please inspect @src/example.ts ");
  sendShortcut = "enter"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.includes("Shift+Enter for a new line"));
  await second.getByRole("button", { name: "src/example.ts", exact: true }).waitFor();
  assert.equal(client.pathSearches.at(-1)?.cwd, "/tmp/t3-vscode");
  await second.getByRole("button", { name: "Send message", exact: true }).click();
  await second.waitForFunction(() => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value === "");
  const pathMessage = client.commands.findLast((command) => command.type === "message.dispatch"); assert.ok(pathMessage);
  assert.equal(pathMessage.text, "Please inspect [@src/example.ts](file:///tmp/t3-vscode/src/example.ts)");
  await input.fill("/usage"); await second.getByRole("option").filter({ hasText: "/usage-limits" }).click();
  await accountSidebar.waitForFunction(() => (document.querySelector('.account-usage') as HTMLDetailsElement).open);
  await accountSidebar.getByText("91% left", { exact: true }).waitFor();
  assert.equal(host.snapshot("tab-two").activeThreadId, "second");
  assert.equal(await second.locator('.usage-panel, .usage-overlay').count(), 0);
  await accountSidebar.screenshot({ path: `${evidence}/usage-limits.png` });
  await input.fill("Draft survives navigation");
  client.searchMatches = { matches: [{ threadId: ThreadId.make("second"), projectId: ProjectId.make("project-v2"), source: "assistant", snippet: "Switch the model in the composer", messageCreatedAt: null }, { threadId: ThreadId.make("outside-thread"), projectId: ProjectId.make("outside"), source: "user", snippet: "model", messageCreatedAt: null }] };
  await accountSidebar.getByRole("textbox", { name: "Search threads" }).fill("model");
  await accountSidebar.locator('.thread[data-thread-id="second"] .thread-match').waitFor();
  assert.equal(await accountSidebar.locator('.thread[data-thread-id="outside-thread"]').count(), 0);
  await accountSidebar.screenshot({ path: `${evidence}/history-message-search.png` });
  await accountSidebar.getByRole("button", { name: "Clear search" }).click();
  await host.threadAction("first", "settle"); await host.threadAction("third", "archive");
  await accountSidebar.getByText("Settled", { exact: true }).click();
  await accountSidebar.locator('.history-shelf').filter({ hasText: "Settled" }).locator('[data-thread-id="first"]').waitFor();
  await accountSidebar.getByText("Archive", { exact: true }).click();
  await accountSidebar.locator('.history-shelf').filter({ hasText: "Archive" }).locator('[data-thread-id="third"]').waitFor();
  assert.equal(await accountSidebar.locator('.session-list [data-thread-id="first"], .session-list [data-thread-id="third"]').count(), 0);
  await accountSidebar.screenshot({ path: `${evidence}/history-separate-shelves.png` });
  assert.equal(await input.inputValue(), "Draft survives navigation");
  client.getSavedTurnDiff = async (range) => { client.savedDiffRequests.push(range); return turnPatch; };
  publishTurn(client, "second");
  await second.getByText("1 changed file", { exact: true }).click();
  await second.locator('.change-directory > summary').click();
  await second.getByRole("button", { name: "Open turn diff: src/example.ts" }).click();
  await second.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some((entry) => entry.method === "openTurnDiff"));
  assert.deepEqual(openedDiffs, [{ turn: 2, path: "src/example.ts", old: "before\n", current: "after\n" }]);
  assert.equal(client.savedDiffRequests[0]?.headRef, "refs/t3/checkpoints/second/2");
  assert.equal(await second.locator('.chat-header').evaluate((element) => element.getBoundingClientRect().height), 36);
  assert.equal(await second.locator('.chat-heading strong').evaluate((element) => getComputedStyle(element).fontSize), "14px");
  await second.screenshot({ path: `${evidence}/compact-header-turn-changes.png` });
  assert.equal(await second.locator('.turn-changes').count(), 1);
  assert.equal(await second.getByText(/edited before this response|Manual or other external edits/).count(), 0);
  const completedSummaries = () => second.evaluate(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.filter(entry => entry.method === "turnDiffSummary").length);
  const summaryCount = await completedSummaries();
  client.getSavedTurnDiff = async () => "";
  publishTurn(client, "second", 3);
  await second.waitForFunction((count) => (window as unknown as { __completed: Array<{ method: string }> }).__completed.filter(entry => entry.method === "turnDiffSummary").length > count, summaryCount);
  await second.locator('.turn-changes').waitFor({ state: "hidden" });
  assert.equal(await second.getByText(/No file changes|edited before this response/).count(), 0);
  client.findTurnBaseline = async () => null;
  const missingCount = await completedSummaries();
  publishTurn(client, "second", 4);
  await second.waitForFunction((count) => (window as unknown as { __completed: Array<{ method: string }> }).__completed.filter(entry => entry.method === "turnDiffSummary").length > count, missingCount);
  assert.equal(await second.locator('.turn-changes').count(), 0);
  client.findTurnBaseline = async () => "refs/t3/test/baseline";
  client.getSavedTurnDiff = async () => turnPatch;
  await second.getByText("1 changed file", { exact: true }).waitFor();
  assert.equal(await second.locator('.turn-changes').count(), 1);


  const repeated = turnFixture("second", 5);
  const finalCheckpointRow = repeated.visibleTurnItems[0]!;
  if (finalCheckpointRow.item.type !== "checkpoint") throw new Error("Expected checkpoint fixture");
  const intermediate = { ...finalCheckpointRow.item, id: TurnItemId.make("intermediate-changes"), checkpointId: repeated.checkpoints[4]!.id };
  client.getSavedTurnDiff = async () => turnPatch + turnPatch.replaceAll("src/example.ts", "src/other.ts");
  const repeatedProjection = {
    ...repeated, turnItems: [intermediate, finalCheckpointRow.item], visibleTurnItems: [
      { ...finalCheckpointRow, sourceItemId: intermediate.id, item: intermediate },
      { ...finalCheckpointRow, position: 1 },
    ],
  };
  client.threadHandlers.get("second")?.({ kind: "snapshot", snapshotSequence: 11, projection: {
    ...repeatedProjection, runs: repeatedProjection.runs.map(run => ({ ...run, status: "running" as const })),
  } });
  await second.locator('.turn-changes').waitFor({ state: "hidden" });
  // Completion changes only the run, not the checkpoint item's timestamp.
  client.threadHandlers.get("second")?.({ kind: "snapshot", snapshotSequence: 12, projection: repeatedProjection });
  await second.getByText("2 changed files", { exact: true }).click();
  assert.equal(await second.locator('.turn-changes').count(), 1);
  await second.locator('.change-directory > summary').click();
  await second.getByRole("button", { name: "Open turn diff: src/example.ts", exact: true }).waitFor();
  await second.getByRole("button", { name: "Open turn diff: src/other.ts", exact: true }).waitFor();

  await third.setViewportSize({ width: 300, height: 700 });
  await third.getByRole("textbox", { name: "Message", exact: true }).fill("/");
  await third.getByRole("option").filter({ hasText: "/skill:Review" }).waitFor();
  await third.screenshot({ path: `${evidence}/sidebar-slash-menu.png` });
  assert.equal(await third.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await third.keyboard.press("Escape");
  console.log("PASS: sessions-only sidebar, compact chat header, scoped message snippets, separate settlement/archive, keyboard slash and file menus, account-specific quota windows, adjacent-turn file diffs and narrow editor without overflow.");
  publishActivity(client, "second");
  await second.getByRole("button", { name: "Collapse queued messages" }).waitFor();
  await second.getByRole("button", { name: "Expand to-do list: 1 of 3 complete" }).click();
  await second.getByText("Read the source", { exact: true }).waitFor();
  const queuedPreviewFont = await second.locator('.queued-preview').first().evaluate((element) => getComputedStyle(element).fontSize);
  const composerDraftBeforeQueueEdit = await input.inputValue();
  await second.getByRole("button", { name: "Edit queued message", exact: true }).first().click();
  const queuedEditor = second.getByRole("textbox", { name: "Edit queued message", exact: true });
  const editorFont = (element: Element) => ({ fontSize: getComputedStyle(element).fontSize, lineHeight: getComputedStyle(element).lineHeight });
  const composerFont = await input.evaluate(editorFont);
  assert.equal(composerFont.fontSize, `${preferences.fontSizePrompt}px`);
  assert.deepEqual(await queuedEditor.evaluate(editorFont), composerFont);
  await queuedEditor.fill("Edited queued follow-up");
  await second.screenshot({ path: `${evidence}/queued-message-editor-font.png` });
  await second.getByRole("button", { name: "Save queued message" }).click();
  // The textarea already contains the edited text while saving disables the reorder buttons.
  await second.locator(".queued-preview").first().filter({ hasText: /^Edited queued follow-up$/ }).waitFor();
  assert.equal(await input.inputValue(), composerDraftBeforeQueueEdit);
  assert.equal(await second.locator('.queued-preview').first().evaluate((element) => getComputedStyle(element).fontSize), queuedPreviewFont);
  await second.getByRole("button", { name: "Reorder queued message" }).nth(1).press("ArrowUp");
  await second.waitForFunction(() => {
    const previews = document.querySelectorAll(".queued-preview");
    return previews[0]?.textContent === "Queued follow-up 2" && previews[1]?.textContent === "Edited queued follow-up";
  });
  assert.equal(await second.getByRole("combobox", { name: "Follow-up delivery" }).count(), 0);
  const submitFollowUp = async (page: Page, text: string, shortcut: string, mode: "auto" | "queue" | "steer") => {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    const dispatches = () => client.commands.filter((item) => item.type === "message.dispatch").length;
    const before = dispatches();
    await message.fill(text); await message.press(shortcut);
    await page.waitForFunction(() => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value === "");
    // The composer clears in the webview before the command reaches the host, so waiting only on
    // the empty field read the *previous* submission's dispatch under load and asserted its mode.
    const deadline = Date.now() + 10_000;
    while (dispatches() === before && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(dispatches() > before, `no message.dispatch arrived for ${JSON.stringify(text)}`);
    const command = client.commands.findLast((item) => item.type === "message.dispatch");
    assert.equal(command?.type, "message.dispatch");
    if (command?.type === "message.dispatch") {
      assert.equal(command.text, text);
      assert.equal(command.dispatchMode.type, mode === "queue" ? "queue_after_active" : "start_immediately");
      assert.equal(command.deliveryIntent, mode === "queue" ? undefined : mode);
    }
  };
  await submitFollowUp(second, "Queued from the editor", "Enter", "queue");
  await submitFollowUp(second, "Steering from the editor", "Control+Enter", "steer");
  await submitFollowUp(second, "Steering with the macOS modifier", "Meta+Enter", "steer");
  // When the send shortcut needs Ctrl/Cmd, it queues and adding Shift steers; Enter is a new line.
  sendShortcut = "mod-enter"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title") === "Ctrl+Enter to queue · Ctrl+Shift+Enter to steer · Enter for a new line");
  assert.equal(await second.locator(".composer-shortcuts").innerText(), "Ctrl+Enter to queue\nCtrl+Shift+Enter to steer");
  // A file menu with nothing to pick leaves the send chord to Send, as in T3 Code's composer.
  const fileEntries = client.pathEntries; client.pathEntries = { entries: [], truncated: false };
  await input.fill("Ask about @no-such-file");
  await second.getByRole("listbox", { name: "Composer suggestions" }).getByText("No matches.").waitFor();
  await submitFollowUp(second, "Ask about @no-such-file", "Control+Enter", "queue");
  client.pathEntries = fileEntries;
  await submitFollowUp(second, "Queued with the send modifier", "Control+Enter", "queue");
  await submitFollowUp(second, "Steered with Shift added", "Control+Shift+Enter", "steer");
  sendShortcut = "enter"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Enter to queue · Ctrl+Enter to steer"));
  // Send now for the first queued message (T3 Code #49707): Ctrl+Enter with nothing typed, Ctrl+Shift+Enter while
  // typing, and Ctrl+Enter with focus outside text fields; the first row shows the key caps.
  const queuedCount = () => second.evaluate(() => document.querySelectorAll(".queued-message").length);
  const resetQueue = async () => { publishActivity(client, "second"); await second.waitForFunction(() => document.querySelectorAll(".queued-message").length === 2); };
  const promoted = () => client.commands.filter((command) => command.type === "queued-message.promote-to-steer").length;
  assert.equal(await second.locator(".queue-keys").count(), 1);
  assert.equal(await second.locator(".queue-keys").innerText(), "Ctrl\n↵");
  assert.match((await second.getByRole("button", { name: "Send queued message now" }).first().getAttribute("title")) ?? "", /\(Ctrl\+Enter\)$/);
  let promotions = promoted();
  await input.fill(""); await input.press("Control+Enter");
  await second.waitForFunction(() => document.querySelectorAll(".queued-message").length === 1);
  assert.equal(promoted(), promotions + 1);
  await resetQueue(); promotions = promoted();
  await input.fill("Typing stays put"); await input.press("Control+Shift+Enter");
  await second.waitForFunction(() => document.querySelectorAll(".queued-message").length === 1);
  assert.equal(await input.inputValue(), "Typing stays put"); assert.equal(promoted(), promotions + 1);
  await resetQueue(); promotions = promoted();
  await input.fill("Kept while focus is elsewhere");
  await second.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await second.keyboard.press("Control+Enter");
  await second.waitForFunction(() => document.querySelectorAll(".queued-message").length === 1);
  assert.equal(await input.inputValue(), "Kept while focus is elsewhere"); assert.equal(promoted(), promotions + 1);
  await resetQueue(); promotions = promoted();
  // While the first queued message is open for editing, the composer's Ctrl+Enter neither sends its saved text nor skips it.
  await second.getByRole("button", { name: "Edit queued message", exact: true }).first().click();
  await second.getByRole("textbox", { name: "Edit queued message", exact: true }).fill("Edited, not saved");
  await input.fill(""); await input.press("Control+Enter");
  await second.getByRole("button", { name: "Cancel", exact: true }).click();
  await input.press("Control+Enter");
  await second.waitForFunction(() => document.querySelectorAll(".queued-message").length === 1);
  assert.equal(promoted(), promotions + 1, "only the press after the edit closed sent the head");
  await resetQueue();
  assert.equal(await queuedCount(), 2);
  await input.fill("Independent draft after queue actions");
  await second.screenshot({ path: `${evidence}/queue-and-running-tasks.png` });
  await host.selectThread("second", "tab-three");
  await third.getByRole("button", { name: "Collapse queued messages" }).waitFor();
  await submitFollowUp(third, "Queued from a narrow editor", "Enter", "queue");
  await submitFollowUp(third, "Steering from a narrow editor", "Control+Enter", "steer");
  await third.getByRole("textbox", { name: "Message", exact: true }).fill("Narrow editor queue draft");
  await third.screenshot({ path: `${evidence}/narrow-editor-queue-and-tasks.png` });
  assert.equal(await third.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await second.getByRole("button", { name: "Send queued message now" }).first().click();
  await third.waitForFunction(() => document.querySelectorAll('.queued-message').length === 1);
  await second.getByRole("button", { name: "Cancel queued message" }).click();
  await third.getByRole("button", { name: "Collapse queued messages" }).waitFor({ state: "hidden" });
  assert.equal(await input.inputValue(), "Independent draft after queue actions");
  assert.equal(await third.getByRole("textbox", { name: "Message", exact: true }).inputValue(), "Narrow editor queue draft");
  publishActivity(client, "second", false);
  // Since v0.2.4 the control is offered only for an idle or steerable turn, so an unsteerable
  // active turn removes it rather than showing it disabled.
  await second.waitForFunction(() => !document.querySelector('[aria-label="Send queued message now"]'));
  // Both waits above and the running placeholder were already true before this push (the turn was
  // running and the queue empty), so they proved nothing: Ctrl+Enter could land while the composer
  // still offered steering and correctly steered. The shortcut hint is the signal that changes: a
  // running, unsteerable turn offers "Enter to queue" with no steer shortcut. The queued fixture
  // messages reappearing confirms the push itself arrived.
  await second.waitForFunction(() => document.querySelectorAll('.queued-message').length === 2
    && document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Enter to queue · Shift+Enter") === true);
  await submitFollowUp(second, "Unsupported steering safely queues", "Control+Enter", "queue");
  assert.equal((await input.getAttribute("title"))?.includes("to steer"), false);
  publishTurn(client, "second");
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Enter to send"));
  await submitFollowUp(second, "Idle Enter sends immediately", "Enter", "auto");
  const lastSent = client.commands.findLast(command => command.type === "message.dispatch")!;
  const finished = turnFixture("second", 1);
  client.threadHandlers.get("second")!({ kind: "snapshot", snapshotSequence: 100, projection: { ...finished, runs: [{ ...finished.runs[0]!, userMessageId: MessageId.make(lastSent.messageId) }] } });
  await second.waitForFunction(() => document.querySelector<HTMLElement>('.message-text')?.title.startsWith("Enter to send"));
  // Ctrl+Enter in an idle session sends and opens the next session in this tab's History order (T3 Code #49032);
  // past the last one it opens a new chat instead of wrapping.
  const activeInHistory = async (title: string, active: boolean) => {
    await second.getByRole("button", { name: "History", exact: true }).click();
    const list = second.getByRole("dialog", { name: "History", exact: true }).getByRole("navigation", { name: "Active conversations" });
    await list.getByRole("button", { name: title, exact: true }).waitFor({ state: active ? "visible" : "detached" });
    await second.keyboard.press("Escape");
  };
  assert.equal(nextActiveSession(host.snapshot("tab-two").threads, "second"), null, "the fixture's second session is the last active one here");
  await submitFollowUp(second, "Idle Ctrl+Enter after the last session opens a new chat", "Control+Enter", "auto");
  const deadline = Date.now() + 10_000;
  while (!newChatTabs.includes("tab-two") && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(newChatTabs, ["tab-two"]);
  assert.equal(host.snapshot("tab-two").activeThreadId, "second");
  // Each idle send starts a run in the fixture; finishing it brings the composer back to its idle shortcuts.
  // Each idle send starts a run in the fixture; finishing it brings the composer back to its idle shortcuts.
  let snapshotSequence = 100;
  const finishLastSend = async () => {
    const sent = client.commands.findLast(command => command.type === "message.dispatch")!;
    const done = turnFixture("second", 1);
    client.threadHandlers.get("second")!({ kind: "snapshot", snapshotSequence: ++snapshotSequence, projection: { ...done, runs: [{ ...done.runs[0]!, userMessageId: MessageId.make(sent.messageId) }] } });
    await second.waitForFunction(() => !document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.includes(" to queue"));
  };
  await finishLastSend();
  // Pinned sessions lead the list, so pinning this one and reopening a settled one puts that one next.
  await host.threadAction("second", "pin"); await host.threadAction("first", "unsettle"); await activeInHistory("first conversation", true);
  assert.equal(nextActiveSession(host.snapshot("tab-two").threads, "second"), "first");
  await submitFollowUp(second, "Idle Ctrl+Enter sends and opens the next session", "Control+Enter", "auto");
  await second.waitForFunction(() => document.querySelector(".chat-main")?.getAttribute("data-thread-id") === "first");
  assert.equal(host.snapshot("tab-two").activeThreadId, "first"); assert.equal(client.commands.findLast((command) => command.type === "message.dispatch")?.threadId, "second");
  await host.selectThread("second", "tab-two");
  await second.waitForFunction(() => document.querySelector(".chat-main")?.getAttribute("data-thread-id") === "second");
  await finishLastSend();
  await host.threadAction("first", "settle"); await host.threadAction("second", "unpin"); await activeInHistory("first conversation", false);
  // Send shortcut modes while idle: Enter inserts a new line (continuing lists, one undo step) until the mode sends.
  const dispatchCount = () => client.commands.filter((item) => item.type === "message.dispatch").length;
  const valueIs = (value: string) => second.waitForFunction((value) => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value === value, value);
  sendShortcut = "mod-enter"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Ctrl+Enter to send · Enter for a new line"));
  let before = dispatchCount();
  await input.fill("First line"); await input.press("End"); await input.press("Enter"); await valueIs("First line\n");
  await input.fill("1. First"); await input.press("End"); await input.press("Enter"); await valueIs("1. First\n2. ");
  await input.press("Control+z"); await valueIs("1. First");
  assert.equal(dispatchCount(), before, "Enter must not send when the send shortcut needs Ctrl/Cmd");
  await submitFollowUp(second, "Ctrl+Enter sends in the always mode", "Control+Enter", "auto"); await finishLastSend();
  sendShortcut = "mod-enter-multiline"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Enter to send · Shift+Enter"));
  await submitFollowUp(second, "One line still sends with Enter", "Enter", "auto"); await finishLastSend();
  before = dispatchCount();
  await input.fill("Two"); await input.press("End"); await input.press("Shift+Enter"); await input.pressSequentially("lines"); await valueIs("Two\nlines");
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Ctrl+Enter to send · Enter for a new line"));
  await input.press("Enter"); await valueIs("Two\nlines\n");
  assert.equal(dispatchCount(), before, "Enter must not send a multi-line prompt in the multiline mode");
  await submitFollowUp(second, "Several\nlines send with Ctrl+Enter", "Control+Enter", "auto"); await finishLastSend();
  sendShortcut = "enter"; host.refreshAppearance();
  await second.waitForFunction(() => document.querySelector('[aria-label="Message"]')?.getAttribute("title")?.startsWith("Enter to send"));
  console.log("PASS: Enter queues and Ctrl/Cmd+Enter steers in wide/narrow editor chat, unsupported steering queues, idle Enter sends and idle Ctrl+Enter sends and opens the next session, Ctrl+Enter/Ctrl+Shift+Enter send the first queued message now with key caps shown, each send-shortcut mode sends, queues, steers and inserts new lines (with list continuation and one-step undo) as configured; queued-message editing, reordering and promotion/cancellation preserve independent drafts.");
  }
  if (!process.argv.includes("--tasks-only")) {
    await checkSessionFind(pages[1]!, pages[2]!, selectInView);
    await verifyResponseLayout(pages[1]!, host, client, evidence);
    await verifyStreamingLayout(pages[1]!, host, client, evidence);
  }
  await verifyScheduledTasks(manager, pages[1]!, pages[2]!, host, client, taskOrigins, evidence);
  const task = host.snapshot().scheduledTasks!.tasks.find(task => task.title.trim())!;
  assert.ok(task);
  const taskPage = await browser.newPage({ viewport: { width: 820, height: 700 } });
  const taskRequest = { projectId: task.projectId, taskId: task.id };
  registry.postWhenReady("task-tab-one", Events.editScheduledTask, taskRequest);
  await taskPage.goto(`http://127.0.0.1:${address.port}/?view=task-tab-one`);
  await taskPage.getByRole("textbox", { name: "Task name", exact: true }).fill("Unsaved tab edit");
  await taskPage.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some(entry => entry.method === "keepTab"));
  assert.ok(keptTabs.includes("task-tab-one"), "Task editing keeps its preview tab open");
  await manager.bringToFront(); await manager.getByRole("tab", { name: "Sessions", exact: true }).click();
  await taskPage.bringToFront();
  assert.equal(await taskPage.getByRole("textbox", { name: "Task name", exact: true }).inputValue(), "Unsaved tab edit");
  // Reloading the webview restores the edit from its own persisted state.
  registry.postWhenReady("task-tab-one", Events.editScheduledTask, taskRequest);
  await taskPage.reload();
  assert.equal(await taskPage.getByRole("textbox", { name: "Task name", exact: true }).inputValue(), "Unsaved tab edit");
  await taskPage.getByRole("button", { name: "Cancel", exact: true }).click();
  await taskPage.waitForFunction(() => (window as unknown as { __completed: Array<{ method: string }> }).__completed.some(entry => entry.method === "closeTaskTab"));
  assert.ok(closedTaskTabs.includes("task-tab-one"));
  assert.notEqual(client.scheduledTasks.find(item => item.id === task.id)!.title, "Unsaved tab edit", "Cancel never saves");
  await taskPage.close();
  console.log("PASS: task editor tab promotes on edit, preserves its draft across sidebar navigation/reload, and Cancel closes without saving.");
  }
  assert.deepEqual(errors, []);
  if (!process.argv.includes("--composer-undo-only")) {
    if (!process.argv.includes("--responses-only") && !process.argv.includes("--streaming-only")) console.log("PASS: independent conversations and drafts, workspace scope, streaming, reconnect and closing; native settings, shared live preferences, renderer reload, reset, external edits and narrow sidebar.");
    console.log(`Screenshots: ${evidence}`);
  }
} catch (error) {
  console.error("Browser errors:", errors);
  console.error("Search state:", ["tab-two", "tab-three"].map(id => { const state = host.snapshot(id); return { id, thread: state.activeThreadId, query: state.sessionSearch?.query, total: state.sessionSearch?.total, scanning: state.sessionSearch?.scanning, error: state.sessionSearch?.error }; }));
  if (debugPages[1]) await debugPages[1].screenshot({ path: `${evidence}/search-failure.png` });
  if (debugPages[2]) {
    console.error(await debugPages[2].evaluate(() => ({ thread: document.querySelector(".chat-main")?.getAttribute("data-thread-id"), notice: document.querySelector(".citation-source-notice")?.textContent,
      sources: [...document.querySelectorAll<HTMLElement>("[data-assistant-citation-source]")].map((source) => ({ data: { ...source.dataset }, text: source.textContent, visible: source.getBoundingClientRect().height })), highlights: [...CSS.highlights.keys()] })));
    await debugPages[2].screenshot({ path: `${evidence}/citation-source-failure.png` });
  }
  throw error;
} finally {
  await browser?.close();
  server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve()));
  await host.dispose();
}
