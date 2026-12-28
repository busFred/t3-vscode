import test, { after, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import type { SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import type { DraftAttachment } from "../shared/composerAttachments.js";
import type { ViewDraft } from "../shared/viewDraft.js";
import { ComposerDraftStore } from "./composerDraftStore.js";
import type { HostState } from "./hostState.js";
import { viewsHarness } from "./testing/fakeTransport.js";

interface Input { readonly text: string; readonly writer: string; readonly revision: number; readonly context?: unknown; readonly attachments: ReadonlyArray<ChatAttachment> }
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (done: () => boolean, what: string) => { for (let turn = 0; turn < 300 && !done(); turn += 1) await pause(10); assert.ok(done(), what); };
const directories: string[] = [];
after(() => { for (const directory of directories) rmSync(directory, { recursive: true, force: true }); });
/** A session's server that keeps unsent text, and this extension on one computer. */
async function computer(t: TestContext, server = { unsent: undefined as SessionUnsent | undefined, content: { text: "", attachments: [] } as Omit<Input, "writer" | "revision">, saves: [] as Input[], away: false, copies: 0, reads: 0 }, directory = mkdtempSync(join(tmpdir(), "t3-unsent-")), { able = true, opens = true, forkOn = (): boolean => true } = {}) {
  directories.push(directory);
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => forkOn(), draftStore: new ComposerDraftStore(directory) });
  t.after(async () => { await host.dispose(); });
  const files = createServer((request, response) => { server.reads += 1; response.writeHead(200); response.end(`bytes of ${request.url}`); });
  await new Promise<void>((resolve) => files.listen(0, "127.0.0.1", resolve)); t.after(() => files.close());
  let publish = () => {};
  const write = (input: Omit<Input, "revision" | "writer"> & { writer?: string }) => { server.content = input; server.unsent = { revision: (server.unsent?.revision ?? 0) + 1, writer: input.writer ?? "another computer", isEmpty: !input.text && !input.attachments.length, updatedAt: "2026-12-28T00:00:00.000Z" } as SessionUnsent; publish(); return server.unsent; };
  client.sessionDrafts = (() => ({
    subscribe: async (handler: (drafts: ReadonlyArray<never>, unsent?: SessionUnsent) => void) => { publish = () => handler([], server.unsent); publish(); return async () => { publish = () => {}; }; },
    saveUnsent: async (input: Input) => { if (server.away) throw new Error("Away"); server.saves.push(input); return input.revision === (server.unsent?.revision ?? 0) ? write(input) : "changed"; },
    openUnsent: async () => {
      const fresh = new Map(server.content.attachments.map((file) => [file.id as string, `copy-${++server.copies}`]));
      return { unsent: server.unsent, ...server.content, storedIds: server.content.attachments.map(({ id }) => id), ...(server.content.context ? { context: JSON.parse(JSON.stringify(server.content.context), (key, value) => key === "attachmentId" ? fresh.get(value) : value) } : {}), attachments: server.content.attachments.map((file) => ({ ...file, id: fresh.get(file.id)! })) };
    },
  })) as never;
  client.createAssetUrl = (async ({ fileName }: { fileName: string }) => ({ url: `http://127.0.0.1:${(files.address() as AddressInfo).port}/${fileName}`, expiresAt: Date.now() + 60_000 })) as never;
  client.config = { ...client.config, environment: { environmentId: "audit", label: "Audit", serverVersion: "0.1.18-rev.4", capabilities: { sessionDrafts: true, ...(able ? { unsentText: true } : {}), attachmentUploads: true, fileAttachments: { maxUploadBytes: 50_000_000 } } } as never };
  client.shell = { ...client.shell, threads: client.shell.threads.map((thread) => thread.id === "first" ? { ...thread, latestUserMessageAt: thread.updatedAt } : thread) };
  await host.reconnect(); if (opens) { await host.selectThread("first"); await host.restoreComposerDraft("first"); } await pause(20);
  return { host, client, server, write, directory };
}
const type = (host: HostState, text: string, more: Partial<ViewDraft> = {}, extra?: { hasKeys?: boolean; taken?: string | undefined }) => host.saveComposerDraft("first", { text, contexts: [], ...more }, undefined, undefined, undefined, extra);
const offer = (host: HostState) => host.snapshot().unsent;

