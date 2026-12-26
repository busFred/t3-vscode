import assert from 'node:assert/strict';

/** "Needs you" and named sections in Sessions, with the fields the host sends while fork features are on and off. */
export async function verifyForkSessions(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, surface: document.body.dataset.surface, className: document.body.className }));
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 820 });
  await page.evaluate(() => {
    const base = { ...window.__state.threads[0], pinned: false, pinOrderKey: null, settled: false, archived: false, parentThreadId: null, relationshipToParent: null, pendingRuntimeRequest: null, sideChatAttention: undefined, remoteSubagents: [], runningSubagentCount: 0, tags: [] };
    const ago = minutes => new Date(Date.now() - minutes * 60_000).toISOString();
    const asks = (minutes, kind) => ({ pendingRuntimeRequest: { id: `ask-${minutes}`, kind: kind === 'input' ? 'user_input' : 'command', createdAt: ago(minutes) }, request: { kind, since: ago(minutes) } });
    const thread = (id, title, minutes, fields = {}) => ({ ...base, id, title, lastActiveAt: ago(minutes), ...fields });
    const threads = [
      thread('lead', 'Plan the release', 3, { section: { key: 'rel' }, rawTag: 'section:rel' }),
      thread('installer', 'Check the installer', 6, { section: { key: 'rel', name: 'Testing' }, rawTag: 'section:rel/Testing', pinned: true, pinOrderKey: 'a' }),
      thread('upgrade', 'Check the upgrade', 40, { section: { key: 'rel', name: 'Testing' }, rawTag: 'section:rel/Testing', settled: true }),
      thread('notes', 'Write the notes', 22, { section: { key: 'rel', name: 'Writing' }, rawTag: 'section:rel/Writing' }),
      thread('approve', 'Update the packages', 8, asks(8, 'approval')), thread('color', 'Pick a color', 25, { ...asks(25, 'input'), pinned: true, pinOrderKey: 'b' }),
      thread('pin', 'Pinned work', 90, { pinned: true, pinOrderKey: 'c', tags: ['work'] }), thread('search', 'Speed up the search', 15),
    ];
    window.__forkThreads = on => threads.map(({ rawTag, section, request, ...rest }) => on ? { ...rest, ...(section ? { section } : {}), ...(request ? { request } : {}) } : { ...rest, tags: [...rest.tags, ...(rawTag ? [rawTag] : [])] });
    document.body.dataset.surface = 'sidebar'; document.body.className = 'vscode-dark';
    window.__replace({ activeThreadId: 'search', archiveLoaded: true, threads: window.__forkThreads(false) });
  });
  const list = page.locator('.session-list'), row = id => list.locator(`.thread[data-thread-id="${id}"]`);
  const order = () => list.locator('.thread').evaluateAll(rows => rows.filter(entry => entry.checkVisibility()).map(entry => entry.dataset.threadId));
  const inside = (name, id) => list.locator('.session-task-group').filter({ has: page.locator(':scope > summary', { hasText: new RegExp(`^${name}`) }) }).last().locator(`.thread[data-thread-id="${id}"]`);
  // Off: one flat list with the labels as ordinary tags.
  await row('lead').waitFor();
  assert.deepEqual(await order(), ['installer', 'color', 'pin', 'lead', 'approve', 'search', 'notes']);
  assert.equal(await list.getByText('Needs you').count(), 0);
  assert.equal(await list.getByText('section:rel/Testing', { exact: true }).count(), 1);
  assert.equal(await list.locator('.session-task-group').count(), 0);
  // On, without a reload.
  await page.evaluate(() => window.__replace({ threads: window.__forkThreads(true) }));
  await list.getByRole('heading', { name: 'Needs you 2', exact: true }).waitFor();
  assert.deepEqual(await order(), ['color', 'approve', 'pin', 'lead', 'installer', 'notes', 'search']);
  assert.equal(await page.getByText(/^section:/).count(), 0);
  assert.deepEqual(await list.locator('.pin-grip').evaluateAll(grips => grips.map(grip => grip.getAttribute('aria-label'))), ['Reorder pinned thread Pinned work']);
  assert.deepEqual(await list.locator('.session-expanded-groups > details').evaluateAll(groups => groups.map(group => [group.firstChild.textContent, group.open])), [['Testing1', true], ['Writing1', true], ['Subagents0', false], ['Scheduled tasks0', false]]);
  await inside('Testing', 'installer').waitFor(); await inside('Writing', 'notes').waitFor();
  await list.locator('summary').filter({ hasText: /^Settled/ }).click(); await inside('Testing', 'upgrade').waitFor();
  if (evidence) await page.screenshot({ path: `${evidence}/fork-sessions-dark.png` });
  // A session that is answered keeps the keyboard focus while it moves back to its own place.
  await row('approve').focus();
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(({ request, ...thread }) => thread.id === 'approve' ? { ...thread, pendingRuntimeRequest: null } : { ...thread, ...(request ? { request } : {}) }) }));
  await list.getByRole('heading', { name: 'Needs you 1', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.threadId), 'approve');
  // A member that asks brings its owner up, and the owner's row says why.
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'notes' ? { ...thread, request: { kind: 'input', since: new Date(0).toISOString() }, pendingRuntimeRequest: { id: 'n', kind: 'user_input', createdAt: new Date(0).toISOString() } } : thread) }));
  await row('lead').getByText('Writing needs input', { exact: true }).waitFor();
  assert.deepEqual((await order()).slice(0, 2), ['lead', 'installer']);
  // Closing the owner holds, here with the keyboard.
  const toggle = list.getByRole('button', { name: 'Collapse session of Plan the release', exact: true });
  await toggle.focus(); await page.keyboard.press('Enter');
  await row('installer').waitFor({ state: 'detached' });
  await page.evaluate(() => window.__replace({ threads: window.__forkThreads(true) }));
  await list.getByRole('heading', { name: 'Needs you 2', exact: true }).waitFor();
  assert.equal(await row('installer').count(), 0);
  // Search keeps the owner and section above a match, and has no "Needs you".
  await page.getByRole('textbox', { name: 'Search threads' }).fill('Check the upgrade');
  await inside('Testing', 'upgrade').waitFor();
  assert.deepEqual(await order(), ['lead', 'upgrade']);
  assert.equal(await list.getByText('Needs you').count(), 0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await list.getByRole('button', { name: 'Expand session of Plan the release', exact: true }).click();
  // A member stays listed when the tag filter hides its owner; the filter offers no section labels.
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'notes' ? { ...thread, tags: ['work'] } : thread) }));
  await page.getByRole('button', { name: 'Filter by tag', exact: true }).click();
  const filter = page.getByRole('menu', { name: 'Filter sessions by tag' });
  assert.deepEqual(await filter.getByRole('menuitemcheckbox').allTextContents(), ['work']);
  await filter.getByRole('menuitemcheckbox', { name: 'work' }).click();
  assert.deepEqual(await order(), ['pin', 'notes']);
  await filter.getByRole('menuitem', { name: 'Clear' }).click(); await page.keyboard.press('Escape');
  // The way out of a section, on members only.
  await row('notes').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from section', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.__requests.findLast(request => request.method === 'threadAction').params), { threadId: 'notes', action: 'leave-section' });
  await row('lead').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename thread', exact: true }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Remove from section', exact: true }).count(), 0);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__replace({ threads: window.__forkThreads(false) }));
  await list.getByText('section:rel/Testing', { exact: true }).first().waitFor();
  assert.equal(await list.getByText('Needs you').count(), 0);
  await page.setViewportSize(viewport);
  await page.evaluate(({ state, surface, className }) => { document.body.className = className; if (surface === undefined) delete document.body.dataset.surface; else document.body.dataset.surface = surface; window.__replace(state); }, original);
  console.log('PASS: Needs you and named sections, on and off without a reload; order, focus, closing, search, tag filter and Remove from section.');
}
