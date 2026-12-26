import { ImageIcon, FileIcon } from "lucide-react";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import type { ChatAssetSource } from "../../shared/chatVisuals";
import { openVisual, useChatAsset } from "./ChatMedia";
import { useActions } from "../actions";

export function InlineAttachment({ attachment, threadId, source, number, words, index }: { attachment: Pick<ChatAttachment, "id" | "name" | "mimeType" | "sizeBytes">; threadId: string; source?: ChatAssetSource | undefined; number?: number | undefined; words?: string; index?: number }) {
  const run = useActions();
  const { asset, error, retry } = useChatAsset(threadId, source, { kind: "attachment", attachmentId: attachment.id });
  const image = attachment.mimeType.startsWith("image/");
  const label = words === undefined ? attachment.name : words || "Picture";
  return <button type="button" className={number === undefined ? "inline-attachment" : "inline-attachment picture"} aria-label={`${image ? "Preview" : "Open"} attachment ${words || attachment.name}`} title={error ?? attachment.name} disabled={!asset && !error} onClick={() => {
    if (error) { retry(); return; }
    if (!asset) return;
    if (image) openVisual({ title: words || attachment.name, src: asset.url });
    else void run("openLink", { href: asset.url });
  }}>{number !== undefined ? <span className="picture-number" aria-hidden="true">{number}</span> : image ? <ImageIcon size={12} /> : <FileIcon size={12} />}{number === undefined ? label : <span className="picture-words" data-attachment={index}>{label}</span>}{error ? " · Retry" : ""}</button>;
}
