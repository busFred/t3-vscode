import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import type { SessionDraft } from "@t3tools/contracts/sessionDrafts";
import { viewsHarness } from "./testing/fakeTransport.js";

const LATER = "2099-01-02T09:00:00.000Z";
interface Kept { row: SessionDraft; text: string; context?: unknown; attachments: ReadonlyArray<ChatAttachment> }
/** A server that keeps drafts, as far as this client sees it. */
async function fixture(t: TestContext, supported = true) {
  const { host, client } = await viewsHarness({ forkFeaturesEnabled: () => true }); t.after(() => host.dispose());
  const kept = new Map<string, Kept>(), sent: string[] = []; let publish: (drafts: ReadonlyArray<SessionDraft>) => void = () => undefined, copies = 0;
  const change = (id: string, revision: number, update: Partial<SessionDraft>): SessionDraft => {
    const entry = kept.get(id); if (!entry || entry.row.revision !== revision) throw new Error("Another computer changed this draft.");
    entry.row = { ...entry.row, ...update, revision: revision + 1 }; publish(rows()); return entry.row;
  }, rows = () => [...kept.values()].map(({ row }) => row);
  client.sessionDrafts = (() => ({
    subscribe: async (handler: typeof publish) => { publish = handler; handler(rows()); return async () => { publish = () => undefined; }; },
    save: async ({ id, text, context, attachments, sendAt }: { id: string; text: string; context?: unknown; attachments: ReadonlyArray<ChatAttachment>; sendAt: string | null }) => {
      const known = kept.get(id); if (known) return known.row;
      const row = { id, preview: text, fileCount: attachments.length, sendAt, isSending: false, error: null, revision: 1, createdAt: "2026-12-27T00:00:00Z" } as unknown as SessionDraft;
      kept.set(id, { row, text, context, attachments }); publish(rows()); return row;
    },
    open: async (id: string) => {
      const { row, text, context, attachments } = kept.get(id)!, fresh = new Map(attachments.map((file) => [file.id as string, `copy-${++copies}`]));
      return { draft: row, text, ...(context ? { context: JSON.parse(JSON.stringify(context), (key, value) => key === "attachmentId" ? fresh.get(value) : value) } : {}), attachments: attachments.map((file) => ({ ...file, id: fresh.get(file.id)! })) };
    },
    setTime: async (id: string, revision: number, sendAt: string | null) => change(id, revision, { sendAt }),
    sendNow: async (id: string, revision: number) => { change(id, revision, {}); sent.push(id); kept.delete(id); publish(rows()); },
    remove: async (id: string, revision: number) => { change(id, revision, {}); kept.delete(id); publish(rows()); },
  })) as never;
  client.config = { ...client.config, environment: { environmentId: "audit", label: "Audit", serverVersion: "0.1.18-rev.3", capabilities: { ...(supported ? { sessionDrafts: true } : {}), attachmentUploads: true, fileAttachments: { maxUploadBytes: 50_000_000 } } } as never };
  await host.selectThread("first"); host.refreshAppearance(); await new Promise((resolve) => setTimeout(resolve, 10));
  return { host, client, kept, sent };
}

