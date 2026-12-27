import assert from 'node:assert/strict';

/** T3 Code's own test photo, 642 bytes. */
export const HEIC = 'AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABwm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlmAAAAABppcmVmAAAAAAAAAA5jZHNjAAIAAQABAAAA5WlwcnAAAADEaXBjbwAAABNjb2xybmNseAACAAIABoAAAAAMY2xsaQDLAEAAAAAUaXNwZQAAAAAAAACAAAAAgAAAAAlpcm90AAAAABBwaXhpAAAAAAMICAgAAABwaHZjQwEDcAAAALAAAAAAAB7wAPz9+PgAAAsDoAABABdAAQwB//8DcAAAAwCwAAADAAADAB5wJKEAAQAiQgEBA3AAAAMAsAAAAwAAAwAeoBQgIHCPiHuRZVNwICBgCKIAAQAJRAHAYXLIRFNkAAAAGWlwbWEAAAAAAAAAAQABBoECAwWGhAAAACxpbG9jAAAAAEQAAAIAAQAAAAEAAAJEAAAAPgACAAAAAQAAAfYAAABOAAAAAW1kYXQAAAAAAAAAnAAAAAZFeGlmAABNTQAqAAAACAABh2kABAAAAAEAAAAaAAAAAAADoAEAAwAAAAEAAQAAoAIABAAAAAEAAACAoAMABAAAAAEAAACAAAAAAAAAADooAa+QvTmgRoF8//My+v+NT//49EPsW/Z5rGia0u//RUDf5bPQPm3F/Oc2s/QisWIkd3kUCq9et5yP';
/** Large pictures are made smaller before they are uploaded, and a HEIC photo becomes a JPEG; its decoder is loaded only then. */
export async function verifyForkShrink(page) {
  const original = await page.evaluate(() => window.__state), message = page.getByRole('textbox', { name: 'Message', exact: true }), decoders = [];
  const watch = request => { if (request.url().endsWith('/heic.js')) decoders.push(request.url()); }; page.on('request', watch);
  const uploads = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'uploadAttachment').length);
  const sent = async before => {
    await page.waitForFunction(count => window.__requests.filter(({ method }) => method === 'uploadAttachment').length > count, before);
    return page.evaluate(async () => {
      const { name, mimeType, base64 } = window.__requests.findLast(({ method }) => method === 'uploadAttachment').params, bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), letter => letter.charCodeAt(0))], { type: mimeType }));
      return { name, mimeType, width: bitmap.width, height: bitmap.height };
    });
  };
  const paste = (name, type, make) => page.evaluate(async ([name, type, make]) => {
    let bytes;
    if (make.width) { const canvas = new OffscreenCanvas(make.width, make.height); canvas.getContext('2d').fillRect(0, 0, 9, 9); bytes = await (await canvas.convertToBlob({ type })).arrayBuffer(); } else bytes = Uint8Array.from(atob(make.base64), letter => letter.charCodeAt(0));
    const data = new DataTransfer(); data.items.add(new File([bytes], name, { type }));
    document.querySelector('[aria-label="Message"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, [name, type, make]);
  await page.evaluate(() => window.__replace({ queue: undefined, resizePictures: true, pending: { approvals: [], userInputs: [], secrets: [] } }));
  await message.fill('Look: '); let before = await uploads();
  await paste('wide.png', 'image/png', { width: 3000, height: 1500 }); assert.deepEqual(await sent(before), { name: 'wide.png', mimeType: 'image/png', width: 2000, height: 1000 });
  before = await uploads(); await paste('small.jpg', 'image/jpeg', { width: 300, height: 200 }); assert.deepEqual(await sent(before), { name: 'small.jpg', mimeType: 'image/jpeg', width: 300, height: 200 });
  assert.equal(decoders.length, 0, 'No other picture needs the decoder');
  // A photo of a phone, whose kind some systems do not name.
  before = await uploads(); await paste('photo.heic', '', { base64: HEIC }); const photo = await sent(before); assert.equal(photo.name, 'photo.jpg'); assert.equal(photo.mimeType, 'image/jpeg'); assert.ok(photo.width > 0); assert.equal(decoders.length, 1);
  await message.locator('.picture-mark').nth(2).waitFor(); assert.match(await message.inputValue(), /^Look: \[Image \d+: wide\.png\]\[Image \d+: small\.jpg\]\[Image \d+: photo\.jpg\]$/);
  // The paste is one step for undo, also after the picture became another file.
  await message.press('Control+z'); await page.waitForFunction(() => document.querySelectorAll('.message-text .picture-mark').length === 2); await message.press('Control+y'); await page.waitForFunction(() => document.querySelectorAll('.message-text .picture-mark').length === 3);
  before = await uploads(); await paste('broken.png', 'image/png', { base64: btoa('no picture') });
  await page.waitForFunction(() => /'broken\.png' could not be read as an image\./.test(document.querySelector('.message-text .attachment-failed')?.title ?? '')); assert.equal(await uploads(), before);
  await page.evaluate(() => window.__replace({ resizePictures: false })); await message.fill('');
  await paste('wide.png', 'image/png', { width: 3000, height: 1500 }); assert.equal((await sent(before)).width, 3000, 'The setting keeps the size');
  // Chosen in the dialog: the extension gives the picture to the page, which makes it smaller and uploads it.
  await message.fill(''); await page.evaluate(async base64 => { window.__pick = { name: 'picked.heic', base64 }; }, HEIC); before = await uploads();
  await page.getByRole('button', { name: /^Attach/ }).first().click(); assert.equal((await sent(before)).name, 'picked.jpg'); await message.locator('.picture-mark').waitFor();
  await message.fill(''); page.off('request', watch); await page.evaluate(state => { delete window.__pick; window.__replace({ ...state, resizePictures: undefined }); }, original);
  console.log('PASS: a large picture is 2000 pixels long when it is sent, unless the setting keeps it; a HEIC photo, pasted or chosen, becomes a JPEG and alone loads the decoder; a file that is no picture says so.');
}
