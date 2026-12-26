/** Resolve immutable, adjacent-turn snapshots using T3's persisted checkpoint metadata. */
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import type { ReviewDiffFileContentsInput } from "@t3tools/contracts/review";
import { parsePatchFiles } from "@pierre/diffs";
import { unquoteGitPatchPath } from "@t3tools/shared/gitPatchPath";
import { indexBy } from "./projectionIndex.js";

export interface TurnDiffFile {
  readonly additions: number;
  readonly deletions: number;
  readonly oldPath: string;
  readonly newPath: string;
  readonly changeType: ReviewDiffFileContentsInput["changeType"];
}
export interface TurnDiff {
  readonly threadId: string;
  readonly title: string;
  readonly turnNumber: number;
  readonly displayLabel?: string;
  readonly cwd: string;
  readonly branch?: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly files: ReadonlyArray<TurnDiffFile>;
}
export function turnCheckpointRange(projection: OrchestrationV2ThreadProjection, checkpointId: string): Omit<TurnDiff, "files"> {
  const checkpoints = indexBy(projection.checkpoints, "id", (entry) => entry.id as string);
  const checkpoint = checkpoints.get(checkpointId);
  const run = checkpoint?.runId ? indexBy(projection.runs, "id", (run) => run.id as string).get(checkpoint.runId) : undefined;
  if (!checkpoint || checkpoint.status !== "ready" || checkpoint.appRunOrdinal === null || run?.status !== "completed") throw new Error("This turn's checkpoint is not ready for a diff.");
  const scope = indexBy(projection.checkpointScopes, "id", (scope) => scope.id as string).get(checkpoint.scopeId);
  // A cancelled run can materialize a baseline without an app run number.
  // Follow the saved parent; older projections use the preceding scope ordinal.
  const previous = checkpoint.parentCheckpointId !== null
    ? checkpoints.get(checkpoint.parentCheckpointId)
    : indexBy(projection.checkpoints, "scopeOrdinal", (entry) => `${entry.scopeId}\0${entry.ordinalWithinScope}`).get(`${checkpoint.scopeId}\0${checkpoint.ordinalWithinScope - 1}`);
  if (!scope || !previous || previous.status !== "ready" || previous.scopeId !== checkpoint.scopeId || previous.ordinalWithinScope >= checkpoint.ordinalWithinScope) throw new Error("The previous turn's saved checkpoint is unavailable.");
  return { threadId: projection.thread.id, title: projection.thread.title, turnNumber: checkpoint.appRunOrdinal, cwd: scope.cwd, baseRef: previous.ref, headRef: checkpoint.ref };
}
export function turnDiffFiles(patch: string): TurnDiffFile[] {
  return parsePatchFiles(patch).flatMap((patch) => patch.files).map((file) => ({
    additions: file.hunks.reduce((sum, hunk) => sum + hunk.additionLines, 0),
    deletions: file.hunks.reduce((sum, hunk) => sum + hunk.deletionLines, 0),
    oldPath: unquoteGitPatchPath(file.prevName ?? file.name), newPath: unquoteGitPatchPath(file.name), changeType: file.type,
  }));
}
export function turnDiffFileRequest(diff: TurnDiff, file: TurnDiffFile): ReviewDiffFileContentsInput {
  if (!diff.files.includes(file)) throw new Error("This file is not in the selected turn's diff.");
  return { cwd: diff.cwd, sourceKind: "branch-range", baseRef: diff.baseRef, headRef: diff.headRef, oldPath: file.oldPath, newPath: file.newPath, changeType: file.changeType };
}
