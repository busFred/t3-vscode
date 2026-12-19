/**
 * T3 0.1.17 "Continue on another machine…" for a No project chat, in real VS Code (`verify-edh.mjs
 * --move-only`, an empty window so No project chats are listed). Prepare the source home with
 * `scripts/prepare-move-fixture.ts`. With `--expect-hidden` (a server before 0.1.17) the action
 * must be absent; otherwise it must appear, list the linked machine natively and complete the move.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyNativeMove({ home, workbench, sidebar, expectHidden }) {
  const { threadId } = JSON.parse(await readFile(join(home, 'move-fixture.json'), 'utf8'));
  await sidebar.wait('document.querySelector(".dedicated-sessions")', 60_000);
  const row = `.thread[data-thread-id="${threadId}"]`;
  await sidebar.wait(`document.querySelector(${JSON.stringify(row)})`, 60_000);
  const click = async (selector, button = 'left') => {
    await workbench.bringToFront();
    await sidebar.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest'})`);
    await sidebar.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const inner = await sidebar.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: innerWidth, h: innerHeight }; })()`);
    const frames = await workbench.locator('iframe.webview').evaluateAll((elements) => elements.filter(element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden' && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
    }).map(element => { const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
    const frame = frames.filter(box => Math.abs(box.width - inner.w) < 2 && Math.abs(box.height - inner.h) < 2).sort((a, b) => a.x - b.x)[0];
    assert.ok(frame, `webview frame for ${selector}`);
    await workbench.mouse.click(frame.x + inner.x, frame.y + inner.y, { button });
  };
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
}
