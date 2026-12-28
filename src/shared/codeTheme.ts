/** The colors VS Code's active theme gives to code, read from the theme's own file: a webview is only told the colors of the window, never those of code. */
export interface CodeThemeRule { readonly scope?: string | readonly string[]; readonly settings: { readonly foreground?: string; readonly fontStyle?: string } }
export interface CodeTheme { readonly appearance: "light" | "dark"; readonly foreground?: string; readonly tokenColors: readonly CodeThemeRule[] }
export interface ContributedTheme { readonly id: string; readonly path: string; /** Reads a file of the extension the theme comes with. */ readonly read: (path: string) => Promise<Record<string, unknown> | null> }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const COLOR = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const FONT_STYLE = /^(?:\s*(?:italic|bold|underline|strikethrough))*\s*$/;

function settings(value: unknown): CodeThemeRule["settings"] | null {
  if (typeof value === "string") return COLOR.test(value) ? { foreground: value } : null;
  if (!isRecord(value)) return null;
  const { foreground, fontStyle } = value;
  const rule = { ...(typeof foreground === "string" && COLOR.test(foreground) ? { foreground } : {}), ...(typeof fontStyle === "string" && FONT_STYLE.test(fontStyle) ? { fontStyle } : {}) };
  return Object.keys(rule).length ? rule : null;
}
function rules(value: unknown): CodeThemeRule[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    const set = isRecord(entry) ? settings(entry.settings) : null;
    if (!set) return [];
    const { scope } = entry as Record<string, unknown>;
    if (typeof scope === "string") return [{ scope, settings: set }];
    return Array.isArray(scope) ? [{ scope: scope.filter((name) => typeof name === "string"), settings: set }] : [{ settings: set }];
  });
}

/** `include` names a file beside this one; a path that leaves the extension is refused. */
export function includedPath(from: string, include: string): string | null {
  const parts = from.split("/").slice(0, -1);
  for (const part of include.replaceAll("\\", "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join("/");
}

/** The theme's own colors for code, those it includes first. Null when it has none in a form that can be read, such as a TextMate file. */
export async function readCodeTheme(theme: ContributedTheme, appearance: CodeTheme["appearance"]): Promise<CodeTheme | null> {
  const tokenColors: CodeThemeRule[] = [];
  let foreground: string | undefined;
  let path: string | null = includedPath("", theme.path);
  // The file closest to the theme wins, so an included one goes before what is already there.
  for (let depth = 0; path !== null && depth < 8; depth += 1) {
    const file = await theme.read(path).catch(() => null);
    if (!file) break;
    tokenColors.unshift(...rules(file.tokenColors));
    const own = isRecord(file.colors) ? file.colors["editor.foreground"] : undefined;
    if (foreground === undefined && typeof own === "string" && COLOR.test(own)) foreground = own;
    path = typeof file.include === "string" ? includedPath(path, file.include) : null;
  }
  return tokenColors.length ? { appearance, ...(foreground ? { foreground } : {}), tokenColors } : null;
}

const GROUPS: Readonly<Record<string, readonly string[]>> = {
  comments: ["comment", "punctuation.definition.comment"], strings: ["string", "meta.embedded.assembly"], keywords: ["keyword", "keyword.control", "storage", "storage.type"], numbers: ["constant.numeric"],
  types: ["entity.name.type", "entity.name.class", "support.type", "support.class"], functions: ["entity.name.function", "support.function"], variables: ["variable", "entity.name.variable"],
};
function customRules(value: Record<string, unknown>): CodeThemeRule[] {
  return [...Object.entries(GROUPS).flatMap(([group, scope]) => { const set = settings(value[group]); return set ? [{ scope, settings: set }] : []; }), ...rules(value.textMateRules)];
}
const named = (key: string, id: string) => [...key.matchAll(/\[([^\]]*)\]/g)].some(([, name]) => name === id || (name!.includes("*") && new RegExp(`^${name!.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(id)));

/** The user's `editor.tokenColorCustomizations`: what holds for every theme, then what names this one. */
export function customCodeColors(value: unknown, id: string): CodeThemeRule[] {
  if (!isRecord(value)) return [];
  return [value, ...Object.entries(value).filter(([key, own]) => key.startsWith("[") && isRecord(own) && named(key, id)).map(([, own]) => own as Record<string, unknown>)].flatMap(customRules);
}
