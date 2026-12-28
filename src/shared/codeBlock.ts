/** The language a fence names, from the `language-*` class the markdown pipeline puts on its `<code>`. */
export function codeBlockLanguage(className: unknown): string | undefined {
  if (!Array.isArray(className)) return undefined;
  for (const name of className) if (typeof name === "string" && name.length > 9 && name.startsWith("language-")) return name.slice(9);
  return undefined;
}
/** The newline that closes a fence's last line is not a line of the code, and is not copied. */
export function codeBlockSource(code: string): string { return code.endsWith("\n") ? code.slice(0, -1) : code; }
/** Digits of the widest number, so the gutter is sized by the data and never measured. */
export function codeBlockLayout(code: string, startLine: number | undefined): { readonly source: string; readonly lines: ReadonlyArray<string>; readonly first: number; readonly digits: number } {
  const source = codeBlockSource(code); const lines = source.split(/\r?\n/);
  const first = Number.isSafeInteger(startLine) && startLine! >= 1 ? startLine! : 1;
  return { source, lines, first, digits: String(first + lines.length - 1).length };
}
/** Fence info strings are abbreviations; the header names the language the way a person would. */
const CODE_BLOCK_LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  bash: "Shell", c: "C", cmd: "Batch", cpp: "C++", cs: "C#", css: "CSS", diff: "Diff", dockerfile: "Dockerfile",
  go: "Go", graphql: "GraphQL", groovy: "Groovy", h: "C header", hpp: "C++ header", html: "HTML", ini: "INI",
  java: "Java", javascript: "JavaScript", js: "JavaScript", json: "JSON", jsonc: "JSON with comments", jsx: "JavaScript React",
  kt: "Kotlin", kotlin: "Kotlin", latex: "LaTeX", lua: "Lua", make: "Makefile", makefile: "Makefile", markdown: "Markdown",
  md: "Markdown", mermaid: "Mermaid", php: "PHP", pl: "Perl", powershell: "PowerShell", ps1: "PowerShell", py: "Python",
  python: "Python", r: "R", rb: "Ruby", ruby: "Ruby", rs: "Rust", rust: "Rust", scala: "Scala", scss: "SCSS", sh: "Shell",
  shell: "Shell", sql: "SQL", svg: "SVG", swift: "Swift", tex: "LaTeX", text: "Plain text", toml: "TOML", ts: "TypeScript",
  tsx: "TypeScript React", txt: "Plain text", typescript: "TypeScript", vue: "Vue", xml: "XML", yaml: "YAML", yml: "YAML", zsh: "Shell",
};
/** An unnamed fence is plain text, and says so rather than showing an empty strip. */
export function codeBlockLanguageName(language: string | undefined): string {
  const key = language?.trim().toLowerCase();
  return !key ? "Plain text" : CODE_BLOCK_LANGUAGE_NAMES[key] ?? language!.trim();
}

function lineBreakCount(text: string) {
  const breaks = /\r\n?|\n/g;
  let count = 0;
  while (breaks.test(text)) count++;
  return count;
}

/** Whether a fence has its closing line, so its code can no longer grow. As in T3 Code's MarkdownCodeBlock.logic.ts. */
export function isClosedCodeFence(node: { readonly position?: { readonly start: { readonly offset?: number | undefined }; readonly end: { readonly offset?: number | undefined } } | undefined } | undefined, text: string, code: string): boolean {
  const start = node?.position?.start.offset;
  const end = node?.position?.end.offset;
  if (start === undefined || end === undefined) return false;
  const source = text.slice(start, end);
  const opening = /^(?:`{3,}|~{3,})/.exec(source)?.[0];
  // One class for the blockquote prefix: nested quantifiers here backtrack
  // exponentially on code lines that start with many `> ` markers.
  const closingMatch = /(?:^|[\r\n])([ \t>]*)(`{3,}|~{3,})[ \t\r]*$/.exec(source);
  const closing = closingMatch?.[2];
  let lineStart = start;
  while (lineStart > 0 && text[lineStart - 1] !== "\n" && text[lineStart - 1] !== "\r") {
    lineStart--;
  }
  // A closer must sit at the opener's blockquote depth; a shallower fence opens the next block.
  const quoteDepth = (prefix: string) => prefix.replace(/[^>]/g, "").length;
  return (
    opening !== undefined &&
    closing !== undefined &&
    quoteDepth(closingMatch?.[1] ?? "") === quoteDepth(text.slice(lineStart, start)) &&
    opening[0] === closing[0] &&
    closing.length >= opening.length &&
    // Only a real closer is omitted from parsed code. A CRLF stream cut after
    // CR must not count as an extra source line.
    lineBreakCount(source.replace(/\r$/, "")) > lineBreakCount(code)
  );
}
