/** Half-finished answers to agents' questions. This is their one owner: views show what stands here and send edits. */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AnswerEdit, HeldAnswer, HeldChoice, HeldFile } from "../shared/heldAnswers.js";
import { firstRequestId } from "../shared/reopenedQuestions.js";

/** `machine` is the environment the chat is on: another one with the same chat never gets these. */
export interface AnswerRef { readonly machine: string; readonly threadId: string; readonly requestId: string }
export interface AnswerPort<Attachment> {
  readonly upload: (file: HeldFile, bytes: Uint8Array, ref: AnswerRef) => Promise<Attachment>;
  readonly release: (attachment: Attachment, ref: AnswerRef) => void;
  readonly changed: () => void;
  /** Whether a failed send surely did not reach the server. */
  readonly refused: (cause: unknown) => boolean;
}
interface Stored extends AnswerRef { readonly answers: Readonly<Record<string, HeldChoice>>; readonly asked: Readonly<Record<string, string>>; readonly files: ReadonlyArray<HeldFile>; readonly index: number; readonly unsure?: true; readonly updatedAt: number }
interface Held<Attachment> { stored: Stored; revision: number; sending: boolean; view?: HeldAnswer | undefined; readonly uploads: Map<string, Promise<Attachment>>; readonly errors: Map<string, string> }
const KEEP_MS = 90 * 86_400_000, TEXT_MS = 200;
const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 40);
const idOf = ({ machine, threadId, requestId }: AnswerRef) => hash(JSON.stringify([machine, threadId, firstRequestId(requestId)]));
const isEmpty = ({ files, answers }: Stored) => !files.length && Object.values(answers).every((answer) => !answer.customAnswer?.trim() && !answer.selectedOptionValues?.length);

export class HeldAnswers<Attachment> {
  private readonly held = new Map<string, Held<Attachment>>();
  private readonly memoryFiles = new Map<string, Uint8Array>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Over all answers, so one that begins again never repeats a revision. */
  private revisions = 0;
  private readonly port: AnswerPort<Attachment>;
  private readonly directory: string | undefined;
  constructor(port: AnswerPort<Attachment>, directory?: string) {
    this.port = port; this.directory = directory;
    if (!directory) return;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const names = readdirSync(directory), files = new Set<string>();
    for (const name of names) if (name.endsWith(".json")) {
      const id = name.slice(0, -5);
      try {
        const stored = JSON.parse(readFileSync(join(directory, name), "utf8")) as Stored;
        if (idOf(stored) !== id || !Array.isArray(stored.files) || typeof stored.answers !== "object") throw new Error("Not an answer.");
        if (Date.now() - stored.updatedAt > KEEP_MS) { this.unlink(name); continue; }
        this.held.set(id, { stored, revision: ++this.revisions, sending: false, uploads: new Map(), errors: new Map() });
        for (const file of stored.files) files.add(this.fileName(id, file.key));
      } catch { for (const file of names) if (file.startsWith(id)) files.add(file); /* Damaged: left as it is. */ }
    }
    for (const name of names) if (name.endsWith(".bin") && !files.has(name)) this.unlink(name);
  }
  private fileName(id: string, key: string): string { return `${id}-${hash(key)}.bin`; }
  private write(name: string, data: string | Uint8Array): void {
    if (!this.directory) return;
    writeFileSync(join(this.directory, `${name}.tmp`), data, { mode: 0o600 }); renameSync(join(this.directory, `${name}.tmp`), join(this.directory, name));
  }
  private unlink(name: string): void { this.memoryFiles.delete(name); if (this.directory) { try { unlinkSync(join(this.directory, name)); } catch { /* Not there. */ } } }
  private save(id: string): void {
    clearTimeout(this.timers.get(id)); this.timers.delete(id);
    const entry = this.held.get(id);
    if (entry) this.write(`${id}.json`, JSON.stringify(entry.stored));
  }
  flush(): void { for (const id of [...this.timers.keys()]) this.save(id); }
  private change(entry: Held<Attachment>, patch: Partial<Stored>): void { entry.stored = { ...entry.stored, ...patch, updatedAt: Date.now() }; entry.view = undefined; }

