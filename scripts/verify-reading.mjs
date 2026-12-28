import assert from 'node:assert/strict';

const rules = (colors) => Object.entries(colors).map(([scope, value]) => ({ scope: scope.split(','), settings: Array.isArray(value) ? { foreground: value[0], fontStyle: value[1] } : { foreground: value } }));
/** What the host reads from the files of VS Code's Light+, Dark+ and high contrast themes, shortened. */
const THEMES = {
  light: ['vscode-light', { appearance: 'light', foreground: '#000000', tokenColors: rules({ comment: ['#008000', 'italic'], string: '#a31515', 'constant.numeric': '#098658', 'storage,keyword': '#0000ff', 'keyword.control': '#af00db', 'entity.name.function,support.function': '#795e26', variable: '#001080', 'entity.name.type': '#267f99' }) },
    { 'editor-background': '#ffffff', 'editor-foreground': '#000000', 'textCodeBlock-background': '#dcdcdc66', 'panel-border': '#80808059', 'sideBar-background': '#f3f3f3', 'descriptionForeground': '#717171', 'editorWidget-background': '#f3f3f3' }],
  dark: ['vscode-dark', { appearance: 'dark', foreground: '#d4d4d4', tokenColors: rules({ comment: ['#6a9955', 'italic'], string: '#ce9178', 'constant.numeric': '#b5cea8', 'storage,keyword': '#569cd6', 'keyword.control': '#c586c0', 'entity.name.function,support.function': '#dcdcaa', variable: '#9cdcfe', 'entity.name.type': '#4ec9b0' }) },
    { 'editor-background': '#1e1e1e', 'editor-foreground': '#d4d4d4', 'textCodeBlock-background': '#0a0a0a66', 'panel-border': '#80808059', 'sideBar-background': '#252526', 'descriptionForeground': '#ccccccb3', 'editorWidget-background': '#252526' }],
  gray: ['vscode-light', { appearance: 'light', foreground: '#1f1f1f', tokenColors: rules({ comment: '#008000', string: '#a31515', 'constant.numeric': '#098658', 'storage,keyword': '#0000ff', 'keyword.control': '#af00db', 'entity.name.function,support.function': '#795e26', variable: '#001080', 'entity.name.type': '#267f99' }) },
    { 'editor-background': '#e8e8e8', 'editor-foreground': '#1f1f1f', 'textCodeBlock-background': '#dedede', 'panel-border': '#b5b5b5', 'sideBar-background': '#dbdbdb', 'descriptionForeground': '#4a4a4a', 'editorWidget-background': '#dbdbdb' }],
  contrast: ['vscode-high-contrast', { appearance: 'dark', foreground: '#ffffff', tokenColors: rules({ comment: '#7ca668', string: '#ce9178', 'constant.numeric': '#b5cea8', 'storage,keyword': '#569cd6', 'keyword.control': '#c586c0', 'entity.name.function,support.function': '#dcdcaa', variable: '#9cdcfe', 'entity.name.type': '#4ec9b0' }) },
    { 'editor-background': '#000000', 'editor-foreground': '#ffffff', 'textCodeBlock-background': '#000000', 'contrastBorder': '#6fc3df', 'sideBar-background': '#000000', 'descriptionForeground': '#ffffffb3', 'editorWidget-background': '#0c141f' }],
};
const CODE = 'import { read } from "node:fs";\n\n// Reads one page.\nexport async function page(size = 42) {\n  const text = await read("notes.md", size);\n  return text.trim() ?? null;\n}';
const DIAGRAM = 'flowchart LR\n  Draft --> Review\n  Review --> Published\n';
const TABLE = '| Fruit | Price, each | Formula |\n| --- | ---: | --- |\n| **Apple** | 1.20 | $x^2$ |\n| Pear "ripe" | 0.80 | `a\\|b` ![dot](assets/dot.svg) |';
const TEXT = `Read the page first.\n\n\`\`\`ts\n${CODE}\n\`\`\`\n\nThe prices:\n\n${TABLE}\n\n\`\`\`mermaid\n${DIAGRAM}\`\`\`\n\n\`\`\`nolanguage\nleft as it is\n\`\`\`\n\nPublished is the last word.`;

