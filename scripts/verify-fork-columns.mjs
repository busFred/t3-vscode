import assert from 'node:assert/strict';

/** Sixty messages with numbered lines, pictures and a page, and `window.__shown` to read what is visible. */
export async function openColumnsChat(page) {
  await page.evaluate(() => {
    const now = new Date().toISOString(), id = window.__state.activeThreadId, picture = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="320"><rect width="500" height="320" fill="#2a6db0"/></svg>')}`;
    let line = 0; const lines = count => Array.from({ length: count }, () => `[Line ${++line}] of the text goes on over the whole width of its column and wraps where it has to, so that a seam can cut anywhere.`).join('\n\n');
    const item = (index, type, more) => ({ key: `c${index}`, sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: `c${index}`, threadId: id, ordinal: index, type, runId: `q${Math.floor(index / 3)}`, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: now, completedAt: now, updatedAt: now, status: 'completed', ...more } });
    const transcript = Array.from({ length: 60 }, (_, index) => index === 53 ? item(index, 'dynamic_tool', { toolName: 'html_render', input: {}, output: { htmlRender: { attachmentId: 'page', title: 'Page', height: 300 } } }) : index % 3 === 0 ? item(index, 'user_message', { messageId: `c${index}`, createdBy: 'user', creationSource: 'web', inputIntent: 'turn', text: `[Line ${++line}] asks`, attachments: [] })
      : item(index, 'assistant_message', { messageId: `c${index}`, streaming: false, text: `${lines(5)}${index % 6 === 1 ? `\n\n![picture](${picture})\n\n${lines(1)}` : ''}` }));
    window.__pageLoads = new WeakMap(); document.addEventListener('load', event => { if (event.target instanceof HTMLIFrameElement) window.__pageLoads.set(event.target, (window.__pageLoads.get(event.target) ?? 0) + 1); }, true);
    window.__replace({ activeThreadId: id, transcript, pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null }, threads: window.__state.threads.map(thread => thread.id === id ? { ...thread, activeRunId: null, status: 'idle', activityRunStatus: null } : thread), fork: { window: 'one', groups: [] } });
    // As drawn: the last observer of a frame hears of its sizes after the columns were placed by them.
    const probe = document.body.appendChild(document.createElement('div')); probe.dataset.probe = ''; probe.style.cssText = 'position:fixed;width:1px;height:1px;visibility:hidden';
    window.__drawn = read => new Promise(done => requestAnimationFrame(() => { new ResizeObserver((_, own) => { own.disconnect(); done(read()); }).observe(probe); }));
    window.__shown = () => {
      const list = document.querySelector('.transcript-list'), frame = list.getBoundingClientRect(), result = [], cutPictures = [];
      const columns = [...list.querySelectorAll('[data-column]')], boxOf = element => { const box = element.getBoundingClientRect(), [top = 0, , bottom = 0] = (/inset\(([^)]*)\)/.exec(element.style.clipPath)?.[1] ?? '').split(' ').map(parseFloat); return { top: box.top + (top || 0), bottom: box.bottom - (bottom || 0) }; };
      const dock = document.querySelector('.composer-dock').getBoundingClientRect(), end = columns.length ? dock.top : frame.bottom;
      for (const [root, area] of [...columns.map(column => [column, boxOf(column)]), [list.firstElementChild, { top: frame.top, bottom: end }]]) {
        // By where they stand: the list sorts its rows in the document only half a second after a scroll.
        const found = [];
        for (const row of root.querySelectorAll('[data-message-key]')) {
          const clipped = row.closest('[style*="clip-path"]:not([data-column])'), start = clipped && root === list.firstElementChild ? Math.max(area.top, boxOf(clipped).top) : area.top;
          const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          for (let node; (node = walker.nextNode());) { const match = /^\[Line (\d+)\]/.exec(node.data); if (!match) continue; const range = document.createRange(); range.setStart(node, 0); range.setEnd(node, match[0].length); const box = range.getBoundingClientRect(), middle = (box.top + box.bottom) / 2; if (middle > start && middle < area.bottom) found.push([middle, Number(match[1])]); }
          for (const image of row.querySelectorAll('img.chat-media')) { const box = image.getBoundingClientRect(), shown = Math.min(box.bottom, area.bottom) - Math.max(box.top, start); if (shown > 2 && shown < box.height - 2 && !(root === list.firstElementChild && box.bottom > area.bottom) && !(root === columns[0] && box.top < area.top)) cutPictures.push(Math.round(shown)); }
        }
        result.push(...found.sort(([a], [b]) => a - b).map(([, number]) => number));
      }
      return { lines: result, cutPictures, top: list.scrollTop };
    };
  });
}

