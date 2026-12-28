import assert from 'node:assert/strict';
import { openPicture } from './messageBox.mjs';
import { THEMES } from './verify-fork-drafts.mjs';

/** A picture of the message: its × is one undo step, a right-click names it again, describes, replaces or copies it, `@1` names it, and it can be described while it is still prepared. */
export async function verifyPictureMenu(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), body = await page.evaluate(() => [document.body.className, document.documentElement.style.cssText]), message = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize({ width: 760, height: 620 });
  await page.evaluate(() => { window.__requests = []; window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, tasks: undefined, drafts: undefined, describePictures: false, pending: { approvals: [], userInputs: [], secrets: [] } }); });
  /** Numbers are never given out again, so `#` stands for one. */
  const text = async (wanted, what) => { await page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value.replace(/\[Image \d+/g, '[Image #') === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted, what ?? "The text")); };
  const loose = page.locator('.composer-chips .composer-attachment'), marks = page.locator('.message-text .picture-mark'), panel = page.getByRole('dialog', { name: 'Picture description', exact: true }), menu = page.locator('.thread-actions-popup'), item = name => menu.getByRole('menuitem', { name, exact: true }), undo = 'Control+z', redo = 'Control+y';
  const count = async (locator, wanted, what) => { for (let i = 0; i < 80 && await locator.count() !== wanted; i++) await page.waitForTimeout(25); assert.equal(await locator.count(), wanted, `${what ?? "Count"}: ${await message.inputValue()}`); };
  const paste = name => message.evaluate(async (element, name) => {
    const canvas = document.createElement('canvas'); canvas.width = 24; canvas.height = 16; const draw = canvas.getContext('2d'); draw.fillStyle = '#3c6e9f'; draw.fillRect(3, 3, 12, 8); const data = new DataTransfer(); data.items.add(new File([await new Promise(done => canvas.toBlob(done))], name, { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, name);
  const ready = () => page.waitForFunction(() => document.querySelector('.composer-attachment') && !document.querySelector('.attachment-state')), select = (start, end) => message.evaluate((field, [start, end]) => { field.focus(); field.setSelectionRange(start, end); }, [start, end]);

  // Remove takes the label and the picture; one undo gives back both, and a redo takes both.
  await message.fill(''); await message.focus(); await page.keyboard.type('See '); await paste('plan.png'); await text('See [Image #: plan.png]'); await ready();
  await openPicture(marks); await panel.getByRole('button', { name: 'Remove', exact: true }).click(); await text('See '); await count(marks, 0); await count(loose, 0, 'The picture left with its label');
  assert.equal((await page.evaluate(() => window.__requests.filter(({ method }) => method === 'releaseAttachment'))).length, 0, 'Its upload waits for the undo');
  await page.keyboard.press(undo); await text('See [Image #: plan.png]', 'Both are back'); await count(marks, 1); await page.keyboard.press(redo); await text('See '); await count(marks, 0); await count(loose, 0); await page.keyboard.press(undo); await count(marks, 1);
  // React puts new props on what it draws again, and a key press leaves the label as it is.
  const drawn = () => marks.evaluate(label => { const props = label[Object.keys(label).find(key => key.startsWith('__reactProps'))], same = window.__labelProps === props; window.__labelProps = props; return same; });
  await page.waitForTimeout(100); await drawn(); await message.press('Control+End'); await page.keyboard.type(' x'); await text('See [Image #: plan.png] x'); assert.equal(await drawn(), true, 'A key press must not draw the labels again'); await page.keyboard.press(undo); await page.keyboard.press(undo); await text('See [Image #: plan.png]');

  const themed = async file => { for (const [name, [kind, colors]] of Object.entries(THEMES)) {
    await page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, [kind, colors]); await page.screenshot({ path: `${evidence}/${file}-${name}.png` });
  } };
  // The menu on its label: here once more, or for marked words; then its description, another file, and the clipboard.
  await marks.click({ button: 'right' }); await menu.waitFor(); assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Name it here in the text', 'Edit description…', 'Replace picture…', 'Copy picture']); assert.equal(await panel.count(), 0);
  if (evidence) for (const [name, [kind, colors]] of Object.entries(THEMES)) {
    await page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, [kind, colors]); await page.screenshot({ path: `${evidence}/picture-menu-${name}.png` });
  }
  await page.keyboard.press('Escape'); await count(menu, 0); await message.focus(); await page.keyboard.press('Control+End'); await page.keyboard.type(' and the button');
  await marks.click({ button: 'right' }); await item('Name it here in the text').click(); await text('See [Image #: plan.png] and the button [Image #: plan.png]'); await count(marks, 2); await page.keyboard.type('.'); await text('See [Image #: plan.png] and the button [Image #: plan.png].', 'The cursor is behind it');
  await page.keyboard.press(undo); await page.keyboard.press(undo); await text('See [Image #: plan.png] and the button'); await count(marks, 1);
  const whole = await message.inputValue(), at = whole.indexOf('the button'); await select(at, at + 10); await marks.click({ button: 'right' }); await item('Name it here in the text').click(); await text('See [Image #: plan.png] and [Image #: the button]', 'Marked words become the description'); await page.keyboard.press(undo); await text('See [Image #: plan.png] and the button');
  await page.evaluate(() => { window.__copied = []; window.__clipboard = navigator.clipboard.write; navigator.clipboard.write = async items => { window.__copied.push(...items.flatMap(({ types }) => types)); }; }); await marks.click({ button: 'right' }); await item('Copy picture').click(); await page.waitForFunction(() => window.__copied.includes('image/png')); await page.evaluate(() => { navigator.clipboard.write = window.__clipboard; });
  await marks.click({ button: 'right' }); await item('Edit description…').click(); await panel.waitFor(); const long = `${'long words '.repeat(40)}end`, field = panel.getByRole('textbox'); await field.fill(long); await field.press('Enter'); await text(`See [Image #: ${long}] and the button`, 'A long description stays whole');
  // The most it takes is 4,000, which it counts from 80 % on; a paste keeps what fits. Saved, the cursor stands behind the picture, also with the words as they were.
  const save = panel.getByRole('button', { name: 'Save', exact: true }), counted = panel.locator('.image-caption-count'), full = 'word '.repeat(800).slice(0, 3999) + 'e';
  await openPicture(marks); await panel.waitFor(); assert.equal(await field.inputValue(), long); await field.fill('x'.repeat(3199)); assert.equal(await counted.count(), 0); await field.press('End'); await page.keyboard.type('y'); assert.equal(await counted.textContent(), '3,200 / 4,000');
  await field.fill('x'.repeat(3600)); assert.equal(await counted.getAttribute('data-level'), 'near'); await field.press('Control+a'); await page.keyboard.insertText(`${full} and more`); assert.equal(await field.inputValue(), full); assert.equal(await counted.textContent(), '4,000 / 4,000'); assert.equal(await counted.getAttribute('data-level'), 'full');
  if (evidence) await themed('picture-words-full'); await save.click(); await text(`See [Image #: ${full}] and the button`); await page.keyboard.type('!'); await text(`See [Image #: ${full}]! and the button`, 'In front of the space, as a word comes next'); await page.keyboard.press(undo); await page.keyboard.press(undo); await text(`See [Image #: ${long}] and the button`);
  await message.focus(); await page.keyboard.press('Control+End'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('Then '); await paste('last.png'); await count(marks, 2); await ready(); await page.keyboard.type(' '); await page.keyboard.press('Control+Home'); await openPicture(marks.nth(1)); await panel.waitFor(); await save.click(); await page.keyboard.type('now');
  await text(`See [Image #: ${long}] and the button\nThen [Image #: last.png] now`, 'Behind the space that ends the line'); for (let i = 0; i < 40 && await message.inputValue().then(value => value.includes('\n')); i++) await page.keyboard.press(undo); await text(`See [Image #: ${long}] and the button`); await count(marks, 1);

  await page.evaluate(() => { window.__mentionAnswers = ({ method, params }) => method === 'composerSuggestions' ? params.kind === 'path' ? [{ id: 'file:2.md', kind: 'file', label: '2.md', value: '2.md', description: 'notes' }] : [] : undefined; });
  // `@` and its number, first in the list; what was typed for it makes room.
  await message.focus(); await page.keyboard.press('Control+End'); await paste('second.png'); await count(marks, 2); await ready(); const number = await marks.nth(1).locator('.picture-number').textContent(); await page.keyboard.type(` like @${number}`);
  const first = page.getByRole('option').first(); await first.waitFor(); await page.waitForFunction(number => document.querySelector('[role=option] .suggestion-label')?.textContent === `Picture ${number}`, number); assert.equal(await first.locator('.suggestion-description').textContent(), 'second.png'); assert.equal(await first.locator('img').count(), 1);
  if (evidence) for (const [name, [kind, colors]] of Object.entries(THEMES)) {
    await page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, [kind, colors]); await page.screenshot({ path: `${evidence}/picture-mention-${name}.png` });
  }
  await page.keyboard.press('Enter'); await count(marks, 3); await text(`See [Image #: ${long}] and the button[Image #: second.png] like [Image #: second.png] `); await page.keyboard.press(undo); await page.waitForFunction(number => document.querySelector('[aria-label="Message"]').value.endsWith(` like @${number}`), number, { timeout: 4000 }); await page.keyboard.press('Escape');

  // Above the text: a picture without a label. The cursor stays in the text, so undo works right after its ×.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 24; canvas.height = 16; const previewUrl = canvas.toDataURL('image/png');
    window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft: { text: 'ok', contexts: [], attachments: [{ key: 'loose', name: 'loose.png', mimeType: 'image/png', sizeBytes: 70, previewUrl, environmentId: 'fixture', attachment: { type: 'image', id: 'up-loose', name: 'loose.png', mimeType: 'image/png', sizeBytes: 70 } }] } } }, '*');
  });
  await text('ok'); await count(loose, 1); await message.focus(); await page.keyboard.press('Control+End'); await loose.getByRole('button', { name: 'Remove loose.png' }).click(); await count(loose, 0); await page.keyboard.press(undo); await count(loose, 1, 'Back at once'); await text('ok'); await page.keyboard.press(redo); await count(loose, 0); await page.keyboard.press(undo); await count(loose, 1);
  await loose.click({ button: 'right' }); await menu.waitFor(); assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Name it here in the text', 'Edit description…', 'Copy picture'], 'Nothing in the text to replace'); await item('Edit description…').click(); await panel.waitFor(); await panel.getByRole('textbox').fill('The plan'); await page.keyboard.press('Enter'); await text('ok [Image #: The plan]'); await count(loose, 0);

  // Many of them: in the order of their numbers, a file last, in full rows; from the third row on they scroll.
  await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 24; canvas.height = 16; canvas.getContext('2d').fillRect(3, 3, 12, 8); const previewUrl = canvas.toDataURL('image/png');
    const file = (number, type = 'image') => ({ key: `many${number}`, name: number ? `shot ${number}.png` : 'notes.pdf', mimeType: number ? 'image/png' : 'application/pdf', sizeBytes: 70, ...(number ? { number, contextId: `image_${number}_a`, previewUrl } : {}), environmentId: 'fixture', attachment: { type, id: `up-many${number}`, name: 'a.png', mimeType: 'image/png', sizeBytes: 70 } });
    window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft: { text: 'many', contexts: [], attachments: [file(0, 'file'), ...Array.from({ length: 30 }, (_, at) => file(1 + (at * 7) % 30))] } } }, '*');
  });
  await text('many'); await count(loose, 31); assert.deepEqual(await loose.locator('.picture-number').allTextContents(), Array.from({ length: 30 }, (_, at) => String(at + 1))); assert.equal(await loose.last().locator('.attachment-name').textContent(), 'notes.pdf');
  const rows = await page.locator('.composer-chips').evaluate(node => { const { bottom } = node.getBoundingClientRect(), tops = [...new Set([...node.children].map(chip => chip.offsetTop))]; return { rows: tops.length, whole: [...node.children].filter(chip => chip.getBoundingClientRect().bottom <= bottom).map(chip => chip.offsetTop).filter((top, at, all) => all.indexOf(top) === at).length, scrolls: node.scrollHeight > node.clientHeight }; });
  assert.ok(rows.rows > 3 && rows.whole === 2 && rows.scrolls, JSON.stringify(rows)); if (evidence) await themed('picture-rows');

  // From the file dialog: in the message at once, and described while it is prepared and uploaded.
  await message.fill(''); await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 24; canvas.height = 16; const base64 = canvas.toDataURL('image/png').split(',')[1];
    window.__mentionAnswers = ({ method, params }) => method === 'pickAttachments' ? { attachments: [{ name: 'chosen.png', base64 }], errors: [] } : method === 'uploadAttachment' ? new Promise(done => { window.__uploaded = () => done({ key: params.slotKey, name: params.name, mimeType: params.mimeType, sizeBytes: 90, environmentId: 'fixture', attachment: { type: 'image', id: 'up-chosen', name: params.name, mimeType: params.mimeType, sizeBytes: 90 } }); }) : undefined;
  });
  await page.getByRole('button', { name: 'Attach files', exact: true }).click(); await text('[Image #: chosen.png]'); await marks.locator('.attachment-state').waitFor(); await openPicture(marks); await panel.waitFor(); await panel.getByRole('textbox').fill('Before it'); await page.waitForFunction(() => window.__uploaded); await page.evaluate(() => window.__uploaded()); await ready(); assert.equal(await panel.getByRole('textbox').inputValue(), 'Before it', 'What is written stays when the picture is ready'); await page.keyboard.press('Enter'); await text('[Image #: Before it]'); await count(marks, 1);

  await message.fill(''); await page.evaluate(([original, [name, css]]) => { delete window.__mentionAnswers; delete window.__uploaded; document.body.className = name; document.documentElement.style.cssText = css; window.__replace({ fork: undefined, describePictures: undefined, drafts: undefined, ...original }); }, [original, body]); await page.setViewportSize(viewport);
  console.log('PASS: a removed picture comes back with one undo, its menu names, describes, replaces and copies it, @ and its number names it again, and one can be described while it is prepared.');
}
