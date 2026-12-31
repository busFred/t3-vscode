import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import type * as vscode from "vscode";
import type { BridgeHandler } from "./bridge.js";
import type { HostState } from "./hostState.js";
import type { FileReference } from "../shared/composerContext.js";

// The provider only reads VS Code's own module here.
const stub = `data:text/javascript,${encodeURIComponent("export const workspace = { getConfiguration: () => ({ get: () => undefined }) }; export const window = new Proxy({}, { get: () => () => undefined }); export const ViewColumn = { Active: -1 };")}`;
registerHooks({ resolve: (name, context, next) => name === "vscode" ? { url: stub, shortCircuit: true } : next(name, context) });

test("Words that took a while to look up go to the chat of the key press, and nowhere else when it is closed", async () => {
  const { T3WebviewProvider } = await import("./editorProvider.js"), { WebviewRegistry } = await import("./bridge.js");
  const threads = new Map([["a", "first"], ["b", "second"]]), registry = new WebviewRegistry(), got: unknown[] = [];
  const view = (id: string) => ({ activeThreadId: threads.get(id) });
  const host = { viewTitle: view, snapshot: view, assertWritable: () => {}, composerState: async () => {}, referenceForView: (reference: FileReference) => reference, onDidChangeState: () => () => {} } as unknown as HostState;
  registry.postWhenReady = (id, _event, data) => { got.push([id, (data as { draftKey: string }).draftKey]); };
  const provider = new T3WebviewProvider({} as vscode.Uri, registry, {} as BridgeHandler, host), panels = (provider as unknown as { panels: Map<string, unknown> }).panels;
  const open = (id: string) => { registry.add(id, { postMessage: async () => true } as unknown as vscode.Webview); panels.set(id, { reveal: () => {}, viewColumn: 1 }); }, close = (id: string) => { panels.delete(id); registry.remove(id); };
  const words: FileReference = { type: "file", uri: "file:///code/a.pdf", path: "/code/a.pdf", label: "a.pdf", text: "words" };
  open("a"); open("b"); registry.focus("a");
  const pressed = provider.chosenChat(); registry.focus("b"); await provider.insertReference(words, pressed); assert.deepEqual(got, [["a", "first"]], "Another chat was opened meanwhile");
  await provider.insertReference(words); assert.deepEqual(got.at(-1), ["b", "second"], "At once: the one in use");
  // The same tab shows another chat now, or the chat moved to another tab.
  threads.set("a", "third"); await assert.rejects(provider.insertReference(words, pressed), /no longer open/); threads.set("c", "first"); open("c"); await provider.insertReference(words, pressed); assert.deepEqual(got.at(-1), ["c", "first"]);
  close("c"); close("a"); await assert.rejects(provider.insertReference(words, pressed), /no longer open, so nothing was added/); assert.equal(got.length, 3);
});
