import assert from 'node:assert/strict';

/** "Cite" on a selection and "Add to chat" on a picture, with fork features: at once, into what the user is writing, and one native step each. */
export async function verifyForkAddToChat(page, evidence) {
  const original = await page.evaluate(() => window.__state), message = page.getByRole('textbox', { name: 'Message', exact: true }), menu = page.getByRole('menu');
  await page.evaluate(() => {
    const now = new Date().toISOString(), id = window.__state.activeThreadId, picture = `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#2a6db0"/></svg>')}`;
    const item = (index, type, more) => ({ key: `c${index}`, sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: `c${index}`, threadId: id, ordinal: index, type, runId: 'cite', nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: now, completedAt: now, updatedAt: now, status: 'completed', ...more } });
    window.__ask = () => window.__replace({ pending: { approvals: [], secrets: [], userInputs: [{ requestId: 'cited', createdAt: now, responseCapability: 'live', dismissible: true, questions: [{ id: 'q', header: 'Color', question: 'Which one?', options: [{ label: 'Red', description: '' }] }] }] } });
    window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'cite', files: true, held: {} }, pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null },
      transcript: [item(0, 'user_message', { createdBy: 'user', creationSource: 'web', inputIntent: 'turn', messageId: 'c0', text: 'Please keep the **left** list.', attachments: [] }), item(1, 'assistant_message', { messageId: 'c1', streaming: false, text: `The list stays.\n\n![plan](${picture})` })] });
  });
  const cite = async source => {
    await source.evaluate(element => getSelection().selectAllChildren(element)); await source.click({ button: 'right' });
    assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Copy as plain text', 'Copy as Markdown', 'Cite']); await menu.getByRole('menuitem', { name: 'Cite' }).click();
  };
  const own = page.locator('.user-message .markdown p'), agent = page.locator('.assistant-message .markdown p').first(), picture = page.locator('.assistant-message img.chat-media');
  await message.fill(''); await message.focus(); await message.pressSequentially('See '); await cite(own);
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Message' && document.activeElement.value.includes('❝1')); assert.equal(await page.getByRole('dialog').count(), 0, 'No comment box in between');
  const cited = await message.inputValue(); await message.press('Control+z'); assert.equal(await message.inputValue(), 'See '); await message.press('Control+y'); assert.equal(await message.inputValue(), cited);
  // The chip goes to the message, and its pencil adds a comment.
  await page.locator('.context-chip .context-label').click(); await page.waitForFunction(() => CSS.highlights.has('t3-assistant-citation')); await page.getByRole('button', { name: 'Comment on this quote' }).click(); await page.getByRole('textbox', { name: 'Comment on selected text' }).fill('This one'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByRole('button', { name: 'Edit the comment' }).waitFor();
  if (evidence) await page.screenshot({ path: `${evidence}/fork-cite.png` });
  await message.fill(''); await message.pressSequentially('Look: '); await picture.click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Add to chat' }).click(); await page.waitForFunction(() => /\[Image \d+: plan(?:\.png)?\]/.test(document.querySelector('textarea[aria-label="Message"]').value));
  await page.waitForFunction(() => window.__requests.findLast(({ method }) => method === 'uploadAttachment')?.params.name === 'plan.png'); await message.focus(); await message.press('Control+z'); assert.equal(await message.inputValue(), 'Look: '); await message.fill('');
  // From the large view too, but not for a picture that is in the message already.
  await picture.click(); await page.getByRole('button', { name: 'Add to chat' }).click(); await page.locator('.visual-expanded').waitFor({ state: 'detached' }); await page.locator('.attachment-preview').last().click(); await page.locator('.visual-expanded').waitFor(); assert.equal(await page.getByRole('button', { name: 'Add to chat' }).count(), 0); await page.keyboard.press('Escape'); await message.fill(''); await page.waitForTimeout(1600);
  // With a question open it is the box the user is in: their message first, then the answer, before its field was ever used.
  for (const remove of await page.locator('.composer-attachment').getByRole('button', { name: /^Remove/ }).all()) await remove.click({ timeout: 2000 }).catch(() => undefined);
  await message.focus(); await page.evaluate(() => window.__ask()); await page.locator('.question-card').waitFor(); await cite(agent); await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.includes('❝1')); await message.fill('');
  await page.getByRole('tab', { name: 'Answer', exact: true }).click(); const answer = page.locator('.answer-box .question-custom'); await answer.waitFor(); await cite(agent); await page.waitForFunction(() => document.querySelector('.answer-box .question-custom').value === '> The list stays.\n\n'); await answer.press('Control+z'); assert.equal(await answer.inputValue(), '');
  await picture.click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Add to chat' }).click(); await page.locator('.answer-files').getByText('plan.png').waitFor(); assert.equal(await page.locator('textarea[aria-label="Message"]').inputValue(), '');
  assert.ok(await page.locator('.answer-files .composer-chip').evaluate(chip => { const outer = chip.getBoundingClientRect(), inner = chip.querySelector('img').getBoundingClientRect(); return inner.top >= outer.top && inner.bottom <= outer.bottom && inner.left >= outer.left; }), 'The picture stays inside its frame');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-add-to-answer.png` });
  // A picture that takes a while goes to where the user was at the click, whatever they open meanwhile.
  await page.evaluate(() => { const real = HTMLCanvasElement.prototype.toBlob, waiting = []; HTMLCanvasElement.prototype.toBlob = function (...args) { waiting.push(() => real.apply(this, args)); }; window.__waits = () => waiting.length; window.__ready = () => { for (const go of waiting.splice(0)) go(); }; window.__fast = () => { HTMLCanvasElement.prototype.toBlob = real; }; });
  const add = async () => { await picture.click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Add to chat' }).click(); await page.waitForFunction(() => window.__waits() === 1); }, files = page.locator('.answer-files .composer-chip'), ready = () => page.evaluate(() => window.__ready());
  const pictures = () => page.locator('textarea[aria-label="Message"]').evaluate(field => field.value.match(/\[Image \d+: plan(?:\.png)?\]/g)?.length ?? 0), toMessage = page.getByRole('tab', { name: 'My message' }), toAnswer = page.getByRole('tab', { name: 'Answer', exact: true });
  await add(); await toMessage.click(); await ready(); await page.waitForFunction(() => window.__held.cited.files.length === 2); assert.equal(await pictures(), 0, 'Begun in the answer');
  await message.focus(); await add(); await toAnswer.click(); await answer.pressSequentially('Go'); await ready(); await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.includes('plan')); assert.equal(await files.count(), 2, 'Begun in the message'); assert.equal(await answer.evaluate(field => field === document.activeElement), true); await answer.pressSequentially(' on'); assert.equal(await answer.inputValue(), 'Go on');
  await toMessage.click(); await message.fill('Here'); await page.waitForTimeout(100); await add();
  const other = await page.evaluate(() => { const { activeThreadId, pending, threads } = window.__state; window.__before = { activeThreadId, pending }; const other = threads.find(thread => thread.id !== activeThreadId).id; window.__replace({ activeThreadId: other, pending: { approvals: [], userInputs: [], secrets: [] } }); return other; });
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value !== 'Here'); await ready(); await page.waitForTimeout(400); assert.equal(await pictures(), 0, `Not into ${other}`);
  await page.evaluate(() => { window.__fast(); window.__replace(window.__before); }); await page.waitForFunction(() => /^Here.*plan/.test(document.querySelector('textarea[aria-label="Message"]').value)); assert.equal(await pictures(), 1);
  await page.evaluate(state => window.__replace({ fork: undefined, answering: undefined, ...state }), original);
  console.log('PASS: Cite and Add to chat go at once into the message or the open answer, one undo step each; the chip goes back to its message and its pencil comments.');
}
