/** What a cell of a Markdown table can hold: one line, with `\|` for a bar. As in T3 Code `packages/client-runtime/src/composerEditor/tableMarkdown.ts`, which it keeps to itself. */
export const escapeBars = (text: string): string => text.replace(/(\\*)\|/g, (_match, before: string) => `${before}${before.length % 2 === 1 ? "\\" : ""}\\|`);
export const unescapeBars = (text: string): string => text.replace(/\\\|/g, "|");
/** Whether this place is in a row of a table as the message box writes it. */
export const inTableRow = (text: string, at: number): boolean => text.startsWith("|", text.lastIndexOf("\n", at - 1) + 1);
/** Its own lines are breaks in it. */
export const cellMarkdown = (text: string): string => escapeBars(text.replace(/^\n+|\n+$/g, "")).replace(/\n/g, "<br>");
