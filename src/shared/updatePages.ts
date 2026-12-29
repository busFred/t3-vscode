import type { SessionUpdateOpenResult, SessionUpdateRow } from "@t3tools/contracts/sessionUpdates";
export type { SessionUpdateOpenResult, SessionUpdateRow };

/** What the tab of an update page shows beside the page itself. */
export interface UpdatePageView {
  /** Its `t3-update:` address. */
  readonly href: string;
  readonly threadId: string;
  readonly machine: string;
  readonly sessionTitle?: string;
  /** `away`: not connected. `old`: a version without pages. `off`: its setting. `gone`: deleted. */
  readonly status: "ready" | "loading" | "gone" | "off" | "old" | "away" | "unknown";
  readonly row?: SessionUpdateRow;
  /** Read since the reader came to it. */
  readonly seen: boolean;
}
/** It is not there yet, it changed, or the reader comes back to one that is marked. As in T3 Code. */
export function needsReading({ status, row, seen }: Pick<UpdatePageView, "status" | "row" | "seen">, page: Pick<SessionUpdateOpenResult, "revision"> | null): boolean {
  return status === "ready" && !!row && (page === null || row.revision > page.revision || (!seen && row.mark !== null));
}
/** What later changes are marked against. On a first reading everything is new, so only what comes after it counts. */
export const marksSinceOf = ({ mark, marksSince, revision }: Pick<SessionUpdateOpenResult, "mark" | "marksSince" | "revision">): number => mark === "new" ? revision : marksSince;
export function updatePageMarkdown({ title, sections }: Pick<SessionUpdateOpenResult, "title" | "sections">, asOf: string): string {
  return `${[`# ${title}`, asOf, ...sections.flatMap(({ heading, text }, index) => [`## ${index + 1}. ${heading}`, text.trim()])].filter(Boolean).join("\n\n")}\n`;
}
