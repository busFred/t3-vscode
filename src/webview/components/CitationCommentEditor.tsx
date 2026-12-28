import type { AssistantCitation } from "../../shared/messageCitations.js";
import { ASSISTANT_CITATION_MAX_COMMENT_LENGTH } from "@t3tools/contracts/assistantCitations";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AssistantCitationSourceAnchor } from "./t3/assistantTextSelection";
import { quoteDisplayText } from "../../shared/assistantQuoteText";
import type { DraftAttachment } from "../../shared/composerAttachments";
import { editableComment } from "../../shared/pictureLabels";
import { useHoldsIncoming } from "../openFields";
import { pasteShownWords } from "../messageEditor/LabelWords";

export function CitationCommentEditor({ citation, attachments, anchor, onSave, onClose }: { readonly citation: AssistantCitation; /** The pictures that the comment can name. */ readonly attachments?: ReadonlyArray<DraftAttachment> | undefined; readonly anchor?: AssistantCitationSourceAnchor | undefined; /** False when the comment found no place. The window then stays. */ readonly onSave: (comment: string) => boolean; readonly onClose: () => void }) {
  useHoldsIncoming(); const [lost, setLost] = useState(false);
  const [opened] = useState(() => editableComment(citation.comment ?? "", attachments)), [shown, setShown] = useState(opened.text), comment = opened.restore(shown); const popup = useRef<HTMLDivElement>(null); const input = useRef<HTMLTextAreaElement>(null);
  const tooLong = comment.length > ASSISTANT_CITATION_MAX_COMMENT_LENGTH;
  // Typing the comment re-renders the popup; the quote does not change with it.
  const quote = useMemo(() => quoteDisplayText(citation.text, true), [citation.text]);
  const save = () => { if (!tooLong) setLost(!onSave(comment)); };
  useLayoutEffect(() => {
    const element = popup.current!; const bounds = anchor?.range.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    element.style.left = `${Math.max(8, Math.min(bounds?.left ?? (window.innerWidth - rect.width) / 2, window.innerWidth - rect.width - 8))}px`;
    element.style.top = `${Math.max(8, Math.min(bounds ? bounds.bottom + 8 : (window.innerHeight - rect.height) / 2, window.innerHeight - rect.height - 8))}px`;
    input.current?.focus();
    if (anchor && typeof Highlight !== "undefined" && CSS.highlights) CSS.highlights.set("t3-citation-comment", new Highlight(anchor.range));
    return () => { CSS.highlights?.delete("t3-citation-comment"); };
  }, [anchor]);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!popup.current?.contains(event.target as Node)) onClose(); };
    window.addEventListener("pointerdown", close); return () => window.removeEventListener("pointerdown", close);
  }, [onClose]);
  return <div ref={popup} className="citation-comment" role="dialog" aria-label="Comment on quote" onKeyDown={(event) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); save(); }
  }}>
    <blockquote className="citation-comment-quote">{quote}</blockquote>
    <textarea ref={input} aria-label="Comment on selected text" placeholder="Add an optional comment…" value={shown} rows={3} onPaste={pasteShownWords} onChange={(event) => setShown(event.target.value)} />
    {tooLong ? <p className="turn-error" role="alert">Comments can contain up to {ASSISTANT_CITATION_MAX_COMMENT_LENGTH.toLocaleString()} characters.</p> : null}
    {lost ? <p className="turn-error" role="alert">This comment could not be saved in the message now. Copy it before you close this.</p> : null}
    <div className="citation-comment-actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={tooLong} onClick={save}>Save</button></div>
  </div>;
}
