/** Copy, cut and paste of picture labels in and between two tabs, and Copy image, with the real clipboard of a headless Chromium. */
import { removePicture } from "./messageBox.mjs";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import type { FakeTransport } from "../src/host/testing/fakeTransport.js";

export async function verifyComposerClipboard(page: Page, other: Page, client: FakeTransport) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const message = (target: Page) => target.getByRole("textbox", { name: "Message", exact: true });
  const settled = (target: Page, count: number) => target.waitForFunction((expected) => document.querySelectorAll(".composer-attachment").length === expected && ![...document.querySelectorAll(".attachment-state")].some((state) => state.textContent === "Uploading…"), count);
  const select = (target: Page, start: number, end: number) => message(target).evaluate((element: HTMLTextAreaElement, [from, to]) => { element.focus(); element.setSelectionRange(from!, to!); }, [start, end]);
  const clipboard = async (target: Page): Promise<Record<string, string>> => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await target.evaluate(async () => {
          const out: Record<string, string> = {};
          for (const item of await navigator.clipboard.read()) for (const type of item.types) { const blob = await item.getType(type); out[type] = type.startsWith("image/") ? `${blob.size}` : await blob.text(); }
          return out;
        });
      } catch (cause) { if (attempt > 20 || !String(cause).includes("Clipboard data has changed")) throw cause; await target.waitForTimeout(100); }
    }
  };
  const baseline = client.uploads.length, drafts = [await message(page).inputValue(), await message(other).inputValue()];

  // One image between words, pasted the way a browser hands over a screenshot.
  await message(page).fill("Look  here."); await message(page).focus(); await select(page, 5, 5);
  // A decodable bitmap: Chromium refuses to put an undecodable PNG on the clipboard.
  await message(page).evaluate(async (element) => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 8; const context = canvas.getContext("2d")!; context.fillStyle = "#c33"; context.fillRect(0, 0, 8, 8);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!), "image/png"));
    const transfer = new DataTransfer(); transfer.items.add(new File([blob], "shot.png", { type: "image/png" }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
  });
  await settled(page, 1);
  const source = await message(page).inputValue(); assert.match(source, /^Look \[Image \d+: shot\.png\] here\.$/);
  const at = source.indexOf("["), end = source.indexOf("]") + 1, label = source.slice(at, end);
  const shows = (target: Page, text: string) => target.waitForFunction((wanted) => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement).value === wanted, text, { timeout: 5000 });
  const colored = (target: Page, count: number) => target.waitForFunction((wanted) => document.querySelectorAll(".picture-mark").length === wanted, count, { timeout: 5000 });

  // A label is copied as its characters and nothing else.
  await select(page, at, end); await page.keyboard.press("Control+c");
  assert.deepEqual(await clipboard(page), { "text/plain": label });
  // Another chat has no such picture, so there it is text.
  await other.bringToFront(); await message(other).fill("Start | end"); await select(other, 6, 6); await other.keyboard.press("Control+v");
  await shows(other, `Start ${label}| end`); await settled(other, 0); await colored(other, 0);
  // The picture leaves with its label. Cut and pasted back in its own chat it is the same one again, each a step of the field's own undo.
  await page.bringToFront(); await select(page, at, end); await page.keyboard.press("Control+x"); await shows(page, "Look  here."); await settled(page, 0);
  await page.keyboard.press("Control+v"); await shows(page, source); await colored(page, 1); await settled(page, 1); assert.equal(client.uploads.length, baseline + 1);
  await page.keyboard.press("Control+z"); await shows(page, "Look  here."); await page.keyboard.press("Control+z"); await shows(page, source); await colored(page, 1);
  // The picture itself is copied in its preview, from where it can be pasted anywhere, also into another chat.
  await page.getByRole("button", { name: /^Picture \d+: shot\.png$/ }).click(); await page.getByRole("button", { name: "Preview image", exact: true }).click(); await page.getByRole("toolbar", { name: "Image tools" }).getByRole("button", { name: "Copy image", exact: true }).click();
  let image = await clipboard(page); for (let attempt = 0; attempt < 30 && !image["image/png"]; attempt++) { await page.waitForTimeout(100); image = await clipboard(page); }
  assert.deepEqual(Object.keys(image), ["image/png"]); assert.ok(Number(image["image/png"]) > 0); await page.getByRole("button", { name: "Close preview", exact: true }).click();
  await other.bringToFront(); await message(other).fill("here "); await message(other).press("Control+End"); await other.keyboard.press("Control+v"); await settled(other, 1); await shows(other, "here [Image 1]"); assert.equal(client.uploads.length, baseline + 2);
  await removePicture(other, "Picture"); await settled(other, 0); await page.bringToFront();

  // Plain text from outside still pastes natively, and so does a pasted file.
  await message(page).fill(""); await message(page).focus();
  // The copy above writes a PNG asynchronously; under load that write can land after this one, so keep writing
  // until the clipboard holds only this plain text.
  await page.waitForFunction(async () => {
    await navigator.clipboard.writeText("from **elsewhere**\nline two"); await new Promise((resolve) => setTimeout(resolve, 150));
    const items = await navigator.clipboard.read();
    return items.length === 1 && items[0]!.types.length === 1 && items[0]!.types[0] === "text/plain";
  }, undefined, { polling: 300, timeout: 10_000 });
  await page.keyboard.press("Control+v");
  assert.equal(await message(page).inputValue(), "from **elsewhere**\nline two");
  // The picture went with the text that was replaced.
  await settled(page, 0);
  await message(page).fill(drafts[0]!); await message(other).fill(drafts[1]!);
  console.log("PASS: a copied label is its characters and nothing else, text in another chat and the same picture again in its own, with one undo step each; Copy image in the preview copies the picture; plain text pastes natively.");
}
