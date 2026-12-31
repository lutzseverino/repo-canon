import "./helpers/temporary-directory.mjs";
import { declarations } from "../scripts/standards-declarations.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import {
  assessments as adoptionAssessments,
  files as adoptionFixture,
} from "../scripts/release/adoption-fixture.mjs";
import { fixtureAnswer } from "../scripts/release/adoption.mjs";
import { fileDeclarations } from "./helpers/documentation.mjs";
import { exactFiles } from "./helpers/installed-validator.mjs";
import { declaredOperations, invokeCheck } from "./helpers/operation.mjs";
import {
  scripts,
  fixture,
  previousDeclarations,
  developmentDocuments,
  evaluationRelease,
  publishedRelease,
  protocolProfiles,
  protocolManifest,
  verifyAdoption,
} from "./helpers/release-scripts.mjs";

const candidateDeclarations = previousDeclarations.filter(
  (declaration) => declaration.id !== "dropped",
);

function releasedSource(t) {
  const repository = fixture(t);
  repository.commit(
    {
      "declarations.json": previousDeclarations,
      "kept.md": "kept\n",
      "dropped.md": "dropped\n",
      "skill/SKILL.md": "skill\n",
      "guidance.md": "guidance\n",
      "rules.md": "rules\n",
      "check.mjs": "check\n",
      "lib/support.mjs": "support\n",
      "fix.mjs": "fix\n",
      "probe.mjs": "probe\n",
      "probe-lib/support.mjs": "probe support\n",
      "draft.mjs": "draft\n",
      "draft-lib/support.mjs": "draft support\n",
      "notes.md": "not an input\n",
    },
    "previous release",
  );
  repository.git(
    "tag",
    "--annotate",
    "v1.0.0",
    "--message",
    "Repo Canon v1.0.0",
  );
  return repository;
}

test("release:inputs lists the inputs, the dropped inputs, and the diff stat from the previous tag", (t) => {
  const repository = releasedSource(t);
  repository.commit(
    {
      "declarations.json": candidateDeclarations,
      "dropped.md": null,
      "lib/support.mjs": "changed support\n",
      "probe.mjs": "changed probe\n",
      "draft-lib/support.mjs": "changed draft support\n",
      "notes.md": "changed, but not an input\n",
    },
    "candidate",
  );

  const { status, output } = repository.run("inputs.mjs", ["v1.0.0"]);

  assert.equal(status, 0, output);
  for (const path of [
    "check.mjs",
    "draft-lib",
    "draft.mjs",
    "fix.mjs",
    "guidance.md",
    "kept.md",
    "lib",
    "probe-lib",
    "probe.mjs",
    "rules.md",
    "skill",
    "standards.yaml",
  ]) {
    assert.match(output, new RegExp(`^  ${path.replaceAll(".", "\\.")}$`, "m"));
  }
  assert.match(output, /no longer selects[^\n]*\n {2}dropped\.md$/m);
  assert.match(output, /^ lib\/support\.mjs\s+\| 2 \+-/m);
  assert.match(output, /probe\.mjs\s+\| 2 \+-/);
  assert.match(output, /draft-lib\/support\.mjs\s+\| 2 \+-/);
  assert.match(output, /dropped\.md\s+\| 1 -/);
  assert.doesNotMatch(output, /notes\.md/);
});

test("release:inputs reports an empty reviewed diff", (t) => {
  const repository = releasedSource(t);
  repository.commit(
    { "notes.md": "changed, but not an input\n" },
    "documentation only",
  );

  const { status, output } = repository.run("inputs.mjs", ["v1.0.0"]);

  assert.equal(status, 0, output);
  assert.match(output, /No source input changed since v1\.0\.0\./);
});

