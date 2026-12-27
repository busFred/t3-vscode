import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HostStateSnapshot } from "../shared/bridge";

const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
const { PendingRequests } = await import("./components/PendingRequests");
if (previous) Object.defineProperty(globalThis, "window", previous); else Reflect.deleteProperty(globalThis, "window");

test("A question card shows its context, what was asked meanwhile, then each question's own context", () => {
  const state = { activeThreadId: "first", threads: [], sendShortcut: "enter", pending: { approvals: [], secrets: [], userInputs: [{ requestId: "r", createdAt: "2026-12-24T00:00:00Z",
    context: [{ type: "markdown", markdown: "Card context" }],
    replies: [{ runId: "run", question: "Why now?", answer: [{ type: "markdown", markdown: "Because of rev.4" }] }],
    questions: [{ id: "q", header: "Look", question: "Which one?", options: [], context: [{ type: "markdown", markdown: "Own context" }] }] }] } } as unknown as HostStateSnapshot;
  const html = renderToStaticMarkup(createElement(PendingRequests, { writing: false, focusMessage: () => undefined, turns: { current: null }, onAsking: () => undefined, stop: null, state } as never));
  const places = ["Card context", "You asked: Why now?", "Because of rev.4", "Which one?", "Own context"].map((text) => html.indexOf(text));
  assert.ok(places.every((place) => place >= 0), html); assert.deepEqual(places, [...places].sort((a, b) => a - b));
});

test("No button that can appear on a question card submits it, except Submit answers", () => {
  const seen = new Set<string>(), submits: string[] = [], untyped: string[] = [];
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const walk = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.startsWith(".")) {
        const path = resolve(dirname(file), node.moduleSpecifier.text), component = path.endsWith(".tsx") ? path : `${path}.tsx`;
        if (existsSync(component)) visit(component);
      }
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "button") {
        const type = node.attributes.properties.find((property): property is ts.JsxAttribute => ts.isJsxAttribute(property) && property.name.getText() === "type")?.initializer?.getText();
        const place = `${file.split("/").pop()}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
        if (type === '"submit"') submits.push(place); else if (type !== '"button"') untyped.push(place);
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  };
  visit(resolve(import.meta.dirname, "components/PendingRequests.tsx"));
  for (const part of ["ChatMedia.tsx", "HtmlVisual.tsx", "MermaidVisual.tsx", "CodeBlock.tsx", "InlineAttachment.tsx", "AssistantCitationLink.tsx"]) assert.ok([...seen].some((file) => file.endsWith(part)), part);
  assert.deepEqual(untyped, []);
  assert.deepEqual(submits.map((place) => place.split(":")[0]), ["QuestionCard.tsx", "PendingRequests.tsx", "PendingRequests.tsx"], "the question's own Submit, with and without fork features, and the secret card's Save");
});
