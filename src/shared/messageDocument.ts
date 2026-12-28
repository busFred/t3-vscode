/**
 * The message as the editor holds it. The draft stays Markdown text, exactly as it is stored and sent; this only turns it into the editor's
 * document and back. Pictures (`[Image 2: words]`) and files from the editor (`@name.ts:3`) are forms of this extension that T3 Code's parser
 * does not know, so they go through it as references it does know and get their own text back.
 */
import type { Node as DocumentNode, Schema } from "@tiptap/pm/model";
import { formatInlineContextReference } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import { buildDocJson, buildTiptapContent, readTableLines, serializeEditorDoc, type SkillMeta } from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import type { DraftAttachment } from "./composerAttachments.js";
import type { ComposerContext } from "./composerContext.js";
import { fileReferenceOccurrences } from "./references.js";
import { pictureLabel, pictureLabels } from "./pictureLabels.js";
import { unescapeBars } from "./tableText.js";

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
  const pictures = pictureLabels(text, attachments).map(({ start, end, file, words }) => ({ start, end, attrs: { kind: "picture" as const, contextId: file.key, label: words, source: pictureLabel(file.number!, words) } }));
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
/** The text with a stand-in for each reference of ours, and how what is made of it gets those back. */
function readable(text: string, parts: MessageParts) {
  // A text that happens to hold a stand-in of ours is not taken apart.
  const own = text.includes("/own_") ? [] : ownReferences(text, parts);
  let source = "", at = 0;
  own.forEach(({ start, end }, index) => { source += text.slice(at, start) + standIn(index); at = end; });
  source += text.slice(at);
  return { source, back: (node: Json) => restore(node, own) };
}
const optionsOf = ({ model }: MessageParts) => model ? { isKnownModel: model } : {};
/** The lines and blocks of a piece of the message, as the editor's own format has them. */
export function buildBlocks(text: string, parts: MessageParts): ReturnType<typeof buildTiptapContent> {
  const { source, back } = readable(text, parts); return buildTiptapContent(source, parts.skill ?? (() => null), optionsOf(parts)).map((node) => back(node as Json) as typeof node);
}
/** What stands in one cell of a table. */
export function buildCellContent(schema: Schema, markdown: string, parts: MessageParts) {
  const [, lead = "", words = "", rest = ""] = /^(\s*)(.*?)(\s*)$/s.exec(markdown) ?? [], [table] = buildBlocks(`| ${words} |\n| --- |`, parts), content: DocumentNode[] = [];
  // The table takes no space at the ends of a cell. In the box it is there, to go on writing behind it.
  if (lead) content.push(schema.text(lead)); if (words && table) schema.nodeFromJSON(table).firstChild!.firstChild!.firstChild!.forEach((node) => { content.push(node); }); if (rest) content.push(schema.text(rest));
  return content;
}
const sameCell = (one = "", other = "") => { const [a, b] = [one, other].map((cell) => unescapeBars(cell.trim()).replace(/[ \t]*<br[ \t]*\/?>[ \t]*/gi, "<br>")); return a === b; };
/** Whether two texts differ only in how the tables in them are written: in the space in a row, in its outer lines and in the empty lines around it. */
function onlyTablesDiffer(text: string, other: string): boolean {
  const lines = text.split("\n"), others = other.split("\n"), full = (all: ReadonlyArray<string>, at: number) => { while (at < all.length && all[at] === "") at += 1; return at; }; let at = 0, there = 0, tables = 0, beside = false;
  for (;;) {
    const next = full(lines, at), same = full(others, there), table = next < lines.length ? readTableLines(lines, next) : null, written = same < others.length ? readTableLines(others, same) : null;
    if (table && written) {
      if (table.rows.length !== written.rows.length || table.aligns.some((align, column) => align !== written.aligns[column]) || written.rows.some((row, index) => row.some((cell, column) => !sameCell(table.rows[index]![column], cell)))) return false;
      at = next + table.rows.length + 1; there = same + written.rows.length + 1; tables += 1; beside = true; continue;
    }
    // Only a table brings empty lines along.
    if (!beside && !table && next - at !== same - there) return false;
    if (next === lines.length || same === others.length) return next === lines.length && same === others.length && tables > 0;
    if (lines[next] !== others[same]) return false;
    at = next + 1; there = same + 1; beside = false;
  }
}
/**
 * Markdown that the formatted document would write in another way is shown plainer rather than changed: what is stored stays as it is. A
 * table is the one thing that is written anew, in the one way that the box and T3 Code write it.
 */
export function buildMessage(schema: Schema, text: string, parts: MessageParts): DocumentNode {
  const { source, back } = readable(text, parts), make = (value: string, styling: boolean) => schema.nodeFromJSON(back(buildDocJson(value, parts.skill ?? (() => null), { styling, ...optionsOf(parts) }) as Json));
  const rich = make(source, true), value = serializeEditorDoc(rich).value; if (value === text || onlyTablesDiffer(text, value)) return rich;
  const plain = make(source, false); if (serializeEditorDoc(plain).value === text) return plain;
  return schema.nodeFromJSON(buildDocJson(text, () => null, { literalText: true }));
}
