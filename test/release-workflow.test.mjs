import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const workflow = parse(
  readFileSync(join(root, ".github/workflows/release.yml"), "utf8"),
);
const { jobs } = workflow;

test("only a pushed version tag releases, after every check and no approval", () => {
  assert.deepEqual(workflow.on, { push: { tags: ["v*"] } });
  assert.deepEqual(jobs.publish.needs.toSorted(), ["test", "update"]);
  for (const name of jobs.publish.needs)
    assert.equal(jobs[name].needs, "check");
  assert.equal(jobs.test.uses, "./.github/workflows/ci.yml");
  const ci = parse(
    readFileSync(join(root, ".github/workflows/ci.yml"), "utf8"),
  );
  assert.ok("workflow_call" in ci.on);
  // Else tagging a commit would cancel the run main still has for it.
  assert.match(ci.concurrency.group, /github\.workflow/);
  for (const job of Object.values(jobs)) {
    assert.ok(!("environment" in job));
    assert.ok(!("if" in job));
  }
});

test("only the publishing job can write, and no script holds an expression", () => {
  assert.deepEqual(workflow.permissions, {});
  for (const [name, job] of Object.entries(jobs)) {
    assert.deepEqual(job.permissions, {
      contents: name === "publish" ? "write" : "read",
    });
    for (const step of job.steps ?? [])
      assert.doesNotMatch(step.run ?? "", /\$\{\{/, step.name);
  }
});

// Runs the publishing step's own script against a stub of `gh`.
function publish(t, { published }) {
  const directory = mkdtempSync(join(tmpdir(), "repo-canon-publish-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const log = join(directory, "gh.jsonl");
  writeFileSync(log, "");
  writeFileSync(
    join(directory, "gh"),
    `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs");
const args = process.argv.slice(2);
if (args[1] === "view") process.exit(${published ? 0 : 1});
const notes = readFileSync(args[args.indexOf("--notes-file") + 1], "utf8");
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, notes }) + "\\n");
`,
  );
  chmodSync(join(directory, "gh"), 0o755);
  writeFileSync(
    join(directory, "node"),
    `#!/bin/sh\n[ "$*" = "scripts/release/notes.mjs v1.2.3" ] && echo "- A fix."\n`,
  );
  chmodSync(join(directory, "node"), 0o755);
  const step = jobs.publish.steps.find(({ run }) => run);
  const child = spawnSync("bash", ["-e", "-c", step.run], {
    cwd: directory,
    encoding: "utf8",
    env: {
      PATH: `${directory}:${process.env.PATH}`,
      RUNNER_TEMP: directory,
      TAG: "v1.2.3",
    },
  });
  assert.equal(child.status, 0, child.stderr);
  return readFileSync(log, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

test("publishing creates the titled release with the changelog section", (t) => {
  const [created, ...others] = publish(t, { published: false });
  assert.deepEqual(others, []);
  assert.deepEqual(created.args.slice(0, 6), [
    "release",
    "create",
    "v1.2.3",
    "--verify-tag",
    "--title",
    "Repo Canon 1.2.3",
  ]);
  assert.ok(!created.args.includes("--prerelease"));
  assert.equal(created.notes, "- A fix.\n");
});

test("re-running after the release exists changes nothing", (t) => {
  assert.deepEqual(publish(t, { published: true }), []);
});
