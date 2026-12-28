import assert from 'node:assert/strict';
import { drawIn, THEMES } from './checkThemes.mjs';

/** How a new question opens: one line, the card, or its window; and the window's own buttons. */
export async function verifyQuestionWindow(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), first = original.activeThreadId, message = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize({ width: 1000, height: 760 }); await message.fill(''); await page.waitForTimeout(1600);
  const card = page.locator('.question-card.asks'), row = page.locator('.question-card.collapsed:not(.behind)'), sheet = page.locator('.question-page'), button = name => page.getByRole('button', { name, exact: true });
  const ask = (id, as, { context = true, fork = true, more = {} } = {}) => page.evaluate(({ id, as, context, fork, more }) => {
    const question = { id: 'tree', header: 'Tree', question: 'Which tree goes beside the gate?', options: [{ label: 'Oak', description: 'Slow, and stays for long.' }, { label: 'Elm', description: 'Quick.' }], ...(context ? { context: [{ type: 'markdown', markdown: '**The gate** is 3 m wide.\n\n| Tree | Width |\n| --- | --- |\n| Oak | 20 m |\n| Elm | 12 m |' }] } : {}) };
    window.__replace({ questionOpensAs: as, fork: fork ? { window: 'one', groups: [] } : undefined, answering: fork ? { machine: 'far', files: true, held: {} } : undefined, pending: { approvals: [], secrets: [], userInputs: [{ requestId: id, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [question] }] }, ...more });
  }, { id, as, context, fork, more });
  const focus = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label')), focused = name => page.waitForFunction(name => document.activeElement?.getAttribute('aria-label') === name, name);
  const stays = async (locator, what) => { await locator.waitFor(); await page.waitForTimeout(200); assert.equal(await sheet.count(), 0, what); assert.equal(await locator.count(), 1, what); };
  const none = async () => { await page.evaluate(() => window.__replace({ pending: { approvals: [], userInputs: [], secrets: [] } })); await sheet.waitFor({ state: 'detached' }); };

  // The card is the standard. As one line it leaves the message box to the message, and a click opens the card.
  await ask('card'); await stays(card, 'The standard'); await none();
  await message.click(); await ask('row', 'row'); await stays(row, 'One line'); assert.equal(await focus(), 'Message'); await page.keyboard.type('Hi'); assert.equal(await message.inputValue(), 'Hi'); assert.equal(await row.locator('.request-answer').count(), 0, 'Folded, as when it is put away');
  await row.locator('.request-heading').click(); await stays(card, 'A click opens the card'); await none(); await message.fill(''); await page.waitForTimeout(1600);

  // Its window: the answer has the keyboard, and at the upper right stand only the two window buttons.
  await message.click(); await ask('window', 'window'); await sheet.waitFor(); await focused('Answer: Tree'); await page.keyboard.type('oak');
  const bar = sheet.locator('.question-page-bar'); assert.deepEqual(await bar.locator('button').evaluateAll(all => all.map(one => [one.getAttribute('aria-label'), one.title])), [['Back to the card', 'Back to the card'], ['Fold to one line', 'Fold to one line']]);
  const places = await sheet.evaluate(sheet => { const at = selector => sheet.querySelector(selector).getBoundingClientRect(), [, last] = sheet.querySelectorAll('.question-page-bar > button'), end = last.getBoundingClientRect(), dismiss = at('.question-dismiss'), box = at('.answer-box'), options = at('.question-scroll'), answers = at('.question-page-answer'); return { end: sheet.getBoundingClientRect().right - end.right, above: dismiss.bottom <= box.top && dismiss.top >= options.bottom, right: answers.right - dismiss.right }; });
  assert.ok(places.end < 10, `The buttons end the row: ${places.end}`); assert.ok(places.above, 'Dismiss stands between the answers and the box'); assert.ok(places.right < 20, `at the right: ${places.right}`);
  if (evidence) { for (const theme of Object.keys(THEMES)) { await drawIn(page, theme); await page.screenshot({ path: `${evidence}/question-window-${theme}.png` }); } await drawIn(page); }
  // Back to the card, and down to the line. It never opens by itself a second time.
  await button('Back to the card').click(); await stays(card, 'The card'); assert.equal(await page.getByRole('textbox', { name: 'Answer: Tree' }).inputValue(), 'oak'); await button('Open the question large').click(); await sheet.waitFor(); await button('Fold to one line').click(); await stays(row, 'One line'); await focused('Message');
  await row.locator('.request-heading').click(); await stays(card, 'Once per question'); await page.evaluate(() => { window.__asked = window.__state.pending; window.__replace({ activeThreadId: 'thread-two', pending: { approvals: [], userInputs: [], secrets: [] } }); }); await card.waitFor({ state: 'detached' }); await page.evaluate(id => window.__replace({ activeThreadId: id, pending: window.__asked }), first); await stays(card, 'also after another chat'); await none();
  // With nothing to read beside it the answers have the whole window.
  await ask('bare', 'window', { context: false }); await sheet.waitFor(); assert.equal(await sheet.locator('.question-page-content').count(), 0); assert.ok(await sheet.evaluate(sheet => sheet.getBoundingClientRect().width - sheet.querySelector('.question-page-answer').getBoundingClientRect().width < 4));
  if (evidence) { for (const theme of Object.keys(THEMES)) { await drawIn(page, theme); await page.screenshot({ path: `${evidence}/question-window-no-text-${theme}.png` }); } await drawIn(page); }
  await page.setViewportSize({ width: 420, height: 700 }); await page.waitForTimeout(100); assert.ok(await bar.locator('button').last().evaluate(one => one.getBoundingClientRect().right <= innerWidth && document.elementFromPoint(one.getBoundingClientRect().x + 9, one.getBoundingClientRect().y + 9)?.closest('button') === one), 'In a narrow tab, too'); if (evidence) await page.screenshot({ path: `${evidence}/question-window-narrow.png` });
  await page.setViewportSize({ width: 1000, height: 760 }); await none();

  // Never over a message that is being written: it waits, and the click on it opens the window.
  await message.click(); await page.keyboard.type('Half a mess'); await ask('late', 'window'); await stays(row, 'Over a message'); await page.keyboard.type('age'); assert.equal(await message.inputValue(), 'Half a message'); await row.locator('.request-heading').click(); await sheet.waitFor(); await button('Fold to one line').click(); await focused('Message'); assert.equal(await message.inputValue(), 'Half a message'); await none(); await message.fill(''); await page.waitForTimeout(1600);
  // Nor from someone who types elsewhere, and not later either.
  await page.evaluate(() => { const field = document.createElement('input'); field.id = 'elsewhere'; field.setAttribute('aria-label', 'Elsewhere'); document.body.append(field); field.focus(); }); await ask('typed', 'window'); await stays(card, 'Typed elsewhere'); assert.equal(await focus(), 'Elsewhere'); await page.evaluate(() => document.getElementById('elsewhere').remove()); await message.click().catch(() => undefined); await stays(card, 'and not later'); await none();
  // Nor from a note or an answer that is being written in the card when the setting changes.
  await message.click(); await ask('note', 'card'); await stays(card, 'The card'); await page.getByRole('button', { name: 'Add a note to Oak' }).click(); await focused('Note on Oak'); await page.keyboard.type('by the '); await page.evaluate(() => window.__replace({ questionOpensAs: 'window' })); await page.waitForTimeout(200); await page.keyboard.type('gate');
  assert.deepEqual([await sheet.count(), await page.getByRole('textbox', { name: 'Note on Oak' }).inputValue(), await page.getByRole('textbox', { name: 'Answer: Tree' }).inputValue()], [0, 'by the gate', ''], 'A note being written'); await none();
  await message.click(); await ask('words', 'card'); await focused('Answer: Tree'); await page.keyboard.type('An o'); await page.evaluate(() => window.__replace({ questionOpensAs: 'window' })); await page.waitForTimeout(200); await page.keyboard.type('ak'); assert.deepEqual([await sheet.count(), await page.getByRole('textbox', { name: 'Answer: Tree' }).inputValue()], [0, 'An oak'], 'An answer being written'); await none();
  // Only in the view in use: another one waits for the keyboard. A press on the card that brings it means the card.
  const use = on => page.evaluate(on => { if (on) { delete document.hasFocus; window.dispatchEvent(new Event('focus')); } else document.hasFocus = () => false; }, on);
  await use(false); await ask('away', 'window'); await stays(card, 'Another view is in use'); await page.waitForTimeout(150); assert.equal(await sheet.count(), 0); await use(true); await sheet.waitFor(); await none();
  await use(false); await ask('pressed', 'window'); await stays(card, 'In use elsewhere'); await page.evaluate(() => { document.querySelector('.question-card').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }); await use(true); await stays(card, 'Pressed on the card'); await none();
  // Another view of this chat has shown it already.
  await page.evaluate(() => window.__questionWindows.add('seen')); await ask('seen', 'window'); await stays(card, 'Seen in another view'); await none();
  // The narrow side bar opens it in an editor tab, as its button does.
  await page.evaluate(() => { document.body.dataset.secondaryChat = 'true'; }); await ask('side', 'window'); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'openInTab' && params.question?.requestId === 'side')); assert.equal(await sheet.count(), 0); await page.evaluate(() => { delete document.body.dataset.secondaryChat; }); await none();
  // Without fork features there is no window.
  await ask('plain', 'window', { fork: false }); await page.locator('.question-card, .pending-request').first().waitFor(); await page.waitForTimeout(200); assert.equal(await page.locator('.question-page, .question-plain-page').count(), 0); await none();
  await page.evaluate(state => window.__replace({ fork: undefined, answering: undefined, questionOpensAs: undefined, ...state }), original); await message.fill(''); await page.setViewportSize(viewport);
}
