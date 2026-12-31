import "./temporary-directory.mjs";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { adoptFixture } from "../../scripts/release/adoption.mjs";
import { parseStandards } from "../../scripts/standards-declarations.mjs";
import {
  assertHostedRunners,
  fixtureDeferrals,
  installedWorkflows,
  invoke,
  locations,
  nextVersion,
  projectFiles,
  repoCanonWorkflows,
  setup,
  sourceUrl,
  version,
} from "./check-locations.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Adopts one profile at every check location, through the flag and the answers
// routes. Each profile has a file of its own so the runner can run both at once.
/** @param {"standard" | "factory"} profile */
export function testLocationAdoptions(profile) {
  test(`public CLI 13.0.0 adopts the ${profile} profile at every check location`, (t) => {
    const { cli, directory } = setup(t);
    const { "update-command": updateCommand } = parseStandards(
      readFileSync(join(root, "standards.yaml"), "utf8"),
    );
    assert.equal(typeof updateCommand, "string");

    // Installed output: the flag selects `runner`, the answers file the others.
    const installed = {};
    for (const checks of locations) {
      const fixture = join(directory, `${profile}-${checks}`);
      mkdirSync(fixture);
      const { project, status } = adoptFixture(
        cli,
        sourceUrl,
        version,
        profile,
        "13.0.0",
        fixture,
        {
          checks,
          requiredRemoteSetup: fixtureDeferrals(checks),
          initialArgs:
            checks === "runner"
              ? [
                  "--standards-version",
                  version,
                  "--profile",
                  profile,
                  "--checks",
                  checks,
                  "--account",
                  "runner=Runner[bot]",
                  ...(profile === "factory"
                    ? ["--account", "factory=fActory[bot]"]
                    : []),
                ]
              : [],
        },
      );
      assert.equal(status.selection.checks, checks, `${profile} at ${checks}`);
      if (checks === "runner")
        assert.deepEqual(status.selection.accounts, {
          runner: "Runner[bot]",
          ...(profile === "factory" ? { factory: "fActory[bot]" } : {}),
        });
      const workflows = installedWorkflows(project);
      assert.deepEqual(
        workflows,
        checks === "github" ? repoCanonWorkflows[profile] : [],
        `${profile} at ${checks}`,
      );
      const outdated = invoke(cli, project, ["outdated"]);
      assert.equal(outdated.format, "repo-standards/outdated/v3");
      assert.equal(outdated.cli.update, "none");
      assert.deepEqual(outdated.standards.adopterActions, [
        { version: nextVersion, action: null },
      ]);
      assert.equal(outdated.standards.update, "available");
      assert.equal(outdated.standards.newest, nextVersion);
      if (checks === "github") {
        assert.ok(!Object.hasOwn(outdated.standards, "updateCommand"));
      } else {
        assert.equal(outdated.standards.updateCommand, updateCommand);
      }
      assertHostedRunners(project, workflows);
      installed[checks] = projectFiles(project);
    }
    // Every other installed file is the same at each location.
    for (const checks of ["runner", "self-reported"]) {
      assert.deepEqual(
        installed.github.filter((path) => !installed[checks].includes(path)),
        repoCanonWorkflows[profile],
        `${profile}: github adds exactly its workflows to ${checks}`,
      );
      assert.deepEqual(
        installed[checks].filter((path) => !installed.github.includes(path)),
        [],
        `${profile}: ${checks} installs nothing github lacks`,
      );
    }
    for (const path of [
      "CONTRIBUTING.md",
      ".github/scripts/validate.mjs",
      ".github/scripts/validate-pr-metadata.mjs",
      "scripts/issue-contract-cutoff.mjs",
      ...(profile === "factory"
        ? [
            ".scriptorium/config.json",
            ".scriptorium/Dockerfile",
            "vendor/repo-canon/sandbox-image.mjs",
          ]
        : []),
    ])
      assert.ok(installed.runner.includes(path), `${profile} keeps ${path}`);
  });
}
