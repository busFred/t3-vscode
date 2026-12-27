import assert from 'node:assert/strict';

const last = (page, method) => page.evaluate(method => window.__requests.findLast(request => request.method === method)?.params, method);
/** An answer and a note come back with their own undo after the message, another question and the large window, and never take the message's. */
async function verifyKeptUndo(page) {
  await page.evaluate(() => {
    const question = id => ({ id, header: id, question: `What about ${id}?`, options: [{ label: 'Yes', description: '' }] });
    window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], secrets: [], userInputs: [] } });
    window.__trees = () => window.__replace({ pending: { approvals: [], secrets: [], userInputs: [{ requestId: 'kept', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [question('oak'), question('elm')] }] } });
  });
  const oak = page.getByRole('textbox', { name: 'Answer: oak' }), elm = page.getByRole('textbox', { name: 'Answer: elm' }), note = page.getByRole('textbox', { name: 'Note on Yes' }), message = page.getByRole('textbox', { name: 'Message', exact: true }), sheet = page.locator('.question-page');
  const toMessage = page.getByRole('tab', { name: 'My message' }), toAnswer = page.getByRole('tab', { name: 'Answer', exact: true }), tab = name => page.getByRole('tab', { name: new RegExp(`^${name}`) });
  const steps = async (field, key, texts, what) => { for (const text of texts) { await page.keyboard.press(`Control+${key}`); await page.waitForTimeout(20); assert.equal(await field.inputValue(), text, what); } };
  const round = async (field, what) => { await steps(field, 'z', ['tal', 'ta', 't', ''], what); await steps(field, 'y', ['t', 'ta', 'tal', 'tall'], `${what}, again`); };
  await message.click(); await page.keyboard.type('Hi'); await page.evaluate(() => window.__trees()); await toAnswer.click(); await oak.waitFor(); await page.keyboard.type('tall');
  await toMessage.click(); await toAnswer.click(); await oak.waitFor(); await round(oak, 'My message and back');
  await tab('elm').click(); await elm.click(); await page.keyboard.type('e'); await tab('oak').click(); await oak.click(); await round(oak, 'The next question and back');
  await page.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor(); await round(oak, 'In the large window'); await page.keyboard.type('!'); await sheet.getByRole('button', { name: 'Bold' }).click(); assert.equal(await oak.inputValue(), 'tall!**text**');
  await page.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' }); await oak.click(); await steps(oak, 'z', ['tall!', 'tall', 'tal'], 'Typed large, taken back in the card');
  // What was taken back can be made again after the way over the message, and typing goes on from there.
  await toMessage.click(); await toAnswer.click(); await oak.waitFor(); await steps(oak, 'y', ['tall', 'tall!'], 'Redo'); await steps(oak, 'z', ['tall'], 'and back'); await page.waitForFunction(() => window.__held.kept.answers.oak.customAnswer === 'tall');
  await page.getByRole('button', { name: 'Add a note to Yes' }).click(); await page.keyboard.type('no'); await page.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor(); await note.click(); await steps(note, 'z', ['n', ''], 'A note, too'); await steps(note, 'y', ['n', 'no'], 'A note, again'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' });
  // The message's undo is its own, also right after an answer; none of this was sent as an edit.
  await toMessage.click(); await message.click(); await steps(message, 'z', [''], 'The message'); await steps(message, 'y', ['Hi'], 'The message, again'); assert.deepEqual(await page.evaluate(() => [window.__held.kept.answers.oak.customAnswer, window.__held.kept.answers.oak.notes]), ['tall', { Yes: 'no' }]);
  // Another view changed the answer: it is not undone here.
  await page.evaluate(() => { const held = window.__held.kept; window.__raise(held); held.answers = { ...held.answers, oak: { customAnswer: 'theirs' } }; const { base64: _, ...kept } = held; window.__replace({ answering: { ...window.__state.answering, held: { kept } } }); });
  await toAnswer.click(); await oak.waitFor(); assert.equal(await oak.inputValue(), 'theirs'); await page.keyboard.type('!'); await steps(oak, 'z', ['theirs'], 'Only what was typed since'); await toMessage.click(); await message.fill(''); await page.waitForTimeout(1600);
}
/** The question card with fork features: one question at a time, Dismiss that asks, files and cited text, and its page. */
export async function verifyForkQuestion(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className })), viewport = page.viewportSize();
  await page.setViewportSize({ width: 1000, height: 760 });
  // Questions here come over an empty message box, a while after typing, so they open by themselves.
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(''); await page.waitForTimeout(1600);
  // Paged, then Fork Features off, a prefilled text cleared in the plain card, and on again: what was cleared stays cleared.
  await page.evaluate(() => {
    const prompt = { requestId: 'filled', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'one', header: 'First', question: 'Use this?', options: [], initialAnswer: 'As before' }, { id: 'two', header: 'Second', question: 'And this?', options: [], initialAnswer: 'Same' }] };
    window.__forkOff = () => { window.__paged = window.__state.answering; window.__replace({ fork: undefined, answering: undefined }); }; window.__forkOn = () => window.__replace({ fork: { window: 'one', groups: [] }, answering: window.__paged });
    window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], userInputs: [prompt], secrets: [] } });
  });
  const first = page.getByRole('textbox', { name: 'Answer: First' }), second = page.getByRole('textbox', { name: 'Answer: Second' });
  await first.waitFor(); await page.getByRole('tab', { name: 'Second' }).click(); await second.waitFor(); await page.waitForFunction(() => window.__state.answering.held.filled?.index === 1);
  await page.evaluate(() => window.__forkOff()); await first.waitFor(); assert.equal(await first.inputValue(), 'As before'); await first.fill(''); await page.evaluate(() => window.__forkOn());
  await page.waitForFunction(() => window.__held.filled.answers.one?.customAnswer === ''); assert.deepEqual(await page.evaluate(() => Object.keys(window.__held.filled.answers)), ['one']);
  await second.waitFor(); assert.equal(await second.inputValue(), 'Same'); await page.getByRole('tab', { name: 'First' }).click(); assert.equal(await first.inputValue(), '');
  // An option and own words live together, in the card and its page: click, type, click again, Next, and digits.
  await page.evaluate(() => {
    const options = [{ label: 'Tomato', description: '' }, { label: 'Pepper', description: '' }], question = (id, more) => ({ id, header: id, question: `Which ${id}?`, options, ...more });
    window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], secrets: [], userInputs: [{ requestId: 'words', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [question('plant'), question('pot', { multiSelect: true }), question('exact', { allowCustomAnswer: false })] }] } });
  });
  const tabOf = name => page.getByRole('tab', { name: new RegExp(`^${name}`) }), box = name => page.getByRole('textbox', { name: `Answer: ${name}` }), choice = name => page.getByRole(name === 'pot' ? 'checkbox' : 'radio', { name: 'Tomato' }), given = () => page.evaluate(() => window.__held.words.answers);
  await box('plant').fill('1) yes 2) no'); await choice('plant').click(); assert.equal(await box('plant').inputValue(), '1) yes 2) no'); assert.equal(await choice('plant').isChecked(), true);
  // After the click letters, digits and spaces go on in the text; Alt+digit picks also from inside it; the picked one goes with a second click.
  await page.keyboard.type(', 3'); await choice('plant').focus(); await page.keyboard.type('x'); await page.keyboard.press('Backspace'); assert.equal(await box('plant').inputValue(), '1) yes 2) no, 3'); assert.equal(await choice('plant').isChecked(), true);
  await page.keyboard.press('Alt+2'); assert.equal(await page.getByRole('radio', { name: 'Pepper' }).isChecked(), true); assert.equal(await box('plant').inputValue(), '1) yes 2) no, 3');
  await page.getByRole('radio', { name: 'Pepper' }).click(); assert.equal(await page.getByRole('radio', { name: 'Pepper' }).isChecked(), false); await page.locator('.question-card .question-option').filter({ hasText: 'Tomato' }).locator('strong').click(); await page.keyboard.type(' x'); assert.equal(await box('plant').inputValue(), '1) yes 2) no, 3 x', 'Also after a click on its words'); assert.equal(await choice('plant').isChecked(), true); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  // The page: the field has the cursor when it opens and after Next, and letters typed beside it land in it.
  await page.getByRole('button', { name: 'Open the question large' }).click(); await page.waitForFunction(() => document.activeElement?.matches('.question-page .question-custom')); await page.keyboard.type('!'); assert.equal(await box('plant').inputValue(), '1) yes 2) no, 3!');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-words.png` });
  await page.locator('.question-page').getByRole('button', { name: 'Next' }).click(); await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Answer: pot'); await page.keyboard.type('2 of them');
  assert.equal(await page.getByRole('checkbox', { name: 'Pepper' }).isChecked(), false, 'A digit in the field is text'); await choice('pot').click(); await page.locator('.question-page h2').click(); await page.keyboard.type(' please'); assert.equal(await box('pot').inputValue(), '2 of them please');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-words-next.png` });
  await page.getByRole('tab', { name: 'exact' }).click(); await page.keyboard.press('1'); assert.equal(await choice('exact').isChecked(), true, 'Without a field a digit picks'); await page.getByRole('tab', { name: 'plant' }).click(); assert.equal(await box('plant').inputValue(), '1) yes 2) no, 3!');
  await page.waitForFunction(() => window.__held.words.answers.exact); assert.deepEqual(await given(), { plant: { customAnswer: '1) yes 2) no, 3!', selectedOptionValues: ['Tomato'] }, pot: { customAnswer: '2 of them please', selectedOptionValues: ['Tomato'] }, exact: { selectedOptionValues: ['Tomato'] } });
  await page.getByRole('button', { name: 'Back to the chat' }).click();
  // A note on one option: its own field with formatting, native undo and files; Enter goes on in the answer, and an empty one that is left is gone.
  await tabOf('plant').click(); const addNote = page.getByRole('button', { name: 'Add a note to Pepper' }), note = page.getByRole('textbox', { name: 'Note on Pepper' });
  await addNote.click(); await page.keyboard.press('Escape'); assert.equal(await note.count(), 0); assert.equal(await page.locator('.question-card.asks').count(), 1, 'Escape closed the empty note, not the question');
  await addNote.click(); await page.keyboard.type('hot 1'); await note.press('Control+a'); await page.locator('.answer-box').getByRole('button', { name: 'Bold' }).click(); assert.equal(await note.inputValue(), '**hot 1**'); assert.equal(await box('plant').inputValue(), '1) yes 2) no, 3!');
  await note.press('Control+z'); assert.equal(await note.inputValue(), 'hot 1'); assert.equal(await choice('plant').isChecked(), true, 'A digit in a note picks nothing');
  await note.evaluate(field => { const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], 'pepper.png', { type: 'image/png' })); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await page.locator('.question-note-box .composer-chip').waitFor(); await note.focus(); await page.keyboard.press('Enter'); assert.equal(await box('plant').evaluate(field => field === document.activeElement), true);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-note.png` });
  await choice('plant').click(); await page.waitForFunction(() => window.__held.words.answers.plant.notes?.Pepper === 'hot 1' && !window.__held.words.answers.plant.selectedOptionValues); assert.deepEqual(await page.evaluate(() => window.__held.words.files.map(({ name, option }) => [name, option])), [['pepper.png', 'Pepper']]);
  assert.equal(await page.getByRole('button', { name: /^Add a note/ }).count(), 1); await tabOf('exact').click(); assert.equal(await page.getByRole('button', { name: /^Add a note/ }).count(), 0, 'An exact answer takes none');
  // Another view wrote a note meanwhile: the own change is refused, both are shown, and Submit sends both.
  await tabOf('plant').click(); await page.waitForTimeout(150); await page.evaluate(() => { const held = window.__held.words, { plant } = held.answers; window.__raise(held); held.answers = { ...held.answers, plant: { ...plant, notes: { ...plant.notes, Tomato: 'theirs' } }, pot: { ...held.answers.pot, selectedOptionValues: ['Tomato', 'Pepper'] } }; });
  await note.fill('mine'); await page.locator('.question-card').getByText('This answer was changed in another place.').waitFor(); await tabOf('pot').click(); await choice('pot').click(); await tabOf('plant').click(); await page.waitForTimeout(150); await page.evaluate(() => { const { base64: _, ...words } = window.__held.words; window.__replace({ answering: { ...window.__state.answering, held: { words } } }); });
  const theirs = page.getByRole('textbox', { name: 'Note on Tomato' }); await theirs.waitFor(); assert.deepEqual([await note.inputValue(), await theirs.inputValue()], ['mine', 'theirs']);
  await page.evaluate(() => { const push = window.__requests.push; window.__requests.push = function (...all) { if (all.some(({ method }) => method === 'submitAnswer')) window.__given = structuredClone(window.__held.words); return push.apply(this, all); }; });
  await page.locator('.question-card').getByRole('button', { name: 'Submit answers' }).click(); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'submitAnswer' && params.requestId === 'words'));
  assert.deepEqual(await page.evaluate(() => [window.__given.answers.plant.notes, window.__requests.findLast(({ method }) => method === 'submitAnswer').params.revision === window.__given.revision]), [{ Pepper: 'mine', Tomato: 'theirs' }, true]); await page.evaluate(() => { delete window.__requests.push; });
  await page.evaluate(() => {
    const option = label => ({ label, description: '' }), text = markdown => [{ type: 'markdown', markdown }];
    const prompt = { requestId: 'ask', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, context: text('Shared: **all of it** is about the new list.'), questions: [
      { id: 'one', header: 'Workspaces', question: 'Where do they stand?', options: [option('Own tab'), option('Same list')], context: text('Own part of the first question.') },
      { id: 'two', header: 'Which window', question: 'Where should a workspace open?', options: [option('New window'), option('This window')], context: text(`Own part of the second question.\n\n${'A longer line of text to scroll through.\n\n'.repeat(30)}`) },
      { id: 'three', header: 'Usage', question: 'What should it show?', options: [] }] };
    window.__asked = () => window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], userInputs: [prompt], secrets: [] } });
  });
  const card = page.locator('.question-card'), sheet = page.locator('.question-page'), tab = name => page.getByRole('tab', { name });
  await verifyKeptUndo(page); await page.evaluate(() => window.__asked());
  // One question at a time: its own part first, and what all share folded from the second one on.
  await card.getByText('Where do they stand?').waitFor();
  assert.equal(await card.locator('fieldset').count(), 1);
  assert.match(await card.innerText(), /Own part of the first question\.[^]*Shared: all of it/);
  await card.getByRole('radio', { name: 'Same list' }).check(); await tab('Workspaces, answered').waitFor();
  assert.deepEqual(await card.locator('.question-answered').evaluateAll(marks => marks.map(mark => [getComputedStyle(mark).color, getComputedStyle(mark).borderRadius, /^rgb\(/.test(getComputedStyle(mark).backgroundColor) && getComputedStyle(mark).opacity])), [['rgb(255, 255, 255)', '50%', '1']], 'A filled mark, never see-through');
  await card.getByRole('button', { name: 'Next' }).click();
  await card.getByText('Own part of the second question.').waitFor();
  assert.equal(await card.getByText('Own part of the first question.').count(), 0);
  assert.equal(await card.locator('.question-scroll').evaluate(list => list.scrollTop), 0);
  assert.equal(await card.locator('details.question-shared').evaluate(shared => [shared.open, shared.firstChild.textContent].join()), 'false,What all three questions are about');
  // Dismissing asks; Escape and Keep leave the question.
  await card.getByRole('button', { name: 'Dismiss' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Dismiss this question?' }); await ask.waitFor();
  assert.ok(await ask.getByRole('button', { name: 'Keep' }).evaluate(element => element === document.activeElement));
  assert.ok(await card.evaluate(element => { const part = element.querySelector('.question-part').getBoundingClientRect(), box = element.querySelector('.answer-box').getBoundingClientRect(); return getComputedStyle(element.querySelector('.question-scroll')).overflowY === 'auto' && part.top >= 0 && part.bottom <= box.top + 1 && box.bottom <= innerHeight; }), 'The question stands on its answer box, both whole, while it asks');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-dismiss.png` });
  await page.keyboard.press('Escape'); await ask.waitFor({ state: 'detached' });
  await card.getByRole('button', { name: 'Dismiss' }).click(); await ask.getByRole('button', { name: 'Keep' }).click();
  assert.equal(await last(page, 'dismissRequest'), undefined);
  // Its page keeps what was chosen, and the other way round.
  await card.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor();
  assert.equal(await page.locator('.chat-conversation').evaluate(chat => !!chat.closest('[inert]')), true);
  // A window over the tab: any edge, the line and the top row can be dragged, a double click brings the standard back, and all of it is kept.
  const at = target => target.evaluate(element => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height].map(Math.round); }), kept = () => last(page, 'saveQuestionWindow');
  const pull = async (target, dx, dy) => { const [x, y, width, height] = await at(target), from = [x + width / 2, y + height / 2]; await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 3 }); await page.mouse.up(); };
  assert.deepEqual(await at(sheet), [16, 16, 968, 728]); await pull(sheet.locator('[data-edge="se"]'), -100, -80); assert.deepEqual(await at(sheet), [16, 16, 868, 648]); await pull(sheet.locator('[data-edge="w"]'), 60, 0); assert.deepEqual(await at(sheet), [76, 16, 808, 648]);
  assert.deepEqual((await kept()).value, { box: { x: 76, y: 16, width: 808, height: 648 }, row: null, column: null }); await pull(sheet.locator('.question-asked'), 30, 40); assert.deepEqual(await at(sheet), [106, 56, 808, 648]);
  const part = sheet.locator('.question-page-answer'), [, , width] = await at(part); await pull(sheet.locator('.question-page-line'), -50, 0); assert.ok(Math.abs((await at(part))[2] - width - 50) <= 1); if (evidence) await page.screenshot({ path: `${evidence}/fork-question-window.png` });
  await pull(sheet.locator('[data-edge="e"]'), -200, 0); assert.ok((await at(part))[1] > (await at(sheet.locator('.question-page-content')))[1], 'Too narrow for both side by side'); 
  // The line pulled as low as it goes, and a long answer: Submit, or Next, stays in the window and can be clicked. Also in the smallest window.
  const long = sheet.locator('.question-custom'), go = sheet.locator('.request-actions .btn').last(), inReach = () => go.evaluate(button => { const { left, top, right, bottom } = button.getBoundingClientRect(), page = button.closest('.question-page').getBoundingClientRect(); return bottom <= page.bottom && [[left + 3, top + 3], [right - 3, bottom - 3]].every(([x, y]) => button.contains(document.elementFromPoint(x, y))); });
  await long.fill('One line of a long answer.\n'.repeat(40)); await pull(sheet.locator('.question-page-line'), 0, 900); assert.equal((await at(part))[3], 200); assert.equal(await inReach(), true, 'The least room for the answer'); if (evidence) await page.screenshot({ path: `${evidence}/fork-question-window-low.png` });
  await sheet.locator('.question-page-line').dblclick(); assert.equal(await inReach(), true, 'Standard room'); assert.ok((await at(sheet.locator('.question-scroll')))[3] >= 48); await pull(sheet.locator('[data-edge="s"]'), 0, -900); assert.equal((await at(sheet))[3], 320); assert.equal(await inReach(), true, 'The smallest window'); if (evidence) await page.screenshot({ path: `${evidence}/fork-question-window-small.png` });
  await pull(sheet.locator('.question-page-line'), 0, 900); assert.equal(await inReach(), true, 'The smallest window, least room'); await sheet.locator('.question-page-line').dblclick(); await long.fill('');
  await sheet.locator('.question-asked').dblclick(); assert.deepEqual(await at(sheet), [16, 16, 968, 728]);
  await page.setViewportSize({ width: 600, height: 700 }); assert.deepEqual(await at(sheet), [0, 0, 600, 700], 'A narrow tab is filled'); await page.setViewportSize({ width: 1000, height: 760 });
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
  assert.equal(await page.evaluate(() => window.__requests.some(request => request.method === 'uploadAttachment' && request.params.name === 'shot.png')), false, 'The extension uploads it, with the answer');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-page.png` });
  await sheet.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' });
  assert.equal(await card.getByRole('textbox', { name: 'Answer: Which window' }).inputValue(), 'As before'); assert.equal(await card.locator('.answer-files .composer-chip').count(), 2);
  await card.getByRole('button', { name: 'Next' }).click();
  assert.equal(await card.getByRole('button', { name: 'Submit answers' }).isDisabled(), true);
  await card.getByRole('textbox', { name: 'Answer: Usage' }).fill('Both weeks');
  await page.evaluate(() => { window.__pendingBefore = window.__state.pending; });
  await page.waitForFunction(() => window.__held.ask.answers.three?.customAnswer === 'Both weeks');
  await page.evaluate(() => { const { answers, files, revision } = window.__held.ask; window.__sentRevision = revision; window.__sent = { answers: Object.fromEntries(Object.entries(answers).map(([id, answer]) => [id, answer.customAnswer || answer.selectedOptionValues])), files: files.map(file => file.name) }; });
  await card.getByRole('button', { name: 'Submit answers' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'submitAnswer' && request.params.requestId === 'ask'));
  const { machine, revision: sent } = await last(page, 'submitAnswer'); assert.deepEqual([machine, sent], ['far', await page.evaluate(() => window.__sentRevision)]); assert.deepEqual(await page.evaluate(() => window.__sent), { answers: { one: ['Same list'], two: 'As before', three: 'Both weeks' }, files: ['shot.png', 'notes.txt'] });
  // In the side bar the page opens as an editor tab, with what was typed.
  await page.evaluate(() => { document.body.dataset.secondaryChat = 'true'; const [prompt] = window.__pendingBefore.userInputs; window.__replace({ pending: { approvals: [], secrets: [], userInputs: [{ ...prompt, requestId: 'again', questions: prompt.questions.slice(2) }] } }); });
  await card.getByRole('textbox', { name: 'Answer: Usage' }).fill('One'); await card.getByRole('button', { name: 'Open the question large' }).click();
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'openInTab' && request.params?.question));
  assert.equal((await last(page, 'openInTab')).question.requestId, 'again'); assert.equal(await page.evaluate(() => window.__held.again.answers.three.customAnswer), 'One');
  assert.equal(await sheet.count(), 0);
  await card.getByRole('button', { name: 'Dismiss' }).click(); await ask.getByRole('button', { name: 'Dismiss' }).click();
  assert.deepEqual(await last(page, 'dismissRequest'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'again' });
  const usage = card.getByRole('textbox', { name: 'Answer: Usage' }), message = page.locator('textarea[aria-label="Message"]');
  const ready = count => page.waitForFunction(count => document.querySelectorAll('.answer-files .composer-chip').length === count && true, count);
  const answer = () => page.evaluate(() => { const { answers, files } = window.__held.later; return [answers.three?.customAnswer, files.map(file => file.name)]; });
  await page.evaluate(() => {
    const now = new Date().toISOString(), id = window.__state.activeThreadId, questions = [{ id: 'three', header: 'Usage', question: 'What should it show?', options: [] }];
    delete document.body.dataset.secondaryChat;
    const row = status => ({ key: 'closed', sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: 'closed', threadId: id, ordinal: 1, type: 'user_input_request', requestId: 'later', questions, responseMode: 'message', status, runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: now, completedAt: null, updatedAt: now } });
    const fork = { window: 'one', groups: [] }, answering = () => ({ ...window.__state.answering, reopen: true });
    window.__open = (requestId, more) => window.__replace({ transcript: [row('waiting')], fork, answering: answering(), pending: { approvals: [], secrets: [], userInputs: [{ requestId, createdAt: now, responseCapability: 'live', dismissible: true, questions }] }, ...more });
    window.__close = more => window.__replace({ transcript: [row('cancelled')], fork, answering: answering(), pending: { approvals: [], secrets: [], userInputs: [] }, ...more });
    window.__hold = later => window.__replace({ answering: { ...window.__state.answering, held: later ? { later } : {} } });
  // Heading and Dismiss look as they did in 0.3.24.
  const look = (target, ...names) => target.evaluate((element, names) => names.map(name => getComputedStyle(element)[name]), names), drawn = value => page.evaluate(value => { const probe = document.body.appendChild(document.createElement('i')); probe.style.color = value; const { color } = getComputedStyle(probe); probe.remove(); return color; }, value);
  assert.deepEqual(await look(card.getByRole('button', { name: 'Dismiss' }), 'padding', 'borderRadius', 'backgroundColor'), ['2px 10px', '3px', await drawn('var(--destructive)')]); assert.deepEqual(await look(card.locator('.question-head > .icon-button'), 'width', 'height'), ['24px', '24px']);
  await card.locator('.request-heading').click(); assert.deepEqual(await look(card.locator('.request-heading'), 'minHeight', 'color'), ['32px', 'rgb(26, 26, 26)']); assert.deepEqual(await look(card.locator('.request-heading > svg'), 'color'), ['rgb(138, 75, 0)']); if (evidence) await page.screenshot({ path: `${evidence}/fork-question-off-closed.png` }); await card.locator('.request-heading').click(); await usage.waitFor();
    window.__open('later');
  });
  await usage.fill('Not yet'); await usage.evaluate(field => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 300; const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  await ready(1); await card.locator('.answer-files img').hover(); const larger = page.locator('.hover-preview'); await larger.waitFor(); await larger.click(); await larger.waitFor({ state: 'detached' });
  assert.equal(await card.getByText('shot.png').count(), 1, 'A click on its larger picture leaves the file');
  // Another view changes it: this one shows that, and typing goes on as native edits.
  await page.evaluate(() => { const held = window.__held.later; window.__raise(held); held.files = [...held.files, { key: 'other', question: 'three', name: 'other.txt', type: 'text/plain' }]; window.__hold(held); });
  await ready(2); await card.getByRole('button', { name: 'Remove other.txt' }).click(); await ready(1);
  await usage.pressSequentially('!'); assert.equal(await usage.inputValue(), 'Not yet!'); await usage.press('Control+z'); assert.equal(await usage.inputValue(), 'Not yet');
  // Moved right after typing: the extension has the last words before the old view may go.
  await usage.pressSequentially('?'); await page.evaluate(() => window.postMessage({ event: 'prepareChat', data: 'move' }, '*'));
  await page.waitForFunction(() => window.__requests.some(request => request.method === 'chatPrepared' && request.params.token === 'move')); assert.deepEqual(await answer(), ['Not yet?', ['shot.png']]);
  await page.evaluate(() => window.postMessage({ event: 'resumeChat' }, '*'));
  // Dismissed: it stays with its question. Nothing is moved, uploaded or deleted by itself.
  const draft = await message.inputValue(), quiet = await page.evaluate(() => window.__requests.length), line = page.getByRole('group', { name: 'Your answer' });
  await page.evaluate(() => window.__close()); await card.waitFor({ state: 'detached' }); await line.getByText('Your answer is still here.').waitFor(); await page.waitForTimeout(300);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-closed.png` });
  assert.equal(await page.evaluate(quiet => window.__requests.slice(quiet).some(({ method }) => /ttachment|nswer|Draft/.test(method)), quiet), false); assert.equal(await message.inputValue(), draft);
  await page.getByRole('button', { name: 'Answer after all' }).click();
  assert.deepEqual(await last(page, 'reopenQuestion'), { threadId: await page.evaluate(() => window.__state.activeThreadId), requestId: 'later' });
  await page.evaluate(() => window.__open('later:reopened:c1')); await usage.waitFor(); assert.equal(await usage.inputValue(), 'Not yet?'); await ready(1); assert.equal(await line.count(), 0);
  // Fork features switched off: the question keeps what was begun and goes on, without anything they add.
  await page.evaluate(() => window.__replace({ fork: undefined })); await card.getByRole('button', { name: 'Open the question large' }).waitFor();
  const added = '.asks, .answer-box, [data-outlined], .answer-tabs, .note-add, .question-page, .question-page-edge, .question-page-line, .question-card .stop-place';
  assert.deepEqual([await page.locator(added).count(), await card.locator('.composer-formatting').count(), await message.isVisible(), await card.locator('.answer-files .composer-chip').count()], [0, 0, true, 1]);
  await usage.click(); await page.keyboard.press('Control+b'); assert.equal(await usage.inputValue(), 'Not yet?', 'No editing keys either');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-off.png` });
  await card.getByRole('button', { name: 'Open the question large' }).click(); const plain = page.locator('.question-plain-page'); await plain.waitFor(); assert.equal(await page.locator(added).count(), 0); if (evidence) await page.screenshot({ path: `${evidence}/fork-question-off-large.png` });
  await plain.getByRole('button', { name: 'Back to the chat' }).click(); await plain.waitFor({ state: 'detached' });
  await usage.fill('Not yet?!'); await page.waitForFunction(() => window.__held.later.answers.three.customAnswer === 'Not yet?!'); await ready(1); await page.evaluate(() => window.__open('later:reopened:c1'));
  // Another view was first: the edit is refused, the card says why, and what was typed stays and goes with the next try.
  await page.waitForTimeout(150); await page.evaluate(() => { window.__raise(window.__held.later); }); await usage.fill('Mine'); await card.getByText('This answer was changed in another place.').waitFor(); assert.equal(await usage.inputValue(), 'Mine');
  // It stays, with its warning, over Next and back, another chat and back, and a move to another place, until it is discarded.
  const refused = async what => { await usage.waitFor(); assert.equal(await usage.inputValue(), 'Mine', what); assert.equal(await card.getByText('This answer was changed in another place.').count(), 1, what); };
  await page.evaluate(() => { window.__one = window.__state.pending; const [prompt] = window.__one.userInputs; window.__replace({ pending: { ...window.__one, userInputs: [{ ...prompt, questions: [...prompt.questions, { id: 'four', header: 'More', question: 'What else?', options: [] }] }] } }); });
  await card.getByRole('button', { name: 'Next' }).click(); await card.getByText('What else?').waitFor(); await page.waitForTimeout(150); assert.equal(await card.getByText('This answer was changed in another place.').count(), 1, 'Next'); await tab('Usage').click(); await refused('Next and back');
  await page.evaluate(() => { const { activeThreadId, pending } = window.__state; window.__here = { activeThreadId, pending: window.__one }; window.__replace({ activeThreadId: window.__state.threads.find(thread => thread.id !== activeThreadId).id, pending: { approvals: [], userInputs: [], secrets: [] } }); }); await card.waitFor({ state: 'detached' });
  await page.evaluate(() => window.__replace(window.__here)); await refused('Another chat and back');
  await page.evaluate(() => window.postMessage({ event: 'prepareChat', data: 'away' }, '*')); await page.waitForFunction(() => window.__requests.some(request => request.method === 'chatPrepared' && request.params.token === 'away'));
  const { position } = await last(page, 'chatPrepared'); await page.evaluate(() => window.__replace({ presentation: { id: 'empty', tabs: [{ id: 'empty', threadId: window.__state.activeThreadId }] } })); await page.waitForFunction(() => document.querySelector('textarea.question-custom')?.value === 'Not yet?!'); assert.equal(await card.getByRole('alert').count(), 0);
  await page.evaluate(position => window.__replace({ presentation: { id: 'moved', tabs: [{ id: 'moved', threadId: window.__state.activeThreadId }], position } }), position); await page.waitForFunction(() => document.querySelector('textarea.question-custom')?.value === 'Mine'); await refused('A move');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-refused.png` });
  await card.getByRole('button', { name: 'Discard my change' }).click(); assert.equal(await usage.inputValue(), 'Not yet?!'); assert.equal(await card.getByRole('alert').count(), 0);
  await page.evaluate(() => { window.__state.presentation = undefined; window.postMessage({ event: 'chatTabs' }, '*'); }); await page.waitForTimeout(150); await page.evaluate(() => { window.__raise(window.__held.later); }); await usage.fill('Mine'); await card.getByText('This answer was changed in another place.').waitFor();
  await page.evaluate(() => window.__hold(window.__held.later)); await page.waitForTimeout(150); await usage.fill('/side What does this show?');
  await card.getByRole('button', { name: 'Submit answer' }).click(); await page.waitForFunction(() => window.__requests.some(request => request.method === 'submitAnswer' && request.params.side));
  const { side, revision } = await last(page, 'submitAnswer'); assert.deepEqual([side, revision], ['three', await page.evaluate(() => window.__held.later.revision)]);
  // Its machine is gone: the same, and nothing goes to another one.
  await page.waitForTimeout(150); await page.evaluate(() => { window.__far = window.__state.answering; window.__replace({ answering: undefined }); window.__state.answering = { machine: 'here', held: {} }; });
  await usage.fill('For far only'); await card.getByText('not open here on that machine any more').waitFor(); assert.equal(await usage.inputValue(), 'For far only'); await ready(1); assert.equal((await last(page, 'editAnswer')).machine, 'far');
  await page.evaluate(() => window.__replace({ answering: window.__far })); await usage.fill('Also this'); await page.waitForFunction(() => window.__held.later.answers.three.customAnswer === 'Also this');
  // A reload lost the file, and the reply to an earlier send.
  await page.evaluate(() => { const held = window.__held.later; window.__raise(held); held.unsure = true; held.files = held.files.map(file => ({ ...file, missing: true })); window.__hold(held); });
  await card.getByText('shot.png was not kept. Attach it again.').waitFor(); await card.getByText('This may have been sent. Look before you send again.').waitFor();
  if (evidence) await page.screenshot({ path: `${evidence}/fork-question-reload.png` });
  await card.getByRole('button', { name: 'Remove shot.png' }).click(); await ready(0); await usage.fill('Also that'); await card.getByText('This may have been sent.').waitFor(); await page.waitForFunction(() => window.__held.later.answers.three.customAnswer === 'Also that');
  // Closed: its text can be copied or deleted, and nothing goes into the message box.
  await page.evaluate(() => window.__close()); await line.getByRole('button', { name: 'Copy text' }).click(); await page.waitForFunction(() => window.__requests.some(request => request.method === 'copyText' && request.params.text === 'Also that'));
  await line.getByRole('button', { name: 'Delete' }).click(); await line.waitFor({ state: 'detached' }); assert.equal((await last(page, 'deleteAnswer')).machine, 'far'); assert.equal(await message.inputValue(), draft);
  await page.setViewportSize(viewport);
  await page.evaluate(({ state, className }) => { delete document.body.dataset.secondaryChat; document.body.className = className; window.__replace({ fork: undefined, answering: undefined, ...state }); }, original);
  console.log('PASS: question card with fork features: one question at a time, shared part folded, Dismiss asks, files and cited text in answers, its page and the way back; an answer that was not sent waits under its question until a click, a refused edit stays visible, and nothing goes to another machine or the message box.');
}
