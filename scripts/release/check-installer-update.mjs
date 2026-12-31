#!/usr/bin/env node

// Verifies the update from the previous published release to a pushed release
// tag through the small Repo Standards, before the release is published. For
// each profile the previous release has in `standards.json`, the installer puts
// that release into an empty repository and updates it to the tag, which must
// need no attention and leave exactly the new release's files.

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  commitFixture,
  fail,
  filesAt,
  git,
  parseJson,
  previousRelease,
  releaseVersion,
  report,
  resolveCommit,
  resolveTag,
  run,
  runScript,
  sourceRepository,
  withTemporaryDirectory,
} from "./support.mjs";

function checkUpdate(installer, previous, version, commit, profile) {
  return withTemporaryDirectory("repo-canon-installer-", (project) => {
    const install = (...args) => {
      const child = run(process.execPath, [installer, ...args], {
        cwd: project,
        timeout: 180_000,
      });
      const output = `${child.stdout}${child.stderr}`.trim();
      // It exits with 2 when files need a person's attention.
      if (child.status !== 0)
        fail(
          `the ${profile} profile: ${args.join(" ")} exited ${child.status}: ${output}`,
        );
      return output;
    };
    git(["-C", project, "init", "--quiet"]);
    install(
      "update",
      sourceRepository,
      "--version",
      previous,
      "--profile",
      profile,
    );
    commitFixture(project, `Install ${previous}`);
    install("update", "--version", version);

    const lock = parseJson(
      readFileSync(join(project, ".repo-standards.json"), "utf8"),
      "the installer's record",
    );
    if (
      lock.version !== version ||
      lock.commit !== commit ||
      lock.profile !== profile
    )
      fail(
        `the ${profile} profile: the update recorded ${lock.version} at ${lock.commit} with the ${lock.profile} profile, expected ${version} at ${commit}.`,
      );
    const status = install("status");
    if (status.includes("Changed here:"))
      fail(
        `the ${profile} profile: the update left files unlike the release's: ${status}`,
      );
    return {
      pass: `the small Repo Standards updated the ${profile} profile from ${previous} to ${version}.`,
    };
  });
}

await runScript(
  "check-installer-update",
  "node scripts/release/check-installer-update.mjs <installer> <version> <release-commit>",
  3,
  (installer, version, releaseRevision) => {
    releaseVersion(version);
    const commit = resolveCommit(releaseRevision);
    const previous = previousRelease(version);
    const { profiles } = parseJson(
      filesAt(resolveTag(previous))("standards.json"),
      `standards.json of ${previous}`,
    );
    const results = Object.keys(profiles).map((profile) =>
      report(() =>
        checkUpdate(resolve(installer), previous, version, commit, profile),
      ),
    );
    if (results.length === 0 || results.includes(false))
      fail(
        `the update to ${version} did not verify; see the failed checks above.`,
      );
  },
);
