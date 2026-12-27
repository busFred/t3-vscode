export interface CodeToken { readonly text: string; readonly color?: string; /** Shiki's bits: 1 italic, 2 bold, 4 underline, 8 strikethrough. */ readonly style?: number }
export type CodeLines = ReadonlyArray<readonly CodeToken[]>;

/** One piece per change of look: what has the editor's own text color carries none, and spaces join what stands before them. */
export function mergeCodeTokens(tokens: ReadonlyArray<{ readonly content: string; readonly color?: string; readonly fontStyle?: number }>, foreground: string): CodeToken[] {
  const merged: Array<{ text: string; color?: string; style?: number }> = [];
  for (const { content, color, fontStyle } of tokens) {
    const style = fontStyle !== undefined && fontStyle > 0 ? fontStyle : 0, own = color && color.toLowerCase() !== foreground.toLowerCase() ? color : undefined;
    const last = merged.at(-1), drawn = 4 | 8;
    if (last && ((last.color === own && (last.style ?? 0) === style) || (!content.trim() && !(((last.style ?? 0) | style) & drawn)))) { last.text += content; continue; }
    merged.push({ text: content, ...(own ? { color: own } : {}), ...(style ? { style } : {}) });
  }
  return merged;
}

/** Names a fence, or VS Code for a quoted file, gives to languages the highlighter calls otherwise. */
const HIGHLIGHTED_AS: Readonly<Record<string, string>> = { gitignore: "ini", ignore: "ini", typescriptreact: "tsx", javascriptreact: "jsx", golang: "go", dockercompose: "yaml", "objective-cpp": "objective-cpp", h: "c", hpp: "cpp" };
const PLAIN = new Set(["", "text", "txt", "plain", "plaintext", "ansi", "output", "log", "math"]);
/** Past this the page would hold hundreds of thousands of pieces. */
const LONGEST_CODE = 200_000;
export function highlightedLanguage(language: string | undefined, code: string): string | null {
  const name = language?.trim().toLowerCase() ?? "";
  return PLAIN.has(name) || !code.trim() || code.length > LONGEST_CODE ? null : HIGHLIGHTED_AS[name] ?? name;
}
