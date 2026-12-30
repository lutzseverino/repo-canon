import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";

import {
  canonicalModules,
  moduleDigestsFile,
  runtimeContents,
  runtimeModuleDigests,
  runtimeModules,
  runtimePath,
  skillRuntimeFiles,
} from "../scripts/babysit-runtime.mjs";
import {
  assertRuntimeUsage,
  runtimeCheckouts,
  runtimeCommands,
} from "./helpers/runtime-checkout.mjs";
import { skillProblems } from "../scripts/skill-dependencies.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";

import { declarations } from "../scripts/standards-declarations.mjs";

const root = new URL("../", import.meta.url);

function copiedInstallation(t, name = "babysit") {
  const directory = mkdtempSync(join(tmpdir(), `${name}-standalone-`));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet", directory], { timeout: 15000 });
  const checkout = join(directory, "release");
  const path = `.agents/skills/${name}`;
  const skill = join(checkout, path);
  cpSync(new URL(path, root), skill, { recursive: true });
  if (name === "babysit" || name === "triage") {
    cpSync(
      new URL(".agents/skills/babysit", root),
      join(checkout, ".agents/skills/babysit"),
      { recursive: true },
    );
    copyCanonicalFiles(checkout, runtimeModules);
  }
  return { directory, checkout, skill };
}

function copyCanonicalFiles(directory, files) {
  for (const path of files) {
    const destination = join(directory, path);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(new URL(path, root), destination);
  }
}

function runNode(directory, args, env = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: directory,
    encoding: "utf8",
    timeout: 15000,
    env: { PATH: process.env.PATH, ...env },
  });
  assert.ifError(result.error);
  return result;
}

function assertCommandUsage(directory, skill) {
  for (const command of [
    "request",
    "wait",
    "merge",
    "branch-update",
    "round",
  ]) {
    const result = runNode(directory, [join(skill, `${command}.mjs`)]);
    assert.equal(result.status, 1, `${command}: ${result.stderr}`);
    assert.match(result.stderr, /usage:/i, `${command}: ${result.stderr}`);
    assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND/);
  }
}

test("a standalone babysit release starts every command without adoption or npm", (t) => {
  const { directory, skill } = copiedInstallation(t);
  assertCommandUsage(directory, skill);
  const land = runNode(directory, [join(skill, "land.mjs")]);
  assert.equal(land.status, 1, land.stderr);
  assert.match(
    land.stdout,
    /^error unknown\/unknown#0 000000000000 Usage: .* https:\/\/github\.com\n$/,
  );
  assert.equal(land.stderr, "");
});

for (const [name, command] of [
  ["triage", "ready"],
  ["orchestrate", "workbench"],
]) {
  test(`a standalone ${name} copy starts ${command} without adoption or npm`, (t) => {
    const { directory, skill } = copiedInstallation(t, name);
    const result = runNode(directory, [join(skill, `${command}.mjs`)]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /usage:/i);
  });
}

function runCopiedCommand(directory, skill, command, script) {
  const entry = pathToFileURL(join(skill, `${command}.mjs`));
  const bundle = new URL("../../../vendor/postern/postern.mjs", entry);
  return runNode(directory, [
    "--input-type=module",
    "-e",
    `import { main } from ${JSON.stringify(entry.href)};
     import { connect } from ${JSON.stringify(bundle.href)};
     ${script}`,
  ]);
}

test("copied readiness stops before any label write when it cannot read the destination policy", (t) => {
  const { directory, skill } = copiedInstallation(t, "triage");
  const result = runCopiedCommand(
    directory,
    skill,
    "ready",
    `
    import assert from "node:assert/strict";
    const calls = [];
    const connection = connect("https://github.com/example/repository", {
      credential: "fixture-credential",
      fetch: async (input, options) => {
        const path = new URL(input).pathname;
        calls.push(path);
        assert.equal(path, "/graphql");
        assert.match(JSON.parse(options.body).query, /PinnedFilesRevision/);
        return Response.json({
          data: { repository: { nameWithOwner: "example/repository", defaultBranchRef: null } },
        });
      },
    });
    try {
      await main(["5", "sha256:" + "a".repeat(64)], connection);
      assert.fail("readiness did not refuse");
    } catch (error) {
      assert.equal(calls.length, 1);
      assert.match(error.message, /^Could not establish factory applicability/);
      console.error(error.message);
      process.exitCode = 1;
    }
  `,
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /^Could not establish factory applicability/);
});

