import { readableThemeColorOn, themeColorToHex } from "./themeColors.ts";
import type { ThemeColors, ThemeWorkbench } from "./themePalettes.ts";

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

/**
 * A text box has the editor's color, not that of VS Code's own inputs, which a theme that
 * softens its editor leaves white. Themes imported earlier hold the input's color.
 */
export function withComposerThemeColors(
  workbench: ThemeWorkbench | undefined,
  colors: ThemeColors,
): ThemeWorkbench | undefined {
  if (!workbench) return undefined;
  return {
    ...workbench,
    ...composerThemeColors({
      background: themeColorToHex(colors.canvas) ?? colors.canvas,
      foreground: workbench.composerForeground ?? colors.text,
      placeholder: workbench.composerPlaceholder ?? colors.placeholder,
      border: workbench.composerBorder ?? null,
      barBackground:
        workbench.composerBarBackground ?? themeColorToHex(colors.sidebar) ?? colors.sidebar,
      barForeground: workbench.composerBarForeground ?? colors.sidebarForeground,
    }),
  };
}
