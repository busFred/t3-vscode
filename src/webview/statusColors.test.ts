import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("./styles/tokens.css", import.meta.url), "utf8");
const states = ["active", "asks", "done", "failed", "woke"];
const values = (state: string) => [...css.matchAll(new RegExp(`--status-${state}:\\s*([^;]+);`, "g"))].map((match) => match[1]!);
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high! + 0.05) / (low! + 0.05); };

test("Session states keep fixed colors that stand out on dark, light and gray sidebars", () => {
  for (const state of states) {
    const [dark, bright, ...more] = values(state);
    assert.equal(more.length, 0);
    for (const value of [dark!, bright!]) assert.match(value, /^#[0-9a-f]{6}$/, `${state} must not come from the theme`);
    for (const background of ["#181818", "#1f1f1f"]) assert.ok(contrast(dark!, background) >= 4.5, `${state} on ${background}`);
    for (const background of ["#dbdbdb", "#f8f8f8", "#ffffff"]) assert.ok(contrast(bright!, background) >= 4.5, `${state} on ${background}`);
  }
});

test("Session states are drawn in those colors, never see-through", () => {
  const rules = [...css.matchAll(/([^{}]*\.(?:thread-(?:dot|outcome|working|input)|task-run-state|subagent-status)\b[^{}]*)\{([^{}]*)\}/g)];
  assert.ok(rules.length > 8);
  for (const [, selector, body] of rules) {
    const color = /(?:^|[\s;])color:\s*([^;]+)/.exec(body!)?.[1]?.trim();
    if (color) assert.match(color, /^(var\(--status-\w+\)|inherit|var\(--muted-foreground\))$/, selector!.trim());
    if (!/thread-(waiting|branch)/.test(selector!)) assert.doesNotMatch(body!, /opacity:\s*0?\.\d/, selector!.trim());
  }
});
