/** Reads a file of a connected machine with this computer's own access to it. The chat's server never reaches the other one. */
import type { T3Client } from "./t3Client.js";
import { machineFileName, machineFilePath, type MachineFileRecord, type MachineFileState } from "../shared/machineFiles.js";

export type FileCalls = Partial<Pick<T3Client, "pathMetadata" | "createAssetUrl">>;
interface Found { readonly state: MachineFileState; readonly mimeType?: string }
const DOWNLOAD_TIMEOUT_MS = 120_000;

/** `limit`: the largest attachment that the chat's own server takes. */
export async function machineFileState(calls: FileCalls, { file }: MachineFileRecord, limit: number): Promise<Found> {
  if (file.kind === "directory") return { state: "folder" };
  if (!calls.pathMetadata) throw new Error(`Update T3 Code on ${file.machine} to use its files.`);
  const [entry] = await calls.pathMetadata([machineFilePath(file)]);
  if (!entry) return { state: "missing" };
  const size = entry.byteLength ?? 0;
  return { state: entry.kind !== "file" ? "folder" : size > limit ? "large" : size === 0 ? "empty" : "copied", ...(entry.mimeType ? { mimeType: entry.mimeType } : {}) };
}
/** Its bytes as they are now; undefined when the agent gets only its path. */
export async function readMachineFile(calls: FileCalls, record: MachineFileRecord, limit: number): Promise<{ readonly bytes: Uint8Array; readonly mimeType: string } | undefined> {
  const { file } = record, { state, mimeType } = await machineFileState(calls, record, limit), name = machineFileName(file);
  if (state === "missing") throw new Error(`${name} is no longer on ${file.machine}.`);
  if (state !== "copied") return undefined;
  const { url } = await calls.createAssetUrl!({ _tag: "draft-workspace-file", cwd: file.cwd, path: file.path, disposition: "attachment" });
  const read = await download(url, limit).catch(() => null);
  if (!read) throw new Error(`${name} could not be copied from ${file.machine}. Try again.`);
  return { bytes: read.bytes, mimeType: mimeType ?? (read.type || "application/octet-stream") };
}
/** Stops at `limit`, as the file may have grown since it was measured. */
export async function download(url: string, limit: number): Promise<{ readonly bytes: Uint8Array; readonly type: string }> {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}).`);
  const parts: Uint8Array[] = []; let size = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > limit) throw new Error("The file grew past the limit.");
    parts.push(part);
  }
  if (!size) throw new Error("The file is empty now.");
  return { bytes: Buffer.concat(parts), type: response.headers.get("content-type")?.split(";")[0]?.trim() ?? "" };
}
