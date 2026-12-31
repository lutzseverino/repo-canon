import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  execFixtureGit,
  fixtureGitEnvironment,
} from "../scripts/support/fixture-git.mjs";

// Makes each read twice in a process with the preload, beside the real Git,
// then changes the project and makes them all again.
const probe = `
import { spawnSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
const [project, real] = process.argv.slice(1);
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const text = { encoding: "utf8", env };
const git = (...args) => spawnSync("git", ["-C", project, ...args], text);
const direct = (...args) => spawnSync(real, ["-C", project, ...args], text);
const reads = [
  ["ls-files", "--stage", "-z"],
  ["config", "--bool", "--get", "core.ignorecase"],
  ["config", "--bool", "--get", "core.symlinks"],
  ["rev-parse", "--git-path", "repo-standards-run.lock"],
  ["rev-parse", "--path-format=absolute", "--git-path", "info/exclude"],
];
const objects = () => direct("rev-list", "--objects", "--all", "--no-object-names").stdout.trim().split("\\n");
const answers = [];
const compare = () => {
  for (const read of reads) for (let time = 0; time < 2; time++) {
    const [seen, expected] = [git(...read), direct(...read)];
    answers.push([read.join(" "), [seen.status, seen.stdout, seen.stderr], [expected.status, expected.stdout, expected.stderr]]);
  }
  for (const name of objects()) {
    const type = direct("cat-file", "-t", name).stdout.trim();
    const args = ["--git-dir=" + project + "/.git", "cat-file", type, name];
    const [seen, expected] = [spawnSync("git", args, { encoding: "buffer", env }), spawnSync(real, args, { encoding: "buffer", env })];
    answers.push([type, [seen.status, seen.stdout.toString("hex")], [expected.status, expected.stdout.toString("hex")]]);
  }
};
compare();
writeFileSync(project + "/added", "second\\n");
direct("add", "added");
direct("config", "core.ignorecase", "true");
direct("commit", "--quiet", "-m", "Second");
compare();
const missing = spawnSync("git", ["--git-dir=" + project + "/.git", "cat-file", "blob", "0".repeat(40)], { encoding: "buffer", env });
console.log(JSON.stringify({ answers, missing: missing.status }));
`;

test("the fixture's Git reads answer as Git does, before and after the project changes", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "repo-canon-git-reads-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const project = join(directory, "project");
  execFixtureGit(["init", "--quiet", project]);
  for (const [key, value] of [
    ["user.name", "Fixture"],
    ["user.email", "fixture@example.invalid"],
    ["commit.gpgsign", "false"],
  ])
    execFixtureGit(["-C", project, "config", key, value]);
  writeFileSync(join(project, "first"), Buffer.from([0, 10, 255, 10]));
  writeFileSync(join(project, "empty"), "");
  execFixtureGit(["-C", project, "add", "--all"]);
  execFixtureGit(["-C", project, "commit", "--quiet", "-m", "First"]);
  // Log every Git process the preload starts through PATH.
  const log = join(directory, "log");
  const real = execFixtureGit(["--exec-path"]).trim() + "/git";
  writeFileSync(log, "");
  writeFileSync(
    join(directory, "git"),
    `#!/bin/sh\nprintf '%s\\n' "$*" >> ${log}\nexec ${real} "$@"\n`,
    { mode: 0o755 },
  );
  const child = spawnSync(
    process.execPath,
    [
      `--import=${new URL("./fixtures/git-reads.mjs", import.meta.url)}`,
      "--input-type=module",
      "-e",
      probe,
      project,
      real,
    ],
    {
      encoding: "utf8",
      env: fixtureGitEnvironment({ PATH: `${directory}:${process.env.PATH}` }),
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  assert.equal(child.status, 0, child.stderr);
  const { answers, missing } = JSON.parse(child.stdout);
  assert.ok(answers.length > 30);
  for (const [read, seen, expected] of answers)
    assert.deepEqual(seen, expected, read);
  assert.notEqual(missing, 0, "an absent object still fails as Git fails");
  const asked = readFileSync(log, "utf8").split("\n");
  assert.equal(
    asked.filter((command) => command.endsWith("ls-files --stage -z")).length,
    2,
    "Git lists the index once, and once more after it changes",
  );
});
