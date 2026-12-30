/**
 * Answers to agents' questions against a real, isolated `t3 serve` of the `t3` on PATH, with the live test model: text, a
 * file, a picture and a quotation reach the agent, for a question it goes on after and for one it waits for; a dismissed
 * question is answered after all. Never touches ~/.t3.
 */
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { openSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { HostState } from "../src/host/hostState.js";
import { MultiEnvironmentClient } from "../src/host/multiEnvironmentClient.js";
import type { PairedSession } from "../src/host/pairing.js";
import { discoverServer } from "../src/host/serverDiscovery.js";
import { answeredLines, answeredText, withAnsweredQuestions } from "../src/shared/answeredQuestions.js";
import { firstRequestId } from "../src/shared/reopenedQuestions.js";
import { T3Client } from "../src/host/t3Client.js";
import { liveTestSelection } from "./liveTestModel.js";

const root = await mkdtemp(join(tmpdir(), "t3-live-answers-")), home = join(root, "home"), cwd = join(root, "repo"), exec = promisify(execFile);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function until<T>(what: string, read: () => T | undefined | false | null | Promise<T | undefined | false | null>, timeoutMs = 90_000): Promise<T> {
  for (const end = Date.now() + timeoutMs; Date.now() < end; await sleep(250)) { const value = await read(); if (value) return value; }
  throw new Error(`Timed out waiting for ${what}.`);
}
const port = await new Promise<number>((resolve) => { const probe = createServer(); probe.listen(0, "127.0.0.1", () => { const { port } = probe.address() as { port: number }; probe.close(() => resolve(port)); }); });
await mkdir(home); await mkdir(cwd); await exec("git", ["init", "-q", "-b", "main"], { cwd }); await writeFile(join(cwd, "README.md"), "# fixture\n");
const log = openSync(join(root, "server.log"), "a");
const server = spawn("t3", ["serve", "--base-dir", home, "--port", String(port), "--host", "127.0.0.1", "--no-browser", "--mode", "web", cwd], { cwd, stdio: ["ignore", log, log], env: { ...process.env, T3CODE_HOME: home } });
let session: PairedSession | null = null, host: HostState | undefined;
try {
  await until("the server", async () => { if (server.exitCode !== null) throw new Error("The server did not start."); const found = await discoverServer(home); return found.ok && found.server.runtime.port === port; });
  await exec("t3", ["project", "add", cwd, "--base-dir", home]);
  const client = new MultiEnvironmentClient(new T3Client());
  const h = host = new HostState({ home, workspaceRoot: () => cwd, forkFeaturesEnabled: () => true, credentials: { get: async () => session, save: async (next) => { session = next; }, clear: async () => { session = null; } } }, client);
  await h.start(); assert.equal(h.snapshot().phase, "ready", h.snapshot().notice ?? "");
  const capabilities = client.config!.environment.capabilities; console.log(`T3 Code ${client.config!.environment.serverVersion}; reopen: ${capabilities.questionReopen === true}, files: ${capabilities.questionAttachments === true}`);
  await h.setModel(undefined, liveTestSelection(h.snapshot()));
  const thread = await h.newThread(); await h.selectThread(thread);
  const pending = () => h.snapshot().pending.userInputs[0], idle = () => until("the turn to end", () => { const row = h.snapshot().threads.find((entry) => entry.id === thread); return row && !row.activeRunId && row.status !== "running" && !h.snapshot().sending && !pending(); }, 180_000);
  const replies = () => h.snapshot().transcript.flatMap(({ item }) => item.type === "assistant_message" ? [item.text] : []).join("\n");
  const red = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAS0lEQVR42u3PQQkAAAgAsetfWiP4FgYrsKZeS0BAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEDgsqnc8OJg6Ln3AAAAAElFTkSuQmCC", "base64");
  const ref = (requestId: string) => ({ machine: h.snapshot().answering!.machine, threadId: thread, requestId }), held = (requestId: string) => h.snapshot().answering?.held[firstRequestId(requestId)];
  const edit = (requestId: string, change: object) => h.editAnswer("sidebar", ref(requestId), held(requestId)?.revision ?? 0, change);
  const answer = async (words: string) => {
    const prompt = await until("the question", pending, 180_000), question = prompt.questions.at(-1)!.id;
    const text = `> a quoted ${words}-line\n\nSee the two files.`;
    for (const [name, type, bytes] of [["codeword.txt", "text/plain", Buffer.from(`The codeword is ${words}.\n`)], ["square.png", "image/png", red]] as const)
      edit(prompt.requestId, { type: "add", base64: bytes.toString("base64"), file: { key: name, question, name, type } });
    for (const entry of prompt.questions) edit(prompt.requestId, { type: "answer", question: entry.id, answer: { customAnswer: entry.id === question ? text : "-" } });
    await h.submitAnswer("sidebar", ref(prompt.requestId), held(prompt.requestId)!.revision);
    assert.equal(held(prompt.requestId), undefined);
    await until(`an answer about ${words}`, () => new RegExp(`CODE=${words}\\b`, "i").test(replies()), 240_000); await idle();
    const said = replies(); assert.match(said, new RegExp(`QUOTE=.*${words}-line`, "i")); assert.match(said, /COLOR=red/i);
    // In the chat it is one button, without the words for the agent, and opens with its files.
    const rows = withAnsweredQuestions(h.snapshot().transcript, new Set()), of = rows.flatMap(({ answered }) => answered && firstRequestId(answered.item?.requestId ?? answered.card.requestId) === firstRequestId(prompt.requestId) ? [answered] : []), shown = of.find(({ as }) => as === "answer");
    assert.ok(shown, "an answered question"); for (const place of of) assert.doesNotMatch([...Object.values(answeredLines(place)), answeredText(place)].join("\n"), /Asked in item|\[T3 Code/);
    const whole = await h.answeredQuestion(thread, shown.question); assert.ok(whole.type === "user_input_request" && whole.questionAnswer);
    const files = Object.values(whole.questionAnswer.attachmentsByQuestionId).flat(), picture = files.find(({ mimeType }) => mimeType === "image/png"); assert.deepEqual(files.map(({ name }) => name).sort(), ["codeword.txt", "square.png"]);
    const asset = await h.chatAsset(thread, shown.question, { kind: "attachment", attachmentId: picture!.id }); assert.equal((await fetch(asset.url)).status, 200);
    console.log(`  shown as ${of.map(({ as, answerKey }) => `${as}${answerKey ? ` with a way to its answer` : ""}`).join(" and ")}, opened with ${files.length} files`);
    return prompt;
  };
  const task = "When you have my answer, read its attached text file and look at its attached picture, then reply with three lines: CODE=<codeword in the text file>, QUOTE=<the quoted line in my answer>, COLOR=<one word for the picture's colour>.";
  const own = capabilities.sideChatPromotion === true;
  // Only this fork has questions the agent goes on after.
  if (own) {
  await h.sendMessage(`Call the ask_user tool of T3 Code once, with one question "Which files?", header "Files" and no options. Then end your turn without doing anything else. ${task}`, thread);
  await answer("walnut"); console.log("PASS: a question the agent goes on after: text, quotation, file and picture reached it."); }
  if (own && capabilities.questionReopen) {
    await h.sendMessage(`Do the same again: call ask_user once with one question "Which files now?", header "Files", no options, then end your turn. ${task}`, thread);
    const first = await until("the second question", pending, 180_000); await until("the turn to end", () => !h.snapshot().threads.find((entry) => entry.id === thread)?.activeRunId, 120_000);
    edit(first.requestId, { type: "answer", question: first.questions[0]!.id, answer: { customAnswer: "Half written" } });
    await h.dismissRequest(thread, first.requestId); await until("the question to close", () => !pending()); 
    await h.reopenQuestion(thread, first.requestId); const again = await until("the question again", pending);
    assert.notEqual(again.requestId, first.requestId); assert.equal(Object.values(held(again.requestId)!.answers)[0]?.customAnswer, "Half written");
    await answer("maple"); console.log("PASS: a dismissed question came back with its answer under a new request, and was answered.");
  }
  {
    await h.setModes(thread, { interactionMode: "plan" } as never).catch(() => undefined);
    await h.sendMessage(`Use your own request_user_input tool, the one that waits for me, and ask one question "Which files at last?" with the options "These" and "Those". ${task}`, thread);
    // Official 0.1.17 has none that waits here: its answer is a message too.
    const { responseCapability } = await until("the last question", pending, 180_000);
    await answer("cedar"); console.log(`PASS: the agent's own question (${responseCapability}): text, quotation, file and picture reached it.`);
  }
} catch (cause) {
  console.log(JSON.stringify(host?.snapshot().transcript.slice(-6).map(({ item }) => ({ type: item.type, status: item.status, text: "text" in item ? item.text : undefined, failure: "failure" in item ? item.failure : undefined })), null, 1)); throw cause;
} finally {
  await host?.dispose(); server.kill("SIGTERM"); await Promise.race([new Promise((resolve) => server.once("exit", resolve)), sleep(6000)]);
  if (process.env.KEEP) console.log(root); else await rm(root, { recursive: true, force: true });
}
