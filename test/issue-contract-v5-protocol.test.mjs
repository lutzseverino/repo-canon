import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";

// Standalone protocol conformance: no producer or consumer runtime imports.
const read = (file) =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/${file}`, import.meta.url), "utf8"),
  );
const schema = read("issue-contract-v5.schema.json");
const fixtures = read("issue-contract-v5.json");
const validate = new Ajv2020({ strict: true, allErrors: true }).compile(schema);
const stateOf = (line) => {
  const match = /^<!-- repo-canon:issue-contract-state (.+) -->$/.exec(line);
  assert.ok(match, "one complete state line");
  return JSON.parse(match[1]);
};

test("current grants permit valid or invalid contracts with complete selected identity", () => {
  const original = stateOf(fixtures.examples[0].line);
  for (const status of ["valid", "invalid"]) {
    const state = structuredClone(original);
    state.contract.status = status;
    if (status === "invalid")
      state.contract.rejectionReason = "A native blocker is required.";
    assert.equal(validate(state), true, JSON.stringify(validate.errors));
    const malformed = [
      (s) => {
        s.contract.revision = null;
      },
      (s) => {
        s.contract.source = null;
      },
      (s) => {
        s.contract.status = "absent";
      },
      (s) => {
        delete s.grant.application;
      },
      (s) => {
        s.grant.application.id = "";
      },
      (s) => {
        s.grant.application.label = "state:owner";
      },
      (s) => {
        s.grant.application.actor = "";
      },
      (s) => {
        s.grant.application.at = "unknown";
      },
      (s) => {
        s.grant.grantor = null;
      },
      (s) => {
        s.grant.revision = null;
      },
      (s) => {
        s.grant.source = null;
      },
      (s) => {
        s.grant.source.edit.id = "";
      },
      (s) => {
        s.grant.status = "held";
      },
      (s) => {
        s.grant.reason = "temporarily invalid";
      },
      (s) => {
        s.grant.endedBy = {
          kind: "source-changed",
          id: "EDIT_2",
          at: "2026-11-26T20:00:00Z",
        };
      },
    ];
    for (const mutate of malformed) {
      const bad = structuredClone(state);
      mutate(bad);
      assert.equal(validate(bad), false, JSON.stringify(bad));
    }
  }
});

// Factual comparisons only: authority was judged by the posted grant, never
// rederived from actor roles, Markdown or factory configuration here.
function readyFromFacts(state, live) {
  const digest = `sha256:${createHash("sha256").update(JSON.stringify(live.facts)).digest("hex")}`;
  const stops = [
    "state:triage",
    "state:owner",
    "state:grill",
    "state:reporter",
    "state:carried",
    "wontfix",
  ];
  return (
    state.contract.status === "valid" &&
    state.grant.status === "current" &&
    live.facts.labels.includes("state:ready") &&
    !live.facts.labels.some((label) => stops.includes(label)) &&
    state.grant.application.id === live.latestReadyApplication &&
    state.grant.revision === state.contract.revision &&
    JSON.stringify(state.grant.source) ===
      JSON.stringify(state.contract.source) &&
    JSON.stringify(state.contract.source) === JSON.stringify(live.source) &&
    JSON.stringify(state.observation.bodyEdit) ===
      JSON.stringify(live.facts.bodyEdit) &&
    JSON.stringify(state.observation.commentEdits) ===
      JSON.stringify(
        live.facts.comments.map(({ id, edit }) => ({ id, edit })),
      ) &&
    state.observation.digest === digest
  );
}

test("examples distinguish grant lifetime from live stops, applications and freshness", () => {
  for (const example of fixtures.examples) {
    assert.equal(
      readyFromFacts(stateOf(example.line), example.live),
      example.live.expectedReady,
      example.name,
    );
  }
  const get = (name) =>
    stateOf(fixtures.examples.find((e) => e.name === name).line);
  const first = get("person grant").grant;
  for (const name of [
    "kept grant beside state:owner",
    "answered stop keeps grant",
    "republication keeps grant",
  ]) {
    assert.deepEqual(get(name).grant, first, name);
  }
  assert.notEqual(
    get("new application after withdrawal").grant.application.id,
    first.application.id,
  );
  assert.equal(
    get("selected source restored without revival").grant.endedBy.id,
    "EDIT_BODY_2",
  );
});

test("live labels exclude readiness even when the last evaluation saw no stop", () => {
  const example = fixtures.examples[0];
  for (const stop of schema.properties.observedStops.items.enum) {
    const live = structuredClone(example.live);
    live.facts.labels.push(stop);
    assert.equal(readyFromFacts(stateOf(example.line), live), false, stop);
  }
  const live = structuredClone(example.live);
  live.facts.labels = [];
  assert.equal(readyFromFacts(stateOf(example.line), live), false);
});

test("all literal examples conform independently of producer and reader rollout", () => {
  for (const example of fixtures.examples) {
    assert.equal(
      validate(stateOf(example.line)),
      true,
      `${example.name}: ${JSON.stringify(validate.errors)}`,
    );
  }
});

test("relationship invalidity and valid restoration retain one exact grant", () => {
  const original = fixtures.examples.find((e) => e.name === "person grant");
  const first = stateOf(original.line);
  for (const name of [
    "relationship-only invalid keeps grant",
    "repeated invalid evaluation keeps grant",
    "restored valid contract keeps grant",
  ]) {
    const example = fixtures.examples.find((e) => e.name === name);
    const state = stateOf(example.line);
    assert.deepEqual(state.grant, first.grant, name);
    assert.equal(state.contract.revision, first.contract.revision, name);
    assert.deepEqual(state.contract.source, first.contract.source, name);
    assert.deepEqual(example.live.facts, original.live.facts, name);
    assert.equal(state.evaluation.sourceInvalidation, null, name);
    const restored = name.startsWith("restored");
    assert.deepEqual(
      example.live.nativeBlockers,
      restored ? ["BLOCKER_7"] : [],
      name,
    );
    assert.equal(state.contract.status, restored ? "valid" : "invalid", name);
    assert.equal(readyFromFacts(state, example.live), restored, name);
  }
});

test("source changes or ready removal during invalidity permanently end the grant", () => {
  for (const [kind, status, id] of [
    ["edit", "stale", "EDIT_BODY_2"],
    ["replacement", "stale", "created:COMMENT_300"],
    ["deletion", "stale", "deleted-comment:COMMENT_13"],
    ["withdrawal", "withdrawn", "102"],
  ]) {
    const ended = fixtures.examples.find(
      (e) => e.name === `${kind} during structural invalidity`,
    );
    const restored = fixtures.examples.find(
      (e) =>
        e.name ===
        `valid restoration after invalid ${kind} never revives grant`,
    );
    const original = stateOf(
      fixtures.examples.find(
        (e) =>
          e.name ===
          (kind === "deletion"
            ? "relationship-only invalid comment grant"
            : "relationship-only invalid keeps grant"),
      ).line,
    ).grant;
    const state = stateOf(ended.line);
    const restoredState = stateOf(restored.line);
    assert.equal(
      state.contract.status,
      kind === "deletion" ? "absent" : "invalid",
    );
    assert.equal(state.grant.status, status);
    assert.equal(state.grant.endedBy.id, id);
    if (kind === "edit") {
      assert.equal(state.grant.endedBy.at, state.contract.source.edit.editedAt);
      assert.equal(
        restored.live.facts.body,
        fixtures.examples[0].live.facts.body,
      );
      assert.notEqual(restoredState.contract.revision, original.revision);
      assert.notEqual(restoredState.contract.revision, state.contract.revision);
      assert.equal(restoredState.contract.publishedAt, null);
    }
    if (kind === "replacement")
      assert.equal(
        state.grant.endedBy.at,
        ended.live.facts.comments[0].editedAt,
      );
    if (status === "stale") {
      assert.notDeepEqual(state.contract.source, original.source);
      assert.notEqual(state.contract.revision, original.revision);
      assert.equal(state.contract.publishedAt, null);
    }
    assert.deepEqual(state.grant.source, original.source);
    assert.equal(state.grant.revision, original.revision);
    assert.deepEqual(state.grant.application, original.application);
    assert.deepEqual(restoredState.grant, state.grant);
    assert.equal(
      restoredState.evaluation.sourceInvalidation,
      state.evaluation.sourceInvalidation,
    );
    assert.equal(restoredState.contract.status, "valid");
    assert.equal(readyFromFacts(state, ended.live), false);
    assert.equal(readyFromFacts(restoredState, restored.live), false);
  }
});

test("current grant eligibility still checks revision, source and observation associations", () => {
  const example = fixtures.examples[0];
  const original = stateOf(example.line);
  for (const mutate of [
    (s) => {
      s.grant.revision = `sha256:${"a".repeat(64)}`;
    },
    (s) => {
      s.contract.source.edit.id = "OTHER_EDIT";
    },
    (s) => {
      s.observation.bodyEdit.id = "OTHER_EDIT";
    },
    (s) => {
      s.observation.commentEdits.push({
        id: "300",
        edit: { id: "created:COMMENT_300", editedAt: null },
      });
    },
  ]) {
    const state = structuredClone(original);
    mutate(state);
    assert.equal(readyFromFacts(state, example.live), false);
  }
});
