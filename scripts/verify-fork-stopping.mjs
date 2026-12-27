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
  const sent = method => page.evaluate(method => window.__requests.filter(request => request.method === method).map(request => request.params), method);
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
  // What was clicked for this list never stops another one.
  const all = bar.locator('.background-bar-row .background-stop'), sentStops = (await sent('interrupt')).length;
  await all.click(); await hint.waitFor(); await page.evaluate(() => window.__replace(window.__work({}, { backgroundWork: { ...window.__work().threads[0].backgroundWork, taskKey: 'deploy', items: [{ kind: 'command', label: 'pnpm run deploy' }, ...window.__work().threads[0].backgroundWork.items.slice(1)] } })));
  await bar.getByText('pnpm run deploy').waitFor(); assert.equal(await hint.count(), 0, 'Another list asks again'); await all.click(); assert.equal((await sent('interrupt')).length, sentStops); await press('Escape');
  await page.evaluate(() => window.__replace(window.__work())); await bar.getByText('pnpm run dev').waitFor();
  // Also when it reads the same: another task with the same words, or one beyond those that are listed.
  const tasks = key => page.evaluate(key => window.__replace(window.__work({}, { backgroundWork: { ...window.__work().threads[0].backgroundWork, taskKey: key } })), key);
  await tasks('one'); await all.click(); await hint.waitFor(); await tasks('one'); await page.waitForTimeout(60); assert.equal(await hint.count(), 1, 'The same tasks'); await tasks('two'); await gone(); await all.click(); assert.equal((await sent('interrupt')).length, sentStops); await press('Escape');
  await bar.getByRole('button', { name: 'Open question' }).click(); assert.deepEqual((await sent('selectThread')).at(-1), { threadId: 'guide' }); await page.waitForTimeout(100);
  // The agent works again: its Stop leaves the helpers, and theirs in the bar rests.
  await page.evaluate(() => window.__replace(window.__work({}, { status: 'running', activeRunId: 'run-now' }))); await stop.waitFor(); await row.click();
  assert.equal(await bar.locator('.background-bar-row .background-stop').isDisabled(), true);
  const stops = (await sent('interrupt')).length, count = async () => (await sent('interrupt')).length - stops;
  await stop.click(); await hint.getByText('Click again to stop the agent').waitFor(); assert.equal(await count(), 0);
  // What was clicked for one turn never stops the next one.
  await page.evaluate(() => window.__replace(window.__work({}, { status: 'running', activeRunId: 'run-next' }))); await gone();
  await stop.click(); await stop.click(); assert.equal(await count(), 1); assert.deepEqual((await sent('interrupt')).at(-1), { threadId: 'thread-one' });
  // An older server: only its background work is left, and it goes with this Stop. Other work asks again.
  const older = (key, more = {}) => page.evaluate(({ key, more }) => window.__replace(window.__work({ stopKeepsHelpers: undefined }, { backgroundWork: { ...window.__work().threads[0].backgroundWork, taskKey: key }, ...more })), { key, more }), asksAgain = async what => { await gone(); const sum = await count(); await stop.click(); await page.waitForTimeout(40); assert.equal(await count(), sum, what); await press('Escape'); };
  await older('one'); await stop.click(); await hint.waitFor(); await older('one'); await page.waitForTimeout(60); assert.equal(await hint.count(), 1, 'The same work'); await older('two'); await asksAgain('Other work');
  await older('two', { status: 'running', activeRunId: 'run-with' }); await stop.click(); await hint.waitFor(); await older('three', { status: 'running', activeRunId: 'run-with' }); await asksAgain('Other work beside the turn');
  // A helper that began something else since the first click is not stopped by the second.
  const turned = run => page.evaluate(run => { const next = window.__work(); window.__replace({ ...next, threads: next.threads.map(thread => thread.id === 'tests' ? { ...thread, activeRunId: run } : thread) }); }, run), stopped = async () => (await sent('stopSubagent')).length;
  await turned('run-a'); if (await row.count() && await bar.locator('.background-bar-list').count() === 0) await row.click(); await helper.click(); await hint.waitFor(); const asOf = await stopped(); await turned('run-b'); await gone(); await helper.click(); assert.equal(await stopped(), asOf, 'The helper\'s next turn'); await press('Escape');
  // The same in the session list, whatever changed in it: the helper's turn, its tasks, or a helper of its own.
  await press('Escape'); await page.evaluate(() => { document.body.dataset.surface = 'sidebar'; }); const listed = (own = {}, below = 'run-deep') => page.evaluate(({ own, below }) => { const next = window.__work({ stopKeepsHelpers: undefined }), tests = { ...next.threads.find(({ id }) => id === 'tests'), ...own }; window.__replace({ ...next, archiveLoaded: true, threads: [...next.threads.filter(({ id }) => id !== 'tests'), tests, { ...tests, id: 'deep', title: 'Deep', parentThreadId: 'tests', activeRunId: below, stopSubagent: undefined, backgroundWork: undefined }] }); }, { own, below });
  await listed(); const rowStop = page.locator('.subagent-stop[aria-label="Stop subagent Look for tests"]').first(), unfold = page.getByRole('button', { name: /^Expand/ }); for (let i = 0; i < 4 && !await rowStop.count(); i++) { if (await unfold.count()) await unfold.first().click(); const groups = page.locator('.session-task-group:not([open]) > summary', { hasText: 'Subagents' }); if (await groups.count()) await groups.first().click(); await page.waitForTimeout(80); }
  const work = key => ({ backgroundWork: { subagents: 0, monitors: 0, tasks: 1, commands: 0, holdsCompletion: true, startedAt: null, taskKey: key } });
  for (const [what, from, to] of [['its turn', [{ activeRunId: 'a' }], [{ activeRunId: 'b' }]], ['its tasks', [work('a')], [work('b')]], ['its own helper', [{}, 'a'], [{}, 'b']]]) {
    await listed(...from); await page.waitForTimeout(60); await rowStop.click(); await hint.waitFor(); const sum = await stopped(); await listed(...to); await gone(); await rowStop.click(); await page.waitForTimeout(40); assert.equal(await stopped(), sum, `The list: ${what}`); await press('Escape');
  }
  await rowStop.click(); await rowStop.click(); assert.deepEqual((await sent('stopSubagent')).at(-1), { threadId: 'thread-one', subagentId: 'tests' }); await page.evaluate(() => { document.body.dataset.surface = 'panel'; });
  // Escape: first it closes what is open, then it asks, then it stops.
  await page.evaluate(() => window.__replace(window.__work({}, { status: 'running', activeRunId: 'run-escape' })));
  const field = page.getByRole('textbox', { name: 'Message', exact: true }); await field.focus();
  await page.getByRole('button', { name: 'Choose model' }).click(); await press('Escape'); assert.equal(await hint.count(), 0, 'It closed the model list'); await field.focus();
  await press('Escape'); await hint.getByText('Press Escape again to stop').waitFor(); assert.equal(await count(), 1);
  if (evidence) await page.screenshot({ path: `${evidence}/fork-escape.png` });
  await page.waitForTimeout(2_100); assert.equal(await hint.count(), 0, 'Two seconds later it is forgotten');
  // A press that closes something is never one of the two, before or between them.
  await press('Escape'); await hint.waitFor(); await page.getByRole('button', { name: 'Choose model' }).press('Enter'); await page.getByRole('dialog').first().waitFor(); await press('Escape'); assert.equal(await hint.count(), 0, 'A list opened and closed in between takes the first press back');
  await field.focus(); await press('Escape'); await hint.waitFor(); await page.waitForTimeout(2_100);
  await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 600; canvas.getContext('2d').fillRect(0, 0, 900, 600); const image = new Image(); image.className = 'chat-media'; image.id = 'peek'; image.src = canvas.toDataURL(); image.style.cssText = 'position:fixed;left:80px;top:80px;width:120px;z-index:9'; document.body.append(image); });
  await page.mouse.move(20, 20); await page.locator('#peek').hover(); const peek = page.locator('.hover-preview'); await peek.waitFor(); await press('Escape'); assert.equal(await peek.count(), 0); assert.equal(await hint.count(), 0, 'Escape only closed the picture'); assert.equal(await count(), 1);
  await page.evaluate(() => document.querySelector('#peek').remove()); await page.mouse.move(20, 20);
  // The same for whatever else closes on Escape: a picture shown from its chip by the keyboard, the narrow box's own menu, and anything that uses the press itself.
  await field.evaluate(input => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = 40; canvas.getContext('2d').fillRect(0, 0, 40, 40); const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))], 'shot.png', { type: 'image/png' })); input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); });
  const chip = page.locator('.composer-attachment .attachment-preview').first(), chipPicture = page.locator('.attachment-peek').first(); await chip.waitFor();
  const between = async (open, isOpen, what) => { await field.focus(); await press('Escape'); await hint.waitFor(); await open(); assert.equal(await isOpen(), true, what); await press('Escape'); assert.equal(await isOpen(), false, what); assert.equal(await hint.count(), 0, `${what} takes the first press back`); assert.equal(await count(), 1, what); await field.focus(); await press('Escape'); await hint.waitFor(); await page.waitForTimeout(2_100); };
  await between(() => chip.focus(), () => chipPicture.isVisible(), 'The picture of a chip');
  await page.evaluate(() => { document.querySelector('.chat-view').insertAdjacentHTML('beforeend', '<button id="closer">Open</button>'); const closer = document.querySelector('#closer'); closer.dataset.open = ''; closer.addEventListener('keydown', event => { if (event.key !== 'Escape' || !('open' in closer.dataset)) return; event.stopPropagation(); delete closer.dataset.open; }); });
  await between(() => page.locator('#closer').focus(), () => page.locator('#closer').evaluate(element => 'open' in element.dataset), 'Something that keeps the press'); await page.evaluate(() => document.querySelector('#closer').remove());
  // The list of commands closes wherever the focus is, and its press is none of the two. The mock answers with commands while this is set.
  const list = page.locator('#composer-suggestions'); await page.evaluate(() => { window.__sideChatFixture = { record: {} }; });
  for (const [where, go] of [['in the text', async () => {}], ['in the list', () => list.getByRole('option').last().focus()], ['on a button', () => page.getByRole('button', { name: 'Choose model' }).focus()]]) {
    await field.fill('/'); await list.getByRole('option').first().waitFor(); await go(); await press('Escape'); assert.equal(await list.count(), 0, `Escape closes the list, with the focus ${where}`); assert.equal(await hint.count(), 0, where); if (where !== 'on a button') assert.equal(await field.evaluate(input => document.activeElement === input), true, where); assert.equal(await count(), 1, where); await field.fill('');
  }
  await page.evaluate(() => { delete window.__sideChatFixture; });
  await page.locator('.composer-attachment .remove-attachment').first().click(); await chip.waitFor({ state: 'detached' }); await field.focus();
  await press('Escape'); await press('Escape'); assert.equal(await count(), 2);
  // An older server would stop the helpers too, so Escape does nothing there; and one click is enough where the user chose that.
  await page.evaluate(() => window.__replace(window.__work({ stopKeepsHelpers: undefined, oneClickStops: true }, { status: 'running', activeRunId: 'run-old' })));
  await field.focus(); await press('Escape'); assert.equal(await hint.count(), 0); await stop.click(); assert.equal(await count(), 3);
  await page.evaluate(state => window.__replace({ fork: undefined, tasks: undefined, queue: undefined, acknowledgedWorking: undefined, ...state }), original); await page.setViewportSize(viewport);
  console.log('PASS: the bar for waiting work, a helper\'s own Stop, second clicks that forget, and Escape pressed twice.');
}
