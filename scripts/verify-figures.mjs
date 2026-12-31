import assert from 'node:assert/strict';
import { THEMES } from './verify-fork-drafts.mjs';

export const PLOT = `Time to open a chat. Lower is better. Average of 3 starts; ranges: fastest and slowest.

Files  Full           Parts
100    1.0 (0.9-1.1)  0.9
1,000  2.4 (2.2-2.6)  1.0
3,000  4.5 (4.2-4.7)  ~1.2

Kind: lines
Axis: Time (seconds)
Full: reads every file
Parts: reads only what is on screen`;
const WORK = `The three parts of the change.

Work     State    Done    Since
Reader   done     4 of 4  -
Drawing  running  5 of 8  09:40
Docs     waiting  -       -

Kind: work`;
const MAP = `Share after one hour.

Row  A    B    C
1    0.1  0.2  0.3
0    0.4  0.5  0.6

Kind: map
Axis: Share (no unit)`;
const PANELS = `Time to open in two lists. Average of 3 starts.

Kind: lines
Axis: Time (seconds)

(a) Small

Files  Full  Parts
100    1.0   0.9
200    2.4   1.0

(b) Large

Files  Full  Parts
100    2.0   1.9
200    4.4   2.0`;
const BROKEN = PLOT.replace('Axis: Time (seconds)\n', ''), FENCE = '```', fenced = source => `${FENCE}figure\n${source}\n${FENCE}`;
const TEXT = ['Opening got faster:', fenced(PLOT), 'Where the work stands:', fenced(WORK), 'The last word.'].join('\n\n');

