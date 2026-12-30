/** Regression guard for the composer's native undo stack: plain typing, a picked-file reference (the
 * file-picker dialog disables the textarea while open, the gap this script was written to cover), a
 * too-large picked file's local path, a
 * quoted citation, a reply to a response, a question answer carried over when Stop cancels its question, and an unrelated
 * host-state snapshot (contextUsage) arriving mid-typing. */
import { removeLabel, removePicture } from "./messageBox.mjs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import type { Page } from "playwright-core";
import type { HostState } from "../src/host/hostState.js";
import { publishText, type FakeTransport } from "../src/host/testing/fakeTransport.js";
import * as Schema from "effect/Schema";
import { OrchestrationV2RuntimeRequest, OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";
import { RunId } from "@t3tools/contracts/baseSchemas";
import { v2Now } from "../vendor/client-runtime/src/state/orchestrationV2TestFixtures.ts";

export async function verifyComposerUndo(page: Page, host: HostState, client: FakeTransport, viewId: string, selectAssistantText: (page: Page, text: string) => Promise<unknown>, sideChat?: Page) {
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  const threadId = host.snapshot(viewId).activeThreadId;
  assert.ok(threadId, "verifyComposerUndo requires an active thread");
  const original = await message.inputValue();
  const expected = async (value: string) => { await page.waitForFunction(value => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value === value, value, { timeout: 10_000 }).catch(async () => assert.equal(await message.inputValue(), value)); };
  const focused = () => page.waitForFunction(() => document.activeElement === document.querySelector('[aria-label="Message"]'));
  const caretAt = (position: number) => page.waitForFunction(at => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.selectionStart === at, position);
  // Unlike `fill()`, setting `.value` loads another text without any undo history, giving each
  // scenario below a clean, predictable floor instead of reaching back into whatever an earlier scenario left behind.
  const reset = (value: string) => message.evaluate((element: HTMLTextAreaElement, value: string) => {
    element.value = value;
  }, value);

  // A suggested next prompt (T3 0.1.8) is an insertion path like any other: using one must cost
  // exactly one undo step, and must not reach back into the typing before it.
  await reset(""); await message.focus();
  await message.pressSequentially("typed before a suggestion");
  await expected("typed before a suggestion");
  client.promptSuggestionHandlers.get(threadId)?.({ runId: RunId.make("undo-suggestion-run"), text: "Add a regression test." });

  // The chip is offered only over an empty composer, so clear what was typed first.
  await reset(""); await message.focus();
  await page.getByRole("button", { name: "Use suggested prompt: Add a regression test." }).click();
  await expected("Add a regression test.");
  await focused();
  await message.press("Control+z");
  await expected("");
  await message.press("Control+y");
  await expected("Add a regression test.");
  client.promptSuggestionHandlers.get(threadId)?.(null);
  await page.waitForFunction(() => !document.querySelector(".prompt-suggestion"));

  // A send that fails must not cost the user their undo history. The composer is held read-only
  // while a send is in flight rather than disabled, because toggling `disabled` clears that stack.
  await reset(""); await message.focus();
  await message.pressSequentially("typed before a failed send");
  await expected("typed before a failed send");
  // Watch the attribute itself. Toggling `disabled` is what clears a textarea's native undo stack,
  // so a send must never set it — regression guard for the mechanism, not just the symptom.
  const watchDisabled = () => message.evaluate((element: HTMLTextAreaElement) => {
    (window as unknown as { __disabledSeen: boolean }).__disabledSeen = false;
    const observer = new MutationObserver(() => { if (element.disabled) (window as unknown as { __disabledSeen: boolean }).__disabledSeen = true; });
    observer.observe(element, { attributes: true, attributeFilter: ["contenteditable", "aria-disabled"] });
    (window as unknown as { __disabledObserver: MutationObserver }).__disabledObserver = observer;
  });
  const disabledSeen = () => page.evaluate(() => {
    const scope = window as unknown as { __disabledObserver?: MutationObserver; __disabledSeen?: boolean };
    scope.__disabledObserver?.disconnect(); return scope.__disabledSeen === true;
  });
  await watchDisabled();
  client.failNextDispatch = "fixture refused this dispatch";
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await page.waitForFunction(() => !(document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.readOnly);
  await expected("typed before a failed send");
  await message.focus();
  await message.press("Control+z");
  const afterFailedSend = await message.inputValue();
  assert.ok(afterFailedSend.length < "typed before a failed send".length && "typed before a failed send".startsWith(afterFailedSend),
    `a failed send must leave typing undoable, not ${JSON.stringify(afterFailedSend)}`);
  assert.equal(await disabledSeen(), false, "a failed send must not toggle the textarea's disabled attribute, which would clear its undo stack");

  // Send is clicked before a pasted picture has reached the text. It does so while the box is locked: a step of its own all the same.
  await reset(""); await message.focus();
  await message.pressSequentially("typed before a picture");
  client.failNextDispatch = "fixture refused this dispatch";
  await message.evaluate((field: HTMLTextAreaElement) => {
    const canvas = document.createElement("canvas"), data = new DataTransfer(); canvas.width = canvas.height = 8;
    data.items.add(new File([Uint8Array.from(atob(canvas.toDataURL().split(",")[1]!), c => c.charCodeAt(0))], "late.png", { type: "image/png" }));
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    document.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')!.click();
  });
  await page.waitForFunction(() => { const field = document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement; return /\[Image/.test(field.value) && !field.readOnly; });
  const withPicture = await message.inputValue(); assert.match(withPicture, /^typed before a picture ?\[Image/);
  await message.press("Control+z"); assert.equal((await message.inputValue()).trim(), "typed before a picture");
  await message.press("Control+z"); assert.ok((await message.inputValue()).length < "typed before a picture".length, "the typing before it still undoes");
  await message.press("Control+y"); await message.press("Control+y"); await expected(withPicture);
  await removePicture(page, "late.png"); await page.waitForFunction(() => !document.querySelector(".composer-attachment"));

  // The same guard across a send that succeeds and clears the draft.
  await reset(""); await message.focus();
  await message.pressSequentially("typed before a successful send");
  await expected("typed before a successful send");
  await watchDisabled();
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expected("");
  assert.equal(await disabledSeen(), false, "a successful send must not toggle the textarea's disabled attribute either");
  // A sent message must not come back on undo: the clear is deliberately not a native edit.
  await message.focus(); await message.press("Control+z");
  assert.equal(await message.inputValue(), "", "undo must not resurrect a message that was already sent");

  // The text of another computer comes in by itself: one step, below it the typing from before, and the cursor stays with whoever has it.
  const fromElsewhere = async (unsent: { step: "take" | "empty" | "offer"; revision: number }, draft: { text: string; contexts: never[] } | null, both?: string) => {
    await page.route("**/rpc*", async (route) => {
      const payload = route.request().postDataJSON() as { id: number; method: string };
      if (payload.method !== "takeUnsent") { await route.fallback(); return; }
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ id: payload.id, result: { id: `taken-${unsent.revision}`, draft } }) });
    });
    await page.evaluate((data) => window.postMessage({ event: "stateChanged", data }, "*"), { ...host.snapshot(viewId), unsent: { ...unsent, since: "2026-12-28T17:34:00.000Z" } } as never);
    if (both !== undefined) await page.getByRole("button", { name: "Use both", exact: true }).click();
    await expected(both ?? draft?.text ?? ""); await page.unroute("**/rpc*");
    await page.evaluate((data) => window.postMessage({ event: "stateChanged", data }, "*"), host.snapshot(viewId) as never);
  };
  await reset(""); await message.focus();
  await message.pressSequentially("typed here"); await expected("typed here");
  await fromElsewhere({ step: "take", revision: 1 }, { text: "typed here and there", contexts: [] }); await focused();
  await message.press("Control+z"); await expected("typed here");
  await message.press("Control+z"); assert.ok((await message.inputValue()).length < "typed here".length, "the typing before the other computer's text still undoes");
  await message.press("Control+y"); await expected("typed here"); await message.press("Control+Shift+z"); await expected("typed here and there");
  await message.press("End"); await message.pressSequentially("!"); await expected("typed here and there!");
  await message.press("Control+z"); await expected("typed here and there"); await message.press("Control+z"); await expected("typed here");
  await message.evaluate((field: HTMLElement) => field.blur());
  await fromElsewhere({ step: "take", revision: 2 }, { text: "from the other computer", contexts: [] });
  assert.equal(await message.evaluate((field) => document.activeElement === field), false, "a text that comes in by itself must not take the cursor");
  await message.focus(); await message.press("Control+z"); await expected("typed here"); await message.press("Control+y"); await expected("from the other computer");
  // Both texts: the other one comes below the one here, as one step between the typing before and after it.
  await reset(""); await message.focus(); await message.pressSequentially("Same start. Mine"); await expected("Same start. Mine");
  const both = "Same start. Mine\n\nTheirs"; await fromElsewhere({ step: "offer", revision: 2 }, { text: "Same start. Theirs", contexts: [] }, both); await focused();
  await message.press("Control+End"); await message.pressSequentially("!"); await expected(`${both}!`); await message.press("Control+z"); await expected(both);
  await message.press("Control+z"); await expected("Same start. Mine"); await message.press("Control+z"); assert.ok((await message.inputValue()).length < "Same start. Mine".length, "the typing before both texts were joined still undoes");
  await message.press("Control+y"); await expected("Same start. Mine"); await message.press("Control+y"); await expected(both);
  // Sent there: like a message sent here, it must not come back.
  await fromElsewhere({ step: "empty", revision: 3 }, null); await message.press("Control+z");
  assert.equal(await message.inputValue(), "", "undo must not resurrect a message that was sent on another computer");

  // Plain typed text, with no programmatic edit anywhere in its history, stays in the textarea's own undo stack.
  await reset(""); await message.focus();
  await message.pressSequentially("plain typed text");
  await expected("plain typed text");
  await message.press("Control+z");
  const afterPlainUndo = await message.inputValue();
  assert.ok(afterPlainUndo.length < "plain typed text".length && "plain typed text".startsWith(afterPlainUndo), `plain typing must stay undoable, not ${JSON.stringify(afterPlainUndo)}`);
  await message.press("Control+y");
  await expected("plain typed text");

  // An address pasted over marked words makes them its link, and a bare one goes in as it is: one step each way, with the typing before it.
  const pasteText = (pasted: string) => message.evaluate((field: HTMLTextAreaElement, pasted: string) => { const data = new DataTransfer(); data.setData("text/plain", pasted); field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); }, pasted);
  for (const [from, to, linked] of [[5, 14, "read [the notes](https://n.example) today"], [20, 20, "read the notes today https://n.example "]] as const) {
    const typed = to === 20 ? "read the notes today " : "read the notes today"; await reset(""); await message.focus(); await message.pressSequentially(typed); await expected(typed);
    await message.evaluate((field: HTMLTextAreaElement, [from, to]) => field.setSelectionRange(from!, to!), from === to ? [typed.length, typed.length] : [from, to]);
    await pasteText("https://n.example"); await expected(linked); await focused();
    for (const redo of ["Control+y", "Control+Shift+z"]) { await message.press("Control+z"); await expected(typed); await message.press(redo); await expected(linked); }
    await message.press("Control+z"); await expected(typed); await message.press("Control+z");
    const before = await message.inputValue(); assert.ok(before.length < typed.length && typed.startsWith(before), `the typing before the address still undoes, not ${JSON.stringify(before)}`);
  }

  // A file picked through the native dialog lands while the textarea is still disabled (`picking`), so its
  // reference must be replayed once the textarea re-enables rather than falling back to a plain draft write.
  await reset(""); await message.focus();
  await message.pressSequentially("Before attach.");
  await expected("Before attach.");
  await message.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(7, 7));
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const picked = { key: "picked-key-1", name: "picked.png", mimeType: "image/png", sizeBytes: 68, previewUrl: `data:image/png;base64,${png}`,
    attachment: { id: "attach-picked-1", type: "image", name: "picked.png", mimeType: "image/png", sizeBytes: 68 } };
  // The native file-picker dialog (`vscode.window.showOpenDialog`) is unavailable outside real VS Code; stub only
  // that one RPC and let every other request reach the real bridge, so the rest of the pick-files code path —
  // disabling the textarea while picking, then inserting and re-enabling it — runs for real.
  await page.route("**/rpc*", async (route) => {
    const payload = route.request().postDataJSON() as { id: number; method: string };
    if (payload.method !== "pickAttachments") { await route.fallback(); return; }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ id: payload.id, result: { attachments: [picked], errors: [] } }) });
  });
  await page.getByRole("button", { name: "Attach files", exact: true }).click();
  await page.getByRole("button", { name: /^Picture \d+: picked\.png$/ }).waitFor();
  await page.unroute("**/rpc*");
  const attached = await message.inputValue();
  assert.match(attached, /^Before \[Image \d+: picked\.png\]attach\.$/, attached);
  await focused(); await caretAt(attached.indexOf("]") + 1);
  // Undoing the text leaves the chip itself orphaned (it tracks `attachments`, not the textarea's undo stack),
  // same as an existing pasted image; removing it explicitly below is the user's own cleanup step, not implied by undo.
  await message.press("Control+z"); await expected("Before attach.");
  await message.press("Control+y"); await expected(attached);
  await message.press("Control+z"); await expected("Before attach.");
  await message.press("Control+z");
  const afterAttachUndo = await message.inputValue();
  assert.ok(afterAttachUndo.length < "Before attach.".length && "Before attach.".startsWith(afterAttachUndo), `undo must continue into the typing before a picked-file attach, not ${JSON.stringify(afterAttachUndo)}`);
  await message.press("Control+y"); await expected("Before attach.");
  await message.press("Control+y"); await expected(attached);
  await removePicture(page, "picked.png");
  await page.waitForFunction(() => !document.querySelector(".composer-attachment"));

  // In Full access a picked file over the upload limit comes back as its local path (T3 Code #49745); with an
  // ordinary attachment in the same batch, both land in one native edit, so one undo removes both.
  await reset(""); await message.focus();
  await message.pressSequentially("Read then attach.");
  await expected("Read then attach.");
  await message.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(4, 4));
  const pickRequests: unknown[] = [];
  await page.route("**/rpc*", async (route) => {
    const payload = route.request().postDataJSON() as { id: number; method: string; params?: unknown };
    if (payload.method !== "pickAttachments") { await route.fallback(); return; }
    pickRequests.push(payload.params);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ id: payload.id, result: { attachments: [{ ...picked, key: "picked-key-2" }], errors: [], paths: ["/tmp/big capture.iso"] } }) });
  });
  await page.getByRole("button", { name: "Attach files", exact: true }).click();
  await page.getByRole("button", { name: /^Picture \d+: picked\.png$/ }).waitFor();
  await page.unroute("**/rpc*");
  assert.equal(typeof (pickRequests[0] as { localPathFallback?: unknown } | undefined)?.localPathFallback, "boolean", "the picker says whether a too-large file may become its path");
  const withPath = await message.inputValue();
  assert.match(withPath, /^Read \[big capture\.iso\]\(\/tmp\/big%20capture\.iso\) \[Image \d+: picked\.png\]then attach\.$/, withPath);
  await focused();
  await message.press("Control+z"); await expected("Read then attach.");
  await message.press("Control+y"); await expected(withPath);
  await message.press("Control+z"); await expected("Read then attach.");
  await message.press("Control+z");
  const afterPathUndo = await message.inputValue();
  assert.ok(afterPathUndo.length < "Read then attach.".length && "Read then attach.".startsWith(afterPathUndo), `undo must continue into the typing before an inserted path, not ${JSON.stringify(afterPathUndo)}`);
  await message.press("Control+y"); await expected("Read then attach.");
  await message.press("Control+y"); await expected(withPath);
  await removePicture(page, "picked.png");
  await page.waitForFunction(() => !document.querySelector(".composer-attachment"));

  // The picked files are placed a frame after the reply. A composer replaced in between (a reconnect remounts it)
  // must not place the local path into the draft's next owner, which may be another machine; the upload still lands.
  await reset(""); await message.focus();
  await message.pressSequentially("Read then attach.");
  await expected("Read then attach.");
  await message.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(4, 4));
  type HeldFrames = { __heldFrames: FrameRequestCallback[]; __frame: typeof requestAnimationFrame };
  await page.evaluate(() => {
    const held = window as unknown as HeldFrames; held.__heldFrames = []; held.__frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => { held.__heldFrames.push(callback); return 0; };
  });
  await page.route("**/rpc*", async (route) => {
    const payload = route.request().postDataJSON() as { id: number; method: string };
    if (payload.method !== "pickAttachments") { await route.fallback(); return; }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ id: payload.id, result: { attachments: [{ ...picked, key: "picked-key-3" }], errors: [], paths: ["/tmp/big capture.iso"] } }) });
  });
  await page.getByRole("button", { name: "Attach files", exact: true }).click();
  await page.waitForFunction(() => !(document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.disabled
    && (window as unknown as HeldFrames).__heldFrames.length > 0);
  await page.unroute("**/rpc*");
  // The new composer takes the same text field over with its undo, so the box around it tells the two apart.
  const oldBox = await page.locator(".composer-box").elementHandle();
  await host.reconnect();
  await page.waitForFunction((previous) => { const box = document.querySelector('[aria-label="Message"]')?.closest(".composer-box"); return !!box && box !== previous; }, oldBox);
  await page.evaluate(() => {
    const held = window as unknown as HeldFrames; window.requestAnimationFrame = held.__frame;
    for (const callback of held.__heldFrames.splice(0)) held.__frame(callback);
  });
  await page.getByRole("button", { name: /^Picture \d+: picked\.png$/ }).waitFor();
  const replaced = await message.inputValue();
  assert.match(replaced, /^Read\[Image \d+: picked\.png\] then attach\.$/, `a replaced composer adds the upload but not the path: ${replaced}`);
  await page.getByRole("alert").filter({ hasText: "Files over the upload limit were not added" }).waitFor();
  await page.getByRole("button", { name: "Dismiss error", exact: true }).click();
  await removePicture(page, "picked.png");
  await page.waitForFunction(() => !document.querySelector(".composer-attachment"));

  // VS Code forwards native paste with execCommand('paste'). Model its nesting by
  // dispatching the clipboard event while another native edit is still on the stack.
  await reset(""); await message.focus();
  await message.pressSequentially("Before nested paste.");
  await message.evaluate((element: HTMLTextAreaElement, bytes: string) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], "nested-paste.png", { type: "image/png" }));
    window.addEventListener("input", () => element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true })), { once: true });
    document.execCommand("insertText", false, " ");
  }, png);
  await page.getByRole("button", { name: /^Picture \d+: nested-paste\.png$/ }).waitFor();
  await page.waitForFunction(() => !document.querySelector(".attachment-state")?.textContent?.includes("Uploading"));
  const nestedPaste = await message.inputValue();
  assert.match(nestedPaste, /^Before nested paste\. \[Image \d+: nested-paste\.png\]/);
  await message.press("Control+z"); await expected("Before nested paste. ");
  await message.press("Control+y"); await expected(nestedPaste);
  await message.press("Control+z"); await expected("Before nested paste. ");
  // The picture leaves with its label.
  await page.waitForFunction(() => !document.querySelector(".composer-attachment"));

  // T3 0.1.17: one key pasted while the agent asks for a secret fills that request's empty field
  // instead of the draft, even where the server cannot store pasted keys itself.
  const held = (host as unknown as { threads: Map<string, { projection: import("@t3tools/contracts/orchestrationV2").OrchestrationV2ThreadProjection; sequence: number }> }).threads.get(threadId)!;
  const { projection: beforeSecret, sequence: secretSequence } = held;
  const secretItem = Schema.decodeUnknownSync(OrchestrationV2TurnItem)({ id: "undo-secret", threadId, runId: null, nodeId: null, providerThreadId: null, providerTurnId: null, nativeItemRef: null, parentItemId: null,
    ordinal: 100_000, status: "completed", title: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now, type: "secret_request", label: "Verify token", reason: "Isolated verification", secretStatus: "pending" });
  client.threadHandlers.get(threadId)!({ kind: "snapshot", snapshotSequence: secretSequence, projection: { ...beforeSecret, turnItems: [...beforeSecret.turnItems, secretItem],
    visibleTurnItems: [...beforeSecret.visibleTurnItems, { item: secretItem, position: beforeSecret.visibleTurnItems.length, sourceItemId: secretItem.id, sourceThreadId: secretItem.threadId, visibility: "local" }] } });
  const secretField = page.getByRole("textbox", { name: "Verify token", exact: true });
  await secretField.waitFor();
  const fillKey = `sk-or-v1-${"fedcba9876543210".repeat(4)}`;
  await reset(""); await message.focus();
  await message.pressSequentially("Before a secret paste.");
  await message.evaluate((element: HTMLTextAreaElement, key: string) => {
    const transfer = new DataTransfer(); transfer.setData("text/plain", key);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
  }, fillKey);
  await page.waitForFunction((key) => (document.querySelector('input.secret-input') as HTMLInputElement | null)?.value === key, fillKey);
  assert.equal(await message.inputValue(), "Before a secret paste.", "a key that fills a secret request never enters the draft");
  assert.equal(await page.locator(".pasted-keys").count(), 0, "no chip when the key filled the request");
  client.threadHandlers.get(threadId)!({ kind: "snapshot", snapshotSequence: secretSequence, projection: beforeSecret });
  await secretField.waitFor({ state: "detached" });
  console.log("PASS: one key pasted during a secret request fills its empty field and leaves the draft alone.");

  // T3 0.1.17 pasted API keys: a detected key waits as a chip outside the draft and its undo history.
  // The rest of the paste, and later the secured key's file reference, are one native edit each.
  const storedKeys: string[] = [];
  Object.assign(client, { storePastedSecret: async (_threadId: string, value: string) => { storedKeys.push(value); return `/tmp/t3/secrets/files/${"0".repeat(32)}`; } });
  const configBeforeKeys = client.config;
  client.config = { ...client.config, pastedSecretFiles: true }; host.refreshAppearance();
  const apiKey = `sk-or-v1-${"0123456789abcdef".repeat(4)}`;
  await reset(""); await message.focus();
  await message.pressSequentially("Before a key.");
  // A synthetic paste has no default action, so it is retried until the server's support has arrived.
  await page.waitForFunction((key) => {
    const element = document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement;
    if (!document.querySelector(".pasted-keys")) {
      const transfer = new DataTransfer(); transfer.setData("text/plain", `\nNOTE=1\nOPENROUTER_API_KEY=${key}`);
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    }
    return !!document.querySelector(".pasted-keys");
  }, apiKey, { polling: 100 });
  await expected("Before a key.\nNOTE=1\n");
  await page.getByRole("button", { name: /^OPENROUTER_API_KEY/ }).waitFor();
  await message.press("Control+z"); await expected("Before a key.");
  await message.press("Control+y"); await expected("Before a key.\nNOTE=1\n");
  await page.getByRole("button", { name: "Secure key", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector(".pasted-keys"));
  const securedDraft = await message.inputValue();
  assert.equal(securedDraft, `Before a key.\nNOTE=1\nOPENROUTER_API_KEY (saved in \`/tmp/t3/secrets/files/${"0".repeat(32)}\`; read it inside commands and never print it) `);
  assert.deepEqual(storedKeys, [apiKey]); assert.ok(!securedDraft.includes(apiKey), "the key itself never enters the draft");
  await focused();
  await message.press("Control+z"); await expected("Before a key.\nNOTE=1\n");
  await message.press("Control+y"); await expected(securedDraft);
  // VS Code delivers paste through execCommand('paste'): the same split must still undo in one step when nested.
  await reset(""); await message.focus();
  await message.pressSequentially("Nested key.");
  await message.evaluate((element: HTMLTextAreaElement, key: string) => {
    const transfer = new DataTransfer(); transfer.setData("text/plain", `\nX=1\nOPENROUTER_API_KEY=${key}`);
    window.addEventListener("input", () => element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true })), { once: true });
    document.execCommand("insertText", false, " ");
  }, apiKey);
  await expected("Nested key. \nX=1\n");
  await page.getByRole("button", { name: /^OPENROUTER_API_KEY/ }).waitFor();
  await message.press("Control+z"); await expected("Nested key. ");
  await message.press("Control+y"); await expected("Nested key. \nX=1\n");
  await page.getByRole("button", { name: /^OPENROUTER_API_KEY/ }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector(".pasted-keys"));
  client.config = configBeforeKeys; host.refreshAppearance();
  console.log("PASS: a pasted API key stays out of the draft; the rest of the paste and its secured reference each undo in one step.");

  // A quoted citation stays a single undo step, same as the picked-file reference above.
  await reset(""); await message.focus();
  await message.pressSequentially("Before quote after.");
  await expected("Before quote after.");
  await message.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(7, 12));
  await selectAssistantText(page, "reply in first conversation");
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Quote", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const quoted = await message.inputValue();
  assert.ok(quoted.startsWith("Before ") && quoted.endsWith(" after."), quoted);
  await focused(); await caretAt(quoted.indexOf(")") + 1);
  await message.press("Control+z"); await expected("Before quote after.");
  await message.press("Control+z");
  const afterQuoteUndo = await message.inputValue();
  assert.ok(afterQuoteUndo.length < "Before quote after.".length && "Before quote after.".startsWith(afterQuoteUndo), `undo must continue into the typing before a quote, not ${JSON.stringify(afterQuoteUndo)}`);
  await message.press("Control+y"); await expected("Before quote after.");
  await message.press("Control+y"); await expected(quoted);
  // The same passage keeps the same citation number. Its final label must be part
  // of the insertion, rather than a second native edit during React's layout effects.
  await message.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(element.value.length, element.value.length));
  await selectAssistantText(page, "reply in first conversation");
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Quote", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const repeatedQuote = await message.inputValue();
  await focused();
  await message.press("Control+z"); await expected(quoted);
  await message.press("Control+y"); await expected(repeatedQuote);
  await message.press("Control+z"); await expected(quoted);
  // A distinct quote inserted before the first one renumbers that older token in
  // the same edit, and undo restores both the old text and its old number.
  await message.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(7, 7));
  await selectAssistantText(page, "reply in first");
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Quote", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const prependedQuote = await message.inputValue();
  assert.ok(prependedQuote.includes("❝2"), prependedQuote);
  await focused();
  await message.press("Control+z"); await expected(quoted);
  await message.press("Control+y"); await expected(prependedQuote);
  await message.press("Control+z"); await expected(quoted);
  await removeLabel(page, page.locator(".context-chip").first());
  await page.waitForFunction(() => !document.querySelector(".context-chip"));

  // A table from its button, one that is pasted, a row more and one less are one step each, and so is a quote that comes into a cell.
  const emptyTable = "|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n", sized = "Sizes: \n\n| a | b |\n| --- | --- |\n| c | d |\n";
  const oneStep = async (before: string, after: string) => { await focused(); await expected(after); for (const redo of ["Control+y", "Control+Shift+z"]) { await message.press("Control+z"); await expected(before); await message.press(redo); await expected(after); } };
  await reset(""); await message.focus(); await message.pressSequentially("Sizes:"); await page.getByRole("button", { name: "Table", exact: true }).click(); await oneStep("Sizes:", `Sizes:\n\n${emptyTable}`);
  await message.press("Control+z"); await message.press("Control+z"); await expected("Sizes"); await message.press("Control+y"); await message.pressSequentially(" ");
  await message.evaluate((element) => { const transfer = new DataTransfer(); transfer.setData("text/plain", "a\tb\nc\td\n"); element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true })); });
  await oneStep("Sizes: ", sized);
  await page.locator(".message-table td").last().click(); await page.locator(".message-table").getByRole("button", { name: "Add row", exact: true }).click(); await oneStep(sized, `${sized}|  |  |\n`); await message.press("Control+z"); await expected(sized);
  await page.locator(".message-table td").last().click({ button: "right" }); await page.evaluate(() => window.postMessage({ event: "changeTable", data: "removeRow" }, "*")); await oneStep(sized, sized.replace("| c | d |\n", "")); await message.press("Control+z"); await expected(sized);
  await message.evaluate((element: HTMLTextAreaElement) => { const at = element.value.indexOf("| d |") + 3; element.setSelectionRange(at, at); }); await selectAssistantText(page, "reply in first conversation"); await page.keyboard.press("Shift+F10"); await page.getByRole("menuitem", { name: "Quote", exact: true }).click();
  await page.getByRole("textbox", { name: "Comment on selected text" }).fill("see"); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.locator(".message-table .context-chip").waitFor(); const inCell = await message.inputValue(); assert.match(inCell, /\| c \| d\[❝1 see\]\([^)|]+\) \|\n$/); await oneStep(sized, inCell);
  // The words of its label are typed as one step, and undo goes on across the label's border.
  const said = page.locator(".message-table [data-label-words]"); await said.click(); await page.keyboard.press("End"); await page.keyboard.type(" it"); await page.waitForFunction(() => (document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement).value.includes("see it]")); const reworded = await message.inputValue();
  await page.keyboard.press("Control+z"); await expected(inCell); assert.equal(await said.textContent(), "see"); await page.keyboard.press("Control+y"); await expected(reworded); assert.equal(await said.textContent(), "see it"); await page.keyboard.press("Control+z"); await expected(inCell); await page.keyboard.press("Control+z"); await expected(sized);
  await page.keyboard.press("Control+y"); await expected(inCell); await page.keyboard.press("Control+y"); await expected(reworded);
  console.log("PASS: a table by its button or pasted, its rows, a quote in a cell and the words of its label are one undo step each.");
  await reset("");

  // Reply to a response (T3 0.1.10) is offered only by a server known to keep its record: hidden for an unknown
  // version and for 0.1.9, shown for a 0.1.10 preview. Inserting it is one native edit, like a quote.
  const replyButton = page.getByRole("button", { name: "Reply to this response", exact: true });
  const fixtureText = `Live **reply** in ${threadId} conversation\n\nInline \`value\`.\n\n\`\`\`ts\nconst value = 42;\n\`\`\``;
  const descriptor = (host as unknown as { server: { descriptor: { serverVersion?: string } } | null }).server?.descriptor;
  assert.ok(descriptor, "the fixture host must have a server descriptor");
  const fixtureVersion = descriptor.serverVersion;
  const fixtureEnvironment = (client.config as { environment?: unknown }).environment;
  const serveVersion = async (version: string | undefined, sequence: number) => {
    if (version === undefined) delete descriptor.serverVersion; else descriptor.serverVersion = version;
    // Reply follows the conversation's own machine (its server config), as a real server reports it, not the local descriptor.
    const config = client.config as { environment?: Record<string, unknown> };
    const { serverVersion: _previous, ...environment } = config.environment ?? { environmentId: (descriptor as { environmentId?: string }).environmentId ?? "audit", label: "Audit", capabilities: {} };
    config.environment = version === undefined ? environment : { ...environment, serverVersion: version };
    publishText(client, threadId, fixtureText, sequence);
    await page.waitForFunction(() => document.body.textContent?.includes("Live reply in"));
    await page.waitForTimeout(150);
  };
  await serveVersion(undefined, 80);
  assert.equal(await replyButton.count(), 0, "Reply must be hidden when the server version is unknown");
  await serveVersion("0.1.9", 81);
  assert.equal(await replyButton.count(), 0, "Reply must be hidden for a 0.1.9 server, which drops the reply's record");
  await serveVersion("0.1.10-nightly.20261112.1", 82);
  await replyButton.first().waitFor();
  const replyToken = /^\[Live reply in [^\]]*\]\(t3-context:\/\/v1\/response\/response_message\) /;
  // First reply, into an empty composer: one undo step empties it again.
  await reset(""); await message.focus();
  await replyButton.first().click();
  await page.waitForFunction(() => /^\[Live reply in /.test((document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value ?? ""));
  const firstReply = await message.inputValue();
  assert.match(firstReply, replyToken); assert.equal(firstReply.replace(replyToken, ""), "");
  assert.equal(await page.locator(".reply-chip").count(), 1, "a reply shows as a chip");
  await focused();
  await message.press("Control+z"); await expected("");
  await message.press("Control+y"); await expected(firstReply);
  // A reply after typing leads the message, undoes in one step and leaves the typing undoable.
  await reset(""); await message.focus();
  await message.pressSequentially("Before reply.");
  await expected("Before reply.");
  await replyButton.first().click();
  await page.waitForFunction(() => /^\[Live reply in /.test((document.querySelector('[aria-label="Message"]') as HTMLTextAreaElement)?.value ?? ""));
  const typedReply = await message.inputValue();
  assert.match(typedReply, replyToken); assert.equal(typedReply.replace(replyToken, ""), "Before reply.");
  await focused();
  // Replying again to the same response changes nothing, so it adds no undo step.
  await replyButton.first().click(); await focused();
  assert.equal(await message.inputValue(), typedReply);
  await message.press("Control+z"); await expected("Before reply.");
  await message.press("Control+z");
  const afterReplyUndo = await message.inputValue();
  assert.ok(afterReplyUndo.length < "Before reply.".length && "Before reply.".startsWith(afterReplyUndo), `undo must continue into the typing before a reply, not ${JSON.stringify(afterReplyUndo)}`);
  await message.press("Control+y"); await expected("Before reply.");
  await message.press("Control+y"); await expected(typedReply);
  await removeLabel(page, page.locator(".reply-chip"));
  await page.waitForFunction(() => !document.querySelector(".context-chip"));
  // The label alone goes, as in T3 Code; the space behind it is text.
  await expected(" Before reply.");
  // Cancelling the reply is one edit too: one undo brings the chip back, one redo cancels it again.
  await message.focus();
  await message.press("Control+z"); await expected(typedReply); await page.locator(".reply-chip").waitFor();
  await message.press("Control+y"); await expected(" Before reply."); await page.locator(".reply-chip").waitFor({ state: "hidden" });
  await serveVersion(fixtureVersion, 83);
  const restoredConfig = client.config as { environment?: unknown };
  if (fixtureEnvironment === undefined) delete restoredConfig.environment; else restoredConfig.environment = fixtureEnvironment;
  await page.waitForFunction(() => !document.querySelector(".reply-button"));

  // A question that closes without an answer (Stop cancels it, or the provider times it out) returns its typed
  // text to the composer. That insertion is one native edit, so it undoes in one step, leaves the typing before it
  // undoable, hands focus back, and is not repeated by later snapshots that still list the closed question.
  const question = Schema.decodeUnknownSync(OrchestrationV2TurnItem)({ id: "undo-question", threadId, type: "user_input_request", requestId: "undo-question-request",
    questions: [{ id: "q", header: "Carry", question: "Which database?", options: [] }], runId: null, nodeId: null, providerThreadId: null, providerTurnId: null,
    nativeItemRef: null, parentItemId: null, ordinal: 0, status: "pending", title: null, startedAt: v2Now, completedAt: null, updatedAt: v2Now });
  let questionSequence = 90;
  const publishQuestion = (status: "pending" | "cancelled" | "expired") => publishText(client, threadId, "unused", ++questionSequence, {}, {
    turnItems: [question], visibleTurnItems: [{ item: question, position: 0, sourceItemId: question.id, sourceThreadId: question.threadId, visibility: "local" }],
    runtimeRequests: [Schema.decodeUnknownSync(OrchestrationV2RuntimeRequest)({ id: "undo-question-request", nodeId: "node", providerTurnId: null, nativeRequestRef: null, kind: "user_input", status,
      responseCapability: { type: "live", providerSessionId: "session" }, createdAt: v2Now, resolvedAt: status === "pending" ? null : v2Now })] } as never);
  const answerField = page.getByRole("textbox", { name: "Answer: Carry", exact: true });
  const typeAnswer = async (text: string) => { publishQuestion("pending"); await page.locator(".question-card").waitFor();
    // Over a draft a question waits as a closed row until the user opens it.
    const row = page.locator(".question-card.collapsed .request-heading"); if (await row.count()) await row.click();
    await answerField.waitFor(); await answerField.pressSequentially(text); };
  const closed = async (status: "cancelled" | "expired") => { publishQuestion(status); await page.waitForFunction(() => !document.querySelector(".question-card")); };
  await reset(""); await message.focus();
  await message.pressSequentially("Before stop.");
  await expected("Before stop.");
  await typeAnswer("use staging");
  await closed("cancelled");
  await expected("Before stop.\n\nuse staging");
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('[aria-label="Message"]')), false, "the carried answer must not keep the focus it borrowed");
  await message.focus();
  await message.press("Control+z"); await expected("Before stop.");
  await message.press("Control+z");
  const afterCarryUndo = await message.inputValue();
  assert.ok(afterCarryUndo.length < "Before stop.".length && "Before stop.".startsWith(afterCarryUndo), `undo must continue into the typing before a carried answer, not ${JSON.stringify(afterCarryUndo)}`);
  await message.press("Control+y"); await expected("Before stop.");
  await message.press("Control+y"); await expected("Before stop.\n\nuse staging");
  // The same closed question stays in later snapshots; it must not be carried a second time.
  publishQuestion("cancelled"); publishQuestion("expired");
  await page.waitForTimeout(150);
  assert.equal(await message.inputValue(), "Before stop.\n\nuse staging", "a closed question must be carried only once");
  // Into an empty composer, from a provider timeout: one undo step empties it again.
  await reset("");
  await typeAnswer("second answer");
  await closed("expired");
  await expected("second answer");
  await message.focus();
  await message.press("Control+z"); await expected("");
  await message.press("Control+y"); await expected("second answer");

  // An unrelated host-state snapshot (a live turn's token usage, surfaced as the composer's context meter) must
  // not disturb the undo stack of text the user is typing at the same time.
  await reset(""); await message.focus();
  await message.pressSequentially("typed before a snapshot arrives");
  await expected("typed before a snapshot arrives");
  const now = () => new Date().toISOString();
  publishText(client, threadId, "First streamed chunk.", 101, {}, { providerTurns: [{ id: "undo-turn", providerThreadId: "pt", nodeId: "node", runAttemptId: null, nativeTurnRef: null, ordinal: 1, status: "running", startedAt: null, completedAt: null, tokenUsage: { usedTokens: 1_000, maxTokens: 200_000, updatedAt: now() } }] } as never);
  await page.waitForFunction(() => !!document.querySelector(".context-meter"));
  await message.pressSequentially(" more");
  await expected("typed before a snapshot arrives more");
  publishText(client, threadId, "Second streamed chunk.", 102, {}, { providerTurns: [{ id: "undo-turn", providerThreadId: "pt", nodeId: "node", runAttemptId: null, nativeTurnRef: null, ordinal: 1, status: "completed", startedAt: null, completedAt: null, tokenUsage: { usedTokens: 5_000, maxTokens: 200_000, updatedAt: now() } }] } as never);
  await page.waitForFunction(() => document.querySelector(".context-meter-percent")?.textContent === "3%");
  await message.press("Control+z");
  const afterSnapshotUndo = await message.inputValue();
  assert.ok(afterSnapshotUndo.length < "typed before a snapshot arrives more".length && "typed before a snapshot arrives more".startsWith(afterSnapshotUndo), `a host-state snapshot mid-typing must not discard undo history, not ${JSON.stringify(afterSnapshotUndo)}`);
  // Restore the fixture thread's transcript and draft to what the rest of the suite expects.
  publishText(client, threadId, `Live **reply** in ${threadId} conversation\n\nInline \`value\`.\n\n\`\`\`ts\nconst value = 42;\n\`\`\``, 103);
  // "Live reply in" is already on screen, so wait for the streamed chunks to go: a late snapshot would otherwise re-render later checks mid-step.
  await page.waitForFunction(() => document.body.textContent?.includes("Live reply in") && !document.body.textContent.includes("streamed chunk"));
  if (sideChat) {
    const verifySideInsertion = async (before: string, insert: () => Promise<void>) => {
      await reset(""); await message.focus(); await message.pressSequentially(before);
      await expected(before);
      await insert();
      const remove = page.locator('.context-chip[title^="Side chat: "]');
      await remove.waitFor(); await focused();
      const inserted = await message.inputValue();
      assert.match(inserted, /t3-context:\/\/v1\/thread\//);
      await message.press("Control+z"); await expected(before); await remove.waitFor({ state: "hidden" });
      await message.press("Control+y"); await expected(inserted); await remove.waitFor();
      await message.press("Control+z"); await expected(before);
      await message.press("Control+z");
      assert.ok((await message.inputValue()).length < before.length, "Earlier typing remains undoable");
      await message.press("Control+y"); await expected(before);
      await message.press("Control+Shift+z"); await expected(inserted);
      // Removing the chip is one edit: one undo restores it, one redo removes it again.
      await removeLabel(page, remove);
      await remove.waitFor({ state: "hidden" });
      const removed = await message.inputValue();
      assert.ok(!/t3-context:\/\/v1\/thread\//.test(removed), "removing the chip removes its reference");
      await message.focus();
      await message.press("Control+z"); await expected(inserted); await remove.waitFor();
      await message.press("Control+y"); await expected(removed); await remove.waitFor({ state: "hidden" });
    };
    await verifySideInsertion("Before side chat.", async () => {
      await sideChat.getByRole("button", { name: "Add to main chat" }).click();
    });
    await verifySideInsertion("Before @side", async () => {
      await page.getByRole("option", { name: /^Side chat Side chat/ }).click();
    });
    console.log("PASS: Add to main chat and @ side-chat mentions each undo and redo in one native textarea edit.");
  }
  await reset(original);
  console.log("PASS: native undo for typing, picked files, a too-large picked file's local path, nested native paste, first/repeated quotes, a first reply and a reply after typing, a carried question answer, a mid-typing host snapshot, a text of another computer, a suggested prompt and a failed send.");
}


// The standalone command uses the deterministic host and browser shared by verify-views.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.argv.push("--composer-undo-only");
  void import("./verify-views.js");
}
