import test from "node:test";
import assert from "node:assert/strict";
import { SENSITIVE } from "./broadcastMode.js";

const matches = (text: string) => [...text.matchAll(SENSITIVE)].map((match) => match[0]);

test("Broadcast mode finds the details T3 0.1.17 masks and leaves ordinary text alone", () => {
  assert.deepEqual(matches("Mail ada@example.com about it"), ["ada@example.com"]);
  assert.deepEqual(matches("Server at 192.168.1.20 and fe80::1"), ["192.168.1.20", "fe80::1"]);
  assert.deepEqual(matches("use sk-or-v1-0123456789abcdef and ghp_abcdefghijklmnop"), ["sk-or-v1-0123456789abcdef", "ghp_abcdefghijklmnop"]);
  assert.deepEqual(matches('OPENAI_API_KEY="abcdef123456"'), ['OPENAI_API_KEY="abcdef123456']);
  assert.deepEqual(matches("It costs $1,200.50 a month"), ["$1,200.50"]);
  for (const text of ["Refactor the composer", "version 0.1.17", "see src/host/bridge.ts:42", "token budget is fine"]) assert.deepEqual(matches(text), [], text);
});

test("Native surfaces show detected details replaced by a fixed-width mask", async () => {
  const { maskSensitiveText, MASK } = await import("../shared/broadcastText.js");
  assert.equal(maskSensitiveText("Codex · ada@example.com · 42% left"), `Codex · ${MASK} · 42% left`);
  assert.equal(maskSensitiveText("Studio (100.64.1.20)"), `Studio (${MASK})`);
  assert.equal(maskSensitiveText("Plain machine name"), "Plain machine name");
  // The global pattern keeps no state between calls.
  assert.equal(maskSensitiveText("b@c.io"), MASK); assert.equal(maskSensitiveText("b@c.io"), MASK);
});
