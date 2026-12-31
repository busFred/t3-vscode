import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as NodePath from "node:path";
import { join } from "node:path";
import { download } from "./machineFiles.js";

const FOLDER = "t3-vscode-pdf-", MAX_BYTES = 512 * 1024 * 1024;
/** What a file of that name is called on any system; the name can come from another person's message. */
export function pdfFileName(name: string): string {
  const stem = name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/^[.\s-]+|[.\s]+$/g, "").slice(0, 120);
  return `${stem || "attachment"}.pdf`;
}
/** The name of an attached PDF by the file it was opened from. The path alone says it, so it also holds after VS Code restored the tab. */
export function attachedPdfName(path: string, temp = tmpdir(), { basename, dirname, relative }: Pick<typeof NodePath, "basename" | "dirname" | "relative"> = NodePath): string | null {
  const folder = dirname(dirname(path)); return basename(folder).startsWith(FOLDER) && relative(temp, dirname(folder)) === "" ? basename(path) : null;
}
export interface AttachedPdf { readonly attachmentId: string; readonly name: string }
export interface PdfPort {
  /** Whether an extension shows PDFs in VS Code. Without one an editor would only say that the file is binary. */
  hasViewer(): boolean;
  open(path: string): PromiseLike<unknown>;
  openExternal(url: string): PromiseLike<unknown>;
}

/** Opens the PDFs of messages like files: a private copy on this computer, whichever machine the conversation runs on. */
export class AttachedPdfs {
  private root: Promise<string> | undefined;
  private readonly files = new Map<string, Promise<string>>();
  private readonly load: typeof download;
  constructor(load = download) { this.load = load; }
  async open({ attachmentId, name }: AttachedPdf, url: string, port: PdfPort): Promise<void> {
    if (!port.hasViewer()) { await port.openExternal(url); return; }
    const known = this.files.get(attachmentId), kept = known && await known.then(stat).catch(() => null) ? known : undefined;
    const file = kept ?? this.save(name, url); this.files.set(attachmentId, file);
    await port.open(await file);
  }
  private async save(name: string, url: string): Promise<string> {
    const read = await this.load(url, MAX_BYTES).catch(() => null); if (!read) throw new Error(`${name} could not be loaded. Try again.`);
    this.root = this.root?.then(async (root) => { await stat(root); return root; }).catch(() => mkdtemp(join(tmpdir(), FOLDER))) ?? mkdtemp(join(tmpdir(), FOLDER));
    // A folder for each, so that the tab has the file's own name.
    const folder = await mkdtemp(join(await this.root, "file-")), file = join(folder, pdfFileName(name));
    await writeFile(file, read.bytes, { mode: 0o600 }); return file;
  }
}
