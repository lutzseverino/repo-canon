import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assessments as adoptionAssessments,
  files as adoptionFixture,
} from "../scripts/release/adoption-fixture.mjs";
import { fixtureAnswer } from "../scripts/release/adoption.mjs";
import { declarations } from "../scripts/standards-declarations.mjs";
import { fileDeclarations } from "./helpers/documentation.mjs";
import { exactFiles } from "./helpers/installed-validator.mjs";
import { invokeCheck } from "./helpers/operation.mjs";

const sourceRoot = fileURLToPath(new URL("..", import.meta.url));

// Every declaration with adoption guidance is assessed during adoption, in
// one profile or both, so the fixture answers each of them.
test("the adoption fixture assesses every declaration with adoption guidance", () => {
  const assessed = [
    ...new Set(
      Object.values(declarations(sourceRoot))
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

// The real adoption runs only once a tag is pushed, so the fixture is checked
// here against the shipped drafter and checks: the documentation draft of each
// profile has no open questions, and once the exact files are installed, every
// contextual check passes with the drafted and the fixture's empty scopes.
test("the adoption fixture passes the shipped contextual checks with its drafted scope", (t) => {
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
