import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { ComposerDraftStore } from "./composerDraftStore.js";
import { viewsHarness } from "./testing/fakeTransport.js";

test("Closing and restarting recovers text, cursor and attachment bytes; concurrent tabs stay independent", async t => {
  const directory = mkdtempSync(join(tmpdir(), "t3-draft-regression-"));
  const first = await viewsHarness({ draftStore: new ComposerDraftStore(directory) });
  first.host.registerView("a"); await first.host.selectThread("first", "a");
  await first.host.restoreComposerDraft("first", "a");
  first.host.saveComposerDraft("first", { text: "Keep this unsent", contexts: [] }, { start: 3, end: 7 }, "a");
  const image = await first.host.uploadAttachment("image.png", "image/png", new Uint8Array([1, 2, 3]), "a", "first");
  first.host.saveComposerDraft("first", { text: "Keep this unsent", contexts: [], attachments: [image] }, { start: 3, end: 7 }, "a");
  first.host.registerView("b"); await first.host.selectThread("first", "b");
  assert.equal((await first.host.restoreComposerDraft("first", "b")).draft.text, "");
  first.host.saveComposerDraft("first", { text: "Independent draft", contexts: [] }, undefined, "b");
  await first.host.removeView("a"); assert.deepEqual(first.client.deletedAttachments, []);
  first.host.registerView("reopened"); await first.host.selectThread("first", "reopened");
  assert.equal((await first.host.restoreComposerDraft("first", "reopened")).draft.text, "Keep this unsent");
  await first.host.removeView("reopened");
  await first.host.dispose();
  const second = await viewsHarness({ draftStore: new ComposerDraftStore(directory) }); t.after(async () => { await second.host.dispose(); rmSync(directory, { recursive: true, force: true }); });
  second.host.registerView("after-restart"); await second.host.selectThread("first", "after-restart");
  const recovered = await second.host.restoreComposerDraft("first", "after-restart");
  assert.equal(recovered.draft.text, "Keep this unsent"); assert.deepEqual(recovered.selection, { start: 3, end: 7 });
  assert.equal(recovered.draft.attachments?.[0]?.previewUrl, image.previewUrl);
  assert.equal(second.client.uploads.length, 1, "Recover local bytes into a fresh server upload after restart");
  await second.host.sendDraft(recovered.draft.text, "first", "after-restart", "auto", [recovered.draft.attachments![0]!.attachment!.id]);
  assert.equal((await second.host.restoreComposerDraft("first", "after-restart")).draft.text, "");
  second.host.registerView("other"); await second.host.selectThread("first", "other");
  assert.equal((await second.host.restoreComposerDraft("first", "other")).draft.text, "Independent draft", "Sending one draft must not clear another");
});

test("Failed sends retain drafts and reject borrowed attachment metadata", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  await host.restoreComposerDraft("first");
  host.saveComposerDraft("first", { text: "Retry me", contexts: [] }, undefined);
  const image = await host.uploadAttachment("image.png", "image/png", new Uint8Array([1]));
  host.registerView("other"); await host.selectThread("second", "other");
  assert.throws(() => host.saveComposerDraft("second", { text: "borrowed", contexts: [], attachments: [image] }, undefined, "other"), /another chat/);
  client.dispatch = async () => { throw new Error("dispatch rejected"); };
  await assert.rejects(host.sendDraft("Retry me", "first"), /dispatch rejected/);
  assert.equal((await host.restoreComposerDraft("first")).draft.text, "Retry me");
  assert.equal(host.snapshot().acknowledgedWorking, undefined);
});

test("A host-owned upload finishes into a saved draft after its tab closes", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("uploading"); await host.selectThread("first", "uploading");
  await host.restoreComposerDraft("first", "uploading");
  let finish!: () => void, started!: () => void;
  const blocked = new Promise<void>(resolve => { finish = resolve; }), began = new Promise<void>(resolve => { started = resolve; });
  const upload = client.uploadAttachment.bind(client);
  client.uploadAttachment = async input => { started(); await blocked; return upload(input); };
  const request = host.uploadAttachment("notes.txt", "text/plain", new Uint8Array([1, 2]), "uploading", "first");
  await began; await host.removeView("uploading"); finish(); await request;
  host.registerView("recover"); await host.selectThread("first", "recover");
  const recovered = await host.restoreComposerDraft("first", "recover");
  assert.equal(recovered.draft.attachments?.[0]?.name, "notes.txt");
  assert.ok(recovered.draft.attachments?.[0]?.attachment);
  assert.deepEqual(client.deletedAttachments, []);
});

