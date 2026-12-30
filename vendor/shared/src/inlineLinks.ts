import { parse, postprocess, preprocess } from "micromark";
import { decodeString } from "micromark-util-decode-string";
import { isWebUrl } from "./url.ts";

export interface InlineMarkdownLink {
  readonly start: number;
  readonly end: number;
  readonly labelStart: number;
  readonly labelEnd: number;
  readonly label: string;
  readonly destination: string;
}

/** The `[label](destination)` links in one line of Markdown, as source offsets. */
export function inlineMarkdownLinks(text: string): InlineMarkdownLink[] {
  if (!text.includes("](")) return [];
  const links: InlineMarkdownLink[] = [];
  const events = postprocess(
    parse()
      .text()
      .write(preprocess()(text, undefined, true)),
  );
  let images = 0;
  let label = "";
  let labelStart = 0;
  let labelEnd = 0;
  let destination = "";
  for (const [step, token] of events) {
    if (token.type === "image") images += step === "enter" ? 1 : -1;
    if (images > 0 || step === "enter") continue;
    const start = token.start.offset;
    const end = token.end.offset;
    if (token.type === "labelText") {
      label = decodeString(text.slice(start, end)).trim();
      labelStart = start;
      labelEnd = end;
    } else if (token.type === "resourceDestinationString") {
      destination = decodeString(text.slice(start, end));
    } else if (token.type === "link") {
      if (label && destination)
        links.push({ start, end, labelStart, labelEnd, label, destination });
      label = "";
      destination = "";
    }
  }
  return links;
}

// What GFM lets stand before a bare address, without the one of `[words](address)`.
const BARE_ADDRESS = /(?<![^\s*_~(])(?<!\]\()https?:\/\/[^\s<>"`]+/giu;

/** The web addresses written without Markdown, up to the punctuation of the sentence around them. */
export function bareWebAddresses(text: string): Array<{ start: number; end: number }> {
  if (!text.includes("://")) return [];
  return [...text.matchAll(BARE_ADDRESS)].flatMap(({ 0: found, index }) => {
    let address = found;
    while (/[?!.,:;*_~')\]}]$/u.test(address)) {
      if (address.endsWith(")") && address.split("(").length >= address.split(")").length) break;
      address = address.slice(0, -1);
    }
    return isWebUrl(address) ? [{ start: index, end: index + address.length }] : [];
  });
}
