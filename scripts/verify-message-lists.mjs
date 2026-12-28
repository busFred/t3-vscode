import assert from 'node:assert/strict';
import { THEMES } from './verify-fork-drafts.mjs';

/** Numbered lists of the message box close their gaps and take another number from the right-click menu; a code block there can turn its line wrap off. */
export async function verifyMessageLists(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), body = await page.evaluate(() => [document.body.className, document.documentElement.style.cssText]), message = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize({ width: 760, height: 620 }); await page.evaluate(() => window.__replace({ fork: { window: 'one', groups: [] }, pending: { approvals: [], userInputs: [], secrets: [] } }));
  const text = async (wanted, what) => { await page.waitForFunction(wanted => document.querySelector('[aria-label="Message"]').value === wanted, wanted, { timeout: 4000 }).catch(async () => assert.equal(await message.inputValue(), wanted, what ?? 'The text')); };
  const at = (words, end = false) => message.evaluate((field, [words, end]) => { const place = field.value.indexOf(words) + (end ? words.length : 0); field.focus(); field.setSelectionRange(place, place); }, [words, end]), undo = 'Control+z', redo = 'Control+Shift+z';
  const themed = async file => { if (evidence) for (const [name, [kind, colors]] of Object.entries(THEMES)) { await page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, [kind, colors]); await page.screenshot({ path: `${evidence}/${file}-${name}.png` }); } };
  const starts = async value => { await message.fill(value); await text(value); };

  // What went on from the item above still does; the new numbers are an undo step of their own, and a typed number stays.
  for (const [from, before, after, undone] of [['1. a\n2. b\n3. c', 'a', 'a\n1. b\n2. c', 'a\n\n2. b\n3. c'], ['1. a\n2. b\n3. c', 'b', '1. a\n\nb\n\n2. c', '1. a\n\nb\n\n3. c'], ['1. a\n5. b\n6. c', 'a', 'a\n\n5. b\n6. c', '1. a\n5. b\n6. c']]) {
    await starts(from); await at(before); await page.keyboard.press('Backspace'); await text(after); await page.keyboard.press(undo); await text(undone, `One undo after ${JSON.stringify(from)}`); if (undone !== from) { await page.keyboard.press(undo); await text(from); }
    await page.keyboard.press(redo); await text(undone === from ? after : undone); if (undone !== from) { await page.keyboard.press(redo); await text(after, 'And forward again'); }
  }
  // An item typed below a list joins it. Our own edits of a list are the user's too, and keep the cursor.
  await starts('1. a\n2. b\n\nend\n\n3. c'); await at('end'); await page.keyboard.type('3. '); await text('1. a\n2. b\n3. end\n4. c'); await page.keyboard.type('x'); await text('1. a\n2. b\n3. xend\n4. c');
  const ten = Array.from({ length: 11 }, (_, index) => `${index + 1}. item ${index + 1}`); await starts(ten.join('\n')); const cut = ten[0].length + 1;
  await message.evaluate((field, cut) => { field.focus(); field.setSelectionRange(0, cut); }, cut); await page.keyboard.press('Backspace'); await text(Array.from({ length: 10 }, (_, index) => `${index + 1}. item ${index + 2}`).join('\n'));
  await starts('1. a\n2. b\n3. c'); await at('b', true); await page.keyboard.press('Tab'); await text('1. a\n   2. b\n2. c'); await page.keyboard.type('!'); await page.keyboard.press('Shift+Tab'); await page.keyboard.type('?'); await text('1. a\n2. b!?\n3. c', 'Into the item above and out again');
  // A text that comes from elsewhere keeps its numbers.
  const given = '4. d\n5. e\n\n9. x'; await page.evaluate(given => window.postMessage({ event: 'initializeDraft', data: { draftKey: window.__state.activeThreadId, draft: { text: given, contexts: [], attachments: [] } } }, '*'), given); await text(given);

  // The menu is VS Code's own. The box names what its rows can do, and the rows come back as an event.
  await starts('1. a\n2. b\n\nnow\n\n5. c\n6. d'); const field = page.locator('.composer-field'), say = () => field.evaluate(node => node.dataset.vscodeContext ? JSON.parse(node.dataset.vscodeContext) : null), row = what => page.evaluate(what => window.postMessage({ event: 'listNumber', data: what }, '*'), what), item = words => page.locator('.message-text li').filter({ hasText: new RegExp(`^${words}$`) });
  const onNumber = async words => { const box = await item(words).boundingBox(); await page.mouse.click(box.x - 10, box.y + box.height / 2, { button: 'right' }); };
  await onNumber('c'); assert.deepEqual(await say(), { t3List: true, t3ListContinue: true, t3ListRestart: true }); await row('continue'); await text('1. a\n2. b\n\nnow\n\n3. c\n4. d', 'What follows goes on from it'); await page.keyboard.press(undo); await text('1. a\n2. b\n\nnow\n\n5. c\n6. d', 'One step');
  await item('c').click({ button: 'right' }); assert.equal((await say()).t3ListContinue, true, 'On its words too'); await row('restart'); await text('1. a\n2. b\n\nnow\n1. c\n2. d'); await item('a').click({ button: 'right' }); assert.deepEqual(await say(), { t3List: true, t3ListContinue: false, t3ListRestart: false });
  await page.locator('.message-text p').filter({ hasText: /^now$/ }).click({ button: 'right' }); assert.equal(await say(), null); await row('restart'); await text('1. a\n2. b\n\nnow\n1. c\n2. d', 'Nothing where no list is');
  await onNumber('c'); await row('ask'); const panel = page.getByRole('dialog', { name: 'Start at', exact: true }), number = panel.getByRole('spinbutton'); await panel.waitFor(); assert.equal(await number.inputValue(), '1'); await number.fill('99'); await themed('list-number'); await number.press('Enter'); await panel.waitFor({ state: 'detached' });
  await text('1. a\n2. b\n\nnow\n\n99. c\n100. d'); assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Message'); await onNumber('c'); await row('ask'); await panel.waitFor(); await page.keyboard.press('Escape'); await panel.waitFor({ state: 'detached' }); await text('1. a\n2. b\n\nnow\n\n99. c\n100. d');

  // The button of one block, without a word to the text. The cursor stays where it is.
  const code = 'const words = "a long line that goes on and on until it is wider than the message box can ever be, and then some more";', two = `\`\`\`js\n${code}\n\`\`\`\n\n\`\`\`\nshort\n\`\`\``; await starts(two); await at('long'); const blocks = page.locator('.message-code'), wrap = blocks.first().getByRole('button'), pre = blocks.first().locator('pre'), wide = () => pre.evaluate(node => node.scrollWidth > node.clientWidth + 1);
  assert.equal(await wide(), false); assert.equal(await wrap.getAttribute('title'), 'Disable line wrap'); const caret = await message.evaluate(input => input.selectionStart); await themed('code-wrapped'); await wrap.click(); assert.equal(await wide(), true); assert.equal(await wrap.getAttribute('title'), 'Wrap lines'); assert.equal(await wrap.getAttribute('aria-pressed'), 'false'); assert.equal(await blocks.nth(1).getAttribute('data-wrap'), 'true');
  assert.equal(await message.evaluate(input => input.selectionStart), caret); await page.keyboard.type('very '); await text(two.replace('long', 'very long')); assert.equal(await wide(), true, 'It stays so while the user writes'); await themed('code-unwrapped'); await page.keyboard.press(undo); await wrap.click(); assert.equal(await wide(), false);

  await message.fill(''); await page.evaluate(([original, [name, css]]) => { document.body.className = name; document.documentElement.style.cssText = css; window.__replace({ fork: undefined, ...original }); }, [original, body]); if (viewport) await page.setViewportSize(viewport);
  console.log('PASS: numbered lists of the message box close their gaps in an undo step of their own and take another number from the menu; a code block there turns its line wrap off.');
}
