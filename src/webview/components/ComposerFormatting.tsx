import { useState, type ReactNode } from "react";
import { BoldIcon, ItalicIcon, UnderlineIcon, StrikethroughIcon, CodeIcon, SquareCodeIcon, LinkIcon, PaperclipIcon, ListIcon, ListEndIcon, ListOrderedIcon, ListTodoIcon, QuoteIcon, TableIcon, IndentDecreaseIcon, IndentIncreaseIcon, EllipsisIcon } from "lucide-react";
import type { MarkdownFormat } from "../../shared/composerEditing";

/** What can stand in cells: over several of them only what needs no text around them. */
const IN_CELLS: ReadonlySet<string> = new Set(["bold", "italic", "strike", "code", "attach"]), IN_CELL: ReadonlySet<string> = new Set([...IN_CELLS, "underline", "link"]);

export function ComposerFormatting({ disabled, listAssist, onListAssist, onAttach, onTable, table = null, onFormat, onIndent, assistIcon, tabs }: {
  readonly disabled: boolean; readonly listAssist: boolean;
  readonly onListAssist: () => void; readonly onAttach: () => void;
  /** Left out where no table can stand, as in an answer. */
  readonly onTable?: () => void;
  /** Where the cursor is: in one cell, or more of a table is marked. The others have no place in one. */
  readonly table?: "cell" | "wider" | null;
  readonly onFormat: (format: MarkdownFormat) => void;
  readonly onIndent: (outdent: boolean) => void;
  /** List assist as a picture beside the list buttons, not as words at the right end. */
  readonly assistIcon: boolean;
  /** Stands at the right end of the row, over the edge of the box. */
  readonly tabs?: ReactNode;
}) {
  const [all, setAll] = useState(false);
  const groups = [
    [["bold", "Bold", BoldIcon], ["italic", "Italic", ItalicIcon], ["underline", "Underline", UnderlineIcon], ["strike", "Strikethrough", StrikethroughIcon]],
    [["code", "Inline code", CodeIcon], ["fence", "Code block", SquareCodeIcon], ["quote", "Block quote", QuoteIcon]],
    [["link", "Insert Markdown link", LinkIcon], ["attach", "Attach files", PaperclipIcon]],
    [["bullet", "Bulleted list", ListIcon], ["number", "Numbered list", ListOrderedIcon], ["task", "Task list", ListTodoIcon]],
    [["table", "Table", TableIcon]],
    [["outdent", "Outdent (Shift+Tab)", IndentDecreaseIcon], ["indent", "Indent (Tab)", IndentIncreaseIcon]],
  ] as const;
  const assist = (className: string, content: ReactNode) => <button type="button" className={className} aria-label="List assist" aria-pressed={listAssist} title={assistIcon ? `List assist is ${listAssist ? "on: a new line in a list starts the next item" : "off"}` : `Automatic list continuation and numbering ${listAssist ? "enabled" : "disabled"}`} onClick={onListAssist}>{content}</button>;
  const row = <div {...(tabs ? {} : { id: "composer-formatting" })} className={all ? "composer-formatting all" : "composer-formatting"} role="toolbar" aria-label="Markdown formatting" onMouseDown={(event) => event.preventDefault()}>
    {groups.filter((group) => onTable || group[0][0] !== "table").map((group, index) => <div className="formatting-group" key={index}>{group.map(([format, label, Icon]) => <button type="button" key={format} className="icon-button" aria-label={label} title={label} disabled={disabled || table !== null && !(table === "cell" ? IN_CELL : IN_CELLS).has(format)} onClick={() => {
      if (format === "attach") onAttach(); else if (format === "table") onTable?.(); else if (format === "indent" || format === "outdent") onIndent(format === "outdent"); else onFormat(format);
    }}><Icon size={16} /></button>)}{assistIcon && group[0][0] === "bullet" ? assist("icon-button", <ListEndIcon size={16} />) : null}</div>)}
    {tabs ? <button type="button" className="icon-button formatting-more" aria-label="All formatting" title={all ? "Fewer" : "All formatting"} aria-expanded={all} onClick={() => setAll(!all)}><EllipsisIcon size={16} /></button> : null}
    {assistIcon ? null : <div className="formatting-right">{assist("list-assist-toggle", "List assist")}</div>}
  </div>;
  return tabs ? <div className="formatting-with-tabs">{row}{tabs}</div> : row;
}