test("the installed factory review route reads a draft and its owner gate", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "factory-review-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const { factory } = declarations(fileURLToPath(root));
  for (const { kind, name, source, target, exact } of factory) {
    if (kind === "skill")
      cpSync(new URL(source, root), join(directory, ".agents/skills", name), {
        recursive: true,
      });
    else if (exact) cpSync(new URL(exact, root), join(directory, target));
  }
  const { runKinds } = JSON.parse(
    readFileSync(join(directory, ".scriptorium/config.json"), "utf8"),
  );
  const route = runKinds.review;
  const skill = join(directory, ".agents/skills", route.skill);
  assert.ok(existsSync(join(skill, "SKILL.md")));
  assert.equal(
    existsSync(join(directory, ".agents/skills/review/runtime")),
    false,
  );
  const number = route.arguments.replace("#{pullRequest}", "12");
  const fixture = new URL(
    "./fixtures/postern-review-round.mjs",
    import.meta.url,
  );
  const head = "a".repeat(40);
  const result = runCopiedCommand(
    directory,
    skill,
    "round",
    `
    import { roundConnection, roundGit } from ${JSON.stringify(fixture.href)};
    const state = {
      pull: { number: 12, head: ${JSON.stringify(head)}, draft: true, closes: [5] },
      issues: { 5: ["gate:owner-review"] },
    };
    process.exitCode = await main([${JSON.stringify(number)}], roundConnection(state, connect), roundGit(state));
  `,
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`^head ${head}$`, "m"));
  assert.match(result.stdout, /^draft yes$/m);
  assert.match(result.stdout, /^gates gate:owner-review on #5$/m);
});

test("copied round fails at startup when a required runtime module is missing", (t) => {
  const { directory, skill } = copiedInstallation(t);
  rmSync(join(skill, "owner-gates.mjs"));
  const result = runCopiedCommand(
    directory,
    skill,
    "round",
    `
    throw new Error("The review command started after a runtime failure.");
  `,
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /ERR_MODULE_NOT_FOUND/);
  assert.match(result.stderr, /owner-gates\.mjs/);
  assert.doesNotMatch(result.stderr, /The review command started/);
  assert.equal(result.stdout, "");
});

