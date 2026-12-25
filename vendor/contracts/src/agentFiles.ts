import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ProviderDriverKind } from "./providerInstance.ts";

/**
 * The skill folders and instruction files agents read on one environment, for Settings. Paths are
 * absolute paths on that environment; `location` is the same path to show, with the home as `~`.
 */

const AGENT_FILE_PATH_MAX_LENGTH = 4_096;
const AgentFilePath = Schema.NonEmptyString.check(Schema.isMaxLength(AGENT_FILE_PATH_MAX_LENGTH));

export const AgentFileEntry = Schema.Struct({
  /** Below the folder that lists it, with `/` between names. */
  path: Schema.String,
  /** A `link` leads out of the known folders, or to a folder listed elsewhere, and does not open. */
  kind: Schema.Literals(["file", "folder", "link"]),
  /** A link that opens. Removing it leaves the file it leads to. */
  isLink: Schema.optionalKey(Schema.Boolean),
});
export type AgentFileEntry = typeof AgentFileEntry.Type;

export const AgentFileFolder = Schema.Struct({
  name: Schema.String,
  path: AgentFilePath,
  location: Schema.String,
  /** The agents that read it, for a skill of the user's own. */
  agents: Schema.Array(Schema.String),
  /** Where it leads, when it is a link out of the known folders. Its files are not listed then. */
  linksTo: Schema.optionalKey(Schema.String),
  /** A link to a folder listed here. Removing it leaves that folder. */
  isLink: Schema.optionalKey(Schema.Boolean),
  /** Parents come before their children. */
  entries: Schema.Array(AgentFileEntry),
  /** More files than are listed. */
  truncated: Schema.Boolean,
});
export type AgentFileFolder = typeof AgentFileFolder.Type;

export const SkillRepository = Schema.Struct({
  name: Schema.String,
  path: AgentFilePath,
  location: Schema.String,
  /** The agent whose plugins these are, when it is not Claude. */
  agent: Schema.optionalKey(Schema.String),
  /** False for the copy a plugin manager keeps, which its next update replaces. */
  editable: Schema.Boolean,
  /** Linked in T3 Code, so it can be unlinked there. */
  linked: Schema.Boolean,
  /** Agents use a plugin manager's copy, so an edit here reaches them after its next update. */
  usedFromCopy: Schema.Boolean,
  folders: Schema.Array(AgentFileFolder),
});
export type SkillRepository = typeof SkillRepository.Type;

/** A folder the user's own skills live in, where one can be created or imported. */
export const OwnSkillsLocation = Schema.Struct({
  path: AgentFilePath,
  location: Schema.String,
  agents: Schema.Array(Schema.String),
});
export type OwnSkillsLocation = typeof OwnSkillsLocation.Type;

export const AgentSkillFiles = Schema.Struct({
  repositories: Schema.Array(SkillRepository),
  ownSkills: Schema.Array(AgentFileFolder),
  ownLocations: Schema.Array(OwnSkillsLocation),
});
export type AgentSkillFiles = typeof AgentSkillFiles.Type;

export const AgentInstructionFile = Schema.Struct({
  name: Schema.String,
  path: AgentFilePath,
  location: Schema.String,
  exists: Schema.Boolean,
  /** The file a link leads to. Saving changes that file. */
  linksTo: Schema.optionalKey(Schema.String),
});
export type AgentInstructionFile = typeof AgentInstructionFile.Type;

export const AgentInstructions = Schema.Struct({
  agent: Schema.String,
  driver: ProviderDriverKind,
  files: Schema.Array(AgentInstructionFile),
  /** More instructions only this agent reads. */
  onlyForAgent: Schema.Array(AgentFileFolder),
});
export type AgentInstructions = typeof AgentInstructions.Type;

export const AgentInstructionFiles = Schema.Struct({
  agents: Schema.Array(AgentInstructions),
});
export type AgentInstructionFiles = typeof AgentInstructionFiles.Type;

export const AgentAddedInstructionsInput = Schema.Struct({ driver: ProviderDriverKind });
export type AgentAddedInstructionsInput = typeof AgentAddedInstructionsInput.Type;

export const AgentAddedInstructions = Schema.Struct({ contents: Schema.String });
export type AgentAddedInstructions = typeof AgentAddedInstructions.Type;

export const AgentFileReadInput = Schema.Struct({ path: AgentFilePath });
export type AgentFileReadInput = typeof AgentFileReadInput.Type;

export const AgentFileReadResult = Schema.Struct({
  contents: Schema.String,
  exists: Schema.Boolean,
  /** False for a plugin manager's copy, and for a file too large to load whole. */
  editable: Schema.Boolean,
  truncated: Schema.Boolean,
});
export type AgentFileReadResult = typeof AgentFileReadResult.Type;

export const AgentFileWriteInput = Schema.Struct({
  path: AgentFilePath,
  contents: Schema.String,
  /** What the edit started from; a file that differs is kept. Null creates a file that is missing. */
  previousContents: Schema.NullOr(Schema.String),
});
export type AgentFileWriteInput = typeof AgentFileWriteInput.Type;

/** A skill of the user's own, or something in one. */
export const SkillFileRemoveInput = Schema.Struct({ path: AgentFilePath });
export type SkillFileRemoveInput = typeof SkillFileRemoveInput.Type;

export const SkillName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
);
export type SkillName = typeof SkillName.Type;

export const SkillCreateInput = Schema.Struct({
  /** One of `ownLocations`. */
  location: AgentFilePath,
  name: SkillName,
  description: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(1_024))),
});
export type SkillCreateInput = typeof SkillCreateInput.Type;

export const SkillImportInput = Schema.Struct({
  /** One of `ownLocations`. */
  location: AgentFilePath,
  /** A folder with a `SKILL.md` on the environment; absolute or `~/`. */
  folder: AgentFilePath,
});
export type SkillImportInput = typeof SkillImportInput.Type;

export const SkillAddedResult = Schema.Struct({
  /** Its `SKILL.md`. */
  path: AgentFilePath,
  /** Links in an imported folder, which are not copied. */
  skippedLinks: Schema.Number,
});
export type SkillAddedResult = typeof SkillAddedResult.Type;

/** A folder of skills or plugins on the environment; absolute or `~/`. */
export const SkillRepositoryInput = Schema.Struct({ folder: AgentFilePath });
export type SkillRepositoryInput = typeof SkillRepositoryInput.Type;

export const AgentFilesFailure = Schema.Literals([
  /** Not in a known skill or instruction folder, by its name or by the file a link leads to. */
  "outside",
  "read_only",
  "changed_on_disk",
  "already_exists",
  "not_found",
  "not_text",
  /** The folder has no skills, so it can't be imported or linked. */
  "no_skills",
  /** The folder is too large to import. */
  "too_large",
  /** The folder itself can't be used, such as the home folder or a plugin manager's copy. */
  "not_allowed",
  "operation_failed",
]);
export type AgentFilesFailure = typeof AgentFilesFailure.Type;

export class AgentFilesError extends Schema.TaggedError<AgentFilesError>()("AgentFilesError", {
  failure: AgentFilesFailure,
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}
