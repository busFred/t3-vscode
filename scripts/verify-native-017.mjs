/**
 * T3 0.1.17 features in real VS Code (`verify-edh.mjs --t3-017-only`): a pasted API key through the
 * OS clipboard is secured into a server file with one-step undo, Ctrl+Shift+, / Ctrl+Shift+. step
 * effort in a chat tab and the secondary sidebar but not from a text editor, and broadcast mode
 * masks VS Code's own Quick Pick text. Needs a server that offers `secrets.storePasted`.
 */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';

const message = 'textarea[aria-label="Message"]';
const KEY = `sk-or-v1-${'0123456789abcdef'.repeat(4)}`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function verifyNative017(options) {
  const server = createServer((_request, response) => response.end('<!doctype html><title>Clipboard fixture</title>'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser, clipboard;
  try {
    assert.ok(options.environment?.DISPLAY, 'Use the same isolated display as VS Code for clipboard verification');
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', headless: false, args: ['--no-sandbox'], env: options.environment });
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    clipboard = await context.newPage();
    await clipboard.goto(`http://127.0.0.1:${server.address().port}`);
    await run({ ...options, clipboard });
  } finally {
    // The isolated display's clipboard holds only fixture text; clear it rather than leave a key there.
    try { await clipboard?.bringToFront(); await clipboard?.evaluate(() => navigator.clipboard.writeText('')); } catch { /* the display is torn down next */ }
    await browser?.close(); await new Promise((resolve) => server.close(resolve));
  }
}

async function run({ home, workbench, sidebar, findWebview, runCommand, clipboard }) {
  await sidebar.wait('document.querySelector(".dedicated-sessions")', 60_000);
  const click = async (view, selector) => {
    await workbench.bringToFront();
    await view.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest'})`);
    await view.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const inner = await view.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: innerWidth, h: innerHeight }; })()`);
    const frames = await workbench.locator('iframe.webview').evaluateAll((elements) => elements.filter(element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden' && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
    }).map(element => { const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
    const frame = frames.filter(box => Math.abs(box.width - inner.w) < 2 && Math.abs(box.height - inner.h) < 2).sort((a, b) => a.x - b.x)[0];
    assert.ok(frame, `webview frame for ${selector}`);
    await workbench.mouse.click(frame.x + inner.x, frame.y + inner.y);
  };
  const value = (view) => view.evaluate(`document.querySelector('${message}').value`);
  const expected = async (view, text) => {
    try { await view.wait(`document.querySelector('${message}').value === ${JSON.stringify(text)}`, 8_000); }
    catch { throw new Error(`Expected ${JSON.stringify(text)}, got ${JSON.stringify(await value(view))}`); }
  };
  const effort = (view) => view.evaluate(`document.querySelector('.model-trigger')?.dataset.effort ?? ''`);
  const openReferenceFile = async () => {
    const file = workbench.locator('.tab').filter({ has: workbench.locator('.label-name').filter({ hasText: /^undo-reference\.ts$/ }) }).first();
    if (await file.count()) await file.click();
    else {
      await runCommand('Go to File...');
      await workbench.locator('.quick-input-widget input').filter({ visible: true }).fill(join(home, 'workspace/undo-reference.ts'));
      await workbench.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'undo-reference.ts' }).first().waitFor();
      await workbench.keyboard.press('Enter');
    }
    await workbench.locator('.editor-instance .view-lines').filter({ visible: true }).first().click();
  };
  const stepsEffort = async (view, label) => {
    await click(view, message);
    await view.wait(`document.activeElement === document.querySelector('${message}')`);
    const before = await effort(view);
    assert.ok(before, `${label}: the chat's model shows an effort level`);
    await workbench.keyboard.press('Control+Shift+Period');
    await view.wait(`(document.querySelector('.model-trigger')?.dataset.effort ?? '') !== ${JSON.stringify(before)}`, 8_000);
    const raised = await effort(view);
    await workbench.keyboard.press('Control+Shift+Comma');
    await view.wait(`document.querySelector('.model-trigger')?.dataset.effort === ${JSON.stringify(before)}`, 8_000);
    console.log(`PASS: ${label}: Ctrl+Shift+. raised effort ${before} → ${raised}; Ctrl+Shift+, lowered it back`);
    return before;
  };

  await writeFile(join(home, 'workspace/undo-reference.ts'), 'const undoReference = 1;\n');
  await openReferenceFile();
  await click(sidebar, 'button[aria-label="New thread"]');
  const chat = await findWebview('panel');
  await chat.wait(`document.querySelector('${message}') && document.querySelector('.model-trigger')?.dataset.effort`, 60_000);

  // Effort shortcuts in a chat tab, and not from a text editor.
  const level = await stepsEffort(chat, 'chat tab');
  await openReferenceFile();
  await workbench.keyboard.press('Control+End');
  const source = await readFile(join(home, 'workspace/undo-reference.ts'), 'utf8');
  // VS Code keeps its own editor bindings for these keys (Ctrl+Shift+. opens the breadcrumb picker).
  for (const key of ['Control+Shift+Period', 'Escape', 'Control+Shift+Comma', 'Escape']) { await workbench.keyboard.press(key); await pause(300); }
  await pause(1200);
  assert.equal(await effort(chat), level, 'effort shortcuts in a text editor leave the chat alone');
  assert.equal(await readFile(join(home, 'workspace/undo-reference.ts'), 'utf8'), source, 'and do not edit the file');
  console.log('PASS: effort shortcuts do nothing to the chat from a focused text editor');

  // A pasted key through the real OS clipboard becomes a chip, then a server file reference; each edit undoes in one step.
  await workbench.locator('.tab').filter({ has: workbench.locator('.label-name').filter({ hasText: /^New thread$/ }) }).first().click();
  await chat.wait('document.visibilityState === "visible"', 10_000).catch(() => undefined);
  await click(chat, message);
  await chat.evaluate(`(() => { const input = document.querySelector('${message}'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ''); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await workbench.keyboard.type('Before key.', { delay: 30 });
  await expected(chat, 'Before key.');
  await clipboard.bringToFront();
  await clipboard.evaluate((text) => navigator.clipboard.writeText(text), `\nNOTE=1\nOPENROUTER_API_KEY=${KEY}`);
  await workbench.bringToFront();
  await click(chat, message);
  await workbench.keyboard.press('Control+End');
  await workbench.keyboard.press('Control+v');
  await chat.wait(`document.querySelector('.pasted-keys')`, 10_000);
  await expected(chat, 'Before key.\nNOTE=1\n');
  assert.ok(!(await value(chat)).includes(KEY), 'the key never enters the draft');
  await workbench.keyboard.press('Control+z'); await expected(chat, 'Before key.');
  await workbench.keyboard.press('Control+y'); await expected(chat, 'Before key.\nNOTE=1\n');
  await click(chat, '.pasted-keys-secure');
  await chat.wait(`!document.querySelector('.pasted-keys')`, 30_000);
  const secured = await value(chat);
  const file = /^Before key\.\nNOTE=1\nOPENROUTER_API_KEY \(saved in `([^`]+[\\/]secrets[\\/]files[\\/][0-9a-f]{32})`; read it inside commands and never print it\) $/.exec(secured)?.[1];
  assert.ok(file, `secured reference: ${JSON.stringify(secured)}`);
  assert.equal((await readFile(file, 'utf8')).trim(), KEY, 'the server stored the key in the referenced file');
  await click(chat, message);
  await workbench.keyboard.press('Control+z'); await expected(chat, 'Before key.\nNOTE=1\n');
  await workbench.keyboard.press('Control+y'); await expected(chat, secured);
  await workbench.keyboard.press('Control+Shift+z'); await expected(chat, secured);
  console.log('PASS: an OS-clipboard key paste becomes a chip, is secured to a server file, and each edit undoes and redoes in one step');

  // Broadcast mode masks VS Code's own Quick Pick text, and turning it off restores it.
  await chat.evaluate(`(() => { const input = document.querySelector('${message}'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ''); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  // F1 reaches the Command Palette from the workbench, not from inside a webview.
  const quickInput = workbench.locator('.quick-input-widget').filter({ visible: true });
  const threadActionsTitle = async () => {
    await openReferenceFile();
    await runCommand('T3 VSCode: Thread Actions');
    await quickInput.waitFor();
    // VS Code shows the picker before it fills in the title.
    const title = await quickInput.locator('.quick-input-title').filter({ hasText: /\S/ }).textContent();
    for (let attempt = 0; attempt < 5 && await quickInput.count(); attempt++) { await workbench.keyboard.press('Escape'); await pause(500); }
    await quickInput.waitFor({ state: 'hidden' });
    return title ?? '';
  };
  const email = 'ada@example.com';
  await openReferenceFile();
  await runCommand('T3 VSCode: Thread Actions');
  await quickInput.locator('input').fill('Rename thread');
  await workbench.keyboard.press('Enter');
  await quickInput.locator('input').fill(`Mail ${email}`);
  await workbench.keyboard.press('Enter');
  await sidebar.wait(`[...document.querySelectorAll('.thread-title')].some(node => node.textContent.includes(${JSON.stringify(email)}))`, 15_000);
  // Thread Actions acts on the Sessions selection, which need not be the open tab: open the renamed chat from its row.
  const renamed = await sidebar.evaluate(`[...document.querySelectorAll('.thread')].find(row => row.querySelector('.thread-title')?.textContent.includes(${JSON.stringify(email)}))?.dataset.threadId`);
  await click(sidebar, `.thread[data-thread-id="${renamed}"]`);
  await workbench.locator('.tab .label-name').filter({ hasText: `Mail ${email}` }).first().waitFor();
  const plain = await threadActionsTitle();
  await openReferenceFile();
  await runCommand('T3 VSCode: Toggle Broadcast Mode (Beta)');
  await sidebar.wait('CSS.highlights.get("broadcast")?.size > 0', 10_000);
  const masked = await threadActionsTitle();
  // VS Code draws the editor tab title (and its hover) from the panel title, outside any webview.
  const tabLabel = workbench.locator('.tab .label-name').filter({ hasText: /^Mail / }).first();
  await tabLabel.waitFor();
  const maskedTab = await tabLabel.textContent();
  await openReferenceFile();
  await runCommand('T3 VSCode: Toggle Broadcast Mode (Beta)');
  await sidebar.wait('!CSS.highlights.has("broadcast")', 10_000);
  const restored = await threadActionsTitle();
  const restoredTab = await workbench.locator('.tab .label-name').filter({ hasText: /^Mail / }).first().textContent();
  assert.equal(plain, `Mail ${email}`);
  assert.equal(masked, 'Mail •••••', 'the native Quick Pick title is masked while broadcasting');
  assert.equal(restored, plain, 'turning broadcast mode off shows the title again');
  assert.equal(maskedTab, 'Mail •••••', 'the editor tab title is masked while broadcasting');
  assert.equal(restoredTab, plain, 'and shown again when it is off');
  console.log(`PASS: broadcast mode from the Command Palette paints over the Sessions row and masks the native Thread Actions title (${JSON.stringify(masked)}) and editor tab title (${JSON.stringify(maskedTab)}), and turning it off restores them`);

  // The secondary sidebar chat takes the same shortcuts. Close the chat tab so Ctrl+K reveals T3 Chat there.
  const chatTabs = workbench.locator('.tab').filter({ has: workbench.locator('.label-name').filter({ hasText: new RegExp(`^(New thread|Mail ${email.replace('.', '\\.')})$`) }) });
  while (await chatTabs.count()) {
    const chatTab = chatTabs.first();
    await chatTab.hover();
    await chatTab.locator('.tab-actions .action-label[aria-label^="Close"]').click();
    await pause(500);
  }
  const settingsPath = join(home, 'workspace/.vscode/settings.json');
  const original = await readFile(settingsPath, 'utf8');
  try {
    await writeFile(settingsPath, JSON.stringify({ ...JSON.parse(original), 't3-vscode.chatLocation': 'secondarySideBar', 't3-vscode.fontSizePrompt': 15 }));
    await sidebar.wait('document.documentElement.style.getPropertyValue("--font-size-prompt") === "15px"');
    await openReferenceFile();
    await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('Shift+End');
    await workbench.keyboard.press('Control+k');
    const side = await findWebview('panel');
    await side.wait(`document.body.dataset.secondaryChat === "true" && document.querySelector('${message}') && document.querySelector('.model-trigger')?.dataset.effort`, 30_000);
    await stepsEffort(side, 'secondary sidebar chat');
  } finally { await writeFile(settingsPath, original); }
}
