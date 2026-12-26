import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/**
 * The desktop app installed beside a background service: what the service tells a client about it,
 * and what the service and that app say to each other over the app's control socket.
 */

export const DesktopAppReport = Schema.Struct({
  /** Null when it could not be read. An open app's own answer, else what is on disk. */
  version: Schema.NullOr(TrimmedNonEmptyString),
  open: Schema.Boolean,
  /** Why it cannot be updated from here and what to do there; absent when it can. */
  byHand: Schema.optionalKey(TrimmedNonEmptyString),
});
export type DesktopAppReport = typeof DesktopAppReport.Type;

export const DesktopAppUpdateStage = Schema.Literals(["updating", "restarting"]);
export type DesktopAppUpdateStage = typeof DesktopAppUpdateStage.Type;

export const DesktopAppUpdateEvent = Schema.Union([
  Schema.Struct({ type: Schema.Literal("progress"), stage: DesktopAppUpdateStage }),
  Schema.Struct({
    type: Schema.Literal("complete"),
    version: TrimmedNonEmptyString,
    /** What is left to do on that machine, such as reopening an app that kept running. */
    note: Schema.optionalKey(TrimmedNonEmptyString),
  }),
]);
export type DesktopAppUpdateEvent = typeof DesktopAppUpdateEvent.Type;

export class DesktopAppUpdateFailedError extends Schema.TaggedError<DesktopAppUpdateFailedError>()(
  "DesktopAppUpdateFailedError",
  { reason: TrimmedNonEmptyString },
) {
  override get message(): string {
    return this.reason;
  }
}

/**
 * Names no version, address or path on purpose: the app decides everything itself, so a service
 * that lies can at most make it take the update it would offer its user anyway.
 */
export const DesktopAppControlRequest = Schema.Struct({
  version: Schema.Literal(1),
  requestId: TrimmedNonEmptyString,
  type: Schema.Literals(["app-status", "update-app"]),
});
export type DesktopAppControlRequest = typeof DesktopAppControlRequest.Type;

const controlMessage = {
  version: Schema.Literal(1),
  requestId: TrimmedNonEmptyString,
} as const;

export const DesktopAppControlMessage = Schema.Union([
  Schema.Struct({
    ...controlMessage,
    type: Schema.Literal("app-status"),
    appVersion: TrimmedNonEmptyString,
    /** Why this app would refuse an update whenever it is asked, until someone there acts. */
    refuses: Schema.optionalKey(TrimmedNonEmptyString),
  }),
  Schema.Struct({ ...controlMessage, type: Schema.Literal("update-started") }),
  /** Sent right before the app quits to install; a refusal can still follow. */
  Schema.Struct({ ...controlMessage, type: Schema.Literal("update-restarting") }),
  Schema.Struct({
    ...controlMessage,
    type: Schema.Literal("update-refused"),
    reason: TrimmedNonEmptyString,
  }),
]);
export type DesktopAppControlMessage = typeof DesktopAppControlMessage.Type;

/**
 * What a window says before the app restarts on its own: everything typed is saved; the same, but a
 * server that ends with the app may work on a thread; something in it only the user can save or
 * give up; or saving failed.
 */
export const DesktopSaveWorkResultSchema = Schema.Literals([
  "saved",
  "working",
  "unsaved",
  "failed",
]);
export type DesktopSaveWorkResult = typeof DesktopSaveWorkResultSchema.Type;
