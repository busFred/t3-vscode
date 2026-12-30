/** Half-finished answers to agents' questions. This is their one owner: views show what stands here and send edits. Files are only in memory. */
import { withFile, type AnswerEdit, type HeldAnswer, type HeldChoice, type HeldFile } from "../shared/heldAnswers.js";
import { firstRequestId } from "../shared/reopenedQuestions.js";

/** `machine` is the one the card shows: another one with the same chat never gets these. */
export interface AnswerRef { readonly machine: string; readonly threadId: string; readonly requestId: string }
/** What stays over a reload. */
interface Saved extends AnswerRef { readonly answers: Readonly<Record<string, HeldChoice>>; readonly files: ReadonlyArray<HeldFile>; readonly index: number; readonly unsure?: boolean | undefined; readonly updatedAt: number }
export interface AnswerPort<Attachment> {
  readonly upload: (file: HeldFile, bytes: Uint8Array, machine: string) => Promise<Attachment>;
  readonly release: (attachment: Attachment, machine: string) => void;
  readonly changed: () => void;
  readonly saved: () => ReadonlyArray<Saved>;
  readonly save: (all: ReadonlyArray<Saved>) => void;
}
interface Entry extends Saved { readonly files: ReadonlyArray<HeldFile & { readonly bytes?: Uint8Array }>; readonly revision: number; readonly sending?: boolean; readonly view?: HeldAnswer }
/** Refused before anything was sent. */
export class AnswerRefused extends Error {}
const KEEP_MS = 90 * 86_400_000;
const idOf = ({ machine, threadId, requestId }: AnswerRef) => JSON.stringify([machine, threadId, firstRequestId(requestId)]);
/** An error the server answered with. Anything else may have come after the command arrived. */
const refused = (cause: unknown): boolean => cause instanceof AnswerRefused || typeof cause === "object" && cause !== null && ("_tag" in cause ? cause._tag !== "RpcClientError" : "cause" in cause && refused(cause.cause));

export class HeldAnswers<Attachment> {
  private readonly entries = new Map<string, Entry>();
  /** Over all answers, so one that begins again never repeats a revision. */
  private revisions = 0;
  private readonly port: AnswerPort<Attachment>;
  constructor(port: AnswerPort<Attachment>) {
    this.port = port;
    for (const saved of port.saved()) if (Date.now() - saved.updatedAt < KEEP_MS) this.entries.set(idOf(saved), { ...saved, revision: ++this.revisions });
  }
  private entry(ref: AnswerRef): Entry {
    return this.entries.get(idOf(ref)) ?? { machine: ref.machine, threadId: ref.threadId, requestId: firstRequestId(ref.requestId), answers: {}, files: [], index: 0, updatedAt: Date.now(), revision: 0 };
  }
  private save(): void {
    this.port.save([...this.entries.values()].map(({ machine, threadId, requestId, answers, files, index, unsure, updatedAt }) => ({ machine, threadId, requestId, answers, index, updatedAt, files: files.map(({ bytes: _, ...file }) => file), ...(unsure ? { unsure } : {}) })));
    this.port.changed();
  }
  private put({ view: _, ...entry }: Entry): void { this.entries.set(idOf(entry), entry); this.save(); }
  private shown(entry: Entry): HeldAnswer {
    if (entry.view) return entry.view;
    const { revision, index, answers, files, sending, unsure } = entry;
    const view = { revision, index, answers, files: files.map(({ bytes, ...file }) => ({ ...file, ...(bytes ? {} : { missing: true as const }) })), ...(sending ? { sending: true as const } : {}), ...(unsure ? { unsure: true as const } : {}) };
    this.entries.set(idOf(entry), { ...entry, view }); return view;
  }
  /** More than the page shown last. */
  has(ref: AnswerRef): boolean { const { answers, files } = this.entry(ref); return files.length > 0 || Object.keys(answers).length > 0; }
  /** By the first request of their question; each is the same object until it changes. */
  ofThread(machine: string, threadId: string): Record<string, HeldAnswer> {
    return Object.fromEntries([...this.entries.values()].flatMap((entry) => entry.machine === machine && entry.threadId === threadId ? [[entry.requestId, this.shown(entry)]] : []));
  }
  bytes(ref: AnswerRef, key: string): Uint8Array {
    const bytes = this.entry(ref).files.find((file) => file.key === key)?.bytes;
    if (!bytes) throw new Error("This file is no longer here.");
    return bytes;
  }

