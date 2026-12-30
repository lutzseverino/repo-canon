import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFixtureGit } from "../../scripts/support/fixture-git.mjs";

export function runtimeCheckouts(directory, source, paths) {
  const git = (...args) =>
    execFixtureGit(args, {
      timeout: 15000,
      env: { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    }).trim();
  git("-C", source, "-c", "core.autocrlf=false", "add", "--all");
  git(
    "-C",
    source,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "-m",
    "Commit runtime installation",
  );
  const lf = join(directory, "lf");
  const crlf = join(directory, "crlf");
  for (const [mode, checkout] of [
    ["false", lf],
    ["true", crlf],
  ]) {
    git("clone", "--quiet", "-c", `core.autocrlf=${mode}`, source, checkout);
    assert.equal(git("-C", checkout, "status", "--porcelain"), "", checkout);
  }
  for (const path of paths) {
    assert.equal(
      git("-C", crlf, "check-attr", "eol", "--", path),
      `${path}: eol: unspecified`,
    );
    const bytes = readFileSync(join(lf, path), "latin1");
    assert.match(bytes, /\n/, path);
    assert.doesNotMatch(bytes, /\r\n/, path);
    assert.equal(
      readFileSync(join(crlf, path), "latin1"),
      bytes.replaceAll("\n", "\r\n"),
      path,
    );
  }
  return [lf, crlf];
}

export function assertRuntimeUsage(directory, checkout, commands) {
  for (const command of commands) {
    const result = spawnSync(
      process.execPath,
      [join(checkout, ".agents/skills", `${command}.mjs`)],
      {
        cwd: directory,
        encoding: "utf8",
        timeout: 15000,
        env: { PATH: process.env.PATH },
      },
    );
    const output = result.stderr + result.stdout;
    assert.ifError(result.error);
    assert.equal(result.status, 1, `${command}: ${output}`);
    assert.match(output, /usage:/i, `${command}: ${output}`);
  }
}

export const runtimeCommands = [
  "babysit/round",
  "babysit/request",
  "babysit/wait",
  "babysit/merge",
  "babysit/land",
  "triage/ready",
];
