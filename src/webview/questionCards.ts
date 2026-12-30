import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChatPosition, HostStateSnapshot } from "../shared/bridge";
import { mergeChoice, withFile, type AnswerEdit, type HeldAnswer, type HeldChoice } from "../shared/heldAnswers";
import { firstRequestId } from "../shared/reopenedQuestions";
import { bridge } from "./bridge-client";
import type { PictureMove } from "../shared/fieldHistory";
import { asOneEdit } from "./ownUndo";
import { plannedFile, prepareFile } from "./pictures/preparePicture";
import { key, largePage, showPage, watchPage } from "./questionPlaces";

const edits = new Set<Promise<unknown>>();
/** Before the chat moves: the extension has to have the last words. */
export async function finishAnswerEdits(): Promise<void> { await Promise.allSettled([...edits]); }
const base64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => { const url = String(reader.result); resolve(url.slice(url.indexOf(",") + 1)); }; reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
const whyOf = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);
/**
 * `revision`: the one that has it. None while it is on its way or was refused. An answer goes out whole, so it knows what it was made
 * `from`: another view may have changed another part of it. `before`: the one it was made from is still on its way.
 */
type Unsaved = { readonly edit: Exclude<AnswerEdit, { type: "show" }>; readonly revision?: number; from?: HeldChoice; before?: Unsaved | undefined; refused?: true };
/** Outside the card, which goes with its chat: an edit stays, with why it was refused, until the extension has it or it is discarded. */
interface Card { /** Pictures that an edit took from the answer, by key, for its undo. One without a file is still being read and does not come back by itself. */ readonly taken: Map<string, TakenFile>; /** Pictures on their way back: a redo can come before the answer shows them. */ readonly returning: Map<string, TakenFile>; /** Files that are being read. */ readonly reading: Map<string, ReadingFile>; edits: Readonly<Record<string, Unsaved>>; error: string | null; /** The newest the extension is known to have. */ newest: Pick<HeldAnswer, "revision" | "answers">; queue: Promise<unknown>; /** Keys of all files it ever had, in the order in which they were added. A file keeps its place, whenever it is read or comes back. */ readonly order: string[] }
type FileOfAnswer = HeldAnswer["files"][number];
interface TakenFile { readonly file?: FileOfAnswer; readonly base64?: Promise<string> }
interface ReadingFile { readonly question: string; readonly option?: string | undefined; readonly picture: boolean }
const NOTHING = { revision: 0, answers: {} };
const cards = new Map<string, Card>(), draws = new Set<() => void>();
const cardId = (machine: string, threadId: string, requestId: string) => JSON.stringify([machine, threadId, firstRequestId(requestId)]);
function cardOf(id: string): Card { let card = cards.get(id); if (!card) cards.set(id, card = { taken: new Map(), returning: new Map(), reading: new Map(), edits: {}, error: null, newest: NOTHING, queue: Promise.resolve(), order: [] }); return card; }
const keyOf = (edit: Unsaved["edit"]) => edit.type === "answer" ? `answer:${edit.question}` : `file:${edit.type === "add" ? edit.file.key : edit.key}`;
const open = (card: Card) => Object.values(card.edits).filter(({ revision }) => revision === undefined).map(({ edit, from }) => edit.type === "answer" && from ? { ...edit, from } : edit);
type UnsavedAnswers = NonNullable<ChatPosition["unsaved"]>;
export const captureUnsaved = (): UnsavedAnswers => [...cards].flatMap(([id, card]) => { const edits = open(card); return edits.length ? [[id, card.error, edits] as const] : []; });
export function restoreUnsaved(all: UnsavedAnswers = []): void {
  cards.clear(); for (const [id, error, edits] of all) Object.assign(cardOf(id), { error, edits: Object.fromEntries(edits.map((edit) => [keyOf(edit), { edit, refused: true, ...(edit.type === "answer" && edit.from ? { from: edit.from } : {}) }])) }); draws.forEach((draw) => draw());
}
export function forgetUnsaved(machine: string, threadId: string, requestId: string): void { cards.delete(cardId(machine, threadId, requestId)); }