test("factory package changes are outside Repo Canon release inputs", (t) => {
  // The real manifest must not select the package as a file, skill, operation,
  // or retained resource. The release fixture then exercises the input command
  // with a tracked factory subtree and an independent version stream.
  const sourceRoot = resolve(scripts, "../..");
  const paths = Object.values(declarations(sourceRoot))
    .flat()
    .flatMap((entry) => [
      entry.exact,
      entry.source,
      entry.guidance,
      entry.rules,
      entry.discovery,
    ]);
  paths.push(
    ...declaredOperations(sourceRoot).flatMap(({ run }) => [
      run.script,
      ...(run.resources ?? []),
    ]),
  );
  assert.ok(
    !paths
      .filter(Boolean)
      .some((path) => path === "factory" || path.startsWith("factory/")),
  );
  const repository = releasedSource(t);
  repository.commit(
    {
      "factory/package.json": { name: "factory", version: "99.0.0" },
      "factory/src/main.ts": "export const factory = 'new runner';\n",
      "factory/README.md": "# Factory\n",
      "factory/docs/development/release.md": "# Factory releases\n",
    },
    "factory release only",
  );

  const { status, output } = repository.run("inputs.mjs", ["v1.0.0"]);

  assert.equal(status, 0, output);
  assert.match(output, /No source input changed since v1\.0\.0\./);
  assert.doesNotMatch(output, /factory\//);
});

test("release:inputs fails clearly for a missing tag or CLI", (t) => {
  const repository = releasedSource(t);

  const missingTag = repository.run("inputs.mjs", ["v0.9.0"]);
  assert.notEqual(missingTag.status, 0);
  assert.match(missingTag.output, /v0\.9\.0 is not a tag in this repository/);

  const missingCli = repository.run("inputs.mjs", ["v1.0.0"], {
    REPO_STANDARDS_PREFIX: "",
  });
  assert.notEqual(missingCli.status, 0);
  assert.match(missingCli.output, /Set REPO_STANDARDS_PREFIX/);

  const noArgument = repository.run("inputs.mjs", []);
  assert.notEqual(noArgument.status, 0);
  assert.match(
    noArgument.output,
    /Usage: pnpm run release:inputs <previous-tag>/,
  );

  const emptyArgument = repository.run("inputs.mjs", [""]);
  assert.notEqual(emptyArgument.status, 0);
  assert.match(
    emptyArgument.output,
    /Usage: pnpm run release:inputs <previous-tag>/,
  );
});

test("release:inputs fails with the CLI errors when a commit does not validate", (t) => {
  const repository = releasedSource(t);
  repository.commit({ "declarations.json": '"invalid"' }, "broken candidate");

  const { status, output } = repository.run("inputs.mjs", ["v1.0.0"]);

  assert.notEqual(status, 0);
  assert.match(output, /does not validate[^\n]*\n.*Stub rejected the source\./);
});

test("release:check-merge passes when only files outside the inputs changed", (t) => {
  const repository = releasedSource(t);
  const reviewedHead = repository.git("rev-parse", "HEAD");
  const mergeCommit = repository.commit(
    { "notes.md": "merged alongside\n" },
    "merge",
  );

  const { status, output } = repository.run("check-merge.mjs", [
    reviewedHead,
    mergeCommit,
  ]);

  assert.equal(status, 0, output);
  assert.match(output, /carries exactly the reviewed source inputs/);
});

test("release:check-merge fails and names the input that changed after review", (t) => {
  const repository = releasedSource(t);
  const reviewedHead = repository.git("rev-parse", "HEAD");
  const mergeCommit = repository.commit(
    { "skill/SKILL.md": "changed after review\n" },
    "merge",
  );

  const { status, output } = repository.run("check-merge.mjs", [
    reviewedHead,
    mergeCommit,
  ]);

  assert.notEqual(status, 0);
  assert.match(output, /does not carry exactly the reviewed source inputs/);
  assert.match(output, /skill\/SKILL\.md/);
});

test("release:check-merge refuses an unprepared Seams boundary", (t) => {
  const repository = releasedSource(t);
  const candidate = repository.commit(
    {
      "vendor/repo-canon/validate-issue-contract.mjs":
        "export const seamsReleaseTag = null;\n",
    },
    "unprepared Seams release",
  );
  const result = repository.run("check-merge.mjs", [candidate, candidate]);
  assert.equal(result.status, 1);
  assert.match(
    result.output,
    /Unresolved Seams release boundary.*release:prepare/,
  );
});

test("release:check-merge fails clearly for a commit that is not present", (t) => {
  const repository = releasedSource(t);
  const reviewedHead = repository.git("rev-parse", "HEAD");

  const { status, output } = repository.run("check-merge.mjs", [
    reviewedHead,
    "f".repeat(40),
  ]);

  assert.notEqual(status, 0);
  assert.match(
    output,
    /f{40} does not name a commit in this repository; fetch it first/,
  );
});

test("release:verify passes a published release that agrees with its commit", (t) => {
  const { run, releaseCommit, environment } = publishedRelease(t);

  const { status, output } = run(
    "verify.mjs",
    ["v1.0.0", releaseCommit],
    environment,
  );

  assert.equal(status, 0, output);
  assert.match(output, /pass: tag v1\.0\.0 peels to/);
  assert.match(
    output,
    /pass: GitHub release v1\.0\.0 is neither a draft nor a prerelease/,
  );
  for (const profile of ["standard", "factory", "workbench"])
    assert.match(
      output,
      new RegExp(
        `pass: CLI 7\\.0\\.0 inspected v1\\.0\\.0 in a disposable repository .* with the ${profile} profile`,
      ),
    );
  for (const profile of ["standard", "factory"])
    assert.match(
      output,
      new RegExp(
        `pass: CLI 7\\.0\\.0 adopted v1\\.0\\.0 with the ${profile} profile into a fixture repository ` +
          "through adopt with an answers file; status reports the run ready to commit, with remote setup " +
          "github-repository-configuration/canonical-labels and " +
          "github-repository-configuration/pull-request-integration deferred\\.",
      ),
    );
  assert.match(
    output,
    /pass: CLI 7\.0\.0 adopted v1\.0\.0 with the workbench profile into a fixture repository through adopt with an answers file; status reports the run ready to commit, with no remote setup, rules or \.github file\./,
  );
  assert.match(
    output,
    /pass: the public copy at the release commit names no Repo Canon version and its README no CLI version, and every CLI version the adoption guide and the development and authoring documents name is the required minimum 7\.0\.0\./,
  );
  assert.doesNotMatch(
    output,
    /update/,
    "the update from the previous release runs before publication",
  );
});

test("release:verify uses released requirements and documents when the tooling checkout is newer", (t) => {
  const repository = publishedRelease(t);
  const toolingCommit = repository.commit(
    {
      "standards.yaml":
        'format: repo-standards/v2\nrequires:\n  repo-standards: ">=10.0.0"\n',
      "README.md": "Repo Canon v9.0.0 with CLI 99.0.0.\n",
      "docs/usage/adopt-repo-canon.md": "CLI v99.0.0.\n",
      ...developmentDocuments("99.0.0"),
    },
    "newer tooling checkout",
  );
  assert.notEqual(toolingCommit, repository.releaseCommit);
  const { status, output } = repository.run(
    "verify.mjs",
    ["v1.0.0", repository.releaseCommit],
    repository.environment,
  );
  assert.equal(status, 0, output);
  assert.match(output, /required minimum 7\.0\.0/);
  assert.match(
    output,
    new RegExp(`v1\\.0\\.0 verified at ${repository.releaseCommit}`),
  );
});

for (const [name, fields] of [
  ["empty source declarations", { sourceResolved: { declarations: [] } }],
  ["missing source declarations", { sourceResolved: {} }],
  ["null source report", { sourceResolved: null }],
  [
    "malformed source declarations",
    { sourceResolved: { declarations: "bad" } },
  ],
  ["empty effective declarations", { resolved: { declarations: [] } }],
  ["missing effective declarations", { resolved: {} }],
  ["missing effective report", { resolved: null }],
  ["malformed effective declarations", { resolved: { declarations: "bad" } }],
]) {
  test(`release:verify rejects ${name} in the applicable inspection field`, (t) => {
    const { run, releaseCommit, environment } = publishedRelease(t);
    const { status, output } = run("verify.mjs", ["v1.0.0", releaseCommit], {
      ...environment,
      STUB_INSPECTION_FIELDS: JSON.stringify(fields),
    });
    assert.notEqual(status, 0, output);
    assert.match(
      output,
      /fail: the inspection did not resolve the workbench profile/,
    );
  });
}

/** @type {Array<[string, Record<string, string>, RegExp]>} */
const wrongInspectionSelections = [
  [
    "profile",
    { STUB_INSPECTION_PROFILE: "wrong" },
    /did not resolve the workbench profile/,
  ],
  [
    "version",
    { STUB_INSPECTION_VERSION: "v9.0.0" },
    /selected v9\.0\.0, not v1\.0\.0/,
  ],
  [
    "commit",
    { STUB_RESOLVED_COMMIT: "e".repeat(40) },
    /resolved commit e{40}, not the release commit/,
  ],
  [
    "CLI",
    { STUB_CLI_VERSION: "7.1.0" },
    /used CLI 7\.1\.0, not the required minimum 7\.0\.0/,
  ],
];

for (const [name, overrides, failure] of wrongInspectionSelections) {
  test(`release:verify rejects the wrong ${name} in a no-discovery inspection`, (t) => {
    const { run, releaseCommit, environment } = publishedRelease(t);
    const { status, output } = run("verify.mjs", ["v1.0.0", releaseCommit], {
      ...environment,
      ...overrides,
    });
    assert.notEqual(status, 0, output);
    assert.match(output, failure);
    assert.doesNotMatch(output, /pass: .* inspected .* workbench profile/);
  });
}

test("release:verify adopts the release with the verified version, the drafted scope, and deferred remote setup", (t) => {
  const { status, output, calls } = verifyAdoption(t, "complete");

  assert.equal(status, 0, output);
  const started = calls.filter(
    (answers) =>
      answers.inspection === "sha256:complete" && answers.version === "v1.0.0",
  );
  assert.equal(started.length, 3, "one start per profile");
  for (const answers of started.filter(
    ({ profile }) => profile !== "workbench",
  )) {
    assert.equal(answers.version, "v1.0.0");
    assert.equal(answers["remote-setup"], "defer");
    assert.equal(
      answers["scope:documentation"].coverage,
      "Drafted from the repository tree.",
    );
  }
  assert.deepEqual(
    started.map((answers) => answers.profile),
    ["standard", "factory", "workbench"],
  );
  assert.deepEqual(
    Object.keys(started[2]).sort(),
    ["inspection", "profile", "version"],
    "the workbench adoption answers no scope, remote setup or assessment",
  );
  const factory = started.find((answers) => answers.profile === "factory");
  assert.deepEqual(factory["scope:factory-workflow"].candidates, []);
  assert.deepEqual(factory["scope:factory-workflow"].unresolved, []);
  assert.ok(calls.some((answers) => answers["assessment:factory-workflow"]));
  assert.ok(!started[0]["scope:factory-workflow"]);
  assert.ok(
    calls.some((answers) => answers["assessment:factory-sandbox-image"]),
    "the factory adoption assesses the toolchain image",
  );
});

for (const [cliVersion, statusVersion, accounts] of [
  ["12.0.0", "v10", undefined],
  ["13.0.0", "v11", null],
]) {
  test(`CLI ${cliVersion}: release:verify completes fresh adoption for every profile`, (t) => {
    const { status, output, calls } = verifyAdoption(
      t,
      "complete",
      { STUB_CLI_VERSION: cliVersion },
      protocolProfiles,
      {
        documents: {
          ...developmentDocuments(cliVersion),
          "docs/usage/adopt-repo-canon.md": `See the CLI's [adoption guide](https://github.com/lutzseverino/repo-standards/blob/v${cliVersion}/docs/usage/guides/adopt.md).\n`,
          "standards.yaml": protocolManifest([], cliVersion),
        },
      },
    );

    assert.equal(status, 0, output);
    const submissions = calls.filter(
      (answers) => !answers.status && Object.keys(answers).length > 0,
    );
    const started = submissions.filter(
      (answers) => answers.inspection === "sha256:complete",
    );
    assert.deepEqual(
      started.map(({ profile }) => profile),
      protocolProfiles,
    );
    for (const answers of submissions) assert.equal(answers.accounts, accounts);
    assert.deepEqual(
      calls.flatMap(({ status }) =>
        status
          ? [[status.selection.profile, status.format, status.readyToCommit]]
          : [],
      ),
      protocolProfiles.map((profile) => [
        profile,
        `repo-standards/status/${statusVersion}`,
        true,
      ]),
    );
  });
}

test("release:verify rejects an unknown adoption question", (t) => {
  const { status, output } = verifyAdoption(t, "unknown-question");

  assert.equal(status, 1, output);
  assert.match(output, /adopt asks an unexpected question surprise\./);
});

test("release:verify fails an adoption that an inspection blocker stops", (t) => {
  const { status, output } = verifyAdoption(t, "blocked");

  assert.notEqual(status, 0);
  for (const profile of ["standard", "factory", "workbench"])
    assert.match(
      output,
      new RegExp(
        `fail: the ${profile} adoption of v1\\.0\\.0 failed: the adoption is blocked: The project has uncommitted changes\\.`,
      ),
    );
});

test("release:verify fails, without starting, an adoption that would apply remote setup", (t) => {
  const { status, output, calls } = verifyAdoption(t, "undeferred");

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: the standard adoption of v1\.0\.0 failed: the inspection offers no deferral of remote setup github-repository-configuration\/pull-request-integration; starting would apply it\./,
  );
  // The workbench profile has no remote setup and no file to replace.
  assert.ok(
    calls
      .filter(({ profile }) => profile !== "workbench")
      .every((answers) => answers.inspection !== "sha256:complete"),
  );
});

