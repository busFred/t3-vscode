import assert from 'node:assert/strict';
import { THEMES } from './verify-fork-drafts.mjs';

const WORDS = 'The reconnection problem is considered fixed. When the laptop woke up, the client kept its old subscription and waited for events that the server had already stopped sending, so the conversation looked frozen until somebody reloaded the window.';
const ANSWER = `${WORDS}

It **now notices the interruption immediately**, asks \`resumeFrom()\` for everything after the last sequence number $n_{last} + 1$, and is described in [the notes about connections between machines](https://example.com/notes) and in \`src/connectionManager.ts\`, which has considerably more *background information about reconnecting* than this.

- **Waking up:** the subscription is considered interrupted after fifteen seconds without a heartbeat, notwithstanding an apparently healthy socket.
  - A nested entry that is comfortably longer than the column, so that it also needs several lines to be shown.
- [ ] Compatibility: older servers ignore the additional parameter and answer with a complete snapshot, as before.

1. ${WORDS}

> ${WORDS}

## A heading that is certainly longer than the narrow column of this conversation

| Name | Meaning |
| --- | --- |
| one | ${WORDS} |

\`\`\`
${WORDS}
\`\`\`

A line that was ended by hand after the reconnection
keeps its end, also when the paragraph is considerably longer than the column is wide.`;
const MESSAGE = `Please look into the reconnection: ${WORDS}`;

