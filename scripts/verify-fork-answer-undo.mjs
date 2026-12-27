import assert from 'node:assert/strict';

/**
 * Answers and notes have an undo of their own, and the message box keeps the browser's: over the message, the next question and the
 * large window, with an input method, paste, equal letters and a very long answer. `native-undo` does the same in VS Code itself.
 */
export async function verifyForkAnswerUndo(page) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className })), viewport = page.viewportSize(), input = await page.context().newCDPSession(page);
  const oak = page.getByRole('textbox', { name: 'Answer: oak' }), elm = page.getByRole('textbox', { name: 'Answer: elm' }), note = page.getByRole('textbox', { name: 'Note on Yes' }), message = page.getByRole('textbox', { name: 'Message', exact: true }), sheet = page.locator('.question-page');
  const toMessage = page.getByRole('tab', { name: 'My message' }), toAnswer = page.getByRole('tab', { name: 'Answer', exact: true }), tab = name => page.getByRole('tab', { name: new RegExp(`^${name}`) });
  const caret = field => field.evaluate(({ selectionStart, selectionEnd }) => [selectionStart, selectionEnd]), select = (field, start, end = start) => field.evaluate((element, range) => element.setSelectionRange(...range), [start, end]);
  const steps = async (field, key, texts, what) => { for (const text of texts) { await page.keyboard.press(`Control+${key}`); await page.waitForTimeout(20); assert.equal(await field.inputValue(), text, what); } };
  const pose = id => page.evaluate(id => { const question = id => ({ id, header: id, question: `What about ${id}?`, options: [{ label: 'Yes', description: '' }] }); window.__replace({ pending: { approvals: [], secrets: [], userInputs: id ? [{ requestId: id, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [question('oak'), question('elm')] }] : [] } }); }, id);
  await page.setViewportSize({ width: 1000, height: 760 }); await message.fill(''); await page.waitForTimeout(1600);
  await page.evaluate(() => {
    window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} } });
    // As VS Code's own script does with these keys, from the window.
    window.__asVsCode = event => { if ((event.ctrlKey || event.metaKey) && (event.keyCode === 90 || event.keyCode === 89)) { event.preventDefault(); document.execCommand(event.keyCode === 89 || event.shiftKey ? 'redo' : 'undo'); } };
  });
  for (const asVsCode of [false, true]) {
    const id = asVsCode ? 'inside' : 'kept', round = async (field, what) => { await steps(field, 'z', ['tall ', ''], what); await steps(field, 'y', ['tall ', 'tall oak'], `${what}, again`); };
    if (asVsCode) await page.evaluate(() => window.addEventListener('keydown', window.__asVsCode));
    await pose(null); await message.click(); await message.fill(''); await page.keyboard.type('Hi'); await page.keyboard.press('Control+z'); const left = await message.inputValue(); await pose(id);
    // An answer that is opened, looked at and left changes nothing for the message: what could be redone still can.
    await toAnswer.click(); await oak.waitFor(); await steps(oak, 'z', [''], 'Nothing to undo'); await tab('elm').click(); await page.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor(); await steps(elm, 'z', [''], 'Nothing here'); await page.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' }); await tab('oak').click();
    await toMessage.click(); await message.click(); assert.equal(await message.inputValue(), left); await page.keyboard.press('Control+y'); assert.equal(await message.inputValue(), 'Hi', 'The redo of the message');
    await toAnswer.click(); await oak.waitFor(); await page.keyboard.type('tall oak');
    await toMessage.click(); await toAnswer.click(); await oak.waitFor(); await round(oak, 'My message and back');
    await tab('elm').click(); await elm.click(); await page.keyboard.type('e'); await tab('oak').click(); await oak.click(); await round(oak, 'The next question and back');
    await page.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor(); await round(oak, 'In the large window'); await page.keyboard.type('!'); await sheet.getByRole('button', { name: 'Bold' }).click(); assert.equal(await oak.inputValue(), 'tall oak!**text**');
    await page.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' }); await oak.click(); await steps(oak, 'z', ['tall oak!', 'tall oak', 'tall '], 'Written large, taken back in the card');
    // What was taken back can be made again after the way over the message, and typing goes on from there.
    await toMessage.click(); await toAnswer.click(); await oak.waitFor(); await steps(oak, 'y', ['tall oak'], 'Redo'); await steps(oak, 'Shift+z', ['tall oak!'], 'Redo by its other key'); await steps(oak, 'z', ['tall oak'], 'and back'); await page.waitForFunction(id => window.__held[id].answers.oak.customAnswer === 'tall oak', id);
    await page.getByRole('button', { name: 'Add a note to Yes' }).click(); await page.keyboard.type('no'); await page.getByRole('button', { name: 'Open the question large' }).click(); await sheet.waitFor(); await note.click(); await steps(note, 'z', [''], 'A note, too'); await steps(note, 'y', ['no'], 'A note, again'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Back to the chat' }).click(); await sheet.waitFor({ state: 'detached' });
    // The message's undo is its own, also right after an answer.
    await toMessage.click(); await message.click(); await steps(message, 'z', [''], 'The message'); await steps(message, 'y', ['Hi'], 'The message, again'); assert.deepEqual(await page.evaluate(id => [window.__held[id].answers.oak.customAnswer, window.__held[id].answers.oak.notes], id), ['tall oak', { Yes: 'no' }]);

    // An input method: what it tries on the way is no step, what it leaves is one. The same word again is none.
    await toAnswer.click(); await oak.waitFor(); await oak.fill(''); const compose = async (...texts) => { for (const text of texts.slice(0, -1)) await input.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await input.send('Input.insertText', { text: texts.at(-1) }); };
    await compose('n', 'ni', '你'); await compose('h', 'hao', '好'); assert.equal(await oak.inputValue(), '你好'); await toMessage.click(); await toAnswer.click(); await oak.waitFor(); await steps(oak, 'z', ['你', ''], 'An input method'); await steps(oak, 'y', ['你'], 'and again');
    await select(oak, 0, 1); await compose('n', 'ni', '你'); assert.equal(await oak.inputValue(), '你'); await steps(oak, 'y', ['你好'], 'The same word again leaves the redo');
    await input.send('Input.imeSetComposition', { text: 'x', selectionStart: 1, selectionEnd: 1 }); await input.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 }); assert.equal(await oak.inputValue(), '你好'); await steps(oak, 'z', ['你'], 'One given up is no step');
    // The caret goes back to where it was, also between equal letters, and a selection is selected again.
    await oak.fill('aaaa'); await select(oak, 0); await page.waitForTimeout(20); await page.keyboard.type('a'); await steps(oak, 'z', ['aaaa'], 'Equal letters'); assert.deepEqual(await caret(oak), [0, 0]); await steps(oak, 'y', ['aaaaa'], 'Equal letters'); assert.deepEqual(await caret(oak), [1, 1]);
    await select(oak, 1, 3); await page.waitForTimeout(20); await page.keyboard.press('Control+b'); assert.equal(await oak.inputValue(), 'a**aa**aa'); await steps(oak, 'z', ['aaaaa'], 'Bold'); assert.deepEqual(await caret(oak), [1, 3]); await steps(oak, 'y', ['a**aa**aa'], 'Bold'); assert.deepEqual(await caret(oak), [3, 5]);
    // The Edit menu, and one that only sends the event. Neither reaches the message, also when the answer has nothing left.
    await page.evaluate(() => document.execCommand('undo')); assert.equal(await oak.inputValue(), 'aaaaa'); await page.evaluate(() => document.execCommand('redo')); assert.equal(await oak.inputValue(), 'a**aa**aa');
    assert.equal(await oak.evaluate(field => field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true }))), false); assert.equal(await oak.inputValue(), 'aaaaa'); await page.evaluate(() => { for (let i = 0; i < 30; i++) document.execCommand('undo'); }); assert.equal(await oak.inputValue(), ''); assert.equal(await message.count() ? await message.inputValue() : 'Hi', 'Hi');
    // Pasted text is one step, whichever way it comes: from the browser, or as VS Code does it.
    const paste = text => page.evaluate(text => document.execCommand('insertText', false, text), text); await page.keyboard.type('see '); await paste('one\ntwo'); await page.keyboard.type('!'); await steps(oak, 'z', ['see one\ntwo', 'see ', ''], 'Paste'); await steps(oak, 'y', ['see ', 'see one\ntwo', 'see one\ntwo!'], 'Paste, again');
    // A very long answer comes back at once, with its steps, and the caret is in view.
    const long = `${'A long line of an answer. '.repeat(100)}\n`.repeat(40); await oak.fill(''); await oak.fill(long); for (let i = 0; i < 40; i++) await page.keyboard.type(i % 2 ? 'x' : ' ');
    await toMessage.click(); const spent = await page.evaluate(async () => { const start = performance.now(); [...document.querySelectorAll('.answer-tabs [role=tab], [role=tab]')].find(tab => tab.textContent.trim() === 'Answer').click(); await new Promise(done => requestAnimationFrame(() => setTimeout(done))); return performance.now() - start; }); assert.ok(spent < 1500, `A very long answer took ${Math.round(spent)} ms to open`);
    await oak.click(); await oak.evaluate(field => { field.scrollTop = 0; }); await page.keyboard.press('Control+z'); assert.equal((await oak.inputValue()).length, long.length + 39); assert.ok(await oak.evaluate(field => field.scrollTop + field.clientHeight >= field.scrollHeight - 30), 'Undo shows where it was');
    await oak.fill('');
  }
  // Another view changed the answer: it is not undone here.
  await page.evaluate(() => { window.removeEventListener('keydown', window.__asVsCode); delete window.__asVsCode; const held = window.__held.inside; window.__raise(held); held.answers = { ...held.answers, oak: { customAnswer: 'theirs' } }; const { base64: _, ...kept } = held; window.__replace({ answering: { ...window.__state.answering, held: { inside: kept } } }); });
  await page.waitForFunction(() => document.querySelector('.answer-box .question-custom')?.value === 'theirs'); await oak.press('End'); await page.keyboard.type('!'); await steps(oak, 'z', ['theirs', 'theirs'], 'Only what was typed since');
  await toMessage.click(); await message.fill(''); await page.evaluate(({ state, className }) => { window.__replace({ fork: undefined, answering: undefined, ...state }); document.body.className = className; }, original); await page.setViewportSize(viewport);
}
