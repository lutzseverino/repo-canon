import { parseStandards } from "../scripts/standards-declarations.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  adoptionGuidePath as adoptionGuide,
  authoringNotesPath as authoringNotes,
  ciWorkflowPath as ciWorkflow,
  developmentGuidePath as developmentGuide,
  readmePath as readme,
  sourceProfilePath as sourceProfile,
  standardsPath as standards,
  versionDisagreements,
} from "../scripts/release/named-versions.mjs";

// The documents that name versions, read from the working tree only: this test
// needs no network access and no tags.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// The documents and toolchain image that name the validation or install CLI.
const validationInputs = [
  developmentGuide,
  sourceProfile,
  authoringNotes,
  ".scriptorium/Dockerfile",
];

// A sentence naming versions that are not the CLI: other tools, the Node.js
// version constraint, and a stable baseline.
const otherVersionsSentence =
  "Use Git 99.0.0, GitHub CLI 99.0.0, Marked 99.0.0, parse5 99.0.0, and `node --version` constrained to `>=99.0.0 <100.0.0 || >=102.0.0 <103.0.0` since the stable `99.0.0` baseline.";

function workingTree() {
  const files = new Map();
  for (const path of [
    readme,
    adoptionGuide,
    ciWorkflow,
    standards,
    ...validationInputs,
  ]) {
    files.set(path, readFileSync(join(root, path), "utf8"));
  }
  return files;
}

function reader(files) {
  return (path) => files.get(path);
}

// Each variant changes exactly one occurrence of a literal version string. An
// occurrence inside a longer version, such as `4.0.0` in `24.0.0`, is not one.
function oneOccurrenceChanged(text, literal, replacement) {
  const variants = [];
  for (
    let index = text.indexOf(literal);
    index !== -1;
    index = text.indexOf(literal, index + 1)
  ) {
    const end = index + literal.length;
    const bounded =
      /(?:^|[^\w.])v?$/.test(text.slice(0, index)) &&
      !/^\.?\d/.test(text.slice(end));
    if (!bounded) continue;
    variants.push(text.slice(0, index) + replacement + text.slice(end));
  }
  return variants;
}

// The CLI floor, read independently of the checker.
function cliFloor(files) {
  return parseStandards(files.get(standards)).requires["repo-standards"].slice(
    2,
  );
}

test("the named Repo Canon and CLI versions agree on main", () => {
  assert.deepEqual(versionDisagreements(reader(workingTree())), []);
});

test("factory release and tool versions stay outside Repo Canon version agreement", () => {
  const files = workingTree();
  files.set("factory/package.json", '{"version":"99.0.0"}');
  files.set(
    "factory/docs/development/README.md",
    "Factory v99.0.0 uses Sandcastle 98.0.0 and TypeScript 97.0.0.",
  );
  const read = (path) => {
    assert.ok(
      !path.startsWith("factory/"),
      `unexpected factory input: ${path}`,
    );
    return files.get(path);
  };
  assert.deepEqual(versionDisagreements(read), []);
});

test("changing any one named CLI version in the adoption guide or CI fails the agreement", () => {
  const files = workingTree();
  const floor = cliFloor(files);
  for (const path of [adoptionGuide, ciWorkflow]) {
    const variants = oneOccurrenceChanged(files.get(path), floor, "99.0.0");
    assert.ok(variants.length > 0, `${path} names CLI ${floor}`);
    for (const variant of variants) {
      const changed = new Map(files).set(path, variant);
      assert.notDeepEqual(
        versionDisagreements(reader(changed)),
        [],
        `${path} with one ${floor} changed`,
      );
    }
  }
});

test("the public copy names no Repo Canon version", () => {
  const files = workingTree();
  for (const path of [readme, adoptionGuide]) {
    const changed = new Map(files).set(
      path,
      `${files.get(path)}\nSelect the [\`v99.0.0\` release](https://github.com/lutzseverino/repo-canon/releases/tag/v99.0.0).\n`,
    );
    const problems = versionDisagreements(reader(changed));
    assert.ok(
      problems.some(
        (problem) =>
          problem.startsWith(`${path}:`) &&
          problem.includes("names Repo Canon v99.0.0"),
      ),
      `${path}: ${problems.join("\n")}`,
    );
  }
});