test("copied workbench status reads local records in an unadopted repository", (t) => {
  const { directory, skill } = copiedInstallation(t, "orchestrate");
  const stages = join(directory, "stages.md");
  writeFileSync(
    stages,
    `# Rules

## Canonical stages

| Stage | Hand skill |
| ----- | ---------- |
| Grill | \`grilling\` |
`,
  );
  writeFileSync(
    join(directory, "index.md"),
    "# Workbench\n\nOrchestrator: local-thread\n\n## Active\n\n## Closed\n",
  );
  writeFileSync(
    join(directory, "inbox.md"),
    "# Inbox\n\n## Open\n\n## Answered\n",
  );
  const result = runNode(directory, [
    join(skill, "workbench.mjs"),
    "status",
    directory,
    "--stale-after",
    "60",
    "--stages",
    stages,
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Orchestrator: local-thread$/m);
  assert.match(result.stdout, /^My move$/m);
});

test("a standalone babysit release starts every command beside a partial adoption", (t) => {
  const { directory, skill } = copiedInstallation(t);
  copyCanonicalFiles(directory, ["vendor/postern/postern.mjs"]);
  assertCommandUsage(directory, skill);
});

function runWithShippedAdapter(directory, skill, command, args, state) {
  const script = pathToFileURL(join(skill, `${command}.mjs`));
  const bundle = new URL("../../../vendor/postern/postern.mjs", script);
  const fixture = new URL("./fixtures/postern-babysit.mjs", import.meta.url);
  return runNode(
    directory,
    [
      "--input-type=module",
      "-e",
      `import { main } from ${JSON.stringify(script.href)};
       import { connect } from ${JSON.stringify(bundle.href)};
       import { fixtureConnection } from ${JSON.stringify(fixture.href)};
       const code = await main(process.argv.slice(1), fixtureConnection(connect));
       if (typeof code === "number") process.exitCode = code;`,
      "--",
      ...args,
    ],
    { FAKE_GH_STATE: state },
  );
}

test("an older canonical set retains the runner owner handoff through the shipped adapter", (t) => {
  const { directory, skill } = copiedInstallation(t);
  copyCanonicalFiles(directory, runtimeModules);
  const validator = join(
    directory,
    "vendor/repo-canon/validate-issue-contract.mjs",
  );
  // Model a complete older adoption whose validator lacks the runner helper export.
  const currentValidator = readFileSync(validator, "utf8");
  assert.match(currentValidator, /export function readIssueContractAccounts/);
  writeFileSync(
    validator,
    currentValidator.replace(
      "export function readIssueContractAccounts",
      "function readIssueContractAccounts",
    ),
  );
  const head = "a".repeat(40);
  const state = join(directory, "state.json");
  writeFileSync(
    state,
    JSON.stringify({
      head,
      requiredChecks: { version: 1, checks: ["PR metadata", "Runner checks"] },
    }),
  );

  const wait = runWithShippedAdapter(directory, skill, "wait", ["12"], state);
  const merge = runWithShippedAdapter(
    directory,
    skill,
    "merge",
    ["12", head],
    state,
  );
  assert.equal(wait.status, 7, wait.stderr);
  assert.equal(merge.status, 3, merge.stderr);
  for (const result of [wait, merge]) {
    assert.match(result.stderr, /Owner handoff required/);
    assert.match(result.stderr, /accounts\.runner/);
  }
  assert.equal(JSON.parse(readFileSync(state, "utf8")).merge, undefined);
});

function assertPlatformErrorIdentity(directory, skill, bundle) {
  const platform = pathToFileURL(join(skill, "platform.mjs"));
  const result = runNode(directory, [
    "--input-type=module",
    "-e",
    `import assert from "node:assert/strict";
     import { connectionFor } from ${JSON.stringify(platform.href)};
     import { PlatformError } from ${JSON.stringify(pathToFileURL(bundle).href)};
     assert.throws(() => connectionFor("invalid repository selector"), PlatformError);`,
  ]);
  assert.equal(result.status, 0, result.stderr);
}

test("the standalone release uses its own shared Postern", (t) => {
  const { directory, checkout, skill } = copiedInstallation(t);
  assertPlatformErrorIdentity(
    directory,
    skill,
    join(checkout, "vendor/postern/postern.mjs"),
  );
});

test("standalone runtime commands start in clean LF and CRLF clones", (t) => {
  const { directory, checkout } = copiedInstallation(t);
  execFixtureGit(["-C", checkout, "init", "--quiet"], { timeout: 15000 });
  for (const name of ["triage", "orchestrate"]) {
    const path = `.agents/skills/${name}`;
    cpSync(new URL(path, root), join(checkout, path), { recursive: true });
  }
  const skills = Object.keys(skillRuntimeFiles);
  const paths = [...new Set(skills.flatMap(canonicalModules))];
  const [lf, crlf] = runtimeCheckouts(directory, checkout, paths);
  for (const clone of [lf, crlf]) {
    assertRuntimeUsage(directory, clone, [
      ...runtimeCommands,
      "orchestrate/workbench",
    ]);
    const sharedPostern = join(clone, "vendor/postern/postern.mjs");
    for (const path of [
      ".agents/skills/babysit",
      ".agents/skills/orchestrate/runtime/.agents/skills/babysit",
    ]) {
      assertPlatformErrorIdentity(directory, join(clone, path), sharedPostern);
    }
  }
  for (const skill of skills) {
    assert.equal(
      runtimeModuleDigests(lf, skill),
      runtimeModuleDigests(crlf, skill),
      skill,
    );
  }
});

for (const [problem, damage] of Object.entries({
  "a missing": (path) => rmSync(path),
  "an edited": (path) => writeFileSync(path, readFileSync(path, "utf8") + " "),
})) {
  test(`${problem} runtime file requires repair before commands can start`, (t) => {
    const { directory, checkout } = copiedInstallation(t, "triage");
    damage(join(checkout, "test/fixtures/issue-contract-v5.schema.json"));
    for (const command of ["babysit/merge", "triage/ready"]) {
      const result = runNode(directory, [
        join(checkout, ".agents/skills", `${command}.mjs`),
      ]);
      assert.equal(result.status, 1, result.stderr);
      assert.match(
        result.stderr,
        /Install the complete, matching Repo Canon runtime/,
      );
    }
  });
}

for (const [name, sources] of Object.entries(skillRuntimeFiles)) {
  test(`${name} runtime matches every canonical owner and retains all license notices`, () => {
    const directory = new URL(`.agents/skills/${name}/runtime/`, root);
    const files = readdirSync(directory, {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        join(entry.parentPath, entry.name).slice(
          fileURLToPath(directory).length,
        ),
      )
      .sort();
    assert.deepEqual(
      files,
      [...sources.map(runtimePath), moduleDigestsFile].sort(),
    );
    assert.equal(
      readFileSync(new URL(moduleDigestsFile, directory), "utf8"),
      runtimeModuleDigests(fileURLToPath(root), name),
    );
    assert.ok(
      !files.some((path) => path.endsWith("package.json")),
      "runtime must not introduce a discoverable Project manifest",
    );
    for (const path of sources) {
      assert.equal(
        readFileSync(new URL(runtimePath(path), directory), "utf8"),
        runtimeContents(fileURLToPath(root), path),
        path,
      );
    }
  });
}

test("an edited runtime copy still undergoes host name checking", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "babysit-runtime-scan-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  cpSync(new URL(".agents/skills/orchestrate/", root), directory, {
    recursive: true,
  });
  const path = join(directory, "runtime/vendor/postern/postern.mjs");
  writeFileSync(path, readFileSync(path, "utf8") + "\n// Use Codex\n");
  assert.ok(
    skillProblems(directory, "orchestrate").some((problem) =>
      problem.includes("Codex"),
    ),
  );
});

