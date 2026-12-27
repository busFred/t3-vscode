import assert from 'node:assert/strict';

/** The bar for what the conversation waits for, the second click on what stops or removes, and Escape pressed twice. */
export async function verifyForkStopping(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize();
  await page.setViewportSize({ width: 760, height: 640 });
  await page.evaluate(() => {
    const id = window.__state.activeThreadId, own = window.__state.threads.find(thread => thread.id === id), ago = minutes => new Date(Date.now() - minutes * 60_000).toISOString();
    const child = (name, title, fields) => ({ ...own, id: name, title, parentThreadId: id, relationshipToParent: 'subagent', status: 'running', activeRunId: `run-${name}`, workingStartedAt: ago(4), backgroundWork: undefined, pendingRuntimeRequest: null, stopSubagent: { threadId: id, subagentId: name }, ...fields });
    window.__work = (fields = {}, more = {}) => ({ activeThreadId: id, fork: { window: 'one', groups: [], stopKeepsHelpers: true, ...fields }, acknowledgedWorking: undefined, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] }, tasks: undefined,
      threads: [{ ...own, status: 'completed', activeRunId: null, waitingOnSubagents: true, backgroundWork: { subagents: 2, monitors: 0, tasks: 0, commands: 1, holdsCompletion: true, startedAt: null, title: 'Waiting for 2 subagents and 1 command',
        items: [{ kind: 'command', label: 'pnpm run dev' }, { kind: 'subagent', label: 'Look for tests', threadId: 'tests' }, { kind: 'subagent', label: 'Read the guide', threadId: 'guide' }] }, ...more },
        child('tests', 'Look for tests'), child('guide', 'Read the guide', { pendingRuntimeRequest: { id: 'q', kind: 'user_input', createdAt: ago(1) } })] });
    window.__replace(window.__work());
  });
  const bar = page.locator('.background-bar'), row = bar.getByRole('button', { expanded: false }), stop = page.getByRole('button', { name: 'Stop generation', exact: true }), hint = page.locator('.harm-hint');
  // Sooner than the four seconds after which it forgets by itself.
  const gone = () => hint.waitFor({ state: 'detached', timeout: 1_500 });
  const sent = method => page.evaluate(method => window.__requests.filter(request => request.method === method).map(({ params: { name, ...params } }) => params), method);
  /** What the first clicks asked the host to name, and the names that the second clicks gave back. */
  const names = () => page.evaluate(() => ({ asked: window.__requests.filter(({ method }) => method === 'nameStop').map(({ params }) => params), given: window.__requests.filter(({ method }) => ['interrupt', 'stopSubagent'].includes(method)).map(({ params }) => params.name), last: `named-${window.__names}` }));
  const named = async (scope, what) => { const { asked, given, last } = await names(); assert.deepEqual(asked.at(-1), scope, what); assert.equal(given.at(-1), last, `${what}: its name`); };
  const press = async key => { await page.keyboard.press(key); await page.waitForTimeout(40); };
  await bar.waitFor();
  assert.equal(await bar.getByRole('button').count(), 1, 'Closed it has no Stop'); assert.equal(await stop.count(), 0, 'The agent itself does not work');
  assert.match(await bar.innerText(), /Waiting for 2 subagents and 1 command/);
  const bounds = await bar.locator('.activity-summary').evaluate(element => { const [arrow, icon] = [...element.querySelectorAll('svg')].map(svg => svg.getBoundingClientRect().left); return [arrow, icon, element.getBoundingClientRect().width, element.closest('.conversation-activity').getBoundingClientRect().width]; });
  assert.ok(bounds[0] < bounds[1] && bounds[2] > bounds[3] - 4, 'An arrow at the left, and the whole bar opens it');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-waiting-closed.png` });
  await row.click();
  assert.deepEqual(await bar.locator('.background-open > span').allTextContents(), ['Read the guide', 'Look for tests', 'pnpm run dev'], 'A helper that asks comes first, commands last');
  assert.deepEqual(await bar.locator('.background-open > strong').allTextContents(), ['Open question']);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-waiting-open.png` });
  // A helper's own Stop.
  const helper = bar.getByRole('button', { name: 'Stop Look for tests', exact: true }), before = (await sent('stopSubagent')).length;
  await helper.click(); assert.equal((await sent('stopSubagent')).length, before); await hint.getByText('Still running. Click again to stop it.').waitFor();
  if (evidence) await page.screenshot({ path: `${evidence}/fork-second-click.png` });
  await press('Escape'); assert.equal(await hint.count(), 0, 'Escape takes it back'); await helper.click(); await bar.locator('.background-open').last().click(); assert.equal(await hint.count(), 0, 'and so does a press elsewhere');
  await helper.focus(); await press('Enter'); await hint.waitFor(); await press('Enter'); assert.deepEqual((await sent('stopSubagent')).slice(before), [{ threadId: 'thread-one', subagentId: 'tests' }]);
  await bar.locator('.background-bar-row .background-stop').click(); await hint.getByText('Click again to stop them').waitFor(); await bar.locator('.background-bar-row .background-stop').click();
  assert.deepEqual((await sent('interrupt')).at(-1), { threadId: 'thread-one', everything: true });
  await named({ threadId: 'thread-one', everything: true }, 'All of the bar');
  // What began in between is the host's to see: it says so, and the next click asks anew.
  const all = bar.locator('.background-bar-row .background-stop'), refusal = page.getByText('Something new started. Click Stop again to stop it too.'), sentStops = (await sent('interrupt')).length, askedFor = (await names()).asked.length;
  await all.click(); await hint.waitFor(); await page.evaluate(() => { window.__refuseStop = true; window.__replace(window.__work({}, { backgroundWork: { ...window.__work().threads[0].backgroundWork, items: [{ kind: 'command', label: 'pnpm run deploy' }] } })); });
  await bar.getByText('pnpm run deploy').waitFor(); assert.equal((await names()).asked.length, askedFor + 1, 'Only a click names'); await all.click(); await refusal.waitFor(); assert.equal((await sent('interrupt')).length, sentStops + 1); assert.equal(await hint.count(), 0);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-stop-refused.png` });
  await page.evaluate(() => { delete window.__refuseStop; }); await all.click(); await hint.waitFor(); await all.click(); await refusal.waitFor({ state: 'detached' }); await named({ threadId: 'thread-one', everything: true }, 'After a refusal');
  // A name still on its way is waited for.
  await page.evaluate(() => { window.__nameDelay = 400; }); const waited = (await sent('interrupt')).length; await all.click(); await all.click(); assert.equal((await sent('interrupt')).length, waited); await page.waitForFunction(count => window.__requests.filter(({ method }) => method === 'interrupt').length > count, waited); await named({ threadId: 'thread-one', everything: true }, 'A late name'); await page.evaluate(() => { delete window.__nameDelay; });
  await page.evaluate(() => window.__replace(window.__work())); await bar.getByText('pnpm run dev').waitFor();
  await bar.getByRole('button', { name: 'Open question' }).click(); assert.deepEqual((await sent('selectThread')).at(-1), { threadId: 'guide' }); await page.waitForTimeout(100);
  // The agent works again: its Stop leaves the helpers, and theirs in the bar rests.
  await page.evaluate(() => window.__replace(window.__work({}, { status: 'running', activeRunId: 'run-now' }))); await stop.waitFor(); await row.click();
  assert.equal(await bar.locator('.background-bar-row .background-stop').isDisabled(), true);
  const stops = (await sent('interrupt')).length, count = async () => (await sent('interrupt')).length - stops;
  await stop.click(); await hint.getByText('Click again to stop the agent').waitFor(); assert.equal(await count(), 0);
  await stop.click(); await page.waitForTimeout(40); assert.equal(await count(), 1); assert.deepEqual((await sent('interrupt')).at(-1), { threadId: 'thread-one' }); await named({ threadId: 'thread-one' }, 'The agent\'s own turn');
  // An older server: only its background work is left, and it goes with this Stop.
  await page.evaluate(() => window.__replace(window.__work({ stopKeepsHelpers: undefined }))); await stop.click(); await stop.click(); await page.waitForTimeout(40); await named({ threadId: 'thread-one', everything: true }, 'What is left at an older server'); assert.equal(await count(), 2);
  // The session list, which can hide what goes on below by a tag, and the card in the transcript ask for the helper itself.
  await page.evaluate(() => { document.body.dataset.surface = 'sidebar'; window.__replace({ ...window.__work({ stopKeepsHelpers: undefined }), archiveLoaded: true }); });
  const rowStop = page.locator('.subagent-stop[aria-label="Stop subagent Look for tests"]').first(), unfold = page.getByRole('button', { name: /^Expand/ }); for (let i = 0; i < 4 && !await rowStop.count(); i++) { if (await unfold.count()) await unfold.first().click(); const groups = page.locator('.session-task-group:not([open]) > summary', { hasText: 'Subagents' }); if (await groups.count()) await groups.first().click(); await page.waitForTimeout(80); }
  await rowStop.click(); await rowStop.click(); await page.waitForTimeout(40); await named({ threadId: 'thread-one', subagentId: 'tests' }, 'The list'); assert.deepEqual((await sent('stopSubagent')).at(-1), { threadId: 'thread-one', subagentId: 'tests' }); await page.evaluate(() => { document.body.dataset.surface = 'panel'; });
  const at = new Date().toISOString(), before2 = await page.evaluate(() => window.__state.transcript);
  await page.evaluate(({ at }) => window.__replace({ ...window.__work(), transcript: [...window.__state.transcript, { ...window.__fixtures.assistant, key: 'away', stopSubagent: { threadId: 'thread-one', subagentId: 'away' }, item: { ...window.__fixtures.assistant.item, id: 'away', type: 'subagent', subagentId: 'away', title: 'Away', prompt: 'Away', progress: null, result: null, status: 'running', driver: 'codex', providerInstanceId: 'codex', childThreadId: null, startedAt: at, completedAt: null, updatedAt: at } }] }), { at });
  const card = page.getByRole('button', { name: 'Stop subagent Away', exact: true }); await card.click(); await card.click(); await page.waitForTimeout(40); await named({ threadId: 'thread-one', subagentId: 'away' }, 'The card of a helper that has no conversation here'); await page.evaluate(transcript => window.__replace({ transcript }), before2);
  // Escape: first it closes what is open, then it asks, then it stops.
  await page.evaluate(() => window.__replace(window.__work({}, { status: 'running', activeRunId: 'run-escape' })));
  const field = page.getByRole('textbox', { name: 'Message', exact: true }); await field.focus();
  await page.getByRole('button', { name: 'Choose model' }).click(); await press('Escape'); assert.equal(await hint.count(), 0, 'It closed the model list'); await field.focus();
  await press('Escape'); await hint.getByText('Press Escape again to stop').waitFor(); assert.equal(await count(), 2);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-escape.png` });
  await page.waitForTimeout(2_100); assert.equal(await hint.count(), 0, 'Two seconds later it is forgotten');
  // A press that closes something is never one of the two, before or between them.
  await press('Escape'); await hint.waitFor(); await page.getByRole('button', { name: 'Choose model' }).press('Enter'); await page.getByRole('dialog').first().waitFor(); await press('Escape'); assert.equal(await hint.count(), 0, 'A list opened and closed in between takes the first press back');
  await field.focus(); await press('Escape'); await hint.waitFor(); await page.waitForTimeout(2_100);
  await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 600; canvas.getContext('2d').fillRect(0, 0, 900, 600); const image = new Image(); image.className = 'chat-media'; image.id = 'peek'; image.src = canvas.toDataURL(); image.style.cssText = 'position:fixed;left:80px;top:80px;width:120px;z-index:9'; document.body.append(image); });
  await page.mouse.move(20, 20); await page.locator('#peek').hover(); const peek = page.locator('.hover-preview'); await peek.waitFor(); await press('Escape'); assert.equal(await peek.count(), 0); assert.equal(await hint.count(), 0, 'Escape only closed the picture'); assert.equal(await count(), 2);
  await page.evaluate(() => document.querySelector('#peek').remove()); await page.mouse.move(20, 20);
  // The same for whatever else closes on Escape: a picture shown from its chip by the keyboard, the narrow box's own menu, and anything that uses the press itself.
  await field.evaluate(input => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; canvas.getContext('2d').fillRect(0, 0, 40, 40); const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  const chip = page.locator('.composer-attachment .attachment-preview').first(), chipPicture = page.locator('.attachment-peek').first(); await chip.waitFor();
  const between = async (open, isOpen, what) => { await field.focus(); await press('Escape'); await hint.waitFor(); await open(); assert.equal(await isOpen(), true, what); await press('Escape'); assert.equal(await isOpen(), false, what); assert.equal(await hint.count(), 0, `${what} takes the first press back`); assert.equal(await count(), 2, what); await field.focus(); await press('Escape'); await hint.waitFor(); await page.waitForTimeout(2_100); };
  await between(() => chip.focus(), () => chipPicture.isVisible(), 'The picture of a chip');
  await page.evaluate(() => { document.querySelector('.chat-view').insertAdjacentHTML('beforeend', '<button id="closer">Open</button>'); const closer = document.querySelector('#closer'); closer.dataset.open = ''; closer.addEventListener('keydown', event => { if (event.key !== 'Escape' || !('open' in closer.dataset)) return; event.stopPropagation(); delete closer.dataset.open; }); });
  await between(() => page.locator('#closer').focus(), () => page.locator('#closer').evaluate(element => 'open' in element.dataset), 'Something that keeps the press'); await page.evaluate(() => document.querySelector('#closer').remove());
  // The list of commands closes wherever the focus is, and its press is none of the two. The mock answers with commands while this is set.
  const list = page.locator('#composer-suggestions'); await page.evaluate(() => { window.__sideChatFixture = { record: {} }; });
  for (const [where, go] of [['in the text', async () => {}], ['in the list', () => list.getByRole('option').last().focus()], ['on a button', () => page.getByRole('button', { name: 'Choose model' }).focus()]]) {
    await field.fill('/'); await list.getByRole('option').first().waitFor(); await go(); await press('Escape'); assert.equal(await list.count(), 0, `Escape closes the list, with the focus ${where}`); assert.equal(await hint.count(), 0, where); if (where !== 'on a button') assert.equal(await field.evaluate(input => document.activeElement === input), true, where); assert.equal(await count(), 2, where); await field.fill('');
  }
  await page.evaluate(() => { delete window.__sideChatFixture; });
  await page.locator('.composer-attachment .remove-attachment').first().click(); await chip.waitFor({ state: 'detached' }); await field.focus();
  await press('Escape'); await press('Escape'); assert.equal(await count(), 3); await named({ threadId: 'thread-one' }, 'Escape twice');
  // An older server would stop the helpers too, so Escape does nothing there; and one click is enough where the user chose that.
  await page.evaluate(() => window.__replace(window.__work({ stopKeepsHelpers: undefined, oneClickStops: true }, { status: 'running', activeRunId: 'run-old' })));
  await field.focus(); await press('Escape'); assert.equal(await hint.count(), 0); const unasked = (await names()).asked.length; await stop.click(); await page.waitForTimeout(40); assert.equal(await count(), 4); const one = await names(); assert.deepEqual([one.asked.length, one.given.at(-1)], [unasked, undefined], 'One click names nothing');
  await page.evaluate(state => window.__replace({ fork: undefined, tasks: undefined, queue: undefined, acknowledgedWorking: undefined, ...state }), original); await page.setViewportSize(viewport);
  console.log('PASS: the bar for waiting work, a helper\'s own Stop, second clicks that forget, and Escape pressed twice.');
}
