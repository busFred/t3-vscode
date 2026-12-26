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
  // Also before the answer field was ever used.
  const field = sheet.getByRole('textbox', { name: 'Answer: Which window' });
  await own.click({ button: 'right' });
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
  assert.equal((await last(page, 'openInTab')).question.requestId, 'again'); assert.deepEqual(await page.evaluate(() => window.__answers.again.answers), { three: { customAnswer: 'One' } });
  assert.equal(await sheet.count(), 0);
  await card.getByRole('button', { name: 'Dismiss' }).click(); await ask.getByRole('button', { name: 'Dismiss' }).click();
  assert.deepEqual(await last(page, 'dismissRequest'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'again' });
  // A picture in an answer has no viewer: a click on its larger preview does nothing to the file.
  const usage = card.getByRole('textbox', { name: 'Answer: Usage' }), message = page.getByRole('textbox', { name: 'Message', exact: true });
  const ready = count => page.waitForFunction(count => document.querySelectorAll('.answer-files .composer-chip').length === count && !document.querySelector('.answer-files').textContent.includes('Uploading'), count);
  const install = () => page.evaluate(() => {
    const now = new Date().toISOString(), id = window.__state.activeThreadId, questions = [{ id: 'three', header: 'Usage', question: 'What should it show?', options: [] }];
    delete document.body.dataset.secondaryChat; document.body.dataset.surface = 'panel';
    const row = status => ({ key: 'closed', sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: 'closed', threadId: id, ordinal: 1, type: 'user_input_request', requestId: 'later', questions, responseMode: 'message', status, runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: now, completedAt: null, updatedAt: now } });
    const fork = { window: 'one', groups: [], answerFiles: true, questionReopen: true };
    window.__open = (requestId, more) => window.__replace({ transcript: [row('waiting')], fork, answerDrafts: undefined, pending: { approvals: [], secrets: [], userInputs: [{ requestId, createdAt: now, responseCapability: 'live', dismissible: true, questions }] }, ...more });
    window.__close = more => window.__replace({ transcript: [row('cancelled')], fork, pending: { approvals: [], secrets: [], userInputs: [] }, ...more });
  });
  await install(); await page.evaluate(() => window.__open('later'));
  await usage.fill('Not yet'); await usage.evaluate(field => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 300; const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await ready(1); await card.locator('.answer-files img').hover(); const larger = page.locator('.hover-preview'); await larger.waitFor(); await larger.click(); await larger.waitFor({ state: 'detached' });
  assert.equal(await card.getByText('shot.png').count(), 1, 'The file stays');
  // Moved to another place right after typing: the answer is saved before the old view may go.
  await usage.pressSequentially('!'); await page.evaluate(() => window.postMessage({ event: 'prepareChat', data: 'move' }, '*'));
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'chatPrepared' && request.params.token === 'move'));
  assert.equal(await page.evaluate(() => { const at = window.__requests.findIndex(request => request.method === 'chatPrepared' && request.params.token === 'move'); return window.__requests.slice(0, at).findLast(request => request.method === 'saveAnswer').params.answer.answers.three.customAnswer; }), 'Not yet!');
  await page.evaluate(() => window.postMessage({ event: 'resumeChat' }, '*')); await usage.press('Backspace');
  // A dismissed question keeps its answer and its file, over a reload of the page, and its row in the chat brings it back.
  const draft = await message.inputValue();
  await page.evaluate(() => window.__close()); await card.waitFor({ state: 'detached' });
  await page.getByText('You dismissed this question.').waitFor(); if (evidence) await page.screenshot({ path: `${evidence}/fork-question-closed.png` });
  await page.getByRole('button', { name: 'Answer after all' }).click();
  assert.deepEqual(await last(page, 'reopenQuestion'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'later' });
  assert.equal(await message.inputValue(), draft, 'Nothing moved to the message box');
  await page.waitForFunction(() => window.__answers.later.answers.three.customAnswer === 'Not yet');
  await page.reload(); await message.waitFor(); await install(); await page.evaluate(() => window.__open('later:reopened:c1'));
  await page.waitForFunction(() => document.querySelector('.question-custom')?.value === 'Not yet'); await ready(1); await card.getByText('shot.png').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Answer after all' }).count(), 0);
  // Fork features off, also for a window that starts that way: the card has the text and says that it cannot send the file.
  await page.reload(); await message.waitFor(); await install(); await page.evaluate(() => window.__open('later:reopened:c1', { fork: undefined, answerDrafts: { files: { later: 1 }, left: [] } }));
  await page.waitForFunction(() => document.querySelector('.question-custom')?.value === 'Not yet');
  await page.evaluate(() => window.__open('later:reopened:c1')); await ready(1);
  await page.evaluate(() => window.__replace({ fork: undefined, answerDrafts: { files: { later: 1 }, left: [] } }));
  await page.getByText('A file belongs to this answer').waitFor(); assert.equal(await page.getByRole('textbox', { name: 'Answer: Usage' }).inputValue(), 'Not yet');
  await page.getByRole('button', { name: 'Submit without the files' }).waitFor();
  // A side question takes its file along.
  await page.evaluate(() => window.__open('later:reopened:c1')); await ready(1); await usage.fill('/side What does this show?'); await card.getByRole('button', { name: 'Submit answer' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'sendMessage' && request.params.fromQuestion)); assert.equal((await last(page, 'sendMessage')).attachmentIds.length, 1);
  await page.locator('.answer-files').waitFor({ state: 'detached' }); assert.equal(await page.evaluate(() => window.__requests.some(request => request.method === 'releaseAttachment')), false);
  // Too much for the message box: nothing of the answer is lost, and it can be tried again.
  await usage.fill('Also this'); await page.waitForFunction(() => window.__answers.later.answers.three.customAnswer === 'Also this');
  await page.evaluate(() => { const base64 = btoa('x'.repeat(1000)); window.__answers.later.files = Array.from({ length: 101 }, (_, index) => ({ key: `f${index}`, question: 'three', name: `${index}.txt`, type: 'text/plain', base64 })); });
  await page.evaluate(() => window.__close({ answerDrafts: { files: {}, left: ['later'] } }));
  await page.getByText('An answer of yours was not sent.').waitFor(); assert.equal(await page.evaluate(() => window.__answers.later.files.length), 101); assert.equal((await message.inputValue()).includes('Also this'), false);
  await page.evaluate(() => { window.__answers.later.files.length = 1; }); await page.getByRole('button', { name: 'Try again' }).click();
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.endsWith('> What should it show?\n\nAlso this') && !window.__answers.later);
  await page.locator('.composer-box').getByText('0.txt').first().waitFor();
  // One native edit: one step back takes it out again, and one forward brings it back.
  await message.focus(); await page.keyboard.press('Control+z'); assert.equal((await message.inputValue()).includes('Also this'), false);
  await page.keyboard.press('Control+Shift+z'); assert.ok((await message.inputValue()).endsWith('> What should it show?\n\nAlso this'));
  await page.setViewportSize(viewport);
  await page.evaluate(({ state, className }) => { delete document.body.dataset.secondaryChat; document.body.className = className; window.__replace({ fork: undefined, ...state }); }, original);
  console.log('PASS: question card with fork features: one question at a time, shared part folded, Dismiss asks, files and cited text in answers, its page and the way back; an unsent answer survives dismissing, a reload, the switch and a full message box.');
}
