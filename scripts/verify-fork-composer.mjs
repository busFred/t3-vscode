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
  assert.match((await row.innerText()).replace(/\s+/g, ' ').trim(), /^Studio faster-search-in-long-chats feature\/faster-search 1$/);
  await row.getByRole('button', { name: /^Worktree:/ }).click(); await page.getByRole('dialog', { name: 'Session checkout' }).waitFor(); await page.keyboard.press('Escape');
  // A new chat chooses its machine here.
  await page.evaluate(() => { const { activeThreadId: _, ...state } = window.__state; window.__state = state; window.__replace({ draft: { ...state.draft, projectId: state.projects[0].id, workspace: { type: 'root' }, machines: [{ environmentId: 'fixture', label: 'Studio', local: true, status: 'connected' }, { environmentId: 'gpu', label: 'GPU box', local: false, status: 'connected' }] } }); });
  await row.getByRole('button', { name: 'Run on: Studio' }).click(); await page.getByRole('menuitemradio', { name: /GPU box/ }).click();
  assert.deepEqual(await page.evaluate(() => window.__requests.findLast(request => request.method === 'chooseMachine').params), { environmentId: 'gpu' });
  await page.setViewportSize(viewport);
  await page.evaluate(state => window.__replace({ fork: undefined, environments: undefined, worktrees: undefined, ...state }), original);
  await row.waitFor({ state: 'detached' });
  // Context usage stands after the model and the mode, and touches nothing, however narrow the window is.
  const used = await page.evaluate(() => window.__state.contextUsage), size = page.viewportSize(); await page.evaluate(() => window.__replace({ contextUsage: { usedTokens: 188_000, maxTokens: 200_000 } }));
  for (const width of [1000, 420, 330, 260]) {
    await page.setViewportSize({ width, height: 760 }); await page.locator('.composer-controls .context-meter').waitFor(); await page.waitForTimeout(120);
    const at = await page.evaluate(() => { const box = selector => document.querySelector(selector).getBoundingClientRect(), last = document.querySelector('.composer-controls .permission-trigger').getBoundingClientRect(); return { model: box('.model-trigger').right, mode: [last.left, last.right], meter: [box('.context-meter').left, box('.context-meter').right], send: box('.composer-send-controls').left, wide: document.documentElement.scrollWidth > innerWidth }; });
    assert.ok(at.model <= at.mode[0] + 1 && at.mode[1] <= at.meter[0] + 1 && at.meter[1] <= at.send + 1 && !at.wide, `context usage at ${width}: ${JSON.stringify(at)}`);
    if (evidence && width !== 330) await page.screenshot({ path: `${evidence}/composer-usage-${width}.png` });
  }
  // The mode looks like the model beside it, says what it means, and is one of the menu's.
  await page.setViewportSize({ width: 1000, height: 760 }); const mode = page.getByRole('button', { name: /^Permissions: / }), model = page.getByRole('button', { name: 'Choose model' });
  const looks = part => part.evaluate(node => { const style = getComputedStyle(node); return [style.fontFamily, style.fontSize, style.fontWeight, style.color, style.padding, node.offsetHeight]; }); assert.deepEqual(await looks(mode), await looks(model));
  const gaps = await page.evaluate(() => { const parts = [...document.querySelectorAll('.composer-controls > :is(.model-trigger, .context-meter)')].map(part => part.getBoundingClientRect()); return [parts[1].left - parts[0].right, parts[2].left - parts[1].right]; }); assert.equal(gaps[0], gaps[1]);
  assert.match(await mode.getAttribute('title'), /^Permissions: .+\. .+/); await mode.click(); const now = page.getByRole('menuitemradio', { checked: true }); await now.waitFor(); assert.ok(await now.evaluate(node => node === document.activeElement));
  if (evidence) await page.screenshot({ path: `${evidence}/permissions.png` });
  await page.getByRole('menuitemradio', { name: /^Full access/ }).click(); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'setModes' && params.runtimeMode === 'full-access')); assert.ok(await mode.evaluate(node => node === document.activeElement));
  // A menu of the box goes with the box: a question that comes over it gets no choice meant for the menu.
  const asked = await page.evaluate(() => ({ fork: window.__state.fork, answering: window.__state.answering, pending: window.__state.pending })), modes = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'setModes').length), before = await modes();
  await page.getByRole('textbox', { name: 'Message', exact: true }).fill(''); await page.waitForTimeout(1600);
  for (const [name, open, menu] of [['permissions', () => mode.click(), page.getByRole('menu', { name: 'Permissions' })], ['models', () => model.click(), page.locator('.model-picker')]]) {
    await open(); await menu.waitFor();
    await page.evaluate(name => window.__replace({ fork: { window: 'one', groups: [] }, answering: { machine: 'far', files: true, held: {} }, pending: { approvals: [], secrets: [], userInputs: [{ requestId: `over-${name}`, createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'one', header: 'Over', question: 'Now?', options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }] }] }] } }), name);
    await page.locator('.question-card.asks').waitFor(); await page.waitForTimeout(80); assert.equal(await menu.count(), 0, `The menu of ${name} went with the message box`); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(80); assert.equal(await modes(), before, name);
    await page.evaluate(() => window.__replace({ pending: { approvals: [], secrets: [], userInputs: [] } })); await page.locator('.question-card').waitFor({ state: 'detached' });
  }
  await page.evaluate(state => window.__replace({ fork: undefined, answering: undefined, ...state }), asked);
  await page.evaluate(used => window.__replace({ contextUsage: used }), used); await page.setViewportSize(size);
  console.log('PASS: machine, checkout and branch in one low row below the message box, wide and narrow, with their controls.');
}
