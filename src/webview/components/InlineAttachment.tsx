import { ImageIcon, FileIcon } from "lucide-react";
import type { ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { isPdf, type ChatAssetSource } from "../../shared/chatVisuals";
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
    if (source && isPdf(attachment)) void run("openAttachedPdf", { threadId, ...source, attachmentId: attachment.id, name: attachment.name });
    else if (image) openVisual({ title: words || attachment.name, src: asset.url });
    else void run("openLink", { href: asset.url });
  }}>{number !== undefined ? <span className="picture-number" aria-hidden="true">{number}</span> : image ? <ImageIcon size={12} /> : <FileIcon size={12} />}{number === undefined ? label : <span className="picture-words" data-attachment={index}>{label}</span>}{error ? " · Retry" : ""}</button>;
}

/** A file of a message that is no picture, sound or video. A PDF opens in VS Code; of the others only the name is shown. */
export function AttachedFile({ file, threadId, source, className }: { readonly file: { readonly id: string; readonly name: string; readonly mimeType: string }; readonly threadId: string; readonly source: ChatAssetSource | undefined; readonly className?: string }) {
  const run = useActions(), shown = <><FileIcon size={className ? 13 : 12} />{className ? <span>{file.name}</span> : file.name}</>;
  return source && isPdf(file) ? <button type="button" className={`attached-pdf${className ? ` ${className}` : ""}`} aria-label={`Open attachment ${file.name}`} title={file.name} onClick={() => { void run("openAttachedPdf", { threadId, ...source, attachmentId: file.id, name: file.name }); }}>{shown}</button>
    : <span className={className} title={className ? file.name : undefined}>{shown}</span>;
}
