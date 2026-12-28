/** The message box on the person's other computers. The extension says what is to be done with it (`HostStateSnapshot.unsent`); only here it is known whether the box still is as it was. */
import { useEffect, useRef, useState } from "react";
import { bridge } from "./bridge-client";
import { PROVIDER_SEND_TURN_MAX_ATTACHMENTS } from "@t3tools/contracts/chatAttachment";
import { joinUnsent, type TakenUnsent, type UnsentOffer } from "../shared/unsentText";
import type { ViewDraft } from "../shared/viewDraft";
import { isPicture, liveAttachments } from "../shared/pictureLabels";
import { afterComposing } from "./borrowedFocus";
import { hasPendingAttachmentWork, forgetReplaced } from "./composerAttachments";
import { clearDraft, draftIsBeingSent, draftTextEditor, fillFromElsewhere, readDraft, updateDraft, withOwnNumbers } from "./composerDrafts";
import { fieldIsOpen, fieldsClosed } from "./openFields";
import { hasPendingKeys } from "./pendingKeys";

const TRIES = 5, NEXT_TRY_MS = 2_000;
const release = (files: ReadonlyArray<{ readonly attachment?: { readonly id: string } | undefined }>) => { for (const { attachment } of files) if (attachment) void bridge.request("releaseAttachment", { attachmentId: attachment.id }).catch(() => undefined); };

/** The box does not take it. Files it has already stay. */
function giveBack(before: ViewDraft, { id, draft }: TakenUnsent): void {
  const known = new Set(before.attachments?.map(({ key }) => key)); release((draft?.attachments ?? []).filter(({ key }) => !known.has(key)));
  if (id) void bridge.request("dropUnsent", { id }).catch(() => undefined);
}

/** One step of the box's undo, so what was typed here before can still be taken back. A text that was sent or deleted elsewhere leaves none, as after a send here: it must not come back. */
function fill(draftKey: string, { draft, revision }: TakenUnsent): void {
  const before = readDraft(draftKey);
  if (!draft) { fillFromElsewhere(revision, () => clearDraft(draftKey)); release(before.attachments ?? []); return; }
  const shown = withOwnNumbers(draftKey, draft), files = shown.attachments ?? [], here = new Set(files.map(({ key }) => key));
  fillFromElsewhere(revision, () => updateDraft(draftKey, (current) => ({ ...current, text: shown.text, contexts: shown.contexts,
    // Those that are not in it any more wait aside, as an undo can bring them back.
    attachments: [...(current.attachments ?? []).filter(({ key }) => !here.has(key)).map((file) => ({ ...file, aside: true })), ...files.map(({ aside: _, ...file }) => file)] }), "borrow-focus"));
  if (files.some(isPicture) || before.attachments?.length) forgetReplaced(draftKey);
}
/** Puts it below the own text, as one step of the undo. Says when that is too much for one message. */
function add(draftKey: string, taken: TakenUnsent): boolean | string {
  const { draft, revision } = taken, before = readDraft(draftKey), both = joinUnsent(before, withOwnNumbers(draftKey, draft!));
  if (liveAttachments(both.text, both.attachments).length > PROVIDER_SEND_TURN_MAX_ATTACHMENTS) { giveBack(before, taken); return `Both together have more files than the ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} one message can take.`; }
  fillFromElsewhere(revision, () => updateDraft(draftKey, () => both, "borrow-focus"), true); return true;
}
/** False when the box, or what is beside it, changed on the way, or `wanted` says so. A problem is for the person to read. */
async function take(draftKey: string, threadId: string, both = false, wanted = () => true): Promise<boolean | string> {
  const chat = bridge.chatId, before = readDraft(draftKey), taken = await bridge.request<TakenUnsent | null>("takeUnsent", { threadId, ...(both ? { both } : {}) }, 6 * 60_000);
  if (!taken) return true;
  if (taken.problem) return taken.problem;
  // Asked for both, it goes in as soon as nothing else is being written. By itself it comes again.
  do { if (both) await fieldsClosed(); await new Promise<void>(afterComposing); } while (both && fieldIsOpen());
  if (wanted() && !fieldIsOpen() && bridge.chatId === chat && readDraft(draftKey) === before && !draftIsBeingSent(draftKey) && !hasPendingKeys(draftKey) && !hasPendingAttachmentWork(draftKey) && draftTextEditor(draftKey)) { if (both) return add(draftKey, taken); fill(draftKey, taken); return true; }
  giveBack(before, taken); return both ? "Your text changed meanwhile. Try again." : false;
}
/** `ready`: the box can take a text now, which nothing else holds. Tells of another text when the box has one of its own. */
export function useUnsentText({ unsent, draftKey, threadId, ready, hasKeys, onProblem }: { readonly unsent: UnsentOffer | undefined; readonly draftKey: string; readonly threadId: string | undefined; readonly ready: boolean; readonly hasKeys: boolean; readonly onProblem: (message: string) => void }) {
  const [tries, setTries] = useState(0), wanted = useRef(false), step = !hasKeys ? unsent?.step : unsent && unsent.step !== "empty" ? "offer" : undefined, revision = unsent?.revision;
  useEffect(() => setTries(0), [draftKey, step, revision]);
  // The text comes from the extension, which cannot see whether the box still is as it was.
  useEffect(() => {
    if (!threadId || !ready || step !== "take" && step !== "empty" || tries >= TRIES) return;
    let gone = false, timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => { if (!gone) timer = setTimeout(() => setTries((tries) => tries + 1), NEXT_TRY_MS); };
    void take(draftKey, threadId, false, () => !gone).then((done) => { if (typeof done === "string") { if (wanted.current && !gone) onProblem(done); wanted.current = false; } else if (done) wanted.current = false; else again(); }, again);
    return () => { gone = true; clearTimeout(timer); };
  }, [draftKey, threadId, ready, step, revision, tries]);
  return { other: step === "offer" ? unsent! : null,
    /** Puts the other text below the one here. */
    useBoth: async () => {
      if (hasPendingAttachmentWork(draftKey) || liveAttachments(readDraft(draftKey).text, readDraft(draftKey).attachments).some((file) => !file.attachment)) { onProblem("Wait for attachments to finish preparing, then try again."); return; }
      const done = await take(draftKey, threadId!, true).catch(() => false); if (done !== true) onProblem(done || "The other text could not be fetched. Try again.");
    },
    /** The box is empty now, and the other text is asked for. */
    want: () => { wanted.current = true; },
    keepMine: () => { void bridge.request("keepUnsent", { threadId, revision }).catch((cause: unknown) => onProblem(cause instanceof Error ? cause.message : String(cause))); } };
}
