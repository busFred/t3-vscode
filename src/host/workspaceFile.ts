/**
 * The `.code-workspace` file of a T3 Code workspace. Only its folder list follows T3 Code: settings, comments and every
 * other line stay byte for byte, and so does a folder the person added in VS Code. Nothing of it goes to T3 Code.
 */
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

const EXTENSION = ".code-workspace", MANAGED = "t3-folders.json", ID = /^[a-zA-Z0-9-]{1,64}$/;

export interface WorkspaceFolder { readonly name: string; readonly folder: string }
type Entry = { readonly path?: unknown; readonly uri?: unknown; readonly name?: unknown };

/** Skips strings and comments, which can hold anything. */
function skip(text: string, at: number): number {
  if (text[at] === '"') { for (at++; at < text.length && text[at] !== '"'; at++) if (text[at] === "\\") at++; return at + 1; }
  if (text.startsWith("//", at)) { const end = text.indexOf("\n", at); return end < 0 ? text.length : end; }
  if (text.startsWith("/*", at)) { const end = text.indexOf("*/", at + 2); return end < 0 ? text.length : end + 2; }
  return at;
}
/** VS Code's own reader takes comments and commas before a closing bracket. */
function parseLoose(text: string): unknown {
  let plain = "";
  for (let at = 0; at < text.length;) {
    const next = skip(text, at);
    if (next === at) { plain += text[at++]; continue; }
    if (text[at] === '"') plain += text.slice(at, next); else plain += " ";
    at = next;
  }
  let clean = "";
  for (let at = 0; at < plain.length;) {
    const next = skip(plain, at);
    if (next > at) { clean += plain.slice(at, next); at = next; continue; }
    if (plain[at] !== "," || !/^,\s*[\]}]/.test(plain.slice(at, at + 200))) clean += plain[at];
    at++;
  }
  return JSON.parse(clean);
}
/** Where the value of the top-level `folders` stands. */
function foldersAt(text: string): { readonly start: number; readonly end: number } | null {
  let depth = 0;
  for (let at = 0; at < text.length;) {
    const next = skip(text, at);
    if (next === at) { if ("[{".includes(text[at]!)) depth++; else if ("]}".includes(text[at]!)) depth--; at++; continue; }
    const isKey = depth === 1 && text.slice(at, next) === '"folders"';
    at = next;
    if (!isKey) continue;
    let start = at;
    while (start < text.length && (/\s/.test(text[start]!) || skip(text, start) > start)) start = Math.max(start + 1, skip(text, start));
    if (text[start] !== ":") continue;
    for (start++; /\s/.test(text[start] ?? "") || (text[start] === "/" && skip(text, start) > start);) start = Math.max(start + 1, skip(text, start));
    if (text[start] !== "[") return null;
    let nested = 0;
    for (let end = start; end < text.length;) {
      const after = skip(text, end);
      if (after > end) { end = after; continue; }
      if ("[{".includes(text[end]!)) nested++; else if ("]}".includes(text[end]!) && --nested === 0) return { start, end: end + 1 };
      end++;
    }
    return null;
  }
  return null;
}

const samePath = (path: string) => process.platform === "win32" ? path.toLowerCase() : path;
/**
 * `text` with T3 Code's folders. `managed` are the paths written before: a folder that is in neither list was added by
 * hand and stays. Folders keep their place, because VS Code restarts its extensions when the first one changes.
 */
