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
  await large.waitFor();
  const height = () => visual.locator('iframe').evaluate(element => element.getBoundingClientRect().height);
  let before = -1; for (let i = 0; i < 40; i++) { await page.waitForTimeout(300); const now = await height(); if (now === before) break; before = now; }
  await page.evaluate(() => { window.__loads = 0; });
  await large.click(); assert.ok(await height() > before + 150, 'The page fills the view');
  await page.keyboard.press('Escape'); await large.waitFor(); assert.equal(await height(), before); assert.equal(await page.evaluate(() => window.__loads), 0, 'The page did not start again');
  await shrink(); await image.hover(); assert.equal(await page.locator('.hover-preview').count(), 0, 'Not before the pointer rests'); await page.locator('.hover-preview').waitFor();
  const [small, shown] = [await image.boundingBox(), await page.locator('.hover-preview').boundingBox()]; assert.ok(shown.width > small.width && shown.width <= 501);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-hover-preview.png` });
  await page.keyboard.press('Escape'); await page.locator('.hover-preview').waitFor({ state: 'detached' });
  await away(); await image.hover(); await page.locator('.hover-preview').waitFor(); await away(); await page.locator('.hover-preview').waitFor({ state: 'detached' });
  // What the user sent: one row of equal frames, also for one alone, that scrolls sideways; arrow keys go along it, and the agent's picture stays as it is.
  const sent = count => page.evaluate(count => { const own = window.__media[0]; window.__replace({ transcript: [{ ...own, key: 'sent', item: { ...own.item, id: 'sent', type: 'user_message', createdBy: 'user', creationSource: 'web', inputIntent: 'turn', messageId: 'sent', text: 'Look at these', attachments: Array.from({ length: count }, (_, at) => ({ type: 'image', id: `p${at}`, name: `shot-${at}.png`, mimeType: 'image/png', sizeBytes: 9 })) } }, window.__media[0]] }); }, count);
  const row = page.locator('.sent-pictures'), frames = () => row.locator('img').evaluateAll(all => all.map(image => { const { width, height } = image.getBoundingClientRect(); return [width, height]; }));
  await sent(1); await row.locator('img').waitFor(); assert.deepEqual(await frames(), [[107, 80]]); assert.equal(await page.locator('.sent-pictures-count').count(), 0);
  await sent(12); await row.locator('img').nth(11).waitFor(); assert.deepEqual(new Set((await frames()).map(String)), new Set(['107,80'])); await page.getByText('12 pictures', { exact: true }).waitFor();
  assert.ok(await row.evaluate(element => element.scrollWidth > element.clientWidth && element.getBoundingClientRect().right <= innerWidth)); if (evidence) await page.screenshot({ path: `${evidence}/fork-sent-pictures.png` });
  await row.getByRole('button').first().focus(); await page.keyboard.press('ArrowRight'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Preview shot-1.png'); await page.keyboard.press('End'); assert.ok(await row.evaluate(element => element.scrollLeft > 0));
  // Only pictures count and stand in that row; a sound file keeps its player's width.
  await page.evaluate(() => { document.addEventListener('error', event => { if (event.target instanceof HTMLAudioElement) event.stopPropagation(); }, true); const [sent, ...rest] = window.__state.transcript, [picture] = sent.item.attachments; window.__replace({ transcript: [{ ...sent, item: { ...sent.item, attachments: [picture, { type: 'file', id: 'sound', name: 'note.mp3', mimeType: 'audio/mpeg', sizeBytes: 9 }] } }, ...rest] }); });
  const sound = page.locator('.attachments:not(.sent-pictures)').getByTitle('note.mp3'); await sound.waitFor(); assert.equal(await row.getAttribute('aria-label'), '1 picture'); assert.equal(await row.locator('.attachment-thumbnail').count(), 1); assert.equal(await page.locator('.sent-pictures-count').count(), 0); assert.ok(await sound.locator('audio').evaluate(player => player.getBoundingClientRect().width > 200), 'Its controls have room'); if (evidence) await page.screenshot({ path: `${evidence}/fork-sent-sound.png` });
  await page.evaluate(state => window.__replace({ fork: undefined, ...state }), original); await page.waitForFunction(() => !document.querySelector('.transcript-list img.chat-media'));
  console.log('PASS: a page opens large and returns without starting again; a resting pointer shows a picture larger; neither without fork features.');
}
