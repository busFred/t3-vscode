import { mkdir, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import * as NodePath from "node:path";
import { join } from "node:path";
import { download } from "./machineFiles.js";

const MAX_BYTES = 512 * 1024 * 1024, UNUSED_MS = 7 * 24 * 60 * 60_000;
/** The form of an attachment's id, which names the folder of its copy. */
const ID = /^[a-z0-9_-]+$/i;
/** What a file of that name is called on any system; the name can come from another person's message. */
export function pdfFileName(name: string): string {
  const stem = name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^[.\s-]+|[.\s]+$/g, "").slice(0, 120);
  return `${stem || "attachment"}.pdf`;
}
/** The attached PDF whose copy this file is. The path alone says it, so it also holds after VS Code restored the tab. */
export function attachedPdfAt(path: string, folder: string, { relative, sep }: Pick<typeof NodePath, "relative" | "sep"> = NodePath): AttachedPdf | null {
  const [attachmentId = "", name, ...more] = relative(folder, path).split(sep); return name && !more.length && ID.test(attachmentId) ? { attachmentId, name } : null;
}
export interface AttachedPdf { readonly attachmentId: string; readonly name: string }
export interface PdfPort {
  /** Whether an extension shows PDFs in VS Code. Without one an editor would only say that the file is binary. */
  hasViewer(): boolean;
  open(path: string): PromiseLike<unknown>;
  openExternal(url: string): PromiseLike<unknown>;
}

/** Opens the PDFs of messages like files: a private copy on this computer, whichever machine the conversation runs on. `folder` is the extension's own, and holds nothing else. */
export class AttachedPdfs {
  readonly folder: string;
  private readonly loading = new Map<string, Promise<void>>();
  private readonly load: typeof download;
  constructor(folder: string, load = download) { this.folder = folder; this.load = load; }
  async open({ attachmentId, name }: AttachedPdf, url: string, port: PdfPort): Promise<void> {
    if (!port.hasViewer()) { await port.openExternal(url); return; }
    if (!ID.test(attachmentId)) throw new Error(`${name} could not be loaded.`);
    const file = join(this.folder, attachmentId, pdfFileName(name));
    const loading = this.loading.get(attachmentId) ?? this.save(file, name, url).finally(() => { this.loading.delete(attachmentId); });
    this.loading.set(attachmentId, loading); await loading;
    await port.open(file);
  }
  private async save(file: string, name: string, url: string): Promise<void> {
    if (!await stat(file).catch(() => null)) {
      const read = await this.load(url, MAX_BYTES).catch(() => null); if (!read) throw new Error(`${name} could not be loaded. Try again.`);
      await mkdir(NodePath.dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(`${file}.part`, read.bytes, { mode: 0o600 }); await rename(`${file}.part`, file);
    }
    await used(NodePath.dirname(file));
  }
  /** Removes the copies that no tab shows and nobody has opened for a week. `shown` are the files of the tabs; another window without a folder has the same `folder`, so its tabs count by that week. */
  async clean(shown: ReadonlyArray<string>, now = Date.now()): Promise<void> {
    const kept = new Set(shown.map((path) => attachedPdfAt(path, this.folder)?.attachmentId));
    for (const entry of await readdir(this.folder, { withFileTypes: true }).catch(() => [])) {
      if (!entry.isDirectory() || !ID.test(entry.name)) continue;
      const folder = join(this.folder, entry.name);
      if (kept.has(entry.name)) { await used(folder).catch(() => undefined); continue; }
      const found = await stat(folder).catch(() => null);
      if (found && now - found.mtimeMs > UNUSED_MS && !this.loading.has(entry.name)) await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
const used = (folder: string) => { const now = new Date(); return utimes(folder, now, now); };