/** Longer text with even edges: which text has them, that its lines are filled without wide gaps, and that copy, quote and search give the same as without. */
export async function verifyEvenEdges(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className, style: document.documentElement.style.cssText })), viewport = page.viewportSize();
  const theme = name => page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, THEMES[name]);
  const show = (text, on, streaming = false) => page.evaluate(([text, on, streaming, message]) => { const { assistant, user } = window.__fixtures; window.__replace({ justifiedText: on, activeThreadId: 'thread-one', pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null },
    transcript: [{ ...user, key: 'asked', item: { ...user.item, id: 'asked', messageId: 'asked-message', text: message } }, { ...assistant, key: 'edges', item: { ...assistant.item, id: 'edges', messageId: 'edges-message', text, streaming, status: streaming ? 'running' : 'completed' } }] }); }, [text, on, streaming, MESSAGE]);
  const answer = page.locator('[data-assistant-citation-source="edges-message"]'), set = page.locator('.transcript-list [data-justified]'), marks = page.locator('.transcript-list :is([data-justify], [data-justify-text], [data-justify-part])');
  const fitted = count => page.waitForFunction(count => document.querySelectorAll('.transcript-list [data-justified]').length === count, count);
  await theme('gray'); await page.setViewportSize({ width: 460, height: 900 });

  // Selects by the place in the text, and reads what Ctrl+C, both copies of the menu and a quote take.
  await page.evaluate(() => {
    const root = () => document.querySelector('[data-assistant-citation-source="edges-message"]');
    window.__select = (from, to) => { const point = offset => { const walker = document.createTreeWalker(root(), NodeFilter.SHOW_TEXT); let left = offset; for (let node = walker.nextNode(); ; node = walker.nextNode()) { if (left <= node.length) return [node, left]; left -= node.length; } }; getSelection().setBaseAndExtent(...point(from), ...point(to)); document.dispatchEvent(new Event('selectionchange')); };
    window.__taken = async () => {
      const copied = () => window.__requests.findLast(({ method }) => method === 'copyText')?.params.text, taken = { text: getSelection().toString() }; window.__requests = [];
      root().dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true })); taken.key = copied();
      for (const name of ['copy', 'markdown']) { window.__requests = []; root().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 })); await new Promise(done => setTimeout(done, 40)); const [plain, markdown] = document.querySelectorAll('.selection-context-menu [role=menuitem]'); (name === 'copy' ? plain : markdown)?.click(); taken[name] = copied(); await new Promise(done => setTimeout(done, 20)); }
      return taken;
    };
  });
  const everything = () => page.evaluate(async () => {
    const { length } = document.querySelector('[data-assistant-citation-source="edges-message"]').textContent, result = [], whole = document.querySelector('[data-assistant-citation-source="edges-message"]');
    for (let from = 3; from < length - 60; from += 97) for (const size of [9, 55, 400]) { window.__select(from, Math.min(length, from + size)); result.push(getSelection().toString()); }
    for (const [from, to] of [[4, 90], [60, 420], [240, 700], [300, 330], [500, 1300]]) { window.__select(from, to); result.push(await window.__taken()); }
    getSelection().selectAllChildren(whole); result.push(whole.textContent, await window.__taken()); getSelection().removeAllRanges(); return result;
  });
  const quote = async () => {
    await page.evaluate(() => { window.__drafts = {}; window.__requests = []; window.__select(60, 420); document.querySelector('[data-assistant-citation-source="edges-message"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 })); });
    await page.locator('.selection-context-menu [role=menuitem]').last().click(); await page.locator('.citation-comment').waitFor(); const marked = await page.evaluate(() => [...CSS.highlights.get('t3-citation-comment') ?? []].map(String));
    await page.locator('.citation-comment .primary').click(); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'saveComposerDraft' && params.draft.contexts.some(({ type }) => type === 'assistant')));
    const { contextId: _own, ...citation } = await page.evaluate(() => window.__requests.findLast(({ method, params }) => method === 'saveComposerDraft' && params.draft.contexts.some(({ type }) => type === 'assistant')).params.draft.contexts.find(({ type }) => type === 'assistant'));
    await page.keyboard.press('Escape'); await page.getByRole('textbox', { name: 'Message', exact: true }).fill(''); if (JSON.stringify(citation).length < 400 || !marked.length) assert.fail(JSON.stringify([citation, marked])); return { citation, marked };
  };
  const find = async words => {
    await page.evaluate(() => { window.__mentionAnswers = ({ method }) => method === 'sessionSearchPreviews' ? [] : undefined; window.__requests = []; }); await page.getByRole('button', { name: 'Find in session', exact: true }).click();
    const field = page.getByRole('textbox', { name: 'Find in this session' }); await field.fill(words); await page.waitForFunction(() => window.__requests.some(({ method }) => method === 'searchSession')); await page.waitForTimeout(300);
    const found = await page.evaluate(() => [...CSS.highlights.get('t3-session-matches') ?? []].map(range => [String(range), !!range.cloneContents().querySelector('[data-justify-part="hyphen"]')])); await page.keyboard.press('Escape'); await page.evaluate(() => { delete window.__mentionAnswers; }); return found;
  };

  // Off: the text is as it was, and nothing of this is in the page.
  await show(ANSWER, false); await answer.locator('table').waitFor(); await page.waitForTimeout(100); assert.equal(await marks.count(), 0);
  const plain = { all: await everything(), quote: await quote(), found: await find('subscription') };
  if (evidence) await page.screenshot({ path: `${evidence}/edges-off.png` });

  // On: the answer's text and the user's own message, but no table, heading or code, and no paragraph with lines ended by hand.
  await show(ANSWER, true); await fitted(8); assert.equal(await page.locator('.user-bubble [data-justified]').count(), 1); assert.equal(await answer.locator(':is(table, h2, pre) :is([data-justify], [data-justify-text], [data-justify-part])').count(), 0);
  assert.ok(!(await set.allTextContents()).some(text => text.includes('ended by hand'))); assert.ok(await page.locator('[data-justify-part="hyphen"]').count() > 0, 'A long word is divided');
  const lines = await set.evaluateAll(blocks => blocks.map(block => {
    const range = document.createRange(), { right } = block.getBoundingClientRect(), own = [...block.childNodes].find(node => /^(UL|OL|P|DIV)$/.test(node.nodeName)); range.selectNodeContents(block); if (own) range.setEndBefore(own);
    const ends = new Map(); for (const box of range.getClientRects()) if (box.width) { const at = Math.round((box.top + box.bottom) / 2 / 10); ends.set(at, Math.max(ends.get(at) ?? 0, box.right)); }
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT), context = document.createElement('canvas').getContext('2d'); let widest = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) { if (node.parentElement.closest('.katex, code')) continue; const style = getComputedStyle(node.parentElement); context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`; for (const { index } of node.data.matchAll(/ /g)) { range.setStart(node, index); range.setEnd(node, index + 1); widest = Math.max(widest, range.getBoundingClientRect().width / context.measureText(' ').width); } }
    return { over: Math.max(...ends.values()) - right, filled: [...ends.values()].slice(0, -1).filter(end => right - end < 1.5).length, of: ends.size - 1, widest };
  }));
  for (const line of lines) { assert.ok(line.over < 1.5, 'No line leaves its column'); assert.ok(line.widest <= 2.02, 'No gap is wider than two spaces'); }
  const filled = lines.reduce((sum, line) => sum + line.filled, 0), all = lines.reduce((sum, line) => sum + line.of, 0); assert.ok(filled / all > 0.8, `${filled} of ${all} lines reach the edge`);
  if (evidence) { await answer.locator('p').first().scrollIntoViewIfNeeded(); await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/edges-on.png` }); await theme('dark'); await page.screenshot({ path: `${evidence}/edges-dark.png` }); await theme('gray'); }
  assert.deepEqual(await everything(), plain.all, 'Copied text is the same'); assert.deepEqual(await quote(), plain.quote, 'A quote is the same');
  const found = await find('subscription'); assert.deepEqual(found.map(([text]) => text), plain.found.map(([text]) => text)); assert.ok(found.length > 4);
  assert.ok((await find('considerably')).length + (await find('reconnection')).length > 0);

  // Another width: plain while it changes, then fitted again, with the selection kept.
  await page.evaluate(() => window.__select(20, 90)); const selected = await page.evaluate(() => getSelection().toString()); await page.setViewportSize({ width: 400, height: 900 }); await page.waitForTimeout(400); await fitted(8); assert.equal(await page.evaluate(() => getSelection().toString()), selected); await page.evaluate(() => getSelection().removeAllRanges());

  // While an answer arrives, the lines that are shown stay.
  const words = `${WORDS} It now ${WORDS}`.split(' '), ends = () => answer.locator('[data-justified]').first().evaluate(block => [...block.querySelectorAll('wbr[data-justify-part], [data-justify-part="hyphen"]')].map(mark => { const range = document.createRange(); range.setStart(block, 0); range.setEndBefore(mark); return String(range); }));
  await show(words.slice(0, 20).join(' '), true, true); await answer.locator('[data-justified]').waitFor(); let before = await ends();
  for (let count = 26; count <= words.length; count += 6) { const text = words.slice(0, count).join(' '); await show(text, true, true); await page.waitForFunction(text => document.querySelector('[data-assistant-citation-source="edges-message"]').textContent === text, text); const next = await ends(); assert.deepEqual(next.slice(0, before.length), before); before = next; }
  assert.ok(before.length > 5);

  // Switched off while it is shown, the text is whole again.
  await show(ANSWER, true); await fitted(8); await show(ANSWER, false); await fitted(0); assert.equal(await marks.count(), 0); assert.equal(await answer.textContent(), plain.all.at(-2));

  // A question card: its background, the question and the text of an option.
  await page.evaluate(() => { window.__heights = []; const start = performance.now(), look = () => { const height = document.querySelector('.question-card small:has([data-justify])')?.offsetHeight; if (height && window.__heights.at(-1) !== height) window.__heights.push(height); if (performance.now() - start < 3000) requestAnimationFrame(look); }; look(); });
  await page.evaluate(([words]) => window.__replace({ justifiedText: true, pending: { approvals: [], secrets: [], userInputs: [{ requestId: 'edges', createdAt: '2026-10-06T12:00:00Z', responseCapability: 'live', dismissible: false, questions: [{ id: 'way', header: 'Way', question: `Which way should the client take from now on? ${words}`, multiSelect: false, context: [{ type: 'markdown', markdown: words }], options: [{ label: 'Resume', description: words, value: 'resume' }, { label: 'Reload', description: 'Simple', value: 'reload' }] }] }] } }), [WORDS]);
  const card = page.locator('.question-card'); await card.waitFor(); const closed = page.locator('.question-card.collapsed .request-heading'); if (await closed.count()) await closed.click();
  await card.locator('small').first().waitFor(); await page.waitForFunction(() => document.querySelectorAll('.question-card [data-justified]').length === 3);
  await page.waitForTimeout(600); assert.equal((await page.evaluate(() => window.__heights)).length, 1, 'The text of an option is set once and does not jump');
  for (const part of ['.markdown', 'legend', 'small']) assert.equal(await card.locator(`${part} [data-justified]`).count(), 1, part);
  assert.equal(await card.locator('small').first().textContent(), WORDS); assert.equal(await card.locator('small').last().textContent(), 'Simple'); assert.equal(await card.getByRole('radio', { name: `Resume ${WORDS}` }).count(), 1);
  if (evidence) { await page.setViewportSize({ width: 460, height: 1400 }); await page.waitForTimeout(400); await card.screenshot({ path: `${evidence}/edges-question.png` }); }

  await page.evaluate(([state, className, style]) => { delete window.__select; delete window.__taken; document.body.className = className; document.documentElement.style.cssText = style; window.__replace({ justifiedText: undefined, ...state }); }, [original.state, original.className, original.style]); await page.setViewportSize(viewport);
  console.log(`PASS: Longer text has even edges (${filled} of ${all} lines) in answers, own messages and question cards, stays put while it arrives, and is copied, quoted and found as before.`);
}