  /** The same object until something changes. */
  get(ref: AnswerRef): HeldAnswer | undefined {
    const entry = this.held.get(idOf(ref));
    if (!entry) return undefined;
    const { index, answers, files, unsure } = entry.stored;
    return entry.view ??= { revision: entry.revision, index, answers, files: files.map((file) => ({ ...file, ...(entry.errors.has(file.key) ? { error: entry.errors.get(file.key)! } : {}) })),
      ...(entry.sending ? { sending: true as const } : {}), ...(unsure ? { unsure } : {}), ...(this.directory ? {} : { memory: true as const }) };
  }
  ofThread(machine: string, threadId: string): Record<string, HeldAnswer> {
    return Object.fromEntries([...this.held.values()].flatMap(({ stored }) => stored.machine === machine && stored.threadId === threadId ? [[stored.requestId, this.get(stored)!]] : []));
  }
  bytes(ref: AnswerRef, key: string): Uint8Array {
    const name = this.fileName(idOf(ref), key), bytes = this.directory ? readFileSync(join(this.directory, name)) : this.memoryFiles.get(name);
    if (!bytes) throw new Error("This file is no longer on this computer.");
    return bytes;
  }

  /** Applies one edit and says the revision it made. */
  edit(ref: AnswerRef, edit: AnswerEdit): number {
    const id = idOf(ref), known = this.held.get(id);
    if (known?.sending) throw new Error("This answer is being sent.");
    if (!known && (edit.type === "show" || edit.type === "remove")) return 0;
    const entry: Held<Attachment> = known ?? { stored: { machine: ref.machine, threadId: ref.threadId, requestId: firstRequestId(ref.requestId), answers: {}, asked: {}, files: [], index: 0, updatedAt: 0 }, revision: 0, sending: false, uploads: new Map(), errors: new Map() };
    const { stored } = entry, { unsure: _, ...sure } = stored;
    if (edit.type === "show") { this.change(entry, { index: edit.index }); this.saveSoon(id); this.port.changed(); return entry.revision; }
    entry.stored = sure; entry.revision = ++this.revisions; this.held.set(id, entry);
    if (edit.type === "answer") { this.change(entry, { answers: { ...stored.answers, [edit.question]: edit.answer }, asked: { ...stored.asked, [edit.question]: edit.asked } }); this.saveSoon(id); }
    else if (edit.type === "add") {
      const bytes = Buffer.from(edit.base64, "base64"), name = this.fileName(id, edit.file.key);
      if (this.directory) this.write(name, bytes); else this.memoryFiles.set(name, bytes);
      this.change(entry, { files: [...stored.files, edit.file], asked: { ...stored.asked, [edit.file.question]: edit.asked } }); this.save(id);
      void this.upload(entry, edit.file).catch(() => undefined);
    } else {
      this.change(entry, { files: stored.files.filter((file) => file.key !== edit.key) }); this.save(id); this.unlink(this.fileName(id, edit.key)); this.release(entry, edit.key);
    }
    if (isEmpty(entry.stored)) { this.unlink(`${id}.json`); clearTimeout(this.timers.get(id)); this.timers.delete(id); }
    this.port.changed(); return entry.revision;
  }
  private saveSoon(id: string): void { clearTimeout(this.timers.get(id)); this.timers.set(id, setTimeout(() => this.save(id), TEXT_MS)); }
  /** One upload for a file. One that failed is tried again when the answer is sent. */
  private upload(entry: Held<Attachment>, file: HeldFile): Promise<Attachment> {
    const running = entry.uploads.get(file.key);
    if (running) return running;
    const show = (error?: string) => { if (error ? entry.errors.get(file.key) !== error : entry.errors.has(file.key)) { if (error) entry.errors.set(file.key, error); else entry.errors.delete(file.key); entry.view = undefined; this.port.changed(); } };
    const work = (async () => this.port.upload(file, this.bytes(entry.stored, file.key), entry.stored))();
    entry.uploads.set(file.key, work);
    work.then(() => show(), (cause: unknown) => { entry.uploads.delete(file.key); show(cause instanceof Error ? cause.message : String(cause)); });
    return work;
  }
  private release(entry: Held<Attachment>, key: string): void { void entry.uploads.get(key)?.then((attachment) => this.port.release(attachment, entry.stored), () => undefined); entry.uploads.delete(key); entry.errors.delete(key); }