test("the Repository README names no CLI version, even the floor", () => {
  const files = workingTree();
  const floor = cliFloor(files);
  for (const mention of [
    `Use Repository Standards CLI ${floor} or newer.`,
    `Run \`npx @lutzseverino/repo-standards@${floor} adopt\`.`,
  ]) {
    const changed = new Map(files).set(
      readme,
      `${files.get(readme)}\n${mention}\n`,
    );
    assert.match(
      versionDisagreements(reader(changed)).join("\n"),
      new RegExp(
        `README\\.md:\\d+ names CLI ${floor.replaceAll(".", "\\.")}; the Repository README names no CLI version`,
      ),
      mention,
    );
  }
});

test("changing any one CLI version in the validation inputs fails the agreement", () => {
  const files = workingTree();
  const floor = cliFloor(files);
  for (const path of validationInputs) {
    const variants = oneOccurrenceChanged(files.get(path), floor, "99.0.0");
    assert.ok(variants.length > 0, `${path} names CLI ${floor}`);
    for (const variant of variants) {
      const changed = new Map(files).set(path, variant);
      assert.notDeepEqual(
        versionDisagreements(reader(changed)),
        [],
        `${path} with one ${floor} changed`,
      );
    }
  }
});

test("the toolchain image must name a pinned CLI version", () => {
  const files = workingTree();
  const path = ".scriptorium/Dockerfile";
  for (const content of [
    "FROM node:24-bookworm\n",
    "FROM node:24-bookworm\nRUN npm install --global @lutzseverino/repo-standards\n",
    "FROM node:24-bookworm\nRUN npm install --global @lutzseverino/repo-standards@latest\n",
  ]) {
    const changed = new Map(files).set(path, content);
    assert.ok(
      versionDisagreements(reader(changed)).includes(
        ".scriptorium/Dockerfile names no CLI version.",
      ),
      content,
    );
  }
});

test("versions of other tools and the stable baseline in the validation inputs keep the agreement", () => {
  const files = workingTree();
  for (const path of validationInputs) {
    const changed = new Map(files).set(
      path,
      `${files.get(path)}\n${otherVersionsSentence}\n`,
    );
    assert.deepEqual(versionDisagreements(reader(changed)), [], path);
  }
});

test("a version of a tool the agreement does not name fails as a CLI version", () => {
  const files = workingTree();
  for (const path of validationInputs) {
    const changed = new Map(files).set(
      path,
      `${files.get(path)}\nUse Docker 99.0.0 or newer.\n`,
    );
    const problems = versionDisagreements(reader(changed));
    assert.ok(
      problems.some(
        (problem) =>
          problem.startsWith(`${path}:`) &&
          problem.includes("names CLI 99.0.0"),
      ),
      `${path}: ${problems.join("\n")}`,
    );
  }
});

test("raising the requires floor alone fails the agreement", () => {
  const files = workingTree();
  const changed = new Map(files).set(
    standards,
    files.get(standards).replace(/>=\d+\.\d+\.\d+/, ">=99.0.0"),
  );
  assert.notDeepEqual(versionDisagreements(reader(changed)), []);
});

test("a requirement without an open-ended minimum fails the agreement", () => {
  const files = workingTree();
  const changed = new Map(files).set(
    standards,
    files.get(standards).replace(/">=(\d+\.\d+\.\d+)"/, '"$1"'),
  );
  assert.match(
    versionDisagreements(reader(changed)).join("\n"),
    /open-ended minimum/,
  );
});

test("the floor is read from any line of the requires block", () => {
  const files = workingTree();
  const changed = new Map(files).set(
    standards,
    files
      .get(standards)
      .replace(/^requires:\n/m, 'requires:\n  another-tool: ">=9.9.9"\n'),
  );
  assert.deepEqual(versionDisagreements(reader(changed)), []);
});

test("other tools named with versions are not taken for the CLI", () => {
  const files = workingTree();
  const guide = `${files.get(adoptionGuide)}\nUse Git 2.99.0 or newer, GitHub CLI 2.99.0 or newer, and Postern 1.2.0.\n`;
  assert.deepEqual(
    versionDisagreements(reader(new Map(files).set(adoptionGuide, guide))),
    [],
  );
});

test("the adoption guide must name a CLI version", () => {
  const files = workingTree();
  const floor = cliFloor(files);
  const changed = new Map(files).set(
    adoptionGuide,
    files
      .get(adoptionGuide)
      .replaceAll(`v${floor}`, "main")
      .replaceAll(floor, "the current version"),
  );
  assert.ok(
    versionDisagreements(reader(changed)).includes(
      `${adoptionGuide} names no CLI version.`,
    ),
  );
});