test("release:verify rejects a missing evaluation deferral before starting either project profile", (t) => {
  const { status, output, calls } = verifyAdoption(
    t,
    "complete",
    { FAKE_EVALUATION: "missing-question" },
    undefined,
    evaluationRelease,
  );

  assert.notEqual(status, 0, output);
  for (const profile of ["standard", "factory"]) {
    assert.match(
      output,
      new RegExp(
        `the ${profile} adoption of v1\\.0\\.0 failed: the inspection offers no deferral of remote setup github-repository-configuration/issue-contract-evaluation`,
      ),
    );
    assert.ok(
      !calls.some(
        (entry) =>
          entry.profile === profile && entry.inspection === "sha256:complete",
      ),
    );
  }
});

test("release:verify rejects any deferred status for Workbench", (t) => {
  const { status, output } = verifyAdoption(t, "workbench-deferred");

  assert.notEqual(status, 0, output);
  assert.match(
    output,
    /the workbench adoption .* status lists remote setup .* but the workbench profile has none/,
  );
});

test("release:verify fails an adoption that asks to confirm a confirmation-required change", (t) => {
  const { status, output, calls } = verifyAdoption(t, "confirmation");

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: the standard adoption of v1\.0\.0 failed: the run asks to confirm a confirmation-required change \(confirmation\): The run replaces README\.md, discarding its edits\./,
  );
  assert.ok(calls.every((answers) => !answers.confirmation));
  // The workbench profile has no remote setup and no file to replace.
  assert.ok(
    calls
      .filter(({ profile }) => profile !== "workbench")
      .every((answers) => answers.inspection !== "sha256:complete"),
  );
});

