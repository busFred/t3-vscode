import { compareT3Versions, parseSemver } from "@t3tools/shared/semver";

const minimumForkVersions = {
  sharedMachineList: "0.1.14-rev.1",
  sharedModelPreferences: "0.1.14-rev.1",
} as const;

export type ForkFeature = keyof typeof minimumForkVersions;

export function forkFeatureEnabled(feature: ForkFeature, enabled: boolean, serverVersion: string | undefined): boolean {
  if (!enabled || !serverVersion) return false;
  const parsed = parseSemver(serverVersion);
  return parsed !== null && /^rev\.\d+$/.test(parsed.prerelease.join("."))
    && compareT3Versions(serverVersion, minimumForkVersions[feature]) >= 0;
}
