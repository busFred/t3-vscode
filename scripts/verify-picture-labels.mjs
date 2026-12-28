import assert from 'node:assert/strict';
import { openPicture } from './messageBox.mjs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** Labels of pictures in the message box: their colors, their window, drop and paperclip, and how a sent and a queued message show them. */
export async function verifyPictureLabels(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize({ width: 760, height: 760 });
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] } }));
  const value = () => message.inputValue(), select = (start, end = start) => message.evaluate((input, [start, end]) => { input.focus(); input.setSelectionRange(start, end); }, [start, end]);
  const bring = (type, name) => message.evaluate(async (element, { type, name }) => {
    const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 90; const draw = canvas.getContext('2d'); draw.fillStyle = '#d9e2ee'; draw.fillRect(0, 0, 120, 90); draw.strokeStyle = '#333'; draw.lineWidth = 3; draw.strokeRect(30, 25, 40, 40); draw.moveTo(40, 35); draw.lineTo(60, 55); draw.moveTo(60, 35); draw.lineTo(40, 55); draw.stroke();
    const transfer = new DataTransfer(); transfer.items.add(new File([await new Promise(done => canvas.toBlob(done))], name, { type: 'image/png' }));
    element.dispatchEvent(type === 'paste' ? new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }) : new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, { type, name });
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await value(), wanted));
  const labels = page.locator('.picture-mark'), panel = page.getByRole('dialog', { name: 'Picture description', exact: true }), chips = page.locator('.composer-attachment');
  const press = async at => { await openPicture(labels.nth(at)); await panel.waitFor(); };

  // The words that were marked become the label, for a drop and for the paperclip as for a paste.
  await message.fill(''); await message.focus(); await message.pressSequentially('The gap next to the close button looks odd. **Same** in Limits.'); await select(20, 32); await bring('drop', 'image.png');
  await text('The gap next to the [Image 1: close button] looks odd. **Same** in Limits.');
  await page.evaluate(png => { window.__pick = { key: 'picked', name: 'limits.png', mimeType: 'image/png', sizeBytes: 67, previewUrl: `data:image/png;base64,${png}`, environmentId: 'fixture', attachment: { type: 'image', id: 'pending-limits', name: 'limits.png', mimeType: 'image/png', sizeBytes: 67 } }; }, PNG);
  const at = (await value()).indexOf('Limits'); await select(at, at + 6); await page.getByRole('button', { name: 'Attach files', exact: true }).click();
  const both = 'The gap next to the [Image 1: close button] looks odd. **Same** in [Image 2: Limits].'; await text(both);
  await page.waitForFunction(() => ![...document.querySelectorAll('.attachment-state')].some(state => state.textContent === 'Uploading…'));
  assert.deepEqual(await chips.locator('.picture-number').allTextContents(), ['1', '2']); assert.deepEqual(await chips.locator('.attachment-name').allTextContents(), ['close button', 'Limits']);
  if (evidence) await page.screenshot({ path: `${evidence}/composer-labels.png` });
  // The label copied to another place names the same picture again: one step, after which typing goes on.
  const first = both.indexOf('[Image 2'); await select(first, first + '[Image 2: Limits]'.length); await message.press('Control+c'); await select(4); await message.press('Control+v'); const named = both.replace('The gap', 'The [Image 2: Limits]gap'); await text(named);
  await page.keyboard.type('!'); await text(named.replace('Limits]gap', 'Limits]!gap')); await page.keyboard.press('Control+z'); await text(named); await page.keyboard.press('Control+z'); await text(both); await page.keyboard.press('Control+y'); await text(named); await page.keyboard.press('Control+z'); await text(both);
  assert.equal(await chips.count(), 2);

  // Whatever stands around them, the labels are drawn where the text has them, inside the box, and the text comes back letter by letter.
  const client = await page.context().newCDPSession(page), long = `${both}\n\n- [ ] a \`code\` __mark__ ~~gone~~\n\tTab  and  spaces   ${'averylongwordwithoutanybreak'.repeat(6)}\n# Title [Image 1: close button]\n${'More words that wrap at the edge of the box, [Image 2: Limits] and on. '.repeat(9)}\n`;
  await message.fill(long); await page.waitForFunction(() => document.querySelectorAll('.picture-mark').length === 12); await text(long);
  for (const [scale, size, width] of [[1, 14, 760], [1.25, 14, 760], [1.5, 13, 420], [0.8, 17, 760], [2, 11, 300], [1.1, 16, 1000]]) {
    await client.send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: scale, mobile: false });
    await page.evaluate(size => document.documentElement.style.setProperty('--font-size-prompt', `${size}px`), size);
    // The page follows a new width over several frames.
    await message.evaluate(async element => { let last = '', calm = 0; for (let i = 0; i < 120 && calm < 8; i++) { await new Promise(requestAnimationFrame); const box = element.getBoundingClientRect(), now = [box.x, box.y, box.width, box.height].join(); calm = now === last ? calm + 1 : 0; last = now; } });
    const off = await message.evaluate(field => {
      const box = field.getBoundingClientRect(), inner = box.left + field.clientWidth, wrong = [];
      for (const label of field.querySelectorAll('.picture-mark')) {
        // One with words of the user's own runs on over lines, as the text around it.
        const parts = label.matches('.words-label') ? [...label.getClientRects()] : [label.getBoundingClientRect()], left = Math.min(...parts.map(({ left }) => left)), right = Math.max(...parts.map(({ right }) => right)), height = Math.max(...parts.map(({ height }) => height)), chip = label.closest('.message-chip'), line = parseFloat(getComputedStyle(field).lineHeight);
        // The letters on both sides stay clear of it.
        const beside = (from, end) => { const range = document.createRange(), text = from; if (text?.nodeType !== Node.TEXT_NODE || !text.length) return null; range.setStart(text, end ? text.length - 1 : 0); range.setEnd(text, end ? text.length : 1); return range.getBoundingClientRect(); };
        const before = beside(chip.previousSibling, true), after = beside(chip.nextSibling, false), over = other => other && other.width && parts.some(own => Math.min(own.right, other.right) - Math.max(own.left, other.left) > 1 && Math.min(own.bottom, other.bottom) - Math.max(own.top, other.top) > 4);
        if (left < box.left - 1 || right > inner + 1 || height > 1.6 * line || over(before) || over(after)) wrong.push([label.textContent, left, right, height, line]);
      }
      return { wrong, wide: field.scrollWidth - field.clientWidth };
    });
    assert.deepEqual(off, { wrong: [], wide: 0 }, `labels at zoom ${scale}, size ${size}, width ${width}`);
  }
  await client.send('Emulation.clearDeviceMetricsOverride'); await page.setViewportSize({ width: 760, height: 760 });
  await page.evaluate(() => { document.documentElement.style.removeProperty('--font-size-prompt'); });

  // The window: words as one undo step, another picture with the same label, and a picture pasted over the marked label.
  await message.fill(both); await press(0);
  assert.equal(await panel.getByRole('textbox', { name: 'Description' }).inputValue(), 'close button');
  assert.match(await panel.getByRole('button', { name: 'Replace picture…' }).getAttribute('title'), /paste another picture over it; the words stay/);
  const place = await panel.boundingBox(); assert.ok(place.x >= 0 && place.y >= 0 && place.x + place.width <= 760 && place.y + place.height <= 760);
  if (evidence) await page.screenshot({ path: `${evidence}/composer-label-window.png` });
  const words = panel.getByRole('textbox', { name: 'Description' }); await words.fill(''); await page.keyboard.type('foo[1]\\bar'); assert.equal(await words.inputValue(), 'foo[1]\\bar', 'The field keeps what was typed');
  assert.match(await panel.getByRole('alert').textContent(), /brackets, backslashes/); assert.equal(await panel.getByRole('button', { name: 'Save' }).isDisabled(), true); await page.keyboard.press('Enter'); assert.equal(await panel.count(), 1); await text(both); await words.press('Control+a');
  await page.keyboard.type('X of the tab'); await page.keyboard.press('Enter'); const renamed = both.replace('close button', 'X of the tab'); await text(renamed); assert.equal(await panel.count(), 0); const strip = () => chips.locator('.attachment-name').allTextContents();
  assert.deepEqual(await strip(), ['X of the tab', 'Limits']); await message.press('Control+z'); await text(both); assert.deepEqual(await strip(), ['close button', 'Limits'], 'What it shows follows the label'); await message.press('Control+y'); await text(renamed); await message.press('Control+z'); await text(both);
  await page.evaluate(() => { window.__pick = { ...window.__pick, key: 'picked-new', name: 'other.png', attachment: { ...window.__pick.attachment, id: 'pending-other', name: 'other.png' } }; });
  await press(1); await panel.getByRole('button', { name: 'Replace picture…' }).click(); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'releaseAttachment' && params.attachmentId === 'pending-limits'));
  assert.equal(await panel.getByRole('textbox', { name: 'Description' }).inputValue(), 'Limits'); await page.keyboard.press('Escape'); await text(both); assert.equal(await chips.count(), 2);
  assert.equal(await page.evaluate(() => window.__requests.findLast(({ method }) => method === 'pickAttachments').params.picture), true);
  const marked = both.indexOf('[Image 1'); await select(marked, both.indexOf(']') + 1); await bring('paste', 'image.png');
  const over = both.replace('Image 1', 'Image 3'); await text(over); await page.waitForFunction(() => document.querySelectorAll('.composer-attachment').length === 2);
  await message.press('Control+z'); await text(both); assert.deepEqual(await strip(), ['close button', 'Limits'], 'The old picture is back with its label'); await message.press('Control+y'); await text(over); assert.equal(await chips.count(), 2);
  // Remove in its window, with the focus there, is one step of the field's own undo, with the typing before it.
  await message.fill(''); await message.focus(); await message.pressSequentially('Keep these words.'); await select(5, 10); await bring('paste', 'image.png'); const kept = /^Keep \[Image \d+: these\] words\.$/;
  await page.waitForFunction(() => document.querySelectorAll('.picture-mark').length === 1); const labelled = await value(); assert.match(labelled, kept); await page.waitForFunction(() => ![...document.querySelectorAll('.attachment-state')].some(state => state.textContent === 'Uploading…'));
  await press(0); await panel.getByRole('button', { name: 'Remove', exact: true }).click(); await text('Keep these words.'); await message.press('Control+z'); await text(labelled); await message.press('Control+z'); await text('Keep these words.');
  await message.press('Control+z'); assert.ok((await value()).length < 17, 'and further back into the typing'); await message.press('Control+y'); await message.press('Control+y'); await text(labelled); await message.press('Control+y'); await text('Keep these words.');
  await message.fill(over); await page.waitForFunction(() => document.querySelectorAll('.picture-mark').length === 2);
  // Backspace behind it takes the whole label, and the picture with it, as one step.
  await select(over.indexOf('close button]') + 13); await message.press('Backspace'); await page.waitForFunction(() => document.querySelectorAll('.picture-mark').length === 1); await text(over.replace('[Image 3: close button]', ''));
  await message.press('Control+z'); await text(over); await page.waitForFunction(() => document.querySelectorAll('.picture-mark').length === 2);
  // Remove takes the picture; the user's words stay as text.
  await press(1); await panel.getByRole('button', { name: 'Remove' }).click(); await text(over.replace('[Image 2: Limits]', 'Limits')); assert.equal(await chips.count(), 1);
  await page.getByRole('button', { name: 'Send message', exact: true }).click(); await page.waitForFunction(() => document.querySelector('[aria-label="Message"]').value === '');
  const sent = await page.evaluate(() => window.__requests.findLast(({ method }) => method === 'sendMessage').params);
  assert.match(sent.text, /^The gap next to the !\[close button\]\(t3-context:\/\/v1\/image\/image_1_[a-z0-9-]+\) looks odd\. \*\*Same\*\* in Limits\.$/); assert.equal(sent.attachmentIds.length, 1); assert.equal(sent.attachmentReferences.length, 1);

  // Sent, queued and in the overview the words stand, never the link.
  await page.evaluate(({ text, id }) => {
    const user = window.__fixtures.user, file = (id, name) => ({ type: 'image', id, name, mimeType: 'image/png', sizeBytes: 67 });
    const source = `${text} And ![limits.png](t3-context://v1/image/image_2_b).`, records = [{ version: 1, kind: 'image', contextId: id, attachmentId: 'a', label: 'close button', name: 'image.png', mimeType: 'image/png', sizeBytes: 67 }, { version: 1, kind: 'image', contextId: 'image_2_b', attachmentId: 'b', label: 'limits.png', name: 'limits.png', mimeType: 'image/png', sizeBytes: 67 }];
    window.__replace({ transcript: [{ ...user, item: { ...user.item, text: source, attachments: [file('a', 'image.png'), file('b', 'limits.png')], context: { version: 1, records } } }],
      queue: { entries: [{ runId: 'q', text: source, attachmentNames: ['image.png'] }], canReorder: true, canSendNow: true, canSteer: false } });
  }, { text: sent.text, id: sent.attachmentReferences[0].contextId });
  const inline = page.locator('.user-message .inline-attachment'); await inline.first().waitFor();
  assert.deepEqual(await inline.allTextContents(), ['1close button', '2limits.png']); assert.equal(await page.locator('.user-message .attachment-thumbnail').first().getAttribute('title'), 'image.png');
  assert.deepEqual(await page.locator('.attachment-thumbnail .picture-number').allTextContents(), ['1', '2']); assert.equal(await page.locator('.attachment-thumbnail > span:last-child').first().textContent(), 'close button');
  const queued = page.locator('.queued-preview'); assert.match(await queued.textContent(), /the \[Image 1: close button\] looks odd/); assert.ok(!(await queued.getAttribute('title')).includes('t3-context'));
  if (evidence) await page.screenshot({ path: `${evidence}/sent-labels.png` });
  // A reply to one's own message, from the server that tells the agent whose message it is.
  const toOwn = page.getByRole('button', { name: 'Reply to this message' }), ofServer = conversationServerVersion => page.evaluate(conversationServerVersion => window.__replace({ conversationServerVersion }), conversationServerVersion);
  await ofServer('0.1.18-rev.2'); await page.waitForTimeout(150); assert.equal(await toOwn.count(), 0); await ofServer('0.1.18-rev.3'); await message.fill(''); await message.click(); await message.pressSequentially('Mind this.'); await toOwn.click();
  await page.locator('.reply-chip').getByText('Replying to you:').waitFor(); assert.match(await value(), /^\[The gap next to the close button looks odd[^\]]*\]\(t3-context:\/\/v1\/response\/[^)]+\) Mind this\.$/);
  if (evidence) await page.screenshot({ path: `${evidence}/reply-to-own.png` });
  await message.press('Control+z'); await text('Mind this.'); await message.fill(''); await page.evaluate(version => window.__replace({ conversationServerVersion: version }), original.conversationServerVersion);
  await page.getByRole('button', { name: 'Edit queued message' }).click(); const edit = page.getByRole('textbox', { name: 'Edit queued message' });
  assert.ok(!(await edit.inputValue()).includes('t3-context')); await edit.press('Control+Home'); await edit.pressSequentially('First: '); await page.getByRole('button', { name: 'Save queued message' }).click();
  await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'queueAction' && params.action === 'edit' && params.text.startsWith('First: The gap next to the ![close button](t3-context://v1/image/image_1_')));
  assert.ok(!(await page.locator('body').innerText()).includes('t3-context'));
  // A message that was taken back comes without a link: words for a picture that is gone, the label for one that is there.
  const back = attachments => page.evaluate(attachments => { const key = window.__state.activeThreadId ?? 'new'; window.postMessage({ event: 'initializeDraft', data: { draftKey: key, draft: { text: 'Look at ![the button](t3-context://v1/image/image_1_old) again, [doc](t3-context://v1/file/file_x).', contexts: [], ...(attachments ? { attachments } : {}) } } }); }, attachments);
  await back(); await text('Look at the button again, [doc](t3-context://v1/file/file_x).');
  await back([{ key: 'old', contextId: 'image_1_old', name: 'image.png', mimeType: 'image/png', sizeBytes: 67 }]); await text('Look at [Image 1: the button] again, [doc](t3-context://v1/file/file_x).'); await page.waitForFunction(() => document.querySelectorAll('.picture-mark').length === 1);
  await back(); await message.fill('');
  await page.evaluate(original => { delete window.__pick; window.__replace({ ...original, queue: original.queue, fork: original.fork }); }, original); await page.setViewportSize(viewport);
  console.log('PASS: picture labels: marked words from a drop, the paperclip and a paste; in place at six zooms and sizes; the small window; undo, replace, remove, Backspace and a copied label; sent, queued and edited messages without links.');
}
