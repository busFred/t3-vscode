import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import { attachmentUploadInput, type DraftAttachment } from "../shared/composerAttachments";
import { answerParagraphs, hasAnswer, type LoadedAnswer } from "../shared/questionAnswers";
import { firstRequestId } from "../shared/reopenedQuestions";
import { bridge } from "./bridge-client";
import { pasteAttachments, removeDraftAttachment } from "./composerAttachments";
import { readDraft } from "./composerDrafts";
import { appendToDraft, forgetQuestionAnswers, recalledQuestionAnswers, rememberQuestionAnswers } from "./questionAnswers";

type Answers = Record<string, PendingUserInputDraftAnswer>;
/** A picture or file of an answer. The extension keeps a copy until it is sent. */
export interface AnswerFile { readonly key: string; readonly file: File; readonly preview?: string; readonly id?: string; readonly error?: string }
export interface QuestionCardState {
  readonly index: number;
  /** Its page covers the chat. */
  readonly large: boolean;
  /** Null until something was typed or chosen. */
  readonly answers: Answers | null;
  readonly files: Readonly<Record<string, ReadonlyArray<AnswerFile>>>;
  /** What an earlier view, a reload or a dismissal left is still coming; sending now could leave it out. */
  readonly loading: boolean;
  readonly loadError?: string;
}
const START: QuestionCardState = { index: 0, large: false, answers: null, files: {}, loading: true };
const cards = new Map<string, QuestionCardState>(), questionTexts = new Map<string, Readonly<Record<string, string>>>(), listeners = new Set<() => void>();
/** A question that is opened again keeps its answer. */
const keyOf = (threadId: string, requestId: string) => JSON.stringify([threadId, firstRequestId(requestId)]);
const placeOf = (key: string) => { const [threadId, requestId] = JSON.parse(key) as [string, string]; return { threadId, requestId }; };
const notify = () => listeners.forEach((listener) => listener());
const change = (key: string, next: (card: QuestionCardState) => QuestionCardState) => { cards.set(key, next(cards.get(key) ?? START)); notify(); };
const reasonOf = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);

const jobs = new Set<Promise<unknown>>(), saves = new Map<string, ReturnType<typeof setTimeout>>();
const track = <T,>(work: Promise<T>): Promise<T> => { jobs.add(work); void work.finally(() => jobs.delete(work)).catch(() => undefined); return work; };
function save(key: string): Promise<unknown> {
  clearTimeout(saves.get(key)); saves.delete(key);
  const card = cards.get(key);
  return card ? track(bridge.request("saveAnswer", { ...placeOf(key), answer: { index: card.index, answers: card.answers ?? {}, questions: questionTexts.get(key) ?? {} } })) : Promise.resolve();
}
const saveSoon = (key: string) => { clearTimeout(saves.get(key)); saves.set(key, setTimeout(() => { void save(key).catch(() => undefined); }, 200)); };
/** Before the chat moves to another view, which reads it all from the extension. */
export async function finishQuestionSaves(): Promise<void> { await Promise.all([...[...saves.keys()].map(save), ...jobs]); }
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { for (const key of saves.keys()) void save(key).catch(() => undefined); });

const base64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => { const url = String(reader.result); resolve(url.slice(url.indexOf(",") + 1)); }; reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
const fileOf = ({ name, type, base64 }: { readonly name: string; readonly type: string; readonly base64: string }) => new File([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], name, { type });
const patchFile = (key: string, question: string, fileKey: string, patch: Partial<AnswerFile>) => change(key, (card) => ({ ...card, files: { ...card.files, [question]: (card.files[question] ?? []).map((file) => file.key === fileKey ? { ...file, ...patch } : file) } }));
const forgetPreview = (file: AnswerFile) => { if (file.preview) URL.revokeObjectURL(file.preview); };
async function upload(key: string, question: string, fileKey: string, file: File, data: string): Promise<void> {
  const holds = () => cards.get(key)?.files[question]?.some((entry) => entry.key === fileKey);
  try {
    const input = attachmentUploadInput(file.name || "image.png", file.type, file.size);
    const ready = await bridge.request<DraftAttachment>("uploadAttachment", { name: input.name, mimeType: input.mimeType, base64: data, threadId: placeOf(key).threadId, answer: true }, 6 * 60_000);
    if (holds()) patchFile(key, question, fileKey, { id: ready.attachment!.id });
    else void bridge.request("releaseAttachment", { attachmentId: ready.attachment!.id }).catch(() => undefined);
  } catch (cause) { patchFile(key, question, fileKey, { error: reasonOf(cause) }); }
}
const entryOf = (key: string, file: File): AnswerFile => ({ key, file, ...(file.type.startsWith("image/") ? { preview: URL.createObjectURL(file) } : {}) });

