import assert from 'node:assert/strict';
import { pagePointer } from './pagePointer.mjs';

/** A page opens large without starting again, and a resting pointer shows a picture larger. Neither exists without fork features. */
export async function verifyForkMedia(page, evidence) {
  const original = await page.evaluate(() => window.__state);
  // As an older server gives it, the page says nothing; a newer one adds the script that is asked for.
  let answers = false; const asked = [];
  const visualPage = url => url.pathname === '/visual.html';
  await page.route(visualPage, route => { const { searchParams } = new URL(route.request().url()); asked.push(searchParams.has('t3-pointer')); return route.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0;height:700px"><button onclick="this.textContent='Used'">Use</button><input aria-label="Note"><p>Page</p>${answers ? pagePointer : ''}</body>` }); });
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
  await restOnPage(page, { visual, away, evidence, reload: async () => { answers = true; await visual.getByRole('button', { name: 'Reload visualization' }).click(); } }); assert.ok(asked.every(Boolean));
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
  await page.unroute(visualPage); await page.evaluate(state => window.__replace({ fork: undefined, ...state }), original); await page.waitForFunction(() => !document.querySelector('.transcript-list img.chat-media'));
  console.log('PASS: a page opens large and returns without starting again; a resting pointer shows a picture or page larger, a page only while nobody works in it; none of it without fork features.');
}

/** A page under the resting pointer: the same page, larger, and nothing of it is lost or moved. */
async function restOnPage(page, { visual, away, evidence, reload }) {
  const size = page.viewportSize(); page.setDefaultTimeout(5000); await page.setViewportSize({ width: 1100, height: 820 });
  const large = page.locator('.html-visual-page:popover-open'), frame = visual.locator('iframe'), inside = visual.frameLocator('iframe'), box = async () => { const { x, y, width, height } = await frame.boundingBox(); return [x, y, width, height].map(Math.round); };
  // The middle of the page, away from its button and field, in steps as a hand moves.
  const over = async () => { const { x, y, width, height } = await visual.locator('.html-visual-slot').boundingBox(); await page.mouse.move(x + width / 2, y + height * .7, { steps: 4 }); };
  const shut = why => large.count().then(count => assert.equal(count, 0, why)), rested = async why => { await page.waitForTimeout(1000); await shut(why); };
  await over(); await rested('An older server says nothing, so the button stays the way'); await away();
  await reload(); await inside.getByLabel('Note').waitFor(); await page.waitForTimeout(300); await page.evaluate(() => { window.__loads = 0; });
  const small = await box(), chat = () => page.evaluate(() => { const list = document.querySelector('.transcript-list'); return [list.scrollTop, list.scrollHeight, document.querySelector('.visual-actions').getBoundingClientRect().top]; }), before = await chat();
  await over(); await shut('Not before the pointer rests'); await large.waitFor();
  const [, , width, height] = await box(), view = page.viewportSize(); assert.ok(width > small[2] * 1.15 && width <= view.width - 28 && height <= view.height - 28, `${small} ${width} ${height}`); assert.deepEqual(await chat(), before, 'Nothing moves in the chat');
  assert.equal(await inside.locator('body').evaluate(() => innerWidth), small[2], 'It is not laid out anew'); if (evidence) await page.screenshot({ path: `${evidence}/fork-hover-page.png` });
  // Escape, moving away and a click beside it close it, as for a picture.
  await page.keyboard.press('Escape'); await large.waitFor({ state: 'detached' }); assert.deepEqual(await box(), small); await away();
  // Working in the large one: it stays while the pointer is in it, and what was typed is in the small one.
  await over(); await large.waitFor(); await inside.getByRole('button', { name: 'Use' }).click(); await inside.getByLabel('Note').click(); await page.keyboard.type('kept'); await page.waitForTimeout(300); assert.equal(await large.count(), 1);
  await page.keyboard.press('Escape'); await large.waitFor({ state: 'detached' }); assert.deepEqual([await inside.getByLabel('Note').inputValue(), await inside.getByRole('button').textContent()], ['kept', 'Used']); await rested('Closed by hand it waits until the pointer comes back'); await away();
  await over(); await large.waitFor(); await away(); await large.waitFor({ state: 'detached' });
  // Clicked, typed or scrolled in the small one: only after the pointer left and came back.
  const uses = { click: () => page.mouse.down().then(() => page.mouse.up()), type: () => page.keyboard.type('x'), scroll: () => page.mouse.wheel(0, 60) };
  for (const [name, use] of Object.entries(uses)) { if (name === 'type') await inside.getByLabel('Note').focus(); await over(); await use(); await page.mouse.move(...(await middle()), { steps: 3 }); await rested(`After ${name}`); await away(); await over(); await large.waitFor(); await away(); await large.waitFor({ state: 'detached' }); }
  assert.ok(await inside.locator('body').evaluate(() => scrollY) > 0, 'It stays where it was scrolled to'); assert.deepEqual([await inside.getByLabel('Note').inputValue(), await page.evaluate(() => window.__loads)], ['keptx', 0], 'It never started again'); assert.deepEqual(await box(), small); assert.deepEqual(await chat(), before);
  await page.evaluate(() => document.activeElement.blur()); await page.setViewportSize(size); page.setDefaultTimeout(30000);
  async function middle() { const { x, y, width, height } = await visual.locator('.html-visual-slot').boundingBox(); return [x + width / 2 + 20, y + height * .7]; }
}
