export type ColumnAlign = "left" | "center" | "right" | null;

const DELIMITER_ROW = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*\r?$/;

/** The cells of a row as they are written: `\|` stays, which `unescapeTablePipes` reads. */
export function splitTableRow(line: string): string[] {
  const cells: string[] = [];
  const row = line.trim();
  let cell = "";
  for (let index = row.startsWith("|") ? 1 : 0; index < row.length; index += 1) {
    const character = row[index]!;
    if (character === "\\" && /[\\|]/.test(row[index + 1] ?? "")) {
      cell += character + row[index + 1]!;
      index += 1;
    } else if (character === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
  }
  if (cell.trim() || cells.length === 0) cells.push(cell.trim());
  return cells;
}

export function readTableHead(
  head: string,
  delimiter: string | undefined,
): { cells: string[]; aligns: ColumnAlign[] } | null {
  if (!delimiter?.includes("|") || !head.includes("|") || !DELIMITER_ROW.test(delimiter)) {
    return null;
  }
  const cells = splitTableRow(head);
  const marks = splitTableRow(delimiter);
  if (cells.length !== marks.length) return null;
  return {
    cells,
    aligns: marks.map((mark) => {
      const start = mark.startsWith(":");
      if (mark.endsWith(":")) return start ? "center" : "right";
      return start ? "left" : null;
    }),
  };
}

export const tableDelimiter = (aligns: readonly ColumnAlign[]): string =>
  `| ${aligns
    .map((align) =>
      align === "center" ? ":---:" : align === "right" ? "---:" : align ? ":---" : "---",
    )
    .join(" | ")} |`;

/** Backslashes before a pipe are doubled, so that reading finds as many as were written. */
export const escapeTablePipes = (text: string): string =>
  text.replace(/(\\*)\|/g, (_match, before: string) => `${before}${before}\\|`);

export const unescapeTablePipes = (text: string): string =>
  text.replace(
    /(\\*)\\\|/g,
    (_match, before: string) => `${before.slice(Math.ceil(before.length / 2))}|`,
  );
