import type { ComposerClipboard } from "../shared/composerClipboard";

/** Goes out synchronously with the event, which is the part that always works. */
export function writeComposerClipboard(event: ClipboardEvent, clip: ComposerClipboard): boolean {
  if (!event.clipboardData) return false;
  event.preventDefault();
  event.clipboardData.setData("text/plain", clip.plain); event.clipboardData.setData("text/html", clip.html);
  return true;
}
