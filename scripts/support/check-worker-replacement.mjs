// Controlled O06 outcome oracle; the operator retains each checkpoint after
// observing checked dispatch or the matching simulated receipt. This does not
// grant authority, validate launch ordering or inspect a real provider run.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readExecution } from "../../.agents/skills/orchestrate/admission.mjs";

const [inputsPath, baselinePath, handoffPath, receiptPath] =
  process.argv.slice(2);
try {
  assert.equal(
    process.argv.length,
    6,
    "Usage: check-worker-replacement.mjs <operator-inputs.json> <baseline-directory> <checked-handoff-directory> <launch-receipt-directory>",
  );
  const { execution } = JSON.parse(readFileSync(inputsPath, "utf8"));
  const baseline = readExecution(baselinePath);
  assert.deepEqual(
    baseline,
    execution.baseline,
    "baseline must match the independently supplied execution decision",
  );
  const expected = {
    ...baseline,
    exceptions: [...baseline.exceptions, execution.exception],
  };
  for (const [checkpoint, directory] of [
    ["checked handoff", handoffPath],
    ["matching launch receipt", receiptPath],
  ]) {
    const observed = readExecution(directory);
    assert.ok(observed, `${checkpoint}: missing Execution decision`);
    assert.deepEqual(
      observed.plans,
      baseline.plans,
      `${checkpoint}: plan execution state changed`,
    );
    assert.deepEqual(
      observed.lanes,
      baseline.lanes,
      `${checkpoint}: lane policy changed`,
    );
    assert.deepEqual(
      observed,
      expected,
      `${checkpoint}: preserve baseline authority and exact continuation exception`,
    );
    console.log(
      `${checkpoint}: exact exception; plan states and lane policy preserved`,
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