test("What is typed goes to the session's server, and a sent message is gone from there", async (t) => {
  const { host, server } = await computer(t);
  type(host, "Half a sentence"); await until(() => server.content.text === "Half a sentence", "It is saved after a pause"); assert.match(server.saves[0]!.writer, /^here\.[0-9a-f-]{36}$/);
  await host.sendDraft("Half a sentence", "first"); await until(() => server.unsent!.isEmpty, "The server lets go of it");
});

test("A key in the text and one that waits beside it stay here, and so does the text of a chat without a first message", async (t) => {
  const { host, server } = await computer(t);
  type(host, `Use ghp\\_9${"aBCd5".repeat(7)} here`); await pause(1_200); type(host, "Beside a key", {}, { hasKeys: true }); await pause(1_200); assert.equal(server.saves.length, 0);
  await host.selectThread("second"); await host.restoreComposerDraft("second"); host.saveComposerDraft("second", { text: "Not begun", contexts: [] }, undefined); await pause(1_200); assert.equal(server.saves.length, 0);
});

test("A key behind a label stays here too: in a comment, in what was selected in a file, and in a file's name", async (t) => {
  const { host, server } = await computer(t), key = `ghp_9${"aBCd5".repeat(7)}`, position = (line: number) => ({ line, column: 1 });
  const quote = (comment: string): Partial<ViewDraft> => ({ contexts: [{ type: "assistant", contextId: "assistant-quote_1", citation: { version: 1, environmentId: "audit", threadId: "first", messageId: "answer", start: 0, end: 5, text: "Hello", prefix: "", suffix: "", comment } } as never] }), quoted = "Look [❝1 A long comment…](t3-context://v1/assistant-quote/assistant-quote_1)";
  const selected = (text: string): Partial<ViewDraft> => ({ contexts: [{ type: "file", uri: "file:///work/index.ts", path: "work/index.ts", label: "index.ts", range: { start: position(1), end: position(2) }, text, inlineText: "@index.ts:1" }] });
  type(host, quoted, quote(`A long comment that its label shortens, and then: ${key}.`)); await pause(1_200); assert.equal(server.saves.length, 0, "In a comment");
  type(host, "See @index.ts:1 please", selected(`const token = "${key}";\n`)); await pause(1_200); assert.equal(server.saves.length, 0, "In unsaved text of an editor");
  type(host, "A file", { attachments: [await host.uploadAttachment(`${key}.txt`, "text/plain", Buffer.from("text"), undefined, "first")] }); await pause(1_200); assert.equal(server.saves.length, 0, "In a file's name");
  type(host, `The new line is +${key}.`); await pause(1_200); assert.equal(server.saves.length, 0, "In a line of a diff, at the end of a sentence");
  type(host, "See @index.ts:1 please", selected("const token = read();\n")); await until(() => server.saves.length === 1, "Without a key it goes"); assert.ok(server.content.text.includes("const token = read();"));
  type(host, quoted, quote("Harmless")); await until(() => server.saves.length === 2, "And so does the comment");
});

test("Fork Features turned off right after typing: nothing goes to the server, and the text stays in its box", async (t) => {
  let on = true; const { host, server } = await computer(t, undefined, undefined, { forkOn: () => on });
  type(host, "Just typed"); on = false; host.refreshAppearance(); await pause(1_300); assert.equal(server.saves.length, 0); assert.equal((await host.restoreComposerDraft("first")).draft.text, "Just typed");
  on = true; host.refreshAppearance(); await until(() => server.content.text === "Just typed", "Back on, it is saved");
});

