import test from "node:test";
import assert from "node:assert/strict";
import { appendEdit, duplicateKeyIds, keyRenameAllowed, pastedKeyEdit, pendingKeysBlock, savedKeyReferences, type PastedKey } from "./pastedKeys.js";

const key = `sk-or-v1-${"0123456789abcdef".repeat(4)}`;
const file = `/home/u/.t3/secrets/files/${"a".repeat(32)}`;

test("A paste keeps detected keys out of the draft and pastes the rest as one edit", () => {
  const pasted = pastedKeyEdit(`PORT=3000\nOPENROUTER_API_KEY=${key}\nDEBUG=1`, { start: 4, end: 4 });
  assert.deepEqual(pasted?.keys, [{ name: "OPENROUTER_API_KEY", value: key, text: `OPENROUTER_API_KEY=${key}` }]);
  assert.deepEqual(pasted?.edit, { start: 4, end: 4, text: "PORT=3000\nDEBUG=1", selection: { start: 21, end: 21 } });
  // A key alone over a caret is no edit, so undo has no empty step; over a selection it deletes it.
  assert.equal(pastedKeyEdit(key, { start: 2, end: 2 })?.edit, null);
  assert.deepEqual(pastedKeyEdit(key, { start: 2, end: 5 })?.edit, { start: 2, end: 5, text: "", selection: { start: 2, end: 2 } });
  assert.equal(pastedKeyEdit("just prose with no key", { start: 0, end: 0 }), null);
});

test("Duplicate names block sending until renamed or replaced, as in T3", () => {
  const keys: PastedKey[] = [{ id: 1, name: "A_KEY", value: key, text: key }, { id: 2, name: "A_KEY", value: key, text: key }];
  assert.deepEqual([...duplicateKeyIds(keys, [])], [2]);
  assert.deepEqual([...duplicateKeyIds(keys.slice(0, 1), ["A_KEY"])], [1]);
  assert.equal(pendingKeysBlock(keys, []), "Resolve duplicate key names before sending.");
  assert.equal(pendingKeysBlock(keys.slice(0, 1), []), "Secure or remove pending keys before sending.");
  assert.equal(pendingKeysBlock([], []), null);
  assert.equal(keyRenameAllowed("B_KEY", keys[1]!, keys, []), true);
  for (const name of ["A_KEY", "1BAD", "has space", key]) assert.equal(keyRenameAllowed(name, keys[1]!, keys, []), false, name);
  assert.equal(keyRenameAllowed("SAVED", keys[1]!, keys, ["SAVED"]), false);
});

test("Secured keys append T3's file references once, after a separator", () => {
  const keys: PastedKey[] = [{ id: 1, name: "OPENROUTER_API_KEY", value: key, text: key }];
  const { edit, inserted } = savedKeyReferences("Use it", keys.map((item) => ({ key: item, file })));
  assert.equal(inserted.length, 1);
  assert.equal(edit?.start, 6); assert.match(edit!.text, /^ OPENROUTER_API_KEY \(saved in `.+`; read it inside commands and never print it\) $/);
  // A name the draft already references is not inserted twice.
  assert.equal(savedKeyReferences(`x${edit!.text}`, keys.map((item) => ({ key: item, file }))).edit, null);
  assert.deepEqual(appendEdit("", "line", "\n"), { start: 0, end: 0, text: "line", selection: { start: 4, end: 4 } });
  assert.equal(appendEdit("text", "line", "\n").text, "\nline");
});
