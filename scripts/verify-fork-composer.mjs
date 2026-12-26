import assert from 'node:assert/strict';

/** Machine, checkout and branch in a low row below the message box, with their own controls, also in a narrow side bar. */
export async function verifyForkComposer(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize();
  await page.evaluate(() => {
    const id = window.__state.activeThreadId, projectId = window.__state.threads.find(thread => thread.id === id).projectId, item = (path, branch, root) => ({ id: path, projectId, projectRoot: '/code/app', path, branch, root, missing: false, threadIds: [], active: false });
    window.__replace({ fork: { window: 'one', groups: [] }, pending: { approvals: [], userInputs: [], secrets: [] }, environments: { local: { label: 'Studio', host: 'x' }, rows: [], indicator: 'ok' },
      threads: window.__state.threads.map(thread => thread.id === id ? { ...thread, worktreePath: '/wt/faster-search-in-long-chats', branch: 'feature/faster-search', providerNativeSubagent: false } : thread),
      worktrees: { loading: false, settings: [], branches: [], preparations: [], items: [item('/code/app', 'main', true), item('/wt/faster-search-in-long-chats', 'feature/faster-search', false)] } });
  });
  const row = page.locator('.composer-row'), box = page.locator('.composer-box');
  for (const width of [1000, 420, 260]) {
    await page.setViewportSize({ width, height: 700 });
    await row.waitFor(); await page.waitForTimeout(80);
    const [outer, inner] = [await row.boundingBox(), await box.boundingBox()];
    assert.equal(Math.round(outer.height), 22); assert.ok(outer.y >= inner.y + inner.height - 1);
    assert.ok(await row.evaluate(element => element.scrollWidth <= element.clientWidth + 1), `Nothing sticks out at ${width}`);
    assert.equal(await box.getByRole('button', { name: /^Worktree:/ }).count(), 0); assert.equal(await page.locator('.composer-machine').count(), 0);
    if (evidence) await page.screenshot({ path: `${evidence}/fork-composer-${width}.png` });
  }
  await page.setViewportSize({ width: 1000, height: 700 });
  assert.match((await row.innerText()).replace(/\s+/g, ' ').trim(), /^Studio faster-search-in-long-chats feature\/faster-search 1 × \d+$/);
  await row.getByRole('button', { name: /^Worktree:/ }).click(); await page.getByRole('dialog', { name: 'Session checkout' }).waitFor(); await page.keyboard.press('Escape');
  // A new chat chooses its machine here.
  await page.evaluate(() => { const { activeThreadId: _, ...state } = window.__state; window.__state = state; window.__replace({ draft: { ...state.draft, projectId: state.projects[0].id, workspace: { type: 'root' }, machines: [{ environmentId: 'fixture', label: 'Studio', local: true, status: 'connected' }, { environmentId: 'gpu', label: 'GPU box', local: false, status: 'connected' }] } }); });
  await row.getByRole('button', { name: 'Run on: Studio' }).click(); await page.getByRole('menuitemradio', { name: /GPU box/ }).click();
  assert.deepEqual(await page.evaluate(() => window.__requests.findLast(request => request.method === 'chooseMachine').params), { environmentId: 'gpu' });
  await page.setViewportSize(viewport);
  await page.evaluate(state => window.__replace({ fork: undefined, environments: undefined, worktrees: undefined, ...state }), original);
  await row.waitFor({ state: 'detached' });
  console.log('PASS: machine, checkout and branch in one low row below the message box, wide and narrow, with their controls.');
}
