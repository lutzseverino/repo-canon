import "./helpers/temporary-directory.mjs";
// Updates that keep the check location, through the public CLIs. A headless
// update keeps the recorded location. A legacy CLI 10 selection
// without `checks` continues at `github` through CLI 11 and CLI 13. No
// selection, lock or remote variable is edited to make a transition.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { adoptFixture } from "../scripts/release/adoption.mjs";
import {
  adopt,
  assertHostedRunners,
  commitAll,
  fixtureDeferrals,
  installCli,
  installedWorkflows,
  invoke,
  legacyVersion,
  nextVersion,
  previousVersion,
  repoCanonWorkflows,
  setup,
  sourceUrl,
  statusLocation,
  updateAdoption,
  version,
} from "./helpers/check-locations.mjs";

test("a headless update keeps the recorded check location", (t) => {
  const { cli, directory } = setup(t);
  const project = adopt(cli, directory, "headless", "standard", {
    checks: "self-reported",
  });
  assert.equal(statusLocation(cli, project), "self-reported");
  commitAll(project, "Adopt self-reported");
  const { first } = updateAdoption(cli, project, ["--headless"], {
    profile: "standard",
    checks: "github",
  });
  assert.equal(first.selection.version, nextVersion);
  assert.equal(first.selection.checks, "self-reported");
  assert.ok(!(first.missing ?? []).includes("checks"));
  assert.equal(statusLocation(cli, project), "self-reported");
  assert.deepEqual(installedWorkflows(project), []);
  const rejected = invoke(cli, project, [
    "adopt",
    "--headless",
    "--checks",
    "github",
  ]);
  assert.ok(rejected.errors?.length, JSON.stringify(rejected).slice(0, 1000));
});

test("a legacy CLI 10 selection continues at github through CLI 11 and CLI 13", (t) => {
  const { cli, directory } = setup(t);
  const cli10 = installCli(join(directory, "cli-10"), "10.0.0");
  const fixture = join(directory, "legacy");
  mkdirSync(fixture);
  const { project, status } = adoptFixture(
    cli10,
    sourceUrl,
    legacyVersion,
    "standard",
    "10.0.0",
    fixture,
    {
      requiredRemoteSetup: fixtureDeferrals(),
      initialArgs: [
        "--standards-version",
        legacyVersion,
        "--profile",
        "standard",
      ],
      formats: ["repo-standards/adopt/v2"],
    },
  );
  assert.equal(status.selection.checks, undefined);
  assert.doesNotMatch(
    readFileSync(join(project, ".repo-standards/selection.yaml"), "utf8"),
    /^checks:/m,
  );
  commitAll(project, "Adopt with CLI 10");

  // CLI 13 updates lock/v2 adoptions from CLI 11. Use CLI 11 first to
  // carry the CLI 10 adoption and its implicit github choice forward.
  const cli11 = installCli(join(directory, "cli-11"), "11.0.0");
  const { first } = updateAdoption(
    cli11,
    project,
    ["--standards-version", previousVersion],
    { profile: "standard", checks: "runner" },
  );
  assert.equal(first.selection.checks, "github");
  assert.ok(!(first.missing ?? []).includes("checks"));
  assert.equal(statusLocation(cli11, project), "github");
  commitAll(project, "Update with CLI 11");

  updateAdoption(cli, project, ["--standards-version", version], {
    profile: "standard",
    checks: "runner",
  });
  assert.equal(statusLocation(cli, project), "github");
  assert.match(
    readFileSync(join(project, ".repo-standards/selection.yaml"), "utf8"),
    /^checks: github$/m,
  );
  assert.deepEqual(installedWorkflows(project), repoCanonWorkflows.standard);
  assertHostedRunners(project, repoCanonWorkflows.standard);
});
