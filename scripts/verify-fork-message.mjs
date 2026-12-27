import assert from 'node:assert/strict';
import { removeLabel } from './messageBox.mjs';

const THEMES = {
  light: ['vscode-light', { foreground: '#3b3b3b', descriptionForeground: '#616161', 'editor-foreground': '#3b3b3b', 'editor-background': '#ffffff', 'editorWidget-background': '#f8f8f8', 'sideBar-background': '#f8f8f8', 'input-background': '#ffffff', 'input-foreground': '#3b3b3b', 'input-border': '#cecece', 'widget-border': '#e5e5e5', 'panel-border': '#e5e5e5' }],
  dark: ['vscode-dark', { foreground: '#cccccc', descriptionForeground: '#9d9d9d', 'editor-foreground': '#cccccc', 'editor-background': '#1f1f1f', 'editorWidget-background': '#202020', 'sideBar-background': '#181818', 'input-background': '#313131', 'input-foreground': '#cccccc', 'input-border': '#3c3c3c', 'widget-border': '#313131', 'panel-border': '#2b2b2b' }],
  gray: ['vscode-light', { foreground: '#202020', descriptionForeground: '#505050', 'editor-foreground': '#202020', 'editor-background': '#f0f0f0', 'editorWidget-background': '#e6e6e6', 'sideBar-background': '#dbdbdb', 'input-background': '#fafafa', 'input-foreground': '#202020', 'input-border': '#a8a8a8', 'widget-border': '#b4b4b4', 'panel-border': '#b4b4b4' }],
};
const quote = (n, comment) => ({ type: 'assistant', contextId: `quote_${n}`, citation: { version: 1, environmentId: 'fixture', threadId: 'thread-one', messageId: `m${n}`, text: 'Approvals and questions appear above the composer', start: 0, end: 49, prefix: '', suffix: '', ...(comment ? { comment } : {}) } });
const elsewhere = (id, path, kind) => ({ type: 'environment', record: { version: 1, kind: 'environment', contextId: id, label: path.split('/').at(-1), environmentId: 'work', file: { cwd: '/srv/app', path, kind, machine: 'Work server' } } });
const FILE = { type: 'file', uri: 'file:///tmp/t3-vscode/src/client.ts', path: 'src/client.ts', label: 'src/client.ts', inlineText: '@src/client.ts:4-9', range: { start: { line: 4, column: 1 }, end: { line: 9, column: 5 } }, text: 'code' };