test("release:verify fails an adoption whose checks fail after the assessment", (t) => {
  const { status, output } = verifyAdoption(t, "failed-checks");

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: the standard adoption of v1\.0\.0 failed: the run's checks failed: repository-readme\/repository-readme-structure: Make the Repository README description after its title one sentence\./,
  );
});

test("release:verify fails a draft or prerelease", (t) => {
  const { run, releaseCommit, environment } = publishedRelease(t);

  const { status, output } = run("verify.mjs", ["v1.0.0", releaseCommit], {
    ...environment,
    STUB_RELEASE: JSON.stringify({ isDraft: true, isPrerelease: true }),
  });

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: GitHub release v1\.0\.0 is a draft and a prerelease/,
  );
});

test("release:verify fails when the tag does not peel to the release commit", (t) => {
  const { run, commit, environment } = publishedRelease(t);
  const later = commit({ "notes.md": "later\n" }, "later");

  const { status, output } = run("verify.mjs", ["v1.0.0", later], {
    ...environment,
    STUB_RESOLVED_COMMIT: later,
  });

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: tag v1\.0\.0 on origin peels to [0-9a-f]{40}, not the release commit/,
  );
});

test("release:verify fails a lightweight tag", (t) => {
  const { run, releaseCommit, environment } = publishedRelease(t);

  const { status, output } = run(
    "verify.mjs",
    ["v1.0.2", releaseCommit],
    environment,
  );

  assert.notEqual(status, 0);
  assert.match(output, /fail: tag v1\.0\.2 on origin is not an annotated tag/);
});

