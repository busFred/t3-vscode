import assert from 'node:assert/strict';

/** Pictures leave with what is cut or deleted, and undo brings them back: in the message box, and in the answer they were taken from. */
export async function verifyPictureUndo(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize({ width: 900, height: 780 });
  const set = async (patch) => { await page.evaluate((patch) => window.__replace(patch), patch); await page.waitForTimeout(60); }, first = original.activeThreadId ?? 'thread-one';
  await set({ fork: { window: 'one', groups: [] }, queue: undefined, cutTakes: undefined, pending: { approvals: [], userInputs: [], secrets: [] } });
  /** The text, the pictures above it, and those with a label. A number is never given out again, so none is looked at. */
  const now = () => page.evaluate(() => { const names = (all) => [...document.querySelectorAll(all)].map((chip) => chip.querySelector('.attachment-name').textContent); return [document.querySelector('[aria-label="Message"]').value.replace(/\[Image \d+/g, '[Image'), names('.composer-box .composer-chips .composer-attachment'), names('.message-text .picture-mark')]; });
  const is = async (text, loose, named, what = `Now ${text}`) => { const wanted = JSON.stringify([text, loose, named]); for (let i = 0; i < 60 && JSON.stringify(await now()) !== wanted; i++) await page.waitForTimeout(25); assert.deepEqual(await now(), [text, loose, named], what); };
  const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); }, undo = 'Control+z', redo = 'Control+y', all = 'Control+a';
  const clipboard = (type, text) => message.evaluate((element, { type, text }) => { const data = new DataTransfer(); if (text) data.setData('text/plain', text); element.dispatchEvent(new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true })); }, { type, text });
  const picture = (target, name) => target.evaluate(async (element, name) => {
    const canvas = document.createElement('canvas'); canvas.width = 20; canvas.height = 10; canvas.getContext('2d').fillRect(2, 2, 9, 5); const data = new DataTransfer(); data.items.add(new File([await new Promise((done) => canvas.toBlob(done))], name, { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, name);
  /** A draft with a picture that no label names, as one that was taken back or written on another device. */
  const draft = async (text, name = 'plan.png') => {
    await page.evaluate(async ({ text, name }) => {
      const canvas = document.createElement('canvas'); canvas.width = 20; canvas.height = 10; const blob = await new Promise((done) => canvas.toBlob(done)); window.__plan = new File([blob], name, { type: 'image/png' }); const previewUrl = await new Promise((done) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.readAsDataURL(blob); });
      window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft: { text, contexts: [], attachments: [{ key: `loose-${name}`, name, mimeType: 'image/png', sizeBytes: blob.size, previewUrl, environmentId: 'fixture', attachment: { type: 'image', id: 'pending-plan', name, mimeType: 'image/png', sizeBytes: blob.size } }] } } }, '*');
    }, { text, name });
    await is(text, [name], []); await message.focus(); await press('Control+End');
  };

  // Without a label it leaves only with the whole text, and comes back with exactly that undo.
  await draft('ok'); await press('Backspace', 'Backspace'); await is('', ['plan.png'], [], 'Letter by letter it stays'); await press(undo, undo); await is('ok', ['plan.png'], []);
  await press(all); await page.keyboard.type('x'); await is('x', ['plan.png'], [], 'Written over, it stays'); await press(undo); await is('ok', ['plan.png'], []);
  await press(all, 'Delete'); await is('', [], [], 'Delete'); await page.keyboard.type('new'); for (const text of ['ne', 'n', '']) { await press(undo); await is(text, [], [], 'Not with another undo'); }
  await press(undo); await is('ok', ['plan.png'], [], 'With exactly that one'); await press(redo); await is('', [], [], 'and away again'); await press(undo); await is('ok', ['plan.png'], []);
  // Cut and pasted back into the same message it comes along, once.
  await press(all); await clipboard('cut'); await is('', [], [], 'Cut'); await clipboard('paste', 'ok'); await is('ok', ['plan.png'], [], 'Pasted back'); await clipboard('paste', 'ok'); await press(undo); await is('ok', ['plan.png'], []); await press(undo); await is('', [], []); await press(undo); await is('ok', ['plan.png'], []);
  // An empty box: everything has to be marked there, too.
  await draft(''); await press('Delete', 'Backspace'); await is('', ['plan.png'], []); await press(all, 'Delete'); await is('', [], [], 'An empty box'); await press(undo); await is('', ['plan.png'], []); await press(redo); await is('', [], []);

  // A pasted picture goes with the undo of its paste, comes back with redo, and is one step.
  await draft('ok'); await page.keyboard.type(' '); await picture(message, 'new.png'); await is('ok [Image: new.png]', ['plan.png'], ['new.png']); await press(undo); await is('ok ', ['plan.png'], [], 'Undo of a paste'); await press(redo); await is('ok [Image: new.png]', ['plan.png'], ['new.png'], 'and redo');
  await press(all, 'Backspace'); await is('', [], [], 'Both leave'); await press(undo); await is('ok [Image: new.png]', ['plan.png'], ['new.png']); await press('Control+End', 'Backspace'); await is('ok ', ['plan.png'], [], 'Its label takes it'); await press(undo, undo); await is('ok ', ['plan.png'], []);

  const name = () => page.evaluate(() => { window.dispatchEvent(new CustomEvent('t3-add-to-message', { cancelable: true, detail: Promise.resolve(window.__plan) })); });
  // Two pictures that share name and size are two, and one that is cited twice is one.
  const uploads = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'uploadAttachment').length), chips = () => page.evaluate(() => [...new Set([...document.querySelectorAll('.message-text .message-chip')].map((chip) => /^\[Image \d+/.exec(chip.dataset.source)[0]))].length);
  await draft('ok', 'other.png'); const from = await uploads(); for (const [index, [last, all, wanted]] of [[1, 1, 1], [2, 2, 2], [1, 3, 2]].entries()) {
    await page.evaluate((last) => { window.dispatchEvent(new CustomEvent('t3-add-to-message', { cancelable: true, detail: Promise.resolve(new File([window.__plan, new Uint8Array([last])], 'image.png', { type: 'image/png' })) })); }, last);
    await page.waitForFunction((all) => document.querySelectorAll('.message-text .picture-mark').length === all, all, { timeout: 4000 }); await page.keyboard.press('Escape'); await page.waitForTimeout(80); assert.deepEqual([await uploads() - from, await chips()], [wanted, wanted], `Cited ${index + 1}`);
  }
  // Brought back by an undo, it leaves with that redo only: the undo after it takes nothing but the label, also when the caret moved in between.
  for (const moved of [[], ['ArrowLeft', 'Home', 'Shift+End']]) {
    await draft('ok'); await name(); await is('ok [Image: plan.png]', [], ['plan.png']); await page.waitForFunction(() => document.activeElement.closest('[aria-label="Picture description"]')); if (moved.length) await page.keyboard.press('Escape'); await message.focus(); await press(all, 'Delete'); await is('', [], []);
    await press(undo, ...moved); await is('ok [Image: plan.png]', [], ['plan.png'], 'Both are back'); await press(undo, ...moved); await is('ok', ['plan.png'], [], `Only the label goes, moved ${moved.length}`);
    await press(redo, ...moved); await is('ok [Image: plan.png]', [], ['plan.png']); await press(redo); await is('', [], [], 'Gone with the redo'); await press(undo, undo); await is('ok', ['plan.png'], [], 'At once'); await press(redo);
  }
  // Brought back by an edit or a redo, it leaves with the undo.
  await draft('ok'); await page.keyboard.type(' '); await picture(message, 'edit.png'); await is('ok [Image: edit.png]', ['plan.png'], ['edit.png']); const label = await page.evaluate(() => document.querySelector('[aria-label="Message"]').value.slice(3)); await press('Backspace'); await is('ok ', ['plan.png'], []);
  await clipboard('paste', label); await is('ok [Image: edit.png]', ['plan.png'], ['edit.png'], 'Its label written again'); await press(undo); await is('ok ', ['plan.png'], [], 'It leaves with that undo'); await press(redo, 'ArrowLeft', undo); await is('ok ', ['plan.png'], [], 'and with the undo of the redo'); await press(undo, undo); await is('ok ', ['plan.png'], []); await press(redo); await is('ok [Image: edit.png]', ['plan.png'], ['edit.png']); await press(undo);

  // A label for a picture that was there already: undone, the picture stays, also after the label itself came and went.
  await draft('ok'); await name(); await is('ok [Image: plan.png]', [], ['plan.png']); await page.keyboard.press('Escape'); await message.focus(); await press(undo); await is('ok', ['plan.png'], [], 'The picture stays'); await press(redo); await is('ok [Image: plan.png]', [], ['plan.png']);
  await press('Control+End', 'Backspace'); await is('ok ', [], []); await press(undo); await is('ok [Image: plan.png]', [], ['plan.png']); await press(undo); await is('ok', ['plan.png'], [], 'and after its label was deleted, too');

  // The settings: one kind each. Undo and redo keep to what happened, whatever they say.
  await set({ cutTakes: { named: false, unnamed: true } }); await press(redo); await press('Control+End', 'Backspace'); await is('ok ', ['plan.png'], [], 'It stays without its label'); await press(undo); await is('ok [Image: plan.png]', [], ['plan.png']); await press(redo); await is('ok ', ['plan.png'], []);
  await picture(message, 'two.png'); await is('ok [Image: two.png]', ['plan.png'], ['two.png']); await press(undo); await is('ok ', ['plan.png'], [], 'The undo of a paste still takes it');
  await set({ cutTakes: { named: true, unnamed: false } }); await press(all, 'Delete'); await is('', ['plan.png'], [], 'Without a label it stays'); await set({ cutTakes: undefined });

  // Still loading when it is taken: it does not come back by itself, and undo brings it back whole.
  await draft('ok'); await page.evaluate(() => { window.__uploadDelayMs = 500; }); await picture(message, 'slow.png'); await page.locator('.picture-mark .attachment-state').waitFor(); await press(all, 'Delete'); await is('', [], []); await page.waitForTimeout(800); await is('', [], [], 'It loaded, and stays away');
  await press(undo); await is('ok[Image: slow.png]', ['plan.png'], ['slow.png']); assert.equal(await page.locator('.attachment-state').count(), 0); await page.evaluate(() => { delete window.__uploadDelayMs; });

  // The box is closed and opened again, as when another chat is looked at: its steps are all there, and none is the other chat's.
  await draft('ok'); await press(all, 'Delete'); await page.keyboard.type('n'); await is('n', [], []);
  const visit = async (id, text) => { await set({ activeThreadId: id }); await page.waitForFunction(([id, text]) => document.querySelector('.chat-main')?.dataset.threadId === id && document.querySelector('[aria-label="Message"]')?.value === text, [id, text]); await message.focus(); };
  await visit('thread-two', ''); await press(undo); await is('', [], []); await visit(first, 'n'); await press(undo); await is('', [], []); await press(undo); await is('ok', ['plan.png'], [], 'After it was closed'); await press(redo); await is('', [], []);
  await press(undo); await visit('thread-two', ''); await visit(first, 'ok'); await press(redo); await is('', [], [], 'Redo after it was closed'); await press(undo); await is('ok', ['plan.png'], []);

  // What comes from outside the box, with text and a picture, is one step.
  await page.evaluate(() => { document.activeElement.blur(); window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, above: true, draft: { text: 'before [Image 7: far.png]', contexts: [], attachments: [{ key: 'far', number: 7, words: ['far.png'], name: 'far.png', mimeType: 'image/png', sizeBytes: 9, contextId: 'image_7_far' }, { key: 'bare', number: 8, words: ['bare.png'], name: 'bare.png', mimeType: 'image/png', sizeBytes: 9, contextId: 'image_8_bare' }] } } }, '*'); });
  const texts = await page.waitForFunction(() => { const { value } = document.querySelector('[aria-label="Message"]'); return value.startsWith('before') && value.replace(/\[Image \d+/g, '[Image'); }).then((value) => value.jsonValue()); const with2 = await now(); assert.ok(with2[1].includes('bare.png'), JSON.stringify(with2)); await message.focus(); await press(undo); assert.equal((await now())[0], 'ok', 'One step'); assert.ok(!(await now())[1].includes('bare.png')); await press(redo); await is(texts, with2[1], with2[2]);

  // Answers: a picture belongs to one of them, and goes back to it whichever is shown.
  await message.fill(''); await page.waitForTimeout(1600);
  await page.evaluate(() => { const question = (id) => ({ id, header: id, question: `What about ${id}?`, options: [{ label: 'Yes', description: '' }] }); window.__replace({ answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], secrets: [], userInputs: [{ requestId: 'wood', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [question('oak'), question('elm')] }] } }); });
  const oak = page.getByRole('textbox', { name: 'Answer: oak' }), elm = page.getByRole('textbox', { name: 'Answer: elm' }), tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });
  const held = async (text, files, what = `Answer ${text}`, field = oak) => { const look = async () => [await field.inputValue(), await page.locator('.answer-box > .answer-files .composer-chip > span').allTextContents(), await page.evaluate(() => (window.__held.wood?.files ?? []).map(({ name, question }) => `${question}: ${name}`))]; for (let i = 0; i < 80 && JSON.stringify(await look()) !== JSON.stringify([text, files, files.map((name) => `oak: ${name}`)]); i++) await page.waitForTimeout(25); const [value, shown, kept] = await look(); assert.deepEqual([value, shown], [text, files], what); return kept; };
  if (!await oak.count()) await page.getByRole('tab', { name: 'Answer', exact: true }).click(); await oak.click(); await page.keyboard.type('tall'); await picture(oak, 'tree.png'); assert.deepEqual(await held('tall', ['tree.png']), ['oak: tree.png']);
  await press(undo); assert.deepEqual(await held('tall', [], 'Undo of a paste in an answer'), []); await press(redo); assert.deepEqual(await held('tall', ['tree.png'], 'and redo'), ['oak: tree.png']);
  await press('Backspace'); await held('tal', ['tree.png']); await press(undo); await press(all, 'Delete'); assert.deepEqual(await held('', [], 'All of the answer'), []);
  await tab('elm').click(); await elm.click(); await page.keyboard.type('e'); await press(undo, undo); assert.deepEqual(await held('', [], 'Nothing in the other answer', elm), []);
  await tab('oak').click(); await oak.click(); await press(undo); assert.deepEqual(await held('tall', ['tree.png'], 'Back where it was'), ['oak: tree.png']); await tab('elm').click(); assert.equal(await page.locator('.answer-box > .answer-files').count(), 0); await tab('oak').click(); await oak.click();
  await press(all, 'Delete'); await held('', []); await press(undo); await held('tall', ['tree.png']); assert.ok((await page.evaluate(() => window.__held.wood.base64[window.__held.wood.files[0].key])).length > 20, 'with all its bytes');
  // It keeps its own answer: undo and redo of another one neither bring nor take it, and its own follow each other faster than the extension answers.
  await press(all, 'Delete'); await held('', []); await tab('elm').click(); await elm.click(); await page.keyboard.type('x'); await press(undo, redo, undo); assert.deepEqual(await held('', [], 'The other answer', elm), []); await tab('oak').click(); await oak.click();
  await press(undo); await tab('elm').click(); await elm.click(); await press(redo, undo); assert.deepEqual(await page.waitForFunction(() => window.__held.wood.files.length === 1 && window.__held.wood.files.map(({ name, question }) => `${question}: ${name}`)).then((value) => value.jsonValue()), ['oak: tree.png']); await tab('oak').click(); await oak.click(); await held('tall', ['tree.png'], 'In its own answer');
  await press(redo); await held('', [], 'and out of it'); await oak.evaluate((field) => { for (const shift of [false, true, false, true]) field.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', keyCode: 90, ctrlKey: true, shiftKey: shift, bubbles: true, cancelable: true })); }); await page.waitForTimeout(150); assert.deepEqual(await held('', [], 'Undo and redo at once'), []); await press(undo); assert.deepEqual(await held('tall', ['tree.png']), ['oak: tree.png']);
  // Still read when it is taken: the undo before it arrives leaves it away, the redo brings it whole.
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent('t3-add-to-answer', { cancelable: true, detail: new Promise((done) => { window.__arrive = () => done(window.__plan); }) })); }); await page.waitForTimeout(60); await oak.click(); await press(undo); await page.evaluate(() => window.__arrive()); await page.waitForTimeout(150); assert.deepEqual(await held('tall', ['tree.png'], 'It arrived, and stays away'), ['oak: tree.png']);
  await press(redo); await held('tall', ['tree.png', 'plan.png']); await press(undo); await held('tall', ['tree.png']);
  // An answer without words, and one with the setting off.
  await press(all, 'Delete', undo, undo, undo, undo, undo, undo); await held('', []); await picture(oak, 'only.png'); await held('', ['only.png']); await press('Delete'); await held('', ['only.png']); await press(all, 'Delete'); await held('', [], 'Only a picture'); await press(undo); await held('', ['only.png']);
  // Its × is a step too, and leaves the cursor in the answer.
  await page.getByRole('button', { name: 'Remove only.png' }).click(); await held('', [], 'By its ×'); await press(undo); await held('', ['only.png'], 'and back'); await press(redo); await held('', []); await press(undo); await held('', ['only.png']);
  await set({ cutTakes: { named: true, unnamed: false } }); await page.keyboard.type('a'); await press(all, 'Delete'); await held('', ['only.png'], 'With the setting off');
  await page.evaluate(() => { delete window.__held.wood; }); await message.fill('').catch(() => undefined);
  await page.evaluate((state) => window.__replace({ fork: undefined, answering: undefined, cutTakes: undefined, ...state }), original); await message.fill(''); await page.setViewportSize(viewport);
}
