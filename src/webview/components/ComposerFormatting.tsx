import { useState, type ReactNode } from "react";
import { BoldIcon, ItalicIcon, UnderlineIcon, StrikethroughIcon, CodeIcon, SquareCodeIcon, LinkIcon, PaperclipIcon, ListIcon, ListOrderedIcon, ListTodoIcon, QuoteIcon, IndentDecreaseIcon, IndentIncreaseIcon, EllipsisIcon } from "lucide-react";
import type { MarkdownFormat } from "../../shared/composerEditing";

export function ComposerFormatting({ disabled, listAssist, onListAssist, onAttach, onFormat, onIndent, tabs }: {
  readonly disabled: boolean; readonly listAssist: boolean;
  readonly onListAssist: () => void; readonly onAttach: () => void;
  readonly onFormat: (format: MarkdownFormat) => void;
  readonly onIndent: (outdent: boolean) => void;
  /** Stands at the right end of the row, over the edge of the box. */
  readonly tabs?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const groups = [
    [["bold", "Bold", BoldIcon], ["italic", "Italic", ItalicIcon], ["underline", "Underline", UnderlineIcon], ["strike", "Strikethrough", StrikethroughIcon]],
    [["code", "Inline code", CodeIcon], ["fence", "Code block", SquareCodeIcon], ["quote", "Block quote", QuoteIcon]],
    [["link", "Insert Markdown link", LinkIcon], ["attach", "Attach files", PaperclipIcon]],
    [["bullet", "Bulleted list", ListIcon], ["number", "Numbered list", ListOrderedIcon], ["task", "Task list", ListTodoIcon]],
    [["outdent", "Outdent (Shift+Tab)", IndentDecreaseIcon], ["indent", "Indent (Tab)", IndentIncreaseIcon]],
  ] as const;
  const row = <div {...(tabs ? {} : { id: "composer-formatting" })} className={all ? "composer-formatting all" : "composer-formatting"} role="toolbar" aria-label="Markdown formatting" onMouseDown={(event) => event.preventDefault()}>
    {groups.map((group, index) => <div className="formatting-group" key={index}>{group.map(([format, label, Icon]) => <button type="button" key={format} className="icon-button" aria-label={label} title={label} disabled={disabled} onClick={() => {
      if (format === "attach") onAttach(); else if (format === "indent" || format === "outdent") onIndent(format === "outdent"); else onFormat(format);
    }}><Icon size={16} /></button>)}</div>)}
    {tabs ? <button type="button" className="icon-button formatting-more" aria-label="All formatting" title={all ? "Fewer" : "All formatting"} aria-expanded={all} onClick={() => setAll(!all)}><EllipsisIcon size={16} /></button> : null}
    <div className="formatting-right">
      <button type="button" className="list-assist-toggle" aria-label="List assist" aria-pressed={listAssist} title={`Automatic list continuation and numbering ${listAssist ? "enabled" : "disabled"}`} onClick={onListAssist}>List assist</button>
    </div>
  </div>;
  return tabs ? <div className="formatting-with-tabs">{row}{tabs}</div> : row;
}
