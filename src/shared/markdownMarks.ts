const PAIR = /(\*\*|~~|__|`+)(?=\S)(.+?)(?<=\S)\1/g, LINE = /^([ \t]*)(#{1,6}(?= )|>+(?= )|(?:[-*+]|\d{1,9}[.)])(?: \[[ xX]\])?(?= )|```.*$)/gm, MAX_TEXT = 20_000;
export interface MarkRange { readonly start: number; readonly end: number }
/** The characters of a text that only format it, in order and without overlaps. A long text gets none, so typing stays quick. */
export function markdownMarks(text: string, taken: ReadonlyArray<MarkRange> = []): MarkRange[] {
  if (text.length > MAX_TEXT) return [];
  const found: MarkRange[] = [];
  for (const match of text.matchAll(LINE)) found.push({ start: match.index + match[1]!.length, end: match.index + match[0].length });
  for (const match of text.matchAll(PAIR)) { const size = match[1]!.length, end = match.index + match[0].length; found.push({ start: match.index, end: match.index + size }, { start: end - size, end }); }
  const marks: MarkRange[] = [];
  for (const mark of found.sort((a, b) => a.start - b.start)) if (mark.start >= (marks.at(-1)?.end ?? 0) && !taken.some((range) => range.start < mark.end && mark.start < range.end)) marks.push(mark);
  return marks;
}