test("A rejected first send keeps the unsaved composer, cursor and image editable", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("new-tab");
  await host.restoreComposerDraft("new", "new-tab");
  const image = await host.uploadAttachment("draft.png", "image/png", new Uint8Array([1, 2]), "new-tab");
  host.saveComposerDraft("new", { text: "Retry this draft", contexts: [], attachments: [image] }, { start: 6, end: 10 }, "new-tab");
  const dispatch = client.dispatch.bind(client);
  client.dispatch = async raw => { if ((raw as { type: string }).type === "message.dispatch") throw new Error("dispatch rejected"); await dispatch(raw); };
  await assert.rejects(host.sendDraft("Retry this draft", undefined, "new-tab", "auto", [image.attachment!.id]), /dispatch rejected/);
  assert.equal(host.snapshot("new-tab").activeThreadId, undefined);
  const saved = await host.restoreComposerDraft("new", "new-tab");
  assert.equal(saved.draft.text, "Retry this draft"); assert.equal(saved.draft.attachments?.[0]?.attachment?.id, image.attachment!.id);
  assert.deepEqual(saved.selection, { start: 6, end: 10 });
  assert.deepEqual(client.deletedAttachments, []);
  client.dispatch = dispatch;
  await host.sendDraft(saved.draft.text, undefined, "new-tab", "auto", [image.attachment!.id]);
  assert.ok(host.snapshot("new-tab").activeThreadId);
  assert.equal((await host.restoreComposerDraft("new", "new-tab")).draft.text, "");
});

test("An upload holds its cross-window lease after close and releases it on completion", t => {
  const directory = mkdtempSync(join(tmpdir(), "t3-draft-lease-"));
  const first = new ComposerDraftStore(directory), second = new ComposerDraftStore(directory);
  t.after(() => { first.dispose(); second.dispose(); rmSync(directory, { recursive: true, force: true }); });
  const record = first.claim("scope", "thread", "closed"); first.save(record, { text: "upload pending", contexts: [] });
  const releaseUpload = first.retain(record); first.release("closed");
  assert.notEqual(second.claim("scope", "thread", "other-window").id, record.id);
  first.save(record, { text: "upload finished", contexts: [] }); first.flush(); releaseUpload();
  assert.equal(second.claim("scope", "thread", "reopened").draft.text, "upload finished");
});

test("Recovery cannot resurrect a removed upload or lose newly added slots", async t => {
  const store = new ComposerDraftStore(); const { host, client } = await viewsHarness({ draftStore: store }); t.after(() => host.dispose());
  await host.restoreComposerDraft("first");
  // Use a new owner to seed a recovered pending slot, as after a process restart.
  const recovered = store.claim("/tmp/fake-t3-test:audit", "first", "sidebar");
  store.save(recovered, { text: "keep editing", contexts: [], attachments: [{ key: "old", name: "old.txt", mimeType: "text/plain", sizeBytes: 1, pending: true }] });
  store.keepFile(recovered, "old", new Uint8Array([1]));
  let finish!: () => void, began!: () => void;
  const blocked = new Promise<void>(resolve => { finish = resolve; }), started = new Promise<void>(resolve => { began = resolve; });
  const upload = client.uploadAttachment.bind(client); client.uploadAttachment = async input => { began(); await blocked; return upload(input); };
  const restoring = host.restoreComposerDraft("first"); await started;
  host.saveComposerDraft("first", { text: "new typing", contexts: [], attachments: [{ key: "new", name: "new.txt", mimeType: "text/plain", sizeBytes: 2, pending: true }] }, undefined);
  finish(); const result = await restoring;
  assert.equal(result.draft.text, "new typing"); assert.deepEqual(result.draft.attachments?.map(file => file.key), ["new"]);
  assert.deepEqual(client.deletedAttachments, ["pending-1"]);
});

test("Offline edits and cursor changes survive closing before reconnection", async t => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose());
  host.registerView("offline"); await host.selectThread("first", "offline"); await host.restoreComposerDraft("first", "offline");
  const image = await host.uploadAttachment("draft.png", "image/png", new Uint8Array([1]), "offline", "first");
  host.saveComposerDraft("first", { text: "Before outage", contexts: [], attachments: [image] }, undefined, "offline");
  client.connected = false;
  host.saveComposerDraft("first", { text: "Latest text during outage", contexts: [], attachments: [image] }, { start: 2, end: 12 }, "offline");
  await host.removeView("offline");
  client.connected = true;
  host.registerView("recovered"); await host.selectThread("first", "recovered");
  const saved = await host.restoreComposerDraft("first", "recovered");
  assert.equal(saved.draft.text, "Latest text during outage"); assert.deepEqual(saved.selection, { start: 2, end: 12 });
  assert.equal(saved.draft.attachments?.[0]?.attachment?.id, image.attachment!.id);
  assert.deepEqual(client.deletedAttachments, []);
});

