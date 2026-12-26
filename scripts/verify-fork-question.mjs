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
  await page.waitForFunction(() => [...document.querySelectorAll('.answer-files .composer-chip')].length === 2 && true);
  assert.equal(await page.evaluate(() => window.__requests.some(request => request.method === 'uploadAttachment' && request.params.name === 'shot.png')), false, 'The extension uploads it');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-page.png` });
  await sheet.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' });
  assert.equal(await card.getByRole('textbox', { name: 'Answer: Which window' }).inputValue(), 'As before'); assert.equal(await card.locator('.answer-files .composer-chip').count(), 2);
  await card.getByRole('button', { name: 'Next' }).click();
  assert.equal(await card.getByRole('button', { name: 'Submit answers' }).isDisabled(), true);
  await card.getByRole('textbox', { name: 'Answer: Usage' }).fill('Both weeks');
  await page.evaluate(() => { window.__pendingBefore = window.__state.pending; });
  await page.waitForFunction(() => window.__held.ask.answers.three?.customAnswer === 'Both weeks');
  await page.evaluate(() => { const { answers, files } = window.__held.ask; window.__sent = { answers: Object.fromEntries(Object.entries(answers).map(([id, answer]) => [id, answer.customAnswer || answer.selectedOptionValues])), files: files.map(file => file.name) }; });
  await card.getByRole('button', { name: 'Submit answers' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'respondToRequest' && request.params.requestId === 'ask'));
  const { held, answers } = await last(page, 'respondToRequest'); assert.deepEqual([typeof held, answers], ['number', undefined]); assert.deepEqual(await page.evaluate(() => window.__sent), { answers: { one: ['Same list'], two: 'As before', three: 'Both weeks' }, files: ['shot.png', 'notes.txt'] });
  // In the side bar the page opens as an editor tab, with what was typed.
  await page.evaluate(() => { document.body.dataset.secondaryChat = 'true'; const [prompt] = window.__pendingBefore.userInputs; window.__replace({ pending: { approvals: [], secrets: [], userInputs: [{ ...prompt, requestId: 'again', questions: prompt.questions.slice(2) }] } }); });
  await card.getByRole('textbox', { name: 'Answer: Usage' }).fill('One'); await card.getByRole('button', { name: 'Open the question large' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'openInTab' && request.params?.question));
  assert.equal((await last(page, 'openInTab')).question.requestId, 'again'); assert.equal(await page.evaluate(() => window.__held.again.answers.three.customAnswer), 'One');
  assert.equal(await sheet.count(), 0);
  await card.getByRole('button', { name: 'Dismiss' }).click(); await ask.getByRole('button', { name: 'Dismiss' }).click();
  assert.deepEqual(await last(page, 'dismissRequest'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'again' });
  const usage = card.getByRole('textbox', { name: 'Answer: Usage' }), message = page.getByRole('textbox', { name: 'Message', exact: true });
  const ready = count => page.waitForFunction(count => document.querySelectorAll('.answer-files .composer-chip').length === count && true, count);
  const answer = () => page.evaluate(() => { const { answers, files } = window.__held.later; return [answers.three?.customAnswer, files.map(file => file.name)]; });
  await page.evaluate(() => {
    const now = new Date().toISOString(), id = window.__state.activeThreadId, questions = [{ id: 'three', header: 'Usage', question: 'What should it show?', options: [] }];
    delete document.body.dataset.secondaryChat;
    const row = status => ({ key: 'closed', sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: 'closed', threadId: id, ordinal: 1, type: 'user_input_request', requestId: 'later', questions, responseMode: 'message', status, runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: now, completedAt: null, updatedAt: now } });
    const fork = { window: 'one', groups: [], answerFiles: true, questionReopen: true };
    window.__open = (requestId, more) => window.__replace({ transcript: [row('waiting')], fork, pending: { approvals: [], secrets: [], userInputs: [{ requestId, createdAt: now, responseCapability: 'live', dismissible: true, questions }] }, ...more });
    window.__close = more => window.__replace({ transcript: [row('cancelled')], fork, pending: { approvals: [], secrets: [], userInputs: [] }, ...more });
    window.__open('later');
  });
  await usage.fill('Not yet'); await usage.evaluate(field => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 300; const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await ready(1); await card.locator('.answer-files img').hover(); const larger = page.locator('.hover-preview'); await larger.waitFor(); await larger.click(); await larger.waitFor({ state: 'detached' });
  assert.equal(await card.getByText('shot.png').count(), 1, 'A click on its larger picture leaves the file');
  // Another view changes it: this one shows that, and typing goes on as native edits.
  await page.evaluate(() => { const held = window.__held.later; held.revision += 1; held.files = [...held.files, { key: 'other', question: 'three', name: 'other.txt', type: 'text/plain' }]; window.__replace({ answers: { later: held } }); });
  await ready(2); await card.getByRole('button', { name: 'Remove other.txt' }).click(); await ready(1);
  await usage.pressSequentially('!'); assert.equal(await usage.inputValue(), 'Not yet!'); await usage.press('Control+z'); assert.equal(await usage.inputValue(), 'Not yet');
  // Moved right after typing: the extension has the last words before the old view may go.
  await usage.pressSequentially('?'); await page.evaluate(() => window.postMessage({ event: 'prepareChat', data: 'move' }, '*'));
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'chatPrepared' && request.params.token === 'move')); assert.deepEqual(await answer(), ['Not yet?', ['shot.png']]);
  await page.evaluate(() => window.postMessage({ event: 'resumeChat' }, '*'));
  // Dismissed: it stays with its question. Nothing is moved, uploaded or deleted by itself.
  const draft = await message.inputValue(), quiet = await page.evaluate(() => window.__requests.length), line = page.getByRole('group', { name: 'Your answer' });
  await page.evaluate(() => window.__close()); await card.waitFor({ state: 'detached' }); await line.getByText('Your answer was not sent.').waitFor(); await page.waitForTimeout(300);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-closed.png` });
  assert.equal(await page.evaluate(quiet => window.__requests.slice(quiet).some(({ method }) => /ttachment|nswer|Draft/.test(method)), quiet), false); assert.equal(await message.inputValue(), draft);
  await page.getByRole('button', { name: 'Answer after all' }).click();
  assert.deepEqual(await last(page, 'reopenQuestion'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'later' });
  await page.evaluate(() => window.__open('later:reopened:c1')); await usage.waitFor(); assert.equal(await usage.inputValue(), 'Not yet?'); await ready(1); assert.equal(await line.count(), 0);
  // Fork features switched off with a file in the card.
  await page.evaluate(() => window.__replace({ fork: undefined })); await page.getByText('A file belongs to this answer').waitFor(); await page.getByRole('button', { name: 'Submit without the files' }).waitFor();
  assert.equal(await page.getByRole('textbox', { name: 'Answer: Usage' }).inputValue(), 'Not yet?'); await page.evaluate(() => window.__open('later:reopened:c1'));
  // A side question is sent by the extension too, with its files.
  await usage.fill('/side What does this show?'); await card.getByRole('button', { name: 'Submit answer' }).click(); await page.waitForFunction(() => window.__requests.some(request => request.method === 'askAside'));
  const { question, revision } = await last(page, 'askAside'); assert.deepEqual([question, revision], ['three', await page.evaluate(() => window.__held.later.revision)]);
  // Into the message box: too many files change nothing; then text and file stand there, and only then the answer goes.
  await usage.fill('Also this'); await page.waitForFunction(() => window.__held.later.answers.three.customAnswer === 'Also this');
  await page.evaluate(() => { const held = window.__held.later; window.__few = { files: held.files, base64: held.base64 }; held.files = Array.from({ length: 101 }, (_, index) => ({ key: `f${index}`, question: 'three', name: `${index}.txt`, type: 'text/plain' })); held.base64 = Object.fromEntries(held.files.map(file => [file.key, btoa('x')])); held.unsure = true; window.__close({ answers: { later: held } }); });
  await line.getByText('This may have been sent.').waitFor(); const chips = await page.locator('.composer-attachment').count(), before = await message.inputValue();
  await line.getByRole('button', { name: 'Put it in the message box' }).click(); await line.getByRole('alert').waitFor(); assert.deepEqual([await message.inputValue(), await page.locator('.composer-attachment').count(), await page.evaluate(() => window.__held.later.files.length)], [before, chips, 101]);
  await page.evaluate(() => Object.assign(window.__held.later, window.__few)); await line.getByRole('button', { name: 'Put it in the message box' }).click();
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.endsWith('> What should it show?\n\nAlso this') && !window.__held.later); assert.equal(await page.locator('.composer-attachment').count(), chips + 1);
  const { placed } = await last(page, 'deleteAnswer'); assert.deepEqual([placed.text, placed.files.length], ['> What should it show?\n\nAlso this', 1]);
  // One native edit: one step back takes it out again, and one forward brings it back.
  await message.focus(); await page.keyboard.press('Control+z'); assert.equal((await message.inputValue()).includes('Also this'), false);
  await page.keyboard.press('Control+Shift+z'); assert.ok((await message.inputValue()).endsWith('> What should it show?\n\nAlso this'));
  await page.setViewportSize(viewport);
  await page.evaluate(({ state, className }) => { delete document.body.dataset.secondaryChat; document.body.className = className; window.__replace({ fork: undefined, ...state }); }, original);
  console.log('PASS: question card with fork features: one question at a time, shared part folded, Dismiss asks, files and cited text in answers, its page and the way back; an answer that was not sent waits under its question until a click, and nothing is lost on the way to the message box.');
}
