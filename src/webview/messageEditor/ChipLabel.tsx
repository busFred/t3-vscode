import { memo, useMemo, useState, type ReactNode } from "react";
import { CircleDashedIcon, CpuIcon, FileIcon, FolderIcon, GlobeIcon, KeyRoundIcon, LinkIcon, MessagesSquareIcon, PencilIcon, ReplyIcon, SparklesIcon, QuoteIcon, type LucideIcon } from "lucide-react";
import { ASSISTANT_CITATION_MAX_COMMENT_LENGTH } from "@t3tools/contracts/assistantCitations";
import { PICTURE_WORDS_MAX_CHARS } from "@t3tools/shared/composerContextReferences";
import { formatAttachmentSize } from "@t3tools/client-runtime/state/attachments";
import type { DraftAttachment } from "../../shared/composerAttachments";
import { assistantQuoteLabel, fileReferenceLabel, isRecordContext, type ComposerContext } from "../../shared/composerContext";
import type { AssistantCitation } from "../../shared/messageCitations";
import type { ComposerLink } from "@t3tools/client-runtime/composer-editor/links";
import { resolveMarkdownFileLink } from "@t3tools/shared/markdownLinks";
import { REFERENCE_NODE } from "../../shared/messageDocument";
import { cleanWords, isGiven } from "../../shared/pictureLabels";
import { formattedCommentWords, shortQuote } from "../../shared/quoteWords";
import { MachineFileLabel } from "../components/MachineFileChip";
import { useHoldsIncoming } from "../openFields";
import { LabelWords, NO_BREAK, WordsCount } from "./LabelWords";
import type { MessageChip } from "./MessageField";

