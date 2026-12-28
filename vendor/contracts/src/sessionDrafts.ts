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
  ChatAttachmentId,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
} from "./chatAttachment.ts";
import { OrchestrationMessageContext } from "./composerContext.ts";

export const SESSION_DRAFTS_MAX = 100;
export const SESSION_PINS_MAX = 200;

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

/** What a person typed in a session's box and has not sent. The text itself comes with `openUnsent`. */
export const SessionUnsent = Schema.Struct({
  /** Grows with every change, also when the box is emptied. */
  revision: PositiveInt,
  /** The open app that wrote it, so that it skips its own changes. */
  writer: Schema.String,
  isEmpty: Schema.Boolean,
  updatedAt: IsoDateTime,
});
export type SessionUnsent = typeof SessionUnsent.Type;

/** A message a person pinned, with what their list of pins shows of it. */
export const SessionPin = Schema.Struct({
  messageId: MessageId,
  /** The person's own message, not one of an agent. */
  isOwn: Schema.Boolean,
  /** Its first words, without formatting. */
  preview: Schema.String.check(Schema.isMaxLength(300)),
  sentAt: IsoDateTime,
});
export type SessionPin = typeof SessionPin.Type;

export const SessionDraftListResult = Schema.Struct({
  drafts: Schema.Array(SessionDraft),
  /** In the order of the chat. Absent while there are none. */
  pins: Schema.optionalKey(Schema.Array(SessionPin)),
  /** Absent until something was typed. */
  unsent: Schema.optionalKey(SessionUnsent),
});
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

export const SessionUnsentSaveInput = Schema.Struct({
  threadId: ThreadId,
  writer: Schema.String.check(Schema.isMaxLength(64)),
  /** The revision the box is based on; 0 before the first. A newer one refuses the save. */
  revision: NonNegativeInt,
  text: Schema.String.check(Schema.isMaxLength(PROVIDER_SEND_TURN_MAX_INPUT_CHARS)),
  context: Schema.optionalKey(OrchestrationMessageContext),
  /** Finished uploads. The box keeps them, so they are copied. */
  attachments: Schema.Array(ChatAttachment).check(
    Schema.isMaxLength(PROVIDER_SEND_TURN_MAX_ATTACHMENTS),
  ),
});
export type SessionUnsentSaveInput = typeof SessionUnsentSaveInput.Type;

export const SessionUnsentOpenInput = Schema.Struct({ threadId: ThreadId });
export type SessionUnsentOpenInput = typeof SessionUnsentOpenInput.Type;

/** The files are fresh uploads. */
export const SessionUnsentOpenResult = Schema.Struct({
  unsent: SessionUnsent,
  /** What the server calls each attachment it keeps. A box can save an unchanged file under it. */
  storedIds: Schema.Array(ChatAttachmentId),
  text: Schema.String,
  context: Schema.optionalKey(OrchestrationMessageContext),
  attachments: Schema.Array(ChatAttachment),
});
export type SessionUnsentOpenResult = typeof SessionUnsentOpenResult.Type;

export const SessionPinSetInput = Schema.Struct({
  threadId: ThreadId,
  pin: SessionPin,
  isPinned: Schema.Boolean,
});
export type SessionPinSetInput = typeof SessionPinSetInput.Type;

export const SessionPinSetResult = Schema.Struct({ isPinned: Schema.Boolean });
export type SessionPinSetResult = typeof SessionPinSetResult.Type;

export class SessionDraftError extends Schema.TaggedError<SessionDraftError>()(
  "SessionDraftError",
  {
    message: Schema.String,
    /** `changed`: another computer, or the clock, changed, sent or removed it first. */
    reason: Schema.Literals(["changed", "failed"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {}
