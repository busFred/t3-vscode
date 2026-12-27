import assert from 'node:assert/strict';

/** From the click on Send until it is done, the message stays as it is sent. What comes meanwhile goes into the next one, or into this one when it was not sent, each as one undo step. */
export async function verifyForkHeld(page) {
  page.setDefaultTimeout(5_000);
  const before = await page.evaluate(() => window.__state), original = { ...before, transcript: await page.evaluate(() => [window.__fixtures.user, window.__fixtures.assistant]) }, message = page.getByRole('textbox', { name: 'Message', exact: true }), sendButton = page.getByRole('button', { name: 'Send message', exact: true });
  const text = () => message.inputValue(), settle = (ms = 80) => page.waitForTimeout(ms), has = pattern => page.waitForFunction(source => new RegExp(source).test(document.querySelector('textarea[aria-label="Message"]')?.value ?? ''), pattern.source, { timeout: 4_000 });
  const event = (event, data) => page.evaluate(({ event, data }) => window.postMessage({ event, data: { draftKey: window.__state.activeThreadId ?? 'new', ...data } }, '*'), { event, data });
  const reference = (name, root = '/tmp/t3-vscode') => event('insertReference', { reference: { type: 'file', label: name, path: `${root}/${name}`, uri: `file://${root}/${name}` } });
  const side = () => event('insertSideChatContext', { record: { kind: 'thread', version: 1, contextId: 'thread_held', environmentId: 'fixture', threadId: 'aside', label: 'Aside', title: 'Aside' } });
  const cite = async () => { const line = page.locator('.assistant-message .markdown p').first(); await line.evaluate(node => { const range = document.createRange(); range.selectNodeContents(node); getSelection().removeAllRanges(); getSelection().addRange(range); document.dispatchEvent(new Event('selectionchange')); }); await line.click({ button: 'right', position: { x: 20, y: 6 } }); await page.getByRole('menuitem', { name: /^(Cite|Quote)/ }).first().click(); await settle(); };
  const sent = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'sendMessage').map(({ params }) => params.text)), saved = key => page.evaluate(key => window.__requests.findLast(({ method, params }) => method === 'saveComposerDraft' && params.draftKey === key)?.params, key);
  /** Lets the waiting send go on, or fail. */
  const finish = async error => { await page.waitForFunction(() => window.__heldSends.length); await page.evaluate(error => window.__heldSends.shift()(error), error); };
  const undo = async () => { await message.focus(); await page.keyboard.press('Control+z'); };
  const fork = { window: 'one', groups: [] }, begin = async (words, on = true) => { await page.evaluate(({ state, fork }) => { window.__heldSends = []; window.__uploadDelayMs = 50; window.__replace({ tasks: undefined, queue: undefined, acknowledgedWorking: undefined, startedThreadId: undefined, ...state, fork }); }, { state: original, fork: on ? fork : undefined }); await message.waitFor(); await message.fill(words); };
  const both = /^\[\S*\s?later\.md[^\]]*\]\([^)]*\)|later\.md/;
  /** What keeps the tab from moving. */
  const free = () => page.evaluate(() => new Promise(done => { const from = window.__requests.length; window.postMessage({ event: 'prepareChat', data: {} }, '*'); const look = setInterval(() => { const reply = window.__requests.slice(from).find(({ method }) => method === 'chatPrepared'); if (reply) { clearInterval(look); window.postMessage({ event: 'resumeChat' }, '*'); done(reply.params.error ?? 'free'); } }, 20); }));
  const other = active => page.evaluate(({ other, active }) => window.__replace({ threads: [...window.__state.threads.filter(({ id }) => id !== 'other'), other], activeThreadId: active }), { other: { ...original.threads[0], id: 'other', title: 'Other' }, active });
  /** A picture that is pasted, or asked for in the chat and ready later; Send is clicked before it has reached the text. */
  const early = asked => message.evaluate((field, asked) => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; canvas.getContext('2d').fillRect(0, 0, 40, 40); const file = new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' }), data = new DataTransfer(); data.items.add(file); field.focus(); field.setSelectionRange(field.value.length, field.value.length);
    if (asked) window.dispatchEvent(new CustomEvent('t3-add-to-message', { cancelable: true, detail: new Promise(done => setTimeout(() => done(file), 150)) })); else field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); document.querySelector('button[aria-label="Send message"]').click(); }, asked);

  // Before it is confirmed: a file, a cited text and a side chat come. The message goes without them, and each is one undo step in the next.
  await begin('First words'); await sendButton.click(); await reference('later.md'); await cite(); await side(); await settle(); assert.equal(await text(), 'First words', 'It stays as it is sent');
  const kept = await saved('thread-one'); assert.equal(kept.draft.text, 'First words'); assert.match(kept.next?.text ?? '', /later\.md[^]*t3-context:\/\/v1\/assistant-quote[^]*Aside/, 'The host has what waits'); assert.equal(kept.next.contexts.length, 3);
  // The tab stays with it until it is done, and a copy of the chat gets no copy of the message.
  await event('prepareChat', {}); await page.waitForFunction(() => /Wait for the message/.test(window.__requests.findLast(({ method }) => method === 'chatPrepared')?.params.error ?? '')); await page.evaluate(() => window.postMessage({ event: 'openInTab', data: 'thread-one' }, '*')); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'openInTab' && params.draft === undefined));
  await finish(); await has(/later\.md[^]*assistant-quote[^]*Aside/); assert.ok(!(await text()).includes('First words')); assert.equal((await sent()).at(-1), 'First words');
  await settle(); const all = await text(); await undo(); const two = await text(); assert.ok(all.startsWith(two) && /assistant-quote/.test(two) && !/Aside/.test(two), 'One undo step takes the last'); await undo(); assert.match(await text(), both); assert.ok(!/assistant-quote/.test(await text())); await undo(); assert.equal(await text(), '');
  await page.keyboard.press('Control+y'); assert.match(await text(), /later\.md/); assert.equal((await saved('thread-one')).next, undefined, 'Nothing waits any more');

  // It was not sent: all of it stands in the message, at the cursor, and what was typed before still undoes.
  await begin(''); await message.click(); await page.keyboard.type('Keep this'); await settle(); await sendButton.click(); await reference('later.md'); await cite(); assert.equal(await text(), 'Keep this'); await finish('It was refused'); await has(/^Keep this ?[^]*later\.md[^]*assistant-quote/);
  await undo(); assert.ok(!/assistant-quote/.test(await text())); await undo(); assert.equal(await text(), 'Keep this'); await undo(); assert.notEqual(await text(), 'Keep this', 'Typing undoes too');

  // Before its picture is up: what comes is not part of it, and the picture is.
  await begin('With a picture '); await page.evaluate(() => { window.__uploadDelayMs = 700; });
  await message.evaluate(field => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; canvas.getContext('2d').fillRect(0, 0, 40, 40); const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); field.focus(); field.setSelectionRange(field.value.length, field.value.length); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  // Clicked at once: the picture itself has not reached the text yet.
  await sendButton.click(); await cite(); await reference('later.md'); await finish(); await has(/assistant-quote[^]*later\.md/); assert.ok(!/shot\.png/.test(await text()));
  const pictured = (await page.evaluate(() => window.__requests.findLast(({ method }) => method === 'sendMessage').params)); assert.match(pictured.text, /^With a picture[^]*image/i); assert.ok(!/later\.md|assistant-quote/.test(pictured.text)); assert.deepEqual(pictured.attachmentIds, ['pending-pasted']); await undo(); assert.ok(!/later\.md/.test(await text()));

  // A comment that is saved while its quote goes out follows in the next message.
  await begin(''); await cite(); await page.getByRole('button', { name: 'Comment on this quote' }).click(); await page.getByRole('textbox', { name: 'Comment on selected text' }).fill('Too late'); await sendButton.evaluate(button => button.click()); await settle();
  await page.getByRole('button', { name: 'Save', exact: true }).click(); await finish(); await has(/assistant-quote/); await settle(); assert.ok(!(await sent()).at(-1).includes('Too late')); assert.equal(await page.getByRole('button', { name: 'Edit the comment' }).count(), 1);

  // /fork takes only itself out of the message.
  await page.evaluate(() => { window.__sideChatFixture = { record: {} }; }); await begin('/fork'); await page.keyboard.press('Escape'); await settle(); await sendButton.click(); await reference('later.md'); await finish(); await has(both); assert.ok(!(await text()).includes('/fork')); await undo(); assert.equal(await text(), ''); await page.evaluate(() => { delete window.__sideChatFixture; });

  // The first message of a new chat: what waited follows it there.
  await begin(''); await page.evaluate(() => window.__replace({ activeThreadId: undefined, transcript: [], draft: { projectId: null, workspaceRoot: null, supportsNoProject: true, modelSelection: { instanceId: 'codex', model: 'gpt-6-astra' }, runtimeMode: 'auto', interactionMode: 'default' } })); await settle(200); await message.fill('Begin'); await settle(); await sendButton.click(); await reference('later.md', '/tmp/fixture/scratch'); await settle(); assert.equal(await text(), 'Begin'); await finish();
  await page.waitForFunction(() => window.__state.activeThreadId === 'first-thread'); await has(both); assert.equal((await saved('new')).draft.text, ''); assert.equal((await saved('new')).next, undefined); assert.match((await saved('first-thread')).draft.text, /later\.md/); await undo(); assert.equal(await text(), '');

  // Another chat is shown when it is done: it is in the draft of its own.
  await begin('Then away'); await sendButton.click(); await reference('later.md'); await settle(); await page.evaluate(() => { window.__other = { ...window.__state.threads[0], id: 'other', title: 'Other' }; window.__replace({ threads: [...window.__state.threads, window.__other], activeThreadId: 'other' }); }); await message.waitFor(); assert.equal(await text(), '');
  await finish(); await page.waitForFunction(() => { const last = window.__requests.findLast(({ method, params }) => method === 'saveComposerDraft' && params.draftKey === 'thread-one').params; return /later\.md/.test(last.draft.text) && !/Then away/.test(last.draft.text) && !last.next; }, null, { timeout: 4_000 }); assert.equal(await text(), ''); await page.evaluate(() => window.__replace({ activeThreadId: 'thread-one' })); await has(both); await message.fill('');

  // The same with a first message, when its chat cannot be had at once: it is tried again, and the tab can move after it.
  await begin(''); await page.evaluate(() => { window.postMessage({ event: 'discardSideChatDrafts', data: ['first-thread'] }, '*'); window.__refuseRestore = 'first-thread'; delete window.__drafts['first-thread']; window.__replace({ activeThreadId: undefined, transcript: [], draft: { projectId: null, workspaceRoot: null, supportsNoProject: true, modelSelection: { instanceId: 'codex', model: 'gpt-6-astra' }, runtimeMode: 'auto', interactionMode: 'default' } }); }); await settle(200); await message.fill('Begin'); await settle(); await sendButton.click(); await reference('later.md', '/tmp/fixture/scratch'); await finish();
  await page.waitForFunction(() => window.__state.activeThreadId === 'first-thread'); await page.evaluate(other => window.__replace({ threads: [...window.__state.threads, other], activeThreadId: 'other' }), { ...original.threads[0], id: 'other', title: 'Other' }); await settle(1_300); await page.evaluate(() => { delete window.__refuseRestore; });
  await page.waitForFunction(() => /later\.md/.test(window.__drafts['first-thread']?.draft.text ?? ''), null, { timeout: 6_000 }); assert.equal(await free(), 'free');

  // A first message that is refused: what waited stays with it. The host names a chat that an earlier one began, and that is not this one.
  await begin(''); await page.evaluate(() => { window.__sideChatFixture = { record: {} }; window.__replace({ activeThreadId: undefined, startedThreadId: 'thread-two', transcript: [] }); }); await settle(200); await message.fill('/side why? '); await settle(); await early(false); await reference('later.md'); await finish('Side chats start after the first message.');
  await has(/^\/side why\?[^]*later\.md/); assert.ok(!/later\.md/.test((await saved('thread-two'))?.draft.text ?? '')); await undo(); assert.ok(!/later\.md/.test(await text())); await message.fill(''); await page.evaluate(() => { delete window.__sideChatFixture; });

  // Away and back while a picture is on its way: the message is still being sent. Nothing can be typed into it, and it goes out once.
  await begin('Only once '); await page.evaluate(() => { window.__uploadDelayMs = 900; }); const count = (await sent()).length; await early(false); await settle(); await other('other'); await settle(); await other('thread-one'); await message.waitFor(); await settle();
  assert.deepEqual([await message.evaluate(field => field.readOnly), await sendButton.isDisabled()], [true, true], 'It is still being sent'); await message.focus(); await page.keyboard.type('more'); await page.keyboard.press('Enter'); assert.ok(!(await text()).includes('more'));
  await finish(); await page.waitForFunction(() => { const field = document.querySelector('textarea[aria-label="Message"]'); return field.value === '' && !field.readOnly; }); assert.equal((await sent()).length, count + 1);

  // A picture that reaches the text only during the send is a step of its own when nothing is sent after all, and the typing before it still undoes.
  for (const asked of [false, true]) {
    await begin(''); await message.click(); await page.keyboard.type('Typed before'); await settle(); await early(asked); await finish('It was refused'); await page.waitForFunction(() => !document.querySelector('textarea[aria-label="Message"]').readOnly); assert.match(await text(), /^Typed before ?\[Image/);
    await undo(); assert.equal((await text()).trim(), 'Typed before', 'One step takes the picture'); await undo(); assert.ok('Typed before'.startsWith(await text()) && await text() !== 'Typed before', 'And the next one the typing'); await page.keyboard.press('Control+y'); await page.keyboard.press('Control+y'); assert.match(await text(), /^Typed before ?\[Image/);
  }

  // A picture on its way makes /fork a message with a picture, as one that is there.
  await page.evaluate(() => { window.__sideChatFixture = { record: {} }; }); await begin('/fork'); await page.keyboard.press('Escape'); const forks = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'forkLatest').length), before6 = await forks(); await early(false); await finish(); await has(/^$/); assert.equal(await forks(), before6); assert.match((await sent()).at(-1), /^\/fork[^]*image/i); await page.evaluate(() => { delete window.__sideChatFixture; });

  // A chat that was archived meanwhile takes nothing: the host has it, the tab can move, and it is there when the chat comes back.
  await begin(''); const archive = archived => page.evaluate(archived => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'thread-one' ? { ...thread, archived } : thread) }), archived);
  await archive(true); await settle(); await reference('later.md'); await settle(); assert.match((await saved('thread-one')).next?.text ?? '', /later\.md/); assert.equal(await free(), 'free'); await archive(false); await has(both); await undo(); assert.equal(await text(), '');

  // The user writes elsewhere by then: the text goes in, the keys stay there. The same without fork features.
  for (const on of [true, false]) {
    await begin('And Find', on); await sendButton.click(); if (on) await cite(); else await event('initializeDraft', { draft: { text: 'What I asked', contexts: [] }, above: true }); await page.getByRole('button', { name: 'Find in session' }).click(); const find = page.locator('.session-find input').first(); await find.focus(); await finish(); await has(on ? /assistant-quote/ : /^What I asked$/); await settle();
    assert.equal(await find.evaluate(field => document.activeElement === field), true); await page.keyboard.press('Escape'); await undo(); assert.equal(await text(), '');
  }
  await page.evaluate(state => { delete window.__heldSends; delete window.__refuseRestore; window.__uploadDelayMs = 50; window.__replace({ fork: undefined, startedThreadId: undefined, ...state }); }, before); await message.fill('');
  console.log('PASS: a message stays as it is sent, and what comes meanwhile goes into the next one, or into this one when it was not sent.');
}
