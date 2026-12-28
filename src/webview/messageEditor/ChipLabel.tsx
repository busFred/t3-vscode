import { memo, type ReactNode } from "react";
import { CircleDashedIcon, CpuIcon, FileIcon, FolderIcon, GlobeIcon, KeyRoundIcon, LinkIcon, MessagesSquareIcon, PencilIcon, ReplyIcon, SparklesIcon, QuoteIcon, type LucideIcon } from "lucide-react";
import { assistantCitationLabel } from "@t3tools/shared/assistantCitations";
import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import type { DraftAttachment } from "../../shared/composerAttachments";
import { assistantQuoteLabel, fileReferenceLabel, isRecordContext, type AssistantQuoteContext, type ComposerContext } from "../../shared/composerContext";
import type { AssistantCitation } from "../../shared/messageCitations";
import type { ComposerLink } from "@t3tools/client-runtime/composer-editor/links";
import { resolveMarkdownFileLink } from "@t3tools/shared/markdownLinks";
import { REFERENCE_NODE } from "../../shared/messageDocument";
import { MachineFileLabel } from "../components/MachineFileChip";
import type { MessageChip } from "./MessageField";

export interface ChipDraft {
  readonly contexts: ReadonlyArray<ComposerContext>;
  readonly attachments: ReadonlyArray<DraftAttachment>;
  readonly quoteNumbers: ReadonlyArray<number | undefined>;
  /** Changes with the machines and with where the chat runs. */
  readonly place: string;
  readonly locked: boolean;
  readonly modelName: (instanceId: string, model: string) => string | undefined;
  /** Only with fork features: without them a click on the quote itself opens its comment. */
  readonly onComment?: ((quote: AssistantQuoteContext) => void) | undefined;
}
/** Pressing a chip leaves the cursor where it is. A click is dealt with by the message box. */
const keepCursor = (event: React.MouseEvent) => event.preventDefault();
function Chip({ icon: Icon, name, title, className = "", spoken, quoted, children }: { readonly icon: LucideIcon; readonly name: string; readonly title?: string | undefined; readonly className?: string; readonly spoken?: string; readonly quoted?: boolean; readonly children?: ReactNode }) {
  return <span className={`text-chip ${className}`} title={title}><button type="button" className="context-label" aria-label={spoken} data-quoted={quoted || undefined} onMouseDown={keepCursor}><Icon size={12} aria-hidden="true" /><span className="context-label-text">{name}</span></button>{children}</span>;
}
const uploadState = (file: DraftAttachment) => file.pending ? <span className="attachment-state">Uploading…</span> : file.error ? <span className="attachment-state">Upload failed</span> : null;
const fileTitle = (file: DraftAttachment) => `${file.name} · ${formatAttachmentSize(file.sizeBytes, undefined, "en")}${file.error ? `\n${file.error}` : ""}`;

const webAddress = (destination: string): string | null => {
  try { const url = new URL(destination.startsWith("//") ? `https:${destination}` : destination); return /^https?:$/.test(url.protocol) ? url.href : null; } catch { return null; }
};
/** A link as its words. A click opens it, and Ctrl/Cmd+click shows its Markdown, as in T3 Code. What leads nowhere shows that at once. */
export function LinkChip({ link: { label, destination }, isMac, open, edit }: { readonly link: ComposerLink; readonly isMac: boolean; readonly open: (href: string) => void; readonly edit: () => void }) {
  // Which folder a file is in is the host's to say; here it only counts whether it is one.
  const web = webAddress(destination), href = web ?? (resolveMarkdownFileLink(destination, "/") ? destination : null), Icon = web ? GlobeIcon : href ? FileIcon : LinkIcon;
  return <button type="button" className="text-chip link-chip" aria-label={`Open ${destination}`} title={`${destination}\n${isMac ? "⌘" : "Ctrl"} and click to edit`} onMouseDown={keepCursor}
    onClick={(event) => { if (href && !(isMac ? event.metaKey : event.ctrlKey)) open(href); else edit(); }}><Icon size={12} aria-hidden="true" />{label}</button>;
}

