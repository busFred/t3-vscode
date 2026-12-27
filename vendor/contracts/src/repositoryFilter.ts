import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const REPOSITORY_FILTER_MAX = 200;

/**
 * Which repositories a list reads. `own` leaves out what a project reads only because it is a fork
 * of it. A name is `"<host> <repository>"`, or the repository alone for any host.
 */
export const RepositoryFilter = Schema.Union([
  Schema.Literal("own"),
  Schema.Array(TrimmedNonEmptyString.check(Schema.isMaxLength(500))).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(REPOSITORY_FILTER_MAX),
  ),
]);
export type RepositoryFilter = typeof RepositoryFilter.Type;
