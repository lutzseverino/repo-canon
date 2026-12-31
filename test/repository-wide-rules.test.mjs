import "./helpers/temporary-directory.mjs";
import { execFixtureGit } from "../scripts/support/fixture-git.mjs";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { files } from "../scripts/release/adoption-fixture.mjs";
import {
  adoptions,
  countedFiles,
  root,
  suites,
  validation,
  workedBlock,
} from "./helpers/repository-wide-rules.mjs";

// Repository-owned and retained paths that no Repo Canon entry may mark.
const unvendored = [
  "wordtally.mjs",
  "scripts/own.mjs",
  "operations/own.mjs",
  ".agents/skills/own/run.mjs",
  ".repo-standards/inputs/source/operations/check.mjs",
];

for (const [name, attributes] of [
  [
    "the guidance's worked block",
    workedBlock(readFileSync(join(root, "guidance/git-attributes.md"), "utf8")),
  ],
  ["the release fixture's attributes", files[".gitattributes"]],
])
  test(`${name} vendors every counted file the standard and factory profiles install and nothing repository-owned`, (t) => {
    const project = mkdtempSync(join(tmpdir(), "repo-canon-attributes-"));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    writeFileSync(join(project, ".gitattributes"), attributes);
    execFixtureGit(["init", "--quiet", project]);
    const installed = [
      ...new Set(["standard", "factory"].flatMap(countedFiles)),
    ];
    for (const path of [
      ".agents/skills/orchestrate/workbench.mjs",
      ".agents/skills/review/ownership-facts.mjs",
      ".agents/skills/babysit/round.mjs",
      "operations/lib/factory-labels.mjs",
    ])
      assert.ok(installed.includes(path), `both profiles install ${path}`);
    const check = (paths) =>
      execFixtureGit(
        ["-C", project, "check-attr", "linguist-vendored", "--", ...paths],
        { encoding: "utf8" },
      )
        .trim()
        .split("\n");
    assert.deepEqual(
      check(installed),
      installed.map((path) => `${path}: linguist-vendored: set`),
    );
    assert.deepEqual(
      check(unvendored),
      unvendored.map((path) => `${path}: linguist-vendored: unspecified`),
    );
    const entries =
      /# BEGIN Repo Canon linguist-vendored\n([\s\S]*?)# END Repo Canon linguist-vendored\n/
        .exec(attributes)[1]
        .trim()
        .split("\n")
        .map((line) => line.split(" ")[0]);
    // Each entry names an installed counted file or its installed skill's own
    // directory, never `.repo-standards/` or a shared parent.
    const owned = new Set(
      installed.map((path) =>
        path.replace(/^(\.agents\/skills\/[^/]+\/).*/, "$1**"),
      ),
    );
    for (const pattern of entries) assert.ok(owned.has(pattern), pattern);
  });

test("the published CLI validates the source and resolves the required operations and Node prerequisites", () => {
  assert.equal(validation.valid, true);
  // The workbench profile has its own test; these two select every default.
  for (const name of ["standard", "factory"]) {
    const profile = validation.profiles[name];
    const attributes = profile.declarations.find(
      (declaration) => declaration.id === "git-attributes",
    );
    assert.ok(attributes, "both profiles select git-attributes");
    assert.equal(attributes.kind, "file");
    assert.equal(attributes.target, ".gitattributes");
    assert.equal(attributes.rules, "rules/git-attributes.md");
    assert.equal(attributes.guidance, "guidance/git-attributes.md");
    assert.equal(attributes.exact, undefined);
    assert.deepEqual(attributes.checks, []);
    assert.deepEqual(attributes.fixes, []);
    const github = profile.declarations.find(
      (declaration) => declaration.id === "github-repository-configuration",
    );
    assert.deepEqual(
      github.checks.map(({ id }) => id),
      ["required-checks", "pull-request-reviewer", "factory-review-policy"],
      `${name} validates required check names and both optional review configurations`,
    );
    assert.deepEqual(
      github.fixes.map(({ id }) => id),
      [
        "canonical-labels",
        "pull-request-integration",
        "issue-contract-evaluation",
      ],
      `${name} includes issue contract evaluation in remote setup`,
    );
  }
  // Every authored Node prerequisite must retain the same stable-major union,
  // including discovery and the nested remote-setup probes.
  const prerequisites = new Map();
  for (const profile of Object.values(validation.profiles))
    for (const declaration of profile.declarations) {
      const fixes = declaration.fixes ?? [];
      for (const operation of [
        ...(declaration.checks ?? []),
        ...fixes,
        ...fixes.map((fix) => fix["remote-setup"]?.probe),
        declaration["discovery-script"],
      ].filter(Boolean))
        if (operation.run.executable === "node")
          prerequisites.set(
            operation.run.script,
            operation.prerequisite.version,
          );
    }
  assert.equal(prerequisites.size, 20);
  for (const [script, range] of prerequisites)
    assert.equal(range, ">=24.0.0 <25.0.0 || >=26.0.0 <27.0.0", script);
});

test("every repository-wide adoption runs in exactly one suite file", () => {
  assert.deepEqual(
    Object.values(suites).flat().sort(),
    adoptions.map(([label]) => label).sort(),
  );
  for (const suite of Object.keys(suites)) {
    const file = join(root, `test/repository-wide-${suite}.test.mjs`);
    assert.ok(existsSync(file), file);
    assert.ok(readFileSync(file, "utf8").includes(`testAdoptions("${suite}")`));
  }
});
