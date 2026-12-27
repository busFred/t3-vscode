import { compareT3Versions, parseSemver } from "@t3tools/shared/semver";

const minimumForkVersions = {
  sharedMachineList: "0.1.14-rev.2",
  sharedModelPreferences: "0.1.14-rev.1",
  /** Settings → Machines in T3 Code adds and removes machines for VS Code too. */
  machinesInT3Code: "0.1.17-rev.4",
  /** An option and own words arrive as one answer that the server can take apart. */
  answersWithWords: "0.1.18-rev.1",
  /** Stop can end only the agent's own turn and leave its helpers. */
  stopKeepsHelpers: "0.1.18-rev.1",
  /** A reply can be to a message of the user's own, and the agent is told so. */
  repliesToOwn: "0.1.18-rev.3",
  /** A message can carry a file of another machine. An older server drops its path without an error. */
  filesOfMachines: "0.1.18-rev.3",
} as const;

export type ForkFeature = keyof typeof minimumForkVersions;

export function forkFeatureEnabled(feature: ForkFeature, enabled: boolean, serverVersion: string | undefined): boolean {
  if (!enabled || !serverVersion) return false;
  const parsed = parseSemver(serverVersion);
  return parsed !== null && /^rev\.\d+$/.test(parsed.prerelease.join("."))
    && compareT3Versions(serverVersion, minimumForkVersions[feature]) >= 0;
}