/** Figures: drawn only while the machine's setting is on, with the file for them loaded at the first one; their table, source, names, copy, quote, search and count. */
export async function verifyFigures(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className, style: document.documentElement.style.cssText })), viewport = page.viewportSize(), loads = [];
  const note = request => { if (request.url().endsWith('/figure.js')) loads.push(request.url()); }; page.on('request', note);
  const theme = name => page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, THEMES[name]);
  const show = (text, { on = true, streaming = false } = {}) => page.evaluate(({ text, on, streaming }) => {
    const { assistant } = window.__fixtures; window.__requests = [];
    window.__replace({ figures: on, transcript: [{ ...assistant, key: 'figures', item: { ...assistant.item, id: 'figures', messageId: 'figures-message', status: streaming ? 'running' : 'completed', streaming, text } }], pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null } });
  }, { text, on, streaming });
  const sheets = page.locator('.figure-sheet'), blocks = page.locator('.transcript-list .code-block'), count = async (locator, wanted, what) => { for (let i = 0; i < 120 && await locator.count() !== wanted; i++) await page.waitForTimeout(25); assert.equal(await locator.count(), wanted, what); };
  const copied = () => page.waitForFunction(() => window.__requests.some(({ method }) => method === 'copyText')).then(() => page.evaluate(() => { const { text } = window.__requests.findLast(({ method }) => method === 'copyText').params; window.__requests = []; return text; }));
  await page.setViewportSize({ width: 760, height: 900 });

  // Off: two code blocks as before, and nothing is loaded for them.
  await show(TEXT, { on: false }); await page.getByText('The last word.').waitFor(); await count(blocks, 2, 'Two fences'); assert.equal(await sheets.count(), 0); assert.deepEqual(loads, []);

  // On: both are drawn and counted, on white paper in every theme.
  await show(TEXT); await count(sheets, 2, 'Two figures'); await count(blocks, 0); assert.equal(loads.length, 1);
  const plot = sheets.first(), work = sheets.nth(1); await plot.locator('.figure-drawing svg').waitFor();
  assert.match(await plot.locator('.figure-caption').innerText(), /^Fig\. ?\.? Time to open a chat\. Lower is better\./); assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.figure-visual')).counterIncrement), 'figure 1');
  assert.equal(await work.getByRole('button', { name: 'Table' }).count(), 0); assert.ok((await work.locator('.figure-drawing svg').textContent()).includes('5 of 8'));
  for (const name of Object.keys(THEMES)) {
    await theme(name); assert.deepEqual(await plot.evaluate(node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color]), ['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
    if (evidence) { await page.mouse.move(2, 2); await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/figure-${name}.png` }); }
  }
  const drawnFor = () => plot.locator('.figure-drawing svg').evaluate(node => Number(node.getAttribute('width'))), wide = await drawnFor();
  await page.setViewportSize({ width: 330, height: 900 }); await page.waitForFunction(wide => Number(document.querySelector('.figure-drawing svg').getAttribute('width')) < wide, wide);
  assert.ok(await plot.evaluate(node => node.scrollWidth <= node.clientWidth), 'It fits a narrow side bar'); if (evidence) await page.screenshot({ path: `${evidence}/figure-narrow.png` }); await page.setViewportSize({ width: 760, height: 900 }); await page.waitForFunction(wide => Number(document.querySelector('.figure-drawing svg').getAttribute('width')) === wide, wide);

  // The mouse on a name lights that one up; a click takes it out and brings it back. The mouse on the drawing tells the values.
  const faint = () => plot.locator('.figure-drawing svg').evaluate(svg => svg.outerHTML.includes('0.22')); assert.equal(await faint(), false);
  await plot.getByRole('button', { name: 'Hide Full' }).hover(); assert.equal(await faint(), true); await plot.getByRole('button', { name: 'Hide Full' }).click(); await plot.getByRole('button', { name: 'Show Full' }).click(); await plot.getByRole('button', { name: 'Hide Full' }).waitFor();
  const before = await plot.locator('.figure-drawing svg').textContent(), area = plot.getByRole('slider'); await area.focus(); await page.keyboard.press('End'); await page.waitForFunction(before => document.querySelector('.figure-drawing svg').textContent !== before, before);
  assert.match(await area.getAttribute('aria-valuetext'), /3,000.*4\.5/s); await page.keyboard.press('Escape');

  // The numbers as a table, the large view with the same number, the code and back.
  await plot.getByRole('button', { name: 'Table' }).click(); assert.deepEqual(await plot.locator('.figure-table tr').last().locator('td').allTextContents(), ['3,000', '4.5 (4.2 to 4.7)', '~1.2']); if (evidence) await page.screenshot({ path: `${evidence}/figure-table.png` }); await plot.getByRole('button', { name: 'Figure', exact: true }).click();
  await work.getByRole('button', { name: 'Open large' }).click(); const large = page.locator('.figure-large'); await large.locator('.figure-drawing svg').waitFor(); assert.match(await large.locator('.figure-caption').innerText(), /^Fig\. 2\. The three parts/); await page.keyboard.press('Escape'); await count(large, 0);
  const visual = page.locator('.figure-visual').first(); await visual.getByRole('button', { name: 'Copy code' }).click(); assert.equal(await copied(), PLOT);
  await visual.getByRole('button', { name: 'Show code' }).click(); await count(sheets, 1); assert.equal(await visual.locator('code').textContent(), `${PLOT}\n`); await visual.getByRole('button', { name: 'Show figure' }).click(); await count(sheets, 2);

  // A selection over it copies its source, one inside its caption only the words; a quote over it stands for its source.
  const select = (from, to) => page.evaluate(([from, to]) => { const [start, end] = [from, to].map(([selector, at]) => document.querySelectorAll(selector)[at]), range = document.createRange(); range.setStart(start, 0); range.setEnd(end, end.childNodes.length); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.activeElement?.blur?.(); }, [from, to]);
  await select(['.markdown p', 0], ['.markdown p', 1]); await page.keyboard.press('Control+c'); assert.equal(await copied(), `Opening got faster:\n\n${fenced(PLOT)}\n\nWhere the work stands:`);
  await page.locator('.markdown p').first().click({ button: 'right' }); await page.getByRole('menuitem', { name: /Markdown/ }).click(); assert.equal(await copied(), `Opening got faster:\n\n${fenced(PLOT)}\n\nWhere the work stands:`);
  await page.evaluate(() => { const words = document.querySelectorAll('.figure-caption')[1].lastChild, range = document.createRange(); range.setStart(words, 0); range.setEnd(words, 15); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); }); await page.keyboard.press('Control+c'); assert.equal(await copied(), 'The three parts');
  const caption = await page.evaluate(() => { const { left, top, height } = getSelection().getRangeAt(0).getBoundingClientRect(); return { x: left + 8, y: top + height / 2 }; }); await page.mouse.click(caption.x, caption.y, { button: 'right' }); await page.getByRole('menuitem', { name: 'Copy as plain text' }).click(); assert.equal(await copied(), 'The three parts', 'The menu copies the same words as the keys'); await page.evaluate(() => getSelection().removeAllRanges());

  // Search finds the words of the source once, and a hit in it shows the code.
  await page.evaluate(() => { window.__mentionAnswers = ({ method }) => method === 'sessionSearchPreviews' ? [] : undefined; });
  await page.getByRole('button', { name: 'Find in session', exact: true }).click(); const find = page.getByRole('textbox', { name: 'Find in this session' }); await find.fill('slowest'); await page.waitForFunction(() => window.__requests.some(({ method }) => method === 'searchSession'));
  await page.evaluate(() => { const { params } = window.__requests.findLast(({ method }) => method === 'searchSession'); window.__replace({ sessionSearch: { ...params, matches: [{ id: 'hit', rowKey: 'figures', field: 'text', start: 0, end: 7, occurrence: 0, snippet: 'slowest', kind: 'assistant' }], total: 1, scanning: false, scannedItems: 1 } }); });
  await find.press('Enter'); await count(sheets, 1, 'The one with the hit shows its code'); await page.waitForFunction(() => [...CSS.highlights.get('t3-session-match') ?? []].some(range => String(range) === 'slowest' && range.startContainer.parentElement.closest('.code-block'))); await page.keyboard.press('Escape');
  await visual.getByRole('button', { name: 'Show figure' }).click(); await count(sheets, 2); await page.evaluate(() => { delete window.__mentionAnswers; window.__replace({ sessionSearch: undefined }); });

  // Two in a row stand side by side; an unfinished one is code; one that cannot be drawn says why above its code.
  await show([fenced(PLOT), fenced(PLOT.replace('a chat', 'a list')), 'After them.'].join('\n\n')); await page.getByText('After them.').waitFor(); await count(sheets, 2); const [left, right] = await page.locator('.figure-visual').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON())); assert.ok(left.top === right.top && left.right < right.left, 'Side by side'); if (evidence) { await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/figure-pair.png` }); }
  await show(TEXT.slice(0, TEXT.indexOf('Parts: reads')), { streaming: true }); await count(sheets, 0); await count(blocks, 1);
  // A map tells the value of a cell under the pointer or with the arrow keys, panels have a table each, and numbers in a file stay as code.
  await show(fenced(MAP)); await count(sheets, 1, 'A map'); const cells = plot.getByRole('slider'); await cells.focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await plot.locator('.figure-reading').waitFor();
  assert.match(await cells.getAttribute('aria-valuetext'), /0\.2/); if (evidence) await page.screenshot({ path: `${evidence}/figure-map.png` }); await page.keyboard.press('Escape'); await count(plot.locator('.figure-reading'), 0);
  await show(fenced(PANELS)); await count(sheets, 1, 'Two panels'); await plot.getByRole('button', { name: 'Table' }).click(); await count(plot.locator('.figure-table table'), 2); assert.match((await plot.locator('.figure-table-title').allTextContents()).join('|'), /Small.*\|.*Large/); if (evidence) await page.screenshot({ path: `${evidence}/figure-panels-table.png` });
  await show(fenced('Share after one hour.\n\nFile: /tmp/grid.csv\nKind: map\nAxis: Share (no unit)\nRows: Row, 1 to 0\nColumns: Column')); await page.getByText('Unable to draw this figure: Its numbers are in a file').waitFor(); await count(blocks, 1);
  await show(`Too short:\n\n${fenced(BROKEN)}`); await page.getByText('Unable to draw this figure:').waitFor(); await count(blocks, 1); assert.equal(await sheets.count(), 0); assert.equal(await blocks.locator('code').textContent(), `${BROKEN}\n`);

  page.off('request', note); await page.evaluate(([state, className, style]) => { document.body.className = className; document.documentElement.style.cssText = style; window.__replace({ figures: undefined, ...state }); }, [original.state, original.className, original.style]); await page.setViewportSize(viewport);
  console.log('PASS: Figures are drawn only while the setting is on, loaded at the first one, with their table, names, values, code, copy, search and large view.');
}