test("A chat's unsent file is not uploaded to another machine that has a copy of the chat", async (t) => {
  const { host, client } = await viewsHarness(); t.after(() => host.dispose()); let machine = "far"; const targets: Array<string | undefined> = [], upload = client.uploadAttachment.bind(client);
  client.threadEnvironment = () => ({ environmentId: machine, label: machine }); client.remoteStatuses = () => [{ environmentId: "far", state: "connected" }, { environmentId: "copy", state: "connected" }] as never; client.uploadAttachment = (input, _bytes?: Uint8Array, target?: string) => { targets.push(target); return upload(input); };
  host.registerView("one"); await host.selectThread("first", "one"); await host.restoreComposerDraft("first", "one");
  const { attachment } = await host.uploadAttachment("plan.txt", "text/plain", new Uint8Array([120]), "one", "first", "key"), file = { key: "key", name: "plan.txt", mimeType: "text/plain", sizeBytes: 1 };
  host.saveComposerDraft("first", { text: "Look", contexts: [], attachments: [{ ...file, attachment: attachment! }] }, undefined, "one"); await host.removeView("one");
  machine = "copy"; host.registerView("two"); await host.selectThread("first", "two"); const { draft } = await host.restoreComposerDraft("first", "two");
  assert.deepEqual([draft.text, draft.attachments?.map(({ attachment, error }) => [attachment, error]), targets], ["Look", [[undefined, "This file was added on another machine. Attach it again to send it here."]], ["far"]]);
  host.saveComposerDraft("first", draft, undefined, "two"); await host.removeView("two");
  machine = "far"; host.registerView("three"); await host.selectThread("first", "three"); await host.restoreComposerDraft("first", "three"); assert.deepEqual(targets, ["far", "far"], "back on its own machine it goes on");
});

test("A picture keeps its number and words when its upload finishes after the chat closed, or a save names it as still pending", async t => {
  const store = new ComposerDraftStore(); const { host } = await viewsHarness({ draftStore: store }); t.after(() => host.dispose());
  await host.restoreComposerDraft("first");
  const recovered = store.claim("/tmp/fake-t3-test:audit", "first", "sidebar"), slot = { key: "shot", contextId: "image_3_a", number: 3, words: ["shot.png"], name: "shot.png", mimeType: "image/png", sizeBytes: 1, pending: true };
  store.save(recovered, { text: "[Image 3: shot.png]", contexts: [], attachments: [slot] }); store.keepFile(recovered, "shot", new Uint8Array([1]));
  const file = (await host.restoreComposerDraft("first")).draft.attachments![0]!;
  assert.ok(file.attachment); assert.deepEqual([file.contextId, file.number, file.words], ["image_3_a", 3, ["shot.png"]]);
  host.saveComposerDraft("first", { text: "[Image 3: button]", contexts: [], attachments: [{ ...slot, words: ["shot.png", "button"] }] }, undefined);
  const later = (await host.restoreComposerDraft("first")).draft.attachments![0]!;
  assert.ok(later.attachment); assert.deepEqual([later.number, later.words], [3, ["shot.png", "button"]]);
});

