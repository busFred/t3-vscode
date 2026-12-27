import { PROVIDER_SEND_TURN_MAX_IMAGE_BYTES } from "@t3tools/contracts/chatAttachment";
import { imageMimeType, isHeicImage } from "@t3tools/shared/image";
import { latestHostState } from "../latestHostState";
import { fileNameForMimeType } from "./fileName";

const JPEG = "image/jpeg";
const heic = (file: File) => isHeicImage({ name: file.name, mimeType: file.type }), kind = (file: File) => imageMimeType({ name: file.name, mimeType: file.type });
/** What the file will be once it is prepared, for its place in the message while that takes its time. */
export function plannedFile(file: File): { readonly name: string; readonly type: string; readonly size: number } {
  const name = file.name || "image.png";
  return heic(file) ? { name: fileNameForMimeType(name, JPEG), type: JPEG, size: Math.min(file.size, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) }
    : { name, type: kind(file) ?? file.type, size: kind(file) ? Math.min(file.size, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES) : file.size };
}
/** As in T3 Code: a picture is made at most 2000 pixels long and small enough to send, and a HEIC photo becomes a JPEG. Another file stays as it is. */
export async function prepareFile(file: File): Promise<File> {
  const type = kind(file); if (!heic(file) && type === null) return file;
  const { prepareImageForAttachment } = await import("./imageCompression");
  const source = type === null || file.type === type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
  const result = await prepareImageForAttachment(source, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES, { resize: latestHostState()?.resizePictures !== false });
  if (!result.ok) throw new Error(result.reason === "unreadable" ? `'${file.name}' could not be read as an image.` : `'${file.name}' is too large to attach, even after compression.`);
  return result.file;
}
