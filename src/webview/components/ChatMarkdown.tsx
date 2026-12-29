/** T3 markdown/media presentation, with native file and external-link actions. */
import { SentMachineFile } from "./MachineFileChip";
import type { MachineFileRecord } from "../../shared/machineFiles";
import { Fragment, createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { normalizeMathMarkdown } from "../../shared/mathMarkdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import type { Root, RootContent } from "hast";
import { remarkKeepWindowsPaths } from "../../../vendor/shared/src/markdownWindowsPaths.ts";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { collectAssistantCitations, parseAssistantCitationHref } from "../../shared/messageCitations.js";
import { useActions } from "../actions";
import { AssistantCitationLink, AssistantCitationNumbersContext, citationKey } from "./AssistantCitationLink";
import { ChatMedia } from "./ChatMedia";
import { MermaidVisual } from "./MermaidVisual";
import { CodeBlock } from "./CodeBlock";
import { PseudocodeContext, PseudocodeVisual } from "./PseudocodeVisual";
import { FigureContext, FigureVisual, isFigureFence } from "./FigureVisual";
import { fenceLatexAlgorithms, pseudocodeSource } from "../../../vendor/shared/src/latexAlgorithms.ts";
import { MarkdownTable } from "./MarkdownTable";
import { codeBlockLanguage, isClosedCodeFence } from "../../shared/codeBlock";
import type { ChatAssetSource } from "../../shared/chatVisuals";
import { OrchestrationMessageContext, type ResponseContextRecord, type ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { type ChatAttachment } from "@t3tools/contracts/chatAttachment";
import { CpuIcon, ReplyIcon, MessagesSquareIcon } from "lucide-react";
import type { Root as MarkdownRoot, RootContent as MarkdownContent } from "mdast";
import { collectComposerModelMentions } from "@t3tools/client-runtime/composer-model-mentions";
import { useModelName } from "../modelNames";
import { parseUpdateLinkHref, UPDATE_LINK_PROTOCOL } from "@t3tools/shared/updateLinks";
import { parseComposerContextHref } from "@t3tools/shared/composerContextReferences";
import * as Schema from "effect/Schema";
import { InlineAttachment } from "./InlineAttachment";
import { sentPictures } from "../../shared/pictureLabels";
import { previewEquation } from "./EquationPreview";
import { splitMarkdownBlocks } from "../markdownBlocks";
import { JustifiedTextContext, useJustifiedText } from "../justifiedText/JustifiedText";
import { justifiedTree } from "../justifiedText/justifiedTree";
import { remarkEnableLeadingWhitespace, remarkKeepLeadingWhitespace } from "../../../vendor/shared/src/markdownLeadingWhitespace.ts";
const EMPTY_ATTACHMENTS: ReadonlyArray<Pick<ChatAttachment, "id" | "name" | "mimeType" | "sizeBytes">> = [];
const sanitizeSchema = { ...defaultSchema, tagNames: [...(defaultSchema.tagNames ?? []), "video", "audio", "source", "u"],
  attributes: { ...defaultSchema.attributes, code: [["className", /^language-./, "math-inline", "math-display"]], video: ["src", "controls", "poster"], audio: ["src", "controls"], source: ["src", "type"] },
  protocols: { ...defaultSchema.protocols, href: [...(defaultSchema.protocols?.href ?? []), "file", "t3-citation", "t3-context", UPDATE_LINK_PROTOCOL], src: [...(defaultSchema.protocols?.src ?? []), "file", "data", "t3-context"] } };
/**
 * Only a sent user message keeps the marker for spaces typed at a line start. Those spans show but are
 * neither selectable nor copied, so an assistant reply allowed to carry them could show one thing and
 * copy another (for example a line that looks commented out but copies as a live command).
 */
const userSanitizeSchema = { ...sanitizeSchema, attributes: { ...sanitizeSchema.attributes, span: [...(defaultSchema.attributes?.span ?? []), "dataLeadingWhitespace"] } };
type MarkdownScope = { readonly threadId: string; readonly assetSource: ChatAssetSource | undefined; readonly streaming: boolean; readonly inlineAttachment: (href: string | undefined, label?: string) => ReactNode };
/** The markdown a block was made from: only there can be seen whether a fence is closed. */
const BlockTextContext = createContext("");
const MarkdownScopeContext = createContext<MarkdownScope>({ threadId: "", assetSource: undefined, streaming: false, inlineAttachment: () => null });
// Element overrides must keep stable component identities. Recreating them on every
// render remounts media/diagrams, whose brief loading placeholders were measured by
// the virtualized transcript and left later rows drawn over the response.
const MODEL_HREF = "t3-context:model:";
/** A model named in a sent message, as the message box shows it. One this machine does not know stays as typed. */
function ModelLabel({ source }: { source: string }) {
  const [mention] = collectComposerModelMentions(source), nameOf = useModelName(), name = mention && nameOf(mention.model, mention.instanceId);
  return mention && name ? <span className="text-chip" title={`${mention.instanceId}/${mention.model}`}><CpuIcon size={12} aria-hidden="true" />{name}</span> : <>{source}</>;
}
function remarkModelMentions() {
  const labelled = (node: MarkdownContent): MarkdownContent[] => {
    if (node.type === "link" || node.type === "linkReference") return [node];
    if ("children" in node) { node.children = (node.children as MarkdownContent[]).flatMap(labelled) as typeof node.children; return [node]; }
    if (node.type !== "text") return [node];
    const parts: MarkdownContent[] = []; let at = 0;
    for (const { source, start, end } of collectComposerModelMentions(node.value)) {
      if (start > at) parts.push({ type: "text", value: node.value.slice(at, start) });
      parts.push({ type: "link", url: `${MODEL_HREF}${source}`, children: [{ type: "text", value: source }] }); at = end;
    }
    if (!at) return [node];
    if (at < node.value.length) parts.push({ type: "text", value: node.value.slice(at) });
    return parts;
  };
  return (tree: MarkdownRoot) => { tree.children = tree.children.flatMap(labelled); };
}
function fencedCode(code: string, language: string): string {
  const fence = "`".repeat(Math.max(2, ...[...code.matchAll(/`+/g)].map(([marks]) => marks.length)) + 1); return `${fence}${language}\n${code.replace(/\n$/, "")}\n${fence}`;
}
const components: Components = {
  span: ({ node: _node, className, children, ...props }) => className?.split(" ").includes("katex") ? <span {...props} className={className} tabIndex={0} role="math" aria-label="Preview equation" title="Click to preview; right-click to copy" onClick={(event) => previewEquation(event.currentTarget)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); previewEquation(event.currentTarget); } }}>{children}</span> : <span {...props} className={className}>{children}</span>,
  a: function MarkdownLink({ href, children }) {
    const run = useActions(); const { threadId, inlineAttachment } = useContext(MarkdownScopeContext), hasPages = useContext(FigureContext);
    const citation = href ? parseAssistantCitationHref(href) : null;
    if (citation) return <AssistantCitationLink citation={citation} />;
    if (href?.startsWith(MODEL_HREF)) return <ModelLabel source={href.slice(MODEL_HREF.length)} />;
    if (href?.startsWith("t3-context:")) return inlineAttachment(href) ?? <span>{children}</span>;
    if (href?.startsWith(`${UPDATE_LINK_PROTOCOL}:`)) return hasPages && parseUpdateLinkHref(href) ? <a href={href} onClick={(event) => { event.preventDefault(); void run("openUpdatePage", { href }); }}>{children}</a> : <a>{children}</a>;
    // Web links are left to the webview host, which prompts before opening. Calling openExternal as
    // well opened the browser immediately, racing that prompt and ignoring its answer.
    if (href && /^https?:\/\//i.test(href)) return <a href={href}>{children}</a>;
    return <a href={href} onClick={(event) => { event.preventDefault(); if (href) void run("openLink", { href, threadId }); }}>{children}</a>;
  },
  img: function MarkdownImage({ alt, src }) {
    const { threadId, assetSource, inlineAttachment } = useContext(MarkdownScopeContext);
    return src?.startsWith("t3-context:") ? inlineAttachment(src, alt) ?? <span>{alt || "Image"}</span> : src ? <ChatMedia src={src} alt={alt || "Image"} threadId={threadId} source={assetSource} /> : <span>{alt}</span>;
  },
  video: function MarkdownVideo({ src }) { const { threadId, assetSource } = useContext(MarkdownScopeContext); return src ? <ChatMedia src={src} alt="Video" kind="video" threadId={threadId} source={assetSource} /> : null; },
  audio: function MarkdownAudio({ src }) { const { threadId, assetSource } = useContext(MarkdownScopeContext); return src ? <ChatMedia src={src} alt="Audio" kind="audio" threadId={threadId} source={assetSource} /> : null; },
  pre: function MarkdownPre({ children, node }) {
    const { streaming } = useContext(MarkdownScopeContext), blockText = useContext(BlockTextContext), drawsPseudocode = useContext(PseudocodeContext), drawsFigures = useContext(FigureContext);
    const code = node?.children[0];
    if (code?.type === "element" && code.tagName === "code" && Array.isArray(code.properties.className) && code.properties.className.includes("language-mermaid")) {
      const diagram = code.children.map((child) => child.type === "text" ? child.value : "").join("");
      return <MermaidVisual source={diagram} streaming={streaming} />;
    }
    if (code?.type === "element" && code.tagName === "code") {
      const language = codeBlockLanguage(code.properties.className);
      const source = code.children.map((child) => child.type === "text" ? child.value : "").join(""), finished = !streaming || isClosedCodeFence(node, blockText, source);
      if (drawsFigures && isFigureFence(language)) return <FigureVisual source={source} copy={fencedCode(source, language!)} language={language!} finished={finished} />;
      const algorithm = drawsPseudocode ? pseudocodeSource({ language: language ?? "", code: source, text: blockText, start: node?.position?.start.offset, isClosed: finished }) : null;
      if (algorithm) return <PseudocodeVisual source={algorithm.latex} copy={algorithm.isFenced ? fencedCode(algorithm.latex, language!) : algorithm.latex} language={algorithm.isFenced ? language! : "latex"} finished={finished} />;
      return <CodeBlock code={source} finished={finished} {...(language ? { language } : {})} />;
    }
    return <pre>{children}</pre>;
  },
  table: ({ node: _node, ...props }) => <MarkdownTable {...props} />,
};
export const ChatMarkdown = memo(function ChatMarkdown({ text, threadId, source, assetSource, streaming = false, context, attachments = EMPTY_ATTACHMENTS }: {
  text: string; threadId: string; source?: { environmentId: string; threadId: string; messageId: string; author?: "user" }; assetSource?: ChatAssetSource; streaming?: boolean; context?: unknown; attachments?: ReadonlyArray<Pick<ChatAttachment, "id" | "name" | "mimeType" | "sizeBytes">>;
}) {
  const parsedContext = useMemo(() => { try { return context ? Schema.decodeUnknownSync(OrchestrationMessageContext)(context) : undefined; } catch { return undefined; } }, [context]);
  const citationNumbers = useMemo(() => { const numbers = new Map<string, number>(); for (const { citation } of collectAssistantCitations(text)) { const key = citationKey(citation); if (!numbers.has(key)) numbers.set(key, numbers.size + 1); } return numbers; }, [text]);
  const pictures = useMemo(() => sentPictures(text), [text]);
  const inlineAttachment = useCallback((href: string | undefined, label?: string) => {
    const reference = href ? parseComposerContextHref(href) : null;
    const record = reference ? parsedContext?.records.find((record) => record.contextId === reference.contextId && record.kind === reference.kind) : undefined;
    const attachment = record && "attachmentId" in record && typeof record.attachmentId === "string" ? attachments.find((attachment) => attachment.id === record.attachmentId) : undefined;
    if (record?.kind === "environment" && "file" in record && record.file) return <SentMachineFile record={record as MachineFileRecord} />;
    if (record?.kind === "thread" && "threadId" in record) return <SideChatReference record={record as ThreadContextRecord} />;
    if (record?.kind === "response" && "citation" in record) return <ResponseReplyReference record={record as ResponseContextRecord} />;
    return attachment ? <InlineAttachment attachment={attachment} threadId={threadId} source={assetSource} {...(reference?.kind === "image" ? { number: pictures.get(reference.contextId)?.number, words: label ?? "", index: attachments.indexOf(attachment) } : {})} /> : null;
  }, [pictures, parsedContext, attachments, threadId, assetSource]);
  const scope = useMemo(() => ({ threadId, assetSource, streaming, inlineAttachment }), [threadId, assetSource, streaming, inlineAttachment]);
  const drawsPseudocode = useContext(PseudocodeContext);
  // Algorithms without a fence get one first: markdown would take their backslashes, and the reading of equations their `\\(`.
  const blocks = useMemo(() => splitMarkdownBlocks(normalizeMathMarkdown(drawsPseudocode ? fenceLatexAlgorithms(text, streaming) : text)), [text, drawsPseudocode, streaming]);
  const liveTail = blocks[blocks.length - 1] ?? "";
  const shownTail = useThrottledTail(liveTail, streaming === true && liveTail.length > TAIL_THROTTLE_BYTES);
  const root = useRef<HTMLDivElement>(null), justified = useContext(JustifiedTextContext), [streamed] = useState(streaming);
  useJustifiedText(root, justified, streamed);
  return <MarkdownScopeContext.Provider value={scope}><AssistantCitationNumbersContext.Provider value={citationNumbers}><div ref={root} className="markdown" tabIndex={source ? -1 : undefined} data-citation-author={source?.author} data-assistant-citation-source={source?.messageId} data-assistant-citation-environment={source?.environmentId} data-assistant-citation-thread={source?.threadId}>{blocks.map((block, index) => <Fragment key={index}>{index ? "\n" : null}<MarkdownBlock text={index === blocks.length - 1 ? shownTail : block} user={source?.author === "user"} justified={justified} /></Fragment>)}</div></AssistantCitationNumbersContext.Provider></MarkdownScopeContext.Provider>;
});

function SideChatReference({ record }: { readonly record: ThreadContextRecord }) {
  const run = useActions();
  return <button type="button" className="reply-reference" title={record.title} onClick={() => { void run("openSessionTab", { threadId: record.threadId, environmentId: record.environmentId }); }}>
    <MessagesSquareIcon size={12} aria-hidden="true" /><span className="reply-reference-who">Side chat:</span><span className="reply-reference-text">{record.title}</span>
  </button>;
}

/** The response a sent message replies to (T3 0.1.10), whichever client sent it; opens that response like a quote's source. */
function ResponseReplyReference({ record }: { readonly record: ResponseContextRecord }) {
  const who = record.subagents?.length ? `Replying to ${record.subagents.map((subagent) => subagent.title).join(", ")}` : "Replying to";
  const opening = record.citation.text.replace(/\s+/g, " ").trim();
  return <button type="button" className="reply-reference" title={`${record.citation.text}\n\nOpen the response this replies to`} aria-label={`${who}: ${opening}. Open the response`}
    onClick={() => window.dispatchEvent(new CustomEvent("t3-open-citation", { detail: record.citation }))}>
    <ReplyIcon size={12} aria-hidden="true" /><span className="reply-reference-who">{who}</span><span className="reply-reference-text">{opening}</span>
  </button>;
}

/**
 * Hold a streaming reply's trailing block back to a fixed cadence once it is long.
 *
 * Earlier blocks are split off and memoized, but from the first list, quote, indented or HTML line
 * onwards the remainder stays one block, which is re-parsed in full on every update: measured at
 * about 7 ms at 1 KB and 40-55 ms at 8 KB, growing as the reply does.
 *
 * Only the tail's text lags, never the split rules or the block keys that keep media and diagrams
 * mounted. When streaming stops the live text is returned directly, so the finished reply is always
 * complete and never waits on a timer.
 */
const TAIL_THROTTLE_MS = 120;
const TAIL_THROTTLE_BYTES = 2048;
function useThrottledTail(text: string, throttle: boolean): string {
  const [shown, setShown] = useState(text);
  const lastAt = useRef(0);
  const throttling = useRef(false);
  useEffect(() => {
    // A tail that splits into a new paragraph drops under the threshold and stops being throttled.
    // Without resetting, the next tail to cross it would briefly render the previous block's text.
    if (!throttle) { throttling.current = false; return; }
    if (!throttling.current) { throttling.current = true; lastAt.current = Date.now(); setShown(text); return; }
    const wait = TAIL_THROTTLE_MS - (Date.now() - lastAt.current);
    if (wait <= 0) { lastAt.current = Date.now(); setShown(text); return; }
    const timer = setTimeout(() => { lastAt.current = Date.now(); setShown(text); }, wait);
    return () => clearTimeout(timer);
  }, [text, throttle]);
  return throttle ? shown : text;
}

// Markdown encodes backslashes as %5C. Convert only absolute drive links before
// sanitization treats the drive letter as a protocol. Keep the host's position suffix.
function windowsFileLinks() {
  function visit(node: Root | RootContent) {
    if (node.type === "element" && node.tagName === "a") {
      const href = node.properties.href;
      if (typeof href === "string" && /^\/?[a-z]:(?:[/\\]|%5c)/i.test(href)) {
        node.properties.href = "file:///" + href.replace(/^\//, "").replace(/\\|%5c/gi, "/");
      }
    }
    if ("children" in node) node.children.forEach(visit);
  }
  return visit;
}

// Sent messages keep the spaces typed at the start of a line (T3 0.1.11); replies keep CommonMark's reading.
const USER_REMARK_PLUGINS = [remarkGfm, remarkKeepWindowsPaths, remarkEnableLeadingWhitespace, remarkKeepLeadingWhitespace, remarkMath, remarkModelMentions];
const REPLY_REMARK_PLUGINS = [remarkGfm, remarkKeepWindowsPaths, remarkMath];
const justifyText = () => justifiedTree;
const MarkdownBlock = memo(function MarkdownBlock({ text, user, justified }: { text: string; user: boolean; justified: boolean }) {
  return <BlockTextContext.Provider value={text}><ReactMarkdown remarkPlugins={user ? USER_REMARK_PLUGINS : REPLY_REMARK_PLUGINS} rehypePlugins={[rehypeRaw, windowsFileLinks, [rehypeSanitize, user ? userSanitizeSchema : sanitizeSchema], [rehypeKatex, { strict: "ignore", trust: false, throwOnError: false }], ...(justified ? [justifyText] : [])]}
    urlTransform={(url, key) => url.startsWith("file:") || url.startsWith("t3-citation:") || url.startsWith("t3-context:") || url.startsWith(`${UPDATE_LINK_PROTOCOL}:`) || (key === "src" && /^data:(image|video|audio)\//i.test(url)) ? url : defaultUrlTransform(url)}
    components={components}>{text}</ReactMarkdown></BlockTextContext.Provider>;
});
