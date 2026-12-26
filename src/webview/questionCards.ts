import { useSyncExternalStore } from "react";
import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import { attachmentUploadInput, type DraftAttachment } from "../shared/composerAttachments";
import { bridge } from "./bridge-client";
import { onAnswersPruned, recalledQuestionAnswers, rememberQuestionAnswers } from "./questionAnswers";

/** A picture or file of an answer. Its bytes stay here, so another tab or the message box can take it over. */
export interface AnswerFile { readonly key: string; readonly file: File; readonly preview?: string; readonly id?: string; readonly error?: string }
export interface QuestionCardState {
  readonly index: number;
  /** Its page covers the chat. */
  readonly large: boolean;
  readonly files: Readonly<Record<string, ReadonlyArray<AnswerFile>>>;
}
const START: QuestionCardState = { index: 0, large: false, files: {} };
const cards = new Map<string, QuestionCardState>(), listeners = new Set<() => void>();
const keyOf = (threadId: string, requestId: string) => JSON.stringify([threadId, requestId]);
const change = (key: string, next: (card: QuestionCardState) => QuestionCardState) => { cards.set(key, next(cards.get(key) ?? START)); listeners.forEach((listener) => listener()); };

/** What a card shows beside the typed answers. It outlives the card, which goes when another chat is shown. */
export function useQuestionCard(threadId: string, requestId: string) {
  const key = keyOf(threadId, requestId);
  const card = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => cards.get(key) ?? START);
  return { card, set: (patch: Partial<Pick<QuestionCardState, "index" | "large">>) => change(key, (card) => ({ ...card, ...patch })) };
}
const release = (file: AnswerFile) => { if (file.preview) URL.revokeObjectURL(file.preview); if (file.id) void bridge.request("releaseAttachment", { attachmentId: file.id }).catch(() => undefined); };
const patchFile = (key: string, question: string, fileKey: string, patch: Partial<AnswerFile>) => change(key, (card) => ({ ...card, files: { ...card.files, [question]: (card.files[question] ?? []).map((file) => file.key === fileKey ? { ...file, ...patch } : file) } }));
const base64 = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => { const url = String(reader.result); resolve(url.slice(url.indexOf(",") + 1)); }; reader.onerror = () => reject(new Error(`Could not read '${file.name}'.`)); reader.readAsDataURL(file);
});
export async function addAnswerFiles(threadId: string, requestId: string, question: string, added: ReadonlyArray<File>): Promise<void> {
  const key = keyOf(threadId, requestId);
  const files = added.map((file): AnswerFile => ({ key: crypto.randomUUID(), file, ...(file.type.startsWith("image/") ? { preview: URL.createObjectURL(file) } : {}) }));
  change(key, (card) => ({ ...card, files: { ...card.files, [question]: [...card.files[question] ?? [], ...files] } }));
  await Promise.all(files.map(async ({ key: fileKey, file }) => {
    try {
      const input = attachmentUploadInput(file.name || "image.png", file.type, file.size);
      const ready = await bridge.request<DraftAttachment>("uploadAttachment", { name: input.name, mimeType: input.mimeType, base64: await base64(file), threadId, answer: true }, 6 * 60_000);
      if (cards.get(key)?.files[question]?.some((entry) => entry.key === fileKey)) patchFile(key, question, fileKey, { id: ready.attachment!.id });
      else void bridge.request("releaseAttachment", { attachmentId: ready.attachment!.id }).catch(() => undefined);
    } catch (cause) { patchFile(key, question, fileKey, { error: cause instanceof Error ? cause.message : String(cause) }); }
  }));
}
export function removeAnswerFile(threadId: string, requestId: string, question: string, fileKey: string): void {
  const key = keyOf(threadId, requestId), file = cards.get(key)?.files[question]?.find((entry) => entry.key === fileKey);
  if (file) release(file);
  change(key, (card) => ({ ...card, files: { ...card.files, [question]: (card.files[question] ?? []).filter((entry) => entry.key !== fileKey) } }));
}
/** After the answer went out, whose files the server now keeps. */
export function forgetQuestionCard(threadId: string, requestId: string): void {
  const key = keyOf(threadId, requestId);
  for (const file of Object.values(cards.get(key)?.files ?? {}).flat()) if (file.preview) URL.revokeObjectURL(file.preview);
  cards.delete(key); listeners.forEach((listener) => listener());
}
/** The files of a question that closed unanswered, for the message box. */
export function takeAnswerFiles(threadId: string, requestId: string): File[] {
  const files = Object.values(cards.get(keyOf(threadId, requestId))?.files ?? {}).flat();
  files.forEach(release); cards.delete(keyOf(threadId, requestId)); listeners.forEach((listener) => listener());
  return files.map(({ file }) => file);
}
onAnswersPruned((threadId, keep) => {
  for (const [key, card] of cards) {
    const [thread, requestId] = JSON.parse(key) as [string, string];
    if (thread !== threadId || keep.has(requestId)) continue;
    Object.values(card.files).flat().forEach(release); cards.delete(key);
  }
});

export interface QuestionTransfer {
  readonly threadId: string; readonly requestId: string; readonly index: number;
  readonly answers: Record<string, PendingUserInputDraftAnswer>;
  readonly files: ReadonlyArray<{ readonly question: string; readonly name: string; readonly type: string; readonly base64: string }>;
}
/** The card as it stands, to open its page in an editor tab. */
export async function questionTransfer(threadId: string, requestId: string): Promise<QuestionTransfer> {
  const card = cards.get(keyOf(threadId, requestId)) ?? START;
  return { threadId, requestId, index: card.index, answers: recalledQuestionAnswers(threadId, requestId) ?? {},
    files: await Promise.all(Object.entries(card.files).flatMap(([question, files]) => files.map(async ({ file }) => ({ question, name: file.name, type: file.type, base64: await base64(file) })))) };
}
export function receiveQuestion({ threadId, requestId, index, answers, files }: QuestionTransfer): void {
  const key = keyOf(threadId, requestId);
  // A tab that shows this chat already keeps its own answer.
  const fresh = !recalledQuestionAnswers(threadId, requestId) || !Object.values(recalledQuestionAnswers(threadId, requestId)!).some((answer) => answer.customAnswer || answer.selectedOptionValues?.length);
  if (fresh) rememberQuestionAnswers(threadId, requestId, answers);
  change(key, (card) => ({ ...card, index, large: true }));
  if (fresh) for (const question of new Set(files.map((file) => file.question)))
    void addAnswerFiles(threadId, requestId, question, files.filter((file) => file.question === question).map((file) => new File([Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0))], file.name, { type: file.type })));
}

/** The answer field used last, while it is there: text cited from the chat goes into it instead of the message box. */
let field: HTMLTextAreaElement | null = null;
export const setAnswerField = (next: HTMLTextAreaElement | null): void => { field = next; };
export function citeInAnswer(text: string): boolean {
  if (!field?.isConnected || field.disabled) return false;
  const quote = text.trim().split("\n").map((line) => `> ${line}`.trimEnd()).join("\n"), before = field.value.slice(0, field.selectionStart);
  field.focus();
  // A native edit, so the field's own undo takes it back in one step.
  document.execCommand("insertText", false, `${!before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n"}${quote}\n\n`);
  return true;
}
