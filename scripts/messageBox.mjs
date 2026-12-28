/** The message box in the checks. Its text is a document, so what a text field would tell (`value`, `selectionStart`, ...) is told by `messageField` on its element. */
export const message = '.composer-field [aria-label="Message"]';
/** In the page: another text without any undo behind it, as at the start of a draft. */
export const emptied = `document.querySelector('${message}').messageField.load('', true)`;
/** Lets the browser checks ask the message box what they ask any text field, so what they expect is the same for both. Only for the checks. */
function asTextField() {
  const tell = (name, set) => Object.defineProperty(HTMLDivElement.prototype, name, { configurable: true, get() { return this.messageField?.[name]; }, ...(set ? { set } : {}) });
  tell('value', function (text) { this.messageField.load(text, true); }); for (const name of ['selectionStart', 'selectionEnd', 'readOnly', 'disabled']) tell(name);
  HTMLDivElement.prototype.setSelectionRange = function (start, end) { this.messageField.setSelectionRange(start, end); };
}
const taught = new WeakSet();
export function withMessageBox(browser) {
  const open = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await open(options); await context.addInitScript(asTextField);
    context.on('page', (page) => {
      const locator = Object.getPrototypeOf(page.locator('body')), { inputValue } = locator; if (taught.has(locator)) return; taught.add(locator);
      locator.inputValue = async function (options) { return await this.evaluate((element) => element.messageField?.value ?? null, undefined, options) ?? inputValue.call(this, options); };
    });
    return context;
  };
  return browser;
}
/** As a user does it: the cursor goes behind the label, then Backspace. The label leaves whole, with what it stood for. */
export async function removeLabel(page, label) {
  await label.evaluate((element) => { const field = element.closest('[aria-label="Message"]').messageField, { end } = field.chipsShown().find(({ dom }) => dom.contains(element)).range(); field.focus(); field.setSelectionRange(end, end); });
  await page.keyboard.press('Backspace');
}
/** The window of a picture's label. A click on words of the user's own would only put the cursor there. */
export const openPicture = (label) => label.locator('.picture-number').click();
/** There the picture goes, and its words stay as text. */
export async function removePicture(page, name) {
  await openPicture(page.locator('.picture-mark', { hasText: name }).first());
  await page.getByRole('dialog', { name: 'Picture description', exact: true }).getByRole('button', { name: 'Remove', exact: true }).click();
}
