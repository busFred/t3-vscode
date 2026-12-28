// As in T3 Code, `apps/web/src/components/pastedTable.ts`.
import {
  restorePastedMarkdownLinks,
  serializeTableElementToMarkdown,
} from "@t3tools/shared/markdownClipboard";

const HAS_MARKDOWN_TABLE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*\|[-:| \t]*$/m;
/** Code views draw their lines as the rows of a table, and mail lays out whole pages with one. */
const NOT_A_TABLE =
  'table, pre, [data-line-number], [class*="blob-"], [class*="hljs"], [class*="highlight"]';
const TABLE_MARK = "\uE000";

function readTables(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const tables = [...template.content.querySelectorAll("table")].filter(
    (table) =>
      !table.parentElement?.closest("table") &&
      !table.querySelector(NOT_A_TABLE) &&
      table.rows.length > 1 &&
      [...table.rows].some((row) => row.cells.length > 1),
  );
  return { template, tables };
}

/** The clipboard serializer guards prose with backslashes, which the message box would show. */
const asTyped = (markdown: string) => markdown.replace(/\\([!-/:-@[\]^-`{}~])/g, "$1");

/** The place in the text that holds these characters, whatever stands between them. */
function findIgnoringSpace(text: string, wanted: string): { start: number; end: number } | null {
  const places: number[] = [];
  let characters = "";
  for (const { index, 0: character } of text.matchAll(/\S/g)) {
    places.push(index);
    characters += character;
  }
  const needle = wanted.replace(/\s+/g, "");
  const at = needle ? characters.indexOf(needle) : -1;
  return at < 0 ? null : { start: places[at]!, end: places[at + needle.length - 1]! + 1 };
}

const LOOKS_LIKE_CODE = [
  /[;:,{}([\\]\s*$/m,
  /=|->|&&|\|\||::|\/\/|\/\*|<\/?[a-z!]|\$\{?[a-z_]|[\w\]>]\(/i,
  /(?:^|\t)[ \t]*(?:#[ !]|#(?:include|define|if|endif)\b|--|[}\])])/m,
  /:(?:\t|$)/m,
  /^(?:async|await|bool|break|catch|char|const|continue|def|do|double|elif|else|enum|export|final|float|fn|for|func|function|if|import|int|interface|let|private|protected|public|return|static|struct|switch|throw|try|typedef|unsigned|var|void|while|yield)\b/m,
  /\t(?:bool|boolean|char|double|float|int|str|string|u?int\d+|void)(?:\t|$)/m,
];

/**
 * Rows of a spreadsheet as plain text. Code holds tabs too, and spoiling it is worse than leaving a
 * table as text, so in doubt it is none.
 */
function readTabbedRows(plain: string, html: string): string | null {
  const lines = plain.replace(/\n+$/, "").split("\n");
  const rows = lines.map((line) => line.split("\t"));
  const columns = rows[0]!.length;
  if (
    rows.length < 2 ||
    columns < 2 ||
    lines.some((line) => /^\s/.test(line)) ||
    rows.some((row) => row.length !== columns) ||
    LOOKS_LIKE_CODE.some((sign) => sign.test(plain)) ||
    /<table|<pre|<code|white-space:\s*pre/i.test(html)
  ) {
    return null;
  }
  const [head, ...body] = rows.map(
    (row) => `| ${row.map((cell) => cell.trim().replaceAll("|", "\\|")).join(" | ")} |`,
  );
  return [head, `|${" --- |".repeat(columns)}`, ...body].join("\n");
}

/** Pasted text with its tables as Markdown. Null when it holds none. */
export function pastedTableMarkdown(plain: string, html: string): string | null {
  if (HAS_MARKDOWN_TABLE.test(plain)) return null;
  if (/<table[\s>]/i.test(html)) {
    const { template, tables } = readTables(html);
    const written: string[] = [];
    let text = plain;
    for (const table of tables) {
      const place = findIgnoringSpace(text, table.textContent);
      const isAll = template.content.textContent.trim() === table.textContent.trim();
      if (!place && !isAll) continue;
      written.push(asTyped(serializeTableElementToMarkdown(table)));
      const around = isAll ? [] : [text.slice(0, place!.start), text.slice(place!.end)];
      text = [around[0]?.trimEnd(), TABLE_MARK, around[1]?.trimStart()]
        .filter(Boolean)
        .join("\n\n");
      table.replaceWith(TABLE_MARK);
    }
    if (written.length > 0) {
      let index = 0;
      return restorePastedMarkdownLinks(text, template.innerHTML).replaceAll(
        TABLE_MARK,
        () => written[index++]!,
      );
    }
  }
  return readTabbedRows(plain, html);
}
