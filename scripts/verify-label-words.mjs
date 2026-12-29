import assert from 'node:assert/strict';
import { drawIn } from './checkThemes.mjs';

const SAID = 'It costs nothing, so you can send it again whenever the first one did not arrive';
const citation = (n, comment) => ({ version: 1, environmentId: 'fixture', threadId: 'thread-one', messageId: `m${n}`, text: SAID, start: 0, end: SAID.length, prefix: '', suffix: '', ...(comment ? { comment } : {}) });
const quote = (n, comment) => ({ type: 'assistant', contextId: `quote_${n}`, citation: citation(n, comment) });
const shot = (key, number, words, given = words) => ({ key, contextId: `image_${number}_${key}`, number, words: [words], ...(given ? { given: [given] } : {}), name: `${key}.png`, mimeType: 'image/png', sizeBytes: 2000, attachment: { type: 'image', id: key, name: `${key}.png`, mimeType: 'image/png', sizeBytes: 2000 }, previewUrl: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#165ba8"/></svg>').toString('base64')}` });

/** The words of a picture's or a quote's label, edited where they stand: every way in and out, undo across the border, and what is kept and sent. */
export async function verifyLabelWords(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true }), undo = 'Control+z', redo = 'Control+y';
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted));
  const draft = async (body, contexts = [], attachments = []) => { await message.fill(''); await page.evaluate(draft => window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft } }, '*'), { text: body, contexts, attachments }); await text(body); };
  const key = async (keys, times = 1) => { for (let at = 0; at < times; at++) await page.keyboard.press(keys); }, type = words => page.keyboard.type(words);
  const place = at => message.evaluate((field, at) => { field.messageField.focus(); field.setSelectionRange(at, at); }, at), inLabel = () => page.evaluate(() => document.activeElement?.closest('[data-label-words]') ? document.activeElement.textContent : null);
  const words = message.locator('[data-label-words]'), pictureBox = page.getByRole('dialog', { name: 'Picture description', exact: true }), comment = page.getByRole('textbox', { name: 'Comment on selected text' });
  const kept = () => page.evaluate(() => window.__requests.findLast(({ method }) => method === 'saveComposerDraft').params.draft), pause = () => page.waitForTimeout(1050);
  await page.setViewportSize({ width: 760, height: 780 });
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] } }));

  // In from the text on both sides, out at both ends, and out with Enter and Escape.
  const at = said => `See [Image 1: ${said}] now`; await draft(at('the list'), [], [shot('a', 1, 'the list')]);
  await place(4); await key('ArrowRight'); assert.equal(await inLabel(), 'the list'); await type('x '); await text(at('x the list')); await key('ArrowLeft', 3); assert.equal(await inLabel(), null); await type('-'); await text(`See -[Image 1: x the list] now`); await key('Backspace');
  await key('End'); await key('ArrowLeft', 5); assert.equal(await inLabel(), 'x the list'); await type('!'); await text(at('x the list!')); await key('ArrowRight'); await type(','); await text(`${at('x the list!').replace(']', '],')}`); await key('Backspace');
  for (const out of ['Enter', 'Escape']) { await words.click(); assert.notEqual(await inLabel(), null); await key('Home'); await key(out); assert.equal(await inLabel(), null); await type('.'); await text(at('x the list!').replace(']', '].')); await key('Backspace'); await text(at('x the list!')); }
  // Backspace at the start of the words takes nothing; behind the label it takes all of it.
  await words.click(); await key('Home'); await key('Backspace'); await text(at('x the list!')); await key('Enter'); await key('Backspace'); await text('See  now'); await key(undo); await text(at('x the list!'));

  // Typing without a pause is one step, on both sides of the label's border, and the picture knows every word it gets back.
  await draft(at('the list'), [], [shot('a', 1, 'the list')]); await place(3); await type('!'); await words.click(); await key('End'); await type(' row'); await pause(); await type(' here'); await text('See! [Image 1: the list row here] now');
  await key(undo); await text('See! [Image 1: the list row] now'); assert.equal(await inLabel(), 'the list row'); await key(undo); await text('See! [Image 1: the list] now'); await key(undo); await text(at('the list')); assert.equal(await inLabel(), null);
  await key(redo); await key(redo); await key(redo); await text('See! [Image 1: the list row here] now'); assert.equal(await words.textContent(), 'the list row here'); assert.deepEqual((await kept()).attachments[0].words, ['the list', 'the list row', 'the list row here']);
  // More steps than a picture remembers words for.
  await words.click(); await key('End'); for (let step = 0; step < 24; step++) { await page.evaluate(() => { const own = Date.now; Date.now = () => own() + (window.__later = (window.__later ?? 0) + 2000); window.__now ??= own; }); await type('abcdefghijklmnopqrstuvwx'[step]); }
  await page.evaluate(() => { Date.now = window.__now; delete window.__now; }); await text('See! [Image 1: the list row hereabcdefghijklmnopqrstuvwx] now'); await key(undo, 24); await text('See! [Image 1: the list row here] now'); await key(undo, 2); await text('See! [Image 1: the list] now'); assert.equal(await words.count(), 1);

  // Two labels of one picture keep words of their own, and what a label cannot hold is written as it can.
  const two = '[Image 1: one] and [Image 1: one]'; await draft(two, [], [shot('a', 1, 'one')]); await words.nth(1).click(); await key('End'); await type(' [b]\\ c'); await text('[Image 1: one] and [Image 1: one b c]'); await key('Enter'); assert.equal(await words.nth(1).textContent(), 'one b c'); assert.equal(await words.nth(0).textContent(), 'one');
  // Select, copy, cut and paste stay in the words, which are one line.
  await words.nth(0).click(); await key('Control+a'); await key('Control+x'); await text('[Image 1] and [Image 1: one b c]'); assert.equal(await inLabel(), ''); await key('Control+v'); await key('Control+v'); await text('[Image 1: oneone] and [Image 1: one b c]');
  await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', ' first\nsecond'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }); await text('[Image 1: oneone first second] and [Image 1: one b c]'); await key(undo); await text('[Image 1: oneone] and [Image 1: one b c]');
  // Emptied words leave the label with a name of its own and its pencil.
  await key('Control+a'); await key('Delete'); await key('Enter'); await text('[Image 1] and [Image 1: one b c]'); assert.equal(await message.locator('.picture-mark').first().locator('.attachment-name').textContent(), 'Picture'); await message.locator('.picture-mark').first().click(); await pictureBox.waitFor(); await key('Escape');

  // The pencil is there without the pointer, and the text cursor shows in the words: only something that blinks changes a picture.
  await draft(`${at('the list')} [❝1 that](t3-context://v1/assistant-quote/quote_1)`, [quote(1, 'that')], [shot('a', 1, 'the list')]); await page.mouse.move(2, 2); await page.waitForTimeout(200);
  assert.deepEqual(await message.locator('.chip-comment').evaluateAll(all => all.map(one => getComputedStyle(one).opacity)), ['1', '1']);
  for (const [which, label] of [[0, 'picture'], [1, 'quote']]) {
    await words.nth(which).click(); await key('End'); await page.mouse.move(2, 2); const look = async () => (await words.nth(which).screenshot({ caret: 'initial', animations: 'allow' })).toString('base64'), seen = new Set();
    for (let tries = 0; tries < 12 && seen.size < 2; tries++) { seen.add(await look()); await page.waitForTimeout(190); } assert.ok(seen.size > 1, `The text cursor in the words of a ${label}`); await key('Escape');
  }

  // The box is a double click or the pencil away, for both kinds.
  await words.first().dblclick(); await pictureBox.waitFor(); await key('Escape'); await message.locator('.words-label').first().hover(); await message.getByRole('button', { name: 'Edit description' }).first().click(); await pictureBox.waitFor(); await key('Escape');
  const token = (number, id, said) => `[❝${number} ${said}](t3-context://v1/assistant-quote/quote_${id})`, about = (said, short = said) => `On ${token(1, 1, short)} and ${token(2, 2, '“It costs nothing, so you can send it again…”')} go`; await draft(about('that'), [quote(1, 'that'), quote(2)]);
  const label = message.locator('.words-label'); assert.equal(await label.first().textContent(), '1 “It costs nothing, so you can send it…”that\u2060'); assert.equal(await label.nth(1).locator('[data-label-words]').count(), 0); assert.equal(await label.nth(1).locator('.chip-comment').evaluate(node => getComputedStyle(node).opacity), '1');
  await words.first().click(); await key('End'); await type(' is wrong'); await text(about('that is wrong')); assert.equal((await kept()).contexts[0].citation.comment, 'that is wrong'); await pause(); const long = ', and it goes on for longer than the draft shows'; await type(long); assert.equal((await kept()).contexts[0].citation.comment, `that is wrong${long}`);
  await key(undo); await page.waitForFunction(() => document.querySelector('[data-label-words]').textContent === 'that is wrong'); assert.equal((await kept()).contexts[0].citation.comment, 'that is wrong'); assert.equal(await inLabel(), 'that is wrong'); await key(undo); await text(about('that')); assert.equal((await kept()).contexts[0].citation.comment, 'that'); await key(redo); await key(redo); assert.equal((await kept()).contexts[0].citation.comment, `that is wrong${long}`);
  await label.first().getByRole('button', { name: 'Edit the comment' }).click(); await comment.waitFor(); assert.equal(await comment.inputValue(), `that is wrong${long}`); await comment.fill('two\nlines'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await comment.waitFor({ state: 'detached' });
  {
    // The comment box moves by a press beside its fields, stays inside the page, and its field grows in both directions.
    await label.first().getByRole('button', { name: 'Edit the comment' }).click(); await comment.waitFor(); const commentBox = page.getByRole('dialog', { name: 'Comment on quote' }), boxPlace = () => commentBox.boundingBox(), pageSize = page.viewportSize();
    const drag = async (from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2); await page.mouse.move(to.x, to.y); await page.mouse.up(); };
    let was = await boxPlace(); await drag({ x: was.x + 40, y: was.y + 5 }, { x: was.x + 10, y: was.y + 65 }); let is = await boxPlace(); assert.ok(Math.abs(is.x - was.x + 30) < 1.5 && Math.abs(is.y - was.y - 60) < 1.5, `moved from ${JSON.stringify(was)} to ${JSON.stringify(is)}`);
    await drag({ x: is.x + 40, y: is.y + 5 }, { x: -200, y: -200 }); is = await boxPlace(); assert.ok(is.x === 8 && is.y === 8, JSON.stringify(is));
    const field = await comment.boundingBox(); await drag({ x: field.x + field.width - 4, y: field.y + field.height - 4 }, { x: field.x + field.width + 56, y: field.y + field.height + 46 }); const grown = await comment.boundingBox(); assert.ok(grown.width > field.width + 40 && grown.height > field.height + 30, JSON.stringify([field, grown])); assert.ok(grown.x + grown.width < pageSize.width);
    await key('Escape'); await comment.waitFor({ state: 'detached' });
  }
  // More than one plain line is shown in full, and only the box changes it.
  assert.equal(await label.first().locator('.label-said').textContent(), 'two lines'); assert.equal(await label.first().locator('[data-label-words]').count(), 0); await label.first().locator('.label-said').click(); await comment.waitFor(); await key('Escape'); await comment.waitFor({ state: 'detached' });
  // A quote that brings its text along, as T3 Code writes it, is the same.
  const link = said => `[Assistant quote](t3-citation://v1/fixture/thread-one/m1?${new URLSearchParams({ text: 'It costs', start: '0', end: '8', prefix: '', suffix: '', ...(said ? { comment: said } : {}) })})`;
  await page.evaluate(link => document.querySelector('[aria-label="Message"]').messageField.load(link, true), `Look ${link('why')} here`); await words.first().waitFor(); await words.first().click(); await key('End'); await type(' so'); await page.waitForFunction(() => /comment=why(?:\+|%20)so/.test(document.querySelector('[aria-label="Message"]').value)); await key(undo); await page.waitForFunction(() => /comment=why[&)]/.test(document.querySelector('[aria-label="Message"]').value));
  await label.first().getByRole('button', { name: 'Edit the comment' }).click(); await comment.fill('in the box'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.waitForFunction(() => /comment=in(?:\+|%20)the(?:\+|%20)box/.test(document.querySelector('[aria-label="Message"]').value));

  // The keys right after the box closed belong to the text, however it closed.
  for (const close of ['Escape', 'Save']) { await draft(about('that'), [quote(1, 'that'), quote(2)]); await place(0); await label.first().getByRole('button', { name: 'Edit the comment' }).click(); await comment.waitFor(); if (close === 'Save') await comment.fill('this'); const left = await page.evaluate(close => { const field = document.activeElement; if (close === 'Escape') field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); else [...field.closest('[role="dialog"]').querySelectorAll('button')].at(-1).click(); return new Promise(done => setTimeout(() => done(document.activeElement === document.querySelector('[aria-label="Message"]')))); }, close); assert.equal(left, true, close); await comment.waitFor({ state: 'detached' }); }
  // A copied label gives its words alone, in a label and in both boxes.
  const said = '![the plan](t3-context://v1/image/image_9_z)', paste = () => page.evaluate(said => { const data = new DataTransfer(); data.setData('text/plain', said); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, said);
  await draft(at('see '.trim()), [], [shot('a', 1, 'see')]); await words.click(); await key('End'); await type(' '); await paste(); await text(at('see the plan')); await words.dblclick(); await pictureBox.waitFor(); await paste(); await page.waitForFunction(() => document.activeElement.value === 'the plan'); await key('Enter'); await text(at('the plan'));
  // A picture that only a comment names, as T3 Code can have it: its words are in the label, and its description is edited there.
  const other = shot('z', 1, 'z.png', ''), named = quote(1, 'like ![the plan](t3-context://v1/image/image_1_z) here'); await draft(`On ${token(1, 1, 'like the plan here')} go`, [named], [other]); assert.equal(await label.first().locator('.label-said').textContent(), 'like the plan here');
  await page.locator('.composer-attachment[data-key="z"]').first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Edit description…' }).click(); await comment.waitFor(); assert.equal(await comment.inputValue(), 'like [Image 1: the plan] here'); await comment.fill('like [Image 1: my plan] here'); await key('Enter'); await text(`On ${token(1, 1, 'like my plan here')} go`); assert.equal((await kept()).contexts[0].citation.comment, 'like ![my plan](t3-context://v1/image/image_1_z) here');

  // An @ in the words opens no menu, the limit holds, and a locked box takes no words.
  await draft(at('the list'), [], [shot('a', 1, 'the list')]); await words.click(); await key('End'); await type(' @cli'); await page.waitForTimeout(200); assert.equal(await page.locator('#composer-suggestions').count(), 0);
  await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'word '.repeat(1000)); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }); assert.equal((await inLabel()).length, 4000); await type('more'); assert.equal((await inLabel()).length, 4000); assert.match(await message.locator('.label-count').textContent(), /^\d,\d{3} \/ 4,000$/);
  // It is sent as it reads, by the keys of the message.
  await draft(at('the list'), [], [shot('a', 1, 'the list')]); await words.click(); await key('End'); await type(' row'); const { length } = await page.evaluate(() => window.__requests.filter(({ method }) => method === 'sendMessage')); await key('Control+Enter');
  await page.waitForFunction(length => window.__requests.filter(({ method }) => method === 'sendMessage').length > length, length, { timeout: 4000 }); assert.match(await page.evaluate(() => window.__requests.findLast(({ method }) => method === 'sendMessage').params.text), /^See !\[the list row\]\(t3-context:\/\/v1\/image\/image_1_/);

  if (evidence) for (const theme of ['light', 'dark', 'gray']) {
    await drawIn(page, theme); const lead = 'The new list looks good, but '; await draft(`${lead}[Image 1: the button that closes the list] is too close to the edge.\n\nAbout this answer: ${token(1, 1, 'yes, but only when the other computer is o…')} and also ${token(2, 2, '“It costs nothing, so you can send it again…”')} next to [Image 2]. Thanks!`, [quote(1, 'yes, but only when the other computer is on, and please write the time next to it so that I can see when it came'), quote(2)], [shot('a', 1, 'the button that closes the list'), shot('b', 2, '', '')]);
    await words.first().click(); await key('Home'); await key('ArrowRight', 10); await page.mouse.move(5, 5); await page.locator('.composer-box').screenshot({ path: `${evidence}/label-words-${theme}.png` }); await page.setViewportSize({ width: 300, height: 780 }); await page.locator('.composer-box').screenshot({ path: `${evidence}/label-words-narrow-${theme}.png` }); await page.setViewportSize({ width: 760, height: 780 });
  }
  await drawIn(page); await message.fill(''); await page.evaluate(state => window.__replace(state), original); if (viewport) await page.setViewportSize(viewport);
}
