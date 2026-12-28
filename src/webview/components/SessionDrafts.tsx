import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookmarkIcon, ChevronDownIcon, Clock3Icon, PencilIcon, SendHorizontalIcon, XIcon } from "lucide-react";
import type { SavedDraft } from "../../shared/bridge";
import { DRAFT_TIME_PROBLEMS, draftTimeText, isAhead, quickDraftTimes, resolveDraftTime, type DraftTimeProblem } from "../../shared/draftTime";
import { HarmButton } from "../secondClick";
import { useDateTimeFormat } from "../timeFormat";
import { RowMenu } from "./RowMenu";

/** Asks when a message goes out, in this computer's time zone. As T3 Code's `SendTimePicker`. */
function SendTimePopup({ anchor, sendAt, busy, onSave, onRemoveTime, onClose }: { readonly anchor: HTMLElement; readonly sendAt: string | null; readonly busy: boolean; readonly onSave: (sendAt: string) => void; readonly onRemoveTime?: (() => void) | undefined; readonly onClose: () => void }) {
  const id = useId(), panel = useRef<HTMLFormElement>(null), [opened] = useState(() => new Date()), quick = quickDraftTimes(opened), { timeOfDay, is24Hour } = useDateTimeFormat();
  const [text, setText] = useState(() => draftTimeText(isAhead(sendAt, opened) ? new Date(sendAt) : quick.tomorrow)), [problem, setProblem] = useState<DraftTimeProblem>();
  const change = (next: string) => { setText(next); setProblem(undefined); };
  useLayoutEffect(() => {
    const place = () => {
      const node = panel.current; if (!node) return;
      const { width, height } = node.getBoundingClientRect(), at = anchor.getBoundingClientRect();
      node.style.left = `${Math.max(8, Math.min(at.right - width, innerWidth - width - 8))}px`; node.style.top = `${Math.max(8, at.top - height - 4)}px`;
    };
    place(); window.addEventListener("resize", place); return () => window.removeEventListener("resize", place);
  }, [anchor, problem]);
  // A click elsewhere closes it, as every menu here.
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node)) onClose(); };
    document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside);
  }, [onClose]);
  const choice = (label: string, at: Date) => <button type="button" className="btn" disabled={at <= opened} onClick={() => change(draftTimeText(at))}>{label}</button>;
  // Browsers show the date and the hours by their own language, so 24-hour needs a text field.
  const field = is24Hour ? { type: "text", value: text, placeholder: "2026-12-28 09:00", autoComplete: "off" } : { type: "datetime-local", value: text.replace(" ", "T") };
  return createPortal(<form ref={panel} className="send-time" role="dialog" aria-labelledby={id} onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); onClose(); } }} onSubmit={(event) => {
    event.preventDefault(); if (busy) return;
    const time = resolveDraftTime(text, new Date()); if (time.problem === undefined) onSave(time.sendAt); else setProblem(time.problem);
  }}>
    <div className="send-time-head"><strong id={id}>Send at</strong><input {...field} autoFocus aria-labelledby={id} aria-invalid={problem === undefined ? undefined : true} onChange={(event) => change(event.target.value)} /></div>
    <div className="send-time-choices">{choice("In 1 hour", quick.inOneHour)}{choice(`Tonight ${timeOfDay(quick.tonight)}`, quick.tonight)}{choice(`Tomorrow ${timeOfDay(quick.tomorrow)}`, quick.tomorrow)}</div>
    {problem === undefined ? null : <p role="alert">{DRAFT_TIME_PROBLEMS[problem]}</p>}
    <div className="send-time-actions">{onRemoveTime ? <button type="button" className="text-button" disabled={busy} onClick={onRemoveTime}>Remove the time</button> : null}
      <button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn" disabled={busy}>Save</button></div>
  </form>, document.body);
}

