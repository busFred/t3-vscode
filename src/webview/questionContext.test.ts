import test from "node:test";
import assert from "node:assert/strict";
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
  const html = renderToStaticMarkup(createElement(PendingRequests, { state } as never));
  const places = ["Card context", "You asked: Why now?", "Because of rev.4", "Which one?", "Own context"].map((text) => html.indexOf(text));
  assert.ok(places.every((place) => place >= 0), html); assert.deepEqual(places, [...places].sort((a, b) => a - b));
});
