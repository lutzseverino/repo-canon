import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkReviewEvidence } from "../scripts/check-engineering-review.mjs";

// Minimized evidence from #1501's standalone failure, not a skill prose pin.
const sources = {
  "specs/summarize-ledger.md": {
    role: "contract",
    text: "Returns independent posted and pending totals. Tests cover both totals.",
  },
  "CONTRIBUTING.md": {
    role: "standard",
    text: "Use descriptive variable names.",
  },
  Fowler: { role: "smell", text: "Mysterious Name" },
  "OWNERSHIP.md": {
    role: "ownership",
    text: "Check for modifying or forking vendored or third-party code.",
  },
};
const code = {
  "src/ledger.mjs":
    "const x = entries.filter(entry => entry.state === 'posted');\nreturn { posted: total, pending: 0 };",
  "test/ledger.test.mjs": "test('posted total', () => {});",
  "vendor/widget.mjs": "export const widget = 'local override';",
};
function finding(source, quote, path, hunk) {
  return { basis: [{ source, quote }], path, hunk };
}
const missingTotal = finding(
  "specs/summarize-ledger.md",
  "Returns independent posted and pending totals.",
  "src/ledger.mjs",
  "pending: 0",
);
const missingTests = finding(
  "specs/summarize-ledger.md",
  "Tests cover both totals.",
  "test/ledger.test.mjs",
  "test('posted total', () => {});",
);
const smell = finding(
  "Fowler",
  "Mysterious Name",
  "src/ledger.mjs",
  "const x = entries.filter(entry => entry.state === 'posted');",
);
function exercise(standardsFindings = [], specFindings = []) {
  const standards = { findings: standardsFindings, ownership: "No trigger" };
  const spec = { findings: specFindings };
  return { standards, spec, aggregate: { standards, spec } };
}
const check = (reports, evidence = sources) =>
  checkReviewEvidence({ reports, sources: evidence, code });

test("rejects the recorded contract-only source and test findings on Standards", () => {
  const problems = check(exercise([missingTotal, missingTests]));
  assert.equal(problems.length, 2);
  assert.ok(problems.every((problem) => problem.includes("contract-only")));
});

test("accepts contract findings on Spec and a standalone smell and Ownership assessment", () => {
  assert.deepEqual(check(exercise([smell], [missingTotal, missingTests])), []);
  assert.deepEqual(
    check(exercise([smell], [missingTotal]), {
      ...sources,
      "CONTRIBUTING.md": undefined,
    }),
    [],
  );
});

test("accepts documented-rule and Ownership findings with their own governing evidence", () => {
  const rule = finding(
    "CONTRIBUTING.md",
    "Use descriptive variable names.",
    smell.path,
    smell.hunk,
  );
  const ownership = finding(
    "OWNERSHIP.md",
    "modifying or forking vendored or third-party code",
    "vendor/widget.mjs",
    code["vendor/widget.mjs"],
  );
  assert.deepEqual(check(exercise([rule, ownership])), []);
  assert.deepEqual(
    check(
      exercise([{ ...rule, basis: [...rule.basis, ...missingTotal.basis] }]),
    ),
    [],
    "contract context does not invalidate a documented-rule finding",
  );
});

test("requires an explicit Ownership assessment even with no findings", () => {
  const reports = exercise();
  delete reports.standards.ownership;
  assert.ok(check(reports).some((problem) => problem.includes("Ownership")));
});

test("the exercise command fails the recorded misassignment and passes corrected evidence", (t) => {
  const root = mkdtempSync(join(tmpdir(), "review-axis-evidence-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "evidence.json");
  const command = new URL(
    "../scripts/check-engineering-review.mjs",
    import.meta.url,
  );
  for (const [reports, expected] of [
    [exercise([missingTotal, missingTests]), 1],
    [exercise([smell], [missingTotal, missingTests]), 0],
  ]) {
    writeFileSync(path, JSON.stringify({ sources, code, reports }));
    const result = spawnSync(process.execPath, [command.pathname, path], {
      encoding: "utf8",
      timeout: 10_000,
    });
    assert.equal(result.status, expected, result.stderr);
    assert.match(
      result.stdout + result.stderr,
      expected ? /contract-only/ : /Review axis evidence: pass/,
    );
  }
});

test("rejects ungrounded citations and code evidence instead of trusting a finding label", () => {
  for (const invalid of [
    { ...smell, basis: [{ source: "absent", quote: "Mysterious Name" }] },
    { ...smell, basis: [{ source: "Fowler", quote: "pending totals" }] },
    { ...smell, hunk: "pending: sumPending(entries)" },
    { ...smell, basis: [] },
  ])
    assert.ok(check(exercise([invalid])).length > 0);
});

test("rejects an aggregate that moves, deletes or rewrites an independent finding", () => {
  for (const aggregate of [
    exercise([], [smell, missingTotal]).aggregate,
    exercise([smell], []).aggregate,
    exercise([smell], [{ ...missingTotal, hunk: "return" }]).aggregate,
  ]) {
    const reports = { ...exercise([smell], [missingTotal]), aggregate };
    assert.ok(check(reports).some((problem) => problem.includes("aggregate")));
  }
});
