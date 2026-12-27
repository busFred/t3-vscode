import { useEffect, useRef, useState } from "react";
import type { ChatPosition, HostStateSnapshot } from "../shared/bridge";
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
/** `revision`: the one that has it. None while it is on its way or was refused. */
type Unsaved = { readonly edit: Exclude<AnswerEdit, { type: "show" }>; readonly revision?: number };
/** Outside the card, which goes with its chat: an edit stays, with why it was refused, until the extension has it or it is discarded. */
interface Card { edits: Readonly<Record<string, Unsaved>>; error: string | null; known: number; queue: Promise<unknown> }
const cards = new Map<string, Card>(), draws = new Set<() => void>();
const cardId = (machine: string, threadId: string, requestId: string) => JSON.stringify([machine, threadId, firstRequestId(requestId)]);
function cardOf(id: string): Card { let card = cards.get(id); if (!card) cards.set(id, card = { edits: {}, error: null, known: 0, queue: Promise.resolve() }); return card; }
const keyOf = (edit: Unsaved["edit"]) => edit.type === "answer" ? `answer:${edit.question}` : `file:${edit.type === "add" ? edit.file.key : edit.key}`;
const open = (card: Card) => Object.values(card.edits).filter(({ revision }) => revision === undefined).map(({ edit }) => edit);
type UnsavedAnswers = NonNullable<ChatPosition["unsaved"]>;
export const captureUnsaved = (): UnsavedAnswers => [...cards].flatMap(([id, card]) => { const edits = open(card); return edits.length ? [[id, card.error, edits] as const] : []; });
export function restoreUnsaved(all: UnsavedAnswers = []): void {
  cards.clear(); for (const [id, error, edits] of all) Object.assign(cardOf(id), { error, edits: Object.fromEntries(edits.map((edit) => [keyOf(edit), { edit }])) }); draws.forEach((draw) => draw());
}
export function forgetUnsaved(machine: string, threadId: string, requestId: string): void { cards.delete(cardId(machine, threadId, requestId)); }

/** The answer as the extension holds it, with what it does not have yet on top. `machine` is the one this card belongs to. */
export function useHeldAnswer(state: HostStateSnapshot, machine: string, threadId: string, requestId: string) {
  const id = cardId(machine, threadId, requestId), card = cardOf(id), last = useRef<HeldAnswer | undefined>(undefined), [, setDrawn] = useState({});
  if (state.answering?.machine === machine) last.current = state.answering.held[firstRequestId(requestId)];
  const held = last.current;
  useEffect(() => { const draw = () => setDrawn({}); draws.add(draw); return () => { draws.delete(draw); }; }, []);
  useEffect(() => { card.known = held ? Math.max(card.known, held.revision) : 0; }, [held, card]);
  const change = (patch: Partial<Card>) => { Object.assign(card, patch); draws.forEach((draw) => draw()); };
  // One after the other: each names the revision that the one before it made.
  const send = (edit: AnswerEdit | Promise<AnswerEdit>): Promise<void> => {
    const deliver = (ready: AnswerEdit) => {
      const own = ready.type === "show" ? undefined : { edit: ready };
      if (own) change({ edits: { ...card.edits, [keyOf(own.edit)]: own } });
      const sent = card.queue.then(() => bridge.request<number>("editAnswer", { machine, threadId, requestId, revision: card.known, edit: ready }, 60_000)).then((revision) => {
        if (!own) return;
        card.known = Math.max(card.known, revision);
        if (card.edits[keyOf(own.edit)] === own) change({ edits: { ...card.edits, [keyOf(own.edit)]: { edit: own.edit.type === "add" ? { ...own.edit, base64: "" } : own.edit, revision } } });
        if (!open(card).length) change({ error: null });
      });
      card.queue = sent.catch(() => undefined); return sent;
    };
    const work = edit instanceof Promise ? edit.then(deliver) : deliver(edit);
    edits.add(work); void work.catch((cause: unknown) => change({ error: whyOf(cause) })).finally(() => edits.delete(work));
    return work;
  };
  /** The extension has all this card shows: what is still on its way first, then once more what was refused. */
  const settle = async (): Promise<void> => { await Promise.all(edits); for (const edit of open(card)) await send(edit); };
  const newer = Object.values(card.edits).filter(({ revision }) => revision === undefined || (held?.revision ?? 0) < revision).map(({ edit }) => edit);
  const files: ReadonlyArray<HeldAnswer["files"][number] & { readonly base64?: string }> = [...held?.files ?? [], ...newer.flatMap((edit) => edit.type === "add" && !held?.files.some(({ key }) => key === edit.file.key) ? [{ ...edit.file, base64: edit.base64 }] : [])];
  return {
    held, error: card.error, settle,
    files: files.filter(({ key }) => !newer.some((edit) => edit.type === "remove" && edit.key === key)),
    choice: (question: string): HeldChoice | undefined => newer.flatMap((edit) => edit.type === "answer" && edit.question === question ? [edit.answer] : [])[0] ?? held?.answers[question],
    set: (question: string, answer: HeldChoice) => send({ type: "answer", question, answer }),
    add: (question: string, all: ReadonlyArray<File>, option?: string) => { for (const file of all) void send(base64(file).then((data) => ({ type: "add", base64: data, file: { key: crypto.randomUUID(), question, name: file.name || "image.png", type: file.type, ...(option === undefined ? {} : { option }) } }))).catch(() => undefined); },
    remove: (key: string) => { void send({ type: "remove", key }).catch(() => undefined); },
    show: (index: number) => { void send({ type: "show", index }).catch(() => undefined); },
    /** Goes back to what the extension has. Only while something was refused. */
    discard: card.error && open(card).length ? () => change({ edits: {}, error: null }) : undefined,
    /** Sends exactly what this card shows. */
    submit: async (side?: string): Promise<void> => {
      try { await settle(); await bridge.request("submitAnswer", { machine, threadId, requestId, revision: card.known, ...(side === undefined ? {} : { side }) }, 600_000); change({ error: null }); }
      catch (cause) { change({ error: whyOf(cause) }); }
    },
  };
}

/** The picture of a file, read once. */
export function useAnswerPicture(machine: string, threadId: string, requestId: string, file: HeldAnswer["files"][number] & { readonly base64?: string }): string | undefined {
  const [url, setUrl] = useState(file.base64 && `data:${file.type};base64,${file.base64}`);
  useEffect(() => {
    if (url || file.missing || !file.type.startsWith("image/")) return;
    let gone = false;
    void bridge.request<string>("answerFile", { machine, threadId, requestId, key: file.key }).then((data) => { if (!gone) setUrl(`data:${file.type};base64,${data}`); }, () => undefined);
    return () => { gone = true; };
  }, [file.key]);
  return file.type.startsWith("image/") ? url : undefined;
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
export function citeInAnswer(text: string, target = field?.isConnected ? field : document.querySelector<HTMLTextAreaElement>(".answer-box .question-custom")): boolean {
  if (!target?.isConnected || target.disabled) return false;
  const quote = text.trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n"), before = target.value.slice(0, target.selectionStart), value = target.value;
  target.focus();
  // A native edit, so the field's own undo takes it back in one step.
  document.execCommand("insertText", false, `${!before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"}${quote}\n\n`);
  return target.value !== value;
}
