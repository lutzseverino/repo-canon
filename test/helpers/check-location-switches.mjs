import "./temporary-directory.mjs";
// A deliberate update switching from `github` to `runner` or `self-reported`
// reports and applies the ordinary owned-workflow removals, and switching back
// adds them; repository-owned workflows and unrelated files survive.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import {
  adopt,
  assertHostedRunners,
  commitAll,
  installedWorkflows,
  repoCanonWorkflows,
  runnerVariable,
  setup,
  statusLocation,
  updateAdoption,
} from "./check-locations.mjs";

const ownFiles = {
  ".github/workflows/wordtally.yml": `name: Wordtally\non: push\njobs:\n  test:\n    runs-on: \${{ ${runnerVariable} }}\n    steps:\n      - run: node --test\n`,
  "notes/unrelated.md": "# Unrelated notes\n",
};

// Switches `project` to `checks` with `--checks` and asserts the proposal's
// changed location and its workflow additions or removals.
function switchLocation(cli, project, profile, from, checks) {
  const { first } = updateAdoption(cli, project, ["--checks", checks], {
    profile,
    checks,
  });
  const summary = first.inspection.summary;
  assert.ok(
    summary.includes(`| Check location | \`${from}\` | \`${checks}\` |`),
    summary,
  );
  assert.match(summary, /^Changed components: .*\bchecks\b/m);
  for (const path of repoCanonWorkflows[profile]) {
    const row = summary
      .split("\n")
      .find((line) => line.includes(`| \`${path}\` |`));
    assert.ok(row, `the proposal lists ${path}`);
    if (checks === "github") assert.doesNotMatch(row, /deleted/, row);
    else assert.match(row, /\| deleted \|$/, row);
  }
  assert.equal(statusLocation(cli, project), checks);
  const workflows = installedWorkflows(project);
  assert.deepEqual(
    workflows.filter((path) => !(path in ownFiles)),
    checks === "github" ? repoCanonWorkflows[profile] : [],
  );
  assertHostedRunners(
    project,
    workflows.filter((path) => !(path in ownFiles)),
    Object.keys(ownFiles),
  );
  for (const [path, content] of Object.entries(ownFiles))
    assert.equal(readFileSync(join(project, path), "utf8"), content, path);
  commitAll(project, `Check location ${checks}`);
}

function addOwnFiles(project) {
  for (const [path, content] of Object.entries(ownFiles)) {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), content);
  }
  commitAll(project, "Repository-owned files");
}

/** @param {"standard" | "factory"} profile @param {string} away */
export function testLocationSwitches(profile, away) {
  test(`public CLI 13.0.0 ${profile} updates remove and restore Repo Canon's workflows when the check location changes`, (t) => {
    const { cli, directory } = setup(t);
    const project = adopt(cli, directory, profile, profile, {});
    assert.equal(statusLocation(cli, project), "github");
    commitAll(project, "Adopt at github");
    addOwnFiles(project);
    switchLocation(cli, project, profile, "github", away);
    switchLocation(cli, project, profile, away, "github");
  });
}
