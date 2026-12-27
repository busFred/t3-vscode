import { useKeptUndo } from "../keptUndo";
import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

/** The user's words and files on one option. Empty again and left, it is gone. */
export function OptionNote({ undoId, label, text, focus, files, onEditingKey, onChange, onFiles, onFocus, onLeave, onDone }: {
  /** Whose undo it goes on with, when it comes back. */
  readonly undoId: string; readonly label: string; readonly text: string;
  /** It was just opened. */
  readonly focus: boolean;
  readonly files: ReactNode;
  readonly onEditingKey: (event: KeyboardEvent) => boolean; readonly onChange: (text: string) => void; readonly onFiles: (files: ReadonlyArray<File>) => void;
  readonly onFocus: (field: HTMLTextAreaElement) => void; readonly onLeave: () => void; readonly onDone: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null), undo = useKeptUndo(undoId, text);
  useLayoutEffect(() => { if (focus) field.current?.focus(); }, []);
  useLayoutEffect(() => { const input = field.current; if (!input) return; input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight + 2, 200)}px`; }, [text]);
  return <div className="question-note-box" onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); event.stopPropagation(); onFiles([...event.dataTransfer.files]); }}>
    <textarea ref={field} rows={1} className="question-note" aria-label={`Note on ${label}`} value={text} onInput={undo.onInput} onChange={(event) => onChange(event.target.value)} onFocus={(event) => { undo.onFocus(event); onFocus(event.currentTarget); }}
      // The window lost the keyboard, as to a file dialog, and not the note.
      onBlur={(event) => { if (document.activeElement !== event.currentTarget) onLeave(); }}
      onPaste={(event) => { if (!event.clipboardData.files.length) return; event.preventDefault(); onFiles([...event.clipboardData.files]); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape" ? text !== "" : onEditingKey(event) ? (event.preventDefault(), true) : event.key !== "Enter" || event.shiftKey) return;
        event.preventDefault(); event.stopPropagation(); onLeave(); onDone();
      }} />
    {files}
  </div>;
}
