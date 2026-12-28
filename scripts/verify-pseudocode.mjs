import assert from 'node:assert/strict';
import { THEMES } from './verify-fork-drafts.mjs';

const ALGORITHM = String.raw`\begin{algorithm}[H]
\caption{Gradient descent with $\eta$}
\begin{algorithmic}[1]
\Require $x_0 \in \mathbb{R}^n$, step $\eta > 0$
\State $x \gets x_0$
\While{$\lVert \nabla f(x) \rVert > \varepsilon$}
\If{the step is too large}
\State $\eta \gets \eta / 2$ \Comment{smaller}
\EndIf
\State $x \gets x - \eta \nabla f(x)$
\EndWhile
\State \Return $x$
\end{algorithmic}
\end{algorithm}`;
const FENCED = String.raw`\KwIn{a list $L$}
\ForEach{$e \in L$}{
  print $e$\;
}`;
const BROKEN = `\\State $${'x'.repeat(5000)}$`, WORDS = 'for each e in L\n  print e', FENCE = '```';
const TEXT = ['First the usual one, with \\(x\\) in the text:', ALGORITHM, 'Then a fenced one:', `${FENCE}pseudocode\n${FENCED}\n${FENCE}`, 'In plain words:', `${FENCE}pseudocode\n${WORDS}\n${FENCE}`, 'The last word.'].join('\n\n');

