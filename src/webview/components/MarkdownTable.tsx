import { useEffect, useRef, useState, type ComponentProps } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { serializeTableElementForChat, serializeTableElementToCsv, serializeTableElementToHtml, serializeTableElementToMarkdown } from "@t3tools/shared/markdownClipboard";
import { useActions } from "../actions";
import { writeClipboard } from "../imageClipboard";
import { RowMenu } from "./RowMenu";
import { renderTablePng } from "./t3/tablePng";

const MENU_WIDTH = 190;
const text = (value: string, type: string) => new Blob([value], { type });

/** The table as T3 Code's shared copy code reads one: a formula names its source, and a picture is no button. */
function copyable(table: HTMLTableElement): HTMLTableElement {
  const copy = table.cloneNode(true) as HTMLTableElement;
  for (const formula of copy.querySelectorAll(".katex")) {
    const latex = formula.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    if (latex == null) continue;
    const named = document.createElement("span"); named.dataset.markdownMath = "inline"; named.dataset.markdownCopy = `$${latex}$`;
    (formula.closest(".katex-display") ?? formula).replaceWith(named);
  }
  for (const shown of copy.querySelectorAll<HTMLElement>(".chat-image[data-source]")) {
    const picture = document.createElement("img"); picture.setAttribute("src", shown.dataset.source!); picture.alt = shown.querySelector("img")?.alt ?? "";
    shown.replaceWith(picture);
  }
  return copy;
}

/** A table with T3 Code's copy button and its choices. */
export function MarkdownTable(props: ComponentProps<"table">) {
  const run = useActions(), table = useRef<HTMLTableElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null), [copied, setCopied] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 1200); return () => clearTimeout(timer); }, [copied]);
  const copy = (write: (table: HTMLTableElement) => Promise<boolean | void>) => () => {
    setError(null);
    if (table.current) void write(table.current).then((done) => setCopied(done !== false), (cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)));
  };
  const plain = (value: string) => run("copyText", { text: value });
  // Where the page may not write formatted text, the plain text still arrives.
  const rich = (value: string, html: string) => writeClipboard({ "text/plain": text(value, "text/plain"), "text/html": text(html, "text/html") }).catch(() => plain(value));
  const label = copied ? "Copied" : "Copy table";
  return <div className="markdown-table">
    <div className="markdown-table-scroll"><table ref={table} {...props} /></div>
    <div className="markdown-table-tools">
      {error ? <span className="subtle" role="alert">{error}</span> : null}
      <button type="button" className="icon-button code-block-tool" title={label} aria-label={label} aria-haspopup="menu" aria-expanded={menu !== null}
        onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); setError(null); setMenu({ x: box.right - MENU_WIDTH, y: box.bottom + 2 }); }}>{copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}</button>
    </div>
    {menu ? <RowMenu label="Copy table" x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
      { label: "Copy as Markdown", run: copy((element) => plain(serializeTableElementToMarkdown(copyable(element)))) },
      { label: "Copy as CSV", run: copy((element) => plain(serializeTableElementToCsv(copyable(element)))) },
      { label: "Copy as HTML", run: copy((element) => { const html = serializeTableElementToHtml(copyable(element)); return rich(html, `<meta charset="utf-8">${html}`); }) },
      { label: "Copy for chat apps", run: copy((element) => { const chat = serializeTableElementForChat(copyable(element)); return rich(chat.text, chat.html); }) },
      { label: "Copy as PNG", run: copy((element) => writeClipboard({ "image/png": renderTablePng(element) })) },
    ]} /> : null}
  </div>;
}
