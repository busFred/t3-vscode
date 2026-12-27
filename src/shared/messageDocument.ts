/**
 * The message as the editor holds it. The draft stays Markdown text, exactly as it is stored and sent; this only turns it into the editor's
 * document and back. Pictures (`[Image 2: words]`) and files from the editor (`@name.ts:3`) are forms of this extension that T3 Code's parser
 * does not know, so they go through it as references it does know and get their own text back.
 */
import type { Node as DocumentNode, Schema } from "@tiptap/pm/model";
import { formatInlineContextReference } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import { buildDocJson, serializeEditorDoc, type SkillMeta } from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import type { DraftAttachment } from "./composerAttachments.js";
import type { ComposerContext } from "./composerContext.js";
import { fileReferenceOccurrences } from "./references.js";
import { pictureLabels } from "./pictureLabels.js";

export const REFERENCE_NODE = "composer-context-reference";
export interface MessageParts {
  readonly contexts: ReadonlyArray<ComposerContext>;
  readonly attachments: ReadonlyArray<DraftAttachment>;
  readonly skill?: (name: string) => SkillMeta | null;
  readonly model?: (instanceId: string, model: string) => boolean;
}
interface OwnReference { readonly start: number; readonly end: number; readonly attrs: { readonly kind: "picture" | "editor-file"; readonly contextId: string; readonly label: string; readonly source: string } }
/** What stands in the text in a form of this extension's own. */
export function ownReferences(text: string, { contexts, attachments }: MessageParts): OwnReference[] {
  const pictures = pictureLabels(text, attachments).map(({ start, end, file, words }) => ({ start, end, attrs: { kind: "picture" as const, contextId: file.key, label: words, source: text.slice(start, end) } }));
  const files = fileReferenceOccurrences(text, contexts).filter((file) => !pictures.some((picture) => picture.start < file.end && file.start < picture.end))
    .map(({ start, end, context }) => ({ start, end, attrs: { kind: "editor-file" as const, contextId: context.inlineText!, label: context.inlineText!, source: text.slice(start, end) } }));
  return [...pictures, ...files].sort((a, b) => a.start - b.start);
}
type Json = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Json[] };
const STAND_IN = /\[own\]\(t3-context:\/\/v1\/file\/own_(\d+)_own\)/g;
const standIn = (index: number) => formatInlineContextReference({ kind: "file", contextId: `own_${index}_own`, label: "own" });
function restore(node: Json, own: ReadonlyArray<OwnReference>): Json {
  const back = (text: string) => text.replace(STAND_IN, (all, index: string) => own[Number(index)]?.attrs.source ?? all);
  if (node.type === REFERENCE_NODE) {
    const index = /^own_(\d+)_own$/.exec(String(node.attrs?.contextId))?.[1], reference = index === undefined ? undefined : own[Number(index)];
    return reference ? { ...node, attrs: { ...reference.attrs } } : node;
  }
  // Two copies of a quote are the same document, so an edit elsewhere leaves both alone.
  if (node.type === "composer-citation") return { ...node, attrs: { ...node.attrs, citeKey: "" } };
  return { ...node, ...(node.text === undefined ? {} : { text: back(node.text) }), ...(node.attrs ? { attrs: Object.fromEntries(Object.entries(node.attrs).map(([key, value]) => [key, typeof value === "string" ? back(value) : value])) } : {}), ...(node.content ? { content: node.content.map((child) => restore(child, own)) } : {}) };
}
/** Markdown that the formatted document would write in another way is shown plainer rather than changed: what is stored stays as it is. */
export function buildMessage(schema: Schema, text: string, parts: MessageParts): DocumentNode {
  // A text that happens to hold a stand-in of ours is not taken apart.
  const own = text.includes("/own_") ? [] : ownReferences(text, parts);
  let source = "", at = 0;
  own.forEach(({ start, end }, index) => { source += text.slice(at, start) + standIn(index); at = end; });
  source += text.slice(at);
  const make = (value: string, styling: boolean) => schema.nodeFromJSON(restore(buildDocJson(value, parts.skill ?? (() => null), { styling, ...(parts.model ? { isKnownModel: parts.model } : {}) }) as Json, own));
  const rich = make(source, true); if (serializeEditorDoc(rich).value === text) return rich;
  const plain = make(source, false); if (serializeEditorDoc(plain).value === text) return plain;
  return schema.nodeFromJSON(buildDocJson(text, () => null, { literalText: true }));
}
