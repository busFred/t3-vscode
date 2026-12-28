import assert from 'node:assert/strict';
import { THEMES } from './verify-fork-drafts.mjs';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** The box on the person's other computers: an unchanged one follows as one undo step, and one with a text of its own asks. */
export async function verifyForkUnsent(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), body = await page.evaluate(() => [document.body.className, document.documentElement.style.cssText]), message = page.getByRole('textbox', { name: 'Message', exact: true });
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 5000 }).catch(async () => assert.equal(await message.inputValue(), wanted));
  const calls = method => page.evaluate(method => window.__requests.filter(request => request.method === method).map(({ params }) => params), method);
  const last = async (method, count) => { await page.waitForFunction(([method, count]) => window.__requests.filter(request => request.method === method).length >= count, [method, count], { timeout: 5000 }); return (await calls(method)).at(-1); };
  /** What the extension says of the other text, and what it hands out when the box asks for it. */
  const other = (unsent, taken) => page.evaluate(([unsent, taken]) => { window.__requests = []; window.__mentionAnswers = ({ method }) => method === 'readUnsent' ? { text: taken.draft.text.replace(/\[(\w+)\]\(t3-context:[^)]*\)/g, '[Image 1: $1]'), files: (taken.draft.attachments ?? []).map(({ name }) => name) } : method !== 'takeUnsent' ? undefined : window.__slow ? new Promise(done => { window.__arrive = () => done(taken); }) : taken; window.__replace({ unsent }); }, [unsent, taken]);
  const offer = (step, revision) => ({ step, revision, since: '2026-12-28T17:34:00.000Z', ...(step === 'offer' ? { readable: true } : {}) }), draft = (words, more) => ({ text: words, contexts: [], ...more }), line = page.locator('.other-unsent');
  await page.setViewportSize({ width: 760, height: 620 });
  await page.evaluate(() => { window.__requests = []; window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, tasks: undefined, drafts: [], unsent: undefined, timeFormat: '24-hour', pending: { approvals: [], userInputs: [], secrets: [] } }); });
  await message.fill(''); assert.equal(await line.count(), 0);
  // An empty box takes it, also when the cursor is elsewhere, and does not call the cursor.
  await message.evaluate(field => field.blur()); await other(offer('take', 3), { revision: 3, draft: draft('Half a **sentence**') }); await text('Half a **sentence**');
  assert.equal(await message.evaluate(field => document.activeElement === field), false, 'The cursor stays where the person has it'); assert.equal((await calls('saveComposerDraft')).findLast(({ unsent }) => unsent !== undefined)?.unsent, 3, 'The extension hears which text it is');
  // It goes on there, now with a picture: one step, back and forth.
  await page.evaluate(() => window.__replace({ unsent: undefined })); await message.focus(); const at = 'image_1_far';
  await other(offer('take', 4), { revision: 4, draft: draft(`Half a **sentence** and [Close button](t3-context://v1/image/${at})`, { attachments: [{ key: 'far', contextId: at, name: 'shot.png', mimeType: 'image/png', sizeBytes: 70, previewUrl: PIXEL, environmentId: 'fixture', attachment: { type: 'image', id: 'up-9', name: 'shot.png', mimeType: 'image/png', sizeBytes: 70 } }] }) });
  await page.waitForFunction(() => /^Half a \*\*sentence\*\* and \[Image \d+: Close button\]$/.test(document.querySelector('[aria-label="Message"]').value), undefined, { timeout: 5000 }); const both = await message.inputValue(); await page.locator('.composer-attachment').waitFor();
  await message.press('Control+z'); await text('Half a **sentence**'); await page.waitForFunction(() => !document.querySelector('.composer-attachment')); await message.press('Control+y'); await text(both); await page.locator('.composer-attachment').waitFor();
  // Typing while it is on its way wins; what came is not put over it.
  await page.evaluate(() => { window.__slow = true; window.__replace({ unsent: undefined }); }); await message.fill('Mine'); await other(offer('take', 5), { revision: 5, draft: draft('Theirs') }); await page.waitForFunction(() => window.__arrive); await message.press('End'); await message.pressSequentially(' too'); await page.evaluate(() => { window.__arrive(); window.__slow = false; }); await page.waitForTimeout(300); assert.equal(await message.inputValue(), 'Mine too');
  // Two texts: the line asks, and nothing is taken by itself.
  const picture = { key: 'theirs', contextId: 'image_2_far', name: 'theirs.png', mimeType: 'image/png', sizeBytes: 70, previewUrl: PIXEL, environmentId: 'fixture', attachment: { type: 'image', id: 'up-10', name: 'theirs.png', mimeType: 'image/png', sizeBytes: 70 } };
  await other(offer('offer', 5), { revision: 5, draft: draft('Theirs, with\ntwo lines and [Plan](t3-context://v1/image/image_2_far)', { attachments: [picture] }) }); await line.waitFor(); const words = await line.locator('.other-unsent-title span').textContent(); assert.match(words, /^Other unsent text from another computer, .*\d\d:34$/); assert.deepEqual(await line.locator('.btn').allTextContents(), ['Use both', 'Use the other', 'Keep mine']); await page.waitForTimeout(200); assert.equal((await calls('takeUnsent')).length, 0);
  // The line opens to the other text, to read it beside the own one.
  const title = line.locator('.other-unsent-title'), opened = line.getByRole('region', { name: 'The other unsent text' }); assert.equal((await calls('readUnsent')).length, 0); await title.click(); await opened.getByText('Theirs, with').waitFor(); assert.match(await opened.textContent(), /theirs\.png$/); assert.equal(await title.getAttribute('aria-expanded'), 'true');
  if (evidence) for (const [name, [kind, colors]] of Object.entries(THEMES)) {
    await page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, [kind, colors]);
    await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/unsent-line-${name}.png` });
  }
  await page.setViewportSize({ width: 300, height: 620 }); assert.equal(await line.evaluate(node => node.scrollWidth <= node.clientWidth), true, 'It fits the side bar'); if (evidence) await page.screenshot({ path: `${evidence}/unsent-line-narrow.png` }); await title.click(); await opened.waitFor({ state: 'detached' }); if (evidence) await page.screenshot({ path: `${evidence}/unsent-line-narrow-closed.png` }); await page.setViewportSize({ width: 760, height: 620 });
  await line.getByRole('button', { name: 'Keep mine' }).click(); assert.equal((await last('keepUnsent', 1)).threadId, 'thread-one'); assert.equal(await message.inputValue(), 'Mine too');
  // Use both: the other one below this one, in one step, and the extension hears that the two together are new.
  await line.getByRole('button', { name: 'Use both' }).click(); assert.deepEqual(await last('takeUnsent', 1), { threadId: 'thread-one', both: true });
  await page.waitForFunction(() => /^Mine too\n\nTheirs, with\ntwo lines and \[Image \d+: Plan\]$/.test(document.querySelector('[aria-label="Message"]').value), undefined, { timeout: 5000 }); const joined = await message.inputValue(); await page.locator('.composer-attachment[data-key="theirs"]').waitFor(); assert.equal(await message.evaluate(field => document.activeElement === field), true, 'The cursor is in the text again');
  const joinedSave = (await calls('saveComposerDraft')).findLast(({ unsent }) => unsent !== undefined); assert.deepEqual([joinedSave?.unsent, joinedSave?.both], [5, true]); assert.equal((await calls('saveSessionDraft')).length, 0, 'Both are in the box, so none goes to the drafts');
  await message.press('Control+z'); await text('Mine too'); await page.waitForFunction(() => !document.querySelector('.composer-attachment[data-key="theirs"]')); await message.press('Control+y'); await text(joined); await message.press('Control+z'); await text('Mine too');
  // Use the other: this text is kept on the session without a time, then the other one comes.
  await other(offer('offer', 5), { revision: 5, draft: draft('Theirs') }); await line.getByRole('button', { name: 'Use the other' }).click(); const kept = await last('saveSessionDraft', 1); assert.deepEqual([kept.text, kept.sendAt], ['Mine too', null]); await text(''); await page.evaluate(offer => window.__replace({ unsent: offer }), offer('take', 5)); await text('Theirs');
  // Sent or deleted there: gone here, and no undo brings it back.
  await message.focus(); await other(offer('empty', 6), { revision: 6, draft: null }); await text(''); await message.press('Control+z'); await page.waitForTimeout(100); assert.equal(await message.inputValue(), '');
  await page.evaluate(([original, [name, css]]) => { delete window.__mentionAnswers; delete window.__slow; document.body.className = name; document.documentElement.style.cssText = css; window.__replace({ ...original, unsent: undefined, fork: original.fork, queue: original.queue, tasks: original.tasks, drafts: original.drafts, timeFormat: original.timeFormat }); }, [original, body]); await page.setViewportSize(viewport);
  console.log('PASS: the text of another computer comes into an unchanged box as one undo step, never over what was typed here, and leaves with it.');
}
