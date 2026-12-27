import assert from 'node:assert/strict';

/** What comes late finds its own place: an opening nobody wants any more, a picture, a comment, a cited text, a message that was taken back, and a word an input method never ended. */
export async function verifyForkLate(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), input = await page.context().newCDPSession(page), message = page.getByRole('textbox', { name: 'Message', exact: true }), box = name => page.getByRole('textbox', { name: `Answer: ${name}` }), sheet = page.locator('.question-page, .question-plain-page');
  const text = () => page.evaluate(() => document.querySelector('textarea[aria-label="Message"]').value), settle = (ms = 120) => page.waitForTimeout(ms), toMessage = page.getByRole('tab', { name: 'My message' }), toAnswer = page.getByRole('tab', { name: 'Answer', exact: true });
  const pose = (ids, fork = { window: 'one', groups: [] }, more = {}) => page.evaluate(({ ids, fork, more }) => window.__replace({ fork: fork ?? undefined, answering: { machine: 'far', files: true, held: Object.fromEntries(ids.map(id => [id, { revision: 1, answers: {}, files: [], ...more }])) }, pending: { approvals: [], secrets: [], userInputs: ids.map(id => ({ requestId: id, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'one', header: id, question: `What about ${id}?`, options: [{ label: 'Yes', description: '' }] }] })) } }), { ids, fork, more });
  const event = (event, data) => page.evaluate(({ event, data }) => window.postMessage({ event, data: { draftKey: window.__state.activeThreadId, threadId: window.__state.activeThreadId, ...data } }, '*'), { event, data });
  await page.setViewportSize({ width: 1000, height: 760 }); await page.evaluate(() => window.__replace({ transcript: [window.__fixtures.user, window.__fixtures.assistant] })); await pose([]); await message.fill('');

  // Enlarge, then My message: it does not come back with the next change of the page.
  await message.fill('Hi'); await pose(['big']); await toAnswer.click(); await box('big').waitFor(); await event('openQuestion', { requestId: 'big' }); await sheet.waitFor(); await sheet.getByRole('button', { name: 'Back to the chat' }).click(); await toMessage.click(); await settle();
  await pose(['big']); await settle(); assert.deepEqual([await sheet.count(), await page.locator('.answer-box').count(), await message.isVisible()], [0, 0, true], 'My message stays');
  // A click on blank space in the large question leaves the keys with it. The same without fork features, for an answer that was begun with them.
  for (const [id, fork] of [['big'], ['plain', null]]) {
    await pose([]); await message.fill('Hi'); await pose([id], fork); if (fork === null) { if (!await box(id).count()) await page.locator('.question-card .request-heading').click(); } else await toAnswer.click(); await box(id).waitFor();
    await page.locator('[data-question-large]').click(); await sheet.waitFor(); const at = await page.locator('.question-page-content').boundingBox(); await page.mouse.click(at.x + at.width / 2, at.y + at.height - 12); await page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached', timeout: 1_500 });
  }
  // Cite while the answer is being sent: nowhere, least of all into the message.
  await pose([]); await message.fill('Hi'); await pose(['busy'], undefined, { sending: true }); await toAnswer.click(); await box('busy').waitFor(); assert.equal(await box('busy').isDisabled(), true);
  const cite = async () => { const line = page.locator('.assistant-message .markdown p').first(); await line.evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); getSelection().removeAllRanges(); getSelection().addRange(range); document.dispatchEvent(new Event('selectionchange')); }); await line.click({ button: 'right', position: { x: 20, y: 6 } }); await page.getByRole('menuitem', { name: /^(Cite|Quote)/ }).first().click(); await settle(); };
  await cite(); assert.equal(await text(), 'Hi'); await pose([]); await settle();

  // A late picture finds the caret, whatever is marked by then: words, or another picture's label.
  const late = () => page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; canvas.getContext('2d').fillRect(0, 0, 40, 40); window.dispatchEvent(new CustomEvent('t3-add-to-message', { cancelable: true, detail: new Promise(done => { window.__give = () => canvas.toBlob(blob => done(new File([blob], 'plan.png', { type: 'image/png' }))); }) })); });
  await message.fill('Keep these words'); await late(); await message.evaluate(field => field.setSelectionRange(5, 10)); await page.evaluate(() => window.__give()); await page.waitForFunction(() => /plan/.test(document.querySelector('textarea[aria-label="Message"]').value)); assert.match(await text(), /^Keep these\s*\[Image \d+: plan\.png\]\s*words$/);
  const once = await text(), label = once.match(/\[Image \d+: plan\.png\]/)[0]; await late(); await message.evaluate((field, label) => { const at = field.value.indexOf(label); field.setSelectionRange(at, at + label.length); }, label); await page.evaluate(() => window.__give());
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.match(/plan\.png/g)?.length === 2); assert.ok((await text()).includes(label), 'The first picture stays'); await message.focus(); await page.keyboard.press('Control+z'); assert.equal(await text(), once, 'One undo step');
  for (const remove of await page.locator('.composer-attachment').getByRole('button', { name: /^Remove/ }).all()) await remove.click({ timeout: 2_000 }).catch(() => undefined); await message.fill('');

  // A comment goes to its quote, also when another one before it is gone by the time it is saved.
  await cite(); await cite(); await settle(); assert.equal(await page.locator('.context-chip').count(), 2); const marks = await text();
  await page.getByRole('button', { name: 'Comment on this quote' }).nth(1).click(); await page.getByRole('textbox', { name: 'Comment on selected text' }).fill('The second'); await page.evaluate(() => document.querySelector('.context-chip [aria-label^="Remove reference"]').click()); await settle();
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await settle(); assert.equal(await page.getByRole('button', { name: 'Edit the comment' }).count(), 1, 'It has its comment'); assert.equal(await page.locator('.context-chip').count(), 1); assert.notEqual(await text(), marks); await message.fill(''); await settle();

  // Edit from here: what was written meanwhile stays, under the text that came back, and the focus where it is. One undo step.
  await message.click(); await page.keyboard.type('meanwhile'); await event('initializeDraft', { draft: { text: 'What I asked', contexts: [] }, above: true }); await page.waitForFunction(() => /What I asked/.test(document.querySelector('textarea[aria-label="Message"]').value)); assert.equal(await text(), 'What I asked\n\nmeanwhile'); await message.focus(); await page.keyboard.press('Control+z'); assert.equal(await text(), 'meanwhile');

  // An input method that stops without a word about it, as when the window loses the keyboard: references come, and the answer undoes again.
  for (const how of ['blur', 'key']) {
    await message.fill('Hi '); await pose([`ime-${how}`]); await toAnswer.click(); const answer = box(`ime-${how}`); await answer.click(); await page.keyboard.type('a');
    await answer.evaluate(field => { field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); }); await event('insertReference', { reference: { type: 'file', label: 'wait.md', path: '/tmp/t3-vscode/wait.md', uri: 'file:///tmp/t3-vscode/wait.md' } }); await settle(400); assert.equal(await text(), 'Hi ', 'It waits');
    if (how === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur'))); else await page.keyboard.type('b');
    await page.waitForFunction(() => /wait\.md/.test(document.querySelector('textarea[aria-label="Message"]').value), null, { timeout: 2_000 }); await toAnswer.click(); await answer.click(); await page.keyboard.press('Control+z'); assert.notEqual(await answer.inputValue(), how === 'blur' ? 'a' : 'ab', 'Undo works'); await pose([]); await settle();
  }
  await message.fill(''); await page.evaluate(state => window.__replace({ fork: undefined, answering: undefined, ...state }), original); await page.setViewportSize(viewport);
  console.log('PASS: what comes late finds its own place, and an opening that is not wanted any more stays away.');
}