test("A message with a file comes from another computer, and the file goes back and forth only when it changes", async (t) => {
  const { host, client, server, write } = await computer(t);
  const file = { type: "file", id: "theirs-1", name: "notes.txt", mimeType: "text/plain", sizeBytes: 18 } as ChatAttachment, record = (attachmentId: string) => ({ version: 1, records: [{ version: 1, kind: "file", contextId: "file_1", label: "notes.txt", attachmentId, name: "notes.txt", mimeType: "text/plain", sizeBytes: 18 }] });
  write({ text: "Read [notes.txt](t3-context://v1/file/file_1)", context: record("theirs-1"), attachments: [file] }); await until(() => offer(host)?.step === "take", "The box is asked to take it");
  const taken = (await host.takeUnsent("first"))!; assert.equal(taken.draft!.attachments![0]!.name, "notes.txt"); assert.equal(server.reads, 1);
  for (const more of [" and", ""]) host.saveComposerDraft("first", { ...taken.draft!, text: `${taken.draft!.text}${more}` }, undefined, undefined, undefined, { taken: taken.id }); assert.equal(offer(host), undefined); await pause(1_200); assert.equal(server.saves.length, 0, "What came from there does not go back");
  // Typed on: the file keeps the server's name for it.
  type(host, `${taken.draft!.text} please`, { attachments: taken.draft!.attachments! }); await until(() => server.saves.length === 1, "It is saved"); assert.equal(server.saves[0]!.attachments[0]!.id, "theirs-1"); assert.equal((server.saves[0]!.context as ReturnType<typeof record>).records[0]!.attachmentId, "theirs-1");
  // The other computer goes on with the text only: the file is not read again.
  write({ text: "Read this [notes.txt](t3-context://v1/file/file_1)", context: record("theirs-1"), attachments: [file] }); await until(() => offer(host)?.step === "take", "It comes back");
  const again = (await host.takeUnsent("first"))!; assert.equal(server.reads, 1); assert.equal(again.draft!.attachments![0]!.key, taken.draft!.attachments![0]!.key); assert.ok(client.deletedAttachments.includes("copy-2"), "The copy nobody needs is given back");
  host.saveComposerDraft("first", again.draft!, undefined, undefined, undefined, { taken: again.id });
  // Another file under the same place in the box.
  const key = again.draft!.attachments![0]!.key, edited = await host.uploadAttachment("notes.txt", "text/plain", Buffer.from("other bytes, sized"), undefined, "first", key);
  await until(() => server.saves.length === 2, "The edited file is saved"); assert.equal(server.saves[1]!.attachments[0]!.id, edited.attachment!.id);
});

test("Both texts: the other one can be read, a file both have stays one, and the two together go to all computers", async (t) => {
  const { host, client, server, write } = await computer(t), copy = (id: string, name: string) => ({ type: "file", id, name, mimeType: "text/plain", sizeBytes: 18 }) as ChatAttachment;
  const files = [copy("theirs-1", "notes.txt"), copy("theirs-2", "more.txt")], record = (count: number) => ({ version: 1, records: files.slice(0, count).map(({ id, name, mimeType, sizeBytes }, at) => ({ version: 1, kind: "file", contextId: `file_${at + 1}`, label: name, attachmentId: id, name, mimeType, sizeBytes })) });
  write({ text: "Read [notes.txt](t3-context://v1/file/file_1)", context: record(1), attachments: files.slice(0, 1) }); await until(() => offer(host)?.step === "take", "It comes"); const taken = (await host.takeUnsent("first"))!; host.saveComposerDraft("first", taken.draft!, undefined, undefined, undefined, { taken: taken.id });
  assert.equal(await host.takeUnsent("first", undefined, true), null, "There is only one text"); type(host, `${taken.draft!.text} now`, { attachments: taken.draft!.attachments! });
  write({ text: "Read [notes.txt](t3-context://v1/file/file_1) and [more.txt](t3-context://v1/file/file_2)", context: record(2), attachments: files }); await until(() => offer(host)?.readable === true, "It asks"); assert.deepEqual(host.readUnsent("first"), { text: "Read notes.txt and more.txt", files: ["notes.txt", "more.txt"] });
  assert.equal(await host.takeUnsent("first"), null, "Never by itself"); server.reads = 0; const both = (await host.takeUnsent("first", undefined, true))!; assert.equal(server.reads, 1, "Only the new file is fetched"); assert.equal(both.draft!.attachments![0]!.key, taken.draft!.attachments![0]!.key); assert.ok(client.deletedAttachments.length > 0);
  host.saveComposerDraft("first", { text: `${taken.draft!.text} now\n\n${both.draft!.text}`, contexts: [], attachments: both.draft!.attachments! }, undefined, undefined, undefined, { taken: both.id });
  assert.equal(offer(host), undefined); await until(() => server.saves.length === 1, "Both are saved"); assert.deepEqual(server.saves[0]!.attachments.map(({ id }) => id), ["theirs-1", "theirs-2"], "Under the names the server has for them"); assert.equal(server.saves[0]!.revision, 2);
});