const loads = new Map<string, Promise<void>>();
function load(key: string): Promise<void> {
  const running = loads.get(key);
  if (running) return running;
  const work = (async () => {
    const { threadId, requestId } = placeOf(key);
    if (cards.get(key)?.loadError) change(key, ({ loadError: _, ...card }) => ({ ...card, loading: true }));
    try {
      const kept = await bridge.request<LoadedAnswer | null>("loadAnswer", { threadId, requestId });
      const mine = recalledQuestionAnswers(threadId, requestId);
      const files = (kept?.files ?? []).filter((file) => !cards.get(key)?.files[file.question]?.some((entry) => entry.key === file.key)).map((file) => ({ ...file, entry: entryOf(file.key, fileOf(file)) }));
      change(key, (card) => ({ ...card, loading: false, index: card.index || (kept?.index ?? 0), answers: card.answers ?? (mine && hasAnswer(mine) ? mine : kept?.answers ?? null),
        files: files.reduce<QuestionCardState["files"]>((all, { question, entry }) => ({ ...all, [question]: [...all[question] ?? [], entry] }), card.files) }));
      const { answers } = cards.get(key)!;
      if (answers) rememberQuestionAnswers(threadId, requestId, answers);
      for (const { question, entry, base64 } of files) void track(upload(key, question, entry.key, entry.file, base64));
    } catch (cause) { change(key, (card) => ({ ...card, loading: false, loadError: reasonOf(cause) })); } finally { loads.delete(key); }
  })();
  loads.set(key, work); return work;
}

/** All a card holds. It outlives the card, which goes when another chat is shown. */
export function useQuestionCard(threadId: string, requestId: string, questions: ReadonlyArray<{ readonly id: string; readonly question: string }>) {
  const key = keyOf(threadId, requestId);
  const card = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => cards.get(key) ?? START);
  useEffect(() => { questionTexts.set(key, Object.fromEntries(questions.map(({ id, question }) => [id, question]))); if (!cards.has(key) || cards.get(key)!.loading) void load(key); }, [key]);
  const set = useCallback((patch: Partial<Pick<QuestionCardState, "index" | "large">>) => { change(key, (card) => ({ ...card, ...patch })); if (patch.index !== undefined) saveSoon(key); }, [key]);
  const answer = useCallback((next: (answers: Answers | null) => Answers) => {
    change(key, (card) => ({ ...card, answers: next(card.answers) }));
    // Also where the card without fork features looks for it.
    rememberQuestionAnswers(threadId, requestId, cards.get(key)!.answers!); saveSoon(key);
  }, [key]);
  return { card, set, answer, reload: () => { void load(key); } };
}
/** For the card without fork features, which shows no files: what is kept from while they were on. */
export async function loadTypedAnswer(threadId: string, requestId: string): Promise<Answers | null> {
  if (recalledQuestionAnswers(threadId, requestId)) return null;
  const kept = await bridge.request<LoadedAnswer | null>("loadAnswer", { threadId, requestId }).catch(() => null);
  return kept && hasAnswer(kept.answers) ? kept.answers : null;
}
/** What is typed into the card without fork features, for a question that has something kept. */
export function saveTypedAnswer(threadId: string, requestId: string, answers: Answers): void { const key = keyOf(threadId, requestId); change(key, (card) => ({ ...card, answers })); saveSoon(key); }

