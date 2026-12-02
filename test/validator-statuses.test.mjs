import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installedValidator } from "./helpers/installed-validator.mjs";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";
import { main, validate } from "../vendor/repo-canon/validate.mjs";
import { connect } from "../vendor/postern/postern.mjs";
import { validatePullRequestMetadata } from "../.github/scripts/validate-pr-metadata.mjs";

const head = "a".repeat(40);
const title = "feat: post validation results";
const body =
  "## Summary\n\nPost validation results.\n\n## Evidence\n\nExecutable fixtures pass.\n\n## Merge Danger\n\nA reversible command addition.\n\n## Related issue\n\nCloses #1227";
const repository = "https://github.com/example/project";
const credential = "fixture-status-token";

function fixture(t, entrypoint = main) {
  const root = mkdtempSync(join(tmpdir(), "validator-status-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const directory = join(root, "checkout");
  mkdirSync(directory);
  const file = join(root, "input.json");
  const statuses = [];
  let metadata = { title, body };
  let statusHead = head;
  /** @type {(payload: { state?: string }) => boolean} */
  let refuse = () => false;
  /** @type {(payload: { state: string }) => void} */
  let observe = () => {};
  const fetch = async (url, options) => {
    assert.equal(options.headers.authorization, `Bearer ${credential}`);
    const payload = JSON.parse(options.body);
    if (refuse(payload))
      return Response.json(
        { message: "Resource not accessible by integration" },
        { status: 403 },
      );
    if (String(url) === "https://api.github.com/graphql") {
      assert.equal(payload.variables.number, 42);
      return Response.json({
        data: {
          repository: {
            pullRequest: {
              number: 42,
              fullDatabaseId: "42",
              id: "PR_fixture",
              url: "https://github.com/example/project/pull/42",
              state: "OPEN",
              ...metadata,
              createdAt: "2026-11-20T00:00:00Z",
              author: { __typename: "User", login: "worker" },
              headRefName: "feature",
              headRefOid: head,
              baseRefName: "main",
              isCrossRepository: false,
              repository: { nameWithOwner: "example/project" },
            },
          },
        },
      });
    }
    assert.equal(
      String(url),
      `https://api.github.com/repos/example/project/statuses/${statusHead}`,
    );
    assert.equal(options.method, "POST");
    observe(payload);
    statuses.push(payload);
    return Response.json({ id: statuses.length }, { status: 201 });
  };
  return {
    root,
    directory,
    statuses,
    refuse(callback) {
      refuse = callback;
    },
    observe(callback) {
      observe = callback;
    },
    metadata(value) {
      metadata = value;
    },
    async run(input) {
      statusHead = input.head ?? head;
      writeFileSync(file, JSON.stringify({ repository, ...input }));
      return entrypoint([file], { credential, fetch });
    },
  };
}

test("PR number input posts the existing metadata verdict on the head read from GitHub", async (t) => {
  const f = fixture(t);
  for (const metadata of [
    { title, body },
    { title: "invalid title", body },
  ]) {
    f.metadata(metadata);
    const expected = validatePullRequestMetadata(metadata);
    assert.equal(
      await f.run({ kind: "pr-metadata", pullRequest: 42 }),
      expected,
    );
    assert.deepEqual(f.statuses.at(-1), {
      context: "PR metadata",
      state: expected === 0 ? "success" : "failure",
    });
  }
  assert.equal(f.statuses.length, 2);
});

function checkout(directory, files = {}) {
  const git = (...args) =>
    execFixtureGit(args, { cwd: directory, timeout: 15_000 });
  git("init", "--quiet");
  for (const [name, contents] of Object.entries(files))
    writeFileSync(join(directory, name), contents);
  git("add", "--", ".");
  git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.test",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "--allow-empty",
    "-m",
    "fixture",
  );
  return git("rev-parse", "HEAD").trim();
}

test("each role posts pending before executing the command, then its exit verdict on the exact head", async (t) => {
  for (const [role, context, exit] of [
    ["runner", "Runner checks", 0],
    ["review", "Review rerun", 7],
    ["runner", "Runner checks", 7],
    ["review", "Review rerun", 0],
  ]) {
    const f = fixture(t);
    const sha = checkout(f.directory, {
      "check.mjs": `import { writeFileSync } from "node:fs"; writeFileSync("ran.txt", process.cwd()); process.exit(${exit});`,
    });
    const output = join(f.directory, "ran.txt");
    f.observe(({ state }) =>
      assert.equal(existsSync(output), state !== "pending"),
    );
    assert.equal(
      await f.run({
        kind: "check-command",
        head: sha,
        checkout: f.directory,
        command: "node check.mjs",
        role,
      }),
      exit === 0 ? 0 : 1,
    );
    assert.equal(readFileSync(output, "utf8"), f.directory);
    assert.deepEqual(f.statuses, [
      { context, state: "pending" },
      { context, state: exit === 0 ? "success" : "failure" },
    ]);
  }
});

test("the check command runs without issue-contract credentials", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory, {
    "check.mjs":
      'import { writeFileSync } from "node:fs"; writeFileSync("environment.json", JSON.stringify(process.env));',
  });
  for (const name of [
    "POSTERN_TOKEN",
    "REPO_CANON_SOURCE_READ_TOKEN",
    "FIXTURE_TOKEN_COPY",
    "FIXTURE_ORDINARY",
  ]) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  process.env.POSTERN_TOKEN = credential;
  process.env.REPO_CANON_SOURCE_READ_TOKEN = "fixture-source-read-token";
  process.env.FIXTURE_TOKEN_COPY = credential;
  process.env.FIXTURE_ORDINARY = "preserved";
  assert.equal(
    await f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "node check.mjs",
      role: "runner",
    }),
    0,
  );
  const environment = JSON.parse(
    readFileSync(join(f.directory, "environment.json"), "utf8"),
  );
  assert.equal(environment.POSTERN_TOKEN, undefined);
  assert.equal(environment.REPO_CANON_SOURCE_READ_TOKEN, undefined);
  assert.equal(environment.FIXTURE_TOKEN_COPY, undefined);
  assert.ok(!Object.values(environment).includes(credential));
  assert.equal(environment.FIXTURE_ORDINARY, "preserved");
});

