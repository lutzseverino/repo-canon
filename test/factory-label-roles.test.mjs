import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  fixture,
  invokeCheck,
  retainedCheck,
  snapshot,
} from "./helpers/operation.mjs";

const target = ".github/factory-label-roles.json";
const script = "operations/check-factory-label-roles.mjs";

function check(root, executable) {
  const before = snapshot(root);
  const outcome = invokeCheck(executable, root, {
    profile: "factory",
    operation: {
      declaration: "factory-workflow",
      phase: "checks",
      id: "factory-label-roles",
    },
  });
  assert.equal(outcome.status, 0, outcome.stderr);
  assert.deepEqual(snapshot(root), before);
  return outcome.result;
}

test("the retained factory check accepts absence and independent custom or disabled roles", (t) => {
  const executable = retainedCheck(t, script);
  for (const files of [
    {},
    {
      [target]:
        '{"version":1,"repositoryHold":"ops: hold","releaseHold":false,"modelLabelPrefix":"llm:"}',
    },
    {
      [target]:
        '{"version":1,"repositoryHold":false,"releaseHold":"ops:release","modelLabelPrefix":false}',
    },
    { [target]: '{"version":1,"modelLabelPrefix":"model:"}' },
  ]) {
    const project = fixture(files);
    t.after(project.close);
    const result = check(project.root, executable);
    assert.equal(result.status, "passed", result.message);
  }
});

test("the factory check refuses malformed declarations and unreadable supplied paths", (t) => {
  const executable = retainedCheck(t, script);
  /** @type {[string, RegExp][]} */
  const invalid = [
    ["{", /JSON/],
    ["[]", /object/],
    ['{"repositoryHold":false}', /version/],
    ['{"version":2}', /version/],
    ['{"version":1,"ready":"ready"}', /unknown field: ready/],
    ['{"version":1,"repositoryHold":true}', /repositoryHold/],
    ['{"version":1,"releaseHold":null}', /releaseHold/],
    ['{"version":1,"modelLabelPrefix":" "}', /modelLabelPrefix/],
    ['{"version":1,"releaseHold":" padded "}', /releaseHold/],
  ];
  for (const [source, reason] of invalid) {
    const project = fixture({ [target]: source });
    t.after(project.close);
    const result = check(project.root, executable);
    assert.equal(result.status, "failed");
    assert.ok(result.message.includes(target), result.message);
    assert.match(result.message, reason);
  }

  const invalidUtf8 = fixture({
    [target]: Buffer.concat([
      Buffer.from('{"version":1,"repositoryHold":"'),
      Buffer.from([0xff]),
      Buffer.from('"}'),
    ]),
  });
  t.after(invalidUtf8.close);
  const decoding = check(invalidUtf8.root, executable);
  assert.equal(decoding.status, "failed");
  assert.match(decoding.message, /utf-8/i);

  for (const makePath of [
    (path) => mkdirSync(path),
    (path) => symlinkSync("missing.json", path),
  ]) {
    const project = fixture({ ".github/README.md": "# GitHub\n" });
    t.after(project.close);
    makePath(join(project.root, target));
    const result = check(project.root, executable);
    assert.equal(result.status, "failed");
    assert.match(result.message, /regular file/);
  }

  const project = fixture({
    ".policies/factory-label-roles.json": '{"version":1,"releaseHold":false}',
  });
  t.after(project.close);
  symlinkSync(".policies", join(project.root, ".github"));
  const result = check(project.root, executable);
  assert.equal(result.status, "failed");
  assert.match(result.message, /\.github to be a directory/);
});
