import assert from 'node:assert/strict';

/** Files of an answer keep the place they got when they were added, and stand there once, whichever is read first and whatever is taken back meanwhile. */
export async function verifyAnswerFiles(page) {
  const original = await page.evaluate(() => window.__state), message = page.getByRole('textbox', { name: 'Message', exact: true }), field = page.getByRole('textbox', { name: 'Answer: Files' }), faults = [];
  await message.fill(''); await page.waitForTimeout(1600);
  // A file whose name begins with "slow" or "broken" is read when the check says so.
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsDataURL; let waiting = [];
    FileReader.prototype.readAsDataURL = function (file) { if (/^(?:slow|broken)/.test(file.name)) waiting.push(() => /^slow/.test(file.name) ? read.call(this, file) : this.onerror()); else read.call(this, file); };
    window.__reads = () => waiting.length; window.__readOn = () => { const all = waiting; waiting = []; for (const go of all) go(); }; window.__readAsBefore = () => { FileReader.prototype.readAsDataURL = read; };
  });
  const names = id => page.evaluate(id => window.__held[id]?.files.map(({ name }) => name) ?? [], id), shown = () => page.locator('.answer-files .composer-chip').evaluateAll(chips => chips.map(chip => chip.textContent.match(/\w+\.\w+/)[0]));
  const give = name => field.evaluate((element, name) => {
    const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))], name, { type: name.endsWith('.png') ? 'image/png' : 'text/plain' }));
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, name);
  const round = async (id, run) => {
    await page.evaluate(id => window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], secrets: [], userInputs: [{ requestId: id, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'files', header: 'Files', question: 'Which files?', options: [] }] }] } }), id);
    await field.waitFor(); await field.click();
    const stands = async (wanted, what) => { await page.waitForFunction(([id, count]) => (window.__held[id]?.files.length ?? 0) === count, [id, wanted.length], { timeout: 4000 }).catch(() => undefined); await page.waitForTimeout(150); assert.deepEqual([await names(id), await shown()], [wanted, wanted], `${id}: ${what}`); };
    const add = async (...files) => { for (const file of files) { await give(file); if (/^(?:slow|broken)/.test(file)) await page.waitForFunction(() => window.__reads() > 0); } }, press = async (...keys) => { for (const key of keys) await page.keyboard.press(`Control+${key}`); };
    const words = async text => { await page.keyboard.type(text); await page.waitForFunction(([id, text]) => window.__held[id]?.answers.files?.customAnswer === text, [id, text], { timeout: 4000 }); };
    try { await run({ stands, add, press, words, on: () => page.evaluate(() => window.__readOn()), remove: async name => { await page.getByRole('button', { name: `Remove ${name}` }).click(); await field.focus(); } }); } catch (error) { faults.push(error); await page.evaluate(() => window.__readOn()); }
  };
  await round('taken together', async ({ stands, add, press, on }) => {
    await add('a.png'); await stands(['a.png'], 'added'); await page.keyboard.type('x'); await add('slow.png'); await press('a'); await page.keyboard.press('Delete'); await stands([], 'deleted with the text');
    await press('z'); await on(); await stands(['a.png', 'slow.png'], 'back, the second read last'); await press('y'); await stands([], 'redo'); await press('z'); await stands(['a.png', 'slow.png'], 'back again');
  });
  await round('back twice', async ({ stands, add, press, on, remove }) => {
    await add('a.png'); await stands(['a.png'], 'added'); await add('slow.png'); await remove('a.png'); await stands([], 'removed'); await press('z', 'y', 'z'); await on(); await stands(['a.png', 'slow.png'], 'once each');
  });
  await round('its own place', async ({ stands, add, press, on, remove }) => {
    await add('a.png', 'slow.png', 'b.txt', 'c.png'); await stands(['a.png', 'b.txt', 'c.png'], 'the slow one is not there yet'); await on(); await stands(['a.png', 'slow.png', 'b.txt', 'c.png'], 'it comes to its place');
    await remove('slow.png'); await stands(['a.png', 'b.txt', 'c.png'], 'removed'); await press('z'); await stands(['a.png', 'slow.png', 'b.txt', 'c.png'], 'back at its place'); await press('y', 'z', 'y', 'z'); await stands(['a.png', 'slow.png', 'b.txt', 'c.png'], 'back and forth');
  });
  await round('not read', async ({ stands, add, on }) => {
    await add('broken.txt', 'a.txt'); await stands(['a.txt'], 'the other one'); await on(); await page.locator('.question-card').getByText("Could not read 'broken.txt'.").waitFor({ timeout: 4000 }); await page.waitForTimeout(200); assert.equal(await page.locator('.question-card').getByText("Could not read 'broken.txt'.").count(), 1, 'The warning stays');
  });
  // The question is open in the chat and in a window of its own, which is this page. The chat added a slow picture and then another one, which is taken out here before the slow one is there.
  const tell = (id, files) => page.evaluate(([id, files]) => {
    const held = window.__held[id]; window.__raise(held); held.files = files.map(([name, added]) => held.files.find(file => file.name === name) ?? { key: name, question: 'files', name, type: 'image/png', added }); for (const [name] of files) held.base64[name] ??= btoa(name);
    const { base64: _, ...kept } = held; window.__replace({ answering: { ...window.__state.answering, held: { [id]: kept } } });
  }, [id, files]);
  await round('two views', async ({ stands, press, remove, words }) => {
    await words('x'); await tell('two views', [['b.png', 1001]]); await stands(['b.png'], 'of the chat'); await remove('b.png'); await stands([], 'removed here'); await tell('two views', [['a.png', 1000]]); await stands(['a.png'], 'the slow one of the chat');
    await press('z'); await stands(['a.png', 'b.png'], 'back at its place');
  });
  // Both refused, the one that was read first before the other, and handed over to the next place of the chat.
  await round('refused and moved', async ({ stands, add, on, words }) => {
    const id = 'refused and moved', warned = page.locator('.question-card').getByText('This answer was changed in another place.'); await words('x'); await page.waitForTimeout(150); await page.evaluate(id => window.__raise(window.__held[id]), id);
    await add('slow.png', 'b.png'); await warned.waitFor({ timeout: 4000 }); await on(); await page.waitForFunction(() => window.__requests.filter(({ method, params }) => method === 'editAnswer' && params.requestId === 'refused and moved' && params.edit.type === 'add').length === 2, undefined, { timeout: 4000 });
    await page.evaluate(() => window.postMessage({ event: 'prepareChat', data: 'files' }, '*')); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'chatPrepared' && params.token === 'files')); await tell(id, []);
    await page.evaluate(async () => { const { position } = window.__requests.findLast(({ method, params }) => method === 'chatPrepared' && params.token === 'files').params, tabs = id => ({ id, tabs: [{ id, threadId: window.__state.activeThreadId }] }); window.__replace({ presentation: tabs('files-none') }); await new Promise(done => setTimeout(done, 300)); window.__replace({ presentation: { ...tabs('files-moved'), position } }); });
    await stands(['slow.png', 'b.png'], 'sent once more');
  });
  await page.evaluate(() => { window.__state.presentation = undefined; window.postMessage({ event: 'chatTabs' }, '*'); });
  await page.evaluate(state => { window.__readAsBefore(); window.__replace({ fork: undefined, answering: undefined, ...state }); }, original);
  if (faults.length) throw new AggregateError(faults, faults.map(({ message }) => message).join('\n'));
  console.log('PASS: files of an answer keep their place and stand there once, also when one is read late, an undo comes before it is read, another view has the question too, or they were refused and the chat moved; a warning about one that could not be read stays.');
}
