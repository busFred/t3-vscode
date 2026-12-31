/** Native Ctrl+Z in the editor and secondary sidebar composers: real workbench clicks and keystrokes, so VS Code's own undo routing is exercised. */
import { HEIC } from './verify-fork-shrink.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { launchBrowser } from './isolatedDisplay.mjs';
import { emptied, message } from './messageBox.mjs';


export async function verifyNativeUndo(options) {
  const server = createServer((_request, response) => response.end('<!doctype html><title>Undo clipboard fixture</title>'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser, clipboard, saved = false;
  try {
    assert.ok(options.environment?.DISPLAY, 'Use the same isolated display as VS Code for clipboard verification');
    browser = await launchBrowser({ environment: options.environment });
    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    clipboard = await context.newPage();
    await clipboard.goto(`http://127.0.0.1:${server.address().port}`);
    await clipboard.bringToFront();
    await clipboard.waitForFunction(async () => {
      window.previousClipboard = await Promise.all((await navigator.clipboard.read()).filter(item => item.types.length).map(async item => {
        const types = {}; for (const type of item.types) types[type] = await item.getType(type); return types;
      }));
      return true;
    });
    saved = true;
    const png = (await readFile(join(options.home, 'clipboard-fixture.png'))).toString('base64');
    await clipboard.evaluate(async encoded => navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], { type: 'image/png' }) })]), png);
    await options.workbench.bringToFront();
    await verifyUndo(options);
  } finally {
    let restoreError;
    if (saved) try {
      await clipboard.bringToFront();
      await clipboard.evaluate(async () => { if (window.previousClipboard.length) await navigator.clipboard.write(window.previousClipboard.map(types => new ClipboardItem(types))); else await navigator.clipboard.writeText(''); });
    } catch (error) { restoreError = error; }
    await browser?.close(); await new Promise(resolve => server.close(resolve));
    if (restoreError) throw new Error('Could not restore the clipboard after native undo verification', { cause: restoreError });
  }
}

const FRESH = 'new chat panel', EXISTING = 'session custom-editor tab', SIDEBAR = 'secondary sidebar';
/** Every part that has to give a result. One that did not run, or stopped halfway, has failed. */
const PARTS = [`${FRESH}: send`, `${FRESH}: picture during a refused send`, ...[FRESH, EXISTING].flatMap((view) => ['image paste/upload', 'Remove in the window', 'OS clipboard image paste/upload', 'assistant quote', 'repeated assistant quote', 'Cite', 'repeated Cite', 'comment on the chip of a Cite', 'reply to a response',
  'Add to main chat', 'Add to main chat / late reveal', 'side-chat @ mention', 'editor reference / hidden tab', 'editor reference / late reveal', 'quote of an attached PDF', 'repeated quote of an attached PDF', 'two quotes of an attached PDF, one by one', 'the undo of the editor beside PDF quotes', 'address pasted over marked words', 'pasted address', 'paste into the words of a label', 'picture by its number', 'picture named by right-click'].map((part) => `${view}: ${part}`)), `${EXISTING}: text of another computer`, `${EXISTING}: both unsent texts`, `${EXISTING}: sent message brought back`, `${EXISTING}: cut label`, `${EXISTING}: words of a label`, `${EXISTING}: table by the button`, `${EXISTING}: pasted table`, `${EXISTING}: right-click on a table`, `${FRESH}: address pasted over marked words of an answer`, `${FRESH}: address pasted over marked words of a note`, `${EXISTING}: pictures leave with the text`, `${EXISTING}: draft taken back into the box`, ...['time of a draft', 'lines of a file that changed', 'comment on a quote', 'numbers of quotes', 'reply to another message'].map((part) => `${EXISTING}: ${part}`), `${EXISTING}: cited picture`, `${EXISTING}: cited picture again`, `${EXISTING}: long paste as a file`, `${EXISTING}: HEIC photo`, SIDEBAR];
