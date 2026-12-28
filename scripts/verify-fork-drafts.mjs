import assert from 'node:assert/strict';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** What a real VS Code gives in a light, a dark and a gray theme, for the pictures. */
export const THEMES = {
  light: ['vscode-light', { foreground: '#3b3b3b', descriptionForeground: '#616161', 'editor-foreground': '#3b3b3b', 'editor-background': '#ffffff', 'editorWidget-background': '#f8f8f8', 'sideBar-background': '#f8f8f8', 'sideBarTitle-background': '#f8f8f8', 'sideBarTitle-foreground': '#3b3b3b', 'input-background': '#ffffff', 'input-foreground': '#3b3b3b', 'input-border': '#cecece', 'widget-border': '#e5e5e5', 'tab-activeBackground': '#ffffff', 'tab-activeForeground': '#3b3b3b', 'panel-border': '#e5e5e5', 'list-activeSelectionBackground': '#e8e8e8', 'list-inactiveSelectionBackground': '#e4e6f1', 'list-hoverBackground': '#f2f2f2', 'tab-activeBorderTop': '#005fb8' }],
  dark: ['vscode-dark', { foreground: '#cccccc', descriptionForeground: '#9d9d9d', 'editor-foreground': '#cccccc', 'editor-background': '#1f1f1f', 'editorWidget-background': '#202020', 'sideBar-background': '#181818', 'sideBarTitle-background': '#181818', 'sideBarTitle-foreground': '#cccccc', 'input-background': '#313131', 'input-foreground': '#cccccc', 'input-border': '#3c3c3c', 'widget-border': '#313131', 'tab-activeBackground': '#1f1f1f', 'tab-activeForeground': '#ffffff', 'panel-border': '#2b2b2b', 'list-activeSelectionBackground': '#04395e', 'list-inactiveSelectionBackground': '#37373d', 'list-hoverBackground': '#2a2d2e', 'tab-activeBorderTop': '#0078d4' }],
  gray: ['vscode-light', { foreground: '#202020', descriptionForeground: '#505050', 'editor-foreground': '#202020', 'editor-background': '#f0f0f0', 'editorWidget-background': '#e6e6e6', 'sideBar-background': '#dbdbdb', 'sideBarTitle-background': '#cfcfcf', 'sideBarTitle-foreground': '#202020', 'input-background': '#fafafa', 'input-foreground': '#202020', 'input-border': '#a8a8a8', 'widget-border': '#b4b4b4', 'tab-activeBackground': '#f0f0f0', 'tab-activeForeground': '#202020', 'panel-border': '#b4b4b4', 'list-activeSelectionBackground': '#c4cfda', 'list-inactiveSelectionBackground': '#cbcbcb', 'list-hoverBackground': '#d2d2d2', 'tab-activeBorderTop': '#3c6e9f' }],
};
/** A message is kept on the session or given a time beside Send, waits in a list above the box, and comes back whole to be edited, as one undo step. */
export async function verifyForkDrafts(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), body = await page.evaluate(() => [document.body.className, document.documentElement.style.cssText]), message = page.getByRole('textbox', { name: 'Message', exact: true });
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted));
  const calls = method => page.evaluate(method => window.__requests.filter(request => request.method === method).map(({ params }) => params), method);
  const last = async (method, count) => { await page.waitForFunction(([method, count]) => window.__requests.filter(request => request.method === method).length >= count, [method, count], { timeout: 4000 }); return (await calls(method)).at(-1); };
  const arrow = page.getByRole('button', { name: 'More ways to send' }), item = name => page.getByRole('menuitem', { name }), dialog = page.getByRole('dialog', { name: 'Send at' }), field = dialog.getByRole('textbox');
  const row = (id, preview, more = {}) => ({ id, preview, fileCount: 0, sendAt: null, isSending: false, error: null, revision: 1, createdAt: '2026-12-27T00:00:00Z', ...more });
  const show = drafts => page.evaluate(drafts => window.__replace({ drafts }), drafts);
  await page.setViewportSize({ width: 760, height: 620 });
  await page.evaluate(() => { window.__requests = []; window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, tasks: undefined, drafts: undefined, timeFormat: '24-hour', pending: { approvals: [], userInputs: [], secrets: [] } }); });
  // A server without drafts shows nothing of them.
  await message.fill('Look at **this**'); assert.equal(await arrow.count(), 0); assert.equal(await page.locator('.drafts-section').count(), 0);
  await show([]); await arrow.waitFor(); await message.fill(''); assert.equal(await arrow.isDisabled(), true, 'There is nothing to keep');
  await message.fill('Look at **this**'); await arrow.click(); assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Send', 'Send and close the tabAlt+Enter', 'Save as draft', 'Send at a time…']);
  await item('Save as draft').click(); const saved = await last('saveSessionDraft', 1); assert.equal(saved.text, 'Look at **this**'); assert.equal(saved.sendAt, null); assert.match(saved.draftId, /^[a-z0-9-]{1,64}$/); await text('');
  assert.equal((await calls('sendMessage')).length, 0); assert.equal(await message.evaluate(field => document.activeElement === field), true, 'The box keeps the focus');
  // Send and close: the tab closes once the message is out, and only then; from the menu, or with Alt+Enter away from a reference.
  const closes = () => calls('closeChatTab').then(all => all.length), held = async error => { await page.waitForFunction(() => window.__heldSends?.length); await page.evaluate(error => window.__heldSends.shift()(error), error); };
  await page.evaluate(() => { window.__heldSends = []; }); await message.fill('Go on without me'); await message.press('Alt+Enter'); await page.waitForFunction(() => window.__heldSends.length); assert.equal(await closes(), 0, 'Not before it is sent'); await held('No connection'); await page.waitForTimeout(150); assert.equal(await closes(), 0, 'A message that was not sent keeps its tab'); await text('Go on without me');
  await message.press('Alt+Enter'); await held(); await last('closeChatTab', 1); await text(''); assert.equal((await page.evaluate(() => window.__requests.filter(({ method }) => ['saveComposerDraft', 'closeChatTab'].includes(method)).slice(-2).map(({ method, params }) => params?.draft?.text ?? method))).join(), ',closeChatTab', 'The empty box is kept first');
  await message.fill('From the menu'); await arrow.click(); await item('Send and close the tab').click(); await held(); await last('closeChatTab', 2); await message.press('Alt+Enter'); await page.waitForTimeout(100); assert.equal(await page.evaluate(() => window.__heldSends.length), 0, 'Nothing to send');
  await message.fill('Look '); await message.evaluate(async element => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 9; const data = new DataTransfer(); data.items.add(new File([await new Promise(done => canvas.toBlob(done))], 'a.png', { type: 'image/png' })); element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  const words = page.getByRole('dialog', { name: 'Picture description', exact: true }); await page.locator('.picture-mark').waitFor(); await message.press('Alt+Enter'); await words.waitFor(); assert.equal(await closes(), 2, 'At a reference the key opens it'); await page.keyboard.press('Escape'); await words.waitFor({ state: 'detached' }); await message.fill('');
  // The side bar chat has no tab.
  await page.evaluate(() => { window.__surface = document.body.dataset.surface; document.body.dataset.surface = 'sidebar'; }); await message.fill('In the side bar'); await arrow.click(); assert.equal(await item('Send and close the tab').count(), 0); await page.keyboard.press('Escape'); await message.press('Alt+Enter'); await page.waitForTimeout(100); assert.equal(await page.evaluate(() => window.__heldSends.length), 0); await text('In the side bar');
  await page.evaluate(() => { document.body.dataset.surface = window.__surface; delete window.__surface; delete window.__heldSends; window.__requests = window.__requests.filter(({ method }) => !['sendMessage', 'closeChatTab'].includes(method)); }); await message.fill('');
  // A time, by hand and by one of the choices; one that has passed says so.
  await message.fill('Later'); await arrow.click(); await item('Send at a time…').click(); await dialog.waitFor(); assert.match(await field.inputValue(), /^\d{4}-\d\d-\d\d 09:00$/);
  await field.fill('2020-01-01 09:00'); await field.press('Enter'); await dialog.getByRole('alert').filter({ hasText: 'This time has passed.' }).waitFor();
  await dialog.getByRole('button', { name: /^Tomorrow/ }).click(); assert.equal(await dialog.getByRole('alert').count(), 0); await field.press('Escape'); await dialog.waitFor({ state: 'detached' }); await text('Later');
  await arrow.click(); await item('Send at a time…').click(); await field.fill('2099-01-02 09:00'); await field.press('Enter'); await dialog.waitFor({ state: 'detached' });
  assert.equal((await last('saveSessionDraft', 2)).sendAt, await page.evaluate(() => new Date(2099, 0, 2, 9).toISOString())); await text('');
  // The list: closed it says when the next one goes out, open what each holds.
  const time = await page.evaluate(() => new Date(2099, 0, 2, 9).toISOString());
  await show([row('one', 'Check the release notes'), row('two', 'Start the long run', { sendAt: time }), row('three', '', { fileCount: 2, error: 'The session was archived.' })]);
  const list = page.locator('.drafts-section'), summary = list.getByRole('button', { name: 'Expand drafts' }); await summary.waitFor(); assert.match(await summary.textContent(), /^3 draftsNot sent$/);
  await show([row('one', 'Check the release notes'), row('two', 'Start the long run', { sendAt: time })]); assert.match(await summary.textContent(), /^2 draftsNext goes out 2099-01-02 09:00$/);
  await show([row('one', 'Check the release notes'), row('two', 'Start the long run', { sendAt: time }), row('three', '', { fileCount: 2, error: 'The session was archived.' })]); await summary.click();
  assert.deepEqual(await list.locator('li').evaluateAll(rows => rows.map(row => row.textContent)), ['Check the release notes', 'Start the long run2099-01-02 09:00', '2 filesNot sent: The session was archived.']);
  await message.fill('Look at the last build too');
  if (evidence) for (const [name, [kind, colors]] of Object.entries(THEMES)) {
    await page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, [kind, colors]);
    await page.screenshot({ path: `${evidence}/drafts-list-${name}.png` });
    await arrow.click(); await page.screenshot({ path: `${evidence}/drafts-menu-${name}.png` }); await item('Send at a time…').click(); await dialog.waitFor(); await page.screenshot({ path: `${evidence}/drafts-time-${name}.png` }); await field.press('Escape'); await dialog.waitFor({ state: 'detached' });
  }
  await list.locator('li').nth(0).getByRole('button', { name: 'Send draft now' }).click(); assert.deepEqual(await last('draftAction', 1), { threadId: 'thread-one', draftId: 'one', action: 'send' });
  await list.locator('li').nth(1).getByRole('button', { name: 'Set a time for the draft' }).click(); assert.equal(await field.inputValue(), '2099-01-02 09:00'); await dialog.getByRole('button', { name: 'Remove the time' }).click(); assert.deepEqual(await last('draftAction', 2), { threadId: 'thread-one', draftId: 'two', action: 'time', sendAt: null });
  const remove = list.locator('li').nth(0).getByRole('button', { name: 'Remove draft' }); await remove.click(); assert.equal((await calls('draftAction')).length, 2, 'The first click only asks'); await remove.click(); assert.equal((await last('draftAction', 3)).action, 'remove');
  // Edit: below what is written, with its picture under a number of this message, and off the list once it is kept.
  await page.evaluate(({ PIXEL, time }) => { window.__mentionAnswers = ({ method }) => method === 'openSessionDraft' ? { revision: 4, draft: { text: 'Start [Close button](t3-context://v1/image/image_1_a) now', contexts: [], sendAt: time,
    attachments: [{ key: 'k1', contextId: 'image_1_a', name: 'shot.png', mimeType: 'image/png', sizeBytes: 70, previewUrl: PIXEL, environmentId: 'fixture', attachment: { type: 'image', id: 'up-1', name: 'shot.png', mimeType: 'image/png', sizeBytes: 70 } }] } } : undefined; }, { PIXEL, time });
  await message.fill('First this'); await list.locator('li').nth(1).getByRole('button', { name: 'Edit draft' }).click();
  await page.waitForFunction(() => /^First this\n\nStart \[Image \d+: Close button\] now$/.test(document.querySelector('[aria-label="Message"]').value), undefined, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), 'First this and the draft')); const joined = await message.inputValue();
  assert.deepEqual(await last('removeOpenedDraft', 1), { threadId: 'thread-one', draftId: 'two', revision: 4 });
  await message.press('Control+z'); await text('First this'); await message.press('Control+y'); await text(joined);
  // Its time counts again when it is saved, and is forgotten with the text.
  await arrow.click(); assert.equal(await item(/^Save as draft/).textContent(), 'Save as draft2099-01-02 09:00'); await item(/^Save as draft/).click(); const again = await last('saveSessionDraft', 3); assert.equal(again.sendAt, time); assert.deepEqual(again.attachmentIds, ['up-1']);
  await message.fill('Something else'); await arrow.click(); assert.equal(await item(/^Save as draft/).textContent(), 'Save as draft'); await page.keyboard.press('Escape');
  // The VS Code commands do the same, and say what is missing.
  const command = what => page.evaluate(what => window.postMessage({ event: 'keepMessage', data: what }, '*'), what);
  await command('time'); await dialog.waitFor(); await field.press('Escape'); await dialog.waitFor({ state: 'detached' }); await command('save'); assert.equal((await last('saveSessionDraft', 4)).text, 'Something else'); await text('');
  await command('time'); await page.getByRole('alert').filter({ hasText: 'Write the message first, then pick its time.' }).waitFor();
  await message.fill('x'); await message.fill('');
  // The side bar goes to another chat only once the draft that is on its way is in this one's box and kept.
  const slow = () => page.evaluate(time => { window.__mentionAnswers = ({ method }) => method === 'openSessionDraft' ? new Promise(done => { window.__open = () => done({ revision: 7, draft: { text: 'On its way', contexts: [], sendAt: time } }); }) : undefined; }, time);
  const start = async () => { await slow(); await list.locator('li').nth(1).getByRole('button', { name: 'Edit draft' }).click(); await page.waitForFunction(() => window.__open); await page.evaluate(() => { window.__from = window.__requests.length; }); };
  const since = () => page.evaluate(() => window.__requests.slice(window.__from).filter(({ method }) => /Draft|draftAction|chatPrepared/.test(method)).map(({ method, params }) => method === 'saveComposerDraft' ? `kept: ${params.draft.text}` : method));
  await start(); await page.evaluate(() => window.postMessage({ event: 'prepareChat', data: 'waits' }, '*')); await page.waitForTimeout(200); assert.ok(!(await since()).includes('chatPrepared'), 'It waits');
  await page.evaluate(() => { window.__open(); delete window.__open; }); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'chatPrepared' && params.token === 'waits'), undefined, { timeout: 4000 }); assert.deepEqual([...new Set(await since())], ['kept: On its way', 'removeOpenedDraft', 'chatPrepared']); await page.evaluate(() => window.postMessage({ event: 'resumeChat' }, '*')); await message.fill('');
  // Whatever took the chat away meanwhile: then the draft stays on the list, with its time.
  const shown = async (id, threadId) => {
    // Another tab builds the chat anew; what is clicked before that is gone.
    await page.evaluate(([id, threadId]) => { window.__before = document.querySelector('.chat-main'); window.__replace({ activeThreadId: threadId, presentation: { id, tabs: [{ id, threadId }] } }); }, [id, threadId]);
    await page.waitForFunction(() => { const now = document.querySelector('.chat-main'); return now && now !== window.__before; });
  };
  await shown('tab-a', original.activeThreadId); await summary.click(); await start(); await shown('tab-b', 'thread-two'); await page.locator('.chat-main[data-thread-id="thread-two"]').waitFor(); await page.evaluate(() => { window.__open(); delete window.__open; });
  assert.deepEqual(await last('draftAction', 4), { threadId: 'thread-one', draftId: 'two', action: 'time', sendAt: time }); assert.ok(!(await since()).includes('removeOpenedDraft')); await shown('tab-a', original.activeThreadId); await page.locator('.chat-main[data-thread-id="thread-one"]').waitFor(); await text('');
  await page.evaluate(([original, [name, css]]) => { delete window.__mentionAnswers; document.body.className = name; document.documentElement.style.cssText = css; window.__replace({ ...original, fork: original.fork, queue: original.queue, tasks: original.tasks, drafts: original.drafts, timeFormat: original.timeFormat }); }, [original, body]); await page.setViewportSize(viewport);
  console.log('PASS: a message is kept on its session or given a time beside Send and by command, waits in a list with its actions, and comes back whole as one undo step.');
}