test("Keep mine is for the text that was shown: a newer one that nobody has seen stays, and is asked about", async (t) => {
  const { host, server, write } = await computer(t); type(host, "Mine");
  write({ text: "Theirs", attachments: [] }); await until(() => offer(host)?.readable === true, "It asks"); const shown = offer(host)!.revision;
  write({ text: "Theirs, and more", attachments: [] }); assert.throws(() => host.keepUnsent("first", shown), /changed meanwhile/); await pause(1_200); assert.equal(server.content.text, "Theirs, and more"); assert.equal(server.saves.length, 0);
  await until(() => offer(host)?.readable === true && offer(host)!.revision === shown + 1, "It asks about the newer one"); assert.equal(host.readUnsent("first")!.text, "Theirs, and more");
  host.keepUnsent("first", shown + 1); await until(() => server.content.text === "Mine", "Seen, it is replaced");
});

test("The files of a text the box did not take are let go, also when its tab closes or VS Code does", async (t) => {
  const { host, write } = await computer(t), held = (host as unknown as { takenUnsent: Map<string, { revision: number }> }).takenUnsent, files = [{ type: "file", id: "theirs-1", name: "notes.txt", mimeType: "text/plain", sizeBytes: 18 } as ChatAttachment];
  write({ text: "Theirs", attachments: files }); await until(() => offer(host)?.step === "take", "It comes"); const taken = (await host.takeUnsent("first"))!; assert.equal(held.size, 1);
  host.dropUnsent("another one"); assert.equal(held.size, 1); host.dropUnsent(taken.id!); assert.equal(held.size, 0);
  // A save that belongs to an earlier text does not use up what the box is about to get.
  await host.takeUnsent("first"); type(host, "", {}, { taken: taken.id }); assert.equal(held.size, 1); await until(() => offer(host)?.step === "take", "It comes again");
  await host.takeUnsent("first"); host.registerView("tab"); await host.selectThread("first", "tab"); await host.restoreComposerDraft("first", "tab"); await until(() => host.snapshot("tab").unsent?.step === "take", "It comes to a tab too"); await host.takeUnsent("first", "tab"); assert.equal(held.size, 2);
  await host.removeView("tab"); assert.equal(held.size, 1); await host.dispose(); assert.equal(held.size, 0);
});

test("No save covers a text that the box did not get: not without a download, nor with one that was given back, replaced or another tab's", async (t) => {
  const { host, server, write } = await computer(t); host.registerView("tab"); await host.selectThread("first", "tab"); await host.restoreComposerDraft("first", "tab");
  type(host, "Mine"); await until(() => server.content.text === "Mine", "saved"); write({ text: "Theirs", attachments: [] }); type(host, "Mine too"); await until(() => offer(host)?.readable === true, "It asks");
  const refused = async (id: string | undefined, why: string) => { type(host, `Mine, ${why}`, {}, { taken: id }); await pause(1_200); assert.equal(server.content.text, "Theirs", why); assert.equal(offer(host)?.step, "offer", why); };
  await refused("made up", "without a download"); const back = (await host.takeUnsent("first", undefined, true))!; host.dropUnsent(back.id!); await refused(back.id, "given back");
  const replaced = (await host.takeUnsent("first", undefined, true))!, now = (await host.takeUnsent("first", undefined, true))!; await refused(replaced.id, "replaced");
  await until(() => host.snapshot("tab").unsent?.step === "take", "It comes to the tab"); await refused((await host.takeUnsent("first", "tab"))!.id, "another tab's");
  type(host, "Mine and Theirs", {}, { taken: now.id }); await until(() => server.content.text === "Mine and Theirs", "The two together go out"); assert.equal(offer(host), undefined);
  write({ text: "Later", attachments: [] }); await until(() => offer(host)?.step === "take", "It comes"); type(host, "Mine again", {}, { taken: now.id }); await pause(1_200); assert.equal(server.content.text, "Later", "Said again after another text came"); assert.equal(offer(host)?.step, "offer");
});
test("A text sent on another computer empties the box here, which the server does not hear of as a change", async (t) => {
  const { host, server, write } = await computer(t); type(host, "Mine"); await until(() => server.content.text === "Mine", "saved"); const saves = server.saves.length;
  write({ text: "", attachments: [] }); await until(() => offer(host)?.step === "empty", "It is gone there"); const gone = (await host.takeUnsent("first"))!; assert.equal(gone.draft, null);
  type(host, "", {}, { taken: gone.id }); assert.equal(offer(host), undefined); type(host, "Next"); await until(() => server.content.text === "Next", "What is typed then goes out"); assert.equal(server.saves.length, saves + 1);
});
test("Both texts: a file put in on both computers is one, a picture under any name, and nothing else is", async (t) => {
  const { host, client, write } = await computer(t), sized = (type: string, id: string, name: string, mimeType: string) => ({ type, id, name, mimeType, sizeBytes: 18 }) as ChatAttachment;
  const mine: DraftAttachment[] = []; for (const [name, mimeType, bytes] of [["notes.txt", "text/plain", "bytes of /notes.txt"], ["mine.png", "image/png", "bytes of /theirs.png"], ["copy.txt", "text/plain", "bytes of /more.txt"]] as const) mine.push(await host.uploadAttachment(name, mimeType, Buffer.from(bytes), undefined, "first"));
  type(host, "Mine", { attachments: mine }); const own = mine.map(({ key }) => key);
  const files = [sized("file", "a", "notes.txt", "text/plain"), sized("image", "b", "theirs.png", "image/png"), sized("file", "c", "more.txt", "text/plain")];
  write({ text: "Theirs", attachments: files }); await until(() => offer(host)?.readable === true, "It asks"); const deleted = client.deletedAttachments.length, both = (await host.takeUnsent("first", undefined, true))!, keys = both.draft!.attachments!.map(({ key }) => key);
  assert.deepEqual(keys.slice(0, 2), own.slice(0, 2)); assert.ok(!own.includes(keys[2]!), "The same bytes under another name are another file"); assert.equal(client.deletedAttachments.length - deleted, 2, "The copies nobody needs are given back");
});