/** LaTeX algorithms: drawn only while the machine's setting is on, with the reader loaded at the first one; their source, copy, search and count. */
export async function verifyPseudocode(page, evidence) {
  const original = await page.evaluate(() => ({ state: window.__state, className: document.body.className, style: document.documentElement.style.cssText })), viewport = page.viewportSize(), loads = [];
  const note = request => { if (/pseudocode\.js|\/LM/.test(request.url())) loads.push(request.url().split('/').pop()); }; page.on('request', note);
  const theme = name => page.evaluate(([kind, colors]) => { document.body.classList.remove('vscode-light', 'vscode-dark'); document.body.classList.add(kind); for (const [color, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${color}`, value); }, THEMES[name]);
  const show = (text, { on = true, streaming = false } = {}) => page.evaluate(({ text, on, streaming }) => {
    const { assistant } = window.__fixtures; window.__requests = [];
    window.__replace({ pseudocode: on, transcript: [{ ...assistant, key: 'algorithms', item: { ...assistant.item, id: 'algorithms', messageId: 'algorithms-message', status: streaming ? 'running' : 'completed', streaming, text } }], pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null } });
  }, { text, on, streaming });
  const drawn = page.locator('.pseudocode-drawn'), blocks = page.locator('.transcript-list .code-block'), count = async (locator, wanted, what) => { for (let i = 0; i < 120 && await locator.count() !== wanted; i++) await page.waitForTimeout(25); assert.equal(await locator.count(), wanted, what); };
  const copied = () => page.waitForFunction(() => window.__requests.some(({ method }) => method === 'copyText')).then(() => page.evaluate(() => { const { text } = window.__requests.findLast(({ method }) => method === 'copyText').params; window.__requests = []; return text; }));
  await page.setViewportSize({ width: 760, height: 900 });

  // Off: what it was before, and nothing is loaded for it.
  await show(TEXT, { on: false }); await page.getByText('The last word.').waitFor(); await count(blocks, 2, 'Two fences'); assert.equal(await drawn.count(), 0); assert.deepEqual(loads, []);

  // On: both are drawn and counted, plain words stay code, the formulas are KaTeX's.
  await show(TEXT); await count(drawn, 2, 'Two algorithms'); await count(blocks, 1, 'Plain words'); assert.equal(loads.filter(name => name === 'pseudocode.js').length, 1);
  const first = drawn.first(), row = text => first.locator('.pseudocode-row').filter({ hasText: text });
  assert.deepEqual(await first.locator('.pseudocode-number').allTextContents(), ['', '1', '2', '3', '4', '5', '6', '7', '8']); assert.match(await first.locator('.pseudocode-title').textContent(), /^Algorithm : Gradient descent with/);
  assert.deepEqual(await row('while').first().locator('strong').allTextContents(), ['while', 'do']); assert.equal(await page.locator('.pseudocode-drawn .katex-error').count(), 0); assert.ok(await first.locator('.katex').count() >= 8);
  await page.waitForFunction(() => document.fonts.check('16px "Latin Modern Roman"') && document.fonts.check('bold 16px "Latin Modern Roman"')); assert.ok(loads.includes('LMRoman10-Regular.woff2'));
  if (evidence) {
    for (const name of Object.keys(THEMES)) { await theme(name); await page.mouse.move(2, 2); await page.waitForTimeout(150); await page.screenshot({ path: `${evidence}/pseudocode-${name}.png` }); }
    await page.setViewportSize({ width: 330, height: 900 }); await page.waitForTimeout(200); await page.screenshot({ path: `${evidence}/pseudocode-narrow.png` }); await page.setViewportSize({ width: 760, height: 900 });
  }

  // Its code and back; it is still counted then, so that the number of the next one stays. The copy button has the LaTeX.
  const visual = page.locator('.pseudocode-visual').first(); await visual.getByRole('button', { name: 'Copy code' }).click(); assert.equal(await copied(), ALGORITHM);
  await visual.getByRole('button', { name: 'Show code' }).click(); await count(drawn, 1); assert.equal(await visual.locator('code').textContent(), `${ALGORITHM}\n`); await count(page.locator('.pseudocode-visual'), 2);
  await visual.getByRole('button', { name: 'Show pseudocode' }).click(); await count(drawn, 2);

  // A selection over it copies the LaTeX, one inside it its words with the formulas as LaTeX, never the row numbers.
  const copy = async (from, to) => {
    await page.evaluate(([from, to]) => { const [start, end] = [from, to].map(([selector, at]) => document.querySelectorAll(selector)[at]), range = document.createRange(); range.setStart(start, 0); range.setEnd(end, end.childNodes.length); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); document.activeElement?.blur?.(); }, [from, to]);
    await page.keyboard.press('Control+c'); return copied();
  };
  const over = await copy(['.markdown p', 0], ['.markdown p', 1]); assert.ok(over.startsWith('First the usual one, with $x$ in the text:') && over.includes(`\n\n${ALGORITHM}\n\n`) && over.endsWith('Then a fenced one:'), over);
  assert.equal(await copy(['.pseudocode-row', 2], ['.pseudocode-row', 3]), `${String.raw`while \(\lVert \nabla f(x) \rVert > \varepsilon\) do`}\nif the step is too large then`);
  assert.equal(await copy(['.pseudocode-title', 0], ['.pseudocode-row', 8]), ALGORITHM); await page.evaluate(() => getSelection().removeAllRanges());
  await first.locator('.katex-html .mord').first().click({ button: 'right' }); await page.getByRole('menu', { name: 'Equation' }).waitFor(); await page.keyboard.press('Escape');
  await first.locator('.katex-html .mord').first().click(); await page.locator('.equation-preview').waitFor(); await page.keyboard.press('Escape'); await page.locator('.equation-preview').waitFor({ state: 'detached' });

  await page.evaluate(() => { window.__mentionAnswers = ({ method }) => method === 'sessionSearchPreviews' ? [] : undefined; });
  // Search finds the words of the source once, and a hit in it shows the code.
  await page.getByRole('button', { name: 'Find in session', exact: true }).click(); const find = page.getByRole('textbox', { name: 'Find in this session' }); await find.fill('foreach'); await page.waitForFunction(() => window.__requests.some(({ method }) => method === 'searchSession'));
  await page.evaluate(() => { const { params } = window.__requests.findLast(({ method }) => method === 'searchSession'); window.__replace({ sessionSearch: { ...params, matches: [{ id: 'hit', rowKey: 'algorithms', field: 'text', start: 0, end: 7, occurrence: 0, snippet: 'ForEach', kind: 'assistant' }], total: 1, scanning: false, scannedItems: 1 } }); });
  await find.press('Enter'); await count(drawn, 1, 'The one with the hit shows its code'); await page.waitForFunction(() => [...CSS.highlights.get('t3-session-match') ?? []].some(range => String(range) === 'ForEach' && range.startContainer.parentElement.closest('.code-block'))); await page.keyboard.press('Escape');
  await page.locator('.pseudocode-visual').nth(1).getByRole('button', { name: 'Show pseudocode' }).click(); await count(drawn, 2); await page.evaluate(() => { delete window.__mentionAnswers; window.__replace({ sessionSearch: undefined }); });

  // Unfinished it is code; what cannot be drawn says so above its code.
  await show(TEXT.slice(0, TEXT.indexOf('\\EndWhile')), { streaming: true }); await count(drawn, 0); await count(blocks, 1); assert.ok((await blocks.first().locator('code').textContent()).startsWith('\\begin{algorithm}[H]\n\\caption'));
  await show(`Too long:\n\n${FENCE}pseudocode\n${BROKEN}\n${FENCE}`); await page.getByText('Unable to draw this algorithm:').waitFor(); await count(blocks, 1); assert.equal(await drawn.count(), 0);

  page.off('request', note); await page.evaluate(([state, className, style]) => { document.body.className = className; document.documentElement.style.cssText = style; window.__replace({ pseudocode: undefined, ...state }); }, [original.state, original.className, original.style]); await page.setViewportSize(viewport);
  console.log('PASS: LaTeX algorithms are drawn only while the setting is on, loaded at the first one; they show and copy their source, a part copies as words, and a bad one stays code.');
}
