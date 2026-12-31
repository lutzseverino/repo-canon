import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { deal, slowFiles, testNames } from "../scripts/test-part.mjs";

const script = fileURLToPath(
  new URL("../scripts/test-part.mjs", import.meta.url),
);

test("every test file runs in exactly one part", () => {
  const names = testNames();
  assert.ok(names.includes("test-part"));
  for (const parts of [1, 2, 5, 7])
    assert.deepEqual(deal(names, parts).flat().sort(), names.toSorted());
});

test("a file without a known duration is dealt to a part", () => {
  assert.deepEqual(deal(["babysit-land", "new", "newer"], 2), [
    ["babysit-land"],
    ["new", "newer"],
  ]);
});

test("every known slow file exists", () => {
  const names = testNames();
  assert.deepEqual(
    Object.keys(slowFiles).filter((name) => !names.includes(name)),
    [],
  );
});

test("CI runs every part it splits the tests into", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const parts = /^ +part: \[(.*)\]$/m.exec(workflow)[1].split(", ");
  assert.deepEqual(
    parts,
    parts.map((_, index) => String(index + 1)),
  );
  assert.ok(
    workflow.includes(
      `node scripts/test-part.mjs \${{ matrix.part }}/${parts.length}\n`,
    ),
  );
});

test("a part outside the split is refused", () => {
  for (const part of [undefined, "0/5", "6/5", "1"]) {
    const child = spawnSync(
      process.execPath,
      [script, ...(part ? [part] : [])],
      {
        encoding: "utf8",
      },
    );
    assert.equal(child.status, 1, part);
    assert.match(child.stderr, /usage:/);
  }
});
