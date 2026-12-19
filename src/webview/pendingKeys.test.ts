import test from "node:test";
import assert from "node:assert/strict";

// The sidebar chat view hosts several chats in one document; enterChat switches between them.
const globals = globalThis as { document?: unknown; window?: unknown };
globals.document ??= { querySelector: () => null };
globals.window ??= { addEventListener: () => undefined, removeEventListener: () => undefined };
const { enterChat } = await import("./chatPresentation.js");
const { addPendingKeys, pendingKeys } = await import("./pendingKeys.js");

test("Pending pasted keys never carry over to another chat in the same view", () => {
  const key = { name: "OPENROUTER_API_KEY", value: "sk-or-v1-secret", text: "sk-or-v1-secret" };
  enterChat({ id: "chat-a", tabs: [] } as never);
  addPendingKeys("new", [key]);
  assert.equal(pendingKeys("new").length, 1);
  // Both unsent chats use the draft key "new"; the second must not see, reveal or secure the first's key.
  enterChat({ id: "chat-b", tabs: [] } as never);
  assert.deepEqual(pendingKeys("new"), []);
  enterChat({ id: "chat-a", tabs: [] } as never);
  assert.deepEqual(pendingKeys("new"), [], "switching away discards them rather than keeping a key in memory for later");
});
