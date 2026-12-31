import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { hostileRepository, tree } from "./helpers/hostile-git.mjs";

test("fixture Git operations ignore inherited repository and config redirections in a linked worktree", (t) => {
  const { parent, before, cleanEnv, redirects } = hostileRepository(t);
  // Each variable separately catches masking (e.g. GIT_COMMON_DIR hiding the
  // linked-worktree GIT_DIR failure); together covers hook-style inheritance.
  for (const env of [
    ...Object.entries(redirects).map(([key, value]) => ({ [key]: value })),
    redirects,
  ]) {
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      import assert from "node:assert/strict";
      import { existsSync, writeFileSync } from "node:fs";
      import { execFixtureGit } from ${JSON.stringify(new URL("../scripts/support/fixture-git.mjs", import.meta.url).href)};
      import { fixture } from ${JSON.stringify(new URL("./helpers/operation.mjs", import.meta.url).href)};
      import { initializeFixtureRepository, commitFixture } from ${JSON.stringify(new URL("../scripts/support/fixture-authoring.mjs", import.meta.url).href)};
      const project = fixture({ "README.md": "# Fixture\\n" });
      try {
        assert.ok(existsSync(project.root + "/.git"), "fixture has its own Git metadata");
        initializeFixtureRepository(project.root, { author: { name: "Fixture author", email: "fixture@example.invalid" } });
        writeFileSync(project.root + "/.git/hooks/pre-commit", '#!/bin/sh\\n[ "$FIXTURE_UNRELATED" = retained ]\\n', { mode: 0o755 });
        commitFixture(project.root, "Fixture commit");
        // Observe the fixture through the same isolated Git boundary.
        const git = (...args) => execFixtureGit(args, { cwd: project.root, encoding: "utf8" }).trim();
        assert.equal(git("show", "-s", "--format=%an <%ae> / %cn <%ce>"), "Fixture author <fixture@example.invalid> / Fixture author <fixture@example.invalid>");
        assert.equal(git("config", "commit.gpgsign"), "false");
        assert.equal(process.env.FIXTURE_UNRELATED, "retained");
      } finally { project.close(); }
    `,
      ],
      {
        env: { ...cleanEnv, ...env, FIXTURE_UNRELATED: "retained" },
        encoding: "utf8",
        timeout: 20000,
      },
    );
    assert.equal(
      result.status,
      0,
      `${Object.keys(env).join(", ")}: ${result.stderr}`,
    );
    assert.deepEqual(
      tree(parent),
      before,
      "outer config, refs, objects, index and worktrees stay byte-identical",
    );
  }
});