  /** Applies one edit by a view that has seen `revision`, and says the revision it made. */
  edit(ref: AnswerRef, revision: number, edit: AnswerEdit): number {
    const entry = this.entry(ref);
    if (edit.type === "show") { this.put({ ...entry, index: edit.index }); return entry.revision; }
    this.current(entry, revision);
    // Attached again: it takes the place of one that a reload lost.
    const lost = edit.type === "add" ? entry.files.find((file) => !file.bytes && file.question === edit.file.question && file.option === edit.file.option && file.name === edit.file.name) : undefined;
    const change = edit.type === "answer" ? { answers: { ...entry.answers, [edit.question]: edit.answer } }
      : { files: edit.type === "remove" ? entry.files.filter(({ key }) => key !== edit.key)
        : withFile(entry.files.filter((file) => file !== lost), { ...edit.file, bytes: Buffer.from(edit.base64, "base64") }, edit.before) };
    this.put({ ...entry, ...change, revision: ++this.revisions, updatedAt: Date.now() }); return this.revisions;
  }
  private current(entry: Entry, revision: number): void {
    if (entry.sending) throw new Error("This answer is being sent.");
    if (entry.revision !== revision) throw new Error("This answer was changed in another place. Look at it again.");
  }

  /** Uploads the files and sends once. `still` throws when the chat, its machine or the question is not what it was. `side`: only that question, for a side chat. */
  async submit(ref: AnswerRef, revision: number, still: () => void, send: (answers: Readonly<Record<string, HeldChoice>>, files: Readonly<Record<string, ReadonlyArray<Attachment>>>) => Promise<unknown>, side?: string): Promise<void> {
    const start = this.entry(ref), id = idOf(ref), files = start.files.filter((file) => side === undefined || file.question === side), lost = files.find((file) => !file.bytes);
    this.current(start, revision); still();
    if (side !== undefined && files.length) throw new Error("A side question takes no files. Remove them, or send it as a message.");
    if (lost) throw new Error(`${lost.name} was not kept. Attach it again, or remove it.`);
    const patch = (change: Partial<Entry>) => { const entry = this.entries.get(id); if (entry) this.put({ ...entry, ...change }); };
    const check = () => { if (!this.entries.has(id)) throw new Error("This answer was deleted."); still(); };
    const uploaded: Attachment[] = [], attachments: Record<string, Attachment[]> = {};
    let gone = false;
    this.put({ ...start, sending: true });
    try {
      for (const file of files) { check(); const attachment = await this.port.upload(file, file.bytes!, ref.machine); uploaded.push(attachment); (attachments[file.question] ??= []).push(attachment); }
      check();
      // Noted first: a window that ends now says after its reload that this may have been sent.
      patch({ unsure: true }); gone = true;
      try { await send(start.answers, attachments); } catch (cause) { if (refused(cause)) { gone = false; patch({ unsure: start.unsure }); } throw cause; }
      if (side === undefined) { this.remove(ref); return; }
      // Only the text went out; what is picked and noted there still answers the question.
      const { customAnswer: _, ...kept } = start.answers[side] ?? {};
      patch({ answers: { ...start.answers, [side]: kept }, revision: ++this.revisions, unsure: start.unsure });
    } finally {
      // The server may use the files of an answer whose reply was lost.
      if (!gone) for (const attachment of uploaded) this.port.release(attachment, ref.machine);
      patch({ sending: false });
    }
  }
  remove(...refs: ReadonlyArray<AnswerRef>): void { if (refs.map((ref) => this.entries.delete(idOf(ref))).some(Boolean)) this.save(); }
  removeThreads(machine: string, threadIds: ReadonlySet<string>): void { this.remove(...[...this.entries.values()].filter((entry) => entry.machine === machine && threadIds.has(entry.threadId))); }
}
