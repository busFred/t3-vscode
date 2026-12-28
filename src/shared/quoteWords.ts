/** The words of a quote's comment as its label shows them. Adapted from T3 Code `AssistantCitationChip.tsx` and `ComposerPromptEditorTiptap.tsx`. */
import { buildTiptapContent } from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import { assistantCitationCommentText } from "@t3tools/shared/assistantCitations";

const QUOTED_WORDS_SHOWN = 40;
export function shortQuote(text: string): string {
  const characters = Array.from(text.slice(0, QUOTED_WORDS_SHOWN * 8).replace(/\s+/g, " ").trim());
  return characters.length <= QUOTED_WORDS_SHOWN && text.length <= QUOTED_WORDS_SHOWN * 8 ? characters.join("") : `${characters.slice(0, QUOTED_WORDS_SHOWN).join("").replace(/\s+\S*$/, "")}…`;
}
interface Content { readonly type?: string; readonly text?: string; readonly attrs?: Readonly<Record<string, unknown>>; readonly marks?: ReadonlyArray<unknown>; readonly content?: ReadonlyArray<Content> }
/** What a comment says without its marks, or null for one line of plain text, which can be edited in the label. */
export function formattedCommentWords(comment: string): string | null {
  const words = assistantCitationCommentText(comment), blocks = buildTiptapContent(words, () => null) as ReadonlyArray<Content>, [line] = blocks;
  if (words === comment && blocks.length === 1 && line?.type === "paragraph" && (line.content ?? []).every(({ type, marks }) => (type === "text" || type === "composer-mention") && !marks?.length)) return null;
  const wordsOf = ({ type, text, attrs, content = [] }: Content): string => type === "hardBreak" ? " " : text ?? (typeof attrs?.source === "string" ? attrs.source : content.map(wordsOf).join(type === "paragraph" ? "" : " "));
  return blocks.map(wordsOf).join(" ").replace(/\s+/g, " ").trim();
}
