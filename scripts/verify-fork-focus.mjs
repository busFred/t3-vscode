import assert from 'node:assert/strict';

/**
 * What comes in by itself, with two questions, a large one and an input method: it goes to one place, it leaves the focus, the word and an
 * empty note alone, and a tab shows what it says. And Escape closes what only hovering shows, before it stops anything.
 */
export async function verifyForkFocus(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), input = await page.context().newCDPSession(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true }), box = name => page.getByRole('textbox', { name: `Answer: ${name}` }), note = page.getByRole('textbox', { name: 'Note on Yes' }), sheet = page.locator('.question-page');
  const toMessage = page.getByRole('tab', { name: 'My message' }), toAnswer = page.getByRole('tab', { name: 'Answer', exact: true }), large = () => page.getByRole('button', { name: 'Open the question large' }).click();
  const text = () => page.evaluate(() => document.querySelector('[aria-label="Message"]').value), uses = field => field.evaluate(element => element === document.activeElement), settle = () => page.waitForTimeout(120);
  const pose = (...ids) => page.evaluate(ids => window.__replace({ fork: { window: 'one', groups: [], stopKeepsHelpers: true }, answering: { machine: 'far', files: true, held: window.__state.answering?.held ?? {} }, pending: { approvals: [], secrets: [], userInputs: ids.map(id => ({ requestId: id, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'one', header: id, question: `What about ${id}?`, options: [{ label: 'Yes', description: '' }] }] })) } }), ids);
  const event = (event, data) => page.evaluate(({ event, data }) => window.postMessage({ event, data: { ...data, draftKey: window.__state.activeThreadId, threadId: window.__state.activeThreadId } }, '*'), { event, data }), refer = async name => { await event('insertReference', { reference: { type: 'file', label: name, path: `/tmp/t3-vscode/${name}`, uri: `file:///tmp/t3-vscode/${name}` } }); await settle(); };
  const picture = (type, ms = 0) => page.evaluate(({ type, ms }) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; canvas.getContext('2d').fillRect(0, 0, 40, 40); return !window.dispatchEvent(new CustomEvent(type, { cancelable: true, detail: new Promise(done => { window.__give = () => new Promise(given => canvas.toBlob(blob => { const file = new File([blob], 'plan.png', { type: 'image/png' }); done(file); given(file); })); if (ms !== null) setTimeout(window.__give, ms); }) })); }, { type, ms });
  const files = id => page.evaluate(id => window.__held[id]?.files.length ?? 0, id), clear = async () => { await pose(); await message.fill(''); await message.click(); };
  await page.setViewportSize({ width: 1000, height: 760 }); await clear();

  // A tab shows what it says, also when a reference has folded the card under the window.
  for (const again of [1, 2]) {
    await message.fill('Hi '); await pose(`turn${again}`); await toAnswer.click(); await box(`turn${again}`).waitFor(); await large(); await sheet.waitFor(); await page.keyboard.type('mine'); await refer('one.md'); if (again === 2) await refer('two.md');
    await sheet.getByRole('button', { name: 'Back to the card' }).click(); await toMessage.click(); await sheet.waitFor({ state: 'detached' }); await settle(); assert.equal(await page.locator('.answer-box').count(), 0, 'The question stays folded'); assert.equal(await uses(message), true); await page.keyboard.type('typed'); assert.match(await text(), /one\.md.*typed/); await toAnswer.click(); assert.equal(await box(`turn${again}`).inputValue(), 'mine'); await clear();
  }

  // A second click on a tab changes nothing: the box it opened keeps the focus.
  await message.fill('Hi '); await pose('twice'); await toAnswer.dblclick(); await settle(); assert.deepEqual([await box('twice').count(), await uses(box('twice'))], [1, true]); await toMessage.dblclick(); await settle(); assert.deepEqual([await box('twice').count(), await uses(message)], [0, true]); await clear();

  // Two questions, the second one large as an editor tab opens it: it alone is open, and it alone takes keys and pictures. One that comes meanwhile waits.
  await pose('left'); await toAnswer.click(); await box('left').waitFor(); await pose('left', 'right'); await event('openQuestion', { requestId: 'right' }); await sheet.waitFor(); assert.equal(await page.locator('.answer-box').count(), 1, 'One answer box');
  assert.equal(await picture('t3-add-to-answer'), true); await page.waitForFunction(() => window.__held.right?.files.length === 1); await settle(); assert.equal(await files('left'), 0, 'Only the one on top');
  await refer('under.md'); await message.evaluate(field => { field.dataset.seen = '1'; }); await page.evaluate(() => { const [one] = window.__state.pending.userInputs; window.__replace({ pending: { ...window.__state.pending, userInputs: [...window.__state.pending.userInputs, { ...one, requestId: 'late' }] } }); }); await settle(); assert.equal(await page.locator('.answer-box').count(), 1, 'None opens under it');
  assert.equal(await picture('t3-add-to-answer'), true); await page.waitForFunction(() => window.__held.right.files.length === 2); await settle(); assert.deepEqual([await files('left'), await files('late')], [0, 0]);
  await event('openQuestion', { requestId: 'left' }); await box('left').waitFor(); assert.equal(await sheet.count(), 1, 'One is large'); assert.equal(await picture('t3-add-to-answer'), true); await page.waitForFunction(() => window.__held.left?.files.length === 1); assert.equal(await files('right'), 2);
  await page.getByRole('button', { name: 'Back to the card' }).click(); await sheet.waitFor({ state: 'detached' }); assert.equal(await box('left').count(), 1); await clear();

  // An empty note stays open, with the cursor, whatever comes in under the window.
  await message.fill('Hi '); await pose('noted'); await toAnswer.click(); await box('noted').waitFor(); await large(); await sheet.waitFor(); await page.getByRole('button', { name: 'Add a note to Yes' }).click(); await note.waitFor();
  // As VS Code does when the keyboard goes to an editor: the focus is emptied, then the window loses the keyboard, which can be back before anyone looks.
  await page.evaluate(() => { document.activeElement.blur(); window.dispatchEvent(new Event('blur')); }); await page.waitForTimeout(250); assert.equal(await note.count(), 1, 'Away in an editor');
  // Left for an empty place here, it goes.
  await note.focus(); await page.evaluate(() => document.activeElement.blur()); await note.waitFor({ state: 'detached', timeout: 1_500 }); await page.getByRole('button', { name: 'Add a note to Yes' }).click(); await note.waitFor();
  await refer('note.md');
  assert.equal(await note.count(), 1, 'The empty note'); assert.equal(await uses(note), true); await page.keyboard.type('ab'); await page.keyboard.press('ArrowLeft'); await refer('more.md'); await page.keyboard.type('-'); assert.equal(await note.inputValue(), 'a-b', 'The cursor where it was'); assert.match(await text(), /note\.md.*more\.md/); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
  await page.getByRole('button', { name: 'Back to the card' }).click(); await sheet.waitFor({ state: 'detached' }); await clear();
  // The same in the card, for a picture that took its time.
  await message.fill('Hi '); await pose('slow'); await message.focus(); assert.equal(await picture('t3-add-to-message', 400), true); await toAnswer.click(); await page.getByRole('button', { name: 'Add a note to Yes' }).click(); await note.waitFor(); await page.waitForFunction(() => /plan/.test(document.querySelector('[aria-label="Message"]').value)); await settle(); assert.deepEqual([await note.count(), await uses(note)], [1, true], 'A late picture'); await clear();

  // An input method: nothing touches the focus or a text until the word is written, then all of it comes, in its order.
  const compose = (...texts) => texts.reduce((before, text) => before.then(() => input.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })), Promise.resolve());
  await message.fill('Hi '); await pose('word'); await message.focus(); assert.equal(await picture('t3-add-to-message', null), true); await toAnswer.click(); await box('word').click();
  await page.evaluate(() => { window.__ends = 0; document.addEventListener('compositionend', () => { window.__ends += 1; }); }); await compose('n', 'ni'); // The box reads the picture before it takes its place in the line; read the same here, then a moment more.
  await page.evaluate(async () => { const file = await window.__give(); await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); }); await page.waitForTimeout(300); await refer('ime.md'); await refer('ime2.md'); await compose('nih', 'niha'); await settle();
  assert.deepEqual([await box('word').inputValue(), await page.evaluate(() => window.__ends), await text(), await uses(box('word'))], ['niha', 0, 'Hi ', true], 'The word goes on');
  await input.send('Input.insertText', { text: '你好' }); await page.waitForFunction(() => /plan.*ime\.md.*ime2\.md/s.test(document.querySelector('[aria-label="Message"]').value)).catch(async () => assert.match(await page.evaluate(() => JSON.stringify([document.querySelector('[aria-label="Message"]').value, document.activeElement.outerHTML.slice(0, 200)])), /plan.*ime\.md.*ime2\.md/s)); await settle(); assert.equal(await message.isVisible(), true, 'The box that was away while it took them is back'); await toAnswer.click(); assert.equal(await box('word').inputValue(), '你好'); await clear();
  // A field that goes away in the middle of a word holds nothing up.
  await pose('gone'); await toAnswer.click(); await box('gone').waitFor(); await box('gone').click(); await compose('n'); await refer('free.md'); await pose(); await page.waitForFunction(() => /free\.md/.test(document.querySelector('[aria-label="Message"]').value)); await clear();

  // Who writes elsewhere by the time a file or a send is done keeps the focus.
  await page.keyboard.type('Find me'); await picture('t3-add-to-message', 300); await page.keyboard.press('Control+f'); const find = page.getByRole('textbox', { name: 'Find in this session' }); await find.waitFor(); await page.keyboard.type('a'); await page.waitForFunction(() => /plan/.test(document.querySelector('[aria-label="Message"]').value)); await page.keyboard.type('b'); assert.equal(await find.inputValue(), 'ab'); await find.press('Escape'); await clear();

  // Past messages shows one by hovering, by focus, and has the focus itself: Escape closes it first, from anywhere, and is none of the two.
  await page.evaluate(() => { const id = window.__state.activeThreadId, at = new Date().toISOString(), item = (index, type, more) => ({ key: `n${index}`, sourceThreadId: id, toolLabel: null, output: null, needsDetail: false, item: { id: `n${index}`, threadId: id, ordinal: index, type, runId: `r${index >> 1}`, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null, title: null, startedAt: at, completedAt: at, updatedAt: at, status: 'completed', ...more } });
    window.__replace({ messageNavigation: 'left', history: { hasMore: false, loading: false, error: null }, threads: window.__state.threads.map(thread => thread.id === id ? { ...thread, status: 'running', activeRunId: 'run-look' } : thread),
      transcript: [0, 2, 4].flatMap(index => [item(index, 'user_message', { createdBy: 'user', creationSource: 'web', inputIntent: 'turn', messageId: `n${index}`, text: `Ask ${index}`, attachments: [] }), item(index + 1, 'assistant_message', { messageId: `n${index + 1}`, streaming: false, text: `Reply ${index}` })]) }); });
  const rail = page.getByRole('listbox', { name: 'Past messages' }), glance = page.locator('.message-nav-preview'), hint = page.locator('.harm-hint'), stops = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'interrupt').length); await rail.waitFor(); const before = await stops();
  const twice = async (where, open) => { await page.mouse.move(500, 300); await page.waitForTimeout(60); await open(); await glance.waitFor(); await page.keyboard.press('Escape'); await glance.waitFor({ state: 'detached', timeout: 1_500 }); await page.waitForTimeout(40); assert.equal(await hint.count(), 0, where); await message.focus(); await page.keyboard.press('Escape'); await hint.waitFor({ timeout: 1_500 }); assert.equal(await stops(), before, where); await page.waitForTimeout(2_100); };
  await twice('hovering, with the focus in the message', async () => { await message.focus(); await rail.hover(); });
  await twice('the bar has the focus', async () => { await message.focus(); await rail.focus(); });
  await twice('the preview has the focus', async () => { await message.focus(); await rail.focus(); await glance.waitFor(); await glance.focus(); });
  // The same for a chip's picture that is only hovered, and for the permissions of the narrow box with the focus beside them.
  const shut = async (what, open, shown) => { await open(); assert.equal(await shown(), true, what); await page.keyboard.press('Escape'); await page.waitForTimeout(40); assert.deepEqual([await shown(), await hint.count()], [false, 0], what); await page.keyboard.press('Escape'); await hint.waitFor({ timeout: 1_500 }); assert.equal(await stops(), before, what); await page.waitForTimeout(2_100); };
  await page.mouse.move(500, 300); await message.click(); await picture('t3-add-to-message'); const chip = page.locator('.composer-attachment').first(), words = page.getByRole('dialog', { name: 'Picture description', exact: true }); await chip.waitFor(); await settle(); await words.waitFor(); await page.keyboard.press('Escape'); await words.waitFor({ state: 'detached' }); await message.focus();
  await shut('A hovered chip', async () => { await chip.hover(); await page.locator('.hover-preview').waitFor(); }, () => page.locator('.hover-preview').isVisible()); await page.mouse.move(500, 300);
  await page.setViewportSize({ width: 250, height: 700 }); const options = page.getByRole('menu', { name: 'Permissions' }); const mode = page.getByRole('button', { name: /^Permissions: / }); await mode.click(); await options.waitFor(); await page.keyboard.press('Escape'); await options.waitFor({ state: 'detached' }); assert.deepEqual([await hint.count(), await stops(), await uses(mode)], [0, before, true], 'The permissions'); await page.setViewportSize({ width: 1000, height: 760 });
  await page.mouse.move(500, 300); await clear(); await page.evaluate(state => window.__replace({ fork: undefined, answering: undefined, messageNavigation: undefined, ...state }), original); await page.setViewportSize(viewport);
  console.log('PASS: what comes in by itself goes to one place and leaves the focus, a half-written word and an empty note alone; tabs show what they say; Escape closes a hovered preview first.');
}
