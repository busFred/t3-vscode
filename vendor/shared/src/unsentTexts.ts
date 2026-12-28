const FENCE = /^\s*(`{3,}|~{3,}|\$\$)/;

/** The paragraphs of a text. A code block or formula stays in one piece. */
function paragraphsOf(text: string): string[] {
  const paragraphs: string[] = [];
  let lines: string[] = [];
  let fence: string | undefined;
  for (const line of text.trim().split("\n")) {
    const mark = FENCE.exec(line)?.[1];
    if (mark && (fence === undefined || fence === mark)) fence = fence ? undefined : mark;
    if (line.trim() !== "" || fence) lines.push(line);
    else if (lines.length > 0) {
      paragraphs.push(lines.join("\n"));
      lines = [];
    }
  }
  return lines.length > 0 ? [...paragraphs, lines.join("\n")] : paragraphs;
}

/** Where a sentence or line ends. */
const SENTENCE_END = /[.!?:]\s+|\n/g;
/** What opens and closes a link, a piece of code or bold text. */
const MARKS = /\*\*|[[\]()`]/g;

const sharedLength = (one: string, other: string) => {
  const most = Math.min(one.length, other.length);
  let length = 0;
  while (length < most && one.charCodeAt(length) === other.charCodeAt(length)) length += 1;
  return length;
};

/** The end of a paragraph from its first sentence that the other one does not start with. */
function withoutSharedSentences(paragraph: string, other: string): string {
  if (FENCE.test(paragraph) || paragraph.startsWith("|")) return paragraph;
  let shared = sharedLength(paragraph, other);
  // The space behind the last sentence they share.
  if (shared === other.length) shared += paragraph.slice(shared).search(/\S|$/);
  const open = { "[": 0, "(": 0, "`": 0, "**": 0 };
  let read = 0;
  let end = 0;
  for (const { index, 0: mark } of paragraph.matchAll(SENTENCE_END)) {
    const next = index + mark.length;
    if (next > shared) break;
    for (const [found] of paragraph.slice(read, next).matchAll(MARKS)) {
      if (found === "]") open["["] -= 1;
      else if (found === ")") open["("] -= 1;
      else open[found as keyof typeof open] += 1;
    }
    read = next;
    if (open["["] === 0 && open["("] === 0 && open["`"] % 2 === 0 && open["**"] % 2 === 0) {
      end = next;
    }
  }
  return paragraph.slice(end);
}

/**
 * Two texts that grew apart as one: all of the first, then what only the second one has. `replyQuote`
 * is the message that only the second one replies to, for a message replies to one.
 */
export function joinUnsentTexts(first: string, second: string, replyQuote = ""): string {
  const [one, two] = [first.trim(), second.trim()];
  if (replyQuote === "") {
    if (one.startsWith(two)) return first;
    if (two.startsWith(one)) return second;
  }
  const parts = (rest: ReadonlyArray<string>) =>
    [first.trimEnd(), replyQuote, ...rest].filter((part) => part !== "").join("\n\n");
  if (one.startsWith(two)) return parts([]);
  const ours = paragraphsOf(one);
  const theirs = paragraphsOf(two);
  const shared = theirs.findIndex((paragraph, index) => paragraph !== ours[index]);
  if (shared === -1) return parts([]);
  const [next = "", ...others] = theirs.slice(shared);
  return parts([withoutSharedSentences(next, ours[shared] ?? ""), ...others]);
}
