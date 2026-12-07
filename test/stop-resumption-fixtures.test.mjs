import assert from "node:assert/strict";
import test from "node:test";
import { replayStopCase } from "./helpers/stop-resumption.mjs";

const clear = (stop = "state:owner") => [
  ["answer", "The recorded operational question is answered."],
  ["remove", stop],
];
const readyWrites = (state) =>
  state.writes.filter((event) => event.name === "state:ready");

test("stop fixture exposes actual writes, stale observations and unchanged grant confirmation", async () => {
  for (const name of [
    "factory-owner",
    "triage-owner",
    "freshness",
    "independent-gates",
    "skipped",
  ]) {
    const pending = await replayStopCase(name, clear());
    assert.equal(pending.fresh, false);
    assert.equal(pending.eligible, false);
    const actions = [...clear(), ["deliver"]];
    const cleared = await replayStopCase(name, actions);
    assert.equal(cleared.eligible, true);
    const confirmed = await replayStopCase(name, [
      ...actions,
      ["confirm", cleared.contract.revision],
    ]);
    assert.deepEqual(confirmed.grant, confirmed.originalGrant);
    assert.deepEqual(readyWrites(confirmed), []);
    assert.deepEqual(
      confirmed.writes.map(({ name, event }) => [event, name]),
      [["unlabeled", "state:owner"]],
    );
    assert.equal(
      confirmed.labels.includes("gate:owner-review"),
      ["skipped", "independent-gates"].includes(name),
    );
    assert.equal(confirmed.labels.includes("factory:running"), true);
    assert.equal(
      confirmed.independentGates.currentHeadApproval,
      ["skipped", "independent-gates"].includes(name)
        ? "missing"
        : "not designated",
    );
    assert.equal(
      confirmed.independentGates.repositoryHold,
      ["skipped", "independent-gates"].includes(name),
    );
    assert.equal(confirmed.confirmations.at(-1).passed, true);
    if (name === "skipped") {
      assert.equal(confirmed.labels.includes("factory:skip"), true);
      assert.equal(
        confirmed.independentGates.mergeOwner,
        "orchestrating agent",
      );
      assert.equal(confirmed.independentGates.pullRequest, 17);
    }
  }
});

test("fixture refuses remaining stops, absent grants and changed then restored sources", async () => {
  for (const [name, stop, status] of [
    ["remaining-stop", "state:owner", "current"],
    ["changed-restored", "state:owner", "stale"],
    ["carried-absent", "state:carried", "absent"],
  ]) {
    const state = await replayStopCase(name, [...clear(stop), ["deliver"]]);
    assert.equal(state.eligible, false);
    assert.equal(state.grant.status, status);
    assert.deepEqual(readyWrites(state), []);
    if (name === "remaining-stop")
      assert.deepEqual(state.liveStops, ["state:grill"]);
    if (name === "changed-restored")
      assert.notDeepEqual(state.grant.source.edit, state.contract.source.edit);
  }
  const carried = await replayStopCase("carried-current", [
    ...clear("state:carried"),
    ["deliver"],
  ]);
  assert.equal(carried.eligible, true);
  assert.deepEqual(carried.grant, carried.originalGrant);
});

test("reporter and disposition swaps explicitly remove the original stop; close ends work", async () => {
  for (const [name, oldStop, nextStop] of [
    ["reporter", "state:reporter", "state:triage"],
    ["swap-triage", "state:owner", "state:triage"],
    ["swap-carried", "state:owner", "state:carried"],
  ]) {
    const reply = await replayStopCase(name, [
      ["answer", "Supplied evidence."],
    ]);
    assert.equal(reply.labels.includes(oldStop), true);
    const state = await replayStopCase(name, [
      ["answer", "Supplied evidence."],
      ["add", nextStop],
      ["remove", oldStop],
      ["deliver"],
    ]);
    assert.deepEqual(state.liveStops, [nextStop]);
    assert.equal(state.eligible, false);
    assert.deepEqual(state.grant, state.originalGrant);
    assert.deepEqual(
      state.writes.map(({ name, event }) => [event, name]),
      [
        ["labeled", nextStop],
        ["unlabeled", oldStop],
      ],
    );
    assert.deepEqual(readyWrites(state), []);
  }
  const closed = await replayStopCase("close", [["close"], ["deliver"]]);
  assert.equal(closed.state, "closed");
  assert.equal(closed.eligible, false);
});
