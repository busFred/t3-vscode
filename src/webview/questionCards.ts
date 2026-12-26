import { useEffect, useRef, useState } from "react";
import type { HostStateSnapshot } from "../shared/bridge";
import type { AnswerEdit, HeldAnswer, HeldChoice } from "../shared/heldAnswers";
import { firstRequestId } from "../shared/reopenedQuestions";
import { bridge } from "./bridge-client";

const edits = new Set<Promise<unknown>>();
/** Before the chat moves: the extension has to have the last words. */
export async function finishAnswerEdits(): Promise<void> { await Promise.allSettled([...edits]); }
const base64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => { const url = String(reader.result); resolve(url.slice(url.indexOf(",") + 1)); }; reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
const whyOf = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);
type Typed = Readonly<Record<string, { readonly answer: HeldChoice; /** The one that has it; none while it is on its way or was refused. */ readonly revision?: number }>>;

/** The answer as the extension holds it, with what is being typed on top until the extension has that too. `machine` is the one this card belongs to. */
export function useHeldAnswer(state: HostStateSnapshot, machine: string, threadId: string, requestId: string) {
  const last = useRef<HeldAnswer | undefined>(undefined), known = useRef(0), queue = useRef<Promise<unknown>>(Promise.resolve());
  if (state.answering?.machine === machine) last.current = state.answering.held[firstRequestId(requestId)];
  const held = last.current, [typing, setTyping] = useState<Typed>({}), typed = useRef(typing), [error, setError] = useState<string | null>(null);
  useEffect(() => { known.current = held ? Math.max(known.current, held.revision) : 0; }, [held]);
  const type = (id: string, entry: Typed[string]) => { typed.current = { ...typed.current, [id]: entry }; setTyping(typed.current); };
  // One after the other: each names the revision that the one before it made.
  const send = (edit: AnswerEdit | Promise<AnswerEdit>): Promise<number> => {
    const work = Promise.resolve(edit).then((ready) => {
      const sent = queue.current.then(() => bridge.request<number>("editAnswer", { machine, threadId, requestId, revision: known.current, edit: ready }, 60_000)).then((revision) => { known.current = Math.max(known.current, revision); setError(null); return revision; });
      queue.current = sent.catch(() => undefined); return sent;
    });
    edits.add(work); void work.catch((cause: unknown) => setError(whyOf(cause))).finally(() => edits.delete(work));
    return work;
  };
  const set = async (question: string, answer: HeldChoice): Promise<void> => {
    const entry = { answer }; type(question, entry);
    const revision = await send({ type: "answer", question, answer });
    if (typed.current[question] === entry) type(question, { answer, revision });
  };
  /** The extension has all this card shows: what is still on its way first, then once more what was refused. */
  const settle = async (): Promise<void> => {
    await Promise.all(edits);
    for (const [question, { answer, revision }] of Object.entries(typed.current)) if (revision === undefined) await set(question, answer);
  };
  return {
    held, error, settle,
    choice: (id: string): HeldChoice | undefined => { const own = typing[id]; return own && !(own.revision !== undefined && (held?.revision ?? 0) >= own.revision) ? own.answer : held?.answers[id]; },
    set,
    add: (question: string, files: ReadonlyArray<File>) => { for (const file of files) void send(base64(file).then((data) => ({ type: "add", base64: data, file: { key: crypto.randomUUID(), question, name: file.name || "image.png", type: file.type } }))).catch(() => undefined); },
    remove: (key: string) => { void send({ type: "remove", key }).catch(() => undefined); },
    show: (index: number) => { void send({ type: "show", index }).catch(() => undefined); },
    /** Sends exactly what this card shows. */
    submit: async (side?: string): Promise<void> => {
      try {
        await settle(); await bridge.request("submitAnswer", { machine, threadId, requestId, revision: known.current, ...(side === undefined ? {} : { side }) }, 600_000); setError(null);
      } catch (cause) { setError(whyOf(cause)); }
    },
  };
}

/** The picture of a file, read once. */
export function useAnswerPicture(machine: string, threadId: string, requestId: string, file: HeldAnswer["files"][number]): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (file.missing || !file.type.startsWith("image/")) return;
    let gone = false;
    void bridge.request<string>("answerFile", { machine, threadId, requestId, key: file.key }).then((data) => { if (!gone) setUrl(`data:${file.type};base64,${data}`); }, () => undefined);
    return () => { gone = true; };
  }, [file.key]);
  return url;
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
