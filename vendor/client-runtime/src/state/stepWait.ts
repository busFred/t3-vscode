import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as EnvironmentRegistry from "../connection/registry.ts";
import { runStream } from "../rpc/client.ts";

/** A server that waits says so at once. An older one, or one that hangs, holds nothing up. */
const ANSWER_TIMEOUT = "5 seconds";
/** The server itself waits ten minutes at most. */
const LONGEST_WAIT = "11 minutes";

export interface StepWaitTarget {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
  /** 0 at first: the server looks for running steps. */
  readonly onWaiting: (environmentId: EnvironmentId, sessions: number) => void;
}

/**
 * Lets the agents of these servers finish their steps before the app that hosts them restarts. A
 * server that is ready keeps holding new steps until the last one is. It never fails: without an
 * answer the restart goes on, as it did before servers could wait.
 */
export const waitForSteps = Effect.fn("StepWait.waitForSteps")(function* (target: StepWaitTarget) {
  const registry = yield* EnvironmentRegistry.EnvironmentRegistry;
  const waits = yield* Effect.forEach(target.environmentIds, (environmentId) =>
    Effect.gen(function* () {
      const answered = yield* Deferred.make<void>();
      const ready = yield* Deferred.make<void>();
      yield* registry.runStream(environmentId, runStream(WS_METHODS.serverWaitForSteps, {})).pipe(
        Stream.runForEach((answer) =>
          Deferred.succeed(answered, undefined).pipe(
            Effect.andThen(Effect.sync(() => target.onWaiting(environmentId, answer.sessions))),
            Effect.andThen(answer.ready ? Deferred.succeed(ready, undefined) : Effect.void),
          ),
        ),
        Effect.raceFirst(
          Deferred.await(answered).pipe(
            Effect.timeoutOption(ANSWER_TIMEOUT),
            Effect.flatMap((answer) => (Option.isSome(answer) ? Effect.never : Effect.void)),
          ),
        ),
        Effect.timeoutOption(LONGEST_WAIT),
        Effect.ignoreCause({ log: true }),
        Effect.ensuring(Deferred.succeed(ready, undefined)),
        Effect.forkScoped,
      );
      return ready;
    }),
  );
  yield* Effect.forEach(waits, Deferred.await, { discard: true });
}, Effect.scoped);
