import { readableThemeColorOn, themeColorToHex } from "./themeColors.ts";
import type { ThemeAppearance, ThemeColors, ThemeWorkbench } from "./themePalettes.ts";

const readable = (color: string, surface: string) =>
  themeColorToHex(readableThemeColorOn(color, surface, 4.5)) ?? color;

export function composerThemeColors(input: {
  background: string;
  foreground: string;
  placeholder: string;
  border: string | null;
  barBackground: string;
  barForeground: string;
}) {
  return {
    composerBackground: input.background,
    composerForeground: readable(input.foreground, input.background),
    composerPlaceholder: readable(input.placeholder, input.background),
    ...(input.border ? { composerBorder: input.border } : {}),
    composerBarBackground: input.barBackground,
    composerBarForeground: readable(input.barForeground, input.barBackground),
  } satisfies ThemeWorkbench;
}

/** A VS Code theme imported before the message box had colors gets VS Code's own default. */
export function withComposerThemeColors(
  workbench: ThemeWorkbench | undefined,
  colors: ThemeColors,
  appearance: ThemeAppearance,
): ThemeWorkbench | undefined {
  if (!workbench || workbench.composerBackground) return workbench;
  return {
    ...composerThemeColors({
      background: appearance === "dark" ? "#3c3c3c" : "#ffffff",
      foreground: colors.text,
      placeholder: colors.placeholder,
      border: null,
      barBackground: themeColorToHex(colors.sidebar) ?? colors.sidebar,
      barForeground: colors.sidebarForeground,
    }),
    ...workbench,
  };
}
