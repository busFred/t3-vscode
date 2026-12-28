import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PICTURE_WORDS_MAX_CHARS } from "@t3tools/shared/composerContextReferences";
import { fitsLabel } from "../../shared/pictureLabels";
import { pasteShownWords } from "../messageEditor/LabelWords";
import { useHoldsIncoming } from "../openFields";
import { openVisual } from "./ChatMedia";

/** A small window at a picture's label: its words, another picture for it, or neither. A click beside it keeps the words, Escape does not. It stays open when the words found no place. */
export function ImageCaptionEditor({ words, name, src, anchor, onSave, onReplace, onRemove, onClose }: {
  words: string; name: string; src?: string | undefined; anchor: { readonly left: number; readonly top: number; readonly bottom: number };
  onSave: (words: string) => boolean; onReplace: (words: string) => Promise<void>; onRemove: () => void; onClose: () => void;
}) {
  useHoldsIncoming();
  const [caption, setCaption] = useState(words), [lost, setLost] = useState(false), [replacing, setReplacing] = useState(false), fits = !caption.trim() || fitsLabel(caption.trim());
  const used = caption.length / PICTURE_WORDS_MAX_CHARS;
  const save = () => { if (fits) setLost(!onSave(caption)); };
  const input = useRef<HTMLTextAreaElement>(null), panel = useRef<HTMLDivElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  // Another picture may bring other words with it.
  useEffect(() => setCaption(words), [words]);
  useLayoutEffect(() => {
    const place = () => {
      const node = panel.current; if (!node) return;
      const { width, height } = node.getBoundingClientRect(), below = anchor.bottom + 8;
      node.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
      node.style.top = `${Math.max(8, below + height <= window.innerHeight - 8 ? below : anchor.top - height - 8)}px`;
    };
    place(); window.addEventListener("resize", place); return () => window.removeEventListener("resize", place);
  }, [anchor]);
  return <div className="image-caption-backdrop" onMouseDown={event => { if (event.target !== event.currentTarget || replacing) return; event.preventDefault(); if (fits) save(); else onClose(); }}>
    <div ref={panel} className="image-caption-editor" role="dialog" aria-modal="true" aria-label="Picture description" onKeyDown={event => {
      event.stopPropagation(); if (event.nativeEvent.isComposing) return;
      if (event.key === "Escape") { event.preventDefault(); if (!replacing) onClose(); }
      if (event.key === "Enter" && event.target === input.current && !replacing) { event.preventDefault(); save(); }
      if (event.key === "Tab") {
        const targets = [...event.currentTarget.querySelectorAll<HTMLElement>("textarea,button:not(:disabled)")]; const first = targets[0], last = targets.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
      {src ? <button className="image-caption-preview" aria-label="Preview image" title={name} onClick={() => openVisual({ title: caption || name, src, draft: true })}><img src={src} alt="" /></button> : null}
      <div className="image-caption-fields">
        <label>Description<textarea ref={input} rows={2} value={caption} maxLength={PICTURE_WORDS_MAX_CHARS} onPaste={pasteShownWords} onChange={event => setCaption(event.target.value.replace(/\s*\n\s*/g, " "))} aria-invalid={!fits || undefined} aria-describedby={fits ? undefined : "image-caption-error"} /></label>
        {used >= 0.8 ? <span className="image-caption-count" data-level={used >= 1 ? "full" : used >= 0.9 ? "near" : undefined}>{caption.length.toLocaleString("en-US")} / {PICTURE_WORDS_MAX_CHARS.toLocaleString("en-US")}</span> : null}
        {fits ? null : <p id="image-caption-error" className="image-caption-error" role="alert">A description can't have brackets, backslashes or double spaces.</p>}
        {lost ? <p className="image-caption-error" role="alert">This description could not be saved in the message now. Copy it before you close this.</p> : null}
        <div className="image-caption-actions">
          <button className="btn" disabled={replacing} title="You can also mark the label in the text and paste another picture over it; the words stay." onClick={() => { setReplacing(true); void onReplace(caption).finally(() => { setReplacing(false); input.current?.focus(); }); }}>Replace picture…</button>
          <button className="btn" disabled={replacing} onClick={onRemove}>Remove</button>
          <button className="btn primary" disabled={replacing || !fits} onClick={save}>Save</button>
        </div>
      </div>
    </div>
  </div>;
}
