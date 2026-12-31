// Shared steps of the release workflow's scripts. Nothing here changes the
// repository or GitHub: commits are read with `git show`, and every fixture
// lives in a temporary directory that is removed.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The released source and the profiles that Repo Standards 13 installs.
export const sourceRepository = "https://github.com/lutzseverino/repo-canon";
export const profiles = ["standard", "factory", "workbench"];

export class ReleaseCheckFailure extends Error {}

/** @returns {never} */
export function fail(message) {
  throw new ReleaseCheckFailure(message);
}

// Runs a script body and turns a failed check into a message and a non-zero
// exit status. Unexpected errors keep their stack trace.
export async function runScript(name, usage, arity, body) {
  const args = process.argv.slice(2);
  try {
    if (args.length !== arity || args.includes("")) fail(`Usage: ${usage}`);
    await body(...args);
  } catch (error) {
    if (!(error instanceof ReleaseCheckFailure)) throw error;
    console.error(`${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

// Returns a stable release version such as v1.2.3, or fails.
export function releaseVersion(version) {
  if (!/^v\d+\.\d+\.\d+$/.test(version))
    fail(`${version} is not a stable release version such as v1.2.3.`);
  return version;
}

// Reports one check's outcome and returns whether it passed or was skipped. A
// check that cannot complete fails with its reason.
export function report(check) {
  let outcome;
  try {
    outcome = check();
  } catch (error) {
    if (!(error instanceof ReleaseCheckFailure)) throw error;
    outcome = { failures: [error.message] };
  }
  for (const failure of outcome.failures ?? []) console.log(`fail: ${failure}`);
  if (outcome.pass) console.log(`pass: ${outcome.pass}`);
  if (outcome.skip) console.log(`skip: ${outcome.skip}`);
  return !outcome.failures;
}

export function run(command, args, options = {}) {
  const child = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    ...options,
  });
  if (child.error) fail(`Could not run ${command}: ${child.error.message}`);
  return child;
}

export function parseJson(text, description) {
  try {
    return JSON.parse(text);
  } catch {
    return fail(`${description} is not JSON: ${text.trim().slice(0, 500)}`);
  }
}

export function git(args) {
  const child = run("git", ["--literal-pathspecs", ...args]);
  if (child.status !== 0) fail(`git ${args[0]} failed: ${child.stderr.trim()}`);
  return child.stdout;
}

// Commits everything in a fixture repository, whatever Git identity and signing
// the machine configures.
export function commitFixture(project, message) {
  git(["-C", project, "add", "--all"]);
  git([
    "-C",
    project,
    "-c",
    "user.name=Repo Canon release verification",
    "-c",
    "user.email=release-verification@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "--no-verify",
    "--allow-empty",
    "--message",
    message,
  ]);
}

// A stable version's numbers, or undefined.
const parts = (version) =>
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
    .exec(version)
    ?.slice(1)
    .map(Number);
export const isStable = (version) => parts(version) !== undefined;
const compare = (left, right) => {
  const a = parts(left);
  const b = parts(right);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
};

// The newest published release before `version`. A tag whose run failed for
// good has no GitHub release, so it is never the one to update from.
export function previousRelease(version) {
  const child = run("gh", [
    "api",
    "--paginate",
    "--slurp",
    "repos/lutzseverino/repo-canon/releases?per_page=100",
  ]);
  if (child.status !== 0) fail(`gh api failed: ${child.stderr.trim()}`);
  const previous = parseJson(child.stdout, "the published releases")
    .flat()
    .filter(
      (release) => release.draft === false && release.prerelease === false,
    )
    .map((release) => release.tag_name)
    .filter((tag) => isStable(tag) && compare(tag, version) < 0)
    .sort(compare)
    .at(-1);
  return previous ?? fail(`no published stable release precedes ${version}.`);
}

function commitOf(revision, missing) {
  const child = run("git", [
    "rev-parse",
    "--verify",
    "--quiet",
    "--end-of-options",
    `${revision}^{commit}`,
  ]);
  if (child.status !== 0) fail(missing);
  return child.stdout.trim();
}

export function resolveCommit(revision) {
  return commitOf(
    revision,
    `${revision} does not name a commit in this repository; fetch it first.`,
  );
}

export function resolveTag(tag) {
  return commitOf(
    `refs/tags/${tag}`,
    `${tag} is not a tag in this repository; fetch the release tags first.`,
  );
}

// Returns a reader of the files at a commit, for checks of its documents.
export function filesAt(commit) {
  return (path) => git(["show", `${commit}:${path}`]);
}

export function withTemporaryDirectory(prefix, body) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  try {
    return body(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
