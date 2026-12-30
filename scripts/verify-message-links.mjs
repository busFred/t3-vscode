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

  // A bare address is drawn too, without the punctuation behind it, and not in code. Pasted, it is one step, and typing goes on behind it.
  const address = 'https://a.example/b_c?d=1'; await message.fill(''); await message.fill(`see ${address}, or \`https://no.example\` ok`); await message.press('Control+End'); await shown([address]); assert.equal(await value(), `see ${address}, or \`https://no.example\` ok`);
  await chips.nth(0).click(); assert.equal((await opened()).at(-1), address); const count = (await opened()).length;
  await message.fill(''); await message.focus(); await page.keyboard.type('at '); await clipboard('paste', address); await shown([address]); assert.equal(await value(), `at ${address} `); await page.keyboard.type('n');
  await message.press('Control+z'); assert.equal(await value(), `at ${address} `); await message.press('Control+z'); assert.equal(await value(), 'at '); await message.press('Control+y'); assert.equal(await value(), `at ${address} `); await shown([address]);

  // Over marked words it makes them its link: one step back, one forward, and the typing around it has its own steps. What is sent is the Markdown.
  const mark = (words) => message.evaluate((input, words) => { const at = input.value.indexOf(words); input.focus(); input.setSelectionRange(at, at + words.length); }, words);
  const empty = () => message.evaluate(input => { input.value = ''; }), cursor = () => message.evaluate(input => input.selectionStart);
  const over = async (text, words, pasted, wanted, drawn) => {
    await empty(); await message.fill(text); await mark(words); await clipboard('paste', pasted); assert.equal(await value(), wanted); const caret = await cursor(); if (drawn) await shown(drawn);
    await message.press('Control+z'); assert.equal(await value(), text, `one step back: ${words}`); await message.press('Control+Shift+z'); assert.equal(await value(), wanted, `one step forward: ${words}`); assert.equal(await cursor(), caret, `and the cursor: ${words}`); await message.press('Control+z'); assert.equal(await value(), text); await message.press('Control+y'); assert.equal(await value(), wanted); assert.ok([caret - 1, caret].includes(await cursor()), `never inside the link: ${words}`);
  };
  await over('see the notes ok', 'the notes', 'https://n.example/x_(y)\n', 'see [the notes](<https://n.example/x_(y)>) ok', ['the notes']);
  await message.fill(''); await message.fill('see the notes ok'); await mark('the notes'); await clipboard('paste', 'https://n.example'); await page.keyboard.type('!'); assert.equal(await value(), 'see [the notes](https://n.example) !ok'); await message.press('Control+z'); assert.equal(await value(), 'see [the notes](https://n.example) ok'); await message.press('Control+z'); assert.equal(await value(), 'see the notes ok');
  await over('**all of it** here', 'of it', 'https://o.example', '**all [of it](https://o.example)** here', ['of it']); await over('ends with words', 'words', 'https://e.example', 'ends with [words](https://e.example) ', ['words']);
  await over('| a | b |\n| --- | --- |\n| one two | c |\n', 'two', 'https://t.example', '| a | b |\n| --- | --- |\n| one [two](https://t.example)  | c |\n');
  await empty(); await message.fill('all of this'); await message.press('Control+a'); await clipboard('paste', 'https://w.example'); assert.equal(await value(), '[all of this](https://w.example) '); await message.press('Control+z'); assert.equal(await value(), 'all of this');
  // Words that cannot be a link are replaced as before: over another link, over a line's end, in code, by a text that is more than an address, and with Ctrl+Shift+V.
  await over('or [a](https://b.example) ok', 'or [a](https://b.example)', 'https://z.example', 'https://z.example  ok'); await over('one\ntwo', 'e\nt', 'https://z.example', 'onhttps://z.example wo'); await over('```\na word\n```', 'word', 'https://z.example', '```\na https://z.example\n```'); await over('see this', 'this', 'at https://z.example', 'see at https://z.example ');
  // Never a link in a link: words inside one, over its edge, and part of a bare address are replaced. In inline code the words become the link, as in mt3.
  await over('see [the notes](https://a.example) ok', 'notes', 'https://z.example', 'see [the https://z.example ](https://a.example) ok'); await over('see [the notes](https://a.example) ok', 'see [the', 'https://z.example', 'https://z.example  notes](https://a.example) ok'); await over('at https://a.example/b now', 'example/b', 'https://z.example', 'at https://a.https://z.example  now');
  await over('beside [a](https://a.example) here', 'here', 'https://z.example', 'beside [a](https://a.example) [here](https://z.example) ', ['a', 'here']); await over('run `the tests` ok', 'tests', 'https://z.example', 'run `the `[`tests`](https://z.example) ok');
  await empty(); await message.fill('see this ok'); await mark('this'); await message.evaluate(field => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))); await clipboard('paste', 'https://z.example'); assert.match(await value(), /^see https:\/\/z\.example ? ok$/);
  await message.fill(''); await message.fill('read the notes'); await mark('the notes'); await clipboard('paste', 'https://n.example'); await page.getByRole('button', { name: 'Send message', exact: true }).click(); await page.waitForFunction(() => window.__requests.some(({ method, params }) => method === 'sendMessage' && params.text?.trim() === 'read [the notes](https://n.example)'));
  assert.equal((await opened()).length, count, 'pasting opens nothing');

  // The toolbar's link shows the address that it marks for the next letters.
  await message.fill('see notes'); await message.evaluate((input) => { input.focus(); input.setSelectionRange(4, 9); }); await page.getByRole('button', { name: 'Insert Markdown link', exact: true }).click({ timeout: 4000 }); await shown([]);
  const made = await value(), marked = await message.evaluate((input) => input.value.slice(input.selectionStart, input.selectionEnd)); assert.match(made, /^see \[notes\]\(.+\)$/); assert.equal(made, `see [notes](${marked})`);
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