test("a different checkout HEAD refuses without posting or executing", async (t) => {
  const f = fixture(t);
  checkout(f.directory);
  await assert.rejects(
    f.run({
      kind: "check-command",
      head,
      checkout: f.directory,
      command: "touch ran.txt",
      role: "runner",
    }),
    /Checkout HEAD differs/,
  );
  assert.deepEqual(f.statuses, []);
  assert.equal(existsSync(join(f.directory, "ran.txt")), false);
});

for (const role of ["runner", "review"]) {
  for (const change of ["unstaged", "staged", "untracked"]) {
    test(`${role} refuses ${change} checkout changes before posting or execution`, async (t) => {
      const f = fixture(t);
      const sha = checkout(f.directory, { "check.sh": "exit 1\n" });
      const script = change === "untracked" ? "untracked.sh" : "check.sh";
      writeFileSync(join(f.directory, script), "touch ran.txt\nexit 0\n");
      if (change === "staged")
        execFixtureGit(["add", "--", script], {
          cwd: f.directory,
          timeout: 15_000,
        });
      await assert.rejects(
        f.run({
          kind: "check-command",
          head: sha,
          checkout: f.directory,
          command: `sh ${script}`,
          role,
        }),
        /Checkout has uncommitted changes/,
      );
      assert.deepEqual(f.statuses, []);
      assert.equal(existsSync(join(f.directory, "ran.txt")), false);
    });
  }
}

test("ignored files can be used by the check command", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory, { ".gitignore": "dependencies/\n" });
  mkdirSync(join(f.directory, "dependencies"));
  writeFileSync(join(f.directory, "dependencies", "check.sh"), "exit 0\n");
  assert.equal(
    await f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "sh dependencies/check.sh",
      role: "runner",
    }),
    0,
  );
  assert.deepEqual(f.statuses, [
    { context: "Runner checks", state: "pending" },
    { context: "Runner checks", state: "success" },
  ]);
});

function setEnvironment(t, name, value) {
  const previous = process.env[name];
  t.after(() => {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
  process.env[name] = value;
}

test("GIT_DIR cannot redirect the HEAD check and still reaches the command", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory);
  const other = join(f.root, "other");
  mkdirSync(other);
  const otherHead = checkout(other, { "other.txt": "another repository\n" });
  setEnvironment(t, "GIT_DIR", join(other, ".git"));
  const input = {
    kind: "check-command",
    checkout: f.directory,
    command: 'test -d "$GIT_DIR"',
    role: "runner",
  };
  await assert.rejects(
    f.run({ ...input, head: otherHead }),
    /Checkout HEAD differs/,
  );
  assert.deepEqual(f.statuses, []);
  assert.equal(await f.run({ ...input, head: sha }), 0);
  assert.deepEqual(f.statuses, [
    { context: "Runner checks", state: "pending" },
    { context: "Runner checks", state: "success" },
  ]);
});

