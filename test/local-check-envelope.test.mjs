import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fixture, retainedCheck } from "./helpers/operation.mjs";

for (const [id, label] of [
  ["required-checks", "Required-check"],
  ["pull-request-reviewer", "Reviewer"],
  ["factory-review-policy", "Factory review policy"],
  ["factory-label-roles", "Factory label-role"],
]) {
  test(`${id} distinguishes an invalid request from a check result`, (t) => {
    const script = retainedCheck(t, `operations/check-${id}.mjs`);
    const project = fixture({
      ".github/required-checks.json": '{"version":1,"checks":["Test"]}',
    });
    t.after(project.close);
    const request = {
      format: "repo-standards/operation/v2",
      operation: { phase: "checks", id },
      projectRoot: project.root,
      allowedTargets: { paths: ["README.md"], directories: [] },
    };
    const run = (input) =>
      spawnSync(process.execPath, [script], { input, encoding: "utf8" });

    const malformed = run("{");
    assert.equal(malformed.status, 1);
    assert.equal(malformed.stdout, "");
    assert.match(malformed.stderr, /JSON/);

    for (const overrides of [
      { format: "unknown" },
      { operation: { phase: "fixes", id } },
      { projectRoot: undefined },
      { projectRoot: "" },
      { projectRoot: 42 },
    ]) {
      const outcome = run(JSON.stringify({ ...request, ...overrides }));
      assert.equal(outcome.status, 1);
      assert.equal(outcome.stdout, "");
      assert.equal(
        outcome.stderr,
        `${label} validation requires a checks operation with a project root.\n`,
      );
    }

    const valid = run(JSON.stringify(request));
    assert.equal(valid.status, 0, valid.stderr);
    const result = JSON.parse(valid.stdout);
    assert.equal(result.format, "repo-standards/result/v2");
    assert.equal(result.status, "passed", result.message);
  });
}
