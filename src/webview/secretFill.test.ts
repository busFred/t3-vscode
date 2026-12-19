import test from "node:test";
import assert from "node:assert/strict";
import { fillPendingSecretRequest, registerSecretFill } from "./secretFill.js";

test("A pasted key fills the newest still-empty secret request of that thread only", () => {
  const filled: string[] = [];
  const older = registerSecretFill("a", (value) => { filled.push(`older:${value}`); return true; });
  let newerEmpty = false;
  const newer = registerSecretFill("a", (value) => { if (!newerEmpty) return false; filled.push(`newer:${value}`); return true; });
  assert.equal(fillPendingSecretRequest("b", "k"), false);
  assert.equal(fillPendingSecretRequest("a", "k1"), true);
  newerEmpty = true;
  assert.equal(fillPendingSecretRequest("a", "k2"), true);
  assert.deepEqual(filled, ["older:k1", "newer:k2"]);
  newer(); older();
  assert.equal(fillPendingSecretRequest("a", "k3"), false);
});