test("release:verify fails when the public copy names a Repo Canon or CLI version", (t) => {
  const { run, releaseCommit, environment } = publishedRelease(t, {
    "README.md":
      "Select the [`v1.0.0` release](https://github.com/lutzseverino/repo-canon/releases/tag/v1.0.0) with CLI 7.0.0.\n",
    "docs/usage/adopt-repo-canon.md":
      "This guide selects `v1.0.0` with public CLI 7.0.0.\n",
  });

  const { status, output } = run(
    "verify.mjs",
    ["v1.0.0", releaseCommit],
    environment,
  );

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: README\.md:1 names Repo Canon v1\.0\.0; the public copy names no Repo Canon version\./,
  );
  assert.match(
    output,
    /fail: README\.md:1 names CLI 7\.0\.0; the Repository README names no CLI version\./,
  );
  assert.match(
    output,
    /fail: docs\/usage\/adopt-repo-canon\.md:1 names Repo Canon v1\.0\.0; the public copy names no Repo Canon version\./,
  );
});

test("release:verify fails when the adoption guide names another CLI version", (t) => {
  const { run, releaseCommit, environment } = publishedRelease(t, {
    "docs/usage/adopt-repo-canon.md":
      "See the CLI's [adoption guide](https://github.com/lutzseverino/repo-standards/blob/v7.1.0/docs/usage/adoption.md).\n",
  });

  const { status, output } = run(
    "verify.mjs",
    ["v1.0.0", releaseCommit],
    environment,
  );

  assert.notEqual(status, 0);
  assert.match(
    output,
    /fail: docs\/usage\/adopt-repo-canon\.md:1 names CLI 7\.1\.0, not the standards\.yaml floor 7\.0\.0\./,
  );
});

