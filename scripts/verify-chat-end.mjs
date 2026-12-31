import assert from 'node:assert/strict';

/** A chat that stands at its newest message stays there when many rows come at once, and one that the user scrolled up does not move there. */
export async function verifyChatEnd(page) {
  const original = await page.evaluate(() => window.__state), viewport = page.viewportSize(); await page.setViewportSize({ width: 1000, height: 760 });
  // A list guesses the height of new rows by those before, here short ones, so the first end it goes to is too high; a fresh one each time, as it learns. Whether the rows are measured before it hears of its own
  // scrolling depends on the moment, so it is tried at many.
  const away = await page.evaluate(async () => {
    const { assistant } = window.__fixtures, threadId = window.__state.activeThreadId, frames = async count => { for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame); }, list = () => document.querySelector('.transcript-list');
    const said = (id, text) => ({ ...assistant, key: `${threadId}:${id}`, sourceThreadId: threadId, sourceItemId: id, item: { ...assistant.item, id, runId: `run-${id}`, threadId, messageId: id, text } });
    window.__many = (turn, count = 30, words = 20) => [...Array.from({ length: count }, (_, at) => said(`${turn}-${at}`, `Report ${at}. ${'A longer line of text. '.repeat(words)}`)), said(`${turn}-last`, 'Done.')];
    window.__replace({ fork: undefined, pending: { approvals: [], userInputs: [], secrets: [] }, history: { hasMore: false, loading: false, error: null } });
    const away = [];
    for (let turn = 0; turn < 24; turn++) {
      window.__replace({ activeThreadId: undefined, transcript: [] }); await frames(3); window.__replace({ activeThreadId: threadId, transcript: window.__many(`${turn}-short`, 12 + turn * 2, 0) }); await frames(5); window.__replace({ transcript: [said(`${turn}-first`, 'One.')] }); await frames(4 + turn % 4); const until = performance.now() + turn % 6 * 3; while (performance.now() < until);
      window.__replace({ transcript: window.__many(turn) }); await frames(20); const { scrollTop, scrollHeight, clientHeight } = list(); if (scrollHeight - scrollTop - clientHeight > 40) away.push(`${turn}: ${scrollTop} of ${scrollHeight - clientHeight}`);
    }
    return away;
  });
  assert.deepEqual(away, [], 'It stands at the newest message');
  const list = page.locator('.transcript-list'), box = await list.boundingBox(); await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.wheel(0, -900); await page.waitForTimeout(300);
  const at = await list.evaluate(node => node.scrollTop); await page.evaluate(() => window.__replace({ transcript: [...window.__state.transcript, ...window.__many('more', 10)] })); await page.waitForTimeout(400);
  assert.ok(Math.abs(await list.evaluate(node => node.scrollTop) - at) < 5, 'Reading further up is not disturbed');
  await page.evaluate(state => window.__replace(state), original); await page.setViewportSize(viewport);
  console.log('PASS: a chat at its newest message stays there when many rows come at once; one that was scrolled up stays where it is.');
}
