import "./temporary-directory.mjs";
import {
  execFixtureGit,
  fixtureGitEnvironment,
} from "../../scripts/support/fixture-git.mjs";
import { runChild } from "./child-runner.mjs";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";

// Observe file bytes, including Git metadata, rather than asking Git to refresh
// the outer index while checking whether the fixture touched it.
export function tree(root) {
  const files = {};
  function visit(path) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) visit(child);
      else
        files[relative(root, child)] = readFileSync(child).toString("base64");
    }
  }
  visit(root);
  return files;
}

// An outer repository with staged, unstaged and untracked work, and the Git
// variables that would redirect a fixture's commands into it.
export function hostileRepository(t) {
  const parent = mkdtempSync(join(tmpdir(), "repo-canon-hostile-git-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const outer = join(parent, "outer");
  mkdirSync(outer);
  const cleanEnv = fixtureGitEnvironment();
  const git = (...args) =>
    execFixtureGit(args, {
      cwd: outer,
      env: cleanEnv,
      encoding: "utf8",
    }).trim();
  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Outer");
  git("config", "user.email", "outer@example.invalid");
  git("config", "commit.gpgsign", "false");
  writeFileSync(join(outer, "tracked"), "committed\n");
  git("add", ".");
  git("commit", "--quiet", "-m", "Outer baseline");
  const worktree = join(parent, "worktree");
  git("worktree", "add", "--quiet", "-b", "linked", worktree);
  writeFileSync(join(outer, "tracked"), "staged\n");
  git("add", ".");
  writeFileSync(join(outer, "tracked"), "unstaged\n");
  writeFileSync(join(worktree, "untracked"), "preserve me\n");
  const gitDir = join(outer, ".git/worktrees/worktree");
  const config = join(parent, "hostile-config");
  writeFileSync(config, "[core]\n\tbare = true\n[user]\n\tname = Hostile\n");
  const redirects = {
    GIT_DIR: gitDir,
    GIT_WORK_TREE: worktree,
    GIT_INDEX_FILE: join(outer, ".git/index"),
    GIT_COMMON_DIR: join(outer, ".git"),
    GIT_OBJECT_DIRECTORY: join(outer, ".git/objects"),
    GIT_ALTERNATE_OBJECT_DIRECTORIES: join(outer, ".git/objects"),
    GIT_CONFIG: config,
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_SYSTEM: config,
    GIT_CONFIG_PARAMETERS: "'core.bare=true'",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.bare",
    GIT_CONFIG_VALUE_0: "true",
    GIT_NAMESPACE: "hostile",
    GIT_SHALLOW_FILE: join(parent, "do-not-create-shallow"),
    GIT_CEILING_DIRECTORIES: tmpdir(),
    GIT_AUTHOR_NAME: "Hostile author",
    GIT_AUTHOR_EMAIL: "hostile@example.invalid",
    GIT_COMMITTER_NAME: "Hostile committer",
    GIT_COMMITTER_EMAIL: "hostile@example.invalid",
  };
  const before = tree(parent);
  return { parent, before, cleanEnv, redirects };
}

/** @param {string[]} suites */
export function testHostileSuites(suites) {
  test(`fixture suites preserve an outer repository that Git variables redirect to: ${suites.join(", ")}`, async (t) => {
    const { parent, before, cleanEnv, redirects } = hostileRepository(t);
    // Exercise existing inline fixtures, spawned builders, fake adoption and
    // production commands under a hostile inherited environment. This raw spawn
    // deliberately preserves the test input; fixture Git calls must isolate it.
    /** @type {NodeJS.ProcessEnv} */
    const suiteEnvironment = { ...cleanEnv, ...redirects };
    delete suiteEnvironment.NODE_TEST_CONTEXT;
    const suite = await runChild(
      process.execPath,
      [
        "--test",
        ...suites.map(
          (name) => new URL(`../${name}.test.mjs`, import.meta.url).pathname,
        ),
      ],
      {
        env: suiteEnvironment,
        kind: "nested",
        // Bound silence, not total runtime, while full verification commands run.
        boundMs: 240000,
      },
    );
    t.diagnostic(`hostile-Git nested run: ${suite.elapsedMs.toFixed(3)} ms`);
    // Include the nested destination-resolver invocations in full-run measurements.
    for (const line of suite.stdout.split("\n")) {
      if (line.startsWith("# child timing "))
        t.diagnostic(`nested ${line.slice(2)}`);
    }
    assert.ifError(suite.error);
    assert.equal(suite.status, 0, `${suite.stdout}\n${suite.stderr}`);
    assert.match(suite.stdout, /# tests [1-9][0-9]*/);
    assert.deepEqual(
      tree(parent),
      before,
      "existing fixture suites preserve the outer repository",
    );
  });
}