test("release:verify fails when a development or authoring document names another CLI version", (t) => {
  const { "docs/development/source-profile.md": sourceProfile } =
    developmentDocuments("7.1.0");
  const { run, releaseCommit, environment } = publishedRelease(t, {
    "docs/development/source-profile.md": sourceProfile,
  });

  const { status, output } = run(
    "verify.mjs",
    ["v1.0.0", releaseCommit],
    environment,
  );

  assert.notEqual(status, 0);
  assert.match(output, /pass: CLI 7\.0\.0 inspected v1\.0\.0/);
  assert.match(
    output,
    /fail: docs\/development\/source-profile\.md:1 names CLI 7\.1\.0, not the standards\.yaml floor 7\.0\.0\./,
  );
});

test("release:verify fails an inspection that does not resolve the release commit or uses another CLI", (t) => {
  const { run, releaseCommit, environment } = publishedRelease(t);

  const { status, output } = run("verify.mjs", ["v1.0.0", releaseCommit], {
    ...environment,
    STUB_RESOLVED_COMMIT: "e".repeat(40),
    STUB_CLI_VERSION: "7.1.0",
  });

  assert.notEqual(status, 0);
  assert.match(output, /fail: .*resolved commit e{40}, not the release commit/);
  assert.match(
    output,
    /fail: .*used CLI 7\.1\.0, not the required minimum 7\.0\.0/,
  );
});

// Every declaration with adoption guidance is assessed during adoption, in
// one profile or both, so the fixture answers each of them.
test("the adoption fixture assesses every declaration with adoption guidance", () => {
  const assessed = [
    ...new Set(
      Object.values(declarations(resolve(scripts, "../..")))
        .flat()
        .filter(({ guidance }) => guidance)
        .map(({ id }) => id),
    ),
  ];
  assert.ok(assessed.includes("project-agent-guidance"));
  assert.deepEqual(Object.keys(adoptionAssessments).sort(), assessed.sort());
});