/** The answer as the extension holds it, with what it does not have yet on top. `machine` is the one this card belongs to, `seeds` what a question starts with, `several` whether more than one of its options can be chosen. */
export function useHeldAnswer(state: HostStateSnapshot, machine: string, threadId: string, requestId: string, seeds: Readonly<Record<string, HeldChoice>>, several: (question: string) => boolean) {
  const id = cardId(machine, threadId, requestId), card = cardOf(id), last = useRef<HeldAnswer | undefined>(undefined), [, setDrawn] = useState({});
  if (state.answering?.machine === machine) last.current = state.answering.held[firstRequestId(requestId)];
  const held = last.current;
  useEffect(() => { const draw = () => setDrawn({}); draws.add(draw); return () => { draws.delete(draw); }; }, []);
  useEffect(() => { if (!held) card.newest = NOTHING; else if (held.revision > card.newest.revision) card.newest = held; }, [held, card]);
  const newest = (question: string): HeldChoice => (held && held.revision > card.newest.revision ? held : card.newest).answers[question] ?? seeds[question] ?? {};
  /** What a kept edit would be now. Only a refused one: while one is on its way, what the extension has is behind it. */
  const current = ({ edit, from, refused }: Unsaved): HeldChoice => { const { question, answer } = edit as Extract<AnswerEdit, { type: "answer" }>; return refused ? mergeChoice(from ?? {}, answer, newest(question), several(question)) : answer; };
  const behind = (key: string): ReadonlyArray<string> => { const at = card.order.indexOf(key); return at < 0 ? [] : card.order.slice(at + 1); };
  const change = (patch: Partial<Card>) => { Object.assign(card, patch); draws.forEach((draw) => draw()); };
  // One after the other: each names the revision that the one before it made.
  const send = (edit: AnswerEdit | Promise<AnswerEdit | null>): Promise<void> => {
    const deliver = (ready: AnswerEdit) => {
      const own: Unsaved | undefined = ready.type === "show" ? undefined : { edit: ready }, last = own && card.edits[keyOf(own.edit)];
      if (own?.edit.type === "answer") { const coming = last && last.revision === undefined && !last.refused ? last : undefined; own.before = coming; own.from = coming?.edit.type === "answer" ? coming.edit.answer : newest(own.edit.question); }
      if (own) change({ edits: { ...card.edits, [keyOf(own.edit)]: own } });
      let sends = ready;
      const sent = card.queue.then(() => {
        if (own && ready.type === "answer") {
          if (own.before?.refused && own.before.from) own.from = own.before.from;
          own.before = undefined; sends = { type: "answer", question: ready.question, answer: mergeChoice(own.from ?? {}, ready.answer, newest(ready.question), several(ready.question)) };
        }
        if (ready.type === "add") sends = { ...ready, before: behind(ready.file.key) };
        return bridge.request<number>("editAnswer", { machine, threadId, requestId, revision: card.newest.revision, edit: sends }, 60_000);
      }).then((revision) => {
        if (!own || sends.type === "show") return;
        if (revision > card.newest.revision) card.newest = { revision, answers: sends.type === "answer" ? { ...card.newest.answers, [sends.question]: sends.answer } : card.newest.answers };
        if (card.edits[keyOf(own.edit)] === own) change({ edits: { ...card.edits, [keyOf(own.edit)]: { edit: sends.type === "add" ? { ...sends, base64: "" } : sends, revision } } });
        if (!open(card).length) change({ error: null });
      }).catch((cause: unknown) => { if (own) own.refused = true; throw cause; });
      card.queue = sent.catch(() => undefined); return sent;
    };
    const work = edit instanceof Promise ? edit.then((ready) => ready ? deliver(ready) : undefined) : deliver(edit);
    edits.add(work); void work.catch((cause: unknown) => change({ error: whyOf(cause) })).finally(() => edits.delete(work));
    return work;
  };
  const again = (own: Unsaved) => send(own.edit.type === "answer" ? { type: "answer", question: own.edit.question, answer: current(own) } : own.edit);
  const refused = () => Object.values(card.edits).filter((own) => own.refused);
  /** The extension has all this card shows: what is still on its way first, then once more what was refused. */
  const settle = async (): Promise<void> => { await Promise.all(edits); for (const own of refused()) await again(own); };
  // A file that was on its way when the chat went out of view; it can take nothing from anyone.
  useEffect(() => { for (const own of refused()) if (own.edit.type === "add") void again(own).catch(() => undefined); }, []);
  const unseen = Object.values(card.edits).filter(({ revision }) => revision === undefined || (held?.revision ?? 0) < revision), newer = unseen.map(({ edit }) => edit);
  const files = newer.reduce<ReadonlyArray<HeldAnswer["files"][number] & { readonly base64?: string }>>((all, edit) => edit.type === "add" && !all.some(({ key }) => key === edit.file.key) ? withFile(all, { ...edit.file, base64: edit.base64 }, behind(edit.file.key)) : all, held?.files ?? []);
  const place = (...added: ReadonlyArray<string>) => { for (const key of [...files.map(({ key }) => key), ...added]) if (!card.order.includes(key)) card.order.push(key); };
  const shown = files.filter(({ key }) => !card.taken.has(key) && !newer.some((edit) => edit.type === "remove" && edit.key === key));
  const read = (file: File | Promise<File>): Promise<readonly [File, string]> => Promise.resolve(file).then(prepareFile).then(async (ready) => [ready, await base64(ready)] as const);
  return {
    held, error: card.error, settle,
    files: shown,
    choice: (question: string): HeldChoice | undefined => unseen.flatMap((own) => own.edit.type === "answer" && own.edit.question === question ? [current(own)] : [])[0] ?? held?.answers[question],
    set: (question: string, answer: HeldChoice) => send({ type: "answer", question, answer }),
    /** The pictures among them, by their keys, for the undo of the field they came into. */
    add: (question: string, all: ReadonlyArray<File | Promise<File>>, option?: string): ReadonlyArray<string> => all.flatMap((one) => {
      const key = crypto.randomUUID(), picture = one instanceof Promise || plannedFile(one).type.startsWith("image/"); card.reading.set(key, { question, option, picture }); place(key);
      void send(read(one).then(([ready, data]) => {
        const file = { key, question, name: ready.name || "image.png", type: ready.type, ...(option === undefined ? {} : { option }) };
        // Taken meanwhile: it waits for the undo, and does not come back by itself.
        if (card.taken.has(key)) { card.taken.set(key, { file, base64: Promise.resolve(data) }); return null; }
        return { type: "add" as const, base64: data, file };
      }).finally(() => { card.reading.delete(key); })).catch(() => undefined);
      return picture ? [key] : [];
    }),
    /** The pictures of one field: of an option's note, or of the whole answer. */
    pictures: (question: string, option?: string): ReadonlyArray<string> => [...shown.filter((file) => file.question === question && file.option === option && !file.missing && file.type.startsWith("image/")).map(({ key }) => key),
      ...[...card.reading].flatMap(([key, file]) => file.picture && file.question === question && file.option === option && !card.taken.has(key) ? [key] : [])],
    /** With an edit of a field, its undo or its redo. Each picture goes back to the answer it was taken from. */
    move: ({ keys, joins }: PictureMove): void => {
      place();
      for (const key of keys) {
        const taken = card.taken.get(key);
        if (joins) {
          card.taken.delete(key); if (!taken?.file || !taken.base64) continue;
          // Only the newest way back counts: a redo and another undo may have come before this one is ready.
          const { file } = taken, back = { ...taken }; card.returning.set(key, back);
          void send(taken.base64.then((data) => card.returning.get(key) === back ? { type: "add" as const, base64: data, file } : null)).catch(() => undefined).finally(() => { if (card.returning.get(key) === back) card.returning.delete(key); }); continue;
        }
        const back = card.returning.get(key); if (back) { card.returning.delete(key); card.taken.set(key, back); void send({ type: "remove", key }).catch(() => undefined); continue; }
        const known = shown.find((entry) => entry.key === key); if (taken || !known && !card.reading.has(key)) continue;
        if (!known) { card.taken.set(key, {}); continue; }
        const { base64: own, ...file } = known, base64 = own ? Promise.resolve(own) : bridge.request<string>("answerFile", { machine, threadId, requestId, key });
        card.taken.set(key, { file, base64 });
        // Without its bytes it could not come back, so then it stays.
        void send(base64.then(() => ({ type: "remove", key }))).catch(() => { card.taken.delete(key); });
      }
      draws.forEach((draw) => draw());
    },
    remove: (key: string) => { void send({ type: "remove", key }).catch(() => undefined); },
    show: (index: number) => { void send({ type: "show", index }).catch(() => undefined); },
    /** Goes back to what the extension has. Only while something was refused. */
    discard: card.error && open(card).length ? () => change({ edits: {}, error: null }) : undefined,
    /** Sends exactly what this card shows. */
    submit: async (side?: string): Promise<void> => {
      try { await settle(); await bridge.request("submitAnswer", { machine, threadId, requestId, revision: card.newest.revision, ...(side === undefined ? {} : { side }) }, 600_000); change({ error: null }); }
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

export function useQuestionPage(threadId: string, requestId: string) {
  const own = key(threadId, requestId), large = useSyncExternalStore(watchPage, () => largePage() === own, () => false);
  const setLarge = (next: boolean) => { if (next) showPage(own); else if (largePage() === own) showPage(null); };
  useEffect(() => () => { if (largePage() === own) showPage(null); }, [own]);
  return [large, setLarge] as const;
}

const windowed = new Set<string>();
/**
 * `wanted`: the question opens as a window. That happens once for each question, and only in the view that has the keyboard: one that does not
 * waits until it gets it. A press on the card that brings it means the card. `typing`: another field is written in, which keeps the keyboard.
 */
export function useOpensLarge(wanted: boolean, large: boolean, { machine, threadId, requestId }: { readonly machine: string; readonly threadId: string; readonly requestId: string }, typing: () => boolean, open: () => void): void {
  const own = key(threadId, firstRequestId(requestId)), latest = useRef({ typing, open }); latest.current = { typing, open };
  // Where the keyboard is when a question shows is known only then.
  useEffect(() => {
    if (!wanted || windowed.has(own)) return;
    let gone = false, press = -Infinity, wait: ReturnType<typeof setTimeout> | undefined;
    // Another view of this chat can have shown it already, so the extension is asked.
    const take = () => {
      if (windowed.has(own)) return; windowed.add(own);
      const stays = large || performance.now() - press < 300 || latest.current.typing();
      void bridge.request<boolean>("firstQuestionWindow", { machine, threadId, requestId }).then((first) => { if (first && !stays && !gone && document.hasFocus() && !latest.current.typing()) latest.current.open(); }, () => undefined);
    };
    const pressed = () => { press = performance.now(); }, focused = () => { clearTimeout(wait); wait = setTimeout(() => { if (document.hasFocus()) take(); }, 100); };
    if (large || document.hasFocus()) take(); else { window.addEventListener("pointerdown", pressed, true); window.addEventListener("focus", focused); }
    return () => { gone = true; clearTimeout(wait); window.removeEventListener("pointerdown", pressed, true); window.removeEventListener("focus", focused); };
  }, [wanted, large, own]);
}

/** The answer field used last, while it is there: text cited from the chat goes into it, or nowhere while it takes none, instead of the message box. */
let field: HTMLTextAreaElement | null = null;
export const setAnswerField = (next: HTMLTextAreaElement | null): void => { field = next; };
export const usedAnswerField = (): HTMLTextAreaElement | null => field?.isConnected ? field : null;
export function citeInAnswer(text: string, target = field?.isConnected ? field : document.querySelector<HTMLTextAreaElement>(".answer-box .question-custom")): boolean | undefined {
  if (!target?.isConnected) return undefined; if (target.disabled) return false;
  const quote = text.trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n"), before = target.value.slice(0, target.selectionStart), value = target.value;
  target.focus();
  // Like typing, so the field's own undo takes it back in one step.
  asOneEdit(target, () => { document.execCommand("insertText", false, `${!before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"}${quote}\n\n`); });
  return target.value !== value;
}
