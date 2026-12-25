import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { scheduledTaskFixture } from "../host/testing/scheduledTaskFixture.js";
import type { HostStateSnapshot } from "../shared/bridge";
import type { TaskDraft } from "./components/ScheduledTaskEditor";

const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
const { ScheduledTaskEditor, taskDraft } = await import("./components/ScheduledTaskEditor");
if (previous) Object.defineProperty(globalThis, "window", previous); else Reflect.deleteProperty(globalThis, "window");

test("The task editor shows a task's script read only, and says so where a change moves it", () => {
  const script = "test -f ready && echo '<b>&'";
  const editor = (gateScript: string | undefined, change: Partial<TaskDraft> = {}) => {
    const task = { ...scheduledTaskFixture({ threadId: null }), ...(gateScript ? { gateScript } : {}), originThreadId: null, originKnown: true, editVersion: "1" };
    const state = { providers: [], threads: [{ id: "chat", projectId: task.projectId, title: "Chat" }], projects: [{ id: task.projectId, workspaceRoot: "/work" }], scheduledTasks: { loading: false, tasks: [task] } } as unknown as HostStateSnapshot;
    const draft = { ...taskDraft(state, { taskId: task.id, projectId: task.projectId })!, ...change };
    return renderToStaticMarkup(createElement(ScheduledTaskEditor, { state, draft, onChange: () => {}, onReturn: () => {}, onReload: () => {}, returnLabel: "Tasks" }));
  };
  const moves = "The script moves with the task and runs there.", escaped = "test -f ready &amp;&amp; echo &#x27;&lt;b&gt;&amp;&#x27;";
  const shown = editor(script);
  assert.ok(shown.includes(`<span>Runs a script first</span><code title="${escaped}">${escaped}</code>`), shown); assert.ok(!shown.includes(moves));
  assert.match(editor(script, { threadId: "chat" }), new RegExp(`</select><small role="status">${moves}</small></label><details class="task-workspace"`));
  assert.match(editor(script, { workspaceStrategy: { type: "worktree", baseRef: "main", startFromOrigin: false } }), new RegExp(`<details class="task-workspace">.*${moves}.*</details>`));
  assert.doesNotMatch(editor(script, { scheduleType: "webhook" }), /Runs a script first/, "a webhook starts without it");
  assert.doesNotMatch(editor(undefined, { threadId: "chat" }), /script/);
});