export async function addAnswerFiles(threadId: string, requestId: string, question: string, added: ReadonlyArray<File>): Promise<void> {
  const key = keyOf(threadId, requestId), files = added.map((file) => entryOf(crypto.randomUUID(), file));
  change(key, (card) => ({ ...card, files: { ...card.files, [question]: [...card.files[question] ?? [], ...files] } }));
  await track(Promise.all(files.map(async ({ key: fileKey, file }) => {
    try {
      const data = await base64(file);
      await bridge.request("keepAnswerFile", { threadId, requestId, question, key: fileKey, name: file.name || "image.png", type: file.type, base64: data }, 60_000);
      if (!cards.get(key)?.files[question]?.some((entry) => entry.key === fileKey)) { await bridge.request("dropAnswerFile", { threadId, requestId, key: fileKey }); return; }
      // A picture alone still belongs under its question.
      saveSoon(key);
      await upload(key, question, fileKey, file, data);
    } catch (cause) { patchFile(key, question, fileKey, { error: reasonOf(cause) }); }
  })));
}
/** `sent`: the server keeps it, as part of a side question. */
export function removeAnswerFile(threadId: string, requestId: string, question: string, fileKey: string, sent = false): void {
  const key = keyOf(threadId, requestId), file = cards.get(key)?.files[question]?.find((entry) => entry.key === fileKey);
  if (file) { forgetPreview(file); if (file.id && !sent) void bridge.request("releaseAttachment", { attachmentId: file.id }).catch(() => undefined); }
  void track(bridge.request("dropAnswerFile", { threadId, requestId, key: fileKey })).catch(() => undefined);
  change(key, (card) => ({ ...card, files: { ...card.files, [question]: (card.files[question] ?? []).filter((entry) => entry.key !== fileKey) } }));
}
/** After the answer went out or stands in the message box. */
export function forgetQuestionCard(threadId: string, requestId: string): void {
  const key = keyOf(threadId, requestId);
  Object.values(cards.get(key)?.files ?? {}).flat().forEach(forgetPreview);
  clearTimeout(saves.get(key)); saves.delete(key); cards.delete(key); notify();
}
/** Nothing more is saved while the answer is on its way: a late save would bring it back as unsent. */
export function holdQuestionSaves(threadId: string, requestId: string): void { const key = keyOf(threadId, requestId); clearTimeout(saves.get(key)); saves.delete(key); }

/**
 * Puts an answer that cannot be sent any more into the message box, under its question, with its files. The extension
 * forgets it only after that, so whatever the message box refuses is still there.
 */
export async function handBackAnswer(threadId: string, requestId: string): Promise<void> {
  const answer = await bridge.request<LoadedAnswer | null>("claimAnswer", { threadId, requestId });
  if (!answer) return;
  let taken = false;
  try {
    // Refuses the whole batch before it inserts any of it.
    if (answer.files.length) {
      const before = new Set(readDraft(threadId).attachments?.map(({ key }) => key));
      await pasteAttachments(threadId, answer.files.map(fileOf), threadId);
      const added = (readDraft(threadId).attachments ?? []).filter(({ key }) => !before.has(key)), failed = added.find((file) => file.error && !file.pending && !file.attachment);
      if (failed) { for (const { key } of added) await removeDraftAttachment(threadId, key).catch(() => undefined); throw new Error(`${failed.name}: ${failed.error}`); }
    }
    taken = true;
    appendToDraft(threadId, answerParagraphs(answer, new Set(answer.files.map((file) => file.question))));
    forgetQuestionAnswers(threadId, requestId); forgetQuestionCard(threadId, requestId);
  } finally { await bridge.request("settleAnswer", { threadId, requestId, taken }).catch(() => undefined); }
}
export async function discardAnswer(threadId: string, requestId: string): Promise<void> {
  if (!await bridge.request("claimAnswer", { threadId, requestId })) return;
  forgetQuestionAnswers(threadId, requestId); forgetQuestionCard(threadId, requestId);
  await bridge.request("settleAnswer", { threadId, requestId, taken: true });
}
/** Another view gets the card's page; it loads the rest itself. */
export const openQuestionPage = ({ threadId, requestId }: { readonly threadId: string; readonly requestId: string }): void => { const key = keyOf(threadId, requestId); change(key, (card) => ({ ...card, large: true })); void load(key); };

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
