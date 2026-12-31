import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { releaseNotes } from "../scripts/release/notes.mjs";

const manifest = (version) => JSON.stringify({ version });
const changelog = `# Changelog

Older notes are elsewhere.

## 1.10.0

- Newest.

## 1.2.3

**Breaking:** rename the setting.

## What to do

\`\`\`md
## Heading in an example
\`\`\`

## 1.2.2
## 1.2.1

- Oldest.
`;

test("the notes are exactly the tagged version's section", () => {
  assert.equal(
    releaseNotes("v1.10.0", manifest("1.10.0"), changelog),
    "- Newest.",
  );
  assert.equal(
    releaseNotes("v1.2.3", manifest("1.2.3"), changelog),
    "**Breaking:** rename the setting.\n\n## What to do\n\n```md\n## Heading in an example\n```",
  );
  assert.equal(
    releaseNotes("v1.2.1", manifest("1.2.1"), changelog),
    "- Oldest.",
  );
  assert.equal(
    releaseNotes(
      "v1.10.0",
      manifest("1.10.0"),
      changelog.replaceAll("\n", "\r\n"),
    ),
    "- Newest.",
  );
});

test("a tag without a matching version or notes is refused", () => {
  for (const [tag, version, text, message] of /** @type {const} */ ([
    ["v1.2.3", "1.2.2", changelog, /v1\.2\.3 is not v1\.2\.2/],
    ["v1.2", "1.2", changelog, /not a stable release version/],
    ["v1.2.3-rc.1", "1.2.3-rc.1", changelog, /not a stable release version/],
    ["v1.2.4", "1.2.4", changelog, /has no "## 1\.2\.4" sections/],
    ["v1.2.2", "1.2.2", changelog, /"## 1\.2\.2" section .* is empty/],
    ["v1.0.0", "1.0.0", "## 1.0.0", /"## 1\.0\.0" section .* is empty/],
    [
      "v1.10.0",
      "1.10.0",
      `${changelog}\n## 1.10.0\n\n- Again.\n`,
      /has 2 "## 1\.10\.0" sections/,
    ],
  ]))
    assert.throws(() => releaseNotes(tag, manifest(version), text), message);
});

test("the command prints the notes or says what is wrong", (t) => {
  const project = mkdtempSync(join(tmpdir(), "repo-canon-notes-"));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  writeFileSync(join(project, "package.json"), manifest("1.2.3"));
  writeFileSync(join(project, "CHANGELOG.md"), "## 1.2.3\n\n- A fix.\n");
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL("../scripts/release/notes.mjs", import.meta.url)),
        ...args,
      ],
      { cwd: project, encoding: "utf8" },
    );
  const good = run("v1.2.3");
  assert.deepEqual([good.status, good.stdout], [0, "- A fix.\n"], good.stderr);
  const wrong = run("v1.2.4");
  assert.deepEqual([wrong.status, wrong.stdout], [1, ""]);
  assert.match(wrong.stderr, /the tag v1\.2\.4 is not v1\.2\.3/);
});
