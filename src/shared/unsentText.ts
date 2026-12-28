/**
 * What is typed and not sent, on all of the person's computers. The step and `joinUnsentTexts` come from T3 Code
 * `apps/web/src/components/chat/unsentText.logic.ts`; the rule for several boxes on one computer is this extension's own.
 */
import type { SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import type { ViewDraft } from "./viewDraft.js";
import { collectComposerContextReferences, formatComposerContextReference, replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { ComposerContextId } from "@t3tools/contracts/composerContext";
import { contextIsReferenced, sameContext, type ResponseReplyContext } from "./composerContext.js";
import { serializeAssistantCitation } from "./messageCitations.js";
import { inText, isPicture, liveAttachments } from "./pictureLabels.js";

/** What a box last had in common with its session's server. It is kept in the box's own record, so it and the text are always from the same moment. */
export interface SyncedUnsent {
  readonly revision: number;
  /** The name of what the box held at that revision. */
  readonly content: string;
  /** A save went out and its answer has not come. The server may have that text. */
  readonly sending?: true;
  /** What the server calls the files it has, by their key in the draft. `print` tells an edited file from that one. */
  readonly files?: Readonly<Record<string, { readonly id: string; readonly print: string }>>;
}
/** The other text, for the message box: put it in, empty the box, or ask. `readable`: its words are here already, to be read beside the own ones. */
export interface UnsentOffer { readonly step: "take" | "empty" | "offer"; readonly revision: number; readonly since: string; readonly readable?: true }
/** The other text to read, with the names of its files. */
export interface OtherUnsent { readonly text: string; readonly files: ReadonlyArray<string> }
/** What the box gets. `draft` is null for an empty one; `problem` says why it cannot be shown here. */
export interface TakenUnsent { readonly revision: number; readonly draft: ViewDraft | null; readonly problem?: string }

/**
 * `take` fills the box, `empty` clears a text sent or deleted elsewhere, `adopt` keeps what was typed here after such a clearing, and `offer`
 * leaves two different texts to the person.
 */
export type UnsentStep = "none" | "save" | "take" | "empty" | "adopt" | "offer";

/** Each box of this extension writes under its computer and its own id, `computer.box`. */
export const unsentWriter = (computer: string, box: string): string => `${computer}.${box}`;
const isOtherBoxHere = (writer: string, own: string): boolean => writer !== own && own.includes(".") && writer.startsWith(own.slice(0, own.indexOf(".") + 1));

export function nextUnsentStep({ synced, box, remote, writer }: { readonly synced: Pick<SyncedUnsent, "revision" | "content">; readonly box: string; readonly remote: SessionUnsent | null; readonly writer: string }): UnsentStep {
  const unchangedHere = box === synced.content;
  if (remote && remote.revision > synced.revision) {
    // Nobody wrote since this box did, so the box counts, also after a lost answer.
    if (remote.writer === writer) return remote.isEmpty && box === "" ? "none" : "save";
    if (remote.isEmpty) return !unchangedHere ? "adopt" : box === "" ? "none" : "empty";
    // Each tab has a box of its own. While the text of another one on this computer is with the server, this one neither takes it nor writes over it.
    if (isOtherBoxHere(remote.writer, writer)) return "none";
    return box === "" || unchangedHere ? "take" : "offer";
  }
  return unchangedHere ? "none" : "save";
}

export const holdsUnsent = ({ text, contexts, attachments }: ViewDraft): boolean => !!text.trim() || liveAttachments(text, attachments).length > 0 || contexts.some((context) => contextIsReferenced("", context));
const ordered = (_key: string, value: unknown): unknown => value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1)) : value;
/** All that makes two boxes the same message. The same after a reload, and empty for an empty box. `print` is of a file's bytes: an edited picture can keep its size. */
export function unsentContent(draft: ViewDraft, print: (key: string) => string): string {
  if (!holdsUnsent(draft)) return "";
  return JSON.stringify([draft.text.trim(), liveAttachments(draft.text, draft.attachments).map(({ key }) => print(key)), draft.contexts.filter((context) => contextIsReferenced(draft.text, context))], ordered);
}
export function parseSyncedUnsent(raw: unknown): SyncedUnsent | undefined {
  const { revision, content, sending, files } = (raw ?? {}) as Record<string, unknown>;
  if (!Number.isSafeInteger(revision) || Number(revision) < 0 || typeof content !== "string") return undefined;
  const known = Object.entries((files ?? {}) as Record<string, { id?: unknown; print?: unknown } | null>).flatMap(([key, file]) => typeof file?.id === "string" && typeof file.print === "string" ? [[key, { id: file.id, print: file.print }] as const] : []);
  return { revision: Number(revision), content, ...(sending === true ? { sending } : {}), ...(known.length ? { files: Object.fromEntries(known) } : {}) };
}

