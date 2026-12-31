import assert from 'node:assert/strict';
import { message as field } from './messageBox.mjs';

/** An attached PDF opens in VS Code from wherever its name stands, and a quote of it goes in and out of the message box as one step. */
export async function verifyAttachedPdf(page, evidence) {
  const original = await page.evaluate(() => window.__state), last = method => page.evaluate(method => window.__requests.findLast(request => request.method === method)?.params, method);
  await page.evaluate(() => {
    const user = window.__fixtures.user, file = (id, name, mimeType) => ({ type: 'file', id, name, mimeType, sizeBytes: 9 }), records = [{ version: 1, kind: 'file', contextId: 'file_a', attachmentId: 'a', label: 'notes.pdf', name: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 9 }];
    window.__replace({ transcript: [{ ...user, item: { ...user.item, id: 'pdf', text: 'Read [notes.pdf](t3-context://v1/file/file_a)\n\n[@notes.pdf (page 3)](file:notes.pdf?attachment=a)\n```\nthe front thread\n```', attachments: [file('a', 'notes.pdf', 'application/pdf'), file('b', 'list.csv', 'text/csv')], context: { version: 1, records } } }] });
  });
  const message = page.locator('.user-message'), wanted = { sourceThreadId: 'thread-one', attachmentId: 'a', name: 'notes.pdf' };
  const opens = async button => { await page.evaluate(() => { window.__requests = window.__requests.filter(({ method }) => method !== 'openAttachedPdf'); }); await button.click(); const params = await last('openAttachedPdf'); assert.deepEqual({ sourceThreadId: params?.sourceThreadId, attachmentId: params?.attachmentId, name: params?.name }, wanted); };
  await opens(message.locator('.attachments').getByRole('button', { name: 'Open attachment notes.pdf' })); await opens(message.locator('.inline-attachment'));
  assert.equal(await message.locator('.attachments').getByRole('button').count(), 1, 'Another file has nothing to open'); await message.getByText('list.csv').waitFor();
  await message.getByRole('button', { name: 'Open @notes.pdf (page 3)' }).click(); assert.equal((await last('openLink')).href, 'file:notes.pdf?attachment=a');
  if (evidence) await page.screenshot({ path: `${evidence}/attached-pdf.png` });
  const box = page.locator(field); await box.fill(''); await box.click(); await box.pressSequentially('See ');
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { source: window, data: { event: 'insertReference', data: { draftKey: 'thread-one', reference: { type: 'file', uri: 'file:notes.pdf?attachment=a', path: 'notes.pdf', label: 'notes.pdf', text: 'the front thread', pages: { start: 3, end: 3 } } } } })));
  const text = async wanted => { await page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 3000 }).catch(() => undefined); assert.equal(await box.inputValue(), wanted); };
  await text('See @"notes.pdf (page 3)" '); await box.press('Control+z'); await text('See '); await box.press('Control+y'); await text('See @"notes.pdf (page 3)" ');
  await box.press('Control+Enter'); await page.waitForFunction(() => window.__requests.findLast(({ method }) => method === 'sendMessage')?.params.text.includes('notes.pdf'));
  assert.equal((await last('sendMessage')).text, 'See [@notes.pdf (page 3)](file:notes.pdf?attachment=a)\n\n[@notes.pdf (page 3)](file:notes.pdf?attachment=a)\n```\nthe front thread\n```');
  await page.evaluate(state => window.__replace(state), original);
  console.log('PASS: an attached PDF opens in VS Code from the message, its text and a quote; a quote with its page is one undo step and is sent with page and words.');
}