test("A message is kept on its session with its files, sent or given a time from there, and nothing goes to the agent before", async (t) => {
  const { host, client, kept, sent } = await fixture(t);
  assert.deepEqual(host.snapshot().drafts, []); assert.equal(host.offersDrafts, true);
  host.saveComposerDraft("first", { text: "Read", contexts: [] }, undefined);
  const file = await host.uploadAttachment("notes.txt", "text/plain", Buffer.from("notes"), undefined, "first");
  const text = `Read [notes.txt](t3-context://v1/file/${file.contextId})`;
  await host.saveSessionDraft("first", "draft-a", LATER, text, undefined, [file.attachment!.id], [{ contextId: file.contextId!, attachmentId: file.attachment!.id }]);
  const saved = kept.get("draft-a")!; assert.equal(saved.text, text); assert.equal(saved.row.sendAt, LATER); assert.deepEqual(saved.attachments.map(({ id }) => id), [file.attachment!.id]);
  assert.equal((saved.context as { records: Array<{ attachmentId: string }> }).records[0]!.attachmentId, file.attachment!.id);
  assert.equal(client.commands.filter(({ type }) => type === "message.dispatch").length, 0); assert.deepEqual(client.deletedAttachments, [], "The server has the upload now");
  assert.equal((await host.restoreComposerDraft("first")).draft.text, "", "The message box is empty");
  // The answer to a first try got lost: the same id adds no second one, but takes the new time.
  await host.saveSessionDraft("first", "draft-a", null, text); assert.equal(kept.size, 1); assert.equal(kept.get("draft-a")!.row.sendAt, null);
  await host.draftAction("first", "draft-a", "time", LATER); assert.equal(host.snapshot().drafts![0]!.sendAt, LATER);
  await host.draftAction("first", "draft-a", "send", undefined); assert.deepEqual(sent, ["draft-a"]); assert.deepEqual(host.snapshot().drafts, []);
  await assert.rejects(host.draftAction("first", "draft-a", "remove", undefined), /no longer on the list/);
  await assert.rejects(host.saveSessionDraft("first", "draft-b", null, "/side Why?"), /\/side cannot be saved as a draft/);
  await assert.rejects(host.saveSessionDraft("first", "draft-b", null, "  "), /Write the message first/);
});

test("A draft that is opened loses its time first, stays on the list until it is in the message box, and gets its time back when it cannot open", async (t) => {
  const { host, client, kept } = await fixture(t);
  const files = createServer((_request, response) => { response.writeHead(200, { "content-type": "text/plain" }); response.end("notes"); });
  await new Promise<void>((resolve) => files.listen(0, "127.0.0.1", resolve)); t.after(() => files.close());
  const attachment = { type: "file", id: "up-1", name: "notes.txt", mimeType: "text/plain", sizeBytes: 5 } as ChatAttachment;
  const context = { version: 1, records: [{ version: 1, kind: "file", contextId: "file_1", label: "notes.txt", attachmentId: "up-1", name: "notes.txt", mimeType: "text/plain", sizeBytes: 5 }] };
  await client.sessionDrafts!("first").save({ id: "draft-a", text: "Read [notes.txt](t3-context://v1/file/file_1)", context, attachments: [attachment], sendAt: LATER } as never);
  // No file server yet.
  await assert.rejects(host.openSessionDraft("first", "draft-a"), /Could not read 'notes\.txt'/);
  assert.equal(kept.get("draft-a")!.row.sendAt, LATER); assert.deepEqual(client.deletedAttachments, ["copy-1"]);
  client.createAssetUrl = async () => ({ url: `http://127.0.0.1:${(files.address() as AddressInfo).port}/`, expiresAt: Date.now() + 60_000 });
  const { draft, revision } = await host.openSessionDraft("first", "draft-a");
  assert.equal(draft.text, "Read [notes.txt](t3-context://v1/file/file_1)"); assert.equal(draft.sendAt, LATER); assert.equal(draft.attachments![0]!.attachment!.id, "copy-2");
  assert.equal(kept.get("draft-a")!.row.sendAt, null, "It cannot go out while it is edited");
  host.saveComposerDraft("first", draft, undefined); assert.equal((await host.restoreComposerDraft("first")).draft.sendAt, LATER);
  await host.removeOpenedDraft("first", "draft-a", revision); assert.equal(kept.size, 0);
  // What only T3 Code's own box can hold is not lost by opening it here.
  await client.sessionDrafts!("first").save({ id: "draft-b", text: "Look at [zsh](t3-context://v1/terminal/terminal_1)", context: { version: 1, records: [{ version: 1, kind: "terminal", contextId: "terminal_1", label: "zsh" }] }, attachments: [], sendAt: null } as never);
  await assert.rejects(host.openSessionDraft("first", "draft-b"), /only T3 Code's own message box/); assert.equal(kept.size, 1);
});

test("An older server, or Fork Features off, shows nothing of drafts", async (t) => {
  const { host } = await fixture(t, false);
  assert.equal(host.snapshot().drafts, undefined); assert.equal(host.offersDrafts, false);
  await assert.rejects(host.saveSessionDraft("first", "draft-a", null, "Hello"), /cannot keep drafts/);
});