/** What stands in the text for a file, a chat, a quote and so on. */
export const ChipLabel = memo(function ChipLabel({ chip, draft }: { readonly chip: MessageChip; readonly draft: ChipDraft }) {
  const { type, attrs } = chip.node, label = String(attrs.label ?? "");
  if (type.name === "composer-mention") return <Chip icon={FileIcon} name={String(attrs.path).split(/[/\\]/).filter(Boolean).at(-1) ?? String(attrs.path)} title={String(attrs.path)} />;
  if (type.name === "composer-secret") return <Chip icon={KeyRoundIcon} name={String(attrs.name)} title="Saved key" />;
  if (type.name === "composer-skill") return <Chip icon={SparklesIcon} name={String(attrs.skillLabel || attrs.skillName)} title={attrs.skillDescription ? String(attrs.skillDescription) : undefined} />;
  if (type.name === "composer-model") return <Chip icon={CpuIcon} name={draft.modelName(String(attrs.instanceId), String(attrs.model)) ?? String(attrs.model)} title={`${String(attrs.instanceId)}/${String(attrs.model)}`} />;
  if (type.name === "composer-citation") { const citation = attrs.citation as AssistantCitation; return <Chip icon={QuoteIcon} name={assistantCitationLabel(citation)} title={citation.text} quoted={!citation.comment} />; }
  if (type.name !== REFERENCE_NODE) return null;
  if (attrs.kind === "picture") {
    const file = draft.attachments.find(({ key }) => key === attrs.contextId); if (!file) return <Chip icon={CircleDashedIcon} name={label} />;
    return <button type="button" className={`text-chip picture-mark composer-attachment${file.error ? " attachment-failed" : ""}`} data-key={file.key} aria-haspopup="dialog" aria-label={`Picture ${file.number}${label ? `: ${label}` : ""}`} title={fileTitle(file)} onMouseDown={keepCursor}>
      <span className="picture-number">{file.number}</span>{file.previewUrl ? <img className="attachment-thumb" src={file.previewUrl} alt="" draggable={false} /> : null}<span className="attachment-name">{label || "Picture"}</span>{uploadState(file)}</button>;
  }
  if (attrs.kind === "file" || attrs.kind === "image") {
    const file = draft.attachments.find(({ contextId }) => contextId === attrs.contextId);
    if (file) return <span className={`text-chip composer-attachment${file.error ? " attachment-failed" : ""}`} data-key={file.key} title={fileTitle(file)}><FileIcon size={12} aria-hidden="true" /><span className="attachment-name">{file.name}</span>{uploadState(file)}</span>;
  }
  const index = draft.contexts.findIndex((entry) => entry.type === "file" ? attrs.kind === "editor-file" && entry.inlineText === attrs.contextId : isRecordContext(entry) ? entry.type === attrs.kind && entry.record.contextId === attrs.contextId : attrs.kind === "assistant-quote" && entry.contextId === attrs.contextId), context = draft.contexts[index];
  switch (context?.type) {
    case "file": return <Chip className="context-chip" icon={context.uri.endsWith("/") ? FolderIcon : FileIcon} name={context.uri.endsWith("/") && /^(?:\/|[a-z]:)/i.test(context.label) ? context.label.split("/").filter(Boolean).at(-1) ?? context.label : fileReferenceLabel(context)} title={context.text || context.path} />;
    case "environment": return <MachineFileLabel record={context.record} where={draft.place} />;
    case "thread": return <Chip className="context-chip" icon={MessagesSquareIcon} name={context.record.title} spoken={`Side chat: ${context.record.title}`} title={`Side chat: ${context.record.title}`} />;
    case "response": return <Chip className="context-chip reply-chip" icon={ReplyIcon} name={`${context.record.from === "user" ? "Replying to you: " : context.record.subagents?.length ? `Replying to ${context.record.subagents.map(({ title }) => title).join(", ")}: ` : "Replying to: "}${context.record.label}`} title={context.record.citation.text} />;
    case "assistant": {
      const { citation } = context, named = assistantQuoteLabel(citation, draft.quoteNumbers[index] ?? index + 1), hint = citation.comment === undefined ? "Comment on this quote" : "Edit the comment";
      return <Chip className="context-chip" icon={QuoteIcon} name={named.slice(1)} spoken={named} title={`${citation.text}${citation.comment ? `\nComment: ${citation.comment}` : ""}`} quoted={citation.comment === undefined}>
        {draft.onComment ? <button type="button" className="chip-comment" aria-label={hint} title={hint} disabled={draft.locked} onMouseDown={keepCursor} onClick={(event) => { event.stopPropagation(); draft.onComment!(context); }}><PencilIcon size={12} /></button> : null}
      </Chip>;
    }
    default: return <Chip className="unresolved" icon={CircleDashedIcon} name={label || String(attrs.source)} title="What this stood for is not in this draft any more" />;
  }
});