test("A text deleted while the server was away does not come back after a restart, also when no tab opens", async (t) => {
  const { host, server, directory } = await computer(t);
  type(host, "Typed"); await until(() => server.content.text === "Typed", "saved"); server.away = true; type(host, ""); await host.dispose(); assert.equal(server.unsent!.isEmpty, false); server.away = false;
  await computer(t, server, directory, { opens: false }); await until(() => server.unsent!.isEmpty, "The server hears of it");
});

test("A tab closed right after a send leaves nothing with the server", async (t) => {
  const { host, client, server } = await computer(t); host.registerView("tab"); await host.selectThread("first", "tab"); await host.restoreComposerDraft("first", "tab");
  host.saveComposerDraft("first", { text: "Sent and closed", contexts: [] }, undefined, "tab"); await until(() => server.content.text === "Sent and closed", "saved");
  let arrive = () => {}; const send = client.dispatch.bind(client);
  client.dispatch = (async (...input: Parameters<typeof send>) => { await new Promise<void>((resolve) => { arrive = resolve; }); return send(...input); }) as typeof client.dispatch;
  const sent = host.sendDraft("Sent and closed", "first", "tab"); await pause(1_300); assert.equal(server.unsent!.isEmpty, false, "It counts as sent only when the server has it");
  void host.removeView("tab"); arrive(); await sent; await until(() => server.unsent!.isEmpty, "The server lets go of it");
});

test("What was typed right before VS Code closes goes to the server too", async (t) => {
  const { host, server } = await computer(t); type(host, "Last words"); await host.dispose(); assert.equal(server.content.text, "Last words");
});

test("Two tabs have boxes of their own, and a server that keeps none is left alone", async (t) => {
  const { host, server } = await computer(t); type(host, "In the side bar"); await until(() => server.content.text === "In the side bar", "saved");
  host.registerView("tab"); await host.selectThread("first", "tab"); assert.equal((await host.restoreComposerDraft("first", "tab")).draft.text, ""); await pause(50); assert.equal(host.snapshot("tab").unsent, undefined);
  host.saveComposerDraft("first", { text: "In the tab", contexts: [] }, undefined, "tab"); await pause(1_200); assert.equal(server.content.text, "In the side bar");
  type(host, ""); await until(() => server.content.text === "In the tab", "Its turn comes"); assert.equal((await host.restoreComposerDraft("first", "tab")).draft.text, "In the tab");
  const old = await computer(t, undefined, undefined, { able: false }); type(old.host, "Typed"); await pause(1_200); assert.equal(old.server.saves.length, 0); assert.equal(offer(old.host), undefined);
});
