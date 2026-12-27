/** Lazy, separate bundle: chats without code do not load the highlighter, and each language is a file of its own. */
import { getSharedHighlighter, registerCustomTheme, type SupportedLanguages } from "@pierre/diffs";
import type { CodeTheme } from "../shared/codeTheme";
import { mergeCodeTokens, type CodeLines } from "../shared/codeColors";

const names = new WeakMap<CodeTheme, string>(); let themes = 0;
/** The first lines of a language are slow, as its rules are prepared while they are read: parts start at one line and grow while they stay short, so typing and scrolling go on. */
const MOST_LINES_AT_ONCE = 128, PART_MS = 8;
/** Minified files: a line this long takes the grammar seconds. */
const LONGEST_LINE = 4000;

export async function color(code: string, language: string, theme: CodeTheme, pause: () => Promise<void>): Promise<CodeLines> {
  let name = names.get(theme);
  const foreground = theme.foreground ?? (theme.appearance === "dark" ? "#bbbbbb" : "#333333");
  if (!name) {
    name = `vscode-${++themes}`; names.set(theme, name); const registered = name;
    registerCustomTheme(name, async () => ({ name: registered, type: theme.appearance, fg: foreground, bg: theme.appearance === "dark" ? "#000000" : "#ffffff", colors: { "editor.foreground": foreground }, tokenColors: theme.tokenColors.map(({ scope, settings }) => ({ ...(scope === undefined ? {} : { scope: typeof scope === "string" ? scope : [...scope] }), settings })) }) as never);
  }
  const lang = language as SupportedLanguages;
  const highlighter = await getSharedHighlighter({ themes: [name], langs: [lang] });
  const lines = code.split(/\r?\n/), colored: CodeLines[number][] = [];
  let grammarState: ReturnType<typeof highlighter.getLastGrammarState> | undefined;
  let since = performance.now();
  for (let at = 0, size = 1; at < lines.length;) {
    const started = performance.now();
    const tokens = highlighter.codeToTokensBase(lines.slice(at, at + size).join("\n"), { lang, theme: name, tokenizeMaxLineLength: LONGEST_LINE, ...(grammarState ? { grammarState } : {}) });
    grammarState = highlighter.getLastGrammarState(tokens);
    colored.push(...tokens.map((line) => mergeCodeTokens(line, foreground)));
    at += size;
    const now = performance.now();
    size = now - started < PART_MS / 2 ? Math.min(size * 2, MOST_LINES_AT_ONCE) : Math.max(1, size >> 1);
    if (now - since >= PART_MS && at < lines.length) { await pause(); since = performance.now(); }
  }
  return colored;
}
