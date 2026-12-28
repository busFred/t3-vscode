import assert from 'node:assert/strict';
import { drawIn, THEMES } from './checkThemes.mjs';

const WEB = '[ the links start at](https://youtu.be/x?t=1)', FILE = '[the notes](docs/user/composer.md#L4)';
/** Links in the message box: drawn as their words, with their Markdown while the cursor is in them, and never another text than what was written. */
export async function verifyMessageLinks(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), message = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize({ width: 760, height: 760 });
  await page.evaluate(() => window.__replace({ queue: undefined, pending: { approvals: [], userInputs: [], secrets: [] } }));
  const value = () => message.inputValue(), chips = page.locator('.message-text .link-chip'), words = async () => (await chips.allInnerTexts()).map((text) => text.trim());
  const shown = async (wanted) => { await page.waitForFunction((wanted) => JSON.stringify([...document.querySelectorAll('.message-text .link-chip')].map((chip) => chip.innerText.trim())) === wanted, JSON.stringify(wanted), { timeout: 4000 }).catch(async () => assert.deepEqual(await words(), wanted)); };
  const source = () => message.evaluate((field) => [...field.querySelectorAll('.composer-link-source')].map((part) => part.offsetWidth));
  const opened = () => page.evaluate(() => window.__requests.filter(({ method }) => method === 'openLink').map(({ params }) => params.href)), before = (await opened()).length;
  const clipboard = (type, text) => message.evaluate((element, { type, text }) => { const data = new DataTransfer(); if (text) data.setData('text/plain', text); element.dispatchEvent(new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true })); return data.getData('text/plain'); }, { type, text });

  // Their words, for the web and for a file, but not in code; a click opens them and leaves them as they are.
  const both = `see ${WEB} and ${FILE} or \`[no](x)\` ok`; await message.fill(''); await message.fill(both); await message.press('Control+End');
  await shown(['the links start at', 'the notes']); assert.deepEqual(await source(), [0, 0]); assert.equal(await value(), both);
  await chips.nth(0).click(); await chips.nth(1).click(); assert.deepEqual((await opened()).slice(before), ['https://youtu.be/x?t=1', 'docs/user/composer.md#L4']); await shown(['the links start at', 'the notes']);
  assert.equal(await chips.nth(0).getAttribute('title'), 'https://youtu.be/x?t=1\nCtrl and click to edit'); assert.equal(await chips.nth(0).getAttribute('aria-label'), 'Open https://youtu.be/x?t=1');
  await page.waitForFunction((text) => window.__drafts[window.__state.activeThreadId]?.draft.text === text, both, { timeout: 4000 });

  // What is copied, and what comes back from a cut, is the text letter by letter.
  await message.press('Control+a'); assert.equal(await clipboard('copy'), both); assert.equal(await message.locator('.composer-chip-range-selected').count(), 2, 'marked links look marked');
  assert.equal(await clipboard('cut'), both); assert.equal(await value(), ''); await message.press('Control+z'); assert.equal(await value(), both);

  // The Markdown while the cursor is in it, and undo knows nothing of that.
  await message.fill(''); await message.fill(`see ${WEB} ok`); await message.press('Control+End'); await shown(['the links start at']);
  await chips.nth(0).click({ modifiers: ['Control'] }); await shown([]); assert.deepEqual(await source(), []); assert.equal((await opened()).length, before + 2, 'an edit opens nothing');
  await page.keyboard.type('A'); assert.equal(await value(), 'see [A the links start at](https://youtu.be/x?t=1) ok'); await message.press('End'); await shown(['A the links start at']);
  await message.press('Control+z'); assert.equal(await value(), `see ${WEB} ok`); await message.press('Control+y'); assert.equal(await value(), 'see [A the links start at](https://youtu.be/x?t=1) ok');
  // One that leads nowhere can only be edited.
  await message.fill(''); await message.fill('a [plan](plan:nowhere) b'); await message.press('Control+End'); await shown(['plan']); await chips.nth(0).click(); await shown([]); assert.equal((await opened()).length, before + 2);

  // A pasted link is drawn at once, as one step, and typing goes on behind it.
  await message.fill(''); await message.focus(); await clipboard('paste', WEB); await shown(['the links start at']); await page.keyboard.type('n'); assert.equal(await value(), `${WEB} n`);
  await message.press('Control+z'); assert.equal(await value(), `${WEB} `); await message.press('Control+z'); assert.equal(await value(), ''); await message.press('Control+y'); assert.equal(await value(), `${WEB} `);
  await message.fill('```\nab\n```'); await message.evaluate((input) => { input.focus(); input.setSelectionRange(5, 5); }); await clipboard('paste', WEB); assert.equal(await value(), `\`\`\`\na${WEB}b\n\`\`\``, 'code gets it as it came'); assert.equal(await chips.count(), 0);

  // The toolbar's link shows the address that it marks for the next letters.
  await message.fill('see notes'); await message.evaluate((input) => { input.focus(); input.setSelectionRange(4, 9); }); await page.getByRole('button', { name: 'Insert Markdown link', exact: true }).click({ timeout: 4000 }); await shown([]);
  const made = await value(), address = await message.evaluate((input) => input.value.slice(input.selectionStart, input.selectionEnd)); assert.match(made, /^see \[notes\]\(.+\)$/); assert.equal(made, `see [notes](${address})`);
  await page.keyboard.type('https://n.example'); assert.equal(await value(), 'see [notes](https://n.example)'); await message.press('Home'); await shown(['notes']);

  // Words with a style, a long one that wraps, and none beside a picture's label or a quote.
  const styled = `[a \`b\` *c*](https://example.com/?q=*foo*&r=_x_) **[d](https://d.example)** [${'long words '.repeat(14)}end](src/webview/a.ts)`;
  await message.fill(''); await message.fill(styled); await message.press('Control+Home'); await message.press('Control+End'); await page.keyboard.type(' '); await shown(['a b c', 'd', `${'long words '.repeat(14)}end`]); assert.equal(await value(), `${styled} `);
  assert.equal(await message.evaluate((field) => field.scrollWidth - field.clientWidth), 0, 'a long link wraps');
  if (evidence) {
    await message.fill(''); await message.fill(`Please compare [the release notes](https://example.com/notes) with [the plan](docs/plan.md#L12), then **[check the list](https://example.com/list)** and go on.`); await message.press('Control+End');
    const box = page.locator('.composer-box');
    for (const theme of Object.keys(THEMES)) { await drawIn(page, theme); await box.screenshot({ path: `${evidence}/links-${theme}.png` }); }
    await drawIn(page); await chips.nth(0).click({ modifiers: ['Control'] }); await box.screenshot({ path: `${evidence}/links-cursor-in.png` });
  }
  await message.fill(''); await page.evaluate((state) => window.__replace(state), original); await page.setViewportSize(viewport);
}
