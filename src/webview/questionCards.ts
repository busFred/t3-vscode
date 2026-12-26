import { useEffect, useRef, useState } from "react";
import type { HostStateSnapshot } from "../shared/bridge";
import type { AnswerEdit, HeldChoice, HeldFile } from "../shared/heldAnswers";
import { firstRequestId } from "../shared/reopenedQuestions";
import { bridge } from "./bridge-client";
import { pasteAttachments, removeDraftAttachment } from "./composerAttachments";
import { finishDraftSaves, readDraft } from "./composerDrafts";
import { appendToDraft } from "./questionAnswers";

const edits = new Set<Promise<unknown>>();
/** Before the chat moves: the extension has to have the last words. */
export async function finishAnswerEdits(): Promise<void> { await Promise.allSettled([...edits]); }
const base64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => { const url = String(reader.result); resolve(url.slice(url.indexOf(",") + 1)); }; reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
type Question = { readonly id: string; readonly question: string };

/** The answer as the extension holds it, with what is being typed on top until the extension has that too. */
export function useHeldAnswer(state: HostStateSnapshot, threadId: string, requestId: string) {
  const held = state.answers?.[firstRequestId(requestId)], known = useRef(0);
  const [typing, setTyping] = useState<Readonly<Record<string, { readonly answer: HeldChoice; readonly revision?: number }>>>({}), [error, setError] = useState<string | null>(null);
  useEffect(() => { if (held && held.revision > known.current) known.current = held.revision; }, [held]);
  const send = (edit: AnswerEdit | Promise<AnswerEdit>): Promise<number> => {
    const work = Promise.resolve(edit).then((ready) => bridge.request<number>("editAnswer", { threadId, requestId, edit: ready }, 60_000));
    edits.add(work); void work.finally(() => edits.delete(work)).catch(() => undefined);
    return work.then((revision) => { known.current = Math.max(known.current, revision); setError(null); return revision; }, (cause: unknown) => { setError(cause instanceof Error ? cause.message : String(cause)); throw cause; });
  };
  return {
    held, error,
    choice: (id: string): HeldChoice | undefined => { const own = typing[id]; return own && !(own.revision !== undefined && (held?.revision ?? 0) >= own.revision) ? own.answer : held?.answers[id]; },
    set: ({ id, question }: Question, answer: HeldChoice) => {
      const entry = { answer }; setTyping((all) => ({ ...all, [id]: entry }));
      void send({ type: "answer", question: id, asked: question, answer }).then((revision) => setTyping((all) => all[id] === entry ? { ...all, [id]: { answer, revision } } : all), () => undefined);
    },
    add: ({ id, question }: Question, files: ReadonlyArray<File>) => { for (const file of files) void send(base64(file).then((data) => ({ type: "add", asked: question, base64: data, file: { key: crypto.randomUUID(), question: id, name: file.name || "image.png", type: file.type } }))).catch(() => undefined); },
    remove: (key: string) => { void send({ type: "remove", key }).catch(() => undefined); },
    show: (index: number) => { void send({ type: "show", index }).catch(() => undefined); },
    /** What was typed until now is in it. */
    revision: async () => { await finishAnswerEdits(); return known.current; },
  };
}
export type HeldAnswerView = ReturnType<typeof useHeldAnswer>;

/** The picture of a file, read once. */
export function useAnswerPicture(threadId: string, requestId: string, file: HeldFile): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    let gone = false;
    void bridge.request<string>("answerFile", { threadId, requestId, key: file.key }).then((data) => { if (!gone) setUrl(`data:${file.type};base64,${data}`); }, () => undefined);
    return () => { gone = true; };
  }, [file.key]);
  return url;
}

/** Puts an answer that was not sent into the message box. The extension forgets it only once it finds all of it saved there. */
export async function moveAnswerToMessage(threadId: string, requestId: string): Promise<void> {
  const { revision, text, files } = await bridge.request<{ revision: number; text: string; files: ReadonlyArray<HeldFile & { base64: string }> }>("answerForMessage", { threadId, requestId });
  const keys = files.length ? await pasteAttachments(threadId, files.map(({ name, type, base64: data }) => new File([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], name, { type })), threadId) : [];
  const failed = readDraft(threadId).attachments?.find((file) => keys.includes(file.key) && file.error);
  if (failed) { for (const key of keys) await removeDraftAttachment(threadId, key).catch(() => undefined); throw new Error(`${failed.name}: ${failed.error}`); }
  if (text) appendToDraft(threadId, [text]);
  // The text goes in with the next microtask, as one edit that can be undone.
  await new Promise((resolve) => setTimeout(resolve, 0)); await finishDraftSaves();
  await bridge.request("deleteAnswer", { threadId, requestId, placed: { revision, text, files: keys } });
}

/** An editor tab opened for a question shows its page at once. */
const pages = new Set<string>();
const pageKey = (threadId: string, requestId: string) => `${threadId} ${requestId}`;
export function openQuestionPage({ threadId, requestId }: { readonly threadId: string; readonly requestId: string }): void { pages.add(pageKey(threadId, requestId)); window.dispatchEvent(new Event("t3-question-page")); }
export function useQuestionPage(threadId: string, requestId: string) {
  const [large, setLarge] = useState(false);
  useEffect(() => { const look = () => { if (pages.delete(pageKey(threadId, requestId))) setLarge(true); }; look(); window.addEventListener("t3-question-page", look); return () => window.removeEventListener("t3-question-page", look); }, [threadId, requestId]);
  return [large, setLarge] as const;
}

/** The answer field used last, while it is there: text cited from the chat goes into it instead of the message box. */
let field: HTMLTextAreaElement | null = null;
export const setAnswerField = (next: HTMLTextAreaElement | null): void => { field = next; };
export function citeInAnswer(text: string, target = field): boolean {
  if (!target?.isConnected || target.disabled) return false;
  const quote = text.trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n"), before = target.value.slice(0, target.selectionStart), value = target.value;
  target.focus();
  // A native edit, so the field's own undo takes it back in one step.
  document.execCommand("insertText", false, `${!before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"}${quote}\n\n`);
  return target.value !== value;
}