test("GIT_WORK_TREE cannot hide a tracked change in the checkout", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory, { "check.sh": "exit 1\n" });
  const other = join(f.root, "other");
  mkdirSync(other);
  writeFileSync(join(other, "check.sh"), "exit 1\n");
  writeFileSync(join(f.directory, "check.sh"), "touch ran.txt\nexit 0\n");
  setEnvironment(t, "GIT_WORK_TREE", other);
  await assert.rejects(
    f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "sh check.sh",
      role: "review",
    }),
    /Checkout has uncommitted changes/,
  );
  assert.deepEqual(f.statuses, []);
  assert.equal(existsSync(join(f.directory, "ran.txt")), false);
});

test("the command line exits 1 for a dirty checkout without posting or executing", (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory);
  writeFileSync(join(f.directory, "untracked.txt"), "uncommitted\n");
  const input = join(f.root, "input.json");
  writeFileSync(
    input,
    JSON.stringify({
      kind: "check-command",
      repository,
      head: sha,
      checkout: f.directory,
      command: "touch ran.txt",
      role: "review",
    }),
  );
  const preload = join(f.root, "fetch.mjs");
  writeFileSync(
    preload,
    'globalThis.fetch = () => { throw new Error("Unexpected status request"); };',
  );
  const script = fileURLToPath(
    new URL("../vendor/repo-canon/validate.mjs", import.meta.url),
  );
  const result = spawnSync(
    process.execPath,
    ["--import", preload, script, input],
    {
      cwd: f.root,
      encoding: "utf8",
      env: { ...process.env, POSTERN_TOKEN: credential },
      timeout: 15_000,
    },
  );
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr.trim(), "Checkout has uncommitted changes.");
  assert.equal(existsSync(join(f.directory, "ran.txt")), false);
});

test("an invalid role refuses without posting or executing", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory);
  await assert.rejects(
    f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "touch ran.txt",
      role: "__proto__",
    }),
    /runner or review role/,
  );
  assert.deepEqual(f.statuses, []);
  assert.equal(existsSync(join(f.directory, "ran.txt")), false);
});

test("a refused pending status prevents command execution and is not retried", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory);
  let attempts = 0;
  f.refuse(({ state }) => {
    if (state === "pending") attempts++;
    return true;
  });
  await assert.rejects(
    f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "touch ran.txt",
      role: "runner",
    }),
  );
  assert.equal(attempts, 1);
  assert.deepEqual(f.statuses, []);
  assert.equal(existsSync(join(f.directory, "ran.txt")), false);
});

test("a refused final status fails the invocation instead of reporting command success", async (t) => {
  const f = fixture(t);
  const sha = checkout(f.directory);
  f.refuse(({ state }) => state === "success");
  await assert.rejects(
    f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "exit 0",
      role: "review",
    }),
  );
  assert.deepEqual(f.statuses, [{ context: "Review rerun", state: "pending" }]);
});

test("unreadable PR metadata posts no status", async (t) => {
  const f = fixture(t);
  f.refuse(() => true);
  await assert.rejects(f.run({ kind: "pr-metadata", pullRequest: 42 }));
  assert.deepEqual(f.statuses, []);
});

test("the declared installed layout posts metadata and command statuses without runtime packages", async (t) => {
  const { main: installedMain } = await import(
    pathToFileURL(installedValidator(t, "vendor/repo-canon/validate.mjs")).href
  );
  const f = fixture(t, installedMain);
  assert.equal(await f.run({ kind: "pr-metadata", pullRequest: 42 }), 0);
  const sha = checkout(f.directory);
  assert.equal(
    await f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "exit 0",
      role: "review",
    }),
    0,
  );
  assert.deepEqual(f.statuses, [
    { context: "PR metadata", state: "success" },
    { context: "Review rerun", state: "pending" },
    { context: "Review rerun", state: "success" },
  ]);
});

test("direct check-command calls require an explicit posting credential rather than guessing from the environment", async (t) => {
  const previous = process.env.POSTERN_TOKEN;
  t.after(() => {
    if (previous === undefined) delete process.env.POSTERN_TOKEN;
    else process.env.POSTERN_TOKEN = previous;
  });
  process.env.POSTERN_TOKEN = "different-environment-token";
  const f = fixture(t, async (argv, options) =>
    validate(
      JSON.parse(readFileSync(argv[0], "utf8")),
      connect(repository, options),
    ),
  );
  const sha = checkout(f.directory);
  await assert.rejects(
    f.run({
      kind: "check-command",
      head: sha,
      checkout: f.directory,
      command: "touch ran.txt",
      role: "runner",
    }),
    /posting credential/,
  );
  assert.deepEqual(f.statuses, []);
  assert.equal(existsSync(join(f.directory, "ran.txt")), false);
});
