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
    const words = page.locator('.question-card .question-custom').first(), row = page.getByRole('button', { name: /Agent needs your input/ });
    if (evidence && name === 'card' && fork && size.width === 1000) await page.screenshot({ path: `${evidence}/question-band.png` });
    await row.click(); await page.waitForFunction(() => document.activeElement?.matches('.question-custom')); await page.keyboard.type('tell me first');
    await message.click(); assert.equal((await seen()).focused, true); assert.equal(await message.inputValue(), 'Please 12 x also check the left list');
    await message.evaluate(input => input.setSelectionRange(9, 9)); await words.focus(); await row.click(); assert.equal(await words.count(), 0); assert.deepEqual((({ at, focused }) => [at, focused])(await seen()), [[9, 9], true], 'back in the message where the cursor was'); await row.click();
    await page.waitForFunction(() => document.activeElement?.matches('.question-custom')); assert.equal(await words.inputValue(), 'tell me first');
    await message.click(); await message.press('Control+z'); assert.notEqual(await message.inputValue(), 'Please 12 x also check the left list', 'The message keeps its own undo');
    if (evidence && name === 'card' && fork && size.width === 1000) await page.screenshot({ path: `${evidence}/question-while-writing.png` });
  }
  // Over an empty box it opens by itself, without the focus; one that comes later waits, and an open one stays.
  await page.setViewportSize({ width: 1000, height: 760 }); await pose(null, { fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} } }); await message.fill(''); await page.waitForTimeout(1600); await message.focus();
  await pose({ ...cases.card, requestId: 'first' }); await page.locator('.question-card fieldset').waitFor(); assert.equal((await seen()).focused, true);
  await page.evaluate(late => window.__replace({ pending: { ...window.__state.pending, userInputs: [late, ...window.__state.pending.userInputs] } }), ask('late')); await page.waitForFunction(() => document.querySelectorAll('.question-card').length === 2);
  assert.deepEqual(await page.locator('.question-card').evaluateAll(cards => cards.map(card => card.classList.contains('collapsed'))), [true, false]);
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
