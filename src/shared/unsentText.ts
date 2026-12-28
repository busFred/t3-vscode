/**
 * What is typed and not sent, on all of the person's computers. The step comes from T3 Code `apps/web/src/components/chat/unsentText.logic.ts`;
 * the rule for several boxes on one computer is this extension's own.
 */
import type { SessionUnsent } from "@t3tools/contracts/sessionDrafts";
import type { ViewDraft } from "./viewDraft.js";
import { contextIsReferenced } from "./composerContext.js";
import { liveAttachments } from "./pictureLabels.js";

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
/** The other text, for the message box: put it in, empty the box, or ask. */
export interface UnsentOffer { readonly step: "take" | "empty" | "offer"; readonly revision: number; readonly since: string }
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
