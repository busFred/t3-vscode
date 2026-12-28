/** The message box on the person's other computers. The extension says what is to be done with it (`HostStateSnapshot.unsent`); only here it is known whether the box still is as it was. */
import { useEffect, useRef, useState } from "react";
import { bridge } from "./bridge-client";
import type { TakenUnsent, UnsentOffer } from "../shared/unsentText";
import { isPicture } from "../shared/pictureLabels";
import { afterComposing } from "./borrowedFocus";
import { hasPendingAttachmentWork, forgetReplaced } from "./composerAttachments";
import { clearDraft, draftIsBeingSent, draftTextEditor, fillFromElsewhere, readDraft, updateDraft, withOwnNumbers } from "./composerDrafts";
import { hasPendingKeys } from "./pendingKeys";

const TRIES = 5, NEXT_TRY_MS = 2_000;
const release = (files: ReadonlyArray<{ readonly attachment?: { readonly id: string } | undefined }>) => { for (const { attachment } of files) if (attachment) void bridge.request("releaseAttachment", { attachmentId: attachment.id }).catch(() => undefined); };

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
/** False when the box, or what is beside it, changed on the way. A problem is for the person to read. */
async function take(draftKey: string, threadId: string): Promise<boolean | string> {
  const chat = bridge.chatId, before = readDraft(draftKey), taken = await bridge.request<TakenUnsent | null>("takeUnsent", { threadId }, 6 * 60_000);
  if (!taken) return true;
  if (taken.problem) return taken.problem;
  await new Promise<void>(afterComposing);
  if (bridge.chatId === chat && readDraft(draftKey) === before && !draftIsBeingSent(draftKey) && !hasPendingKeys(draftKey) && !hasPendingAttachmentWork(draftKey) && draftTextEditor(draftKey)) { fill(draftKey, taken); return true; }
  const known = new Set(before.attachments?.map(({ key }) => key)); release((taken.draft?.attachments ?? []).filter(({ key }) => !known.has(key)));
  return false;
}
/** `ready`: the box can take a text now, which nothing else holds. Says since when there is another text, when the box has one of its own. */
export function useUnsentText({ unsent, draftKey, threadId, ready, hasKeys, onProblem }: { readonly unsent: UnsentOffer | undefined; readonly draftKey: string; readonly threadId: string | undefined; readonly ready: boolean; readonly hasKeys: boolean; readonly onProblem: (message: string) => void }) {
  const [tries, setTries] = useState(0), wanted = useRef(false), step = !hasKeys ? unsent?.step : unsent && unsent.step !== "empty" ? "offer" : undefined, revision = unsent?.revision;
  useEffect(() => setTries(0), [draftKey, step, revision]);
  // The text comes from the extension, which cannot see whether the box still is as it was.
  useEffect(() => {
    if (!threadId || !ready || step !== "take" && step !== "empty" || tries >= TRIES) return;
    let gone = false, timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => { if (!gone) timer = setTimeout(() => setTries((tries) => tries + 1), NEXT_TRY_MS); };
    void take(draftKey, threadId).then((done) => { if (typeof done === "string") { if (wanted.current && !gone) onProblem(done); wanted.current = false; } else if (done) wanted.current = false; else again(); }, again);
    return () => { gone = true; clearTimeout(timer); };
  }, [draftKey, threadId, ready, step, revision, tries]);
  return { otherSince: step === "offer" ? unsent!.since : null,
    /** The box is empty now, and the other text is asked for. */
    want: () => { wanted.current = true; },
    keepMine: () => { void bridge.request("keepUnsent", { threadId }).catch((cause: unknown) => onProblem(cause instanceof Error ? cause.message : String(cause))); } };
}