/** The own message, then what only the other one has. `other` names its files as this box does. The caller has to look at how many files that makes. */
export function joinUnsent<D extends ViewDraft>(own: D, other: ViewDraft): D {
  const reply = ({ text, contexts }: ViewDraft) => contexts.find((context): context is ResponseReplyContext => context.type === "response" && contextIsReferenced(text, context)), ours = reply(own), theirs = reply(other);
  const mine = new Map(own.attachments?.map((file) => [file.key, file])), ids = new Map((other.attachments ?? []).flatMap((file) => { const id = mine.get(file.key)?.contextId; return !isPicture(file) && id && file.contextId && id !== file.contextId ? [[file.contextId, id] as const] : []; }));
  let text = !ids.size ? other.text : replaceComposerContextReferences(other.text, (reference) => ids.has(reference.contextId) ? formatComposerContextReference({ ...reference, contextId: ComposerContextId.make(ids.get(reference.contextId)!) }) : reference.source), lead = "", quote = "";
  // A message replies to one, whose label leads it. Beside an own reply the other one becomes a quote of what it was for.
  if (theirs && !(ours && sameContext(ours, theirs))) {
    const at = collectComposerContextReferences(text).find(({ contextId }) => contextId === theirs.record.contextId)!;
    if (ours) quote = serializeAssistantCitation(theirs.record.citation); else lead = `${at.source} `;
    text = text.slice(0, at.start) + text.slice(at.end).replace(/^\s+/, "");
  }
  const joined = lead + joinUnsentTexts(own.text, text, quote), files = [...(own.attachments ?? []).map((file) => { const there = other.attachments?.find(({ key }) => key === file.key); return there && file.contextId ? { ...there, contextId: file.contextId } : file; }), ...(other.attachments ?? []).filter(({ key }) => !mine.has(key))], shown = inText(joined, files);
  return { ...own, text: joined, contexts: [...own.contexts, ...other.contexts.filter((context) => !own.contexts.some((known) => sameContext(known, context)) && !(ours && context.type === "response"))],
    attachments: files.map((file) => { const { aside, ...rest } = file; return !aside || !shown.has(file.key) ? file : rest; }) };
}

const FENCE = /^\s*(`{3,}|~{3,}|\$\$)/;

/** The paragraphs of a text. A code block or formula stays in one piece. */
function paragraphsOf(text: string): string[] {
  const paragraphs: string[] = [];
  let lines: string[] = [];
  let fence: string | undefined;
  for (const line of text.trim().split("\n")) {
    const mark = FENCE.exec(line)?.[1];
    if (mark && (fence === undefined || fence === mark)) fence = fence ? undefined : mark;
    if (line.trim() !== "" || fence) lines.push(line);
    else if (lines.length > 0) {
      paragraphs.push(lines.join("\n"));
      lines = [];
    }
  }
  return lines.length > 0 ? [...paragraphs, lines.join("\n")] : paragraphs;
}

/** Where a sentence or line ends. */
const SENTENCE_END = /[.!?:]\s+|\n/g;
/** What opens and closes a link, a piece of code or bold text. */
const MARKS = /\*\*|[[\]()`]/g;

const sharedLength = (one: string, other: string) => {
  const most = Math.min(one.length, other.length);
  let length = 0;
  while (length < most && one.charCodeAt(length) === other.charCodeAt(length)) length += 1;
  return length;
};

/** The end of a paragraph from its first sentence that the other one does not start with. */
function withoutSharedSentences(paragraph: string, other: string): string {
  if (FENCE.test(paragraph) || paragraph.startsWith("|")) return paragraph;
  let shared = sharedLength(paragraph, other);
  // The space behind the last sentence they share.
  if (shared === other.length) shared += paragraph.slice(shared).search(/\S|$/);
  const open = { "[": 0, "(": 0, "`": 0, "**": 0 };
  let read = 0;
  let end = 0;
  for (const { index, 0: mark } of paragraph.matchAll(SENTENCE_END)) {
    const next = index + mark.length;
    if (next > shared) break;
    for (const [found] of paragraph.slice(read, next).matchAll(MARKS)) {
      if (found === "]") open["["] -= 1;
      else if (found === ")") open["("] -= 1;
      else open[found as keyof typeof open] += 1;
    }
    read = next;
    if (open["["] === 0 && open["("] === 0 && open["`"] % 2 === 0 && open["**"] % 2 === 0) {
      end = next;
    }
  }
  return paragraph.slice(end);
}

/**
 * Two texts that grew apart as one: all of the first, then what only the second one has. `replyQuote`
 * is the message that only the second one replies to, for a message replies to one.
 */
export function joinUnsentTexts(first: string, second: string, replyQuote = ""): string {
  const [one, two] = [first.trim(), second.trim()];
  if (replyQuote === "") {
    if (one.startsWith(two)) return first;
    if (two.startsWith(one)) return second;
  }
  const parts = (rest: ReadonlyArray<string>) =>
    [first.trimEnd(), replyQuote, ...rest].filter((part) => part !== "").join("\n\n");
  if (one.startsWith(two)) return parts([]);
  const ours = paragraphsOf(one);
  const theirs = paragraphsOf(two);
  const shared = theirs.findIndex((paragraph, index) => paragraph !== ours[index]);
  if (shared === -1) return parts([]);
  const [next = "", ...others] = theirs.slice(shared);
  return parts([withoutSharedSentences(next, ours[shared] ?? ""), ...others]);
}
