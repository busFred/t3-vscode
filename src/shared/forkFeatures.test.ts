import test from "node:test";
import assert from "node:assert/strict";
import { forkFeatureEnabled } from "./forkFeatures.js";

test("Fork features require opt-in and a sufficiently recent fork revision", () => {
  assert.equal(forkFeatureEnabled("sharedModelPreferences", false, "0.1.14-rev.1"), false);
  for (const version of [undefined, "dev", "0.1.14", "0.2.0", "0.1.13-rev.9", "0.1.14-rev.0", "0.2.0-nightly.1", "0.2.0-preview.rev.1"]) {
    assert.equal(forkFeatureEnabled("sharedModelPreferences", true, version), false, version);
  }
  for (const version of ["0.1.14-rev.1", "0.1.14-rev.2", "0.1.14-rev.10", "v0.1.15-rev.1+build.1"]) {
    assert.equal(forkFeatureEnabled("sharedModelPreferences", true, version), true, version);
  }
});

test("Shared machine list requires the revision with link access and session revocation", () => {
  assert.equal(forkFeatureEnabled("sharedMachineList", true, "0.1.14-rev.1"), false);
  assert.equal(forkFeatureEnabled("sharedMachineList", true, "0.1.14-rev.2"), true);
  assert.equal(forkFeatureEnabled("sharedMachineList", true, "0.1.14-rev.3"), true);
});

test("Option and own words are taken apart from fork version 0.1.18-rev.1 on, never by an official or unknown one", () => {
  for (const version of ["0.1.18-rev.1", "0.1.18-rev.2", "0.1.19-rev.0"]) assert.equal(forkFeatureEnabled("answersWithWords", true, version), true, version);
  for (const version of ["0.1.18-rev.0", "0.1.17-rev.7", "0.1.18", "0.1.19", undefined]) assert.equal(forkFeatureEnabled("answersWithWords", true, version), false, String(version));
});
