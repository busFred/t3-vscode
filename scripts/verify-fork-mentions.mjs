import { removeLabel } from './messageBox.mjs';
import assert from 'node:assert/strict';

/** What a real VS Code gives in a light, a dark and a gray theme, for the pictures. */
const THEMES = {
  light: ['vscode-light', { foreground: '#3b3b3b', descriptionForeground: '#616161', 'editor-foreground': '#3b3b3b', 'editor-background': '#ffffff', 'editorWidget-background': '#f8f8f8', 'sideBar-background': '#f8f8f8', 'sideBarTitle-background': '#f8f8f8', 'sideBarTitle-foreground': '#3b3b3b', 'input-background': '#ffffff', 'input-foreground': '#3b3b3b', 'input-border': '#cecece', 'widget-border': '#e5e5e5', 'tab-activeBackground': '#ffffff', 'tab-activeForeground': '#3b3b3b', 'panel-border': '#e5e5e5', 'list-activeSelectionBackground': '#e8e8e8', 'list-inactiveSelectionBackground': '#e4e6f1', 'list-hoverBackground': '#f2f2f2', 'tab-activeBorderTop': '#005fb8' }],
  dark: ['vscode-dark', { foreground: '#cccccc', descriptionForeground: '#9d9d9d', 'editor-foreground': '#cccccc', 'editor-background': '#1f1f1f', 'editorWidget-background': '#202020', 'sideBar-background': '#181818', 'sideBarTitle-background': '#181818', 'sideBarTitle-foreground': '#cccccc', 'input-background': '#313131', 'input-foreground': '#cccccc', 'input-border': '#3c3c3c', 'widget-border': '#313131', 'tab-activeBackground': '#1f1f1f', 'tab-activeForeground': '#ffffff', 'panel-border': '#2b2b2b', 'list-activeSelectionBackground': '#04395e', 'list-inactiveSelectionBackground': '#37373d', 'list-hoverBackground': '#2a2d2e', 'tab-activeBorderTop': '#0078d4' }],
  gray: ['vscode-light', { foreground: '#202020', descriptionForeground: '#505050', 'editor-foreground': '#202020', 'editor-background': '#f0f0f0', 'editorWidget-background': '#e6e6e6', 'sideBar-background': '#dbdbdb', 'sideBarTitle-background': '#cfcfcf', 'sideBarTitle-foreground': '#202020', 'input-background': '#fafafa', 'input-foreground': '#202020', 'input-border': '#a8a8a8', 'widget-border': '#b4b4b4', 'tab-activeBackground': '#f0f0f0', 'tab-activeForeground': '#202020', 'panel-border': '#b4b4b4', 'list-activeSelectionBackground': '#c4cfda', 'list-inactiveSelectionBackground': '#cbcbcb', 'list-hoverBackground': '#d2d2d2', 'tab-activeBorderTop': '#3c6e9f' }],
};
/** The filters above the list of `@`, and files of another machine, from the list to the sent message. */
export async function verifyForkMentions(page, evidence) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(), body = await page.evaluate(() => [document.body.className, document.documentElement.style.cssText]);
  const message = page.getByRole('textbox', { name: 'Message', exact: true }), row = page.locator('.mention-filter-row'), options = page.locator('#composer-suggestions [role=option]'), text = value => page.waitForFunction(value => document.querySelector('[aria-label="Message"]').value === value, value);
  await page.evaluate(() => {
    const machine = (environmentId, name, more) => ({ environmentId, name, here: false, local: false, connected: true, hasProject: true, ...more });
    window.__scope = { kinds: ['file', 'session', 'project', 'model'], machines: [machine('fixture', 'Laptop', { here: true, local: true }), machine('work', 'Work server'), machine('lab', 'Lab', { connected: false }), machine('spare', 'Spare', { hasProject: false })] };
    window.__fileState = 'copied';
    const place = path => ({ value: path, label: path.split('/').at(-1), description: path.split('/').slice(0, -1).join('/') });
    window.__mentionAnswers = ({ method, params }) => {
      if (method === 'mentionScope') return window.__scope;
      if (method === 'machineFileState') return params.record.file.kind === 'directory' ? 'folder' : window.__fileState;
      if (method !== 'composerSuggestions' || params.kind !== 'path') return undefined;
      if (params.query.toLowerCase().startsWith(':file{work server}')) return [['logs/build.log', 'file'], ['logs', 'directory']].map(([path, kind], index) => ({ id: `w${index}`, kind, ...place(path), machineFile: { version: 1, kind: 'environment', contextId: `environment_w${index}`, label: path.split('/').at(-1), environmentId: 'work', file: { cwd: '/srv/app', path, kind, machine: 'Work server' } } }));
      if (params.query.startsWith(':project')) return [{ id: 'project:a', kind: 'project', label: 'Website', description: '/work/website', value: '/work/website/', uri: 'file:///work/website/' }, { id: 'project:b', kind: 'project', label: 'Website', description: '/srv/website', value: '/srv/website', machineFile: { version: 1, kind: 'environment', contextId: 'environment_p', label: 'website', environmentId: 'work', file: { cwd: '/srv/', path: 'website', kind: 'directory', machine: 'Work server' } } }];
      if (params.query.startsWith(':model')) return [{ id: 'model:a', kind: 'named-model', label: 'GPT-6 Astra', description: 'Codex', value: 'model:codex/gpt-6-astra ' }];
      if (params.query.startsWith(':session')) return [{ id: 's', kind: 'thread', label: 'Check the build', value: 's', description: 'Side chat · Working' }];
      return ['src/build.ts', 'src/build/index.ts', 'docs/build.md'].map((path, index) => ({ id: `f${index}`, kind: 'file', ...place(path) }));
    };
    window.__replace({ fork: { window: 'one', groups: [] }, pending: { approvals: [], userInputs: [], secrets: [] } });
  });
  const answered = () => page.waitForFunction(() => !document.querySelector('.composer-suggestions [role=status]')?.textContent.includes('Searching'));
  await message.fill(''); await message.focus(); await message.pressSequentially('Why does @build'); await row.waitFor(); await answered();
  assert.deepEqual(await row.getByRole('tab').allTextContents(), ['All', 'Files', 'Sessions', 'Projects', 'Models']);
  assert.equal(await row.getByRole('tab', { name: 'All' }).getAttribute('aria-selected'), 'true');
  assert.deepEqual(await page.locator('.composer-menu').evaluate(menu => { const { borderRadius } = getComputedStyle(menu), box = menu.getBoundingClientRect(), chat = document.querySelector('.composer-box').getBoundingClientRect(); return [borderRadius, box.bottom <= chat.top]; }), ['0px', true]);
  // Choosing writes what could have been typed, as one step, and keeps the words, the cursor and the open menu.
  await row.getByRole('tab', { name: 'Files' }).click(); await text('Why does @:file build'); assert.equal(await row.getByRole('tab', { name: 'Files' }).getAttribute('aria-selected'), 'true');
  assert.equal(await message.evaluate(field => field === document.activeElement && field.selectionStart === field.value.length), true);
  await message.press('Control+z'); await text('Why does @build'); await message.press('Control+y'); await text('Why does @:file build');
  const machine = row.getByRole('button', { name: 'Machine: Laptop' }), menu = page.getByRole('menu', { name: 'Machine' }); await machine.click();
  assert.deepEqual(await menu.getByRole('menuitemradio').allTextContents(), ["Laptopthis chat's machine", 'Work server', 'Labnot connected', 'Spareproject not there']);
  assert.equal(await menu.getByRole('menuitemradio', { name: /^Lab/ }).getAttribute('aria-disabled'), 'true'); await menu.getByRole('menuitemradio', { name: /^Lab/ }).click({ force: true }); assert.equal(await menu.count(), 1, 'A machine that is not connected cannot be chosen');
  const pictures = async name => {
    if (!evidence) return;
    for (const [theme, [className, colors]] of Object.entries(THEMES)) {
      await page.evaluate(([className, colors]) => { document.body.className = className; for (const [key, value] of Object.entries(colors)) document.documentElement.style.setProperty(`--vscode-${key}`, value); }, [className, colors]);
      await page.screenshot({ path: `${evidence}/fork-mentions-${name}-${theme}.png` });
    }
  };
  await page.setViewportSize({ width: 760, height: 620 }); await page.waitForFunction(() => !document.querySelector('.machine-menu')); await machine.click(); await menu.waitFor(); await pictures('machines');
  await page.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' }); assert.equal(await row.count(), 1, 'One press closes one thing'); assert.equal(await message.evaluate(field => field === document.activeElement), true);
  await machine.click(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await text('Why does @:file{Work server} build'); await answered(); await pictures('files');
  assert.equal(await row.getByRole('button', { name: 'Machine: Work server' }).getAttribute('aria-pressed'), 'true');
  // The chosen file is one step of its own in the text.
  await message.press('Enter'); const file = 'Why does [build.log](t3-context://v1/environment/environment_w0) '; await text(file);
  const chip = page.locator('.message-text .machine-file').first(); await chip.waitFor(); await page.locator('[data-machine-file=copied]').waitFor(); assert.equal(await chip.textContent(), 'build.logWork server');
  assert.equal(await chip.getAttribute('title'), 'Work server: /srv/app/logs/build.log\nThe agent gets a copy when you send the message.');
  await message.press('Control+z'); await text('Why does @:file{Work server} build'); await chip.waitFor({ state: 'detached' }); await message.press('Control+y'); await text(file); await chip.waitFor();
  // A folder, and a file that is too large, say before sending that only the path goes.
  await message.pressSequentially('fail in @:file{work server} logs'); await answered(); await options.nth(1).click(); const both = `${file}fail in [logs](t3-context://v1/environment/environment_w1) `; await text(both);
  assert.match(await page.locator('.message-text .machine-file').nth(1).innerText(), /Work server, path only/);
  await page.evaluate(() => { window.__fileState = 'large'; window.__replace({ environments: { local: { label: 'Laptop', host: 'x' }, rows: [{ environmentId: 'work', label: 'Work server', host: 'w', status: 'connected', expiresAt: null, ignored: false }], indicator: 'ok' } }); });
  await page.locator('[data-machine-file=large]').waitFor(); assert.match(await chip.innerText(), /path only/); assert.match(await chip.getAttribute('title'), /Too large to copy\. The agent gets its path\./);
  await page.evaluate(() => { window.__fileState = 'copied'; window.__replace({ environments: { ...window.__state.environments, rows: [{ ...window.__state.environments.rows[0], label: 'Work  server' }] } }); }); await page.locator('[data-machine-file=copied]').waitFor(); await pictures('chips');
  await removeLabel(page, page.locator('.message-text .machine-file').nth(1)); await text(`${file}fail in  `); await message.press('Control+z'); await text(both); await message.press('Control+y'); await text(`${file}fail in  `); await message.press('Backspace'); await message.press('End'); await text(`${file}fail in `); await message.pressSequentially('CI?');
  // A refusal keeps the message.
  await page.evaluate(() => { window.__heldSends = []; }); await page.getByRole('button', { name: 'Send message', exact: true }).click(); await page.waitForFunction(() => window.__heldSends.length === 1);
  assert.deepEqual(await page.evaluate(() => window.__requests.findLast(({ method }) => method === 'sendMessage').params.machineFiles.map(({ contextId, file }) => [contextId, file.cwd, file.path])), [['environment_w0', '/srv/app', 'logs/build.log']]);
  await page.evaluate(() => window.__heldSends.splice(0)[0]('Work server is not connected, so build.log cannot be copied. Connect it or remove the file, then send again.')); await page.getByText('Work server is not connected, so build.log cannot be copied.').first().waitFor(); await text(`${file}fail in CI?`); await chip.waitFor(); await page.getByRole('button', { name: 'Dismiss error' }).click();
  await page.evaluate(() => { window.__heldSends = undefined; });
  // The filters by keyboard alone.
  await message.fill(''); await message.pressSequentially('@:'); await page.waitForFunction(() => document.querySelectorAll('#composer-suggestions [role=option]').length === 5); await pictures('filters');
  assert.deepEqual(await options.locator('.suggestion-label').allTextContents(), ['Files', 'Sessions', 'Projects', 'Models', 'Files on another machine']);
  await message.press('ArrowDown'); await message.press('Enter'); await text('@:session '); await options.filter({ hasText: 'Check the build' }).waitFor();
  // Left and Right go from filter to filter, each as one step of the undo, and Up and Down through the list. A project of another machine says where it is.
  await message.fill(''); await message.pressSequentially('See @web'); await row.waitFor(); await message.press('ArrowRight'); await text('See @:file web'); await message.press('ArrowLeft'); await text('See @web'); await message.press('ArrowLeft'); await text('See @:model web'); await message.press('ArrowLeft'); await text('See @:project web'); assert.equal(await row.getByRole('tab', { name: 'Projects' }).getAttribute('aria-selected'), 'true');
  await message.press('Control+z'); await text('See @:model web'); await message.press('Control+y'); await text('See @:project web'); await options.nth(1).waitFor(); assert.deepEqual(await options.evaluateAll(all => all.map(item => item.querySelector('.suggestion-machine')?.textContent ?? null)), [null, 'Work server']); await pictures('projects');
  await message.press('ArrowDown'); await message.press('Enter'); await page.locator('.message-text .machine-file').waitFor(); assert.match(await page.locator('.message-text .machine-file').innerText(), /website\s*Work server, path only/); assert.match(await message.inputValue(), /^See \[website\]\(t3-context:\/\/v1\/environment\/environment_p\) $/);
  await message.press('ArrowLeft'); await message.press('ArrowRight'); assert.match(await message.inputValue(), /^See \[website\]/, 'Without the menu they move the cursor');
  await message.fill(''); await message.pressSequentially('@:file{'); await page.waitForFunction(() => document.querySelectorAll('#composer-suggestions [role=option]').length === 4); assert.equal(await options.nth(2).getAttribute('aria-disabled'), 'true');
  await message.press('ArrowDown'); await message.press('ArrowDown'); await message.press('Enter'); await text('@:file{'); await message.press('ArrowUp'); await message.press('Tab'); await text('@:file{Work server} ');
  for (const [typed, line] of [['@:file{Spare} a', 'This project is not on Spare.'], ['@:file{Lab} a', 'Lab is not connected.']]) { await message.fill(''); await message.pressSequentially(typed); await page.locator('.composer-suggestions [role=status]').getByText(line, { exact: true }).waitFor(); }
  // Escape starts no search, and none without the restriction. Without fork features the found files go at once, as Send would refuse them.
  await message.fill(''); await page.waitForTimeout(300); await page.evaluate(() => { window.__scopeWas = window.__scope; window.__scope = { ...window.__scope, machines: [] }; window.__requests = []; });
  const searches = () => page.evaluate(() => window.__requests.filter(({ method, params }) => method === 'composerSuggestions' && params.kind === 'path').map(({ params }) => params.query));
  await message.pressSequentially('@:file{Work server} log'); await page.locator('.composer-suggestions [role=status]').getByText('No machine is called Work server.', { exact: true }).waitFor(); await page.evaluate(() => { window.__requests = []; }); await message.press('Escape'); await row.waitFor({ state: 'detached' }); await page.waitForTimeout(400); assert.deepEqual(await searches(), [], 'Closing the menu searches nothing');
  await page.evaluate(() => { window.__scope = window.__scopeWas; }); await message.fill(''); await page.waitForTimeout(300); await message.pressSequentially('@:file{Work server} log'); await options.filter({ hasText: 'build.log' }).waitFor();
  await page.evaluate(() => { window.__scope = { ...window.__scope, machines: [] }; window.__replace({ fork: undefined }); }); await page.locator('.composer-suggestions [role=status]').getByText('No machine is called Work server.', { exact: true }).waitFor(); assert.equal(await options.count(), 0, 'Files of another machine stay away without fork features');
  await page.evaluate(() => { window.__scope = window.__scopeWas; window.__replace({ fork: { window: 'one', groups: [] } }); }); await options.filter({ hasText: 'build.log' }).waitFor();
  // Projects and models: a label in the text, one step each. The agent reads the folder's address and the model's name in Markdown.
  await message.fill(''); await message.pressSequentially('Ask '); await message.pressSequentially('@:model ast'); await options.filter({ hasText: 'GPT-6 Astra' }).waitFor(); await answered(); await message.press('Enter'); await text('Ask model:codex/gpt-6-astra ');
  assert.deepEqual(await message.locator('.text-chip').allTextContents(), ['GPT-6 Astra']);
  await message.pressSequentially('about @:project '); await options.filter({ hasText: '/work/website' }).waitFor(); await answered(); await pictures('projects'); await message.press('Enter'); await text('Ask model:codex/gpt-6-astra about @/work/website/ ');
  assert.deepEqual(await message.locator('.text-chip').allTextContents(), ['GPT-6 Astra', 'website']); assert.equal(await message.locator('.text-chip .lucide-folder').count(), 1); await pictures('named');
  await message.press('Control+z'); await text('Ask model:codex/gpt-6-astra about @:project '); await message.press('Control+y'); await text('Ask model:codex/gpt-6-astra about @/work/website/ ');
  await message.fill(''); await message.pressSequentially('@'); await row.waitFor();
  await message.press('Escape'); await row.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 300, height: 620 }); await message.fill(''); await message.pressSequentially('@build'); await row.waitFor(); await answered(); assert.ok(await row.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'Nothing sticks out of a narrow row'); if (evidence) await page.screenshot({ path: `${evidence}/fork-mentions-narrow.png` });
  await page.setViewportSize({ width: 760, height: 620 }); await message.fill('');
  // A sent message shows the chip, and not its copy as a second file.
  await page.evaluate(() => {
    const sent = window.__fixtures.user, copy = { type: 'file', id: 'copy', name: 'Work server - logs - build.log', mimeType: 'text/plain', sizeBytes: 9 }, record = (id, path, kind, copied) => ({ version: 1, kind: 'environment', contextId: id, label: path, environmentId: 'work', file: { cwd: '/srv/app', path, kind, machine: 'Work server', ...(copied ? { copy: { contextId: 'file_copy', name: copy.name } } : {}) } });
    window.__replace({ transcript: [{ ...sent, item: { ...sent.item, text: 'Why does [build.log](t3-context://v1/environment/environment_a) fail, and what is in [logs](t3-context://v1/environment/environment_b)? Ask **model:codex/gpt-6-astra**, not model:codex/unknown-1 or model:removed/gpt-6-astra.', attachments: [copy], context: { version: 1, records: [record('environment_a', 'logs/build.log', 'file', true), record('environment_b', 'logs', 'directory'), { version: 1, kind: 'file', contextId: 'file_copy', label: 'copy', attachmentId: 'copy', name: copy.name, mimeType: copy.mimeType, sizeBytes: 9 }] } } }] });
  });
  const sent = page.locator('.user-message .machine-file'); await sent.nth(1).waitFor(); assert.match(await sent.nth(0).getAttribute('title'), /The agent got a copy, made when the message was sent\.$/); assert.match(await sent.nth(1).getAttribute('title'), /The agent got its path, not its content\.$/);
  // A model stands there by its name, and one that is not known as it was written.
  assert.deepEqual(await page.locator('.user-message .text-chip').allTextContents(), ['GPT-6 Astra']); assert.match(await page.locator('.user-message').innerText(), /not model:codex\/unknown-1 or model:removed\/gpt-6-astra\./);
  assert.equal(await page.locator('.user-message .attachments').count(), 0); await pictures('sent');
  // Without fork features the menu is as it was.
  await page.evaluate(() => window.__replace({ fork: undefined })); await message.focus(); await message.pressSequentially('@build'); await answered(); await options.first().waitFor(); assert.equal(await row.count(), 0); await message.fill('');
  await page.evaluate(([className, style]) => { document.body.className = className; document.documentElement.style.cssText = style; window.__mentionAnswers = undefined; }, body);
  await page.setViewportSize(viewport); await page.evaluate(state => window.__replace({ fork: undefined, environments: undefined, ...state }), original);
  console.log('PASS: the @ menu filters by row and by typing, one undo step each; a file of another machine is chosen, refused, sent and shown with its machine.');
}
