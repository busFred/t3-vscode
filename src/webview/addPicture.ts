import { imagePngBlob } from "./imageClipboard";

/** "Add to chat" on a picture: into the answer of the open question, else into the message. */
export async function addPictureToChat(src: string, name: string): Promise<void> {
  const file = new File([await imagePngBlob(src)], `${name.replace(/^.*[\\/]/, "").replace(/\.\w{1,5}$/, "") || "image"}.png`, { type: "image/png" });
  // Whoever takes it prevents the default.
  const taken = (type: string) => !window.dispatchEvent(new CustomEvent(type, { detail: file, cancelable: true }));
  if (!taken("t3-add-to-answer") && !taken("t3-add-to-message")) throw new Error("No chat is open for it.");
}