/** Several message columns: no line lost or repeated at a seam, pictures and pages whole in one column, and the chat's start in the first. */
export async function verifyForkColumns(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize();
  await page.setViewportSize({ width: 1400, height: 760 });
  await openColumnsChat(page);
  const list = page.locator('.transcript-list'), control = page.getByRole('button', { name: /^(Columns and line width|\d columns, .*):/ });
  await control.waitFor(); assert.equal(await page.locator('[data-column]').count(), 0, 'One column to begin with');
  // With one column the list sorts its rows as the library does, without the patch.
  const sorted = () => page.evaluate(async () => {
    const list = document.querySelector('.transcript-list'), calls = { moveBefore: 0, insertBefore: 0 }, own = [[Element.prototype, 'moveBefore'], [Node.prototype, 'insertBefore']].map(([proto, name]) => { const old = proto[name]; proto[name] = function (...args) { if (args[0].isConnected && this === list.firstElementChild?.querySelector('[data-message-key]')?.closest('[style*="absolute"]')?.parentElement) calls[name]++; return old.apply(this, args); }; return () => { proto[name] = old; }; });
    for (let round = 0; round < 8 && !calls.moveBefore && !calls.insertBefore; round++) {
      for (let step = 0; step < 7 + round; step++) { list.scrollTop -= round % 3 === 2 ? -211 : 173; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); }
      await new Promise(done => setTimeout(done, 800));
    }
    own.forEach(restore => restore()); list.scrollTop = 1e7; await new Promise(done => setTimeout(done, 300)); return { ...calls, marked: list.hasAttribute('data-several-columns') };
  });
  // It scrolls up from the end; a check before this one can have left the chat at its start.
  await page.waitForFunction(() => { document.querySelector('.transcript-list').scrollTop = 1e7; return document.querySelector('.transcript-list [data-message-key="c59"]'); });
  const alone = await sorted(); assert.deepEqual([alone.moveBefore, alone.marked], [0, false]); assert.ok(alone.insertBefore > 0, 'It did sort');
  await control.click(); await page.getByRole('button', { name: 'More columns' }).click(); await page.keyboard.press('Escape');
  await page.locator('[data-column="0"] [data-message-key]').first().waitFor(); await page.waitForTimeout(400);
  const check = async (where) => {
    const { lines: numbers, cutPictures } = await page.evaluate(() => window.__drawn(() => window.__shown()));
    assert.ok(numbers.length > 5, `${where}: text beside a page and a picture`);
    assert.deepEqual(numbers, numbers.map((_, index) => numbers[0] + index), `${where}: every line once and in order`);
    assert.deepEqual(cutPictures, [], `${where}: no picture is cut between two columns`); return numbers;
  };
  await check('at the end');
  const beside = await sorted(); assert.deepEqual([beside.insertBefore, beside.marked], [0, true]); assert.ok(beside.moveBefore > 0, 'It moves rows without taking them out'); await check('at the end again');
  // A page moves with its row from the list into the column before it without loading again.
  const pageAt = () => page.evaluate(() => { const frames = [...document.querySelectorAll('.html-visual-slot iframe')]; const slot = frames[0]?.parentElement; if (!slot) return null; const column = slot.closest('[data-column]'), box = slot.getBoundingClientRect(), list = document.querySelector('.transcript-list').getBoundingClientRect(); return { count: frames.length, column: column ? 'before' : 'list', shown: box.bottom > list.top + 60 && box.top < list.bottom - 60, loads: window.__pageLoads.get(frames[0]) ?? 0, same: (window.__page ??= frames[0]) === frames[0] }; });
  await page.waitForTimeout(300); await page.evaluate(() => { window.__page = undefined; });
  const seen = []; let line = null;
  if (evidence) await page.screenshot({ path: `${evidence}/fork-columns.png` });
  const box = await list.boundingBox(); await page.mouse.move(box.x + box.width * .3, box.y + 200);
  // A note in a gap lower than itself is cut off with the gap, so the first one with room counts.
  for (let step = 0; step < 14; step++) { await page.mouse.wheel(0, -173); await page.waitForTimeout(260); await check(`after ${step + 1} steps up`); const at = await pageAt(); if (at?.shown) seen.push(at); line ??= await page.evaluate(() => { const button = document.querySelector('.moved-block button'); if (!button) return null; const box = button.getBoundingClientRect(); if (box.top < button.closest('.transcript-list').getBoundingClientRect().top) return null; const hit = document.elementFromPoint(box.left + 12, box.top + box.height / 2); return button.contains(hit) ? button.textContent : 'hidden'; }); }
  assert.match(line ?? '', /^(Page: Page|Picture: picture) is in the (next|previous) column$/, 'A line says where a block stands that a seam would have cut');
  assert.deepEqual([...new Set(seen.map(({ count, same }) => `${count} ${same}`))], ['1 true'], 'The page exists once and stays the same one');
  assert.deepEqual([...new Set(seen.map(({ column }) => column))].sort(), ['before', 'list'], 'It was seen in both columns');
  // Open large: the page itself, not a second one, and back into its row.
  await page.locator('.html-visual').filter({ has: page.locator('iframe') }).getByRole('button', { name: 'Open visualization large' }).click();
  await page.waitForFunction(() => document.querySelector('.html-visual:popover-open iframe')?.getBoundingClientRect().height > 500);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.html-visual[popover]')); assert.deepEqual(await pageAt().then(({ loads, same }) => [loads, same]), [1, true], 'It loaded once in all');
  // Resting the pointer on a picture that is shown smaller shows it larger; leaving closes it.
  const small = page.locator('[data-column="0"] img.chat-media, .transcript-list > div:first-child img.chat-media').first();
  await small.evaluate(image => { image.style.maxHeight = '120px'; image.scrollIntoView({ block: 'nearest' }); }); await page.waitForTimeout(400);
  await small.hover(); assert.equal(await page.locator('.hover-preview').count(), 0); await page.locator('.hover-preview').waitFor(); if (evidence) await page.screenshot({ path: `${evidence}/fork-hover-preview.png` });
  await page.keyboard.press('Escape'); await page.locator('.hover-preview').waitFor({ state: 'detached' });
  await small.evaluate(image => { image.style.maxHeight = ''; }); await page.mouse.move(box.x + box.width * .3, box.y + 200);
  // Text that streams in while someone scrolls back: every drawn frame has each line once.
  const torn = await page.evaluate(async () => {
    const list = document.querySelector('.transcript-list'), whole = window.__state.transcript, torn = []; list.scrollTop = 1e7; await new Promise(done => setTimeout(done, 400)); list.scrollTop -= 400; await new Promise(done => setTimeout(done, 400));
    for (let step = 1; step <= 90; step++) {
      list.scrollTop -= 53; const { transcript } = window.__state, last = transcript.at(-1);
      if (step % 3 === 0) window.__replace({ transcript: [...transcript.slice(0, -1), { ...last, item: { ...last.item, streaming: true, status: 'running', text: `${last.item.text} and more words${step % 9 ? '' : '\n\nA new paragraph.'}` } }] });
      const lines = await window.__drawn(() => window.__shown().lines); if (lines.some((line, at) => line !== lines[0] + at)) torn.push([step, ...lines]);
    }
    window.__replace({ transcript: whole }); await new Promise(done => setTimeout(done, 300)); return torn;
  });
  assert.deepEqual(torn, [], 'Every line once in every frame while text streams in');
  // Scrolling back stops with the first message at the top of the first column.
  for (let step = 0; step < 60; step++) { await page.mouse.wheel(0, -900); await page.waitForTimeout(16); }
  await page.waitForTimeout(500); assert.equal((await check('at the start'))[0], 1);
  assert.ok(await page.evaluate(() => document.querySelector('[data-column="0"] [data-message-key="c0"]').getBoundingClientRect().top - document.querySelector('.transcript-list').getBoundingClientRect().top) < 40);
  // What is opened or typed stays, and the message box is the same one when the columns go.
  await page.locator('.message-text').first().evaluate(field => { field.dataset.same = 'yes'; });
  await page.setViewportSize({ width: 560, height: 760 }); await page.locator('[data-column]').first().waitFor({ state: 'detached' }); assert.equal(await list.evaluate(element => element.hasAttribute('data-several-columns')), false);
  assert.match(await page.locator('.columns-control > button').getAttribute('title'), /^2 columns, 1 fits here$/);
  await page.setViewportSize({ width: 1400, height: 760 }); await page.locator('[data-column]').first().waitFor(); await page.setViewportSize({ width: 560, height: 760 }); await page.locator('[data-column]').first().waitFor({ state: 'detached' });
  assert.equal(await page.locator('.message-text').first().getAttribute('data-same'), 'yes');
  await control.click(); await page.getByRole('button', { name: 'Reset this tab' }).click(); await page.keyboard.press('Escape');
  await page.setViewportSize(viewport);
  await page.evaluate(state => window.__replace({ ...state, fork: undefined }), original);
  await control.waitFor({ state: 'detached' }); await page.evaluate(() => document.querySelector('[data-probe]')?.remove());
  console.log('PASS: two message columns: every line once and in order at the end, while scrolling back and at the start, whole pictures, a page that moves without loading again, and one column again in a narrow tab with the same message box.');
}