/** Colored code, a table's copy button, and a diagram's source; needs the built webview and highlighter. */
export async function verifyReading(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className, style: document.documentElement.style.cssText })), viewport = page.viewportSize();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const theme = name => page.evaluate(([name, className, colors]) => { document.body.className = className; for (const [key, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${key}`, value); document.body.dataset.vscodeThemeId = name; }, [name, THEMES[name][0], THEMES[name][2]]);
  await page.evaluate(themes => { window.__codeThemes = themes; }, Object.fromEntries(Object.entries(THEMES).map(([name, [, theme]]) => [name, theme])));
  await theme('light');
  const show = (text, streaming = false) => page.evaluate(({ text, streaming }) => {
    const { assistant } = window.__fixtures;
    window.__replace({ transcript: [{ ...assistant, key: 'reading', item: { ...assistant.item, id: 'reading', messageId: 'reading-message', status: streaming ? 'running' : 'completed', streaming, text } }], pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null } });
  }, { text, streaming });
  await page.setViewportSize({ width: 760, height: 1000 }); await show(TEXT);
  const block = page.locator('.transcript-list .code-block').first(), code = block.locator('code');
  const piece = text => code.locator('.code-block-text > span').filter({ hasText: text }).first();
  const color = text => piece(text).evaluate(element => getComputedStyle(element).color);
  const colored = value => page.waitForFunction(value => [...document.querySelectorAll('.code-block-text > span')].some(element => getComputedStyle(element).color === value), value);

  // Colors are the theme's own, also after it changed, and the text is the source.
  // VS Code's page style colors every code element for its inline badges; a block keeps the color of the editor's text.
  const badge = await page.addStyleTag({ content: '@layer vscode-default { code { color: rgb(1, 2, 3); } }' });
  assert.notEqual(await page.locator('.code-block-body code').first().evaluate(element => getComputedStyle(element).color), 'rgb(1, 2, 3)'); await badge.evaluate(element => element.remove());
  await colored('rgb(0, 128, 0)'); assert.equal(await color('// Reads'), 'rgb(0, 128, 0)'); assert.equal(await piece('// Reads').evaluate(element => getComputedStyle(element).fontStyle), 'italic'); assert.equal(await color('"notes.md"'), 'rgb(163, 21, 21)'); assert.equal(await color('42'), 'rgb(9, 134, 88)');
  assert.equal(await code.textContent(), `${CODE}\n`); assert.equal(await page.locator('.code-block').filter({ hasText: 'left as it is' }).locator('.code-block-text > span').count(), 0, 'An unknown language stays plain');
  const height = () => block.evaluate(element => element.getBoundingClientRect().height), tall = await height();
  await page.locator('.mermaid-svg svg').waitFor();
  for (const name of Object.keys(THEMES)) {
    await theme(name); const comment = { light: 'rgb(0, 128, 0)', dark: 'rgb(106, 153, 85)', gray: 'rgb(0, 128, 0)', contrast: 'rgb(124, 166, 104)' }[name]; await colored(comment); assert.equal(await color('// Reads'), comment); await page.locator('.mermaid-svg svg').waitFor();
    if (evidence) { await page.mouse.move(2, 2); await page.waitForTimeout(250); await page.screenshot({ path: `${evidence}/reading-${name}.png` }); }
  }
  await theme('light'); await colored('rgb(0, 128, 0)'); assert.equal(await height(), tall, 'Colors change no height');
  const copied = method => page.waitForFunction(method => window.__requests.some(request => request.method === method), method).then(() => page.evaluate(method => window.__requests.findLast(request => request.method === method).params.text, method));
  const forget = () => page.evaluate(() => { window.__requests = []; });
  await forget(); await block.getByRole('button', { name: 'Copy code' }).click(); assert.equal(await copied('copyText'), CODE);

  // Cite inside colored code: over several pieces and lines, and back again from the quote.
  const select = (root, from, to) => page.locator(root).first().evaluate((element, [from, to]) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), all = element.textContent, start = all.indexOf(from), end = all.indexOf(to, start) + to.length, range = document.createRange(); let at = 0;
    while (walker.nextNode()) { const { length } = walker.currentNode; if (start >= at && start < at + length) range.setStart(walker.currentNode, start - at); if (end > at && end <= at + length) range.setEnd(walker.currentNode, end - at); at += length; }
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); return String(selection);
  }, [from, to]);
  const cite = async (root, from, to, target) => {
    const chosen = await select(root, from, to); await target.click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Selected text' }); await menu.waitFor(); return { chosen, menu };
  };
  const quoted = 'function page(size = 42) {\n  const text';
  let opened = await cite('.code-block code', 'function page', 'const text', piece('function')); assert.equal(opened.chosen, quoted);
  await forget(); await opened.menu.getByRole('menuitem', { name: 'Copy as plain text' }).click(); assert.equal(await copied('copyText'), quoted);
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] } }));
  const message = page.getByRole('textbox', { name: 'Message', exact: true }), mark = () => page.evaluate(() => [...CSS.highlights.get('t3-assistant-citation')].map(range => String(range)).join(''));
  await message.fill(''); opened = await cite('.code-block code', 'function page', 'const text', piece('function')); await opened.menu.getByRole('menuitem', { name: 'Cite', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Message"]').value.includes('❝1')); assert.ok(JSON.stringify(await page.evaluate(() => window.__drafts)).includes('function page(size = 42)'), 'The quote holds the code');
  await page.evaluate(() => getSelection().removeAllRanges()); await page.locator('.context-chip .context-label').click(); await page.waitForFunction(() => CSS.highlights.has('t3-assistant-citation')); assert.equal(await mark(), quoted, 'The quote finds its place in the colored code');
  await theme('dark'); await colored('rgb(106, 153, 85)'); assert.equal(await mark(), quoted); await theme('light'); await colored('rgb(0, 128, 0)'); assert.equal(await mark(), quoted); if (evidence) await page.screenshot({ path: `${evidence}/reading-cite.png` });
  await message.fill(''); await page.evaluate(() => { CSS.highlights.delete('t3-assistant-citation'); window.__replace({ fork: undefined }); });

  // A theme change while something is selected or marked keeps both on the same characters.
  await select('.code-block code', 'function page', 'const text');
  await page.evaluate(() => { const range = getSelection().getRangeAt(0).cloneRange(); window.__marked = range; CSS.highlights.set('t3-assistant-citation', new Highlight(range)); });
  await theme('dark'); await colored('rgb(106, 153, 85)');
  assert.deepEqual(await page.evaluate(() => [String(getSelection()), String(window.__marked)]), [quoted, quoted]);
  await page.evaluate(() => { CSS.highlights.delete('t3-assistant-citation'); getSelection().removeAllRanges(); }); await theme('light'); await colored('rgb(0, 128, 0)');

  // A secret cut into pieces by the colors is painted over whole.
  await show('```ts\nconst mail = user@example.com + 10.0.0.12;\n```'); await colored('rgb(0, 0, 255)'); assert.ok(await page.locator('.code-block-text > span').count() > 2);
  await page.evaluate(() => window.__replace({ broadcastMode: true })); await page.waitForFunction(() => (CSS.highlights.get('broadcast')?.size ?? 0) > 0);
  assert.equal(await page.evaluate(() => { const hidden = [...CSS.highlights.get('broadcast')].map(range => range.startContainer.data.slice(range.startOffset, range.endOffset)).join(''); return hidden.includes('user@example.com') && hidden.includes('10.0.0.12'); }), true);
  await page.evaluate(() => window.__replace({ broadcastMode: false }));

  // While a reply is written: a closed block gets its colors once, an open one stays plain until it is closed.
  await show('Now:\n\n```ts\nconst first = 1;\n```\n\n- item\n\n  ```ts\n  const second = 2;', true); await page.waitForFunction(() => document.querySelectorAll('.code-block').length === 2 && document.querySelector('.code-block .code-block-text > span'));
  const pieces = at => page.locator('.code-block').nth(at).locator('.code-block-text > span').count(); assert.equal(await pieces(1), 0, 'An open block is plain');
  await page.evaluate(() => { window.__lost = 0; const [first] = document.querySelectorAll('.code-block'); new MutationObserver(() => { window.__lost++; }).observe(first, { childList: true, subtree: true, characterData: true }); });
  await show('Now:\n\n```ts\nconst first = 1;\n```\n\n- item\n\n  ```ts\n  const second = 2;\n  ```\n\n  More', true); await page.waitForFunction(() => document.querySelectorAll('.code-block')[1]?.querySelector('.code-block-text > span'));
  await show('Now:\n\n```ts\nconst first = 1;\n```\n\n- item\n\n  ```ts\n  const second = 2;\n  ```\n\n  More text.'); await page.getByText('More text.').waitFor(); assert.equal(await page.evaluate(() => window.__lost), 0, 'A finished block is not drawn again');

  // A chat that was left is not colored to its end: the next one's code does not wait for it. One pause is one piece of that work.
  await page.evaluate(() => { const Channel = window.MessageChannel; window.__channel = Channel; window.__pieces = 0; window.MessageChannel = class extends Channel { constructor() { super(); window.__pieces++; } }; });
  await show(`\`\`\`ts\n${Array.from({ length: 5000 }, (_, line) => `const n${line} = f("${line}");`).join('\n')}\n\`\`\``); await page.waitForFunction(() => window.__pieces > 3);
  await show('Next:\n\n```ts\nconst next = 1;\n```'); await page.evaluate(() => { window.__pieces = 0; }); await page.waitForFunction(() => document.querySelector('.code-block .code-block-text > span') && document.querySelectorAll('.code-block').length === 1);
  const pieces2 = await page.evaluate(() => { window.MessageChannel = window.__channel; return window.__pieces; }); assert.ok(pieces2 < 8, `The next chat waited for ${pieces2} pieces of the one before`);

  // The table's menu.
  await show(TEXT); const table = page.locator('.markdown-table'), button = table.getByRole('button', { name: 'Copy table' }), menu = page.getByRole('menu', { name: 'Copy table' }); await button.waitFor();
  const choose = async name => { await forget(); await button.click(); await menu.getByRole('menuitem', { name, exact: true }).click(); await menu.waitFor({ state: 'detached' }); await table.getByRole('button', { name: 'Copied' }).waitFor(); await button.waitFor(); };
  await button.click(); assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), ['Copy as Markdown', 'Copy as CSV', 'Copy as HTML', 'Copy for chat apps', 'Copy as PNG']);
  if (evidence) for (const name of ['light', 'dark', 'gray']) { await theme(name); await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/reading-table-menu-${name}.png` }); }
  await theme('light'); await page.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' });
  await choose('Copy as Markdown'); assert.match(await copied('copyText'), /\| \*\*Apple\*\* +\| +1\.20 +\| \$x\^2\$ +\|/); assert.ok((await copied('copyText')).includes('![dot](assets/dot.svg)'), 'A picture keeps its own address');
  await choose('Copy as CSV'); assert.match(await copied('copyText'), /"Price, each"[\s\S]*\$x\^2\$[\s\S]*"Pear ""ripe"""/);
  const clipboard = type => page.evaluate(async type => { const [item] = await navigator.clipboard.read(); return item.types.includes(type) ? await (await item.getType(type)).text() : null; }, type);
  await choose('Copy as HTML'); assert.match(await clipboard('text/plain'), /^<table/); assert.match(await clipboard('text/html'), /<table[\s\S]*Apple/);
  await choose('Copy for chat apps'); assert.match(await clipboard('text/plain'), /Apple/); assert.ok(await clipboard('text/html'));
  await choose('Copy as PNG'); const picture = await page.evaluate(async () => { const [item] = await navigator.clipboard.read(), blob = await item.getType('image/png'), bitmap = await createImageBitmap(blob); return { width: bitmap.width, height: bitmap.height, data: [...new Uint8Array(await blob.arrayBuffer())] }; });
  assert.ok(picture.width > 150 && picture.height > 80); if (evidence) await (await import('node:fs/promises')).writeFile(`${evidence}/reading-table-copied.png`, Buffer.from(picture.data));
  // Where the page may not write it, formatted text arrives as plain text and a picture says why not.
  await page.evaluate(() => { window.__write = navigator.clipboard.write; navigator.clipboard.write = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await choose('Copy as HTML'); assert.match(await copied('copyText'), /^<table/); await button.click(); await menu.getByRole('menuitem', { name: 'Copy as PNG' }).click(); await table.getByRole('alert').filter({ hasText: 'Clipboard access was denied.' }).waitFor(); await page.evaluate(() => { delete navigator.clipboard.write; });
  opened = await cite('.markdown-table table', 'Apple', '1.20', table.getByText('Apple')); await page.keyboard.press('Escape');
  await table.locator('.katex').first().click({ button: 'right' }); await page.getByRole('menu', { name: 'Equation' }).waitFor(); await page.keyboard.press('Escape');

  // A diagram and its source.
  const diagram = page.locator('.mermaid-visual'); await diagram.locator('svg[id]').waitFor(); await forget(); await diagram.getByRole('button', { name: 'Copy code' }).click(); assert.equal(await copied('copyText'), DIAGRAM.slice(0, -1)); await diagram.getByRole('button', { name: 'Expand diagram' }).waitFor();
  await diagram.getByRole('button', { name: 'Show code' }).click(); await diagram.waitFor({ state: 'detached' });
  const source = page.locator('.code-block').filter({ hasText: 'Draft --> Review' }); assert.equal(await source.locator('code').textContent(), DIAGRAM);
  if (evidence) for (const name of ['light', 'dark', 'gray']) { await theme(name); await page.mouse.move(2, 2); await page.waitForTimeout(300); await page.screenshot({ path: `${evidence}/reading-diagram-source-${name}.png` }); } await theme('light');
  await show('Elsewhere'); await source.waitFor({ state: 'detached' }); await show(TEXT); await source.waitFor(); await source.getByRole('button', { name: 'Show diagram' }).click(); await diagram.locator('svg[id]').waitFor();

  await page.evaluate(([state, className, style]) => { document.body.className = className; document.documentElement.style.cssText = style; delete document.body.dataset.vscodeThemeId; window.__codeThemes = undefined; window.__replace({ ...state }); }, [original.state, original.className, original.style]);
  await page.setViewportSize(viewport); await table.waitFor({ state: 'detached' });
  console.log('PASS: code has the colors of the theme, once and only when finished; Cite, selection, copy and masking keep every character; a table copies in five forms; a diagram shows its source and back.');
}
