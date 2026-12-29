import assert from 'node:assert/strict';
import { THEMES } from './verify-fork-drafts.mjs';
import { PLOT } from './verify-figures.mjs';

const HREF = 't3-update://v1/fixture/thread-one/speed', at = minute => `2026-10-06T12:${String(minute).padStart(2, '0')}:00.000Z`;
const section = (id, heading, text, mark, minute) => ({ id, heading, text, mark, updatedAt: at(minute), earlierVersions: 0 });
const LONG = 'Opening a long chat took more than four seconds, because the reader loaded every file before it showed the first line. It now reads only what is on the screen, and the remaining files follow while the user is reading.';
export const PAGE = { id: 'speed', name: 'Speed', title: 'How fast a chat opens', mark: 'changed', isSettled: false, updatedAt: at(30), revision: 4, marksSince: 2, sections: [
  section('result', 'Result', `${LONG}\n\n\`\`\`figure\n${PLOT}\n\`\`\``, 'changed', 30), section('next', 'Next steps', '- Measure on **Windows**\n- Write the notes', null, 5)] };
const rowOf = ({ id, name, mark, isSettled, updatedAt, revision }) => ({ id, name, mark, isSettled, updatedAt, revision });

/** The pages agents keep: a link to one in an answer, their rows in the session list, and the tab of a page. */
export async function verifyUpdatePages(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, surface: document.body.dataset.surface, className: document.body.className, style: document.documentElement.style.cssText })), viewport = page.viewportSize();
  const theme = name => page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, THEMES[name]);
  const asked = method => page.evaluate(method => window.__requests.filter(request => request.method === method).map(({ params }) => params), method), reads = async count => { await page.waitForFunction(count => window.__requests.filter(({ method }) => method === 'readUpdatePage').length === count, count); };
  const picture = async name => { if (evidence) { await page.mouse.move(2, 2); await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/update-${name}.png` }); } };
  await theme('gray'); await page.setViewportSize({ width: 760, height: 700 });

  // A link in an answer is plain words without the setting, and opens the page with it.
  const answer = figures => page.evaluate(([figures, href]) => { const { assistant } = window.__fixtures; window.__requests = []; window.__replace({ figures, transcript: [{ ...assistant, key: 'page', item: { ...assistant.item, id: 'page', messageId: 'page-message', text: `The numbers are on [Speed](${href}). [Broken](t3-update://v1/fixture)` } }], history: { hasMore: false, loading: false, error: null } }); }, [figures, HREF]);
  await answer(undefined); const words = page.locator('.transcript-list .markdown a'); await words.first().waitFor(); assert.deepEqual(await words.evaluateAll(links => links.map(link => link.getAttribute('href'))), [null, null]); await words.first().click(); assert.deepEqual(await asked('openUpdatePage'), []);
  await answer(true); await page.getByRole('link', { name: 'Speed', exact: true }).click(); assert.deepEqual(await asked('openUpdatePage'), [{ href: HREF }]); assert.deepEqual(await asked('openLink'), []); assert.equal(await page.getByText('Broken', { exact: true }).getAttribute('href'), null);

  // The list: a group only where there are pages, closed until its session is opened, with the mark of what is new, and settled ones apart.
  await page.setViewportSize({ width: 360, height: 700 });
  await page.evaluate(() => { document.body.dataset.surface = 'sidebar'; window.__requests = []; window.__replace({ archiveLoaded: true, figures: undefined, activeThreadId: 'thread-two' }); });
  const list = page.locator('.session-list'), group = list.locator('.session-task-group').filter({ has: page.locator(':scope > summary', { hasText: /^Updates/ }) }), rows = group.locator('.update-row');
  const session = list.locator('.session-tree-node').filter({ has: page.locator('.thread[data-thread-id="thread-one"]') }).last(); const arrow = session.locator('.session-tree-toggle').first(); if (await arrow.getAttribute('aria-expanded') !== 'true') await arrow.click(); await session.locator('.session-expanded-groups').waitFor(); assert.equal(await group.count(), 0, 'Without pages there is no group');
  await page.evaluate(rows => window.__replace({ updates: { 'thread-one': rows } }), [rowOf(PAGE), rowOf({ ...PAGE, id: 'plan', name: 'Plan', mark: 'new' }), rowOf({ ...PAGE, id: 'risks', name: 'Risks', mark: null }), rowOf({ ...PAGE, id: 'old', name: 'First try', mark: null, isSettled: true })]);
  await group.waitFor(); if (!await group.evaluate(node => node.open)) await group.locator(':scope > summary').click();
  assert.deepEqual(await rows.evaluateAll(rows => rows.filter(row => row.checkVisibility()).map(row => [...row.children].map(part => part.textContent))), [['Speed', 'changed'], ['Plan', 'new'], ['Risks']]);
  await rows.filter({ hasText: 'Speed' }).click(); assert.deepEqual(await asked('openUpdatePage'), [{ threadId: 'thread-one', pageId: 'speed' }]); assert.deepEqual(await asked('readUpdatePage'), [], 'A row reads nothing by itself');
  for (const name of Object.keys(THEMES)) { await theme(name); await picture(`list-${name}`); } await theme('gray');
  await group.locator('summary').filter({ hasText: /^Settled/ }).click(); await rows.filter({ hasText: 'First try' }).waitFor();
  await page.evaluate(() => window.__replace({ updates: { 'thread-one': [] } })); await group.waitFor({ state: 'detached' });

  // The page: read once it can be read, with its marks, its time and a drawn figure.
  await page.setViewportSize({ width: 860, height: 900 });
  const tab = fields => page.evaluate(([fields, href]) => window.__replace({ updatePage: { href, threadId: 'thread-one', machine: 'Workstation', sessionTitle: 'Speed up the chat', seen: false, ...fields } }), [fields, HREF]);
  await page.evaluate(page => { document.body.dataset.surface = 'panel'; window.__page = page; window.__requests = []; window.__mentionAnswers = ({ method }) => method === 'readUpdatePage' ? (window.__replace({ updatePage: { ...window.__state.updatePage, seen: true, row: { ...window.__state.updatePage.row, mark: null } } }), window.__page) : method === 'settleUpdatePage' ? true : undefined; }, PAGE);
  for (const [status, words] of [['loading', 'Opening the page…'], ['off', 'switched off in the settings of Workstation'], ['old', 'without update pages'], ['gone', 'does not exist any more'], ['away', 'is not connected']]) { await tab({ status }); await page.locator('.update-page-notice').getByText(words).waitFor(); }
  assert.deepEqual(await asked('readUpdatePage'), [], 'Nothing is asked of a machine that has no page');
  await page.evaluate(() => window.__replace({ figures: true, justifiedText: true })); await tab({ status: 'ready', row: rowOf(PAGE) }); await page.getByRole('heading', { name: 'How fast a chat opens' }).waitFor(); await reads(1);
  const sections = page.locator('.update-page-body section'), marks = () => page.locator('.update-page-body section .update-mark').allTextContents();
  assert.equal(await sections.count(), 2); assert.deepEqual(await marks(), ['changed']); assert.equal(await sections.nth(1).locator('strong').textContent(), 'Windows'); await sections.first().locator('.figure-drawing svg').waitFor(); await sections.first().locator('p[data-justified]').waitFor();
  const local = await page.evaluate(time => new Date(time).getMinutes(), PAGE.updatedAt); assert.match(await page.locator('.update-page-body article > .subtle').innerText(), new RegExp(`^As of .*:${local}`));
  for (const name of Object.keys(THEMES)) { await theme(name); await picture(`page-${name}`); } await theme('gray');

  // It changes while it is open: read again by itself, and what was new stays marked.
  await page.evaluate(() => { window.__page = { ...window.__page, revision: 5, title: 'How fast a chat opens now' }; }); await tab({ status: 'ready', row: { ...rowOf(PAGE), revision: 5 }, seen: true }); await page.getByRole('heading', { name: 'How fast a chat opens now' }).waitFor(); await reads(2); assert.deepEqual(await marks(), ['changed']);
  await tab({ status: 'away', row: { ...rowOf(PAGE), revision: 5, mark: null }, seen: true }); await page.getByText('so this page may have changed').waitFor(); assert.equal(await sections.count(), 2, 'What was read stays while the machine is away');
  await tab({ status: 'ready', row: { ...rowOf(PAGE), revision: 5, mark: null }, seen: true }); await page.waitForTimeout(100); await reads(2);

  // Settle and back, copy, and the session; a page that is deleted goes.
  await page.getByRole('button', { name: 'Settle', exact: true }).click(); await tab({ status: 'ready', row: { ...rowOf(PAGE), revision: 5, mark: null, isSettled: true }, seen: true }); await page.getByRole('button', { name: 'Open again', exact: true }).click(); assert.deepEqual((await asked('settleUpdatePage')).map(({ isSettled }) => isSettled), [true, false]);
  await page.getByRole('button', { name: 'Copy page as Markdown' }).click(); const [{ text }] = await asked('copyText'); assert.match(text, /^# How fast a chat opens now\n\nAs of .*\n\n## 1\. Result\n\nOpening a long chat[^]*```figure\n[^]*\n\n## 2\. Next steps\n\n- Measure on \*\*Windows\*\*\n- Write the notes\n$/);
  await page.getByRole('button', { name: 'Speed up the chat' }).click(); assert.deepEqual(await asked('openSessionTab'), [{ threadId: 'thread-one' }]);
  await tab({ status: 'gone' }); await page.getByText('does not exist any more').waitFor(); assert.equal(await sections.count(), 0);

  await page.evaluate(([state, surface, className, style]) => { delete window.__mentionAnswers; delete window.__page; if (surface === undefined) delete document.body.dataset.surface; else document.body.dataset.surface = surface; document.body.className = className; document.documentElement.style.cssText = style; window.__replace({ figures: undefined, justifiedText: undefined, updates: undefined, updatePage: undefined, ...state }); }, [original.state, original.surface, original.className, original.style]); await page.setViewportSize(viewport);
  await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();
  console.log('PASS: Links to update pages, their rows in the list with marks and settled ones, and the tab of a page with marks, changes, notices, Settle and copy.');
}
