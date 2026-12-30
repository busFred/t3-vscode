import assert from 'node:assert/strict';

/** Up in the empty message box brings back what the user sent in this chat, also from pages that are not loaded yet; each is one undo step. */
export async function verifyForkRecall(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true });
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted));
  const loads = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'loadHistory').length);
  const cursor = where => page.waitForFunction(where => { const { value, selectionStart } = document.querySelector('[aria-label="Message"]'); return selectionStart === (where === 'end' ? value.length : where); }, where, { timeout: 4000 });
  await page.setViewportSize({ width: 760, height: 620 });
  await page.evaluate(() => {
    const { user } = window.__fixtures, sent = (id, text, more) => ({ ...user, key: `thread-one:${id}`, item: { ...user.item, id, messageId: id, text, attachments: [], context: undefined }, ...more });
    window.__before = [sent('r0', 'the very first')];
    window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: true, loading: false, error: null },
      transcript: [sent('r1', 'long '.repeat(60).trim()), sent('r2', 'from an agent', { fromOther: true }), sent('r3', 'Read [@src/a.ts](file:///tmp/t3-vscode/src/a.ts) **now**\n- [ ] and b'), sent('r4', '/last')] });
    window.__historyRows = window.__before;
  });
  const read = 'Read @src/a.ts **now**\n- [ ] and b', long = 'long '.repeat(60).trim();
  await message.fill(''); await message.focus();
  await message.press('ArrowUp'); await text('/last'); await cursor('end');
  assert.equal(await page.locator('.composer-menu').count(), 0, 'A message that comes back opens no menu');
  await message.press('ArrowUp'); await text(read); await cursor('end'); assert.deepEqual(await message.locator('.message-chip').allTextContents(), ['src/a.ts']);
  // Only from the first line does Up go on.
  await message.press('ArrowUp'); await text(read); await message.press('ArrowUp'); await text(long); await cursor('end');
  await message.press('ArrowUp'); await text(long);
  // The browser tells of a moved cursor up to a frame after the key. Held back altogether here: the box knows it from the key itself.
  await page.evaluate(() => { window.__held = (event) => event.stopImmediatePropagation(); window.addEventListener('selectionchange', window.__held, true); });
  const selection = () => message.evaluate(field => [field.selectionStart, field.selectionEnd]), all = long.length;
  await message.press('Control+Home'); assert.deepEqual(await selection(), [0, 0], 'The box knows at once where the key took the cursor');
  await message.press('Control+Shift+End'); assert.deepEqual(await selection(), [0, all]); await message.press('Control+End'); assert.deepEqual(await selection(), [all, all]);
  await page.evaluate(() => { window.removeEventListener('selectionchange', window.__held, true); delete window.__held; });
  // Also for one who clicks into the box and is quick.
  await message.evaluate(field => { field.blur(); field.messageField.focus(); }); await message.press('Control+Home'); assert.equal(await message.evaluate(field => field.selectionStart), 0, 'The cursor stays at the start');
  const before = await loads(); await message.press('ArrowUp'); await text('the very first'); assert.equal(await loads(), before + 1, 'An older page is loaded');
  await message.press('ArrowUp'); await text('the very first');
  for (const wanted of [long, read, '/last', '']) { await message.press('Control+End'); await message.press('ArrowDown'); await text(wanted); }
  // One step each for undo, and a message that was changed is the user's own again.
  await message.press('Control+z'); await text('/last'); await message.press('Control+z'); await text(read); await message.press('Control+y'); await text('/last');
  await message.press('Control+End'); await message.pressSequentially('!'); await message.press('ArrowUp'); await text('/last!'); await message.press('ArrowDown'); await text('/last!');
  await message.fill('mine'); await message.press('ArrowUp'); await text('mine'); await message.fill(''); await message.press('Shift+ArrowUp'); await text('');
  await page.evaluate(original => { delete window.__historyRows; delete window.__before; window.__replace({ ...original, fork: original.fork, queue: original.queue }); }, original); await page.setViewportSize(viewport);
  console.log('PASS: Up in the empty box brings back sent messages with their labels, one undo step each, and loads an older page; Down goes back to the empty box; an edited one stays.');
}
