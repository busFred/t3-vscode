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
  /** Codex reads a copy of these plugins, which `ownSkills` then leaves out. */
  codexCopies: Schema.optionalKey(Schema.Boolean),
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

/**
 * Sending what changed in a linked plugin repository: it is pushed, and then each of the user's
 * machines updates its own copies. The app asks every machine itself; machines never ask each other.
 */

const REPOSITORY_FILES_MAX = 500;
const RepositoryPath = Schema.NonEmptyString.check(Schema.isMaxLength(AGENT_FILE_PATH_MAX_LENGTH));

/**
 * The name of a plugin or a marketplace. It becomes a command's argument and a folder's name on
 * other machines, so it can be neither an option nor a path, nor a device on Windows.
 */
export const PluginName = Schema.String.check(
  Schema.isMaxLength(64),
  Schema.isPattern(
    /^(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[a-z\d](?:[a-z\d_-]|\.(?!\.|$))*$/i,
  ),
);
export type PluginName = typeof PluginName.Type;

/** What a repository still has to send, from what is on its disk. */
export const SkillUnsent = Schema.Struct({
  /** False for a repository agents get nothing from this way, such as one without a remote. */
  canSend: Schema.Boolean,
  /** Changed files that are as T3 Code last saved them. */
  editedHere: Schema.Number,
  /** Files something else changed. */
  editedElsewhere: Schema.Number,
  /** Commits that were not pushed. */
  commits: Schema.Number,
  /** A send of it is running, so nothing was counted. */
  isSending: Schema.Boolean,
});
export type SkillUnsent = typeof SkillUnsent.Type;

export const SkillSendFile = Schema.Struct({
  /** Below the repository, with `/` between names. */
  path: RepositoryPath,
  /** The contents this answer is about; sending fails when they changed since. */
  id: Schema.String,
  /** `pointer` is the version of a repository inside this one. */
  change: Schema.Literals(["added", "changed", "deleted", "pointer"]),
  editedHere: Schema.Boolean,
  plugin: Schema.optionalKey(Schema.String),
  /** The same file below its plugin; empty for the plugin's own `pointer`. */
  inPlugin: Schema.optionalKey(Schema.String),
  /** Holds the version of these plugins, so it goes along when one of them does. */
  versionOf: Schema.Array(Schema.String),
  /** Git holds staged text that differs from the file. It would be lost, so it can't be sent. */
  isPartlyStaged: Schema.Boolean,
  /** What is new in a `pointer`. A file inside it can only be sent with it. */
  newCommits: Schema.optionalKey(
    Schema.Struct({
      count: Schema.Number,
      files: Schema.Array(Schema.String),
      /** How many files are not listed. */
      moreFiles: Schema.Number,
    }),
  ),
});
export type SkillSendFile = typeof SkillSendFile.Type;

export const SkillSendPlugin = Schema.Struct({
  name: Schema.String,
  /** Null when agents tell its versions apart by commit. */
  version: Schema.NullOr(Schema.Struct({ now: Schema.String, next: Schema.String })),
  /** Changed by a commit that was not pushed, so it goes along whatever is ticked. */
  goesAlong: Schema.Boolean,
});
export type SkillSendPlugin = typeof SkillSendPlugin.Type;

export const SkillSendCheck = Schema.Struct({
  marketplace: Schema.String,
  /** Where it is pushed, to show: `GitHub`, or the name of another host. */
  host: Schema.String,
  /** Why nothing can be sent now. */
  blocked: Schema.NullOr(Schema.String),
  files: Schema.Array(SkillSendFile),
  plugins: Schema.Array(SkillSendPlugin),
  /** Commits that were not pushed. They go along whatever is ticked. */
  commits: Schema.Number,
  /** The files those commits change. */
  commitFiles: Schema.Array(Schema.String),
  /** How many of them are not listed. */
  moreCommitFiles: Schema.Number,
  /** What this answer is about; sending fails when it changed since. */
  state: Schema.String,
});
export type SkillSendCheck = typeof SkillSendCheck.Type;

export const SkillSendInput = Schema.Struct({
  folder: AgentFilePath,
  state: Schema.String,
  files: Schema.Array(Schema.Struct({ path: RepositoryPath, id: Schema.String })).check(
    Schema.isMaxLength(REPOSITORY_FILES_MAX),
  ),
  message: TrimmedNonEmptyString.check(Schema.isMaxLength(500)),
});
export type SkillSendInput = typeof SkillSendInput.Type;

export const SkillSendResult = Schema.Struct({
  marketplace: PluginName,
  host: Schema.String,
  /** What was pushed. The version is null when agents tell versions apart by commit. */
  plugins: Schema.Array(Schema.Struct({ name: PluginName, version: Schema.NullOr(Schema.String) })),
});
export type SkillSendResult = typeof SkillSendResult.Type;

export const SkillSendFailure = Schema.Literals([
  /** The repository or a ticked file is not as the check showed it. Check again. */
  "changed",
  /** The repository can't be sent as it is. */
  "blocked",
  /** Not sent, and the repository is as it was. */
  "not_sent",
  /** The commit was made and stays; the next send goes on from it. */
  "commit_kept",
]);
export type SkillSendFailure = typeof SkillSendFailure.Type;

export class SkillSendError extends Schema.TaggedError<SkillSendError>()("SkillSendError", {
  failure: SkillSendFailure,
  message: Schema.String,
}) {}

export const PluginUpdateInput = Schema.Struct({
  marketplace: PluginName,
  plugins: Schema.NonEmptyArray(PluginName).check(Schema.isMaxLength(64)),
});
export type PluginUpdateInput = typeof PluginUpdateInput.Type;

export const PluginUpdated = Schema.Struct({
  name: Schema.String,
  /** Claude's copy. `missing`: this machine has none. */
  claude: Schema.Literals(["updated", "current", "missing", "failed"]),
  /** The version Claude has now. */
  version: Schema.NullOr(Schema.String),
  /**
   * Codex's copy, which only an update of Claude's can bring the files for. `edited`: it is not a
   * version this machine knows, so it was left alone. `busy`: a program has a file of it open.
   */
  codex: Schema.Literals(["updated", "current", "missing", "edited", "busy", "failed"]),
});
export type PluginUpdated = typeof PluginUpdated.Type;

export const PluginUpdateResult = Schema.Struct({
  plugins: Schema.Array(PluginUpdated),
  /** Why something failed. */
  detail: Schema.NullOr(Schema.String),
});
export type PluginUpdateResult = typeof PluginUpdateResult.Type;