test("standalone request and wait retain trusted checks through the shipped adapter", (t) => {
  const { directory, skill } = copiedInstallation(t);
  const state = join(directory, "state.json");
  writeFileSync(
    state,
    JSON.stringify({
      head: "a".repeat(40),
      author: "owner",
      body: "",
      createdAt: "2026-10-11T05:00:00Z",
      pushedAt: "2026-10-11T05:00:00Z",
      reviewConfiguration: { policy: null, reviewer: null },
      checks: [
        {
          __typename: "StatusContext",
          context: "CI",
          state: "SUCCESS",
          targetUrl: "https://ci/1",
        },
      ],
    }),
  );
  for (const command of ["request", "wait"]) {
    const args =
      command === "wait"
        ? ["12", "--limit", "1", "--interval", "0.01"]
        : ["12"];
    const result = runWithShippedAdapter(
      directory,
      skill,
      command,
      args,
      state,
    );
    assert.equal(result.status, 0, result.stderr);
  }
});

test("standalone review readers reject Fixed prose and retain commit and former records", (t) => {
  const { directory, skill } = copiedInstallation(t);
  const reader = pathToFileURL(join(skill, "review-outcome.mjs"));
  const result = runNode(directory, [
    "--input-type=module",
    "-e",
    `
    import assert from "node:assert/strict";
    import { completeReview, holdingReview } from ${JSON.stringify(reader.href)};
    const head = "a".repeat(40);
    const record = (fix) => [
      "✅ **Round 2 holds: no open findings, 1 fixed.** Merging.",
      "**Standards** ✅ Pass · **Spec** ✅ Pass",
      "| Axis | Where | Finding | State |",
      "| --- | --- | --- | --- |",
      "| Spec | src/count.mjs:1 | Criterion: #5 criterion 2. Wrong count. | ✅ Fixed in " + fix + " |",
      "<sub>Generated by AI · round 2 · head " + head + "</sub>",
    ].join("\\n\\n").replace("|\\n\\n|", "|\\n|").replace("|\\n\\n|", "|\\n|");
    for (const [fix, valid] of [["the Delivery records", false], ["1a2b3c4", true], ["[1a2b3c4](/commit/1a2b3c4)", true], ["[the fix](https://github.com/acme/demo/commit/1a2b3c4)", true]]) {
      assert.equal(completeReview(record(fix), head), valid, fix);
      assert.equal(holdingReview(record(fix), head), valid, fix);
    }
    assert.equal(completeReview("Head: " + head + "\\nStandards: Pass\\nSpec: Pass\\nFixed: Nothing\\nFindings: None", head), true);
  `,
  ]);
  assert.equal(result.status, 0, result.stderr);
});
