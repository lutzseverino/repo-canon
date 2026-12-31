#!/usr/bin/env node

// Verifies the update from the previous published release to a pushed release
// tag through Repo Standards 13, before the release is published. It can go
// once no factory repository uses that version. For each profile that the previous
// release declares, the previous release's required minimum CLI adopts it into
// a fixture repository, and the newest public CLI updates that adoption to the
// candidate, selected by its version.

import { checkUpdates } from "./update.mjs";
import {
  fail,
  profiles,
  releaseVersion,
  report,
  resolveCommit,
  runScript,
  sourceRepository,
} from "./support.mjs";

await runScript(
  "check-update",
  "node scripts/release/check-update.mjs <version> <release-commit>",
  2,
  (version, releaseRevision) => {
    releaseVersion(version);
    const releaseCommit = resolveCommit(releaseRevision);
    const results = checkUpdates(
      sourceRepository,
      version,
      releaseCommit,
      profiles,
    ).map((outcome) => report(() => outcome));
    if (results.includes(false))
      fail(
        `the update to ${version} did not verify; see the failed checks above.`,
      );
    console.log(`the update to ${version} verified at ${releaseCommit}.`);
  },
);
