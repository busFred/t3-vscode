import * as vscode from "vscode";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { fromLenientJson } from "@t3tools/shared/schemaJson";
import { customCodeColors, readCodeTheme, type CodeTheme, type ContributedTheme } from "../shared/codeTheme.js";

/** Theme files hold comments and trailing commas. */
const readJson = Schema.decodeUnknownOption(fromLenientJson(Schema.Record(Schema.String, Schema.Unknown)));
const { HighContrast, HighContrastLight, Light } = vscode.ColorThemeKind;
/** What code looks like when the theme's own colors cannot be read. These files exist in every VS Code the extension supports. */
const STANDARD = { [HighContrast]: "hc_black", [HighContrastLight]: "hc_light", [Light]: "light_plus", [vscode.ColorThemeKind.Dark]: "dark_plus" };

function contributed(extension: vscode.Extension<unknown>, id: string, path: string): ContributedTheme {
  return { id, path, read: async (file) => Option.getOrNull(readJson(new TextDecoder().decode(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(extension.extensionUri, file))))) };
}
function themeNamed(id: string): ContributedTheme | undefined {
  for (const extension of vscode.extensions.all) {
    const themes: unknown = (extension.packageJSON as { contributes?: { themes?: unknown } }).contributes?.themes;
    if (!Array.isArray(themes)) continue;
    for (const theme of themes as ReadonlyArray<{ id?: unknown; label?: unknown; path?: unknown } | null>) {
      if ((theme?.id ?? theme?.label) === id && typeof theme?.path === "string") return contributed(extension, id, theme.path);
    }
  }
  return undefined;
}

/** In a remote window only the themes installed on that machine can be read, so another one gets the standard colors of its kind. */
export async function activeCodeTheme(id: string): Promise<CodeTheme | null> {
  const { kind } = vscode.window.activeColorTheme, appearance = kind === Light || kind === HighContrastLight ? "light" : "dark";
  const theme = themeNamed(id), defaults = vscode.extensions.getExtension("vscode.theme-defaults");
  const found = (theme && await readCodeTheme(theme, appearance)) ?? (defaults ? await readCodeTheme(contributed(defaults, id, `themes/${STANDARD[kind]}.json`), appearance) : null);
  return found && { ...found, tokenColors: [...found.tokenColors, ...customCodeColors(vscode.workspace.getConfiguration("editor").get("tokenColorCustomizations"), id)] };
}
