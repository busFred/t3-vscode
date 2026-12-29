import createHyphenator from "hyphen/hyphen.js";
import patterns from "hyphen/patterns/en-us.js";

/** Gives a word's parts, between which a line may end with a hyphen. */
export type DivideWord = (word: string) => readonly string[];

const SOFT_HYPHEN = "\u00ad";
const MIN_DIVIDED_LENGTH = 6;
const MIN_BEFORE = 2;
const MIN_AFTER = 3;
const MAX_KEPT_WORDS = 20_000;

const [levels, tree, exceptions] = patterns;
// It adds its words to the exceptions it is given, so it gets a copy.
const makeHyphenator = () =>
  createHyphenator([levels, tree, { ...exceptions }], { hyphenChar: SOFT_HYPHEN });
const kept = new Map<string, readonly string[]>();
let hyphenate: ((word: string) => string) | null = null;

/** Divides by the rules of US English. */
export const divideWord: DivideWord = (word) => {
  // A name such as `useState` or an abbreviation is no word of the dictionary.
  if (!/^[A-Za-z][a-z]+$/.test(word) || word.length < MIN_DIVIDED_LENGTH) return [word];
  const known = kept.get(word);
  if (known) return known;
  if (kept.size >= MAX_KEPT_WORDS) {
    // The hyphenator keeps every word it was given too.
    kept.clear();
    hyphenate = null;
  }
  hyphenate ??= makeHyphenator();
  const parts = hyphenate(word).split(SOFT_HYPHEN);
  while (parts.length > 1 && parts[0]!.length < MIN_BEFORE) {
    parts.splice(0, 2, parts[0]! + parts[1]!);
  }
  while (parts.length > 1 && parts.at(-1)!.length < MIN_AFTER) {
    parts.splice(-2, 2, parts.at(-2)! + parts.at(-1)!);
  }
  kept.set(word, parts);
  return parts;
};
