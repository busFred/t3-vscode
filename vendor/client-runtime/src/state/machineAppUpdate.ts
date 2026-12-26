import {
  type DesktopAppReport,
  DesktopAppUpdateFailedError,
  type DesktopAppUpdateStage,
} from "@t3tools/contracts/desktopAppUpdate";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { compareT3Versions } from "@t3tools/shared/semver";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as EnvironmentRegistry from "../connection/registry.ts";
import { request, runStream } from "../rpc/client.ts";

export type MachineAppUpdateResult =
  /** No app there, or it is on the server's version already. */
  | { readonly status: "none" }
  | { readonly status: "updated"; readonly note?: string }
  | { readonly status: "by-hand"; readonly reason: string }
  | { readonly status: "failed"; readonly reason: string };

export interface MachineAppUpdateTarget {
  readonly environmentId: EnvironmentId;
  /** The version its server runs, which is the only one its app is ever brought to. */
  readonly serverVersion: string;
  readonly onStage: (stage: DesktopAppUpdateStage) => void;
}

/** Whether the app there is behind `version`, and what may be done about it from here. */
export function machineAppState(
  report: DesktopAppReport | null,
  version: string,
): "current" | "behind" | "by-hand" {
  if (report === null) return "current";
  if (report.version !== null && compareT3Versions(report.version, version) >= 0) return "current";
  return report.byHand === undefined ? "behind" : "by-hand";
}

const isUpdateFailure = Schema.is(DesktopAppUpdateFailedError);
const LOST_CONNECTION_RETRY = Schedule.spaced(Duration.seconds(3));

/**
 * Brings the desktop app of a server's machine to that server's version. The server goes on when
 * the connection drops, so asking again joins what is running or finds it done.
 */
export const updateMachineApp = Effect.fn("MachineAppUpdate.update")(function* (
  target: MachineAppUpdateTarget,
) {
  const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
  const attempt = Effect.gen(function* () {
    const report = yield* registry.run(
      target.environmentId,
      request(WS_METHODS.serverGetDesktopApp, {}),
    );
    const state = machineAppState(report, target.serverVersion);
    if (state === "current") return { status: "none" } as const;
    if (state === "by-hand") {
      return { status: "by-hand", reason: report?.byHand ?? "" } as const;
    }
    const finished = yield* Ref.make(Option.none<{ readonly note?: string }>());
    yield* registry
      .runStream(target.environmentId, runStream(WS_METHODS.serverUpdateDesktopApp, {}))
      .pipe(
        Stream.runForEach((event) =>
          event.type === "progress"
            ? Effect.sync(() => target.onStage(event.stage))
            : Ref.set(finished, Option.some(event.note === undefined ? {} : { note: event.note })),
        ),
      );
    const result = yield* Ref.get(finished);
    if (Option.isNone(result)) {
      return yield* new DesktopAppUpdateFailedError({
        reason: "The server stopped before it said whether the app was updated. Try again.",
      });
    }
    return { status: "updated", ...result.value } as const;
  });
  return yield* attempt.pipe(
    Effect.retry({
      schedule: LOST_CONNECTION_RETRY,
      times: 10,
      while: (error) => !isUpdateFailure(error),
    }),
    Effect.catch((error) =>
      Effect.succeed({
        status: "failed",
        reason: isUpdateFailure(error)
          ? error.reason
          : "The connection was lost before the app was updated. Try again.",
      } as const),
    ),
    Effect.map((result): MachineAppUpdateResult => result),
  );
});
