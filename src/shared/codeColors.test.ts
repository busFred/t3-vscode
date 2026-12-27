import assert from "node:assert/strict";
import test from "node:test";
import { highlightedLanguage, mergeCodeTokens } from "./codeColors";

test("pieces of one look become one, the editor's own color is left out, and no character is lost", () => {
  const tokens = [{ content: "  ", color: "#FFFFFF" }, { content: "a", color: "#ffffff", fontStyle: 0 }, { content: " ", color: "#f00" }, { content: "b", color: "#f00", fontStyle: 1 }, { content: "c", color: "#f00", fontStyle: 1 }, { content: " ", color: "#fff000" }, { content: "d", color: "#f00", fontStyle: 4 }, { content: " ", fontStyle: -1 }];
  const merged = mergeCodeTokens(tokens, "#ffffff");
  assert.deepEqual(merged, [{ text: "  a " }, { text: "bc ", color: "#f00", style: 1 }, { text: "d", color: "#f00", style: 4 }, { text: " " }]);
  assert.equal(merged.map(({ text }) => text).join(""), tokens.map(({ content }) => content).join(""));
});
test("which code is colored, and under which name", () => {
  assert.equal(highlightedLanguage("TypeScript", "a"), "typescript");
  assert.equal(highlightedLanguage("typescriptreact", "a"), "tsx");
  for (const plain of [undefined, "text", " ", "plaintext"]) assert.equal(highlightedLanguage(plain, "a"), null);
  assert.equal(highlightedLanguage("ts", " \n"), null);
  assert.equal(highlightedLanguage("ts", "a".repeat(200_001)), null);
});
