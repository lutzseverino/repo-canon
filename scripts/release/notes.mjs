#!/usr/bin/env node

// Prints the CHANGELOG.md section of a release tag, which becomes the notes of
// its GitHub release. Fails unless the tag is the version in package.json and
// the section says something.

import { readFileSync } from "node:fs";
import { executedAsScript } from "../../vendor/repo-canon/validate.mjs";
import { fail, releaseVersion, runScript } from "./support.mjs";

export function releaseNotes(tag, manifest, changelog) {
  const { version } = JSON.parse(manifest);
  if (releaseVersion(tag) !== `v${version}`)
    fail(`the tag ${tag} is not v${version}, the version in package.json.`);
  // Only the next version's heading ends a section, so notes can hold any other.
  const [, ...sections] = changelog.split(/^## (?=\d+\.\d+\.\d+\s*$)/m);
  const matching = sections
    .map((section) => /^(\S+)\s*?(?:\n([^]*))?$/.exec(section))
    .filter((section) => section?.[1] === version);
  if (matching.length !== 1)
    fail(
      `CHANGELOG.md has ${matching.length || "no"} "## ${version}" sections, not one.`,
    );
  const notes = (matching[0][2] ?? "").trim();
  if (!notes) fail(`the "## ${version}" section of CHANGELOG.md is empty.`);
  return notes;
}

if (executedAsScript(import.meta.url))
  await runScript("notes", "node scripts/release/notes.mjs <tag>", 1, (tag) =>
    console.log(
      releaseNotes(
        tag,
        readFileSync("package.json", "utf8"),
        readFileSync("CHANGELOG.md", "utf8"),
      ),
    ),
  );
