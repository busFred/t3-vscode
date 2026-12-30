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
    try { await run({ stands, add, press, on: () => page.evaluate(() => window.__readOn()), remove: async name => { await page.getByRole('button', { name: `Remove ${name}` }).click(); await field.focus(); } }); } catch (error) { faults.push(error); await page.evaluate(() => window.__readOn()); }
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
  await page.evaluate(state => { window.__readAsBefore(); window.__replace({ fork: undefined, answering: undefined, ...state }); }, original);
  if (faults.length) throw new AggregateError(faults, faults.map(({ message }) => message).join('\n'));
  console.log('PASS: files of an answer keep their place and stand there once, also when one is read late or an undo comes before it is read; a warning about one that could not be read stays.');
}
