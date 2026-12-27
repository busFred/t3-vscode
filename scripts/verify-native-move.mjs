/**
 * T3 0.1.17 "Continue on another machine…" for a No project chat, in real VS Code (`verify-edh.mjs
 * --move-only`, an empty window so No project chats are listed). Prepare the source home with
 * `scripts/prepare-move-fixture.ts`. With `--expect-hidden` (a server before 0.1.17) the action
 * must be absent; otherwise it must appear, list the linked machine natively and complete the move. With
 * `--type-first` the chat is started in this window instead: New thread, GPT-6 Luna low, a typed first message
 * and a follow-up in the same chat, then the move (the source home needs only the link from the fixture).
 */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyNativeMove({ home, workbench, sidebar, findWebview, chooseLiveTestModel, expectHidden, typeFirst }) {
  await sidebar.wait('document.querySelector(".dedicated-sessions")', 60_000);
  const clickIn = async (view, selector, button = 'left') => {
    await workbench.bringToFront();
    await view.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
    await view.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const inner = await view.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: innerWidth, h: innerHeight }; })()`);
    const frames = await workbench.locator('iframe.webview').evaluateAll((elements) => elements.filter(element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden' && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
    }).map(element => { const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
    const frame = frames.filter(box => Math.abs(box.width - inner.w) < 2 && Math.abs(box.height - inner.h) < 2).sort((a, b) => a.x - b.x)[0];
    assert.ok(frame, `webview frame for ${selector}`);
    await workbench.mouse.click(frame.x + inner.x, frame.y + inner.y, { button });
  };
  const click = (selector, button = 'left') => clickIn(sidebar, selector, button);
  let threadId;
  if (typeFirst) {
    const message = '.composer-field [aria-label="Message"]';
    await click('button[aria-label="New thread"]');
    const chat = await findWebview('panel');
    await chat.wait(`document.querySelector('${message}')`, 60_000);
    assert.equal(await chat.evaluate('document.querySelector(".chat-heading .project-label")?.textContent'), 'No project', 'an empty window starts a No project chat');
    assert.equal(await chat.evaluate('document.querySelector(".chat-main")?.dataset.threadId ?? ""'), '', 'no thread exists before the first message');
    await chooseLiveTestModel(chat);
    const send = async (text, replies) => {
      await clickIn(chat, message);
      await chat.wait(`document.activeElement === document.querySelector('${message}')`, 10_000);
      await workbench.keyboard.type(text, { delay: 20 });
      await workbench.keyboard.press('Enter');
      await chat.wait(`document.querySelector(".chat-main")?.dataset.threadId && document.querySelectorAll(".assistant-message").length >= ${replies} && !document.querySelector(".stop-button")`, 240_000);
    };
    await send('Reply with exactly OK.', 1);
    threadId = await chat.evaluate('document.querySelector(".chat-main").dataset.threadId');
    await send('Reply with exactly OK again.', 2);
    console.log(`PASS: a No project chat typed in this window started on its first message (${threadId}) and took a follow-up`);
  } else {
    threadId = JSON.parse(await readFile(join(home, 'move-fixture.json'), 'utf8')).threadId;
  }
  const row = `.thread[data-thread-id="${threadId}"]`;
  await sidebar.wait(`document.querySelector(${JSON.stringify(row)})`, 60_000);
  await click(row, 'right');
  await sidebar.wait('document.querySelector(".thread-actions-popup")', 10_000);
  const items = await sidebar.evaluate('[...document.querySelectorAll(".thread-actions-popup.thread-actions-root button")].map(button => button.textContent.trim())');
  const offered = items.includes('Continue on another machine…');
  if (expectHidden) {
    assert.equal(offered, false, `a server before 0.1.17 must not offer the move: ${JSON.stringify(items)}`);
    console.log(`PASS: on this server the No project chat's menu has no "Continue on another machine…" (${items.length} items)`);
    await workbench.keyboard.press('Escape');
    return;
  }
  assert.ok(offered, `the No project chat's menu offers the move: ${JSON.stringify(items)}`);
  await sidebar.evaluate('[...document.querySelectorAll(".thread-actions-popup.thread-actions-root button")].find(button => button.textContent.trim() === "Continue on another machine…").dataset.verifyTarget = "move"');
  await click('[data-verify-target="move"]');
  const quickInput = workbench.locator('.quick-input-widget').filter({ visible: true });
  await quickInput.waitFor({ timeout: 30_000 });
  const title = await quickInput.locator('.quick-input-title').textContent();
  const rows = await quickInput.locator('.quick-input-list .monaco-list-row').allTextContents();
  console.log(`Machine pick: ${JSON.stringify(title)} rows ${JSON.stringify(rows)}`);
  assert.match(title ?? '', /^Continue ".+" on another machine$/);
  assert.equal(rows.length, 1, 'the linked machine is the one choice');
  await workbench.keyboard.press('Enter');
  const toast = workbench.locator('.notifications-toasts .notification-list-item-message').filter({ hasText: /now continues on|Moving "/ });
  await toast.first().waitFor({ timeout: 180_000 });
  console.log(`PASS: the No project chat offered "Continue on another machine…", listed the linked machine natively, and moved: ${JSON.stringify(await toast.first().textContent())}`);
  if (typeFirst) await writeFile(join(home, 'move-fixture.json'), JSON.stringify({ threadId }));
}
