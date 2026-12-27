import assert from 'node:assert/strict';

/** 32 KB of pasted text become a file with a label in the text, one undo step; Ctrl+Shift+V keeps them text. */
export async function verifyForkLongPaste(page, evidence) {
  const original = await page.evaluate(() => window.__state), message = page.getByRole('textbox', { name: 'Message', exact: true }), note = page.locator('.composer-note'), labels = message.locator('.composer-attachment');
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted));
  const paste = (length, letter = 'a') => message.evaluate((field, [length, letter]) => { const data = new DataTransfer(); data.setData('text/plain', letter.repeat(length)); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, [length, letter]);
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] } }));
  await message.fill('Read this: '); await message.press('Control+End');
  await paste(32 * 1024 - 1); assert.equal((await message.inputValue()).length, 11 + 32 * 1024 - 1, 'Below the limit it is text'); await message.press('Control+z'); await text('Read this: ');
  const uploads = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'uploadAttachment').map(({ params }) => [params.name, params.mimeType, params.pastedText, atob(params.base64).length])), before = (await uploads()).length;
  await paste(32 * 1024); await labels.waitFor(); const one = await message.inputValue(); assert.match(one, /^Read this: \[pasted-text\.txt\]\(t3-context:\/\/v1\/file\/[^)]+\) ?$/);
  assert.equal(await note.textContent(), 'Large paste attached as pasted-text.txt (32 KB). Use Ctrl+Shift+V to keep a large paste as text.');
  // Fewer letters, but as many bytes. Each has a name of its own.
  await paste(11_000, '好'); await page.waitForFunction(() => document.querySelectorAll('[aria-label="Message"] .composer-attachment').length === 2); assert.deepEqual(await labels.locator('.attachment-name').allTextContents(), ['pasted-text.txt', 'pasted-text-2.txt']);
  await page.waitForFunction(count => window.__requests.filter(({ method }) => method === 'uploadAttachment').length === count, before + 2); assert.deepEqual((await uploads()).slice(before), [['pasted-text.txt', 'text/plain', true, 32 * 1024], ['pasted-text-2.txt', 'text/plain', true, 33_000]]);
  if (evidence) await page.locator('.composer-box').screenshot({ path: `${evidence}/long-paste.png` });
  await message.press('Control+z'); await text(one); await message.press('Control+z'); await text('Read this: '); await message.press('Control+y'); await text(one); await message.press('Control+z');
  await message.press('Control+Shift+v'); await message.fill('Read this: '); await message.press('Control+End'); await message.evaluate(field => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))); await paste(40_000);
  assert.equal((await message.inputValue()).length, 40_011, 'Ctrl+Shift+V keeps it text'); assert.equal(await labels.count(), 0);
  // What does not fit in the message is a file, however short.
  await message.fill('x'.repeat(110_000)); await message.press('Control+End'); await paste(11_000); await labels.waitFor();
  await message.fill(''); await page.evaluate(original => window.__replace({ ...original, fork: original.fork, queue: original.queue }), original);
  console.log('PASS: 32 KB of pasted text, or what does not fit, become a file with its label, one undo step each; Ctrl+Shift+V keeps them text.');
}