export interface ChipDraft {
  readonly contexts: ReadonlyArray<ComposerContext>;
  readonly attachments: ReadonlyArray<DraftAttachment>;
  readonly quoteNumbers: ReadonlyArray<number | undefined>;
  /** Changes with the machines and with where the chat runs. */
  readonly place: string;
  readonly locked: boolean;
  readonly modelName: (instanceId: string, model: string) => string | undefined;
  /** The window with the big field: of a picture's description or a quote's comment. */
  readonly openBox: (chip: MessageChip) => void;
}
/** Pressing a chip leaves the cursor where it is. A click is dealt with by the message box. */
const keepCursor = (event: React.MouseEvent) => event.preventDefault();
function Chip({ icon: Icon, name, title, className = "", spoken }: { readonly icon: LucideIcon; readonly name: string; readonly title?: string | undefined; readonly className?: string; readonly spoken?: string }) {
  return <span className={`text-chip ${className}`} title={title}><button type="button" className="context-label" aria-label={spoken} onMouseDown={keepCursor}><Icon size={12} aria-hidden="true" /><span className="context-label-text">{name}</span></button></span>;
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

/** `always`: a label without words has only its name to show, so its pencil is there without the pointer too. */
function Pencil({ hint, always, chip, draft }: { readonly hint: string; readonly always: boolean; readonly chip: MessageChip; readonly draft: ChipDraft }) {
  return <button type="button" className="chip-comment" data-always={always || undefined} aria-label={hint} aria-haspopup="dialog" title={hint} disabled={draft.locked} onMouseDown={keepCursor} onClick={(event) => { event.stopPropagation(); draft.openBox(chip); }}><PencilIcon size={12} /></button>;
}
/** A picture's name in the text. Words of the user's own are a part of the sentence, so they wrap with it and are edited where they stand. */
function PictureLabel({ chip, file, label, draft }: { readonly chip: MessageChip; readonly file: DraftAttachment; readonly label: string; readonly draft: ChipDraft }) {
  const [editing, setEditing] = useState(false), name = `text-chip picture-mark composer-attachment${file.error ? " attachment-failed" : ""}`, spoken = `Picture ${file.number}${label ? `: ${label}` : ""}`;
  useHoldsIncoming(editing);
  const front = (join: string) => <><span className="picture-number">{file.number}</span>{join}{file.previewUrl ? <><img className="attachment-thumb" src={file.previewUrl} alt="" draggable={false} />{join}</> : null}</>;
  if (!editing && !isGiven(file, label)) return <button type="button" className={name} data-key={file.key} aria-haspopup="dialog" aria-label={spoken} title={fileTitle(file)} onMouseDown={keepCursor}>
    {front("")}<span className="attachment-name">{label || "Picture"}</span>{uploadState(file)}<PencilIcon className="label-pencil" size={12} aria-hidden="true" /></button>;
  return <span className={`${name} words-label`} role="group" data-key={file.key} aria-label={spoken} title={editing ? undefined : fileTitle(file)}>
    {front(NO_BREAK)}<span className="attachment-name"><LabelWords words={label} asStored={cleanWords} maxLength={PICTURE_WORDS_MAX_CHARS} label="Description" edits={chip.edits} onEditing={setEditing} /></span>
    {editing ? <WordsCount length={label.length} max={PICTURE_WORDS_MAX_CHARS} /> : null}{uploadState(file)}{NO_BREAK}<Pencil hint="Edit description" always={!label} chip={chip} draft={draft} /></span>;
}
const trimmed = (comment: string) => comment.trim();
/** The quoted words in short, then what the user says about them. `named`: the quote with its number, as the sent message shows it. */
function QuoteLabel({ chip, citation, named, draft }: { readonly chip: MessageChip; readonly citation: AssistantCitation; readonly named?: { readonly number: number; readonly spoken: string }; readonly draft: ChipDraft }) {
  const [editing, setEditing] = useState(false), comment = citation.comment ?? "", formatted = useMemo(() => comment ? formattedCommentWords(comment) : null, [comment]);
  useHoldsIncoming(editing);
  return <span className="text-chip context-chip words-label" role="group" title={editing ? undefined : `${citation.text}${comment ? `\nComment: ${comment}` : ""}`}>
    <button type="button" className="context-label" aria-label={named?.spoken ?? citation.text} data-quoted onMouseDown={keepCursor}><QuoteIcon size={12} aria-hidden="true" /><span className="context-label-text">{named ? `${named.number} ` : ""}“{shortQuote(citation.text)}”</span></button>
    {editing || comment && formatted === null ? <LabelWords words={comment} asStored={trimmed} maxLength={ASSISTANT_CITATION_MAX_COMMENT_LENGTH} label="Comment on the quote" edits={chip.edits} onEditing={setEditing} /> : comment ? <span className="label-said" dir="auto">{formatted}</span> : null}
    {editing ? <WordsCount length={comment.length} max={ASSISTANT_CITATION_MAX_COMMENT_LENGTH} /> : null}{NO_BREAK}<Pencil hint={comment ? "Edit the comment" : "Comment on this quote"} always={!comment} chip={chip} draft={draft} /></span>;
}

/** What stands in the text for a file, a chat, a quote and so on. */
export const ChipLabel = memo(function ChipLabel({ chip, draft }: { readonly chip: MessageChip; readonly draft: ChipDraft }) {
  const { type, attrs } = chip.node, label = String(attrs.label ?? "");
  if (type.name === "composer-mention") return <Chip icon={FileIcon} name={String(attrs.path).split(/[/\\]/).filter(Boolean).at(-1) ?? String(attrs.path)} title={String(attrs.path)} />;
  if (type.name === "composer-secret") return <Chip icon={KeyRoundIcon} name={String(attrs.name)} title="Saved key" />;
  if (type.name === "composer-skill") return <Chip icon={SparklesIcon} name={String(attrs.skillLabel || attrs.skillName)} title={attrs.skillDescription ? String(attrs.skillDescription) : undefined} />;
  if (type.name === "composer-model") return <Chip icon={CpuIcon} name={draft.modelName(String(attrs.instanceId), String(attrs.model)) ?? String(attrs.model)} title={`${String(attrs.instanceId)}/${String(attrs.model)}`} />;
  if (type.name === "composer-citation") return <QuoteLabel chip={chip} citation={attrs.citation as AssistantCitation} draft={draft} />;
  if (type.name !== REFERENCE_NODE) return null;
  if (attrs.kind === "picture") {
    const file = draft.attachments.find(({ key }) => key === attrs.contextId);
    return file ? <PictureLabel chip={chip} file={file} label={label} draft={draft} /> : <Chip icon={CircleDashedIcon} name={label} />;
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
    case "assistant": { const { citation } = context, number = draft.quoteNumbers[index] ?? index + 1; return <QuoteLabel chip={chip} citation={citation} named={{ number, spoken: assistantQuoteLabel(citation, number) }} draft={draft} />; }
    default: return <Chip className="unresolved" icon={CircleDashedIcon} name={label || String(attrs.source)} title="What this stood for is not in this draft any more" />;
  }
});
