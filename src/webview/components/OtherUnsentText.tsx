import { useState } from "react";
import { PencilLineIcon } from "lucide-react";
import { useDateTimeFormat } from "../timeFormat";

/** Both computers have unsent text of their own in this session, so the person picks one. */
export function OtherUnsentText({ since, blocked, onUse, onKeepMine }: { readonly since: string; /** Set while something else holds the message box, such as an open question. */ readonly blocked: string | null; readonly onUse: () => Promise<void>; readonly onKeepMine: () => void }) {
  const { shortDateTime } = useDateTimeFormat(), [busy, setBusy] = useState(false), text = `Other unsent text from another computer, ${shortDateTime(new Date(since))}`;
  return <section className="other-unsent" role="status"><PencilLineIcon size={14} aria-hidden="true" /><span title={text}>{text}</span>
    <button type="button" className="btn" title={blocked ?? "Your text here moves to the drafts of this session"} disabled={busy || blocked !== null} onClick={() => { setBusy(true); void onUse().finally(() => setBusy(false)); }}>Use it</button>
    <button type="button" className="btn" title="Your other computers then show the text of this box" disabled={busy} onClick={onKeepMine}>Keep mine</button></section>;
}
