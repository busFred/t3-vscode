import * as Schema from "effect/Schema";

import {
  IsoDateTime,
  NonNegativeInt,
  PositiveInt,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

/** It must fit in the session list without being cut. */
export const SESSION_UPDATE_NAME_MAX = 24;
export const SESSION_UPDATE_TITLE_MAX = 200;
export const SESSION_UPDATE_HEADING_MAX = 120;
export const SESSION_UPDATE_SECTION_MAX_CHARS = 20_000;
/** An agent reads a page back in one tool result. */
export const SESSION_UPDATE_PAGE_MAX_CHARS = 60_000;
export const SESSION_UPDATE_SECTIONS_MAX = 30;
export const SESSION_UPDATES_MAX = 50;
export const SESSION_UPDATE_VERSIONS_MAX = 20;

export const SessionUpdateId = TrimmedNonEmptyString.check(
  Schema.isPattern(/^[a-z0-9-]{1,64}$/),
).pipe(Schema.brand("SessionUpdateId"));
export type SessionUpdateId = typeof SessionUpdateId.Type;

/** `new`: the owner never opened it. `changed`: it changed since they last did. */
export const SessionUpdateMark = Schema.Literals(["new", "changed"]);
export type SessionUpdateMark = typeof SessionUpdateMark.Type;

/** A row of the session list. It never carries the page's text; `open` does. */
export const SessionUpdateRow = Schema.Struct({
  id: SessionUpdateId,
  name: Schema.String,
  /** Null once the owner has opened the page as it is. */
  mark: Schema.NullOr(SessionUpdateMark),
  isSettled: Schema.Boolean,
  /** Only on a settled page, so an app that does not know the archive lists it as settled. */
  isArchived: Schema.optionalKey(Schema.Boolean),
  /** The page's last change by an agent. */
  updatedAt: IsoDateTime,
  /** Grows with every change by an agent, so an open page knows when to open again. */
  revision: PositiveInt,
});
export type SessionUpdateRow = typeof SessionUpdateRow.Type;

export const SessionUpdateSession = Schema.Struct({
  threadId: ThreadId,
  /** Open pages in the owner's order, then settled ones, last settled first. */
  pages: Schema.Array(SessionUpdateRow),
});
export type SessionUpdateSession = typeof SessionUpdateSession.Type;

export const SessionUpdatesSubscribeInput = Schema.Struct({});
export type SessionUpdatesSubscribeInput = typeof SessionUpdatesSubscribeInput.Type;

/** One stream serves all sessions of a machine. It names only sessions that have pages. */
export const SessionUpdatesEvent = Schema.Union([
  /** Replaces everything before. Without sessions while the owner has updates switched off. */
  Schema.Struct({
    type: Schema.Literal("snapshot"),
    sessions: Schema.Array(SessionUpdateSession),
  }),
  /** Replaces one session's rows. Without pages, its last one is gone. */
  Schema.Struct({ type: Schema.Literal("session"), ...SessionUpdateSession.fields }),
]);
export type SessionUpdatesEvent = typeof SessionUpdatesEvent.Type;

/** Kept while the section keeps its heading, and never given to a later section. */
export const SessionUpdateSectionId = TrimmedNonEmptyString.pipe(
  Schema.brand("SessionUpdateSectionId"),
);
export type SessionUpdateSectionId = typeof SessionUpdateSectionId.Type;

export const SessionUpdateSection = Schema.Struct({
  id: SessionUpdateSectionId,
  heading: Schema.String,
  /** Markdown, with figures as ```figure blocks. */
  text: Schema.String,
  /** What was new to the owner when they opened the page. */
  mark: Schema.NullOr(SessionUpdateMark),
  updatedAt: IsoDateTime,
  /** How many earlier versions `versions` returns. */
  earlierVersions: NonNegativeInt,
});
export type SessionUpdateSection = typeof SessionUpdateSection.Type;

const pageTarget = { threadId: ThreadId, id: SessionUpdateId } as const;

export const SessionUpdateOpenInput = Schema.Struct({
  ...pageTarget,
  /**
   * The `marksSince` of the first answer, when an open page is read again after a change: what was
   * new then stays marked beside what is new now. Left out when the owner opens the page.
   */
  marksSince: Schema.optionalKey(NonNegativeInt),
});
export type SessionUpdateOpenInput = typeof SessionUpdateOpenInput.Type;

/** Opening clears the page's mark in the list. */
export const SessionUpdateOpenResult = Schema.Struct({
  id: SessionUpdateId,
  name: Schema.String,
  title: Schema.String,
  mark: Schema.NullOr(SessionUpdateMark),
  isSettled: Schema.Boolean,
  isArchived: Schema.optionalKey(Schema.Boolean),
  updatedAt: IsoDateTime,
  revision: PositiveInt,
  marksSince: NonNegativeInt,
  sections: Schema.Array(SessionUpdateSection),
});
export type SessionUpdateOpenResult = typeof SessionUpdateOpenResult.Type;

/** What the owner does to a page. The list's stream brings the outcome. */
export const SessionUpdateActionResult = Schema.Struct({ id: SessionUpdateId });
export type SessionUpdateActionResult = typeof SessionUpdateActionResult.Type;

/** Takes the last opening back, so the page and its sections are marked as before it. */
export const SessionUpdateMarkUnreadInput = Schema.Struct(pageTarget);
export type SessionUpdateMarkUnreadInput = typeof SessionUpdateMarkUnreadInput.Type;

/** `isSettled: false` is "Open again": the page returns to its old place. */
export const SessionUpdateSetSettledInput = Schema.Struct({
  ...pageTarget,
  isSettled: Schema.Boolean,
  /** With `isSettled`, also puts the page in the archive (capability `sessionUpdateArchive`). */
  isArchived: Schema.optionalKey(Schema.Boolean),
});
export type SessionUpdateSetSettledInput = typeof SessionUpdateSetSettledInput.Type;

export const SessionUpdateMoveInput = Schema.Struct({
  ...pageTarget,
  /** The open page it now stands before; null puts it last. */
  beforeId: Schema.NullOr(SessionUpdateId),
});
export type SessionUpdateMoveInput = typeof SessionUpdateMoveInput.Type;

export const SessionUpdateDeleteInput = Schema.Struct(pageTarget);
export type SessionUpdateDeleteInput = typeof SessionUpdateDeleteInput.Type;

export const SessionUpdateVersionsInput = Schema.Struct({
  ...pageTarget,
  sectionId: SessionUpdateSectionId,
});
export type SessionUpdateVersionsInput = typeof SessionUpdateVersionsInput.Type;

export const SessionUpdateVersion = Schema.Struct({
  heading: Schema.String,
  text: Schema.String,
  /** When an agent wrote this version. */
  writtenAt: IsoDateTime,
});
export type SessionUpdateVersion = typeof SessionUpdateVersion.Type;

/** The section's earlier versions, newest first, without the one the page shows. */
export const SessionUpdateVersionsResult = Schema.Struct({
  versions: Schema.Array(SessionUpdateVersion),
});
export type SessionUpdateVersionsResult = typeof SessionUpdateVersionsResult.Type;

export class SessionUpdateError extends Schema.TaggedError<SessionUpdateError>()(
  "SessionUpdateError",
  {
    message: Schema.String,
    /** `missing`: the page is gone. `refused`: the request cannot be carried out as it is. */
    reason: Schema.Literals(["missing", "refused", "failed"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {}