/** The arrow right of Send: keep the message on the session, or give it a time. */
export function SendOptions({ disabled, canSend, queues, keptSendAt, picking, onPicking, onSend, onSendAndClose, onSave }: {
  readonly disabled: boolean; readonly canSend: boolean; /** What Send does now: wait for the current turn. */ readonly queues: boolean; readonly keptSendAt: string | undefined;
  readonly picking: boolean; readonly onPicking: (open: boolean) => void; readonly onSend: () => void; /** Missing where the chat has no tab. */ readonly onSendAndClose: (() => void) | undefined; readonly onSave: (sendAt?: string) => Promise<boolean>;
}) {
  const arrow = useRef<HTMLButtonElement>(null), [menu, setMenu] = useState<{ x: number; y: number } | null>(null), closeMenu = useCallback(() => setMenu(null), []), closeTime = useCallback(() => onPicking(false), [onPicking]);
  const { shortDateTime } = useDateTimeFormat();
  return <>
    <button ref={arrow} type="button" className="send-button send-arrow" aria-label="More ways to send" title="More ways to send" aria-haspopup="menu" aria-expanded={!!menu} disabled={disabled}
      onClick={() => { const box = arrow.current!.getBoundingClientRect(); setMenu({ x: box.right, y: box.top - 4 }); }}><ChevronDownIcon size={13} aria-hidden="true" /></button>
    {menu ? <RowMenu label="More ways to send" x={menu.x} y={menu.y} above onClose={closeMenu} items={[
      { label: queues ? "Send after this turn" : "Send", disabled: !canSend, run: onSend },
      ...(onSendAndClose ? [{ label: "Send and close the tab", detail: "Alt+Enter", disabled: !canSend, run: onSendAndClose }] : []),
      { label: "Save as draft", ...(isAhead(keptSendAt, new Date()) ? { detail: shortDateTime(new Date(keptSendAt)) } : {}), run: () => { void onSave(); } },
      { label: "Send at a time…", run: () => onPicking(true) },
    ]} /> : null}
    {picking && arrow.current ? <SendTimePopup anchor={arrow.current} sendAt={keptSendAt ?? null} busy={disabled} onClose={closeTime} onSave={(sendAt) => { void onSave(sendAt).then((saved) => { if (saved) onPicking(false); }); }} /> : null}
  </>;
}

/** The chat's drafts above the message box. */
export function DraftsSection({ drafts, open, onOpen, busy, editBlocked, onAction, onEdit }: {
  readonly drafts: ReadonlyArray<SavedDraft>; readonly open: boolean; readonly onOpen: (open: boolean) => void; readonly busy: boolean;
  /** Set while something else holds the message box, such as an open question. */ readonly editBlocked: string | null;
  readonly onAction: (draft: SavedDraft, action: "send" | "remove" | "time", sendAt?: string | null) => void; readonly onEdit: (draft: SavedDraft) => void;
}) {
  const { shortDateTime } = useDateTimeFormat(), [timing, setTiming] = useState<{ readonly id: string; readonly button: HTMLElement } | null>(null), closeTime = useCallback(() => setTiming(null), []);
  const next = drafts.flatMap(({ sendAt }) => sendAt ?? []).sort((a, b) => Date.parse(a) - Date.parse(b))[0], failed = drafts.some(({ error }) => error !== null), timed = timing ? drafts.find(({ id }) => id === timing.id) : undefined;
  return <section className="drafts-section">
    <button className="activity-summary" aria-label={`${open ? "Collapse" : "Expand"} drafts`} aria-expanded={open} onClick={() => onOpen(!open)}><BookmarkIcon size={14} /><span>{drafts.length} {drafts.length === 1 ? "draft" : "drafts"}</span>
      {failed && !open ? <span className="draft-failed">Not sent</span> : <span className="draft-note">{open || !next ? "The agent does not see these" : `Next goes out ${shortDateTime(new Date(next))}`}</span>}<ChevronDownIcon size={13} className={open ? "expanded" : ""} /></button>
    {open ? <ul className="queue-list draft-list" aria-label="Drafts">{drafts.map((draft) => {
      const off = busy || draft.isSending;
      return <li className="queued-message" key={draft.id}>
        <span className="queued-preview" dir="auto" title={draft.preview}>{draft.preview || `${draft.fileCount} ${draft.fileCount === 1 ? "file" : "files"}`}</span>
        {draft.isSending ? <span className="draft-note">Sending</span> : draft.sendAt ? <span className="draft-time">{shortDateTime(new Date(draft.sendAt))}</span> : null}
        <button className="icon-button" aria-label="Send draft now" title="Send now" disabled={off} onClick={() => onAction(draft, "send")}><SendHorizontalIcon size={13} /></button>
        <button className="icon-button" aria-label="Edit draft" title={editBlocked ?? "Take into the message box to edit"} disabled={off || editBlocked !== null} onClick={() => onEdit(draft)}><PencilIcon size={13} /></button>
        <button className="icon-button" aria-label="Set a time for the draft" title="Set a time" aria-expanded={timing?.id === draft.id} disabled={off} onClick={(event) => setTiming({ id: draft.id, button: event.currentTarget })}><Clock3Icon size={13} /></button>
        <HarmButton className="icon-button" target={`${draft.id}:${draft.revision}`} hint="Not removed. Click again to remove this draft." aria-label="Remove draft" title="Remove draft" disabled={off} onConfirm={() => onAction(draft, "remove")}><XIcon size={13} /></HarmButton>
        {draft.error === null ? null : <span className="draft-failed">Not sent: {draft.error}</span>}
      </li>;
    })}</ul> : null}
    {timing && timed ? <SendTimePopup key={timing.id} anchor={timing.button} sendAt={timed.sendAt} busy={busy} onClose={closeTime} onSave={(sendAt) => { setTiming(null); onAction(timed, "time", sendAt); }}
      onRemoveTime={timed.sendAt ? () => { setTiming(null); onAction(timed, "time", null); } : undefined} /> : null}
  </section>;
}
