import assert from 'node:assert/strict';

/** The order of the list, named sections, projects, workspaces and worktrees in the sidebar, with the fields the host sends while fork features are on and off. */
export async function verifyForkSessions(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, surface: document.body.dataset.surface, className: document.body.className }));
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 820 });
  const fill = () => {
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
    window.__replace({ activeThreadId: 'search', archiveLoaded: true, threads: window.__forkThreads(false), fork: undefined });
    window.__on = { window: 'one', groups: [{ id: 'p', title: 't3-vscode', projectIds: ['project-one'], newChatIn: 'project-one' }] };
  };
  await page.evaluate(fill);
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
  await page.evaluate(() => window.__replace({ threads: window.__forkThreads(true), fork: window.__on }));
  const waiting = list.locator('.session-tree-node.waiting'), waits = count => page.waitForFunction(count => document.querySelectorAll('.session-list .session-tree-node.waiting').length === count, count);
  await waits(2);
  assert.equal(await list.getByText('Needs you').count(), 0);
  // Every session starts closed, and only its arrow opens it. A closed one says that the chat shown is inside.
  assert.deepEqual(await order(), ['color', 'approve', 'pin', 'lead', 'search']);
  const holds = id => page.locator('.session-tree-row.holds-active').evaluateAll(rows => rows.map(row => row.querySelector('.thread').dataset.threadId)).then(ids => assert.deepEqual(ids, id ? [id] : []));
  await holds(); await page.evaluate(() => window.__replace({ activeThreadId: 'installer' })); await page.locator('.session-tree-row.holds-active').waitFor(); await holds('lead');
  assert.deepEqual(await order(), ['color', 'approve', 'pin', 'lead', 'search'], 'Showing a chat opens nothing'); assert.match(await row('lead').getAttribute('aria-description'), /The open chat is inside/);
  const colors = await page.evaluate(() => { const probe = document.createElement('i'); document.body.append(probe); const read = value => { probe.style.background = value; return getComputedStyle(probe).backgroundColor; }; const result = [getComputedStyle(document.querySelector('.holds-active')).backgroundColor, read('var(--sidebar-row-active)'), read('var(--vscode-list-activeSelectionBackground, #0000)')]; probe.remove(); return result; });
  assert.equal(colors[0], colors[1]); assert.notEqual(colors[0], colors[2], 'Weaker than the chat itself');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-sessions-closed.png` });
  await list.getByRole('button', { name: 'Expand session of Plan the release', exact: true }).click(); await row('installer').waitFor(); await holds();
  await page.evaluate(() => window.__replace({ activeThreadId: 'search' }));
  assert.deepEqual(await order(), ['color', 'approve', 'pin', 'lead', 'installer', 'notes', 'search']);
  assert.equal(await page.getByText(/^section:/).count(), 0);
  assert.equal(await list.locator('.pin-grip').count(), 0);
  assert.deepEqual(await list.locator('.session-expanded-groups > details').evaluateAll(groups => groups.map(group => [group.firstChild.textContent, group.open])), [['Testing1', true], ['Writing1', true], ['Subagents0', false], ['Scheduled tasks0', false]]);
  await inside('Testing', 'installer').waitFor(); await inside('Writing', 'notes').waitFor();
  await list.locator('summary').filter({ hasText: /^Settled/ }).click(); await inside('Testing', 'upgrade').waitFor();
  if (evidence) await page.screenshot({ path: `${evidence}/fork-sessions-dark.png` });
  // A session that is answered keeps the keyboard focus while it moves back to its own place.
  await row('approve').focus();
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(({ request, ...thread }) => thread.id === 'approve' ? { ...thread, pendingRuntimeRequest: null } : { ...thread, ...(request ? { request } : {}) }) }));
  await waits(1);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.threadId), 'approve');
  // A member that asks brings its owner up, and the owner's row says why.
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'notes' ? { ...thread, request: { kind: 'input', since: new Date(0).toISOString() }, pendingRuntimeRequest: { id: 'n', kind: 'user_input', createdAt: new Date(0).toISOString() } } : thread) }));
  await row('lead').getByText('Writing needs input', { exact: true }).waitFor();
  assert.deepEqual((await order()).slice(0, 2), ['lead', 'installer'], 'It stays open up there');
  // Closing the owner holds, here with the keyboard.
  const toggle = list.getByRole('button', { name: 'Collapse session of Plan the release', exact: true });
  await toggle.focus(); await page.keyboard.press('Enter');
  await row('installer').waitFor({ state: 'detached' });
  await page.evaluate(() => window.__replace({ threads: window.__forkThreads(true) }));
  await waits(2);
  assert.equal(await row('installer').count(), 0, 'and closed on its way back');
  // Search keeps the owner and section above a match, and has no "Needs you".
  await page.getByRole('textbox', { name: 'Search threads' }).fill('Check the upgrade');
  await inside('Testing', 'upgrade').waitFor();
  assert.deepEqual(await order(), ['lead', 'upgrade']);
  assert.equal(await waiting.count(), 0);
  // The arrow and the group say what is found, and change nothing meanwhile.
  await list.getByRole('button', { name: 'Collapse session of Plan the release', exact: true }).click(); await list.locator('summary').filter({ hasText: /^Testing/ }).click(); await inside('Testing', 'upgrade').waitFor();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await row('installer').waitFor({ state: 'detached' }); assert.equal(await list.getByRole('button', { name: 'Expand session of Plan the release', exact: true }).count(), 1, 'A search opens it only while it is there');
  await list.getByRole('button', { name: 'Expand session of Plan the release', exact: true }).click();
  // A member stays listed when the tag filter hides its owner; the filter offers no section labels.
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'notes' ? { ...thread, tags: ['work'] } : thread) }));
  await page.getByRole('button', { name: 'Filter by tag', exact: true }).click();
  const filter = page.getByRole('menu', { name: 'Filter sessions by tag' });
  assert.deepEqual(await filter.getByRole('menuitemcheckbox').allTextContents(), ['work']);
  await filter.getByRole('menuitemcheckbox', { name: 'work' }).click();
  assert.deepEqual(await order(), ['pin', 'notes']);
  await filter.getByRole('menuitem', { name: 'Clear' }).click(); await page.keyboard.press('Escape');
  // A filter that hits a member under its owner shows it, for as long as it is on.
  await list.getByRole('button', { name: 'Collapse session of Plan the release', exact: true }).click(); await row('installer').waitFor({ state: 'detached' });
  await page.evaluate(() => window.__replace({ threads: window.__state.threads.map(thread => thread.id === 'lead' ? { ...thread, tags: ['work'] } : thread) }));
  await page.getByRole('button', { name: 'Filter by tag', exact: true }).click(); await filter.getByRole('menuitemcheckbox', { name: 'work' }).click(); await inside('Writing', 'notes').waitFor(); assert.deepEqual(await order(), ['pin', 'lead', 'notes']);
  await filter.getByRole('menuitem', { name: 'Clear' }).click(); await page.keyboard.press('Escape'); await row('notes').waitFor({ state: 'detached' }); await list.getByRole('button', { name: 'Expand session of Plan the release', exact: true }).click();
  // The way out of a section, on members only.
  await row('notes').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from section', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.__requests.findLast(request => request.method === 'threadAction').params), { threadId: 'notes', action: 'leave-section' });
  await row('lead').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename thread', exact: true }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Remove from section', exact: true }).count(), 0);
  await page.keyboard.press('Escape');
  await verifyKept(page, fill);
  await verifyPins(page, list, row);
  await verifyWindows(page, list, evidence);
  await verifyCollapse(page, list);
  await page.getByRole('tab', { name: 'Sessions' }).click();
  await page.evaluate(() => window.__replace({ threads: window.__forkThreads(false), fork: undefined }));
  await list.getByText('section:rel/Testing', { exact: true }).first().waitFor();
  assert.deepEqual(await page.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.firstChild.textContent.trim())), ['Sessions', 'Worktrees', 'Scheduled']);
  assert.equal(await list.locator('.session-tree-node.waiting, .tree-row').count(), 0);
  await page.setViewportSize(viewport);
  await page.evaluate(({ state, surface, className }) => { document.body.className = className; if (surface === undefined) delete document.body.dataset.surface; else document.body.dataset.surface = surface; window.__replace(state); }, original);
  console.log('PASS: waiting, pinned and other sessions with named sections, on and off without a reload; order, focus, closing, search, tag filter, Remove from section, moving pins, tabs per window, projects, workspaces and the tree of worktrees.');
}

const last = (page, method) => page.evaluate(method => window.__requests.findLast(request => request.method === method)?.params, method);
/** Pinned rows move by dragging the row itself, by Alt and the arrow keys, and from the menu. */
async function verifyPins(page, list, row) {
  await page.evaluate(() => window.__replace({ threads: ['x', 'y', 'z'].map(id => ({ ...window.__forkThreads(true)[6], id, title: `Pin ${id}`, pinOrderKey: id })) }));
  const pin = id => list.locator('.session-tree-node.pinned > .session-tree-row').filter({ has: page.locator(`[data-thread-id="${id}"]`) });
  await pin('x').dragTo(pin('z'), { targetPosition: { x: 60, y: 28 } });
  assert.deepEqual(await last(page, 'reorderPins'), { threadId: 'x', beforeThreadId: null });
  await pin('z').dragTo(pin('y'), { targetPosition: { x: 60, y: 3 } });
  assert.deepEqual(await last(page, 'reorderPins'), { threadId: 'z', beforeThreadId: 'y' });
  await row('y').focus(); await page.keyboard.press('Alt+ArrowUp');
  assert.deepEqual(await last(page, 'reorderPins'), { threadId: 'y', beforeThreadId: 'x' });
  await row('x').click({ button: 'right' });
  assert.equal(await page.getByRole('menuitem', { name: 'Move up', exact: true }).isDisabled(), true);
  await page.getByRole('menuitem', { name: 'Move down', exact: true }).click();
  assert.deepEqual(await last(page, 'reorderPins'), { threadId: 'x', beforeThreadId: 'z' });
}
/** Collapse all, for one project, and from VS Code's command palette. */
async function verifyCollapse(page, list) {
  await page.evaluate(() => window.__replace(window.__several)); await page.getByRole('tab', { name: 'Projects' }).click();
  const open = () => list.locator('button[aria-expanded="true"]').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  const expand = name => list.getByRole('button', { name: `Expand session of ${name}`, exact: true }).click(), projects = ['app, 1 session', 'docs, 1 session'];
  assert.deepEqual(await open(), projects); assert.equal(await list.locator('.project-collapse').count(), 0, 'Nothing to close in a project');
  await expand('Asks'); await expand('Work on the app'); await expand('Write a page');
  await list.locator('summary').filter({ hasText: /^Subagents/ }).nth(1).click();
  const button = list.getByRole('button', { name: 'Collapse sessions of docs', exact: true }); await button.click();
  assert.deepEqual(await open(), ['Collapse session of Asks', projects[0], 'Collapse session of Work on the app', projects[1]]);
  await page.getByRole('button', { name: 'Collapse all', exact: true }).click(); assert.deepEqual(await open(), []);
  assert.deepEqual(await list.locator('.thread').evaluateAll(rows => rows.map(row => row.dataset.threadId)), ['w'], 'The rows that wait stay listed');
  await list.locator('.project-row .tree-row-label').first().click(); await expand('Work on the app');
  assert.equal(await list.locator('details').filter({ hasText: /^Subagents/ }).evaluate(group => group.open), false, 'The groups inside stay as they were');
  await page.evaluate(() => window.postMessage({ event: 'collapseSessions' }, '*')); await list.locator('.session-expanded-groups').waitFor({ state: 'detached' }); assert.deepEqual(await open(), []);
  // The projects inside a shelf close as well, the shelf stays open.
  const shelf = page.locator('.history-shelf').filter({ hasText: /^Settled/ }), inside = shelf.locator('.project-row .tree-row-label'); await shelf.locator('summary').first().click(); await inside.first().waitFor();
  const openInside = () => shelf.locator('[aria-expanded="true"]').count();
  assert.equal(await openInside(), 0, 'It closed with the others'); await inside.first().click(); assert.equal(await openInside(), 1);
  await page.getByRole('button', { name: 'Collapse all', exact: true }).click(); assert.equal(await openInside(), 0); assert.equal(await shelf.evaluate(shelf => shelf.open), true); await inside.first().click(); await shelf.locator('summary').first().click();
  for (const at of [0, 1]) await list.locator('.project-row .tree-row-label').nth(at).click();
  await page.evaluate(() => window.__replace({ fork: window.__on }));
}
/** What each kind of window shows, with rows no higher than VS Code's own. */
async function verifyWindows(page, list, evidence) {
  await page.evaluate(() => {
    const base = window.__forkThreads(true)[7], on = window.__on, group = (id, title, projectIds, more = {}) => ({ id, title, projectIds, newChatIn: projectIds[0], folder: `/code/${title}`, ...more });
    const item = (projectId, path, branch, more = {}) => ({ id: projectId + path, projectId, repositoryId: projectId, projectRoot: '/code/app', path, branch, root: false, missing: false, threadIds: [], active: false, ...more });
    window.__several = { workspaceRoots: ['/code/app', '/code/docs'], projects: [{ id: 'app', title: 'app', workspaceRoot: '/code/app' }, { id: 'docs', title: 'docs', workspaceRoot: '/code/docs' }],
      threads: [{ ...base, id: 'a', projectId: 'app', title: 'Work on the app' }, { ...base, id: 'd', projectId: 'docs', title: 'Write a page', worktreePath: '/wt/page', unseen: 'done' }, { ...base, id: 'old', projectId: 'app', title: 'Old try', worktreePath: '/wt/old', settled: true }, { ...base, id: 'w', projectId: 'docs', title: 'Asks', request: { kind: 'input', since: null }, pendingRuntimeRequest: { id: 'w', kind: 'user_input', createdAt: new Date().toISOString() } }],
      worktrees: { loading: false, settings: [], branches: [], preparations: [], items: [item('app', '/code/app', 'main', { root: true }), item('app', '/wt/old', 'old-try', { missing: true }), item('docs', '/code/docs', 'main', { root: true }), item('docs', '/wt/page', 'new-page')] },
      fork: { ...on, window: 'several', groups: [group('g-app', 'app', ['app']), group('g-docs', 'docs', ['docs'])], workspaces: [{ id: 'one', name: 'Release', projects: ['app', 'site'], missing: ['site'] }, { id: 'two', name: 'Writing', projects: ['app', 'docs'], missing: [], here: true }] } };
    window.__replace(window.__several);
  });
  const tabs = () => page.getByRole('tab').evaluateAll(tabs => tabs.map(tab => tab.firstChild.textContent.trim()));
  const labels = () => list.locator('.tree-row-label strong, .session-tree-node .thread-title').allTextContents();
  await list.locator('.project-row').first().waitFor();
  assert.deepEqual(await tabs(), ['Projects', 'Workspaces', 'Worktrees', 'Scheduled']);
  assert.deepEqual(await labels(), ['Asks', 'app', 'Work on the app', 'docs', 'Write a page']);
  assert.match(await list.locator('.waiting .thread-meta').innerText(), /docs/);
  const heights = selector => page.locator(selector).evaluateAll(rows => [...new Set(rows.filter(row => row.checkVisibility()).map(row => Math.round(row.getBoundingClientRect().height)))]);
  assert.deepEqual(await heights('.tree-row'), [22]); assert.ok(Math.max(...await heights('.session-list .session-tree-row')) <= 34);
  await list.getByRole('button', { name: 'New chat in docs' }).click(); assert.deepEqual(await last(page, 'newChatTab'), { projectId: 'docs' });
  assert.equal(await list.getByRole('button', { name: /Open the folder/ }).count(), 0);
  await list.getByRole('button', { name: 'app, 1 session' }).click(); assert.deepEqual(await labels(), ['Asks', 'app', 'docs', 'Write a page']);
  await list.getByRole('button', { name: 'app, 1 session' }).click();
  // Workspaces: one line each, the menu and the remembered filter.
  await page.getByRole('tab', { name: 'Workspaces' }).click();
  const workspaces = page.locator('#workspaces-manager');
  assert.deepEqual((await workspaces.getByRole('listitem').allInnerTexts()).map(text => text.replace(/\s+/g, ' ').trim()), ['Release 1 project missing', 'Writing Open here']);
  await workspaces.locator('[data-workspace-id="one"]').click(); assert.deepEqual(await last(page, 'workspaceAction'), { action: 'ask', id: 'one' });
  await workspaces.locator('[data-workspace-id="one"]').click({ button: 'right' });
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Open', 'Open in New Window', 'Edit', 'Delete']);
  await page.getByRole('menuitem', { name: 'Edit' }).click(); assert.deepEqual(await last(page, 'workspaceAction'), { action: 'edit', id: 'one' });
  await workspaces.getByRole('button', { name: 'Only those complete on this computer' }).click(); assert.equal(await workspaces.getByRole('listitem').count(), 1);
  // Also not the open one, when a project of it is missing.
  await page.evaluate(() => { const { fork } = window.__several; window.__replace({ fork: { ...fork, workspaces: fork.workspaces.map(entry => entry.here ? { ...entry, missing: ['docs'] } : entry) } }); });
  await workspaces.getByText('No workspace has all its projects on this computer.', { exact: true }).waitFor(); await page.evaluate(() => window.__replace({ fork: window.__several.fork }));
  await workspaces.getByRole('button', { name: 'Only those complete on this computer' }).click();
  // The tree of worktrees.
  await page.getByRole('tab', { name: 'Worktrees' }).click();
  const tree = page.locator('#worktrees-manager'), rows = () => tree.locator('.tree-row').evaluateAll(rows => rows.map(row => row.innerText.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(await rows(), ['app 1', 'main 1 session', 'Folder is gone 1', 'docs 1', 'main Input', 'new-page Done']);
  await tree.locator('[data-checkout-path="/wt/page"]').click(); await tree.locator('[data-thread-id="d"]').waitFor();
  await tree.locator('[data-checkout-path="/wt/page"]').click({ button: 'right' });
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['New chat here', 'Open in New Window', 'Open terminal', 'Manage…', 'Copy path', 'Remove…']);
  await page.getByRole('menuitem', { name: 'Manage…' }).click(); await page.getByRole('dialog', { name: 'Checkout' }).getByRole('button', { name: 'Terminal' }).waitFor(); await page.keyboard.press('Escape');
  if (evidence) await page.screenshot({ path: `${evidence}/fork-worktrees.png` });
  // No folder open: no Worktrees, which was open, and a way into each project's folder.
  await page.evaluate(() => window.__replace({ workspaceRoots: [], fork: { ...window.__several.fork, window: 'none' } }));
  await list.getByRole('button', { name: 'Open the folder of app' }).click(); assert.deepEqual(await last(page, 'openProjectFolder'), { groupId: 'g-app' });
  assert.deepEqual(await tabs(), ['Projects', 'Workspaces', 'Scheduled']);
  await page.evaluate(() => window.__replace({ workspaceRoots: ['/code/app'], fork: { ...window.__several.fork, window: 'one', workspaces: [] } }));
  await page.getByRole('tab', { name: 'Sessions' }).waitFor(); assert.deepEqual(await tabs(), ['Sessions', 'Worktrees', 'Scheduled']);
  assert.equal(await list.locator('.tree-row').count(), 0);
}

/** After a restart a window shows what was open in it, also inside; another window has its own. */
async function verifyKept(page, fill) {
  const windows = await Promise.all([0, 1].map(async () => {
    const tab = await page.context().browser().newPage(), show = async () => { await tab.locator('#root > *').first().waitFor(); await tab.evaluate(fill); await tab.evaluate(() => window.__replace({ threads: window.__forkThreads(true), fork: window.__on })); await tab.locator('.session-list .thread[data-thread-id="lead"]').waitFor(); };
    await tab.setViewportSize({ width: 360, height: 820 }); await tab.goto(page.url()); await tab.evaluate(() => sessionStorage.setItem('keeps-state', '1')); await show();
    const groups = () => tab.locator('.session-list .session-expanded-groups > details').evaluateAll(all => all.map(group => `${group.firstChild.firstChild.textContent} ${group.open ? 'open' : 'closed'}`));
    return { tab, groups, arrow: name => tab.locator('.session-list').getByRole('button', { name: `${name} session of Plan the release`, exact: true }), restart: async () => { await tab.reload(); await show(); } };
  }));
  const [one, two] = windows; await one.arrow('Expand').click(); await one.tab.locator('summary').filter({ hasText: /^Testing/ }).click(); await one.tab.locator('summary').filter({ hasText: /^Subagents/ }).focus(); await one.tab.keyboard.press('Enter');
  const opened = ['Testing closed', 'Writing open', 'Subagents open', 'Scheduled tasks closed']; assert.deepEqual(await one.groups(), opened);
  await Promise.all(windows.map(({ restart }) => restart())); await one.arrow('Collapse').waitFor(); assert.deepEqual(await one.groups(), opened); assert.equal(await two.arrow('Expand').count(), 1, 'Each window keeps its own');
  await one.arrow('Collapse').click(); await one.restart(); assert.equal(await one.arrow('Expand').count(), 1); await Promise.all(windows.map(({ tab }) => tab.close()));
}