/** The message box itself: its text stays what it is letter by letter through every edit, undo and redo; labels work whole; input methods, right-to-left text, and typing in a very long message. */
export async function verifyForkMessage(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), look = await page.evaluate(() => [document.body.className, document.documentElement.style.cssText]), input = await page.context().newCDPSession(page);
  const message = page.getByRole('textbox', { name: 'Message', exact: true }), value = () => message.inputValue(), text = wanted => page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await value(), wanted));
  const place = (start, end = start) => message.evaluate((field, range) => { field.focus(); field.setSelectionRange(...range); }, [start, end]), at = () => message.evaluate(field => [field.selectionStart, field.selectionEnd]);
  await page.setViewportSize({ width: 760, height: 900 });
  const draft = (body, contexts = [], attachments = []) => page.evaluate(([text, contexts, attachments]) => window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft: { text, contexts, attachments } } }, '*'), [body, contexts, attachments]);
  await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] }, queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] } }));

  // Random edits of ours, then all of them back and forth again. After each the text is exactly what it should be.
  await message.fill('');
  const wrong = await message.evaluate(element => {
    const field = element.messageField, pieces = ['a', 'word ', '\n', '\n\n', '\t', '- ', '- [ ] ', '1. ', '> ', '# ', '**', '*', '_', '~~', '`', '```\n', '---\n', '\\', '[a](b)', '$x$ ', '  - x\n', '7) y\n', '- one\n- two\nthree', '&amp;', '<u>x</u>', 'مرحبا ', '👩‍👩‍👧', '\u00a0'];
    let seed = 11; const next = below => { seed = seed * 48271 % 2147483647; return seed % below; };
    for (let round = 0; round < 12; round++) {
      field.load('', true); const states = [''];
      for (let step = 0; step < 25; step++) {
        const before = field.value, start = next(before.length + 1), end = Math.min(before.length, start + (next(3) ? 0 : next(6))), piece = pieces[next(pieces.length)], wanted = before.slice(0, start) + piece + before.slice(end);
        field.replace(start, end, piece); if (field.value !== wanted) return { how: 'edit', before, start, end, piece, value: field.value };
        if (wanted !== before) states.push(wanted);
      }
      for (const [key, order] of [['undo', states.slice(0, -1).reverse()], ['redo', states.slice(1)], ['undo', states.slice(0, -1).reverse()]]) for (const wanted of order) { document.execCommand(key); if (field.value !== wanted) return { how: key, wanted, value: field.value }; }
    }
    return null;
  });
  assert.equal(wrong, null);

  const assist = page.getByRole('button', { name: 'List assist', exact: true }); if (await assist.getAttribute('aria-pressed') !== 'true') await assist.click();
  // Markdown is formatted while it is typed, and typed characters are the text.
  await message.fill(''); const typed = 'Is **this** `code` or *not* ~~old~~ [a](b) 2 * 3?'; await message.pressSequentially(typed); await text(typed);
  assert.deepEqual(await message.evaluate(field => ['strong', 'code', 'em', 's'].map(tag => field.querySelector(tag)?.textContent)), ['this', 'code', 'not', 'old']);
  for (const wanted of [typed.slice(0, -1), typed.slice(0, -2)]) { await message.press('Control+z'); await text(wanted); }
  await message.press('Control+y'); await text(typed.slice(0, -1));
  await message.fill(''); await message.pressSequentially('- one'); await message.press('Shift+Enter'); await message.pressSequentially('two'); await text('- one\n- two'); assert.equal(await message.evaluate(field => field.querySelectorAll('ul > li').length), 2);
  // Words that come at once, as from a dictation, are one step. A dictation can take back what it wrote.
  await message.fill('Before '); await place(7); const said = 'said **at once**\n- with a list\nand a line'; await input.send('Input.insertText', { text: said }); await text(`Before ${said}`); await message.press('Control+z'); await text('Before '); await message.press('Control+y'); await text(`Before ${said}`);
  // All of it marked is the whole text, with the list it begins with.
  await message.fill('1. one\n2. two'); await message.press('Control+a'); await message.press('Control+x'); await text(''); await message.press('Control+v'); await text('1. one\n2. two'); await message.press('Control+a'); await message.press('Delete'); await text(''); await message.press('Control+z'); await text('1. one\n2. two');

  // The same when the marking comes from outside the editor, as from another program, also with a check box first and an empty line last.
  for (let round = 0; round < 3; round++) { await message.fill('- [x] Done'); await message.press('End'); await message.press('Shift+Enter'); await message.press('Shift+Enter'); await text('- [x] Done\n'); await message.fill('1. parent\n2. child'); await text('1. parent\n2. child'); }

  // Every kind of label, as one piece each.
  const picture = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#165ba8"/><circle cx="200" cy="100" r="70" fill="white"/></svg>').toString('base64')}`;
  const full = 'Why does [build.log](t3-context://v1/environment/environment_w0) fail in [logs](t3-context://v1/environment/environment_w1) since **today**? See `npm test` with $review now.\n\n1. Compare [Image 1: close button] with [Image 2]\n2. Read @src/client.ts:4-9 and [notes.pdf](t3-context://v1/file/file_1)\n3. [❝1 “Approvals and questions appear above the c…”](t3-context://v1/assistant-quote/quote_1) and [❝2 wrong](t3-context://v1/assistant-quote/quote_2)\n- [ ] ask [Check preview tabs](t3-context://v1/thread/thread_x) and [gone](t3-context://v1/terminal/t_1)\n\n> *quoted* ~~old~~ text\n\n```ts\nconst a = 1;\n```';
  await page.evaluate(() => { window.__mentionAnswers = ({ method, params }) => method === 'machineFileState' ? 'copied' : method === 'composerSuggestions' && params.kind === 'skill' ? [{ id: 'skill:review', kind: 'skill', value: '$review ', skillName: 'Review', label: '/skill:review', description: 'Review code changes' }] : undefined; });
  await message.fill(''); await draft(full, [elsewhere('environment_w0', 'logs/build.log', 'file'), elsewhere('environment_w1', 'logs', 'directory'), quote(1), quote(2, 'wrong'), FILE, { type: 'thread', record: { version: 1, kind: 'thread', contextId: 'thread_x', label: 'Check preview tabs', title: 'Check preview tabs', threadId: 'x', environmentId: 'fixture' } }],
    [{ key: 'a', contextId: 'image_1_a', number: 1, words: ['close button'], given: ['close button'], name: 'a.png', mimeType: 'image/png', sizeBytes: 2000, previewUrl: picture, attachment: { type: 'image', id: 'a', name: 'a.png', mimeType: 'image/png', sizeBytes: 2000 } }, { key: 'b', contextId: 'image_2_b', number: 2, words: [''], name: 'image.png', mimeType: 'image/png', sizeBytes: 2000, previewUrl: picture, attachment: { type: 'image', id: 'b', name: 'image.png', mimeType: 'image/png', sizeBytes: 2000 } }, { key: 'c', contextId: 'file_1', name: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 123456, attachment: { type: 'file', id: 'c', name: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 123456 } }]);
  await text(full); await message.locator('[title="Review code changes"]').waitFor(); await text(full);
  assert.deepEqual(await message.locator('.message-chip').allTextContents(), ['build.logWork server', 'logsWork server, path only', 'Review', '1close button', '2Picture', 'src/client.ts:4-9', 'notes.pdf', '1 “Approvals and questions appear above the c…”', '2 wrong', 'Check preview tabs', 'gone']);
  await message.evaluate(field => { field.style.maxHeight = 'none'; });
  if (evidence) for (const [theme, [className, colors]] of Object.entries(THEMES)) { await page.evaluate(([className, colors]) => { document.body.className = className; for (const [key, color] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${key}`, color); }, [className, colors]); await page.waitForTimeout(100); await page.locator('.composer-box').screenshot({ path: `${evidence}/message-labels-${theme}.png` }); }
  await page.evaluate(([className, style]) => { document.body.className = className; document.documentElement.style.cssText = style; }, look); await message.evaluate(field => { field.style.maxHeight = ''; });
  // The cursor goes over a label in one step, and Backspace and Delete take all of it, one undo step each.
  const from = full.indexOf('[logs]'), to = full.indexOf(' since'); await place(from); await message.press('ArrowRight'); assert.deepEqual(await at(), [to, to]); await message.press('ArrowLeft'); assert.deepEqual(await at(), [from, from]); await message.press('Shift+ArrowRight'); assert.deepEqual(await at(), [from, to]);
  await place(from); await message.press('Delete'); await text(full.slice(0, from) + full.slice(to)); await message.press('Control+z'); await text(full);
  await removeLabel(page, message.locator('.context-chip', { hasText: '2 wrong' })); const less = full.replace('[❝2 wrong](t3-context://v1/assistant-quote/quote_2)', ''); await text(less); await message.press('Control+z'); await text(full); assert.equal(await message.locator('.context-chip', { hasText: '2 wrong' }).count(), 1);
  // A click on a quote shows what it cites, Ctrl+click opens its comment.
  await message.locator('.context-chip', { hasText: '2 wrong' }).locator('.context-label').click({ modifiers: ['Control'] }); const comment = page.getByRole('textbox', { name: 'Comment on selected text' }); await comment.waitFor(); assert.equal(await comment.inputValue(), 'wrong'); await comment.fill('right'); await page.getByRole('button', { name: 'Save', exact: true }).click(); const now = full.replace('❝2 wrong', '❝2 right'); await text(now); await message.press('Control+z'); await text(full); await message.press('Control+y'); await text(now);

  // An input method: one step for a word, also right behind a label, where the browser would write into it.
  const compose = async (...texts) => { for (const word of texts.slice(0, -1)) await input.send('Input.imeSetComposition', { text: word, selectionStart: word.length, selectionEnd: word.length }); await input.send('Input.insertText', { text: texts.at(-1) }); };
  await place(to); await compose('n', 'ni', 'ni hao', '你好'); await text(`${now.slice(0, to)}你好${now.slice(to)}`); await compose('b', 'ba', '吧'); await text(`${now.slice(0, to)}你好吧${now.slice(to)}`); await message.press('Control+z'); await text(`${now.slice(0, to)}你好${now.slice(to)}`); await message.press('Control+z'); await text(now); await message.press('Control+y'); await text(`${now.slice(0, to)}你好${now.slice(to)}`);
  // Each line runs in the direction of its own words, and the keys follow it.
  await message.fill('مرحبا بالعالم\nHello'); assert.deepEqual(await message.evaluate(field => [...field.children].map(line => getComputedStyle(line).direction)), ['rtl', 'ltr']); await place(0); await message.press('ArrowLeft'); await page.waitForFunction(() => document.querySelector('[aria-label="Message"]').selectionStart === 1, undefined, { timeout: 4000 });

  // Fifty thousand characters: a key is there before the next one can come.
  const long = `${'Some **bold** words, `code` and a list:\n\n- one item here\n- another one\n\n'.repeat(700)}`.slice(0, 50_000); await message.fill(long); await place(25_010);
  const times = await message.evaluate(async field => {
    const times = [];
    for (const letter of 'typing goes on in the middle') { const begun = performance.now(); document.execCommand('insertText', false, letter); field.getBoundingClientRect(); await new Promise(done => { const { port1, port2 } = new MessageChannel(); port1.onmessage = done; requestAnimationFrame(() => port2.postMessage(0)); }); times.push(performance.now() - begun); }
    return times.sort((a, b) => a - b);
  });
  assert.equal((await value()).length, long.length + 28); const [quarter, middle] = [times[times.length >> 2], times[times.length >> 1]]; console.log(`A key in ${long.length} characters: ${quarter.toFixed(0)} ms for the fastest quarter, ${middle.toFixed(0)} ms in the middle, ${times.at(-1).toFixed(0)} ms at most.`);
  // The fastest quarter: other work on the same computer slows single keys.
  assert.ok(quarter < 100, `A key takes ${quarter} ms`);
  await message.fill(''); await page.evaluate(original => { delete window.__mentionAnswers; window.__replace({ ...original, fork: original.fork, queue: original.queue }); }, original); await page.setViewportSize(viewport);
  console.log('PASS: the message box keeps its text letter by letter through random edits, undo and redo; Markdown while typing; words at once; labels as one piece; Ctrl+click on a quote; an input method, right-to-left text and a very long message.');
}
