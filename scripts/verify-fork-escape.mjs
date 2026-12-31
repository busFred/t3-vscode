import assert from 'node:assert/strict';

/**
 * Escape twice stops the agent only while the user just writes. Every button of the header and round the message box is pressed: whatever it
 * opens, two presses in the message box after it stop nothing. So a new button is covered too.
 */
export async function verifyForkEscape(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true }), hint = page.locator('.harm-hint');
  const stops = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'interrupt').length), key = async name => { await page.keyboard.press(name); await page.waitForTimeout(30); };
  const pose = (more = {}) => page.evaluate(more => { const id = window.__state.activeThreadId, at = new Date().toISOString();
    window.__replace({ fork: { window: 'one', groups: [], stopKeepsHelpers: true, columns: window.__state.fork?.columns }, pending: { approvals: [], userInputs: [], secrets: [] }, tasks: { steps: [{ text: 'First', status: 'running' }, { text: 'Second', status: 'pending' }] }, scheduledTasks: { tasks: [], loading: false, error: null },
      queue: { entries: [{ runId: 'queued', text: 'Later', attachmentNames: [] }], held: false, canReorder: true, canSendNow: false, canSteer: false, activeRunId: null, together: { choices: ['all', 'mine', 'agents'], now: 'start' } }, drafts: [{ id: 'kept', preview: 'Kept', fileCount: 0, sendAt: null, isSending: false, error: null, revision: 1, createdAt: at }],
      threads: window.__state.threads.map(thread => thread.id === id ? { ...thread, status: 'running', activeRunId: `run-escape-${window.__turn = (window.__turn ?? 0) + 1}`, backgroundWork: { subagents: 1, monitors: 0, tasks: 0, commands: 0, holdsCompletion: true, startedAt: at, title: 'Waiting for 1 subagent', items: [{ kind: 'subagent', label: 'Look' }] } } : thread), ...more }); }, more);
  await page.setViewportSize({ width: 1000, height: 760 }); await page.evaluate(() => { window.__sideChatFixture = { record: {} }; });
  const fresh = async () => { await page.mouse.move(500, 300); await page.mouse.click(500, 300); await key('Escape'); await key('Escape'); for (const open of await page.locator('.queue-section .activity-summary[aria-expanded="false"], .background-bar .activity-summary[aria-expanded="true"], .tasks-section .activity-summary[aria-expanded="true"], .drafts-section .activity-summary[aria-expanded="true"], .chat-header [aria-label="Find in session"][aria-expanded="true"], .queue-editor .btn:first-child').all()) await open.click(); await pose(); await message.fill(''); await message.focus(); await page.waitForTimeout(40); };
  await pose(); await message.fill(''); await message.focus();
  // The turn before was stopped and says so until the new one is drawn; a press that comes earlier means nothing.
  const stopsNow = async what => { await page.getByRole('button', { name: 'Stop generation', exact: true }).first().waitFor(); sum = await stops(); await message.focus(); await key('Escape'); await hint.waitFor(); await key('Escape'); assert.equal(await stops(), sum + 1, what); };
  // First, that it does stop: with the queue, the tasks and the formatting shown, which are parts of the page.
  let sum; await page.locator('.tasks-section .activity-summary').click(); await stopsNow('It stops the agent');
  await page.locator('.tasks-section .activity-summary').click(); await page.locator('.drafts-section .activity-summary').click(); await pose(); await stopsNow('It stops the agent with the drafts shown'); await page.locator('.drafts-section .activity-summary').click();
  const all = page.locator('.chat-header button, .composer-dock button, .composer-dock summary'), labels = () => all.evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label') ?? button.textContent.trim()));
  await fresh(); const names = await labels(), opened = [], wrong = [], rested = [], own = /queued messages$|^(Collapse|Expand) drafts$|^(Collapse|Expand) to-do list|^All formatting$/;
  for (const [index, name] of names.entries()) {
    await fresh();
    const at = (await labels()).flatMap((label, at) => label === name ? [at] : [])[names.slice(0, index).filter(other => other === name).length], button = all.nth(at);
    assert.ok(at !== undefined, `${name} is there again`); if (await button.isDisabled() || !await button.isVisible()) { rested.push(name); continue; }
    await page.evaluate(() => { window.__before = new Set(document.querySelectorAll('*')); }); await button.click(); await page.waitForTimeout(120); await message.focus({ timeout: 1_000 }).catch(() => {}); await page.waitForTimeout(40);
    const more = await page.evaluate(() => [...document.querySelectorAll('body *:not(script, style, svg *, .harm-hint)')].filter(part => !window.__before.has(part) && part.getClientRects().length && !part.closest('.composer-field, .composer-chips, .transcript-list')).length); if (!more || own.test(name)) continue;
    opened.push(name); sum = await stops(); await key('Escape'); await key('Escape'); if (await stops() !== sum) wrong.push(name);
  }
  assert.deepEqual(wrong, [], 'Two presses after these stopped the agent');
  for (const known of [/^Scheduled tasks/, /^Find in session/, /^History/, /^Thread actions/, /^Choose model/, /^Edit queued/]) assert.ok(opened.some(name => known.test(name)), `${known} opens something: ${opened}`);
  await fresh();
  // What waits or is asked elsewhere, and a focus that is not in a text box.
  const quiet = async (what, open, close = async () => {}) => { await fresh(); await open(); await page.waitForTimeout(60); sum = await stops(); await key('Escape'); await key('Escape'); assert.equal(await stops(), sum, what); await close(); };
  const waits = { approvals: [{ requestId: 'a', requestKind: 'command', createdAt: new Date().toISOString(), detail: 'ls', responseCapability: 'live' }], secrets: [{ turnItemId: 's', label: 'Token', reason: 'To sign in', delivery: 'secretRef' }], childRequests: [{ threadId: 'helper', title: 'Helper', requestId: 'c', kind: 'command' }] };
  for (const [kind, cards] of Object.entries(waits)) await quiet(`${kind}: one waits`, async () => {
    await pose({ pending: { approvals: [], userInputs: [], secrets: [], ...(kind === 'childRequests' ? {} : { [kind]: cards }) }, childRequests: kind === 'childRequests' ? cards : [] }); await message.focus(); assert.equal(await page.locator('.pending-requests > *').count(), 1, `${kind} is drawn`);
  }, () => pose({ childRequests: [] }));
  const rows = await page.evaluate(() => window.__state.transcript);
  await quiet('A request to link a machine waits', async () => { await page.evaluate(() => { const row = window.__fixtures.assistant; window.__replace({ transcript: [...window.__state.transcript, { ...row, key: 'link', item: { ...row.item, id: 'link', type: 'link_request', reason: 'To work there', url: 'https://build.example', linkStatus: 'pending', ordinal: 9_000 } }] }); }); await page.getByRole('button', { name: 'Decline' }).waitFor(); await message.focus(); }, () => page.evaluate(rows => window.__replace({ transcript: rows }), rows));
  await quiet('The focus is on a button', () => page.getByRole('button', { name: 'Choose model' }).focus());
  await quiet('The focus is nowhere', () => page.evaluate(() => document.activeElement.blur()));
  await quiet('Something else stands over the page', () => page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div id="other" style="position:fixed;top:0;left:0">Other</div>')), () => page.evaluate(() => document.querySelector('#other').remove()));
  // The drawer closes on Escape, from where the focus is.
  await fresh(); await page.getByRole('button', { name: 'Scheduled tasks', exact: true }).click(); await page.locator('.chat-scheduled-drawer').waitFor(); await message.focus(); await key('Escape'); assert.equal(await page.locator('.chat-scheduled-drawer').count(), 0); assert.equal(await hint.count(), 0);
  await fresh(); await stopsNow('And it still stops at the end');
  await page.evaluate(state => { delete window.__sideChatFixture; window.__replace({ fork: undefined, tasks: undefined, queue: undefined, drafts: undefined, scheduledTasks: undefined, ...state }); }, original); await page.setViewportSize(viewport);
  console.log(`PASS: Escape twice stops only while the user just writes; pressed: ${names.length} buttons, opened: ${opened.join(', ')}; at rest: ${rested.join(', ')}.`);
}