test("the adoption fixture still answers an earlier release's declarations", () => {
  for (const name of ["comments", "planning"]) {
    const answer = (kind) =>
      fixtureAnswer({ id: `${kind}:${name}` }, {}, "v0.36.0", "standard");
    assert.deepEqual(answer("scope").candidates, [], name);
    assert.equal(answer("assessment").status, "satisfied", name);
  }
});

// The real adoption runs only after publication, so the fixture is checked
// here against the shipped drafter and checks: the documentation draft of each
// profile has no open questions, and once the exact files are installed, every
// contextual check passes with the drafted and the fixture's empty scopes.
test("the adoption fixture passes the shipped contextual checks with its drafted scope", (t) => {
  const sourceRoot = resolve(scripts, "../..");
  const project = mkdtempSync(join(tmpdir(), "repo-canon-adoption-fixture-"));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(adoptionFixture)) {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    writeFileSync(join(project, path), content);
  }

  const drafts = ["standard", "factory"].map((profile) => {
    const child = spawnSync(
      process.execPath,
      [join(sourceRoot, "discovery/draft-documentation-scope.mjs")],
      {
        cwd: project,
        encoding: "utf8",
        input: JSON.stringify({
          format: "repo-standards/discovery/v1",
          declaration: "documentation",
          projectRoot: project,
          standards: {
            repository: "https://github.com/lutzseverino/repo-canon",
            version: "v0.0.0-test",
            commit: "0".repeat(40),
          },
          profile,
        }),
      },
    );
    assert.equal(child.status, 0, child.stderr);
    const [entry] = JSON.parse(child.stdout).declarations;
    assert.deepEqual(entry.unresolved, [], profile);
    return entry.candidates
      .filter((candidate) => candidate.decision === "include")
      .map((candidate) => candidate.path)
      .sort();
  });
  assert.deepEqual(drafts[0], drafts[1]);
  assert.deepEqual(drafts[0], ["docs/README.md", "docs/development/README.md"]);
  // Every stack drafts no scope in the release fixture.
  for (const kind of ["node", "astro", "vite"]) {
    const stack = spawnSync(
      process.execPath,
      [join(sourceRoot, `discovery/draft-typescript-${kind}-stack-scope.mjs`)],
      {
        cwd: project,
        encoding: "utf8",
        input: JSON.stringify({
          format: "repo-standards/discovery/v1",
          declaration: `typescript-${kind}-stack`,
          projectRoot: project,
        }),
      },
    );
    assert.equal(stack.status, 0, stack.stderr);
    const [stackEntry] = JSON.parse(stack.stdout).declarations;
    assert.equal(stackEntry.noScope, true);
    assert.deepEqual(stackEntry.candidates, []);
    assert.deepEqual(stackEntry.unresolved, []);
  }

  for (const [target, source] of exactFiles()) {
    mkdirSync(dirname(join(project, target)), { recursive: true });
    cpSync(join(sourceRoot, source), join(project, target), {
      recursive: true,
    });
  }
  for (const [
    script,
    declaration,
    id,
    paths,
    declarations,
  ] of /** @type {[string, string, string, string[], object[]][]} */ ([
    [
      "check-documentation.mjs",
      "documentation",
      "documentation-navigation",
      drafts[0],
      fileDeclarations(),
    ],
    [
      "check-repository-readme.mjs",
      "repository-readme",
      "repository-readme-structure",
      ["README.md"],
      [],
    ],
    [
      "check-project-readmes.mjs",
      "project-readmes",
      "project-readme-structure",
      [],
      [],
    ],
    [
      "check-pull-request-reviewer.mjs",
      "github-repository-configuration",
      "pull-request-reviewer",
      [],
      [],
    ],
  ])) {
    const outcome = invokeCheck(
      join(sourceRoot, "operations", script),
      project,
      {
        operation: { declaration, phase: "checks", id },
        declarations,
        allowedTargets: { paths, directories: [] },
      },
    );
    assert.equal(outcome.status, 0, outcome.stderr);
    assert.equal(
      outcome.result.status,
      "passed",
      `${script}: ${outcome.result.message}`,
    );
  }
});