async function verifyUndo(options) {
  const passed = new Set(), failures = [], pass = (part, text) => { assert.ok(PARTS.includes(part), `${part} is not in the list of parts`); passed.add(part); console.log(`PASS: ${part}${text}`); };
  try { await verifyParts(options, failures, pass); } catch (error) { failures.push(error); console.error(error.message); }
  const missing = PARTS.filter((part) => !passed.has(part));
  for (const part of missing) console.log(`FAILED or no result: ${part}`);
  if (failures.length || missing.length) throw new AggregateError(failures, `Native undo: ${missing.length} of ${PARTS.length} parts have no pass`);
}
/** Clicks a webview element for real; the target frame is found by matching its on-screen size. */
const showReferenceFile = async ({ home, workbench, runCommand }) => {
  const file = workbench.locator('.tab').filter({ has: workbench.locator('.label-name').filter({ hasText: /^undo-reference\.ts$/ }) }).first();
  if (await file.count()) await file.click();
  else {
    await runCommand('Go to File...');
    await workbench.locator('.quick-input-widget input').filter({ visible: true }).fill(join(home, 'workspace/undo-reference.ts'));
    await workbench.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'undo-reference.ts' }).first().waitFor();
    await workbench.keyboard.press('Enter');
  }
  await workbench.locator('.editor-instance .view-lines').filter({ visible: true }).first().click();
};
const clicker = (workbench) => async (view, selector, group = "left", button = "left", clickCount = 1) => {
  await workbench.bringToFront();
  await view.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest'})`);
  // Revealing an Electron webview updates its compositor hit-test region asynchronously.
  // Wait for painting before translating coordinates; a DOM-visible iframe alone is not ready.
  await view.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const inner = await view.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: innerWidth, h: innerHeight }; })()`);
  const frames = await workbench.locator('iframe.webview').evaluateAll((elements) => elements.filter(element => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden'
      && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === element;
  }).map(element => { const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; }));
  const candidates = frames.filter(box => Math.abs(box.width - inner.w) < 2 && Math.abs(box.height - inner.h) < 2).sort((a, b) => a.x - b.x);
  const frame = group === "right" ? candidates.at(-1) : candidates[0]; assert.ok(frame, `webview frame for ${selector}`);
  await workbench.mouse.click(frame.x + inner.x, frame.y + inner.y, { button, clickCount });
};
async function verifyParts({ home, workbench, sidebar, findWebview, findPdf, runCommand, forkFeatures }, failures, pass) {
  await sidebar.wait('document.querySelector(".dedicated-sessions")', 60_000);
  const click = clicker(workbench);
  const instrument = (view) => view.evaluate(`(() => { window.__undoLog = [];
    const command = document.execCommand.bind(document); document.execCommand = (...args) => { const result = command(...args); window.__undoLog.push('execCommand:' + args[0] + ':' + result); return result; };
    for (const type of ['keydown', 'beforeinput']) window.addEventListener(type, (event) => { const entry = type + ':' + (event.key ?? event.inputType); if (!/^(keydown|beforeinput):([a-zA-Z ]|insertText)$/.test(entry)) window.__undoLog.push(entry); }, true);
    window.addEventListener('keydown', (event) => { if (event.ctrlKey) window.__undoLog.push('bubble-keydown:' + event.key + (event.defaultPrevented ? ':prevented' : '')); });
    window.addEventListener('focus', () => window.__undoLog.push('window-focus')); window.addEventListener('blur', () => window.__undoLog.push('window-blur'));
    window.addEventListener('pointerdown', event => window.__undoLog.push('pointerdown:' + event.target.tagName + ':' + event.target.className), true);
    return true; })()`);
  const typeAndUndo = async (view, label) => {
    await instrument(view);
    await click(view, message);
    await view.wait(`document.activeElement === document.querySelector('${message}')`);
    const before = await view.evaluate(`document.querySelector('${message}').messageField.value`);
    await workbench.keyboard.type(' plain words', { delay: 40 });
    await view.wait(`document.querySelector('${message}').messageField.value === ${JSON.stringify(`${before} plain words`)}`);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await workbench.keyboard.press('Control+z');
    await new Promise((resolve) => setTimeout(resolve, 800));
    const after = await view.evaluate(`document.querySelector('${message}').messageField.value`);
    const log = await view.evaluate('window.__undoLog');
    console.log(`${label}: log ${JSON.stringify(log)}; value after Ctrl+Z ${JSON.stringify(after)}`);
    // Exactly one step back: a webview panel must not also receive VS Code's own forwarded undo.
    assert.equal(after, `${before} plain word`, `${label}: Ctrl+Z must undo the last typed step once`);
    await workbench.keyboard.press('Control+Shift+z');
    await view.wait(`document.querySelector('${message}').messageField.value === ${JSON.stringify(`${before} plain words`)}`, 5_000);
    await workbench.keyboard.press('Control+z'); await workbench.keyboard.press('Control+y');
    await view.wait(`document.querySelector('${message}').messageField.value === ${JSON.stringify(`${before} plain words`)}`, 5_000);
  };

  /**
   * A send must never disable the field: in a text field of the browser's that cleared the undo stack, so a send that
   * then failed cost the user every step behind their text. The composer holds the field `readOnly` instead.
   *
   * The browser harness covers the failure path directly. What only real VS Code can show is that
   * the field is never disabled while VS Code owns focus and key routing, and that Ctrl+Z still
   * reaches the webview afterwards. One trivial turn on the fixture's cheap model, stopped as soon
   * as it starts.
   */
  const sendKeepsUndo = async (view, label) => {
    await instrument(view);
    await click(view, message);
    await view.wait(`document.activeElement === document.querySelector('${message}')`);
    await view.evaluate(`${emptied}`);
    await workbench.keyboard.type('ok', { delay: 30 });
    await view.wait(`document.querySelector('${message}').messageField.value === 'ok'`);
    // Watch the attribute itself, not only the resulting behaviour.
    await view.evaluate(`(() => { const input = document.querySelector('${message}');
      window.__disabledSeen = false; window.__disabledLog = []; const t0 = performance.now();
      // Each change records whether this box was still mounted, so a failure says which box and when.
      window.__sentFrom = input; const field = input.messageField;
      new MutationObserver(() => { window.__disabledLog.push({ ms: Math.round(performance.now() - t0), disabled: field.disabled, readOnly: field.readOnly, connected: input.isConnected });
        if (field.disabled) window.__disabledSeen = true; })
        .observe(input, { attributes: true, attributeFilter: ['contenteditable', 'aria-disabled'] }); return true; })()`);
    await click(view, 'button[aria-label="Send message"]');
    await view.wait(`document.querySelector('${message}').messageField.value === '' && !document.querySelector('${message}').messageField.readOnly`, 40_000);
    assert.equal(await view.evaluate('window.__disabledSeen'), false,
      `${label}: a send must not disable the message box: ${await view.evaluate('JSON.stringify(window.__disabledLog)')}`);
    // End the turn immediately; this scenario is about the composer, not the reply.
    const stop = await view.evaluate(`!!document.querySelector('button[aria-label="Stop generation"]')`);
    if (stop) await click(view, 'button[aria-label="Stop generation"]');
    // Keys still route to the webview, and undo cannot resurrect the sent message.
    await click(view, message);
    await workbench.keyboard.type('after the send', { delay: 30 });
    await view.wait(`document.querySelector('${message}').messageField.value === 'after the send'`);
    await workbench.keyboard.press('Control+z');
    await new Promise((resolve) => setTimeout(resolve, 800));
    const undone = await view.evaluate(`document.querySelector('${message}').messageField.value`);
    assert.ok(undone.length < 'after the send'.length && 'after the send'.startsWith(undone),
      `${label}: Ctrl+Z must undo typing done after a send, not ${JSON.stringify(undone)}`);
    assert.ok(!undone.includes('ok'), `${label}: undo must not resurrect the sent message`);
    pass(`${label}: send`, ' never disables the field, and undo still works afterwards');
    await view.evaluate(`${emptied}`);
  };

  /** Send is clicked while the pasted OS picture is still on its way into the text, and the host refuses it: a side chat needs a first message. */
  const refusedPicture = async (view, label) => {
    try {
      await instrument(view); await click(view, message); await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`);
      await view.evaluate(`${emptied}`);
      const words = '/side one two'; await workbench.keyboard.type(words, { delay: 30 }); await view.wait(`document.querySelector('${message}').messageField.value === ${JSON.stringify(words)}`);
      await view.evaluate(`window.addEventListener('paste', () => { document.querySelector('button[aria-label="Send message"]').click(); }, { once: true }); new MutationObserver((_changes, watch) => { window.__sendHeld = !!document.querySelector('button[aria-label="Send message"]').disabled; watch.disconnect(); }).observe(document.querySelector('${message}'), { childList: true, characterData: true, subtree: true })`);
      await workbench.keyboard.press('Control+v');
      await view.wait(`/\\[Image/.test(document.querySelector('${message}').messageField.value) && !document.querySelector('${message}').messageField.readOnly && !!document.querySelector('.error-banner, [role="alert"]')`, 40_000);
      assert.equal(await view.evaluate('window.__sendHeld'), true, `${label}: the picture came during the send`);
      const value = () => view.evaluate(`document.querySelector('${message}').messageField.value`), inserted = await value();
      await workbench.keyboard.press('Control+z'); await view.wait(`document.querySelector('${message}').messageField.value.trim() === ${JSON.stringify(words)}`, 5_000);
      await workbench.keyboard.press('Control+z'); await view.wait(`document.querySelector('${message}').messageField.value.length < ${words.length}`, 5_000); const prior = await value(); assert.ok(words.startsWith(prior), `${label}: earlier typing remains undoable: ${JSON.stringify(prior)}`);
      await workbench.keyboard.press('Control+y'); await workbench.keyboard.press('Control+y'); await view.wait(`document.querySelector('${message}').messageField.value === ${JSON.stringify(inserted)}`, 5_000);
      pass(`${label}: picture during a refused send`, '; one step, and the typing before it still undoes');
    } catch (error) { failures.push(error); console.error(`${label}: picture during a refused send: ${error.message}; ${await view.evaluate(`JSON.stringify({ value: document.querySelector('${message}').messageField.value, log: window.__undoLog?.slice(-12), alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })`)}`); }
    await view.evaluate(`${emptied}`);
  };

  const fixture = JSON.parse(await readFile(join(home, 'rich-chat-fixture.json'), 'utf8'));
  const items = JSON.parse(await readFile(join(home, 'rich-chat-items.json'), 'utf8'));
  const source = items.find(item => item.type === 'assistant_message' && item.text === 'Verification response 24');
  assert.ok(source, 'rich fixture assistant quote source');
  const quoteSelector = `.assistant-message [data-assistant-citation-source="${source.messageId}"]`;
  const value = view => view.evaluate(`document.querySelector('${message}').messageField.value`);
  const expected = async (view, text) => {
    try { await view.wait(`document.querySelector('${message}').messageField.value === ${JSON.stringify(text)}`, 5_000); }
    catch { throw new Error(`Expected ${JSON.stringify(text)}, got ${JSON.stringify(await value(view))}; ${JSON.stringify(await view.evaluate('window.__undoLog'))}`); }
  };
  const baseline = 'Before insertion after.';
  const openReferenceFile = () => showReferenceFile({ home, workbench, runCommand });
  // A 0.1.15 server titles a new conversation with a model a few seconds after its first message, so a title read
  // earlier may already be stale, and a hidden webview's heading does not update. Look the tab up again by the
  // conversation's current title (its heading, or its live Sessions row) until one matches.
  const conversationTab = async (view, pick = 'first') => {
    const threadId = await view.evaluate('document.querySelector(".chat-main")?.dataset.threadId ?? ""');
    const deadline = Date.now() + 15_000;
    for (;;) {
      // The Sessions row is live; the heading covers a conversation Sessions does not list.
      const titles = threadId ? [await sidebar.evaluate(`document.querySelector('.thread[data-thread-id=${JSON.stringify(threadId)}] .thread-title')?.textContent ?? ""`)] : [];
      titles.push(await view.evaluate('document.querySelector(".chat-heading strong")?.textContent ?? ""'));
      for (const title of titles.filter(Boolean)) {
        const tab = workbench.locator('.tab').filter({ has: workbench.locator('.label-name').filter({ hasText: title }) })[pick]();
        if (await tab.count()) return tab;
      }
      if (Date.now() > deadline) throw new Error(`No editor tab is titled ${JSON.stringify(titles)}`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  };
  const reset = async (view, before = baseline) => {
    await view.evaluate(`${emptied}`);
    await view.wait('!document.querySelector(".composer-attachment")');
    await click(view, message);
    await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
    // Start each scenario with an intentional clean history, then real typing.
    await view.evaluate(`${emptied}`);
    await workbench.keyboard.insertText(before);
    await expected(view, before);
    await view.evaluate(`document.querySelector('${message}').messageField.setSelectionRange(${before.length},${before.length})`);
  };
  // VS Code looks only every 250 ms whether a webview has the focus, and sends a cut or a paste only to the one it knows of. So a visit and
  // the return from it last as long as with a person. Undo needs no such wait: the box does it itself.
  const noticed = () => new Promise((resolve) => setTimeout(resolve, 400));
  const roundTrip = async (view, label, baseline) => {
    const inserted = await value(view);
    assert.notEqual(inserted, baseline, `${label}: insertion happened`);
    await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
    // The editor-reference command reveals its tab asynchronously after posting the insertion.
    await view.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
    // Check immediately, without a click that could mask an insertion's broken focus handoff.
    await workbench.keyboard.press('Control+z'); await expected(view, baseline);
    await workbench.keyboard.press('Control+y'); await expected(view, inserted);
    // Tag the textarea: a failure below then says whether it was remounted (lost history) or only unfocused.
    await view.evaluate(`document.querySelector('${message}').dataset.roundTrip = '1'`);
    // Hide the webview behind a real editor, then reveal it (including the host's latest state push).
    await openReferenceFile();
    await (await conversationTab(view)).click();
    // Establish the sidebar-focus precondition with real clicks. Right after revealing an editor,
    // Electron can lose the first click's focus handoff: the workbench stays focused while both
    // webview documents are blurred. A paint wait alone does not prevent this on isolated Xvfb.
    // Retry only this setup click, never the insertion-focus checks above or the composer return
    // below: those handoffs and every undo/redo assertion must still succeed without intervention.
    for (let attempt = 1; ; attempt += 1) {
      await click(sidebar, 'input[aria-label="Search threads"]');
      try {
        await sidebar.wait(`document.activeElement === document.querySelector('input[aria-label="Search threads"]') && document.hasFocus()`, 5_000);
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        const state = 'JSON.stringify({active:document.activeElement?.tagName,focus:document.hasFocus()})';
        // Both sides, so Electron dropping the handoff (both blurred) reads apart from the composer grabbing focus.
        console.log(`${label}: retry sidebar setup click ${attempt}: sidebar ${await sidebar.evaluate(state)} composer ${await view.evaluate(state)}`);
      }
    }
    await noticed();
    await click(view, message);
    try { await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000); }
    catch { throw new Error(`${label}: composer focus after sidebar: ${await view.evaluate(`JSON.stringify({active:document.activeElement?.outerHTML.slice(0,300),focus:document.hasFocus(),sameTextarea:document.querySelector('${message}')?.dataset.roundTrip === '1',log:window.__undoLog?.slice(-15)})`)}`); }
    for (const redo of ['Control+y', 'Control+Shift+z']) {
      await workbench.keyboard.press('Control+z');
      try { await expected(view, baseline); }
      catch { throw new Error(`${label}: one Ctrl+Z expected ${JSON.stringify(baseline)}, got ${JSON.stringify(await value(view))}; ${JSON.stringify(await view.evaluate('window.__undoLog'))}`); }
      await workbench.keyboard.press(redo); await expected(view, inserted);
    }
    // History must still reach typing from before the insertion.
    await workbench.keyboard.press('Control+z'); await expected(view, baseline);
    await workbench.keyboard.press('Control+z');
    const prior = await value(view);
    assert.ok(prior.length < baseline.length && baseline.startsWith(prior), `${label}: earlier typing remains undoable: ${JSON.stringify(prior)}`);
    await workbench.keyboard.press('Control+y'); await expected(view, baseline);
    await workbench.keyboard.press('Control+y'); await expected(view, inserted);
    await noticed();
    pass(label, `; one insertion step, both redo shortcuts, earlier typing and sidebar focus round-trip`);
    return inserted;
  };
  const scenario = async (view, label, insert, before = baseline) => {
    try { await reset(view, before); await insert(); return await roundTrip(view, label, before); }
    catch (error) { failures.push(error); console.error(error.message); }
  };
  /** Up in the empty box brings a sent message back and Down empties it again: one step each, with the typing that was cleared before them. */
  const broughtBack = async (view, label) => {
    try {
      await reset(view); await workbench.keyboard.press('Control+a'); await workbench.keyboard.press('Delete'); await expected(view, '');
      await workbench.keyboard.press('ArrowUp'); await view.wait(`document.querySelector('${message}').messageField.value !== ''`, 5_000); const sent = await value(view); assert.notEqual(sent, baseline);
      for (const text of ['', baseline]) { await workbench.keyboard.press('Control+z'); await expected(view, text); }
      await workbench.keyboard.press('Control+y'); await expected(view, ''); await workbench.keyboard.press('Control+Shift+z'); await expected(view, sent);
      await workbench.keyboard.press('Control+End'); await workbench.keyboard.press('ArrowDown'); await expected(view, '');
      for (const text of [sent, '', baseline]) { await workbench.keyboard.press('Control+z'); await expected(view, text); }
      pass(`${label}: sent message brought back`, '; Up and Down are one undo step each');
    } catch (error) { failures.push(error); console.error(`${label}: sent message brought back: ${error.message}`); }
  };
  // Kept on the session by its server and taken back below what is written since: one step, with its picture.
  const draftBack = async (view, label) => {
    const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'), rows = '.draft-list > li', more = 'button[aria-label="More ways to send"]';
    try {
      await forkFeatures(true); await reset(view);
      await view.wait(`document.querySelector('${more}')`, 10_000).catch(() => { throw new Error('the T3 Code server of this home keeps no drafts; use a newer one'); });
      await view.evaluate(`(() => { const input=document.querySelector('${message}'); input.messageField.setSelectionRange(7,16); const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-draft.png',{type:'image/png'})); input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
      await view.wait(`document.querySelector(".picture-mark") && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
      await click(view, more); await view.wait(`document.querySelectorAll('[role=menuitem]').length === 4`, 5_000);
      await view.evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(node => node.textContent.startsWith('Save as draft')).click()`);
      await expected(view, ''); await view.wait(`document.querySelector('.drafts-section .activity-summary')`, 10_000);
      await scenario(view, `${label}: draft taken back into the box`, async () => {
        if (!await view.evaluate(`!!document.querySelector('${rows}')`)) await click(view, '.drafts-section .activity-summary');
        await click(view, `${rows} button[aria-label="Edit draft"]`);
        await view.wait(`/^Before insertion after\\.\\n\\nBefore \\[Image \\d+: insertion\\] after\\.$/.test(document.querySelector('${message}').messageField.value) && document.querySelector('.picture-mark') && !document.querySelector('.drafts-section')`, 15_000);
      });
    } catch (error) { failures.push(error); console.error(`${label}: draft taken back into the box: ${error.message}`); }
    finally { await forkFeatures(false); await view.wait(`!document.querySelector('${more}')`, 20_000); }
  };
  // Typed on another computer: it comes in by itself, as one step after the typing here. Once it is sent there, no undo brings it back.
  const fromElsewhere = async (view, label) => {
    const session = await view.evaluate(`document.querySelector('.chat-main').dataset.threadId`), there = (now, next, holdsIt) => { const run = promisify(execFile)(process.execPath, ['--import', 'tsx', '--import', './src/shared/sourceText.ts', 'scripts/other-computer.ts', home, session, now, next], { cwd: fileURLToPath(new URL('..', import.meta.url)), timeout: 60_000 }); if (holdsIt) run.child.stdout.once('data', holdsIt); return run.catch((error) => { throw new Error(error.stderr || error.message); }); };
    try {
      await forkFeatures(true); await view.wait(`document.querySelector('.composer-area.with-row')`, 20_000);
      const text = `${baseline} And from elsewhere.`, inserted = await scenario(view, `${label}: text of another computer`, async () => { await there(baseline, text); await expected(view, text); });
      if (inserted === undefined) return;
      await there(text, ''); await expected(view, ''); await workbench.keyboard.press('Control+z'); await new Promise((done) => setTimeout(done, 500)); assert.equal(await value(view), '', `${label}: undo must not bring back a text that was sent on another computer`);
      // Both computers write on: "Use both" puts the other text below the one here, as one step. The keys come fast enough that what is typed here is not saved before the other computer's text arrives.
      let arrived = false; await reset(view); await view.wait(`!document.querySelector('.other-unsent')`, 5_000);
      let elsewhere; await new Promise((holdsIt, failed) => { elsewhere = there(baseline, `${baseline} Theirs.`, holdsIt).finally(() => { arrived = true; }); elsewhere.catch(failed); });
      for (let key = 0; !await view.evaluate(`!!document.querySelector('.other-unsent')`); key += 1) { if (key > 250) { await elsewhere; throw new Error(`the box did not ask about the other text; arrived: ${arrived}`); } await workbench.keyboard.type(' mine'[key % 5]); await new Promise((done) => setTimeout(done, 150)); }
      await elsewhere; const mine = await value(view); assert.ok(mine.startsWith(`${baseline} m`), mine);
      await view.evaluate(`[...document.querySelectorAll('.other-unsent button')].find(button => button.textContent === 'Use both').click()`); await expected(view, `${mine.trimEnd()}\n\nTheirs.`);
      await roundTrip(view, `${label}: both unsent texts`, mine);
    } catch (error) { failures.push(error); console.error(`${label}: text of another computer: ${error.message}`); }
    finally { await forkFeatures(false); await view.wait(`!document.querySelector('.composer-area.with-row')`, 20_000); }
  };
  /** What stands beside the text goes back and forth with it: in one step each, and never to the text it did not belong to. */
  const belongings = async (view, label) => {
    const more = 'button[aria-label="More ways to send"]', part = async (name, run) => { try { await run(); pass(`${label}: ${name}`, ' goes and comes back with its text'); } catch (error) { failures.push(error); console.error(`${label}: ${name}: ${error.message}`); } };
    const press = async (key, text) => { await workbench.keyboard.press(key); if (text !== undefined) await expected(view, text); };
    const holds = async (what, wanted) => { const read = `JSON.stringify(document.querySelector('${message}').messageField.parts.contexts.flatMap(context => ${what} ?? []))`; try { await view.wait(`${read} === ${JSON.stringify(JSON.stringify(wanted))}`, 5_000); } catch { throw new Error(`Expected ${JSON.stringify(wanted)}, the message box holds ${await view.evaluate(read)}`); } };
    const focus = async () => { await click(view, message); await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000); };
    try {
      await forkFeatures(true); await view.wait(`document.querySelector('.composer-area.with-row')`, 20_000);
      await part('time of a draft', async () => {
        await view.wait(`document.querySelector('${more}')`, 10_000).catch(() => { throw new Error('the T3 Code server of this home keeps no drafts; use a newer one'); });
        const choose = async (name) => { await click(view, more); await view.wait(`document.querySelectorAll('[role=menuitem]').length === 4`, 5_000); const items = await view.evaluate(`JSON.stringify([...document.querySelectorAll('[role=menuitem]')].map(item => item.textContent))`); if (name) await view.evaluate(`[...document.querySelectorAll('[role=menuitem]')].find(item => item.textContent.startsWith(${JSON.stringify(name)})).click()`); else await workbench.keyboard.press('Escape'); await view.wait(`!document.querySelector('[role=menuitem]')`, 5_000); return JSON.parse(items)[2]; };
        await reset(view, 'Release it'); await choose('Send at a time'); await view.wait(`document.activeElement?.closest('.send-time')`, 5_000);
        await workbench.keyboard.press('Control+a'); await workbench.keyboard.insertText('2099-01-02 09:00'); await workbench.keyboard.press('Enter'); await expected(view, ''); await view.wait(`document.querySelector('.drafts-section .activity-summary')`, 10_000);
        await reset(view); if (!await view.evaluate(`!!document.querySelector('.draft-list > li')`)) await click(view, '.drafts-section .activity-summary');
        await click(view, '.draft-list > li button[aria-label="Edit draft"]'); const both = `${baseline}\n\nRelease it`; await expected(view, both); await view.wait(`!document.querySelector('.drafts-section')`, 15_000);
        assert.match(await choose(), /^Save as draft.*2099/); await focus(); await press('Control+z', baseline); assert.equal(await choose(), 'Save as draft'); await focus(); await press('Control+y', both); assert.match(await choose(), /^Save as draft.*2099/);
        await focus(); await press('Control+a'); await press('Delete', ''); await press('Control+z', both); assert.match(await choose(), /^Save as draft.*2099/);
      });
      await part('lines of a file that changed', async () => {
        const file = join(home, 'workspace/undo-reference.ts'), add = async (line) => {
          await writeFile(file, `${line}\n`); await openReferenceFile(); await workbench.locator('.editor-instance .view-lines').filter({ visible: true }).filter({ hasText: line.replaceAll(' ', '\u00a0') }).first().waitFor({ timeout: 10_000 });
          await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('Shift+End'); await workbench.keyboard.press('Control+k');
        }, snapshots = "(context.type === 'file' ? context.text : undefined)", one = 'const undoReference = 1;', two = 'const undoReference = 2;';
        await reset(view); await add(one); await holds(snapshots, [one]); const once = await value(view); await add(two); await holds(snapshots, [two]); const twice = await value(view); assert.notEqual(twice, once);
        // VS Code hands the focus over more than once here; a key pressed in between reaches nobody.
        await new Promise((done) => setTimeout(done, 1_000)); await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
        await press('Control+z', once); await holds(snapshots, [one]); await press('Control+y', twice); await holds(snapshots, [two]); await press('Control+z', once); await press('Control+z', baseline); await holds(snapshots, []);
      });
      const quote = (id) => ({ type: 'assistant', contextId: `quote_undo${id}`, citation: { version: 1, environmentId: 'undo', threadId: fixture.threadId, messageId: source.messageId, text: `Answer ${id}`, start: id, end: id + 8, prefix: '', suffix: '' } });
      const mark = (number, id, words = `“Answer ${id}”`) => `[❝${number} ${words}](t3-context://v1/assistant-quote/quote_undo${id})`, draft = async (text) => { await reset(view); await view.evaluate(`window.postMessage({ event: 'initializeDraft', data: { draftKey: document.querySelector('.chat-main').dataset.threadId, draft: ${JSON.stringify({ text, contexts: [quote(1), quote(2)] })} } }, '*')`); await expected(view, text); };
      const two = `See ${mark(1, 1)} and ${mark(2, 2)} here`, comments = "(context.type === 'assistant' ? context.citation.comment ?? '' : undefined)";
      await part('comment on a quote', async () => {
        await draft(two); await click(view, 'button[aria-label="Comment on this quote"]'); await view.wait(`document.activeElement?.closest('.citation-comment')`, 5_000); await workbench.keyboard.type('Wrong', { delay: 20 }); await click(view, '.citation-comment-actions .primary'); await view.wait('!document.querySelector(".citation-comment")', 5_000);
        const commented = two.replace('“Answer 1”', 'Wrong'); await expected(view, commented); await holds(comments, ['Wrong', '']); await focus();
        await press('Control+z', two); await holds(comments, ['', '']); await press('Control+Shift+z', commented); await holds(comments, ['Wrong', '']); await press('Control+z', two); await holds(comments, ['', '']);
      });
      await part('numbers of quotes', async () => {
        await draft(two); await focus(); await view.evaluate(`document.querySelector('${message}').messageField.setSelectionRange(${`See ${mark(1, 1)}`.length})`); const one = `See  and ${mark(1, 2)} here`;
        await press('Backspace', one); await press('Control+z', two); await press('Control+y', one); await press('Control+z', two); await press('Control+Shift+z', one);
      });
      await part('reply to another message', async () => {
        const messages = [23, 24].map((number) => items.find((item) => item.type === 'assistant_message' && item.text === `Verification response ${number}`).messageId), told = "(context.type === 'response' ? context.record.citation.messageId : undefined)";
        const reply = async (id) => { const row = `.timeline-row:has([data-assistant-citation-source="${id}"])`, before = await value(view); await view.wait(`document.querySelector(${JSON.stringify(row)})`, 10_000); await view.evaluate(`document.querySelector(${JSON.stringify(row)}).scrollIntoView({block:'center'})`); await click(view, `${row} button[aria-label="Reply to this response"]`); await view.wait(`document.querySelector('${message}').messageField.value !== ${JSON.stringify(before)}`, 5_000); return value(view); };
        await reset(view); const first = await reply(messages[1]); await holds(told, [messages[1]]); const second = await reply(messages[0]); await holds(told, [messages[0]]); await focus();
        await press('Control+z', first); await holds(told, [messages[1]]); await press('Control+y', second); await holds(told, [messages[0]]); await press('Control+z', first); await press('Control+z', baseline); await holds(told, []);
      });
    } finally { await reset(view).catch(() => undefined); await forkFeatures(false); await view.wait(`!document.querySelector('.composer-area.with-row')`, 20_000); }
  };
  // From the transcript, by its menu. The description opens by itself; the picture is one step, and so is its label a second time.
  const citedPicture = async (view, label) => {
    const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'), description = '[role="dialog"][aria-label="Picture description"]';
    const cite = async () => {
      await view.evaluate(`(() => { const box=document.querySelector('.undo-picture').getBoundingClientRect(); document.querySelector('.undo-picture').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:box.x+5,clientY:box.y+5})); })()`);
      await view.wait(`document.querySelector('.image-context-menu button')?.textContent === 'Cite'`, 5_000); await click(view, '.image-context-menu button');
    };
    try {
      await forkFeatures(true); await view.wait(`document.querySelector('.composer-area.with-row')`, 20_000);
      await view.evaluate(`(() => { const picture=new Image(60,40); picture.className='chat-media undo-picture'; picture.alt='diagram'; picture.src='data:image/png;base64,${png}'; picture.style.cssText='position:fixed;left:40px;top:60px;z-index:5'; document.querySelector('.chat-main').append(picture); return picture.decode(); })()`);
      const cited = await scenario(view, `${label}: cited picture`, async () => {
        await cite(); await view.wait(`document.activeElement?.closest('${description}')`, 10_000); await workbench.keyboard.press('Escape');
        await view.wait(`!document.querySelector('${description}') && document.querySelector('.picture-mark') && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
      });
      if (cited) await scenario(view, `${label}: cited picture again`, async () => {
        await cite(); await view.wait(`document.querySelectorAll('.picture-mark').length === 2 && document.querySelectorAll('.composer-attachment').length === 2`, 10_000);
      }, cited);
    } catch (error) { failures.push(error); console.error(`${label}: cited picture: ${error.message}`); }
    finally { await view.evaluate(`document.querySelector('.undo-picture')?.remove()`); await forkFeatures(false); await view.wait(`!document.querySelector('.composer-area.with-row')`, 20_000); }
  };
  // Last, because it takes the image off the clipboard that the scenarios before it paste.
  const cutLabel = async (view, label) => {
    // A label is cut and pasted by the browser: one step each, and it is the same picture again.
    try {
      const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'); await reset(view);
      await view.evaluate(`(() => { const input=document.querySelector('${message}'); input.messageField.setSelectionRange(7,16); const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-cut.png',{type:'image/png'})); input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
      await view.wait(`document.querySelector(".picture-mark") && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
      const labelled = await value(view), without = 'Before  after.'; assert.match(labelled, /^Before \[Image \d+: insertion\] after\.$/);
      await view.evaluate(`(() => { const input=document.querySelector('${message}'); input.focus(); input.messageField.setSelectionRange(7,input.messageField.value.indexOf(']')+1); })()`);
      await workbench.keyboard.press('Control+x'); await expected(view, without); await workbench.keyboard.press('Control+v'); await expected(view, labelled);
      await view.wait(`document.querySelectorAll('.picture-mark').length === 1 && document.querySelectorAll('.composer-attachment').length === 1`, 5_000);
      for (const text of [without, labelled, baseline]) { await workbench.keyboard.press('Control+z'); await expected(view, text); }
      for (const text of [labelled, without, labelled]) { await workbench.keyboard.press('Control+y'); await expected(view, text); }
      pass(`${label}: cut label`, ' and paste it: one undo step each and the same picture');
    } catch (error) { failures.push(error); console.error(`${label}: cut and paste of a label: ${error.message}`); }
  };
  /** Typed in the label itself, which is a field in the field: VS Code's own undo must not come on top of the box's. */
  const labelWords = async (view, label) => {
    try {
      const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'), words = '.picture-mark [data-label-words]', settle = () => new Promise((done) => setTimeout(done, 800)); await reset(view);
      await view.evaluate(`(() => { const input=document.querySelector('${message}'); input.messageField.setSelectionRange(7,16); const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-words.png',{type:'image/png'})); input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
      await view.wait(`document.querySelector('${words}') && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000); const labelled = await value(view);
      await click(view, words); await view.wait(`document.activeElement === document.querySelector('${words}') && document.hasFocus()`, 5_000); await workbench.keyboard.press('End'); await workbench.keyboard.type(' mark', { delay: 30 }); const renamed = labelled.replace('insertion]', 'insertion mark]'); await expected(view, renamed);
      for (const redo of ['Control+y', 'Control+Shift+z']) { await workbench.keyboard.press('Control+z'); await settle(); await expected(view, labelled); await workbench.keyboard.press(redo); await settle(); await expected(view, renamed); }
      for (const text of [labelled, baseline]) { await workbench.keyboard.press('Control+z'); await expected(view, text); }
      for (const text of [labelled, renamed]) { await workbench.keyboard.press('Control+y'); await expected(view, text); }
      pass(`${label}: words of a label`, ' are one undo step, and undo goes on over the picture into the typing');
    } catch (error) { failures.push(error); console.error(`${label}: words of a label: ${error.message}`); }
  };
  /** The clipboard of the computer, pasted into a label's words in both places where they are written; and a picture that is put in once more. One step each. */
  const labelled = async (view, label) => {
    const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'), words = '.picture-mark [data-label-words]', field = '[role="dialog"][aria-label="Picture description"] textarea', focus = async () => { await click(view, message); await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000); await workbench.keyboard.press('Control+End'); };
    const part = async (name, run) => { try { await run(); pass(`${label}: ${name}`, ' is one undo step, with both redo shortcuts'); } catch (error) { failures.push(error); console.error(`${label}: ${name}: ${error.message}`); await workbench.keyboard.press('Escape'); } };
    const step = async (before, after) => { await expected(view, after); for (const redo of ['Control+y', 'Control+Shift+z']) { await workbench.keyboard.press('Control+z'); await expected(view, before); await workbench.keyboard.press(redo); await expected(view, after); } };
    // What is copied names something, so the words get what it shows and not its address. The browser alone would paste the address.
    await reset(view); await view.evaluate(`(() => { const input=document.querySelector('${message}'); input.messageField.setSelectionRange(7,16); const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-label.png',{type:'image/png'})); input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
    await view.wait(`document.querySelector('${words}') && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
    await focus(); await view.evaluate(`navigator.clipboard.writeText(' the [big](t3-context://v1/thread/thread_gone) oak')`);
    const before = await value(view), after = before.replace('insertion]', 'insertion the big oak]'), again = (text) => view.wait(`(() => { const labels = document.querySelector('${message}').messageField.value.match(/\\[Image \\d+: insertion\\]/g); return labels?.length === 2 && labels[0] === labels[1]; })()`, 5_000).catch(async () => { throw new Error(`${text}: ${JSON.stringify(await value(view))}`); });
    await part('paste into the words of a label', async () => {
      await click(view, words); await view.wait(`document.activeElement === document.querySelector('${words}') && document.hasFocus()`, 5_000); await workbench.keyboard.press('End'); await workbench.keyboard.press('Control+v'); await step(before, after); await workbench.keyboard.press('Control+z'); await expected(view, before);
      const holds = async (text, how) => { try { await view.wait(`document.querySelector('${field}')?.value === ${JSON.stringify(text)}`, 5_000); } catch { throw new Error(`the window, ${how}: expected ${JSON.stringify(text)}, got ${JSON.stringify(await view.evaluate(`document.querySelector('${field}')?.value`))}`); } };
      await click(view, '.picture-mark .picture-number'); await view.wait(`document.activeElement === document.querySelector('${field}') && document.hasFocus()`, 5_000); 
      // The window keeps its keys from VS Code, so Ctrl+V is the browser's here. Paste in VS Code's own menu runs through execCommand.
      const pasted = { 'Ctrl+V': () => workbench.keyboard.press('Control+v'), 'Paste in the menu': async () => { await noticed(); await click(view, field, 'left', 'right'); const at = await menuRow('Paste'); await workbench.mouse.move(at.x, at.y); await workbench.mouse.click(at.x, at.y); } };
      for (const [how, paste] of Object.entries(pasted)) {
        await holds('insertion', how); await workbench.keyboard.press('End'); await paste(); await holds('insertion the big oak', how); await view.wait(`document.activeElement === document.querySelector('${field}') && document.hasFocus()`, 5_000);
        for (const redo of ['Control+y', 'Control+Shift+z']) { await workbench.keyboard.press('Control+z'); await holds('insertion', how); await workbench.keyboard.press(redo); await holds('insertion the big oak', how); }
        if (how === 'Ctrl+V') await workbench.keyboard.press('Control+z');
      }
      await workbench.keyboard.press('Enter'); await view.wait(`!document.querySelector('${field}')`, 5_000); await step(before, after); await workbench.keyboard.press('Control+z'); await expected(view, before);
    });
    await part('picture by its number', async () => {
      const number = /\[Image (\d+):/.exec(before)[1]; await focus(); await workbench.keyboard.type(` @${number}`, { delay: 60 }); const typed = `${before} @${number}`; await expected(view, typed);
      await view.wait(`document.querySelector('.composer-suggestions [role="option"]')?.textContent.includes('Picture ${number}')`, 5_000); await workbench.keyboard.press('Enter'); await again('put in by its number'); await step(typed, await value(view)); await workbench.keyboard.press('Control+z'); await expected(view, typed); await workbench.keyboard.press('Control+z'); assert.ok(typed.startsWith(await value(view)), 'the typing before it goes back too');
    });
    await part('picture named by right-click', async () => {
      await view.evaluate(`document.querySelector('${message}').messageField.replace(0, document.querySelector('${message}').messageField.value.length, ${JSON.stringify(before)})`); await expected(view, before); await focus();
      await view.wait(`document.querySelector('.picture-mark .picture-number')`, 5_000); await click(view, '.picture-mark .picture-number', 'left', 'right'); await view.wait(`document.querySelector('[role="menuitem"]')?.textContent === 'Name it here in the text'`, 5_000); await click(view, '[role="menuitem"]'); await again('named here'); await step(before, await value(view));
    });
    // An address from the computer's clipboard: over marked words it makes them its link, and by itself it goes in as it is.
    const address = 'https://notes.example/a_(b)?c=1';
    for (const [name, mark, after] of [['address pasted over marked words', [7, 16], `Before [insertion](<${address}>) after.`], ['pasted address', null, `${baseline} ${address} `]]) await part(name, async () => {
      const start = mark ? baseline : `${baseline} `; await reset(view, start); await view.evaluate(`navigator.clipboard.writeText(${JSON.stringify(address)})`);
      if (mark) await view.evaluate(`document.querySelector('${message}').messageField.setSelectionRange(${mark})`);
      await noticed(); await workbench.keyboard.press('Control+v'); await expected(view, after); await view.wait(`document.querySelector('.message-text .link-chip')`, 5_000); await step(start, after);
      await workbench.keyboard.press('Control+z'); await expected(view, start); await workbench.keyboard.press('Control+z'); assert.ok(start.startsWith(await value(view)) && await value(view) !== start, 'the typing before it goes back too');
    });
    // The parts after this one paste a picture of the computer's clipboard.
    await focus(); await view.evaluate(`navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(${JSON.stringify(png)}), c => c.charCodeAt(0))], { type: 'image/png' }) })])`);
  };
  const tables = async (view, label) => {
    const table = `${baseline}\n\n| a | b |\n| --- | --- |\n| c | d |\n`, cell = '.message-table tr:last-child > td';
    await scenario(view, `${label}: table by the button`, async () => { await click(view, '.composer-formatting button[aria-label="Table"]'); await expected(view, `${baseline}\n\n|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n`); });
    await scenario(view, `${label}: pasted table`, async () => {
      await view.evaluate(`(() => { const transfer=new DataTransfer(); transfer.setData('text/plain','a\\tb\\nc\\td\\n'); document.querySelector('${message}').dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`); await expected(view, table);
    });
    // VS Code draws that menu, and each of its rows is one step.
    try {
      await reset(view); await view.evaluate(`document.querySelector('${message}').messageField.replace(0, ${baseline.length}, ${JSON.stringify(table)})`); await expected(view, table);
      for (const [name, after] of [['Add row below', `${table}|  |  |\n`], ['Remove column', `${baseline}\n\n| b |\n| --- |\n| d |\n`], ['Remove table', `${baseline}\n`]]) {
        await click(view, cell, 'left', 'right'); const at = await menuRow(name); await workbench.mouse.move(at.x, at.y); await workbench.mouse.click(at.x, at.y);
        await expected(view, after); await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000); await workbench.keyboard.press('Control+z'); await expected(view, table); await workbench.keyboard.press('Control+y'); await expected(view, after); await workbench.keyboard.press('Control+z'); await expected(view, table);
      }
      pass(`${label}: right-click on a table`, "; each row of VS Code's menu is one undo step");
    } catch (error) { failures.push(error); console.error(`${label}: right-click on a table: ${error.message}`); await workbench.keyboard.press('Escape'); }
  };
  /** The answer to a question and a note are plain fields with an undo of their own. No agent asks here: the page is shown a question of a machine that does not exist, so the extension keeps nothing of it. This page takes no state of the extension after that, so its tab has to be closed next. */
  const answerLinks = async (view, label) => {
    const own = '.answer-box .question-custom', note = '.question-card textarea[aria-label^="Note on"]', address = 'https://notes.example/a_(b)?c=1', typed = 'a tall oak', linked = `a tall [oak](<${address}>)`;
    const holds = async (field, text, how) => { try { await view.wait(`document.querySelector('${field}')?.value === ${JSON.stringify(text)}`, 5_000); } catch { throw new Error(`${how}: expected ${JSON.stringify(text)}, got ${JSON.stringify(await view.evaluate(`document.querySelector('${field}')?.value`))}`); } };
    await reset(view, ''); await view.evaluate(`window.addEventListener('message', ({ data }) => { if (data?.event === 'stateChanged' && data.data.revision < 1_000_000) window.__lastState = data.data; })`);
    try {
      await forkFeatures(true); await view.wait(`document.querySelector('.composer-area.with-row') && window.__lastState?.fork`, 20_000);
      const question = { requestId: 'undo-question', createdAt: new Date().toISOString(), responseCapability: 'live', dismissible: true, questions: [{ id: 'tree', header: 'Tree', question: 'Which tree?', options: [{ label: 'Oak', description: '' }, { label: 'Elm', description: '' }] }] };
      await view.evaluate(`window.postMessage({ event: 'stateChanged', data: { ...window.__lastState, revision: window.__lastState.revision + 1_000_000, answering: { machine: 'nowhere', files: true, held: {} }, pending: { approvals: [], secrets: [], userInputs: [${JSON.stringify(question)}] } } }, '*')`);
      await view.wait('document.querySelector(".question-card")', 20_000); if (await view.evaluate('!document.querySelector(".question-card.asks")')) await click(view, '.question-card.collapsed .request-heading'); await view.wait(`document.querySelector('${own}')`, 5_000);
      for (const [name, field, opener] of [['an answer', own, own], ['a note', note, '.question-card .note-add']]) {
        await click(view, opener); await view.wait(`document.activeElement === document.querySelector('${field}') && document.hasFocus()`, 5_000); await workbench.keyboard.type(typed, { delay: 40 }); await holds(field, typed, 'Typed');
        await view.evaluate(`navigator.clipboard.writeText(${JSON.stringify(address)})`); await view.evaluate(`document.querySelector('${field}').setSelectionRange(7, 10)`); await noticed(); await workbench.keyboard.press('Control+v'); await holds(field, linked, 'Pasted');
        for (const redo of ['Control+y', 'Control+Shift+z']) {
          await workbench.keyboard.press('Control+z'); await holds(field, typed, 'One step back'); assert.deepEqual(await view.evaluate(`[document.querySelector('${field}').selectionStart, document.querySelector('${field}').selectionEnd].join()`), '7,10', 'The words are marked again');
          await workbench.keyboard.press(redo); await holds(field, linked, 'One step forward');
        }
        await workbench.keyboard.type('!'); await holds(field, `${linked}!`, 'Typing goes on behind the link'); await workbench.keyboard.press('Control+z'); await holds(field, linked, 'Only the typing');
        await workbench.keyboard.press('Control+z'); await holds(field, typed, 'One step back'); await workbench.keyboard.press('Control+z'); await holds(field, 'a tall ', 'The typing before it');
        pass(`${label}: address pasted over marked words of ${name}`, ' is one undo step, with both redo keys');
      }
    } catch (error) { failures.push(error); console.error(`${label}: links in an answer: ${error.message}`); }
    finally {
      // The parts after this one paste a picture of the computer's clipboard.
      const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'); await view.evaluate(`navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(${JSON.stringify(png)}), c => c.charCodeAt(0))], { type: 'image/png' }) })])`);
      await forkFeatures(false); await sidebar.wait('!document.querySelector(".dedicated-sessions.low-rows")', 20_000);
    }
  };
  /** Where a row of the menu that VS Code draws stands. */
  const menuRow = async (name) => {
    const find = () => workbench.evaluate((name) => { const look = (root) => { for (const node of root.querySelectorAll('*')) { if (node.classList?.contains('action-label') && node.closest('.monaco-menu') && node.textContent === name) { const box = node.getBoundingClientRect(); return { x: box.x + 12, y: box.y + box.height / 2 }; } const inside = node.shadowRoot && look(node.shadowRoot); if (inside) return inside; } return null; }; return look(document); }, name);
    for (const until = Date.now() + 5_000; Date.now() < until;) { const at = await find(); if (at) { /* VS Code takes no click right after the menu opens. */ await new Promise((done) => setTimeout(done, 500)); return at; } await new Promise((done) => setTimeout(done, 100)); }
    throw new Error(`no row ${name} in the menu`);
  };
  /** Everything cut or deleted takes the pictures along, those without a label too; the undo of exactly that step brings them back, and the undo of a paste takes its picture. */
  const picturesLeave = async (view, label) => {
    try {
      const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'); await reset(view);
      const holds = async (text, loose, named) => { await expected(view, text); await view.wait(`document.querySelectorAll('.composer-box .composer-chips .composer-attachment').length === ${loose} && document.querySelectorAll('.picture-mark').length === ${named}`, 5_000); };
      await view.evaluate(`(() => { window.postMessage({ event: 'initializeDraft', data: { draftKey: document.querySelector('.chat-main').dataset.threadId, draft: { text: 'Look', contexts: [], attachments: [{ key: 'undo-loose', name: 'undo-loose.png', mimeType: 'image/png', sizeBytes: 9, contextId: 'image_90_loose' }] } } }, '*'); })()`);
      await holds('Look', 1, 0); await click(view, message); await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000); await workbench.keyboard.press('Control+End');
      await view.evaluate(`(() => { const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-leave.png',{type:'image/png'})); document.querySelector('${message}').dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
      await view.wait(`document.querySelector(".picture-mark") && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
      const both = await value(view); await holds(both, 1, 1);
      await workbench.keyboard.press('Control+z'); await holds('Look', 1, 0);
      for (const redo of ['Control+y', 'Control+Shift+z']) { await workbench.keyboard.press(redo); await holds(both, 1, 1); await workbench.keyboard.press('Control+z'); await holds('Look', 1, 0); }
      await workbench.keyboard.press('Control+y'); await holds(both, 1, 1);
      for (const key of ['Control+x', 'Delete']) {
        await workbench.keyboard.press('Control+a'); await workbench.keyboard.press(key); await holds('', 0, 0);
        await workbench.keyboard.press('Control+z'); await holds(both, 1, 1); await workbench.keyboard.press('Control+y'); await holds('', 0, 0);
        await workbench.keyboard.press('Control+z'); await holds(both, 1, 1);
      }
      await workbench.keyboard.press('Control+a'); await workbench.keyboard.press('Delete'); await holds('', 0, 0);
      pass(`${label}: pictures leave with the text`, ': cut and delete take both, one undo step brings them back, and the undo of a paste takes its picture');
    } catch (error) { failures.push(error); console.error(`${label}: pictures leave with the text: ${error.message}`); await view.evaluate(`document.querySelectorAll('.composer-attachment button[aria-label^="Remove"]').forEach(button=>button.click())`).catch(() => undefined); }
  };
  // A reveal that hands the focus over only after the box took the cursor, as on a busy computer: VS Code's own call is held back, nothing
  // else. It takes the focus without a focus event after it, so the box has to ask again.
  const lateReveal = async (view, act, inserted) => {
    await workbench.evaluate(() => {
      window.__late = { calls: 0, frames: [...document.querySelectorAll('iframe.webview')] };
      const own = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
      for (const frame of window.__late.frames) Object.defineProperty(frame, 'contentWindow', { configurable: true, get() {
        const target = own.call(this);
        return target && { postMessage: (...args) => target.postMessage(...args), focus: () => { setTimeout(() => { window.__late.calls += 1; target.focus(); }, 250); } };
      } });
    });
    try {
      await view.evaluate('window.__undoLog.length = 0');
      await act();
      await workbench.waitForFunction(() => window.__late.calls > 0);
      await view.wait(`window.__undoLog.includes('window-blur')`, 5_000);
      await view.wait(`document.querySelector('${message}').messageField.value.includes(${JSON.stringify(inserted)}) && document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
      assert.equal(await view.evaluate(`document.querySelector('${message}').messageField.value.split(${JSON.stringify(inserted)}).length`), 2, 'a late reveal inserts once');
    } finally { await workbench.evaluate(() => { for (const frame of window.__late.frames) delete frame.contentWindow; }); }
  };
  const insertions = async (view, label) => {
    await writeFile(join(home, 'workspace/undo-reference.ts'), 'const undoReference = 1;\n');
    await scenario(view, `${label}: image paste/upload`, async () => {
      const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64');
      await view.evaluate(`(() => { const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-paste.png',{type:'image/png'})); document.querySelector('${message}').dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
      await view.wait(`document.querySelector(".picture-mark") && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
    });
    // Remove in the label's window, clicked there: the words stay as text, and undo goes back over it, over the paste and into the typing.
    try {
      const png = (await readFile(join(home, 'clipboard-fixture.png'))).toString('base64'); await reset(view);
      await view.evaluate(`(() => { const input=document.querySelector('${message}'); input.messageField.setSelectionRange(7,16); const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(png)}),c=>c.charCodeAt(0))],'undo-remove.png',{type:'image/png'})); input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
      await view.wait(`document.querySelector(".picture-mark") && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
      const labelled = await value(view); assert.match(labelled, /^Before \[Image \d+: insertion\] after\.$/);
      await click(view, '.picture-mark .picture-number'); await click(view, '[role="dialog"][aria-label="Picture description"] .image-caption-actions .btn:nth-child(2)'); await expected(view, baseline);
      await workbench.keyboard.press('Control+z'); await expected(view, labelled); await workbench.keyboard.press('Control+z'); await expected(view, baseline);
      await workbench.keyboard.press('Control+z'); const prior = await value(view); assert.ok(prior.length < baseline.length && baseline.startsWith(prior), `typing before it remains undoable: ${JSON.stringify(prior)}`);
      for (const text of [baseline, labelled, baseline]) { await workbench.keyboard.press('Control+y'); await expected(view, text); }
      pass(`${label}: Remove in the window`, ' keeps the words and every undo step');
    } catch (error) { failures.push(error); console.error(`${label}: Remove in the window: ${error.message}`); }
    await scenario(view, `${label}: OS clipboard image paste/upload`, async () => {
      await view.evaluate(`window.__nativePasteSeen=false; document.querySelector('${message}').addEventListener('paste', event => { window.__nativePasteSeen=[...event.clipboardData.files].some(file=>file.type==='image/png'); }, {once:true})`);
      await workbench.keyboard.press('Control+v');
      await view.wait('window.__nativePasteSeen');
      await view.wait(`document.querySelector('.composer-attachment') && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
    });
    // A plain new-chat panel needs a transcript for the quote case. History keeps its panel type.
    if (await view.evaluate(`document.querySelector('.chat-main')?.dataset.threadId !== ${JSON.stringify(fixture.threadId)}`)) {
      await click(view, 'button[aria-label="History"]');
      await view.wait(`document.querySelector('#session-history .thread[data-thread-id="${fixture.threadId}"]')`);
      await click(view, `#session-history .thread[data-thread-id="${fixture.threadId}"]`);
      await view.wait(`document.querySelector('.chat-main')?.dataset.threadId === ${JSON.stringify(fixture.threadId)} && !document.querySelector('#session-history')`);
    }
    await view.wait(`document.querySelector(${JSON.stringify(quoteSelector)})`);
    const chooseQuote = async (name) => {
      const selector = quoteSelector;
      await view.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);
      await click(view, selector);
      await view.evaluate(`(() => { const source=document.querySelector(${JSON.stringify(selector)}); const range=document.createRange(); range.selectNodeContents(source); const selection=window.getSelection(); selection.removeAllRanges(); selection.addRange(range); })()`);
      await workbench.keyboard.press('Shift+F10');
      await view.wait('document.querySelector(".selection-context-menu")');
      assert.equal(await view.evaluate('document.querySelector(".selection-context-menu button:last-of-type").textContent.trim()'), name);
      await click(view, '.selection-context-menu button:last-of-type');
    };
    // Without Fork Features a quote asks for a comment first.
    const quote = async () => {
      await chooseQuote('Quote');
      await view.wait('document.querySelector(".citation-comment")');
      await click(view, '.citation-comment-actions .primary');
      await view.wait('!document.querySelector(".citation-comment")');
    };
    const quoted = await scenario(view, `${label}: assistant quote`, quote);
    if (quoted) await scenario(view, `${label}: repeated assistant quote`, quote, quoted);
    // With them "Cite" puts it into the message at once, and the pencil on its chip adds the comment.
    const cite = async () => {
      const before = await value(view); await chooseQuote('Cite');
      await view.wait(`document.querySelector('${message}').messageField.value !== ${JSON.stringify(before)}`, 5_000);
      assert.equal(await view.evaluate('!!document.querySelector(".citation-comment, [role=dialog]")'), false, `${label}: Cite opens nothing in between`);
    };
    try {
      await forkFeatures(true); await view.wait(`document.querySelector('.composer-area.with-row')`, 20_000);
      const cited = await scenario(view, `${label}: Cite`, cite);
      if (cited) {
        await scenario(view, `${label}: repeated Cite`, cite, cited);
        await scenario(view, `${label}: comment on the chip of a Cite`, async () => {
          await view.wait(`document.querySelector('button[aria-label="Comment on this quote"]')`, 5_000); await click(view, 'button[aria-label="Comment on this quote"]');
          await view.wait(`document.activeElement?.closest('.citation-comment')`, 5_000); await workbench.keyboard.type('This one', { delay: 20 }); await click(view, '.citation-comment-actions .primary');
          await view.wait('!document.querySelector(".citation-comment") && document.querySelector(\'button[aria-label="Edit the comment"]\')', 5_000);
        }, cited);
      }
    } finally { await forkFeatures(false); await view.wait(`!document.querySelector('.composer-area.with-row')`, 20_000); }
    // Reply to a response (T3 0.1.10): the button inserts the reply's reference ahead of the typing, as one native edit.
    // Offered only when the server reports 0.1.10 or later; its absence is a failure here, never a skip.
    const replyButton = `.timeline-row:has(${quoteSelector}) button[aria-label="Reply to this response"]`;
    await scenario(view, `${label}: reply to a response`, async () => {
      await view.evaluate(`document.querySelector(${JSON.stringify(quoteSelector)}).scrollIntoView({block:'center'})`);
      try { await view.wait(`document.querySelector(${JSON.stringify(replyButton)})`, 10_000); }
      catch { throw new Error(`${label}: Reply is not offered on "${source.text}". It needs a T3 Code server reporting 0.1.10 or later; this check must run against one.`); }
      await click(view, replyButton);
      await view.wait(`/^\\[[^\\]]*\\]\\(t3-context:\\/\\/v1\\/response\\/[^)]+\\) /.test(document.querySelector('${message}').messageField.value) && document.querySelector('.reply-chip')`);
    });
    // The parent fixture uses the isolated cheap test model. Send once so the child is attachable.
    const prompt = "/side Reply with OK.";
    await reset(view, prompt);
    await click(view, 'button[aria-label="Send message"]');
    const side = await findWebview("panel");
    const add = `button[title="Adds this side chat to the main thread's next message."]`;
    await side.wait(`document.querySelector(${JSON.stringify(add)})?.disabled === false`, 45_000);
    const sideId = await side.evaluate('document.querySelector(".chat-main").dataset.threadId');
    // The parent group may have moved when VS Code created the beside group. Use its real editor tab to focus it.
    await (await conversationTab(view)).click();
    await scenario(view, `${label}: Add to main chat`, async () => {
      await click(side, add, "right");
      await view.wait(`document.querySelector('.context-chip[title^="Side chat: "]') && document.activeElement === document.querySelector('${message}')`);
    });
    // The main chat behind a file in its group, so that it has to be shown for this.
    await scenario(view, `${label}: Add to main chat / late reveal`, async () => {
      await openReferenceFile();
      await lateReveal(view, () => click(side, add, "right"), '/thread/');
    });
    await scenario(view, `${label}: side-chat @ mention`, async () => {
      const option = `[role="option"][data-side-chat-id="${sideId}"]`;
      await view.wait(`document.querySelector(${JSON.stringify(option)})`);
      await click(view, option);
      await view.wait(`document.querySelector('.context-chip[title^="Side chat: "]') && document.activeElement === document.querySelector('${message}')`);
    }, "Before @");
    // T3 may still rename the new chat here, which leaves the tab found by its old title behind.
    for (let attempt = 1; ; attempt += 1) try {
      const sideTab = await conversationTab(side, 'last');
      await sideTab.hover({ timeout: 5_000 });
      await sideTab.locator('.tab-actions .action-label[aria-label^="Close"]').click({ timeout: 5_000 });
      break;
    } catch (error) { if (attempt === 4) throw error; }
    await (await conversationTab(view)).click();
    await scenario(view, `${label}: editor reference / hidden tab`, async () => {
      await writeFile(join(home, 'workspace/undo-reference.ts'), 'const undoReference = 1;\n');
      await openReferenceFile();
      await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('Shift+End');
      await workbench.keyboard.press('Control+k');
      await view.wait(`document.querySelector('${message}').messageField.value.includes('undo-reference.ts') && document.activeElement === document.querySelector('${message}')`);
    });
    await scenario(view, `${label}: editor reference / late reveal`, async () => {
      await openReferenceFile();
      await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('Shift+End');
      await lateReveal(view, () => workbench.keyboard.press('Control+k'), 'undo-reference.ts');
    });
    // Words marked in VS Code's own viewer of a PDF that is attached to a message, while a file has a change that is not saved.
    const code = 'const undoReference = 1;', words = 'Undo keeps every step', change = ' // mine', editor = async () => { const text = (await workbench.locator('.editor-instance .view-lines').filter({ visible: true }).first().textContent()).replaceAll('\u00a0', ' '); return text.trimEnd(); };
    const holds = async (text, what) => { for (let tries = 0; tries < 50 && await editor() !== text; tries++) await new Promise((resolve) => setTimeout(resolve, 100)); assert.equal(await editor(), text, what); };
    const quotePdf = async () => {
      const count = async () => (await value(view)).split('@"undo-quote.pdf (page 1)"').length, before = await count();
      await click(view, 'button[aria-label="Open attachment undo-quote.pdf"]');
      const pdf = await findPdf(words); await click(pdf, '.textLayer span', 'left', 'left', 3); await pdf.wait(`getSelection().toString().includes(${JSON.stringify(words)})`, 5_000);
      await workbench.keyboard.press('Alt+k');
      await view.wait(`document.querySelector('${message}').messageField.value.split('@"undo-quote.pdf (page 1)"').length === ${before + 1} && document.activeElement === document.querySelector('${message}')`, 15_000);
    };
    try {
      await writeFile(join(home, 'workspace/undo-reference.ts'), `${code}\n`); await openReferenceFile(); await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('End'); await workbench.keyboard.type(change, { delay: 40 });
      await holds(code + change, 'Typed in the file'); await (await conversationTab(view)).click();
      const pdfQuoted = await scenario(view, `${label}: quote of an attached PDF`, quotePdf);
      if (pdfQuoted) await scenario(view, `${label}: repeated quote of an attached PDF`, quotePdf, pdfQuoted);
      // Both inserted for real, with no new history between them.
      await reset(view); await quotePdf(); const first = await value(view); await quotePdf(); const second = await value(view);
      assert.ok(first.startsWith(baseline) && second.startsWith(first) && second.length > first.length, `${JSON.stringify(first)}, then ${JSON.stringify(second)}`);
      await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
      for (const redo of ['Control+y', 'Control+Shift+z']) {
        for (const text of [first, baseline]) { await workbench.keyboard.press('Control+z'); await expected(view, text); }
        await workbench.keyboard.press('Control+z'); const prior = await value(view); assert.ok(prior.length < baseline.length && baseline.startsWith(prior), `typing before them remains undoable: ${JSON.stringify(prior)}`);
        for (const text of [baseline, first, second]) { await workbench.keyboard.press(redo); await expected(view, text); }
      }
      pass(`${label}: two quotes of an attached PDF, one by one`, '; undone and redone one step each, with the typing before them');
      await openReferenceFile(); await holds(code + change, 'The undo of the message left the file alone');
      await workbench.keyboard.press('Control+z'); await new Promise((resolve) => setTimeout(resolve, 500)); const undone = await editor(); assert.ok(undone.length < (code + change).length && undone.startsWith(code), `The file has its own undo: ${JSON.stringify(undone)}`);
      await workbench.keyboard.press('Control+y'); await holds(code + change, 'Its redo');
      for (let step = 0; step < 10 && await editor() !== code; step++) { await workbench.keyboard.press('Control+z'); await new Promise((resolve) => setTimeout(resolve, 200)); } await holds(code, 'All of it undone');
      pass(`${label}: the undo of the editor beside PDF quotes`, '; its change stays and undoes on its own');
      await (await conversationTab(view)).click();
    } catch (error) { failures.push(error); console.error(`${label}: the undo of the editor beside PDF quotes: ${error.message}`); }
  };

  // Open the source editor once while the workbench owns focus; all later switches
  // use real tab clicks instead of forwarding unrelated shortcuts through a webview.
  await writeFile(join(home, 'workspace/undo-reference.ts'), 'const undoReference = 1;\n');
  await openReferenceFile();
  await click(sidebar, 'button[aria-label="New thread"]');
  const fresh = await findWebview('panel');
  await fresh.wait(`document.querySelector('${message}')`);
  await typeAndUndo(fresh, 'new chat tab');
  await refusedPicture(fresh, FRESH);
  await sendKeepsUndo(fresh, FRESH);
  await insertions(fresh, FRESH); await labelled(fresh, FRESH); await answerLinks(fresh, FRESH);

  // Close the plain panel so Sessions opens a distinct custom editor for the same fixture.
  const tab = await conversationTab(fresh);
  await tab.hover();
  await tab.locator('.tab-actions .action-label[aria-label^="Close"]').click();

  // An existing session with a long transcript, opened the way the user does: a single click in Sessions (preview tab).
  await sidebar.wait(`document.querySelector('.thread[data-thread-id="${fixture.threadId}"]')`, 60_000);
  await click(sidebar, `.thread[data-thread-id="${fixture.threadId}"]`);
  const existing = await findWebview('panel');
  await existing.wait(`document.querySelector('.chat-main')?.dataset.threadId === ${JSON.stringify(fixture.threadId)} && document.querySelector('${message}')`, 60_000);
  await new Promise((resolve) => setTimeout(resolve, 2000));
  await typeAndUndo(existing, 'existing session (preview tab)');
  await insertions(existing, EXISTING); await labelled(existing, EXISTING);
  await broughtBack(existing, EXISTING);
  await cutLabel(existing, EXISTING); await labelWords(existing, EXISTING); await tables(existing, EXISTING); await picturesLeave(existing, EXISTING);
  await draftBack(existing, EXISTING); await fromElsewhere(existing, EXISTING); await belongings(existing, EXISTING); await citedPicture(existing, EXISTING);
  // Its decoder is a file of the extension that VS Code has to let the page load.
  await scenario(existing, `${EXISTING}: HEIC photo`, async () => {
    await existing.evaluate(`(() => { const transfer=new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob('${HEIC}'),c=>c.charCodeAt(0))],'phone.heic',{type:'image/heic'})); document.querySelector('${message}').dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true})); })()`);
    await existing.wait(`document.querySelector('.picture-mark')?.title.startsWith('phone.jpg') && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
  });
  // By the clipboard of the computer, which the box itself fills here: 40,000 characters are too long to stay text.
  await reset(existing); await existing.evaluate(`document.querySelector('${message}').messageField.replace(0, ${baseline.length}, 'long words '.repeat(3_700))`);
  await workbench.keyboard.press('Control+a'); await workbench.keyboard.press('Control+x'); await expected(existing, '');
  await scenario(existing, `${EXISTING}: long paste as a file`, async () => {
    await workbench.keyboard.press('Control+v');
    await existing.wait(`/pasted-text\\.txt/.test(document.querySelector('.message-text .composer-attachment')?.textContent ?? '') && ![...document.querySelectorAll('.attachment-state')].some(node=>/Uploading|failed/.test(node.textContent))`, 30_000);
  });

  // Also after a failure above: this part has its own result.
  // Close the last chat tab so Ctrl+K must reveal T3 Chat and restore this session's draft.
  await reset(existing);
  const row = `.thread[data-thread-id="${fixture.threadId}"]`;
  await click(sidebar, row);
  await sidebar.wait(`document.querySelector('${row}[aria-current="page"]')`);
  const sessionTab = await conversationTab(existing);
  await sessionTab.hover();
  await sessionTab.locator('.tab-actions .action-label[aria-label^="Close"]').click();
  await sessionTab.waitFor({ state: 'detached' });

  const settingsPath = join(home, 'workspace/.vscode/settings.json');
  const original = await readFile(settingsPath, 'utf8');
  try {
    // The font change in the same workspace write tells us when the extension has seen the new settings.
    await writeFile(settingsPath, JSON.stringify({ ...JSON.parse(original), 't3-vscode.chatLocation': 'secondarySideBar', 't3-vscode.fontSizePrompt': 15 }));
    await sidebar.wait('document.documentElement.style.getPropertyValue("--font-size-prompt") === "15px"');
    const reference = async () => {
      await openReferenceFile();
      await workbench.keyboard.press('Control+Home');
      await workbench.keyboard.press('Shift+End');
      await workbench.keyboard.press('Control+k');
    };
    const checkReference = async (view, before) => {
      const inserted = before + ' @undo-reference.ts:1 ';
      await expected(view, inserted);
      await view.wait(`document.activeElement === document.querySelector('${message}') && document.hasFocus()`, 5_000);
      for (const redo of ['Control+y', 'Control+Shift+z']) {
        await workbench.keyboard.press('Control+z'); await expected(view, before);
        await workbench.keyboard.press(redo); await expected(view, inserted);
      }
    };
    await reference();
    const chat = await findWebview('panel');
    await chat.wait(`document.body.dataset.secondaryChat === "true" && document.querySelector(".chat-main")?.dataset.threadId === ${JSON.stringify(fixture.threadId)} && document.querySelector('${message}')`);
    await checkReference(chat, baseline);
    await workbench.keyboard.press('Control+z'); await expected(chat, baseline);
    await workbench.keyboard.insertText(' More');
    const typed = baseline + ' More';
    await expected(chat, typed);
    await reference();
    await checkReference(chat, typed);
    await workbench.keyboard.press('Control+z'); await expected(chat, typed);
    await workbench.keyboard.press('Control+z'); await expected(chat, baseline);
    pass(SIDEBAR, ' Ctrl+K on first reveal and after typing, restored draft, focus, one-step undo and both redo shortcuts');
  } finally { await writeFile(settingsPath, original); }
}

/** The answer to a question, a box that comes and goes, against the real key routing of VS Code. The test model asks once. */
export async function verifyAnswerUndo({ home, workbench, sidebar, findWebview, runCommand, forkFeatures, chooseLiveTestModel }) {
  const click = clicker(workbench), own = '.answer-box .question-custom', tab = (name) => `.answer-tabs > button:nth-child(${name === 'answer' ? 1 : 2})`;
  await forkFeatures(true); await sidebar.wait('document.querySelector(".dedicated-sessions.low-rows")', 60_000);
  await click(sidebar, 'button[aria-label="New thread"]'); const view = await findWebview('panel'); await view.wait(`document.querySelector('${message}') && document.querySelector('.composer-area.with-row')`);
  const holds = async (field, text, what) => { try { await view.wait(`(document.querySelector('${field}')?.messageField ?? document.querySelector('${field}'))?.value === ${JSON.stringify(text)}`, 5_000); } catch { throw new Error(`${what}: expected ${JSON.stringify(text)}, got ${JSON.stringify(await view.evaluate(`(document.querySelector('${field}')?.messageField ?? document.querySelector('${field}'))?.value`))}`); } };
  const focused = (field) => view.wait(`document.activeElement === document.querySelector('${field}') && document.hasFocus()`, 5_000), steps = async (keys, texts, what) => { for (const text of texts) { await workbench.keyboard.press(keys); await holds(own, text, what); } };
  await chooseLiveTestModel(view); await click(view, message); await focused(message);
  await workbench.keyboard.insertText('This is a UI verification. Use your request_user_input tool to ask exactly one question: what is your favourite tree? Give two options, Oak and Elm. Wait for my answer and do no other work.'); await workbench.keyboard.press('Enter');
  await view.wait('document.querySelector(".question-card")', 120_000);
  // VS Code's own notices stand over the tabs of the answer box.
  await runCommand('Notifications: Clear All Notifications');
  if (await view.evaluate('!document.querySelector(".question-card.asks")')) await click(view, '.question-card.collapsed .request-heading');
  await view.wait(`document.querySelector('${own}')`);
  // Opened, looked at and left, the answer takes nothing from the message, not even what can be redone.
  await click(view, tab('message')); await focused(message); await workbench.keyboard.type('Hi there', { delay: 40 }); await workbench.keyboard.press('Control+z'); await holds(message, 'Hi ther', 'The message');
  await click(view, tab('answer')); await focused(own); await steps('Control+z', [''], 'Nothing to undo'); await click(view, tab('message')); await focused(message); await workbench.keyboard.press('Control+y'); await holds(message, 'Hi there', 'The redo of the message');
  await click(view, tab('answer')); await focused(own); await workbench.keyboard.type('tall oak', { delay: 40 }); await holds(own, 'tall oak', 'Typed'); await click(view, tab('message')); await focused(message);
  await click(view, tab('answer')); await focused(own); await steps('Control+z', ['tall ', ''], 'My message and back'); await steps('Control+y', ['tall '], 'Ctrl+Y'); await steps('Control+Shift+z', ['tall oak'], 'Ctrl+Shift+Z');
  // Cut and pasted by VS Code itself.
  await workbench.keyboard.press('Control+a'); await steps('Control+x', [''], 'Cut'); await steps('Control+v', ['tall oak'], 'Paste'); await steps('Control+v', ['tall oaktall oak'], 'Paste again'); await steps('Control+z', ['tall oak', '', 'tall oak', 'tall '], 'Pasted and cut'); await steps('Control+y', ['tall oak'], 'and again');
  await click(view, '[data-question-large]'); await view.wait('document.activeElement?.closest(".question-page")', 5_000); await focused(own); await steps('Control+z', ['tall '], 'The large window'); await steps('Control+y', ['tall oak'], 'The large window, redo');
  await workbench.keyboard.press('Escape'); await view.wait('!document.querySelector(".question-page")', 5_000);
  await click(view, tab('message')); await focused(message); await workbench.keyboard.press('Control+z'); await holds(message, 'Hi ther', 'The message keeps its own undo'); await workbench.keyboard.press('Control+y'); await holds(message, 'Hi there', 'and its redo');
  // Find beside the answer: its undo is its own. With the focus on an option nothing is undone, neither in the answer nor in the message behind it.
  const find = '.session-find .find-input input'; await click(view, tab('answer')); await focused(own); await workbench.keyboard.press('Control+a'); await workbench.keyboard.press('Control+x'); await holds(own, '', 'Cut'); await workbench.keyboard.press('Control+v'); await holds(own, 'tall oak', 'Pasted before Find'); await workbench.keyboard.press('Control+f'); await focused(find);
  await workbench.keyboard.press('Control+z'); await workbench.keyboard.press('Control+y'); await workbench.keyboard.type('q'); await holds(find, 'q', 'Find'); await workbench.keyboard.press('Control+z'); await holds(find, '', 'Find undoes its own'); await holds(own, 'tall oak', 'and nothing of the answer'); await workbench.keyboard.press('Escape'); await view.wait(`!document.querySelector('${find}')`, 5_000);
  await view.evaluate('document.querySelector(".question-option input").focus()'); await workbench.keyboard.press('Control+z'); await workbench.keyboard.press('Control+z'); await workbench.keyboard.press('Control+y'); await new Promise((done) => setTimeout(done, 300)); await holds(own, 'tall oak', 'Undo on an option'); await holds(message, 'Hi there', 'Undo on an option, the message');
  // A reference from the editor while the question is large.
  await writeFile(join(home, 'workspace/undo-reference.ts'), 'const undoReference = 1;\n'); await click(view, '[data-question-large]'); await view.wait('document.activeElement?.closest(".question-page")', 5_000);
  await showReferenceFile({ home, workbench, runCommand }); await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('Shift+End'); await workbench.keyboard.press('Control+k'); await view.wait(`document.querySelector('${message}').messageField.value.includes('undo-reference.ts') && document.hasFocus()`); await new Promise((done) => setTimeout(done, 300));
  const referred = await view.evaluate(`document.querySelector('${message}').messageField.value`); await focused(own).catch(async (error) => { throw new Error(`${error.message}: ${await view.evaluate('document.activeElement.outerHTML.slice(0, 200) + document.hasFocus()')}`); }); await workbench.keyboard.type('!'); await holds(own, 'tall oak!', 'The answer goes on'); await workbench.keyboard.press('Control+z'); await holds(own, 'tall oak', 'and its undo');
  // Another one while a note is open and still empty: the note keeps its place and the cursor. The large window has no tabs; back in the small one the tab goes to the message, and stays there.
  const note = '.question-page textarea[aria-label^="Note on"]'; await click(view, '.question-page .note-add'); await focused(note);
  await showReferenceFile({ home, workbench, runCommand }); await workbench.keyboard.press('Control+Home'); await workbench.keyboard.press('Shift+End'); await workbench.keyboard.press('Control+k'); await view.wait(`document.querySelector('${message}').messageField.value.split('undo-reference.ts').length > ${JSON.stringify(referred)}.split('undo-reference.ts').length && document.hasFocus()`); await new Promise((done) => setTimeout(done, 300));
  await focused(note); await workbench.keyboard.type('why'); await holds(note, 'why', 'The empty note goes on');
  await workbench.keyboard.press('Escape'); await view.wait('!document.querySelector(".question-page")', 5_000);
  await click(view, tab('message')); await view.wait('!document.querySelector(".question-page, .answer-box")', 5_000); await focused(message); await workbench.keyboard.press('Control+z'); await holds(message, referred, 'The second reference is one step');
  await workbench.keyboard.press('Control+z'); await holds(message, 'Hi there', 'The reference is one step'); await workbench.keyboard.press('Control+z'); await holds(message, 'Hi ther', 'and the typing before it another'); await workbench.keyboard.press('Control+y'); await workbench.keyboard.press('Control+y'); await holds(message, referred, 'Both again');
  // Sent, so that no open question disturbs what runs next against this server.
  await click(view, tab('answer')); await focused(own); await holds(own, 'tall oak', 'Kept'); await workbench.keyboard.press('Enter'); await view.wait('!document.querySelector(".question-card")', 60_000);
  // Alt+Enter: sent or queued, and only this tab closes. Opened again, the session has the message and an empty box.
  const threadId = await view.evaluate('document.querySelector(".chat-main").dataset.threadId'), tabs = workbench.locator('.tabs-container .tab'), open = await tabs.count(), thanks = 'Thank you, that is all';
  await click(view, message); await focused(message); await workbench.keyboard.press('Control+a'); await workbench.keyboard.type(thanks); await holds(message, thanks, 'The last message'); await workbench.keyboard.press('Alt+Enter');
  for (let tries = 0; tries < 100 && await tabs.count() !== open - 1; tries++) await new Promise((done) => setTimeout(done, 100)); assert.equal(await tabs.count(), open - 1, 'Alt+Enter closes one tab'); assert.ok(await tabs.filter({ hasText: 'undo-reference.ts' }).count(), 'Another tab stays');
  await click(sidebar, `.thread[data-thread-id="${threadId}"]`); const again = await findWebview('panel'); await again.wait(`document.querySelector('.chat-main')?.dataset.threadId === ${JSON.stringify(threadId)} && document.querySelector('${message}') && document.body.textContent.includes(${JSON.stringify(thanks)})`, 60_000);
  assert.equal(await again.evaluate(`document.querySelector('${message}').messageField.value`), '', 'The sent text does not come back'); console.log('PASS: Alt+Enter sends, closes only its own tab, and the session goes on.');
}
