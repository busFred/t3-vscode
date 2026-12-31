import assert from 'node:assert/strict';
import { pagePointer } from './pagePointer.mjs';
import { openColumnsChat } from './verify-fork-columns.mjs';

/** A large page that is filled in stays, with what was typed, while the agent goes on writing; it moves along when its row changes the column, and nothing of it stays when it goes. */
export async function verifyLargePage(page, evidence) {
  const original = await page.evaluate(() => window.__state), thread = original.activeThreadId, viewport = page.viewportSize(), visualPage = url => url.pathname === '/visual.html';
  await page.route(visualPage, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0"><input aria-label="Name"><p>Form</p>${pagePointer}</body>` }));
  const list = page.locator('.transcript-list'), frame = page.locator('.html-visual iframe'), field = page.frameLocator('.html-visual iframe').getByLabel('Name'), large = page.locator('.html-visual-page:popover-open iframe'), asked = page.locator('.html-visual:popover-open iframe');
  const state = () => page.evaluate(() => { const frames = [...document.querySelectorAll('.html-visual iframe')]; return { count: frames.length, same: frames[0] === window.__form, loads: (window.__pageLoads.get(frames[0]) ?? 0) - window.__before, open: [...document.querySelectorAll(':popover-open')].map(one => !!one.querySelector('iframe')) }; });
  const fromEnd = () => list.evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight), place = async () => { const { x, y, width, height } = await page.locator('.html-visual-slot:has(iframe)').boundingBox(); return [x + width * .6, y + height * .6]; };
  // As it comes from an agent: the last message grows, a little each time.
  const write = async (times, at = 59) => { for (let time = 0; time < times; time++) { await page.evaluate(at => { window.__replace({ transcript: window.__state.transcript.map((row, index) => index === at ? { ...row, item: { ...row.item, text: `${row.item.text}\n\nMore text that the agent writes while somebody works in the page.` } } : row) }); }, at); await page.waitForTimeout(40); } };
  // New messages take its row far out of the view, where the list lets rows go.
  const more = async () => { for (let time = 0; time < 12; time++) { await page.evaluate(time => { const last = window.__state.transcript.at(-1), id = `more-${window.__state.transcript.length}`; window.__replace({ transcript: [...window.__state.transcript, { ...last, key: id, item: { ...last.item, id, messageId: id, ordinal: last.item.ordinal + 1, text: `Message ${time}.\n\n${'It has several lines.\n\n'.repeat(12)}` } }] }); }, time); await page.waitForTimeout(60); } };
  // From here on it must not load again.
  const take = () => page.evaluate(() => { window.__form = document.querySelector('.html-visual iframe'); window.__before = window.__pageLoads.get(window.__form) ?? 0; });
  /** Until the list has sorted its rows, which it does half a second after rows changed their places; the one of the page is put out of its order first, as rows are that were used again. */
  const inOrder = () => page.evaluate(async () => {
    const list = document.querySelector('.transcript-list'), rows = list.querySelector(':scope > div:first-child [data-message-key]').closest('.transcript-list > div:first-child > div > *').parentElement, row = [...rows.children].find(one => one.querySelector('.html-visual')), at = list.scrollTop;
    const ordered = () => { const tops = [...rows.children].filter(one => one.querySelector('[data-message-key]')).map(one => Number.parseFloat(one.style.top)).filter(top => top >= 0); return tops.every((top, index) => !index || tops[index - 1] <= top); };
    rows.moveBefore(row, row === rows.lastElementChild ? rows.firstElementChild : null); if (ordered()) throw new Error('It is out of its order');
    for (let round = 0; !ordered(); round++) { if (round === 20) throw new Error('The list did not sort its rows'); list.scrollTop = at + (at > 2000 ? -1 : 1) * (round % 2 ? 0 : 1500); await new Promise(done => setTimeout(done, 100)); for (let wait = 0; wait < 8 && !ordered(); wait++) await new Promise(done => setTimeout(done, 100)); }
  });
  const open = async (columns) => {
    await page.mouse.move(2, 2); await page.setViewportSize({ width: 1400, height: 900 }); await page.evaluate(activeThreadId => window.__replace({ activeThreadId }), thread); await openColumnsChat(page);
    // The page is the last but one, as while the agent goes on below it.
    await page.evaluate(() => { const [visual] = window.__state.transcript.filter(row => row.item.type === 'dynamic_tool'), rest = window.__state.transcript.filter(row => row !== visual), last = rest.at(-1); window.__replace({ fork: { ...window.__state.fork, columns: undefined }, transcript: [...rest.slice(0, -1), visual, { ...last, item: { ...last.item, type: 'assistant_message', messageId: 'c59', streaming: false, text: 'The agent goes on.' } }] }); });
    const control = page.getByRole('button', { name: /^(Columns and line width|\d columns, .*):/ }); if (await page.locator('[data-column]').count() + 1 !== columns) { await control.click(); await page.getByRole('button', { name: columns > 1 ? 'More columns' : 'Fewer columns' }).click(); await page.keyboard.press('Escape'); }
    await page.waitForFunction(() => { document.querySelector('.transcript-list').scrollTop = 1e7; return document.querySelector('.html-visual iframe'); }); await page.waitForTimeout(500); await list.evaluate(node => { node.scrollTop = 1e7; }); await page.waitForTimeout(200); assert.equal(await page.locator('[data-column]').count() + 1, columns);
    await field.fill(''); await take();
  };
  // After typing it is quiet until the pointer has left.
  const rest = async () => { await page.mouse.move(...await place()); await page.mouse.move(2, 2); await page.mouse.move(...await place(), { steps: 4 }); await large.waitFor(); };
  for (const columns of [1, 2]) {
    const where = `with ${columns} ${columns === 1 ? 'column' : 'columns'}`; await open(columns);
    await field.click(); await page.keyboard.type('Ada'); await rest(); if (evidence) await page.screenshot({ path: `${evidence}/large-page-${columns}.png` });
    await write(20); await more(); assert.deepEqual(await state(), { count: 1, same: true, loads: 0, open: [true] }, `It stays large while the agent writes, ${where}`); assert.equal(await field.inputValue(), 'Ada');
    // Text above it moves it too.
    await write(4, 55); assert.deepEqual((await state()).open, [true], `Also when a message above it grows, ${where}`);
    await field.click(); await page.keyboard.type(' L'); await page.mouse.move(2, 2); await large.waitFor({ state: 'detached' }); await page.waitForTimeout(400); assert.ok(await fromEnd() < 5, `Then the chat goes on at its end, ${where}`); await more(); await page.waitForTimeout(300); assert.ok(await fromEnd() < 5, `It stays there, ${where}`);
    assert.deepEqual([await field.inputValue(), await state()], ['Ada L', { count: 1, same: true, loads: 0, open: [] }], `What was typed is there, also far above the end, ${where}`);
    // Nor does it go when somebody scrolls through the chat and comes back, and the list puts its rows in order after each scroll.
    await more(); await more(); for (const to of [0, 1e7, 3000, 0, 1e7]) { await list.evaluate((node, to) => { node.scrollTop = to; }, to); await inOrder(); }
    assert.deepEqual([await state(), await field.inputValue()], [{ count: 1, same: true, loads: 0, open: [] }, 'Ada L'], `It is there after scrolling, ${where}`);
    // A wheel on the page closes it to read on from there: the chat does not jump to its end.
    await open(columns); await rest(); await write(20); const stood = await fromEnd(); assert.ok(stood > 400, 'The chat stood still'); await page.mouse.wheel(0, -30); await large.waitFor({ state: 'detached' }); await page.waitForTimeout(400); assert.ok(await fromEnd() > stood - 60, `It reads on there, ${where}`);
    // Its button opens it over the whole view: the same there.
    await open(columns); await field.click(); await page.keyboard.type('Eve'); await page.locator('.html-visual:has(iframe)').getByRole('button', { name: 'Open visualization large' }).click(); await asked.waitFor(); await write(20);
    assert.deepEqual([await field.inputValue(), await state()], ['Eve', { count: 1, same: true, loads: 0, open: [true] }], `Opened with its button, ${where}`); await page.getByRole('button', { name: 'Back to the chat' }).click(); await asked.waitFor({ state: 'detached' });
    // It goes: another conversation, then the message itself.
    for (const gone of [() => window.__replace({ activeThreadId: undefined, transcript: [] }), () => window.__replace({ transcript: window.__state.transcript.filter(row => row.item.type !== 'dynamic_tool') })]) {
      await open(columns); await rest(); await page.evaluate(gone); await frame.waitFor({ state: 'detached' }); assert.deepEqual((await state()).open, [], `Nothing of it stays, ${where}`); await page.evaluate(() => document.activeElement?.blur());
    }
  }
  // Its row goes into the other column and back while it is large: the page itself moves, still open.
  await page.evaluate(activeThreadId => window.__replace({ activeThreadId }), thread); await openColumnsChat(page); await page.waitForTimeout(300);
  const top = () => page.evaluate(() => { const list = document.querySelector('.transcript-list'), slot = document.querySelector('.html-visual-slot:has(iframe)'); return slot && [!!slot.closest('[data-column]'), slot.getBoundingClientRect().top - list.getBoundingClientRect().top]; });
  for (let step = 0; step < 60; step++) { const at = await top(); if (at && !at[0] && at[1] > 20 && at[1] < 140) break; await list.evaluate((node, by) => { node.scrollTop += by; }, !at ? -400 : at[0] ? -80 : at[1] < 20 ? -60 : 60); await page.waitForTimeout(40); }
  const from = await top(); assert.ok(from && !from[0], `It starts in the last column: ${from}`); await page.waitForTimeout(700); await take();
  await field.fill(''); await page.keyboard.type('Bob'); await rest();
  const moved = await page.evaluate(async () => {
    const form = window.__form, node = document.querySelector('.transcript-list'), seen = [];
    for (const by of [...Array(8).fill(60), ...Array(8).fill(-60)]) { node.scrollTop += by; for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); const now = `${form.closest('[data-column]') ? 'first' : 'last'} ${form.closest(':popover-open') ? 'large' : 'small'}`; if (seen.at(-1) !== now) seen.push(now); }
    return seen;
  });
  assert.deepEqual([moved, await field.inputValue(), await state()], [['last large', 'first large', 'last large'], 'Bob', { count: 1, same: true, loads: 0, open: [true] }], 'It moved to the other column and back');
  await page.mouse.move(2, 2); await large.waitFor({ state: 'detached' });
  // The window gets narrow until one column fits, and wide again, with text that is not sent and a page that was never large: first in the last column, then in the one before it.
  for (const before of [false, true]) {
    await page.evaluate(activeThreadId => window.__replace({ activeThreadId, transcript: [] }), thread); await openColumnsChat(page); await page.locator('[data-column] [data-message-key]').first().waitFor();
    for (let step = 0; step < 80; step++) { const at = await top(); if (at && at[0] === before && at[1] > 60 && at[1] < 300) break; await list.evaluate((node, by) => { node.scrollTop += by; }, !at ? -400 : at[0] && !before ? -90 : !at[0] && before ? 90 : at[1] < 60 ? -60 : 60); await page.waitForTimeout(40); }
    assert.equal((await top())?.[0], before); await page.waitForTimeout(700); await page.mouse.move(2, 2); await field.fill(''); await take(); await page.keyboard.type('Mia');
    for (const [width, columns] of [[560, 0], [1400, 1], [560, 0], [1400, 1]]) { await page.setViewportSize({ width, height: 900 }); await page.waitForFunction(count => document.querySelectorAll('[data-column]').length === count, columns); await page.waitForTimeout(300); assert.deepEqual([await state(), await field.inputValue()], [{ count: 1, same: true, loads: 0, open: [] }, 'Mia'], `The page and its text stay at ${width} px, begun in the ${before ? 'first' : 'last'} column`); }
  }
  await open(2); await page.waitForTimeout(300);
  // The button that opened it keeps the focus, and the list sorts its rows half a second after a scroll: the browser scrolls to what has the focus when that is moved, and the chat must not.
  await page.locator('.html-visual:has(iframe)').getByRole('button', { name: 'Open visualization large' }).click(); await asked.waitFor(); await page.keyboard.press('Escape'); await asked.waitFor({ state: 'detached' });
  const thrown = await page.evaluate(async () => {
    const node = document.querySelector('.transcript-list'), row = document.activeElement.closest('.transcript-list > div:first-child > div > *'), thrown = []; let moves = 0;
    const move = Element.prototype.moveBefore; Element.prototype.moveBefore = function (element, before) { if (element === row) moves++; return move.call(this, element, before); };
    for (const to of [5000, 900, 9000, 900]) {
      // Out of its order, as rows are that were used again.
      move.call(row.parentElement, row, row === row.parentElement.lastElementChild ? row.parentElement.firstElementChild : null); node.scrollTop = to; await new Promise(done => setTimeout(done, 1000));
      // Rows that are measured for the first time move it a little.
      if (Math.abs(node.scrollTop - to) > 3000) thrown.push([to, Math.round(node.scrollTop)]);
    }
    Element.prototype.moveBefore = move; return { thrown, moved: moves > 0, focus: document.activeElement.getAttribute('aria-label') };
  });
  assert.deepEqual(thrown, { thrown: [], moved: true, focus: 'Open visualization large' }, 'A sort never scrolls');
  await page.unroute(visualPage); await page.evaluate(() => { document.activeElement?.blur(); document.querySelector('[data-probe]')?.remove(); }); await page.evaluate(state => window.__replace({ fork: undefined, ...state }), original); await page.setViewportSize(viewport);
  console.log('PASS: a large page keeps what was typed while the agent writes, moves with its row and leaves nothing behind, with one and two columns.');
}
