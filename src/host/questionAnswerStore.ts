/** Unsent answers to agents' questions, on disk until they are sent or stand in the message box. */
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hasAnswer, parseKeptAnswer, type KeptAnswer, type KeptAnswerFile } from "../shared/questionAnswers.js";
import { firstRequestId } from "../shared/reopenedQuestions.js";

export interface StoredAnswer extends KeptAnswer { readonly scope: string; readonly threadId: string; readonly requestId: string; readonly files: ReadonlyArray<KeptAnswerFile> }
const EMPTY: KeptAnswer & Pick<StoredAnswer, "files"> = { index: 0, answers: {}, questions: {}, files: [] };
const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 40);
const isFile = (value: unknown): value is KeptAnswerFile => typeof value === "object" && value !== null && ["key", "question", "name", "type"].every((field) => typeof (value as Record<string, unknown>)[field] === "string");

export class QuestionAnswerStore {
  private readonly records = new Map<string, StoredAnswer>();
  private readonly memoryFiles = new Map<string, Uint8Array>();
  private readonly directory: string | undefined;
  constructor(directory?: string) {
    this.directory = directory;
    if (!directory) return;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    for (const name of readdirSync(directory)) if (/^[a-f0-9]{40}\.json$/.test(name)) {
      try {
        const raw = JSON.parse(readFileSync(join(directory, name), "utf8")) as StoredAnswer, kept = parseKeptAnswer(raw);
        if (kept && [raw.scope, raw.threadId, raw.requestId].every((field) => typeof field === "string") && Array.isArray(raw.files) && raw.files.every(isFile))
          this.records.set(name.slice(0, -5), { ...kept, scope: raw.scope, threadId: raw.threadId, requestId: raw.requestId, files: raw.files });
      } catch { /* A damaged record stays where it is. */ }
    }
  }
  private id(scope: string, threadId: string, requestId: string): string { return hash(JSON.stringify([scope, threadId, firstRequestId(requestId)])); }
  private fileName(id: string, key: string): string { return `${id}-${hash(key)}.bin`; }
  private write(name: string, data: string | Uint8Array): void {
    const temporary = join(this.directory!, `${name}.${randomUUID()}.tmp`);
    writeFileSync(temporary, data, { mode: 0o600 }); renameSync(temporary, join(this.directory!, name));
  }
  private unlink(name: string): void { this.memoryFiles.delete(name); if (this.directory) { try { unlinkSync(join(this.directory, name)); } catch { /* Not there. */ } } }
  private put(id: string, record: StoredAnswer): void {
    // In memory first: a full disk must not lose what the window still has.
    if (!record.files.length && !hasAnswer(record.answers)) { this.records.delete(id); this.unlink(`${id}.json`); return; }
    this.records.set(id, record);
    if (this.directory) this.write(`${id}.json`, JSON.stringify(record));
  }
  get(scope: string, threadId: string, requestId: string): StoredAnswer | undefined { return this.records.get(this.id(scope, threadId, requestId)); }
  ofThread(scope: string, threadId: string): StoredAnswer[] { return [...this.records.values()].filter((record) => record.threadId === threadId && record.scope === scope); }
  save(scope: string, threadId: string, requestId: string, answer: KeptAnswer): void {
    const id = this.id(scope, threadId, requestId);
    this.put(id, { ...answer, scope, threadId, requestId: firstRequestId(requestId), files: this.records.get(id)?.files ?? [] });
  }
  keepFile(scope: string, threadId: string, requestId: string, file: KeptAnswerFile, bytes: Uint8Array): void {
    const id = this.id(scope, threadId, requestId), name = this.fileName(id, file.key);
    if (this.directory) this.write(name, bytes); else this.memoryFiles.set(name, bytes);
    const before = this.records.get(id) ?? { ...EMPTY, scope, threadId, requestId: firstRequestId(requestId) };
    this.put(id, { ...before, files: [...before.files.filter((entry) => entry.key !== file.key), { key: file.key, question: file.question, name: file.name, type: file.type }] });
  }
  dropFile(scope: string, threadId: string, requestId: string, key: string): void {
    const id = this.id(scope, threadId, requestId), record = this.records.get(id);
    if (!record?.files.some((file) => file.key === key)) return;
    this.put(id, { ...record, files: record.files.filter((file) => file.key !== key) }); this.unlink(this.fileName(id, key));
  }
  bytes(record: StoredAnswer, key: string): Uint8Array {
    const name = this.fileName(this.id(record.scope, record.threadId, record.requestId), key), kept = this.directory ? readFileSync(join(this.directory, name)) : this.memoryFiles.get(name);
    if (!kept) throw new Error("A file of this answer is no longer on this computer.");
    return kept;
  }
  remove(scope: string, threadId: string, requestId: string): void {
    const id = this.id(scope, threadId, requestId), record = this.records.get(id);
    this.records.delete(id); this.unlink(`${id}.json`);
    for (const file of record?.files ?? []) this.unlink(this.fileName(id, file.key));
  }
}
