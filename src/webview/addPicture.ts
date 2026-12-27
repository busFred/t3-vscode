import { imagePngBlob } from "./imageClipboard";

/**
 * "Add to chat" on a picture: into the answer of the open question, else into the message. Whoever takes it does so now, before the
 * picture is ready, so it lands where the user was when they clicked.
 */
export async function addPictureToChat(src: string, name: string): Promise<void> {
  const file = imagePngBlob(src).then((blob) => new File([blob], `${name.replace(/^.*[\\/]/, "").replace(/\.\w{1,5}$/, "") || "image"}.png`, { type: "image/png" }));
  // Whoever takes it prevents the default.
  const taken = (type: string) => !window.dispatchEvent(new CustomEvent(type, { detail: file, cancelable: true }));
  const found = taken("t3-add-to-answer") || taken("t3-add-to-message");
  await file;
  if (!found) throw new Error("No chat is open for it.");
}
