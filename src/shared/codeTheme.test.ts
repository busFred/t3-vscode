import assert from "node:assert/strict";
import test from "node:test";
import { customCodeColors, includedPath, readCodeTheme } from "./codeTheme";

const files = (all: Record<string, Record<string, unknown>>) => ({ id: "Mine", path: "./themes/mine.json", read: async (path: string) => all[path] ?? null });
const rule = (scope: string, foreground: string) => ({ scope, settings: { foreground } });

test("a theme's own colors come after those of the file it includes, so they win", async () => {
  const theme = await readCodeTheme(files({
    "themes/mine.json": { include: "./base.json", colors: { "editor.foreground": "#111111" }, tokenColors: [rule("string", "#222222")] },
    "themes/base.json": { colors: { "editor.foreground": "#999999" }, tokenColors: [rule("comment", "#333333"), rule("string", "#444444")] },
  }), "light");
  assert.deepEqual(theme, { appearance: "light", foreground: "#111111", tokenColors: [rule("comment", "#333333"), rule("string", "#444444"), rule("string", "#222222")] });
});
test("a theme without readable code colors is none, and one that includes itself ends", async () => {
  assert.equal(await readCodeTheme(files({ "themes/mine.json": { tokenColors: "./mine.tmTheme" } }), "dark"), null);
  assert.equal(await readCodeTheme(files({}), "dark"), null);
  assert.equal((await readCodeTheme(files({ "themes/mine.json": { include: "mine.json", tokenColors: [rule("a", "#000")] } }), "dark"))?.tokenColors.length, 8);
});
test("only colors and font styles pass", async () => {
  const theme = await readCodeTheme(files({ "themes/mine.json": { tokenColors: [
    { scope: ["a", 1, "b"], settings: { foreground: "#abcdef80", fontStyle: "italic bold" } }, { settings: { foreground: "red;}" } }, { scope: "c", settings: { fontStyle: "" } }, null, { scope: "d" },
  ] } }), "dark");
  assert.deepEqual(theme?.tokenColors, [{ scope: ["a", "b"], settings: { foreground: "#abcdef80", fontStyle: "italic bold" } }, { scope: "c", settings: { fontStyle: "" } }]);
});
test("an included path stays inside the extension", () => {
  assert.equal(includedPath("themes/a/b.json", "../c.json"), "themes/c.json");
  assert.equal(includedPath("", "./themes/a.json"), "themes/a.json");
  assert.equal(includedPath("themes/a.json", "../../secret.json"), null);
});
test("the user's own token colors: for every theme, then for this one by name or pattern", () => {
  const colors = customCodeColors({ comments: "#010101", textMateRules: [rule("x", "#020202")], "[Mine]": { strings: { foreground: "#030303", fontStyle: "bold" } }, "[Mi*][Else]": { numbers: "#040404" }, "[Other]": { types: "#050505" } }, "Mine");
  assert.deepEqual(colors.map(({ settings }) => settings.foreground), ["#010101", "#020202", "#030303", "#040404"]);
  assert.deepEqual(customCodeColors(undefined, "Mine"), []);
});
