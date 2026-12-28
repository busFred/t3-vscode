import assert from 'node:assert/strict';

const quote = (n, comment) => ({ type: 'assistant', contextId: `quote_${n}`, citation: { version: 1, environmentId: 'fixture', threadId: 'thread-one', messageId: `m${n}`, text: `Answer ${n}`, start: 0, end: 8, prefix: '', suffix: '', ...(comment ? { comment } : {}) } });
const label = (number, id) => `[❝${number} “Answer ${id}”](t3-context://v1/assistant-quote/quote_${id})`;
const FILE = 'file:///tmp/t3-vscode/src/a.ts', TOKEN = '@src/a.ts:3-4 ';
/** A sent prompt that names lines of a file, with what stood there at that time. */
const prompt = (words, snapshot) => `${words} [@src/a.ts:3-4](${FILE}#L3-L4)\n\n[@src/a.ts:3-4](${FILE}#L3-L4)\nSelected range: 3:1–4:9 (end exclusive). Snapshot from the editor, including unsaved changes.\n\`\`\`\n${snapshot}\n\`\`\``;

/** Undo and redo bring back with the text what belongs to it: a draft's time, a file's snapshot, a quote's comment and number, and whom the message replies to. */
export async function verifyUndoBelongings(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true }), failures = [];
  const text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted));
  const calls = method => page.evaluate(method => window.__requests.filter(request => request.method === method).map(({ params }) => params), method);
  const after = async (method, act) => { const { length } = await calls(method); await act(); await page.waitForFunction(([method, length]) => window.__requests.filter(request => request.method === method).length > length, [method, length], { timeout: 4000 }); return (await calls(method)).at(-1); };
  const send = async () => { const sent = await after('sendMessage', () => message.press('Enter')); await text(''); return sent; }, keep = () => after('saveSessionDraft', () => page.evaluate(() => window.postMessage({ event: 'keepMessage', data: 'save' }, '*')));
  const draft = async (body, contexts) => { await message.fill(''); await page.evaluate(([text, contexts]) => window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft: { text, contexts } } }, '*'), [body, contexts]); await text(body); await message.focus(); await message.press('Control+End'); };
  const set = async patch => { await page.evaluate(patch => window.__replace(patch), patch); await page.waitForTimeout(60); }, undo = 'Control+z', redo = 'Control+y';
  const part = async (name, run) => { try { await run(); } catch (error) { failures.push(new Error(`${name}: ${error.message}`)); } await message.fill('').catch(() => undefined); };
  await page.setViewportSize({ width: 760, height: 780 });
  await set({ fork: { window: 'one', groups: [] }, queue: undefined, tasks: undefined, drafts: undefined, conversationServerVersion: '0.1.18-rev.3', pending: { approvals: [], userInputs: [], secrets: [] } });

  const time = '2099-01-02T09:00:00.000Z', edit = async () => { if (await page.getByRole('button', { name: 'Expand drafts' }).count()) await page.getByRole('button', { name: 'Expand drafts' }).click(); await page.getByRole('button', { name: 'Edit draft' }).click(); };
  await page.evaluate(time => { window.__mentionAnswers = ({ method }) => method === 'openSessionDraft' ? { revision: 4, draft: { text: 'Release it', contexts: [], sendAt: time } } : undefined; }, time);
  await set({ drafts: [{ id: 'one', preview: 'Release it', fileCount: 0, sendAt: time, isSending: false, error: null, revision: 1, createdAt: '2026-12-27T00:00:00Z' }] });
  await part('The time of a draft leaves with its text', async () => {
    await message.fill('Private notes'); await edit(); await text('Private notes\n\nRelease it'); await message.press(undo); await text('Private notes'); const kept = await keep(); assert.equal(kept.text, 'Private notes'); assert.equal(kept.sendAt, null);
  });
  await part('and comes back with it', async () => {
    await message.fill(''); await edit(); await text('Release it'); await message.press(undo); await text(''); await message.press(redo); await text('Release it'); assert.equal((await keep()).sendAt, time);
    await message.fill(''); await edit(); await text('Release it'); await message.press('Control+a'); await message.press('Delete'); await text(''); await message.press(undo); await text('Release it'); assert.equal((await keep()).sendAt, time);
    await message.fill(''); await edit(); await text('Release it'); await message.press('Control+a'); await message.press('Delete'); await message.pressSequentially('no'); assert.equal((await keep()).sendAt, null);
  });
  await page.evaluate(() => { delete window.__mentionAnswers; }); await set({ drafts: undefined });

  await part('A file of the editor goes out as it was', async () => {
    const { transcript } = await page.evaluate(() => window.__state);
    await page.evaluate(prompts => { const { user } = window.__fixtures; window.__replace({ transcript: prompts.map((text, index) => ({ ...user, key: `thread-one:s${index}`, item: { ...user.item, id: `s${index}`, messageId: `s${index}`, text, attachments: [], context: undefined } })) }); }, [prompt('First', 'one'), prompt('Second', 'two')]);
    try {
      await message.focus(); await message.press('ArrowUp'); await text(`Second ${TOKEN}`); await message.press('ArrowUp'); await text(`First ${TOKEN}`); await message.press(undo); await text(`Second ${TOKEN}`);
      const sent = await send(); assert.ok(sent.text.includes('```\ntwo\n```') && !sent.text.includes('one'), sent.text);
      await message.press('ArrowUp'); await text(`Second ${TOKEN}`); await message.press('ArrowUp'); await text(`First ${TOKEN}`); await message.press(undo); await text(`Second ${TOKEN}`); await message.press(redo); await text(`First ${TOKEN}`); assert.ok((await send()).text.includes('```\none\n```'));
    } finally { await set({ transcript }); }
  });

  await part('A comment goes with its undo', async () => {
    const body = `See ${label(1, 1)} now`, comment = page.getByRole('textbox', { name: 'Comment on selected text' }), write = async words => {
      await message.locator('.context-chip .context-label').first().click({ modifiers: ['Control'] }); await comment.waitFor(); await comment.fill(words); await page.getByRole('button', { name: 'Save', exact: true }).click(); await comment.waitFor({ state: 'detached' });
    };
    await draft(body, [quote(1)]); await write('this is wrong'); await text(body.replace('“Answer 1”', 'this is wrong')); await message.focus(); await message.press(undo); await text(body); assert.ok(!(await send()).text.includes('this is wrong'));
    await draft(body, [quote(1)]); await write('this is wrong'); await message.focus(); await message.press(undo); await text(body); await message.press(redo); assert.ok((await send()).text.includes('this is wrong'));
    // The label shows only how it begins.
    const long = 'a comment that is much longer than its label can show'; await draft(body, [quote(1)]); await write(long); const shown = await message.inputValue(); await write(`${long}, and then more`); await message.focus(); await message.press(undo); await text(shown); const { text: sent } = await send(); assert.ok(sent.includes(long) && !sent.includes('and then more'), sent);
  });

  await part('A reply finds its first message again', async () => {
    await message.fill(''); await message.click(); await message.pressSequentially('Mind this.');
    await page.locator('.assistant-message').first().hover(); await page.getByRole('button', { name: 'Reply to this response' }).first().click(); await page.locator('.reply-chip').waitFor(); const first = await message.inputValue(); assert.match(first, /^\[.+ Mind this\.$/s);
    await page.getByRole('button', { name: 'Reply to this message' }).first().click(); await page.waitForFunction(first => document.querySelector('[aria-label="Message"]').value !== first, first, { timeout: 4000 }); const second = await message.inputValue();
    await message.press(undo); await text(first); let sent = await send(); assert.equal(sent.responseRecords.length, 1); assert.equal(sent.responseRecords[0].from, undefined);
    await message.pressSequentially('Mind this.'); await page.getByRole('button', { name: 'Reply to this response' }).first().click(); await text(first); await page.getByRole('button', { name: 'Reply to this message' }).first().click(); await text(second);
    await message.press(undo); await message.press(undo); await text('Mind this.'); await message.press(redo); await message.press(redo); await text(second); sent = await send(); assert.equal(sent.responseRecords.length, 1); assert.equal(sent.responseRecords[0].from, 'user');
  });

  await part('Quotes are numbered in the same step', async () => {
    const both = `a ${label(1, 1)} b ${label(2, 2)} c`, one = `a  b ${label(1, 2)} c`;
    await draft(both, [quote(1), quote(2)]); await message.press('Control+End'); await message.pressSequentially('!'); await message.evaluate((field, at) => { field.focus(); field.setSelectionRange(at); }, `a ${label(1, 1)}`.length);
    await message.press('Backspace'); await text(`${one}!`); await message.press(undo); await text(`${both}!`); await message.press(redo); await text(`${one}!`); await message.press(undo); await text(`${both}!`); await message.press(undo); await text(both); for (let step = 0; step < 2; step++) await message.press(redo); await text(`${one}!`);
    assert.deepEqual(await message.locator('.context-chip .context-label').allTextContents(), ['1 “Answer 2”']);
    await message.press(undo); await message.press('Control+a'); await message.press('Delete'); await text(''); await message.press(undo); await text(`${both}!`);
  });

  // Another checkout gives the files other names. They are a step, too, and keep what they stand for.
  await part('A file keeps its lines under the name another checkout gives it', async () => {
    const { threads } = await page.evaluate(() => window.__state), checkout = worktreePath => page.evaluate(worktreePath => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'thread-one' ? { ...thread, worktreePath } : thread) }), worktreePath);
    const file = { type: 'file', uri: FILE, path: 'src/a.ts', label: 'src/a.ts', inlineText: TOKEN.trim(), range: { start: { line: 3, column: 1 }, end: { line: 4, column: 9 } }, text: 'code' }, here = `See ${TOKEN}`, away = `See @/tmp/t3-vscode/src/a.ts:3-4 `, marks = () => message.locator('.message-chip').count();
    try {
      await draft(here, [file]); await message.pressSequentially('x'); await checkout('/tmp/elsewhere'); await text(`${away}x`); await message.press(undo); await text(`${here}x`); assert.equal(await marks(), 1); await page.waitForTimeout(100); await text(`${here}x`);
      await message.press(undo); await text(here); await message.press(redo); await message.press(redo); await text(`${away}x`); assert.equal(await marks(), 1); await message.press(undo); assert.ok((await send()).text.includes('```\ncode\n```'));
    } finally { await set({ threads }); }
  });

  await page.evaluate(original => window.__replace({ ...original, fork: original.fork, queue: original.queue, tasks: original.tasks, drafts: original.drafts, conversationServerVersion: original.conversationServerVersion }), original); await page.setViewportSize(viewport);
  if (failures.length) throw new AggregateError(failures, failures.map(({ message }) => message).join('\n'));
  console.log("PASS: undo and redo bring a draft's time, a file's snapshot, a quote's comment and number, and the message replied to back with the text.");
}
