import { useOwnUndo } from "../ownUndo";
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
  const field = useRef<HTMLTextAreaElement>(null); useOwnUndo(undoId, field);
  const latest = useRef(onLeave); latest.current = onLeave;
  useLayoutEffect(() => { if (focus) field.current?.focus(); }, []);
  useLayoutEffect(() => { const input = field.current; if (!input) return; input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight + 2, 200)}px`; }, [text]);
  return <div className="question-note-box" onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); event.stopPropagation(); onFiles([...event.dataTransfer.files]); }}>
    <textarea ref={field} rows={1} className="question-note" aria-label={`Note on ${label}`} value={text} onChange={(event) => onChange(event.target.value)} onFocus={(event) => onFocus(event.currentTarget)}
      // Left for something else here. Else the keyboard may have gone to a file dialog or an editor: VS Code empties the focus before the window tells of it.
      onBlur={(event) => { if (event.relatedTarget) onLeave(); else setTimeout(() => { if (field.current && document.hasFocus() && document.activeElement !== field.current) latest.current(); }, 150); }}
      onPaste={(event) => { if (!event.clipboardData.files.length) return; event.preventDefault(); onFiles([...event.clipboardData.files]); }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape" ? text !== "" : onEditingKey(event) ? (event.preventDefault(), true) : event.key !== "Enter" || event.shiftKey) return;
        event.preventDefault(); event.stopPropagation(); onLeave(); onDone();
      }} />
    {files}
  </div>;
}
