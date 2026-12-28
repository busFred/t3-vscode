import { useId, useState } from "react";
import { ChevronDownIcon, PencilLineIcon } from "lucide-react";
import type { OtherUnsent, UnsentOffer } from "../../shared/unsentText";
import { useDateTimeFormat } from "../timeFormat";
import { useBridgeQuery } from "../useBridgeQuery";

/** Both computers have unsent text of their own in this session, so the person picks. The line opens to the other text, to read it beside the own one. */
export function OtherUnsentText({ threadId, other: { since, revision, readable }, blocked, onUseBoth, onUse, onKeepMine }: { readonly threadId: string; readonly other: UnsentOffer; /** Set while something else holds the message box, such as an open question. */ readonly blocked: string | null; readonly onUseBoth: () => Promise<void>; readonly onUse: () => Promise<void>; readonly onKeepMine: () => void }) {
  const id = useId(), { shortDateTime } = useDateTimeFormat(), [busy, setBusy] = useState(false), [opened, setOpened] = useState(false), open = opened && readable === true, title = `Other unsent text from another computer, ${shortDateTime(new Date(since))}`;
  const { data, pending } = useBridgeQuery<OtherUnsent | null>("readUnsent", { threadId }, open ? `${threadId}:${revision}` : null, 0);
  const choice = (label: string, hint: string, use: () => Promise<void>) => <button type="button" className="btn" title={blocked ?? hint} disabled={busy || blocked !== null} onClick={() => { setBusy(true); void use().finally(() => setBusy(false)); }}>{label}</button>;
  return <section className="other-unsent" role="status">
    {readable ? <button type="button" className="other-unsent-title" aria-expanded={open} aria-controls={open ? id : undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => setOpened(!opened)}><ChevronDownIcon size={14} aria-hidden="true" /><span title={title}>{title}</span></button>
      : <div className="other-unsent-title"><PencilLineIcon size={14} aria-hidden="true" /><span title={title}>{title}</span></div>}
    {choice("Use both", "Adds the other text below yours. What both start with stays once.", onUseBoth)}
    {choice("Use the other", "Your text here moves to the drafts of this session", onUse)}
    <button type="button" className="btn" title={readable ? "Your other computers then show the text of this box" : "Possible once the other text is here to read"} disabled={busy || !readable} onClick={onKeepMine}>Keep mine</button>
    {open ? <div id={id} className="other-unsent-text" tabIndex={0} role="region" aria-label="The other unsent text">{data ? <>{data.text}{data.files.length ? <small>{data.files.join(", ")}</small> : null}</> : pending ? "Loading…" : "The other text could not be fetched. Try again."}</div> : null}
  </section>;
}
