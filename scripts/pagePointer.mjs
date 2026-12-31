/** What T3 Code's server adds to a page that is asked for with `?t3-pointer` (`packages/shared/src/htmlRender/pointer.js` and `escape.js`), shortened. */
export const pagePointer = `<script>{
  const post = (method, params) => window.parent.postMessage({ jsonrpc: '2.0', method, params }, '*'), state = state => post('t3/notifications/pointer', { state }), options = { capture: true, passive: true };
  let at, timer, wheelTimer, wheeling = false, working = false;
  const work = event => { if (event.isTrusted) { working = true; clearTimeout(timer); } };
  addEventListener('pointermove', ({ pointerType, buttons, screenX, screenY }) => {
    if (at && Math.hypot(screenX - at.x, screenY - at.y) <= 6) return; at = { x: screenX, y: screenY }; clearTimeout(timer);
    if (pointerType !== 'touch' && !buttons && !working) timer = setTimeout(state, 700, 'rest');
  }, options);
  for (const type of ['pointerdown', 'keydown', 'input']) addEventListener(type, work, options);
  addEventListener('wheel', () => { clearTimeout(timer); wheeling = true; clearTimeout(wheelTimer); wheelTimer = setTimeout(() => { wheeling = false; if (!working) state('wheel'); }, 100); }, options);
  addEventListener('scroll', event => { if (wheeling) work(event); }, options);
  document.documentElement.addEventListener('pointerleave', () => { clearTimeout(timer); at = undefined; working = false; });
  addEventListener('keydown', ({ isTrusted, key, code }) => { if (isTrusted && key === 'Escape') post('t3/notifications/keydown', { key, code }); });
}</script>`;
