import assert from 'node:assert/strict';
import { drawIn } from './checkThemes.mjs';

const HEAD = '| a | b |\n| --- | --- |\n', TABLE = `${HEAD}| c | d |\n`, EMPTY = '|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n';
const shot = { key: 'a', contextId: 'image_1_a', number: 1, words: ['the list'], given: ['the list'], name: 'a.png', mimeType: 'image/png', sizeBytes: 2000, attachment: { type: 'image', id: 'a', name: 'a.png', mimeType: 'image/png', sizeBytes: 2000 }, previewUrl: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#165ba8"/></svg>').toString('base64')}` };
const quote = { type: 'assistant', contextId: 'quote_1', citation: { version: 1, environmentId: 'fixture', threadId: 'thread-one', messageId: 'm1', text: 'a | b', start: 0, end: 5, prefix: '', suffix: '', comment: 'one|two' } };

/** Tables of the message box: put in by the button, a paste or by hand, walked through, grown and cut with one undo step each, and kept as Markdown. */
export async function verifyMessageTables(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true }), undo = 'Control+z', redo = 'Control+y';
  const text = (wanted, what) => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted, what ?? 'The text'));
  const draft = async (body, contexts = [], attachments = []) => { await message.evaluate(field => field.messageField.load('', true)); await page.evaluate(draft => window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft } }, '*'), { text: body, contexts, attachments }); };
  const empty = () => message.evaluate(field => field.messageField.load('', true)), starts = async value => { await empty(); await message.fill(value); await text(value); }, key = async (keys, times = 1) => { for (let at = 0; at < times; at++) await page.keyboard.press(keys); }, type = words => page.keyboard.type(words);
  const place = (words, end = false) => message.evaluate((field, [words, end]) => { const at = field.value.indexOf(words) + (end ? words.length : 0); field.messageField.focus(); field.setSelectionRange(at, at); }, [words, end]);
  const paste = (plain, html) => message.evaluate((field, [plain, html]) => { field.messageField.focus(); const data = new DataTransfer(); data.setData('text/plain', plain); if (html) data.setData('text/html', html); field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, [plain, html]);
  const copied = (kind = 'copy') => message.evaluate((field, kind) => { const data = new DataTransfer(); field.dispatchEvent(new ClipboardEvent(kind, { clipboardData: data, bubbles: true, cancelable: true })); return { plain: data.getData('text/plain'), html: data.getData('text/html') }; }, kind);
  const table = message.locator('.message-table'), cell = words => table.locator('td').filter({ hasText: new RegExp(`^${words}$`) }), button = page.getByRole('toolbar', { name: 'Markdown formatting' }).getByRole('button', { name: 'Table', exact: true }), kept = () => page.evaluate(() => window.__requests.findLast(({ method }) => method === 'saveComposerDraft').params.draft.text);
  const pictures = async name => { for (const theme of ['light', 'dark', 'gray']) { await drawIn(page, theme); await page.locator('.composer-box').screenshot({ path: `${evidence}/${name}-${theme}.png` }); } await drawIn(page); };
  await page.setViewportSize({ width: 760, height: 780 });
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] } }));

  // The button: on an empty line, else below the line of the cursor, as one step, with the cursor in the first cell.
  await starts('one\ntwo'); await place('one'); await button.click(); await text(`one\n\n${EMPTY}\ntwo`); await type('h1'); await key('Tab'); await type('h2'); await key('Shift+Tab'); await key('End'); await type('!'); await text(`one\n\n${EMPTY.replace('|  |  |', '| h1! | h2 |')}\ntwo`);
  assert.equal(await button.isDisabled(), true); assert.equal(await page.getByRole('button', { name: 'Bulleted list', exact: true }).isDisabled(), true); assert.equal(await page.getByRole('button', { name: 'Bold', exact: true }).isDisabled(), false); await key(undo, 5); await text(`one\n\n${EMPTY}\ntwo`); await key(undo); await text('one\ntwo'); await key(redo); await text(`one\n\n${EMPTY}\ntwo`);
  await starts(''); await button.click(); await text(EMPTY); await key(undo); await text('');

  // Tab through the cells and on into a new row, Enter for a line in a cell, the arrows out at both edges.
  await starts(TABLE); await place('d', true); await key('Tab'); await text(`${TABLE}|  |  |\n`); await type('e'); await key('Enter'); await type('f|g'); await text(`${TABLE}| e<br>f\\|g |  |\n`); await key(undo, 5); await text(`${TABLE}|  |  |\n`); await key(undo); await text(TABLE);
  await place('a'); await key('ArrowUp'); await type('above'); await text(`above\n\n${TABLE}`); await key(undo, 6); await text(TABLE); await place('c'); await key('ArrowDown'); await type('below'); await text(`${TABLE}\nbelow`); await key('ArrowUp'); await type('x'); assert.match(await message.inputValue(), /\| (xc|cx) \| d \||\| c \| (xd|dx) \|/);
  await starts(TABLE); await place('b', true); await key('ArrowRight'); await type('x'); await text(`${HEAD}| xc | d |\n`); await key('Backspace', 2); await text(`${HEAD}| c | d |\n`, 'Backspace at the start of a cell takes nothing');

  // The strips and the rows of the right-click menu, which is VS Code's own.
  const strip = name => table.getByRole('button', { name, exact: true }); await starts(`${TABLE}\nend`); assert.equal(await strip('Add row').isVisible(), false); await cell('c').click(); await strip('Add row').click(); await text(`${TABLE}|  |  |\n\nend`); await strip('Add column').click(); await text('| a | b |  |\n| --- | --- | --- |\n| c | d |  |\n|  |  |  |\n\nend'); await key(undo); await key(undo); await text(`${TABLE}\nend`);
  const say = () => page.locator('.composer-field').evaluate(node => node.dataset.vscodeContext ? JSON.parse(node.dataset.vscodeContext) : null), row = what => page.evaluate(what => window.postMessage({ event: 'changeTable', data: what }, '*'), what);
  for (const [action, wanted] of Object.entries({ addRowAbove: `${HEAD}|  |  |\n| c | d |\n`, addRowBelow: `${TABLE}|  |  |\n`, addColumnLeft: '| a |  | b |\n| --- | --- | --- |\n| c |  | d |\n', addColumnRight: '| a | b |  |\n| --- | --- | --- |\n| c | d |  |\n', removeRow: HEAD, removeColumn: '| a |\n| --- |\n| c |\n', removeTable: '' })) {
    await cell('d').click({ button: 'right' }); assert.deepEqual(await say(), { t3Table: true }); await row(action); await text(wanted ? `${wanted}\nend` : 'end', action); await key(undo); await text(`${TABLE}\nend`, `Undo of ${action}`);
  }
  await message.locator('p').filter({ hasText: /^end$/ }).click({ button: 'right' }); assert.equal(await say(), null); await row('removeTable'); await text(`${TABLE}\nend`);

  // Pasted from a web page, a spreadsheet and Markdown, each one step; code with tabs, and the paste as text, stay what they are.
  const html = '<table><tr><th>a</th><th>b</th></tr><tr><td>c</td><td>d</td></tr></table>';
  for (const [plain, rich] of [['a\tb\nc\td', html], ['a\tb\nc\td\n', ''], ['|a|b|\n|-|-|\n|c|d|', '']]) {
    await starts('see'); await key('End'); await paste(plain, rich); await text(`see\n\n${TABLE}`); await type('on'); await text(`see\n\n${TABLE}\non`, 'The cursor stands below it'); await key(undo, 3); await text('see');
    await starts('see this'); await place(' this'); await paste(plain, rich); await text(`see\n\n${TABLE}\n this`); await key(undo); await text('see this');
  }
  await starts(''); await paste('if (a) {\n\tb();\n}'); assert.equal(await table.count(), 0); await starts(''); await key('Control+Shift+V'); await starts('');
  // Into cells: a table goes over them and makes room, text stays in its cell. Out of them: one cell's text, or a table.
  await starts(TABLE); await cell('d').click(); await paste('1\t2\n3\t4'); await text('| a | b |  |\n| --- | --- | --- |\n| c | 1 | 2 |\n|  | 3 | 4 |\n'); await key(undo); await text(TABLE); await cell('d').click(); await key('End'); await paste('x|y\nz'); await text(`${HEAD}| c | dx\\|y<br>z |\n`); await key('Shift+ArrowUp'); await key(undo); await text(TABLE);
  await starts(`${HEAD}| c | x\\|y<br>z |\n`); await message.evaluate(field => { const from = field.value.indexOf('x\\|'), to = field.value.indexOf('z') + 1; field.messageField.focus(); field.setSelectionRange(from, to); }); assert.equal((await copied()).plain, 'x|y\nz');
  await starts(TABLE); await cell('b').click(); const from = await cell('b').boundingBox(), to = await cell('d').boundingBox(); await page.mouse.move(from.x + 20, from.y + 8); await page.mouse.down(); await page.mouse.move(to.x + 20, to.y + 8, { steps: 4 }); await page.mouse.up(); assert.equal(await table.locator('.selectedCell').count(), 2); assert.equal((await copied()).plain, '| b |\n| --- |\n| d |'); await key('Backspace'); await text('| a |  |\n| --- | --- |\n| c |  |\n'); await key(undo); await text(TABLE);
  await key('Control+a'); assert.equal((await copied()).plain.trim(), TABLE.trim()); await key('Backspace'); await text(''); await key(undo); await text(TABLE);

  // By hand, and what an earlier version left; a table of any other hand is written in one way.
  await starts(''); await type('| a | b |'); await key('Shift+Enter'); await type('|---|---|'); await key('Shift+Enter'); await text(`${HEAD}|  |  |\n`); await type('c'); await text(`${HEAD}| c |  |\n`);
  await draft('Old:\n|a|b|\n|-|-|\n|c|d|\n'); await text(`Old:\n\n${TABLE}`); assert.equal(await table.count(), 1); await place(' d', true); await type('!'); await text(`Old:\n\n${TABLE.replace('d', 'd!')}`); await page.waitForTimeout(700); assert.equal(await kept(), `Old:\n\n${TABLE.replace('d', 'd!')}`);

  // Labels, styles and links in cells, edited where they stand.
  const rich = '| [Image 1: the list] | **b** |\n| --- | --- |\n| [x](https://a.b) | [❝1 one two](t3-context://v1/assistant-quote/quote_1) |\n'; await draft(rich, [quote], [shot]); await page.waitForFunction(() => document.querySelectorAll('.message-table .words-label').length === 2);
  await message.locator('.picture-mark [data-label-words]').click(); await key('End'); await type('|x'); assert.match(await message.inputValue(), /\| \[Image 1: the list\\\|x\] \| \*\*b\*\*/); await key('Tab'); await type('new '); assert.match(await message.inputValue(), /\*?\*?new /); await key(undo, 6); assert.ok((await message.inputValue()).startsWith('| [Image 1: the list] | **b** |')); await message.locator('.quote-mark, .words-label').last().locator('[data-label-words]').click(); await key('End'); await type('!'); assert.equal(await table.locator('td').count(), 4);
  // A copied quote goes into a cell with what backs it, as one step, and the sent message shows the table with all of it.
  await page.evaluate(() => window.__replace({ clipboardNonce: 'one' }));
  const token = '[❝1 one two](t3-context://v1/assistant-quote/quote_1)'; await draft(`Read ${token}\n\n${TABLE}`, [quote], [shot]); await message.evaluate(field => { field.messageField.focus(); field.setSelectionRange(5, field.value.indexOf('\n')); }); const clip = await copied(); assert.match(clip.html, /data-t3-composer/);
  await cell('d').click(); await key('End'); await paste(clip.plain, clip.html); await page.waitForFunction(() => document.querySelectorAll('.message-table .words-label').length === 1, null, { timeout: 4000 }); const both = await message.inputValue(); assert.match(both, /\| c \| d\[❝1 one two\]\(t3-context:\/\/v1\/assistant-quote\/quote_\w+\) \|\n$/); await key(undo); await text(`Read ${token}\n\n${TABLE}`); await key(redo); await text(both);
  await draft('| [Image 1: the list] | **b** |\n| --- | --- |\n| x\\|y<br>z | `p\\|q` |\n', [], [shot]); await page.waitForFunction(() => document.querySelectorAll('.message-table .words-label').length === 1); await message.locator('.picture-mark [data-label-words]').click(); await key('End'); await type('|x'); await key('Control+Enter');
  await page.waitForFunction(() => window.__requests.findLast(({ method }) => method === 'sendMessage')?.params.text.includes('x\\|y'), null, { timeout: 4000 }); const sent = await page.evaluate(() => window.__requests.findLast(({ method }) => method === 'sendMessage').params.text); assert.match(sent, /^\| !\[the list\\\|x\]\(t3-context:\/\/v1\/image\/\w+\) \| \*\*b\*\* \|\n/);
  await page.evaluate(([text, attachment]) => { const own = window.__state.transcript.find(({ item }) => item.type === 'user_message'); window.__replace({ transcript: [{ ...own, key: 'sent-table', item: { ...own.item, id: 'sent-table', messageId: 'sent-table', text, attachments: [attachment] } }] }); }, [sent, shot.attachment]);
  await page.waitForFunction(() => document.querySelectorAll('.markdown table :is(th, td)').length === 4, null, { timeout: 4000 }); assert.deepEqual(await page.locator('.markdown table').evaluate(node => [...node.querySelectorAll('th, td')].map(cell => cell.innerText.trim().replace(/\s*\n\s*/g, '/'))).then(cells => cells.slice(1)), ['b', 'x|y/z', 'p|q']); assert.match(await page.locator('.markdown table th').first().innerText(), /the list\|x/);
  if (evidence) {
    await draft(`Compare the sizes:\n\n| Look | Width | Note |\n| --- | --- | --- |\n| [Image 1: the list] | **640** px | as it is today<br>in every window |\n| \`compact\` | 520 px | [❝1 one two](t3-context://v1/assistant-quote/quote_1) |\n\nPlease take the second.`, [quote], [shot]); await cell('520 px').click(); await pictures('table');
    const wide = Array.from({ length: 12 }, (_, n) => `column ${n + 1}`); await starts(`| ${wide.join(' | ')} |\n|${' --- |'.repeat(12)}\n| ${wide.join(' | ')} |\n`); await cell('column 1').last().click(); await pictures('table-wide');
  }
  const wide = Array.from({ length: 12 }, (_, n) => `column ${n + 1}`); await starts(`| ${wide.join(' | ')} |\n|${' --- |'.repeat(12)}\n`); assert.deepEqual(await table.locator('.message-table-scroll').evaluate(node => [node.scrollWidth > node.clientWidth + 50, document.querySelector('.message-text').scrollWidth <= document.querySelector('.message-text').clientWidth]), [true, true], 'A wide table scrolls by itself');

  await empty(); await page.evaluate(original => window.__replace({ fork: undefined, ...original }), original); if (viewport) await page.setViewportSize(viewport);
  console.log('PASS: tables of the message box come from the button, a paste, an old draft and by hand, are walked through with the keys, grow and shrink in one undo step each, and hold labels.');
}
