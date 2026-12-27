import type { KeyboardEvent, ReactNode } from "react";

function moveByArrow(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>(".image-preview-button")], index = buttons.indexOf(event.target as HTMLElement);
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : -1;
  if (index < 0 || !buttons[next]) return;
  event.preventDefault(); buttons[next].focus();
}
/** What the user attached to a sent message: small, all of one size and in one row that scrolls sideways, however many there are. */
export function SentPictures({ count, children }: { readonly count: number; readonly children: ReactNode }) {
  return <><div className="attachments sent-pictures" role="group" aria-label={count === 1 ? "1 picture" : `${count} pictures`} onKeyDown={moveByArrow}>{children}</div>
    {count > 1 ? <p className="sent-pictures-count" aria-hidden="true">{count} pictures</p> : null}</>;
}
