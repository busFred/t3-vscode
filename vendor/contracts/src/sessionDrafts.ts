import * as Schema from "effect/Schema";

import {
  IsoDateTime,
  MessageId,
  NonNegativeInt,
  PositiveInt,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import {
  ChatAttachment,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
} from "./chatAttachment.ts";
import { OrchestrationMessageContext } from "./composerContext.ts";

export const SESSION_DRAFTS_MAX = 100;

/** The app makes the id, so a save repeated after a lost connection adds no second draft. */
export const SessionDraftId = TrimmedNonEmptyString.check(
  // It names the folder that holds the draft's files.
  Schema.isPattern(/^[a-z0-9-]{1,64}$/),
).pipe(Schema.brand("SessionDraftId"));
export type SessionDraftId = typeof SessionDraftId.Type;

/** A row of the list. It never carries the whole text; `open` does. */
export const SessionDraft = Schema.Struct({
  id: SessionDraftId,
  /** The first line in plain words. Empty when the draft is only files. */
  preview: Schema.String,
  fileCount: NonNegativeInt,
  /** When it goes out by itself, in UTC. A time that has passed goes out as soon as it can. */
  sendAt: Schema.NullOr(IsoDateTime),
  isSending: Schema.Boolean,
  /** Why it did not go out. It then has no time until someone sets one. */
  error: Schema.NullOr(Schema.String),
  /** Grows with every change. A change names the revision it saw. */
  revision: PositiveInt,
  createdAt: IsoDateTime,
});
export type SessionDraft = typeof SessionDraft.Type;

export const SessionDraftListInput = Schema.Struct({ threadId: ThreadId });
export type SessionDraftListInput = typeof SessionDraftListInput.Type;

export const SessionDraftListResult = Schema.Struct({ drafts: Schema.Array(SessionDraft) });
export type SessionDraftListResult = typeof SessionDraftListResult.Type;

export const SessionDraftSaveInput = Schema.Struct({
  threadId: ThreadId,
  id: SessionDraftId,
  /** As typed in the box. It may be empty when there are files. */
  text: Schema.String.check(Schema.isMaxLength(PROVIDER_SEND_TURN_MAX_INPUT_CHARS)),
  context: Schema.optionalKey(OrchestrationMessageContext),
  /** Finished uploads, as a sent message has them. Saving takes them. */
  attachments: Schema.Array(ChatAttachment).check(
    Schema.isMaxLength(PROVIDER_SEND_TURN_MAX_ATTACHMENTS),
  ),
  sendAt: Schema.NullOr(IsoDateTime),
});
export type SessionDraftSaveInput = typeof SessionDraftSaveInput.Type;

export const SessionDraftOpenInput = Schema.Struct({ threadId: ThreadId, id: SessionDraftId });
export type SessionDraftOpenInput = typeof SessionDraftOpenInput.Type;

/** Opening changes nothing: the files are fresh uploads and the draft stays until removed. */
export const SessionDraftOpenResult = Schema.Struct({
  draft: SessionDraft,
  text: Schema.String,
  context: Schema.optionalKey(OrchestrationMessageContext),
  attachments: Schema.Array(ChatAttachment),
});
export type SessionDraftOpenResult = typeof SessionDraftOpenResult.Type;

const seenDraft = { threadId: ThreadId, id: SessionDraftId, revision: PositiveInt } as const;

export const SessionDraftSetTimeInput = Schema.Struct({
  ...seenDraft,
  sendAt: Schema.NullOr(IsoDateTime),
});
export type SessionDraftSetTimeInput = typeof SessionDraftSetTimeInput.Type;

export const SessionDraftSendNowInput = Schema.Struct(seenDraft);
export type SessionDraftSendNowInput = typeof SessionDraftSendNowInput.Type;

export const SessionDraftSendNowResult = Schema.Struct({ messageId: MessageId });
export type SessionDraftSendNowResult = typeof SessionDraftSendNowResult.Type;

export const SessionDraftRemoveInput = Schema.Struct(seenDraft);
export type SessionDraftRemoveInput = typeof SessionDraftRemoveInput.Type;

export const SessionDraftRemoveResult = Schema.Struct({ id: SessionDraftId });
export type SessionDraftRemoveResult = typeof SessionDraftRemoveResult.Type;

export class SessionDraftError extends Schema.TaggedError<SessionDraftError>()(
  "SessionDraftError",
  {
    message: Schema.String,
    /** `changed`: another computer, or the clock, changed, sent or removed it first. */
    reason: Schema.Literals(["changed", "failed"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {}
