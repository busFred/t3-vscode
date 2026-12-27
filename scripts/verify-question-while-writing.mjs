import assert from 'node:assert/strict';

/** A question that comes while a message is being written leaves the message box, its cursor and the focus alone, and both texts stay. */
export async function verifyQuestionWhileWriting(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true });
  const options = [{ label: 'Today', description: 'Right away' }, { label: 'After the Windows test', description: 'Tomorrow' }];
  const ask = (id, more = {}) => ({ requestId: id, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'one', header: 'Release date', question: 'Should the new version go out today or after the Windows test?', options }], ...more });
  const long = [{ type: 'markdown', markdown: 'A long part to read first.\n\n'.repeat(40) }];
  const cases = { card: ask('q1'), long: ask('q2', { context: long }), several: ask('q3', { questions: ['one', 'two', 'three'].map(id => ({ id, header: id, question: `Which ${id}?`, options })) }) };
  const pose = (prompt, more = {}) => page.evaluate(({ prompt, more }) => window.__replace({ pending: { approvals: [], secrets: [], userInputs: prompt ? [prompt] : [] }, ...more }), { prompt, more });
  const seen = () => message.evaluate(input => { const box = input.getBoundingClientRect(), hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2); return { value: input.value, at: [input.selectionStart, input.selectionEnd], focused: document.activeElement === input, whole: box.top >= 0 && box.bottom <= innerHeight && hit === input, send: document.querySelector('.send-button').getBoundingClientRect().bottom <= innerHeight, height: Math.round(box.height), y: Math.round(box.y) }; });
  for (const fork of [{ window: 'one', groups: [] }, undefined]) for (const size of [{ width: 1000, height: 760 }, { width: 320, height: 420 }]) for (const [name, prompt] of Object.entries(cases)) {
    const where = `${name}, ${size.width} wide, fork features ${fork ? 'on' : 'off'}`;
    await page.setViewportSize(size); await pose(null, { fork, answering: fork ? { machine: 'far', files: true, held: {} } : undefined });
    await message.fill(''); await message.focus(); await message.pressSequentially('Please also check the left list'); await message.evaluate(input => input.setSelectionRange(7, 7)); const before = await seen();
    await pose({ ...prompt, requestId: `${prompt.requestId}-${size.width}-${!!fork}` }); await page.locator('.question-card.collapsed').waitFor(); await page.waitForTimeout(80); assert.equal(await page.locator('.question-card fieldset').count(), 0, `only the user opens it (${where})`);
    assert.deepEqual(await seen(), before, `the question took something from the message (${where})`); assert.ok(before.whole && before.send, where);
    // Going on: digits and letters are the message's, and Ctrl+Z is its own.
    await page.keyboard.type('12 x '); assert.equal(await message.inputValue(), 'Please 12 x also check the left list'); assert.equal(await page.locator('.question-option input:checked').count(), 0);
    // To the question, its words, back, and again: both stay.
    const words = page.locator('.question-card .question-custom').first(), row = page.getByRole('button', { name: /Agent needs your input/ }), toMessage = () => fork ? page.getByRole('tab', { name: 'My message' }).click() : message.click();
    if (evidence && name === 'card' && fork && size.width === 1000) await page.screenshot({ path: `${evidence}/question-band.png` });
    await row.click(); await page.waitForFunction(() => document.activeElement?.matches('.question-custom')); await page.keyboard.type('tell me first');
    if (fork) assert.deepEqual([await message.isVisible(), await page.locator('.question-card.asks').evaluate(card => card.getBoundingClientRect().bottom <= innerHeight && card.getBoundingClientRect().top >= 0)], [false, true], `the answer box has the place of the message box, whole (${where})`);
    await toMessage(); await message.click(); assert.equal((await seen()).focused, true); assert.equal(await message.inputValue(), 'Please 12 x also check the left list');
    await message.evaluate(input => input.setSelectionRange(9, 9)); if (fork) await page.getByRole('tab', { name: 'Answer', exact: true }).click(); await words.focus(); await row.click(); assert.equal(await words.count(), 0); assert.deepEqual((({ at, focused }) => [at, focused])(await seen()), [[9, 9], true], 'back in the message where the cursor was'); await row.click();
    await page.waitForFunction(() => document.activeElement?.matches('.question-custom')); assert.equal(await words.inputValue(), 'tell me first');
    await toMessage(); await message.click(); await message.press('Control+z'); assert.notEqual(await message.inputValue(), 'Please 12 x also check the left list', 'The message keeps its own undo');
    if (evidence && name === 'card' && fork && size.width === 1000) await page.screenshot({ path: `${evidence}/question-while-writing.png` });
  }
  // Over an empty box it opens by itself, and the cursor goes from the one box to the other; one that comes later waits, and an open one stays.
  await page.setViewportSize({ width: 1000, height: 760 }); await pose(null, { fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} } }); await message.fill(''); await page.waitForTimeout(1600); await message.focus();
  await pose({ ...cases.card, requestId: 'first' }); await page.locator('.question-card fieldset').waitFor(); assert.equal(await page.evaluate(() => document.activeElement.matches('.question-custom')), true);
  await page.evaluate(late => window.__replace({ pending: { ...window.__state.pending, userInputs: [late, ...window.__state.pending.userInputs] } }), ask('late')); await page.waitForFunction(() => document.querySelectorAll('.question-card').length === 2);
  assert.deepEqual(await page.locator('.question-card').evaluateAll(cards => cards.map(card => card.classList.contains('collapsed'))), [true, false]);
  // The answer's formatting, by key and by the row above it, is one native step each, and none reaches the message.
  await pose(null); await message.fill(''); await message.focus(); await message.pressSequentially('Before '); await pose({ ...cases.card, requestId: 'formatted' }); await page.getByRole('tab', { name: 'Answer', exact: true }).click();
  const field = page.locator('.answer-box .question-custom'), holds = async (...steps) => { for (const [key, value] of steps) { await field.press(key); assert.equal(await field.inputValue(), value, key); } };
  await field.pressSequentially('eggs'); await holds(['Control+a', 'eggs'], ['Control+b', '**eggs**'], ['Control+z', 'eggs'], ['Control+y', '**eggs**'], ['Control+z', 'eggs']);
  await field.press('End'); await page.locator('.answer-box').getByRole('button', { name: 'Bulleted list' }).click(); assert.equal(await field.inputValue(), '- eggs'); await holds(['Tab', '    - eggs'], ['Shift+Tab', '- eggs'], ['Control+z', '    - eggs'], ['Control+z', '- eggs'], ['Control+z', 'eggs']);
  // What comes into the hidden message is still a native step of its own, and the message comes back for it.
  await page.evaluate(() => window.postMessage({ event: 'insertReference', data: { draftKey: window.__state.activeThreadId, reference: { type: 'file', label: 'notes.md', path: '/tmp/t3-vscode/notes.md', uri: 'file:///tmp/t3-vscode/notes.md' } } }, '*'));
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Message' && /notes\.md/.test(document.activeElement.value)); await message.press('Control+z'); assert.equal(await message.inputValue(), 'Before '); await message.press('Control+y'); assert.match(await message.inputValue(), /notes\.md/); await message.press('Control+z');
  await page.getByRole('tab', { name: 'Answer', exact: true }).click(); assert.equal(await field.inputValue(), 'eggs');
  // Escape with the focus nowhere in it folds it too, after whatever is open above it.
  await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Escape'); await message.waitFor(); assert.equal(await message.evaluate(input => document.activeElement === input), true);
  // Another conversation's question changes only the list, not this chat.
  await page.setViewportSize({ width: 1000, height: 760 }); await pose(null); await message.fill('Here'); await message.evaluate(input => input.setSelectionRange(2, 2)); const calm = await seen(), requests = await page.evaluate(() => window.__requests.length);
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(thread => thread.id === window.__state.activeThreadId ? thread : { ...thread, pending: true, needsInput: true, status: 'waiting' }) })); await page.waitForTimeout(80);
  assert.deepEqual(await seen(), calm); assert.equal(await page.evaluate(from => window.__requests.slice(from).some(({ method }) => ['selectThread', 'openInTab', 'openSessionTab'].includes(method)), requests), false);
  // Closed unanswered, the words typed into the question join the message, behind the cursor.
  await pose({ ...cases.card, requestId: 'closed' }, { fork: undefined, answering: undefined }); await page.getByRole('button', { name: /Agent needs your input/ }).click(); await page.locator('.question-card .question-custom').fill('  unsent words '); await message.fill('Here  '); await message.click(); await message.evaluate(input => input.setSelectionRange(6, 6));
  await page.evaluate(() => window.__replace({ pending: { approvals: [], secrets: [], userInputs: [], unansweredUserInputIds: ['closed'] } }));
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Message"]').value.includes('unsent words')); await page.waitForTimeout(50);
  assert.equal(await message.inputValue(), 'Here  \n\n  unsent words ', 'every space stays'); const joined = await seen(); assert.deepEqual([joined.at, joined.focused, joined.value.startsWith('Here')], [[6, 6], true, true], 'the cursor stays where it was');
  await message.fill(''); await page.evaluate(original => window.__replace(original), original); await page.setViewportSize(viewport);
  console.log('PASS: a question while writing: card, long one and several, wide and small, with and without fork features: box, cursor and focus stay, both texts are kept, and another chat\'s question changes nothing here.');
}
