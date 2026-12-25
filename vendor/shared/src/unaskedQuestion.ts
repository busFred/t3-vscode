const MARK = "[?？؟]";
/** Asks: the mark ends a word. `a?.b`, `name?: string` and `(?)` do not. */
const QUESTION = new RegExp(String.raw`(?<![\s(])(?:[?](?=[\s?!.…)\]*_~"']|$)|[？؟])`, "u");
const ENDS_WITH_QUESTION = new RegExp(String.raw`${MARK}[\s)\]*_~]*[:：]?[\s*_~]*$`, "u");
/** "Why? Because …" and "The catch? It …" answer themselves. */
const ANSWERED_AT_ONCE =
  /(?:^|(?<=[.!?:…)*_]\s))[*_]*(?:(?:(?:but |and |so )?(?:why|how)(?: so| not| that)?|the \p{L}+)\?[*_]*\s+(?=\S)|[^.!?\n]*\?[*_]*\s+(?=because\b))/giu;

const LIST_ITEM = /^\s*(?:[-*+•]|\d{1,3}[.)])\s/;

/** What the agent itself says to the reader, without what it only shows or cites. */
function ownWords(markdown: string): string {
  return (
    markdown
      .replace(
        /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[`~]*[ \t]*$|$(?![\s\S]))/gm,
        "\n\n",
      )
      .replace(/<!--[\s\S]*?-->/g, "")
      // Quotes, tables and headings.
      .replace(/^[ \t]*(?:>|\||#{1,6}[ \t]).*$/gm, "")
      .replace(/(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g, "code")
      .replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, "link")
      .replace(/<?\bhttps?:\/\/[^\s<>]*[^\s<>?!.,;:)\]*_]>?/g, "link")
      .replace(/"[^"\n]*"|“[^”\n]*”|„[^“”\n]*[“”]|«[^»\n]*»|「[^」\n]*」/g, "quote")
  );
}

/**
 * Whether a reply leaves the reader with a question: one in its last paragraph or last list, or
 * right before that list. No model reads it, so it errs towards yes; a wrong yes costs one short
 * turn, a wrong no leaves a question nobody is told about.
 */
export function endsWithQuestion(markdown: string): boolean {
  const blocks = ownWords(markdown)
    .split(/\n[ \t]*\n/)
    .filter((block) => block.trim() !== "");
  const isListPart = (block: string) => LIST_ITEM.test(block) || /^(?: {2,}|\t)/.test(block);
  let start = blocks.length - 1;
  while (start > 0 && isListPart(blocks[start]!)) start -= 1;
  const last = blocks.slice(start);
  const [first = "", ...list] = last;
  if (list.length > 0 && !ENDS_WITH_QUESTION.test(first.trim())) last.shift();
  return last.some((block) => QUESTION.test(block.replace(ANSWERED_AT_ONCE, "")));
}