  /** Sends what stands here, only if the view that asks has seen all of it. `question`: only that one, for a side question. */
  async submit(ref: AnswerRef, revision: number, send: (answers: Readonly<Record<string, HeldChoice>>, files: Readonly<Record<string, ReadonlyArray<Attachment>>>) => Promise<unknown>, question?: string): Promise<void> {
    const id = idOf(ref), entry = this.held.get(id);
    if ((entry?.revision ?? 0) !== revision) throw new Error("This answer was changed in another place. Look at it again, then send it.");
    if (!entry) { await send({}, {}); return; }
    if (entry.sending) throw new Error("This answer is being sent.");
    const files = entry.stored.files.filter((file) => question === undefined || file.question === question), only = question === undefined ? entry.stored.answers : { [question]: entry.stored.answers[question] ?? {} };
    entry.sending = true; entry.view = undefined; this.port.changed();
    try {
      const attachments: Record<string, Attachment[]> = {};
      for (const file of files) (attachments[file.question] ??= []).push(await this.upload(entry, file));
      // Noted first: whatever ends this window now, the next one says that it may have been sent.
      this.change(entry, { unsure: true }); this.save(id);
      try { await send(only, attachments); } catch (cause) {
        if (this.port.refused(cause)) { const { unsure: _, ...stored } = entry.stored; entry.stored = stored; this.save(id); }
        // The server may have the files of an answer whose receipt was lost.
        else for (const file of files) entry.uploads.delete(file.key);
        throw cause;
      }
      for (const file of files) { entry.uploads.delete(file.key); entry.errors.delete(file.key); this.unlink(this.fileName(id, file.key)); }
      const { unsure: _, ...stored } = entry.stored, sent = new Set(files.map(({ key }) => key));
      entry.stored = { ...stored, files: stored.files.filter(({ key }) => !sent.has(key)), answers: question === undefined ? {} : { ...stored.answers, [question]: {} } }; entry.revision = ++this.revisions;
      // After a side question the card stays, and its view goes on with this revision.
      if (question === undefined && isEmpty(entry.stored)) this.remove(ref); else if (isEmpty(entry.stored)) this.unlink(`${id}.json`); else this.save(id);
    } finally { entry.sending = false; entry.view = undefined; this.port.changed(); }
  }
  /** The typed text went out without the files, which the card without fork features cannot send. */
  textSent(ref: AnswerRef): void { const id = idOf(ref), entry = this.held.get(id); if (!entry) return; if (!entry.stored.files.length) { this.remove(ref); return; } entry.revision = ++this.revisions; this.change(entry, { answers: {} }); this.save(id); }
  /** For the message box: each question with what was typed, chosen and attached. */
  forMessage(ref: AnswerRef): { readonly revision: number; readonly text: string; readonly files: ReadonlyArray<HeldFile & { readonly base64: string }> } {
    const entry = this.held.get(idOf(ref));
    if (!entry || entry.sending) throw new Error("This answer is no longer here.");
    const { answers, asked, files } = entry.stored;
    const text = [...new Set([...Object.keys(answers), ...files.map(({ question }) => question)])].flatMap((id) => {
      const { customAnswer, selectedOptionValues } = answers[id] ?? {}, own = [selectedOptionValues?.length ? `Chosen: ${selectedOptionValues.join(", ")}` : "", customAnswer?.trim() ?? ""].filter(Boolean);
      return own.length || files.some(({ question }) => question === id) ? [[(asked[id] ?? "").trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n"), ...own].join("\n\n")] : [];
    }).join("\n\n");
    return { revision: entry.revision, text, files: files.map((file) => ({ ...file, base64: Buffer.from(this.bytes(ref, file.key)).toString("base64") })) };
  }
  remove(ref: AnswerRef): void {
    const id = idOf(ref), entry = this.held.get(id);
    if (!entry) return;
    for (const { key } of entry.stored.files) { this.release(entry, key); this.unlink(this.fileName(id, key)); }
    clearTimeout(this.timers.get(id)); this.timers.delete(id); this.held.delete(id); this.unlink(`${id}.json`); this.port.changed();
  }
  removeThread(machine: string, threadId: string): void { for (const { stored } of [...this.held.values()]) if (stored.machine === machine && stored.threadId === threadId) this.remove(stored); }
}
