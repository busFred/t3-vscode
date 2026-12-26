import assert from 'node:assert/strict';

/** A page opens large without starting again, and a resting pointer shows a picture larger. Neither exists without fork features. */
export async function verifyForkMedia(page, evidence) {
  const original = await page.evaluate(() => window.__state);
  await page.evaluate(() => {
    const now = new Date().toISOString(), id = window.__state.activeThreadId, picture = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="320"><rect width="500" height="320" fill="#2a6db0"/></svg>')}`;
    const item = (index, type, more) => ({ key: `m${index}`, sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: `m${index}`, threadId: id, ordinal: index, type, runId: 'media', nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: now, completedAt: now, updatedAt: now, status: 'completed', ...more } });
    window.__media = [item(0, 'assistant_message', { messageId: 'm0', streaming: false, text: `![picture](${picture})` }), item(1, 'dynamic_tool', { toolName: 'html_render', input: {}, output: { htmlRender: { attachmentId: 'page', title: 'Page', height: 200 } } })];
    window.__loads = 0; document.addEventListener('load', event => { if (event.target instanceof HTMLIFrameElement) window.__loads++; }, true);
    window.__replace({ transcript: window.__media, pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null }, fork: undefined });
  });
  const image = page.locator('.transcript-list img.chat-media'), visual = page.locator('.html-visual').filter({ has: page.locator('iframe') }), large = visual.getByRole('button', { name: 'Open visualization large' });
  await image.waitFor(); await visual.waitFor(); await page.waitForFunction(() => window.__loads > 0);
  const shrink = () => image.evaluate(element => { element.style.maxHeight = '100px'; }), away = () => page.mouse.move(2, 2);
  await shrink(); await image.hover(); await page.waitForTimeout(900);
  assert.equal(await page.locator('.hover-preview').count(), 0); assert.equal(await large.count(), 0); await away();
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] } }));
  await large.waitFor(); await page.waitForTimeout(300); await page.evaluate(() => { window.__loads = 0; });
  const height = () => visual.locator('iframe').evaluate(element => element.getBoundingClientRect().height), before = await height();
  await large.click(); assert.ok(await height() > before + 150, 'The page fills the view');
  await page.keyboard.press('Escape'); await large.waitFor(); assert.equal(await height(), before); assert.equal(await page.evaluate(() => window.__loads), 0, 'The page did not start again');
  await shrink(); await image.hover(); assert.equal(await page.locator('.hover-preview').count(), 0, 'Not before the pointer rests'); await page.locator('.hover-preview').waitFor();
  const [small, shown] = [await image.boundingBox(), await page.locator('.hover-preview').boundingBox()]; assert.ok(shown.width > small.width && shown.width <= 501);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-hover-preview.png` });
  await page.keyboard.press('Escape'); await page.locator('.hover-preview').waitFor({ state: 'detached' });
  await away(); await image.hover(); await page.locator('.hover-preview').waitFor(); await away(); await page.locator('.hover-preview').waitFor({ state: 'detached' });
  await page.evaluate(state => window.__replace({ fork: undefined, ...state }), original); await image.waitFor({ state: 'detached' });
  console.log('PASS: a page opens large and returns without starting again; a resting pointer shows a picture larger; neither without fork features.');
}
