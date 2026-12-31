import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fixture } from "./helpers/release-scripts.mjs";

// Stands in for the small Repo Standards, which the release workflow downloads.
// It records what it installs and, for an update, does what `STUB_UPDATE` says.
const installerStub = `
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const lock = ".repo-standards.json";
const [command, ...rest] = process.argv.slice(2);
const option = (name) => rest[rest.indexOf(name) + 1];
const scenario = process.env.STUB_UPDATE;
if (command === "status") {
  if (scenario === "different-files") console.log("Changed here:\\n  AGENTS.md");
} else {
  if (execFileSync("git", ["status", "--porcelain"]).length) process.exit(1);
  const updating = existsSync(lock);
  const version = option("--version");
  const profile = updating
    ? JSON.parse(readFileSync(lock, "utf8")).profile
    : option("--profile");
  const commit =
    updating && scenario === "wrong-commit"
      ? "e".repeat(40)
      : JSON.parse(process.env.STUB_COMMITS)[version];
  if (!updating && rest[0] !== "https://github.com/lutzseverino/repo-canon")
    process.exit(1);
  writeFileSync(lock, JSON.stringify({ version, commit, profile }));
  if (updating && scenario === "attention") {
    console.log("Look at:\\n  AGENTS.md: resolve the conflict");
    process.exitCode = 2;
  }
}
`;

function checkUpdate(t, scenario = "", version = "v1.0.0") {
  const repository = fixture(t);
  const release = (name, profiles) => {
    const files = Object.fromEntries(
      profiles.map((profile) => [profile, { files: [] }]),
    );
    const commit = repository.commit(
      { "standards.json": { profiles: files } },
      name,
    );
    repository.git("tag", "--annotate", name, "--message", name);
    return commit;
  };
  const commits = {
    "v0.9.0": release("v0.9.0", ["standard", "workbench"]),
    // Its run failed for good, so it has a tag and no GitHub release.
    "v0.9.1": release("v0.9.1", ["broken"]),
    "v1.0.0": release("v1.0.0", ["standard", "workbench", "new"]),
  };
  const installer = join(dirname(repository.path), "installer.mjs");
  writeFileSync(installer, installerStub);
  return repository.run(
    "check-installer-update.mjs",
    [installer, version, "HEAD"],
    {
      STUB_UPDATE: scenario,
      STUB_COMMITS: JSON.stringify(commits),
      STUB_RELEASES: JSON.stringify([
        [{ tag_name: "v0.9.0", draft: false, prerelease: false }],
      ]),
    },
  );
}

test("each profile of the previous published release updates to the tag", (t) => {
  const { status, output } = checkUpdate(t);
  assert.equal(status, 0, output);
  assert.deepEqual(output.trim().split("\n"), [
    "pass: the small Repo Standards updated the standard profile from v0.9.0 to v1.0.0.",
    "pass: the small Repo Standards updated the workbench profile from v0.9.0 to v1.0.0.",
  ]);
});

for (const [scenario, message] of /** @type {[string, RegExp][]} */ ([
  ["attention", /update --version v1\.0\.0 exited 2: Look at:/],
  ["wrong-commit", /recorded v1\.0\.0 at e{40}/],
  ["different-files", /left files unlike the release's: Changed here:/],
]))
  test(`an update with ${scenario} fails for every profile`, (t) => {
    const { status, output } = checkUpdate(t, scenario);
    assert.equal(status, 1, output);
    assert.match(output, message);
    for (const profile of ["standard", "workbench"])
      assert.match(output, new RegExp(`^fail: the ${profile} profile: `, "m"));
  });

test("a version with a suffix is refused", (t) => {
  const { status, output } = checkUpdate(t, "", "v1.0.0-rc.1");
  assert.equal(status, 1, output);
  assert.match(output, /not a stable release version/);
});
