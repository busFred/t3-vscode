import assert from 'node:assert/strict';

const last = (page, method) => page.evaluate(method => window.__requests.findLast(request => request.method === method)?.params, method);
/** The question card with fork features: one question at a time, Dismiss that asks, files and cited text, and its page. */
export async function verifyForkQuestion(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className })), viewport = page.viewportSize();
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.evaluate(() => {
    const option = label => ({ label, description: '' }), text = markdown => [{ type: 'markdown', markdown }];
    const prompt = { requestId: 'ask', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, context: text('Shared: **all of it** is about the new list.'), questions: [
      { id: 'one', header: 'Workspaces', question: 'Where do they stand?', options: [option('Own tab'), option('Same list')], context: text('Own part of the first question.') },
      { id: 'two', header: 'Which window', question: 'Where should a workspace open?', options: [option('New window'), option('This window')], context: text(`Own part of the second question.\n\n${'A longer line of text to scroll through.\n\n'.repeat(30)}`) },
      { id: 'three', header: 'Usage', question: 'What should it show?', options: [] }] };
    window.__replace({ fork: { window: 'one', groups: [], answerFiles: true }, pending: { approvals: [], userInputs: [prompt], secrets: [] } });
  });
  const card = page.locator('.question-card'), sheet = page.locator('.question-page'), tab = name => page.getByRole('tab', { name });
  // One question at a time: its own part first, and what all share folded from the second one on.
  await card.getByText('Where do they stand?').waitFor();
  assert.equal(await card.locator('fieldset').count(), 1);
  assert.match(await card.innerText(), /Own part of the first question\.[^]*Shared: all of it/);
  await card.getByRole('radio', { name: 'Same list' }).check(); await tab('Workspaces, answered').waitFor();
  await card.getByRole('button', { name: 'Next' }).click();
  await card.getByText('Own part of the second question.').waitFor();
  assert.equal(await card.getByText('Own part of the first question.').count(), 0);
  assert.equal(await page.locator('.pending-requests').evaluate(list => list.scrollTop), 0);
  assert.equal(await card.locator('details.question-shared').evaluate(shared => [shared.open, shared.firstChild.textContent].join()), 'false,What all three questions are about');
  // Dismissing asks; Escape and Keep leave the question.
  await card.getByRole('button', { name: 'Dismiss' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Dismiss this question?' }); await ask.waitFor();
  assert.ok(await ask.getByRole('button', { name: 'Keep' }).evaluate(element => element === document.activeElement));
  assert.ok(await page.locator('.pending-requests').evaluate(element => getComputedStyle(element).overflowY === 'auto' && element.getBoundingClientRect().bottom <= document.querySelector('.composer-box').getBoundingClientRect().top + 1), 'The card stays above the message box while it asks');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-dismiss.png` });
  await page.keyboard.press('Escape'); await ask.waitFor({ state: 'detached' });
  await card.getByRole('button', { name: 'Dismiss' }).click(); await ask.getByRole('button', { name: 'Keep' }).click();
  assert.equal(await last(page, 'dismissRequest'), undefined);
  // Its page keeps what was chosen, and the other way round.
  await card.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor();
  assert.equal(await page.locator('.chat-conversation').evaluate(chat => chat.inert), true);
  await tab('Workspaces, answered').click(); assert.equal(await sheet.getByRole('radio', { name: 'Same list' }).isChecked(), true);
  await tab('Which window').click();
  const own = sheet.getByText('Own part of the second question.');
  await own.evaluate(node => getSelection().selectAllChildren(node));
  const field = sheet.getByRole('textbox', { name: 'Answer: Which window' }); await field.focus();
  await own.evaluate(node => getSelection().selectAllChildren(node)); await own.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Cite in the answer' }).click();
  assert.equal(await field.inputValue(), '> Own part of the second question.\n\n');
  await field.press('Control+z'); assert.equal(await field.inputValue(), ''); await field.pressSequentially('As before');
  // A pasted picture and a dropped file go with the answer.
  const give = (type, target) => target.evaluate((node, type) => {
    const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], type === 'paste' ? 'shot.png' : 'notes.txt', { type: type === 'paste' ? 'image/png' : 'text/plain' }));
    node.dispatchEvent(type === 'paste' ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }) : new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  }, type);
  await give('paste', field); await give('drop', field);
  await page.waitForFunction(() => [...document.querySelectorAll('.answer-files .composer-chip')].length === 2 && !document.querySelector('.answer-files').textContent.includes('Uploading'));
  assert.equal((await last(page, 'uploadAttachment')).answer, true);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-page.png` });
  await sheet.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' });
  assert.equal(await card.getByRole('textbox', { name: 'Answer: Which window' }).inputValue(), 'As before'); assert.equal(await card.locator('.answer-files .composer-chip').count(), 2);
  await card.getByRole('button', { name: 'Next' }).click();
  assert.equal(await card.getByRole('button', { name: 'Submit answers' }).isDisabled(), true);
  await card.getByRole('textbox', { name: 'Answer: Usage' }).fill('Both weeks');
  await page.evaluate(() => { window.__pendingBefore = window.__state.pending; });
  await card.getByRole('button', { name: 'Submit answers' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'respondToRequest' && request.params.requestId === 'ask'));
  const sent = await last(page, 'respondToRequest');
  assert.deepEqual(sent.answers, { one: 'Same list', two: 'As before', three: 'Both weeks' }); assert.equal(sent.attachmentIds.two.length, 2);
  // In the side bar the page opens as an editor tab, with what was typed.
  await page.evaluate(() => { document.body.dataset.secondaryChat = 'true'; const [prompt] = window.__pendingBefore.userInputs; window.__replace({ pending: { approvals: [], secrets: [], userInputs: [{ ...prompt, requestId: 'again', questions: prompt.questions.slice(2) }] } }); });
  await card.getByRole('textbox', { name: 'Answer: Usage' }).fill('One'); await card.getByRole('button', { name: 'Open the question large' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'openInTab' && request.params?.question));
  assert.deepEqual((await last(page, 'openInTab')).question.answers, { three: { customAnswer: 'One' } });
  assert.equal(await sheet.count(), 0);
  await card.getByRole('button', { name: 'Dismiss' }).click(); await ask.getByRole('button', { name: 'Dismiss' }).click();
  assert.deepEqual(await last(page, 'dismissRequest'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'again' });
  await page.setViewportSize(viewport);
  await page.evaluate(({ state, className }) => { delete document.body.dataset.secondaryChat; document.body.className = className; window.__replace({ fork: undefined, ...state }); }, original);
  console.log('PASS: question card with fork features: one question at a time, shared part folded, Dismiss asks, files and cited text in answers, its page and the way back.');
}