test("A sent draft leaves what came meanwhile: for the next message, for this one when it was not sent, and in the new chat when its tab is gone", async t => {
  const directory = mkdtempSync(join(tmpdir(), "t3-draft-send-")), { host, client } = await viewsHarness({ draftStore: new ComposerDraftStore(directory) });
  t.after(async () => { await host.dispose(); rmSync(directory, { recursive: true, force: true }); });
  const dispatch = client.dispatch.bind(client), text = (value: string) => ({ text: value, contexts: [] }), open = async (view: string, thread?: string) => { host.registerView(view); if (thread) await host.selectThread(thread, view); return (await host.restoreComposerDraft(thread ?? "new", view)).draft.text; };
  /** Something happens while the message is on its way. */
  const during = (act: () => unknown, fail = false) => { client.dispatch = async raw => { if ((raw as { type: string }).type === "message.dispatch") { await act(); if (fail) throw new Error("refused"); } await dispatch(raw); }; };
  for (const [fail, left, reopened] of [[false, "later", "later"], [true, "now", "now\n\nlater"]] as const) for (const closes of [false, true]) {
    const view = `tab-${fail}-${closes}`; await open(view, "first"); host.saveComposerDraft("first", text("now"), undefined, view);
    during(async () => { host.saveComposerDraft("first", text("now"), undefined, view, text("later")); if (closes) void host.removeView(view); }, fail);
    const sending = host.sendDraft("now", "first", view); if (fail) await assert.rejects(sending, /refused/); else await sending;
    if (!closes) { assert.equal(host["composerDrafts"].owned(host["draftScope"](), "first", view)!.draft.text, left); await host.removeView(view); }
    const again = `again-${view}`; assert.equal(await open(again, "first"), reopened, `${view}: nothing is lost`);
    host.saveComposerDraft("first", text(""), undefined, again); await host.removeView(again);
  }
  // A second tab that opens meanwhile does not get the message that goes out.
  await open("one", "first"); host.saveComposerDraft("first", text("now"), undefined, "one"); let other = ""; during(async () => { void host.removeView("one"); host.registerView("two"); host["views"].get("two")!.activeThreadId = "first"; other = (await host.restoreComposerDraft("first", "two")).draft.text; });
  await host.sendDraft("now", "first", "one"); assert.equal(other, ""); await host.removeView("two");
  // The first message: with its tab still there the window moves what waits, and without it the host does.
  await open("new-tab"); host.saveComposerDraft("new", text("begin"), undefined, "new-tab"); during(() => {}); await host.sendDraft("begin", undefined, "new-tab"); assert.equal(host.snapshot("new-tab").startedThreadId, host.snapshot("new-tab").activeThreadId);
  await open("gone"); host.saveComposerDraft("new", text("begin"), undefined, "gone"); let began = ""; during(async () => { host.saveComposerDraft("new", text("begin"), undefined, "gone", text("later")); void host.removeView("gone"); });
  await host.sendDraft("begin", undefined, "gone").catch(() => undefined); began = (client.commands.findLast(({ type }) => type === "message.dispatch") as unknown as { threadId: string }).threadId; assert.equal(await open("back", began), "later");
  // A view that opens beside it did not begin that chat.
  host.registerView("beside", "new-tab"); assert.deepEqual([host.snapshot("beside").activeThreadId, host.snapshot("beside").startedThreadId], [host.snapshot("new-tab").activeThreadId, undefined]); await host.removeView("beside");
  // Nothing was sent, as the chat takes no message any more: with the tab closed what waits is found again, also by a window that opens after a crash.
  await open("waits", "second"); host.saveComposerDraft("second", text(""), undefined, "waits", text("later")); assert.equal(host.hasUnsentDraft("second"), true); host["composerDrafts"].flush();
  assert.equal(new ComposerDraftStore(directory).hasContent(host["draftScope"](), "second"), true); await host.removeView("waits"); assert.equal(await open("found", "second"), "later"); host.saveComposerDraft("second", text(""), undefined, "found"); await host.removeView("found");
  // Delivered, but the window has not heard of it: its next save still has the message and its picture. Only what waits is kept, and no file.
  const complete = host["completeSentDraft"].bind(host);
  for (const thread of [undefined, "first"]) for (const closes of [true, false]) {
    const view = `delivered-${thread}-${closes}`, key = thread ?? "new"; await open(view, thread); const picture = await host.uploadAttachment("sent.png", "image/png", new Uint8Array([1, 2]), view, thread), now = { ...text("now"), attachments: [picture] };
    host.saveComposerDraft(key, now, undefined, view); during(() => {});
    host["completeSentDraft"] = async (...args) => { await complete(...args); host.saveComposerDraft(key, now, undefined, view, text("later")); if (closes) void host.removeView(view); };
    await host.sendDraft("now", thread, view, "auto", [picture.attachment!.id]); host["completeSentDraft"] = complete;
    if (!closes) { const { draft, next } = host["composerDrafts"].owned(host["draftScope"](), key, view)!; assert.deepEqual([draft.text, draft.attachments, next], ["later", undefined, undefined]); host.saveComposerDraft(key, text(""), undefined, view, text("later")); await host.removeView(view); }
    const sentTo = (client.commands.findLast(({ type }) => type === "message.dispatch") as unknown as { threadId: string }).threadId, again = `again-${view}`, found = closes || thread ? sentTo : undefined; assert.equal(await open(again, found), "later", view);
    assert.equal((await host.restoreComposerDraft(found ?? "new", again)).draft.attachments, undefined); assert.deepEqual([client.deletedAttachments.includes(picture.attachment!.id), host["uploads"].has(picture.attachment!.id), readdirSync(directory).filter(name => name.endsWith(".bin"))], [false, false, []]);
    host.saveComposerDraft(found ?? "new", text(""), undefined, again); await host.removeView(again);
  }
  // It was delivered, and the next one goes the usual way.
  await open("next", "first"); host.saveComposerDraft("first", text("typed after it"), undefined, "next"); assert.equal(host["composerDrafts"].owned(host["draftScope"](), "first", "next")!.draft.text, "typed after it"); host.saveComposerDraft("first", text(""), undefined, "next"); await host.removeView("next");
  // A message that is not the draft's, as from an app in the conversation, takes nothing out of it.
  await open("app", "second"); host.saveComposerDraft("second", text("mine"), undefined, "app"); during(() => {}); await host.sendMessage("from an app", "second", "app"); assert.equal((await host.restoreComposerDraft("second", "app")).draft.text, "mine");
});