export function withFolders(text: string | undefined, directory: string, folders: ReadonlyArray<WorkspaceFolder>, managed: ReadonlyArray<string>): string {
  const entry = ({ folder }: WorkspaceFolder): Entry => ({ path: folder });
  if (text === undefined) return `${JSON.stringify({ folders: folders.map(entry), settings: {} }, null, 2)}\n`;
  let parsed: unknown;
  try { parsed = parseLoose(text); } catch { throw new Error("The workspace file is not valid. Correct or delete it, then try again."); }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("The workspace file is not valid. Correct or delete it, then try again.");
  const listed = (parsed as { folders?: unknown }).folders, present: ReadonlyArray<Entry> = Array.isArray(listed) ? listed.filter((item) => typeof item === "object" && item !== null) : [];
  const pathOf = (item: Entry) => typeof item.path === "string" ? samePath(resolve(directory, item.path)) : undefined;
  const wanted = new Map(folders.map((folder) => [samePath(resolve(folder.folder)), folder])), before = new Set(managed.map((path) => samePath(resolve(path))));
  const kept = present.filter((item) => { const path = pathOf(item); return path === undefined || wanted.has(path) || !before.has(path); });
  const there = new Set(kept.map(pathOf));
  const added = [...wanted].flatMap(([path, folder]) => there.has(path) ? [] : [entry(folder)]);
  if (!added.length && kept.length === present.length && Array.isArray(listed)) return text;
  const value = JSON.stringify([...kept, ...added], null, 2).replaceAll("\n", "\n  "), at = foldersAt(text);
  if (at) return text.slice(0, at.start) + value + text.slice(at.end);
  if (listed !== undefined) throw new Error("The workspace file has a folder list VS Code cannot read. Correct or delete it, then try again.");
  let brace = 0;
  while (text[brace] !== "{") brace = Math.max(brace + 1, skip(text, brace));
  return `${text.slice(0, brace + 1)}\n  "folders": ${value}${Object.keys(parsed).length ? "," : "\n"}${text.slice(brace + 1)}`;
}

function folderPaths(text: string, directory: string): string[] {
  const { folders } = parseLoose(text) as { folders?: unknown };
  return Array.isArray(folders) ? folders.flatMap((item: Entry | null) => typeof item?.path === "string" ? [samePath(resolve(directory, item.path))] : []) : [];
}
/** A name a file can have on every system; VS Code shows it as the window's title. */
export function workspaceFileName(name: string): string {
  const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 80).trim();
  return `${!clean || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? "Workspace" : clean}${EXTENSION}`;
}
/** Which workspace a window's file belongs to. */
export function workspaceIdOf(root: string, file: string | undefined): string | undefined {
  if (!file?.endsWith(EXTENSION)) return undefined;
  const directory = dirname(resolve(file)), id = basename(directory);
  return ID.test(id) && samePath(dirname(directory)) === samePath(resolve(root)) ? id : undefined;
}
async function replace(file: string, text: string): Promise<void> {
  const next = `${file}.${process.pid}.tmp`;
  await writeFile(next, text); await rename(next, file);
}
/**
 * Brings the workspace's file in line and says where it is. The folder is named by the id and the file by the name the
 * workspace had at first: VS Code keeps a window's open editors and layout by this path, so it never moves.
 */
export async function writeWorkspaceFile(root: string, workspace: { readonly id: string; readonly name: string; readonly folders: ReadonlyArray<WorkspaceFolder> }): Promise<{ readonly file: string; readonly changed: boolean }> {
  if (!ID.test(workspace.id)) throw new Error("This workspace has an id that cannot be a folder name.");
  const directory = join(root, workspace.id);
  await mkdir(directory, { recursive: true });
  const existing = (await readdir(directory)).filter((name) => name.endsWith(EXTENSION)).sort()[0];
  const file = join(directory, existing ?? workspaceFileName(workspace.name)), text = existing ? await readFile(file, "utf8") : undefined;
  const managed: unknown = await readFile(join(directory, MANAGED), "utf8").then(JSON.parse).catch(() => []);
  const paths = Array.isArray(managed) ? managed.filter((path): path is string => typeof path === "string") : [], folders = workspace.folders.map(({ folder }) => folder);
  const next = withFolders(text, directory, workspace.folders, paths);
  // Only what is written here is T3 Code's to take out again: a folder that stood there before was added by hand, whoever else wants it.
  const there = text === undefined ? new Set<string>() : new Set(folderPaths(text, directory)), keyed = (path: string) => samePath(resolve(path)), known = new Set(paths.map(keyed));
  const own = folders.filter((path) => !there.has(keyed(path)) || known.has(keyed(path)));
  // The list first: a folder written without being noted here would count as added by hand and never leave.
  if (next !== text) { await replace(join(directory, MANAGED), JSON.stringify([...new Set([...own, ...paths])])); await replace(file, next); }
  if (next !== text || JSON.stringify(own) !== JSON.stringify(paths)) await replace(join(directory, MANAGED), JSON.stringify(own));
  return { file, changed: next !== text };
}
