import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { decideIssueContract } from "./helpers/contract-decision.mjs";
import {
  bot,
  completeAgentBrief,
  featureBody,
  ticketBody,
} from "./helpers/issue-contracts.mjs";
import { installedValidator } from "./helpers/installed-validator.mjs";
import { reviewAttestationLine } from "../scripts/issue-contract-sources.mjs";
import { contractWorld, worldRepository } from "./helpers/contract-world.mjs";
import {
  issueContractResult,
  issueContractObservation,
  readIssueContractObservation,
} from "../vendor/repo-canon/validate-issue-contract.mjs";

const read = (file) =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/${file}`, import.meta.url), "utf8"),
  );
const schema = read("issue-contract-v5.schema.json");
const fixtures = read("issue-contract-v5.json");
const validate = new Ajv2020({ strict: true, allErrors: true }).compile(schema);
const readVerdict = (state) =>
  issueContractResult([
    {
      body: `<!-- repo-canon:issue-contract-feedback -->\n<!-- repo-canon:issue-contract-state ${JSON.stringify(state)} -->`,
      user: { login: "github-actions[bot]" },
    },
  ]).state;
const stateOf = (line) => {
  const match = /^<!-- repo-canon:issue-contract-state (.+) -->$/.exec(line);
  assert.ok(match, "one complete state line");
  return JSON.parse(match[1]);
};

test("the v5 schema and Canon reader accept each literal published example", () => {
  for (const example of fixtures.examples) {
    const state = stateOf(example.line);
    assert.equal(
      validate(state),
      true,
      `${example.name}: ${JSON.stringify(validate.errors)}`,
    );
    assert.deepEqual(readVerdict(state), state, example.name);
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
    state.grant.status === "current" &&
    live.facts.labels.includes("state:ready") &&
    !live.facts.labels.some((label) => stops.includes(label)) &&
    state.grant.application.id === live.latestReadyApplication &&
    state.grant.revision === state.contract.revision &&
    JSON.stringify(state.grant.source) === JSON.stringify(live.source) &&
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

test("the current factory grant examples carry their proofs in the observation", () => {
  for (const [name, field] of [
    ["factory brief grant", "factoryTriage"],
    ["factory independent review grant", "factoryReview"],
  ]) {
    const example = fixtures.examples.find((example) => example.name === name);
    const state = stateOf(example.line);
    const proof = state[field];
    const comment = example.live.facts.comments.find(
      ({ id }) => id === proof.attestation.id,
    );
    assert.ok(comment, name);
    assert.equal(comment.author, state.grant.grantor);
    assert.deepEqual(comment.edit, proof.attestation.edit);
    assert.equal(
      proof.attestation.revision,
      `sha256:${createHash("sha256").update(comment.body).digest("hex")}`,
    );
    assert.deepEqual(
      state.grant.attestation,
      field === "factoryReview" ? proof.attestation : null,
    );
  }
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

test("schema rejects malformed and incomplete grants, proofs and protocol variants", () => {
  const example = stateOf(fixtures.examples[0].line);
  const malformed = [
    (s) => {
      delete s.grant;
    },
    (s) => {
      s.contract.status = "invalid";
    },
    (s) => {
      s.baseFormat = "repo-canon/issue-contract-state/v1";
    },
    (s) => {
      s.format = "repo-canon/issue-contract-state/v6";
    },
    (s) => {
      s.grant.application = null;
    },
    (s) => {
      s.grant.grantor = null;
    },
    (s) => {
      s.grant.source.edit.id = "";
    },
    (s) => {
      s.grant.revision = "sha256:bad";
    },
    (s) => {
      s.grant.endedBy = {
        kind: "source-changed",
        id: "EDIT_2",
        at: "2026-11-26T20:00:00Z",
      };
    },
    (s) => {
      s.grant.status = "stale";
    },
    (s) => {
      s.grant.status = "withdrawn";
    },
    (s) => {
      s.grant.status = "refused";
    },
    (s) => {
      s.observation.digest = "unknown";
    },
    (s) => {
      s.observedStops = ["state:ready"];
    },
    (s) => {
      s.selection = {
        mode: "body",
        cutoff: null,
        state: "guess",
        reason: null,
      };
    },
    (s) => {
      s.factoryReview = { run: "same-run" };
    },
    (s) => {
      s.seamsExemption = { revision: s.contract.revision };
    },
    (s) => {
      s.grant.source.edit.id = "created:ISSUE_42";
    },
    (s) => {
      s.grant.source.edit.editedAt = null;
    },
    (s) => {
      s.grant.source = { ...s.grant.source, type: "comment", id: "COMMENT_12" };
    },
    (s) => {
      s.grant.attestation = {
        id: "200",
        revision: s.grant.revision,
        edit: null,
      };
    },
    (s) => {
      s.grant.status = "refused";
      s.grant.grantor = null;
      s.grant.reason = "The application actor has no grant authority.";
      s.grant.endedBy = {
        kind: "ready-removed",
        id: "102",
        at: "2026-11-26T20:00:00Z",
      };
    },
  ];
  for (const mutate of malformed) {
    const state = structuredClone(example);
    mutate(state);
    assert.equal(validate(state), false, JSON.stringify(state));
    assert.equal(readVerdict(state), null, JSON.stringify(state));
  }
  const refused = stateOf(
    fixtures.examples.find((example) => example.name === "refused grant").line,
  );
  refused.grant.grantor = refused.grant.application.actor;
  assert.equal(validate(refused), false);
});

test("the Canon writer run line has one versioned, nonempty run identity", () => {
  const validateRun = new Ajv2020({ strict: true }).compile(schema.$defs.run);
  for (const example of fixtures.runLines) {
    const match = /^<!-- repo-canon:run (.+) -->$/.exec(example.line);
    assert.ok(match, example.name);
    assert.equal(validateRun(JSON.parse(match[1])), true);
  }
  assert.equal(validateRun({ format: "repo-canon/run/v1", run: "" }), false);
  assert.equal(validateRun({ format: "repo-canon/run/v2", run: "r" }), false);
  assert.equal(
    validateRun({ format: "repo-canon/run/v1", run: "r", role: "writer" }),
    false,
  );
});

test("the producer carries #920’s actual historical Seams exemption into v5", () => {
  const snapshot = structuredClone(fixtures.transition.snapshot);
  const old = issueContractResult(snapshot.comments).state;
  const decision = decideIssueContract(snapshot);
  const state = stateOf(decision.feedback.body.split("\n")[1]);
  assert.equal(validate(state), true, JSON.stringify(validate.errors));
  assert.equal(state.grant.status, "current");
  assert.deepEqual(state.seamsExemption, old.seamsExemption);
  assert.equal(state.grant.revision, old.revision);
});

test("historical state lines remain readable and published platform inputs emit v5", () => {
  const cases = [
    ...read("issue-contract-v2.json").cases,
    ...read("issue-contract-review-attestation.json").cases,
  ];
  for (const { name, snapshot, state: legacy } of cases) {
    const verdict = decideIssueContract(snapshot);
    const state = stateOf(verdict.feedback.body.split("\n")[1]);
    assert.equal(
      validate(state),
      true,
      `${name}: ${JSON.stringify(validate.errors)}`,
    );
    assert.equal(state.contract.revision, legacy.revision, name);
    const old = issueContractResult([
      {
        user: bot,
        body: `<!-- repo-canon:issue-contract-feedback -->\n<!-- repo-canon:issue-contract-state ${JSON.stringify(legacy)} -->`,
      },
    ]).state;
    assert.deepEqual(old, legacy, name);
  }
});

test("published observation examples use the existing canonical platform-fact digest", () => {
  for (const example of fixtures.examples) {
    if (example.name === "freshness mismatch before reevaluation") continue;
    const state = stateOf(example.line);
    const facts = example.live.facts;
    const sourceEdits = { [facts.issue]: facts.bodyEdit };
    const comments = facts.comments.map((comment) => {
      const node = `COMMENT_${comment.id}`;
      sourceEdits[node] = comment.edit;
      return {
        id: comment.id,
        node_id: node,
        body: comment.body,
        user: { login: comment.author },
        updated_at: comment.editedAt,
      };
    });
    const digest = issueContractObservation({
      issue: { node_id: facts.issue, body: facts.body, labels: facts.labels },
      comments,
      sourceEdits,
      events:
        facts.observedEventId === null
          ? []
          : [
              {
                id: facts.observedEventId,
                action: "added",
                label: "state:ready",
                actor: { login: "maintainer" },
              },
              {
                id: "99901",
                action: "added",
                label: "state:owner",
                actor: { login: "maintainer" },
              },
              {
                id: "99902",
                action: "removed",
                label: "state:ready",
                actor: bot,
              },
            ],
    });
    assert.equal(state.observation.digest, digest, example.name);
    assert.deepEqual(state.observation.bodyEdit, facts.bodyEdit);
    assert.deepEqual(
      state.observation.commentEdits,
      facts.comments.map((c) => ({ id: c.id, edit: c.edit })),
    );
  }
});

test("the validator keeps a current grant through every live stop and withdraws it on removal", async () => {
  const world = contractWorld({ body: ticketBody, labels: ["state:triage"] });
  const evaluate = () => evaluateWorld(world);
  world.label("priority:high", "maintainer");
  assert.equal((await evaluate()).grant.status, "absent");
  world.label("state:ready", "maintainer");
  const granted = await evaluate();
  assert.equal(granted.grant.status, "current");
  assert.deepEqual(granted.observedStops, ["state:triage"]);
  for (const stop of [
    "state:triage",
    "state:owner",
    "state:grill",
    "state:reporter",
    "state:carried",
    "wontfix",
  ]) {
    if (stop !== "state:triage") {
      world.label(stop, "maintainer");
      const stopped = await evaluate();
      assert.deepEqual(stopped.observedStops, [stop]);
      assert.deepEqual(stopped.grant, granted.grant);
    }
    world.unlabel(stop, "maintainer");
    assert.deepEqual((await evaluate()).grant, granted.grant);
  }
  world.label("state:ready", "maintainer");
  assert.deepEqual(await world.deliver(), []);
  world.unlabel("state:ready", "maintainer");
  const withdrawn = await evaluate();
  assert.equal(withdrawn.grant.status, "withdrawn");
  assert.equal(withdrawn.grant.endedBy.id, String(world.events.at(-1).id));
  world.label("state:ready", "maintainer");
  const reapplied = await evaluate();
  assert.equal(reapplied.grant.status, "current");
  assert.notEqual(reapplied.grant.application.id, granted.grant.application.id);
  assert.deepEqual(
    world.requests.filter(
      ({ method, path }) => method !== "GET" && path.includes("/labels"),
    ),
    [],
  );
});

async function evaluateWorld(world, expected = [0]) {
  assert.deepEqual(await world.deliver(), expected);
  const { state } = issueContractResult(
    world.comments.map(({ author, ...comment }) => ({
      ...comment,
      author: { login: author },
    })),
  );
  assert.equal(validate(state), true, JSON.stringify(validate.errors));
  return state;
}

const labelWrites = (world) =>
  world.requests.filter(
    ({ method, path, login }) =>
      method !== "GET" &&
      path.includes("/labels") &&
      login === "github-actions[bot]",
  );

test("same-second edits and restoration stale the exact application at the first edit", async () => {
  const world = contractWorld({ body: ticketBody, labels: [] });
  world.label("priority:high", "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const original = await evaluateWorld(world);
  const tracker = world.connectionAs("maintainer").issueTracker;
  const liveDigest = async () =>
    readIssueContractObservation(
      world.connectionAs("maintainer"),
      await tracker.issue(42),
      await tracker.comments(42),
      await tracker.labelChanges(42),
    );
  assert.equal(await liveDigest(), original.observation.digest);
  await world.together(async () => {
    world.editBody(ticketBody.replace("caching", "indexing"), "maintainer");
    world.editBody(ticketBody, "maintainer");
  });
  assert.notEqual(await liveDigest(), original.observation.digest);
  const stale = await evaluateWorld(world, [0, 0]);
  assert.equal(stale.grant.status, "stale");
  assert.equal(stale.grant.endedBy.id, world.issue.edits[1].id);
  assert.deepEqual(stale.grant.application, original.grant.application);
  assert.equal(await liveDigest(), stale.observation.digest);
  world.label("state:owner", "maintainer");
  assert.deepEqual((await evaluateWorld(world)).grant, stale.grant);
  world.unlabel("state:ready", "maintainer");
  assert.deepEqual((await evaluateWorld(world)).grant, stale.grant);
  world.label("state:ready", "maintainer");
  assert.equal((await evaluateWorld(world)).grant.status, "current");
  assert.deepEqual(labelWrites(world), []);
});

test("unrelated relabeling keeps a grant and a restoration after a stale verdict never revives it", async () => {
  const world = contractWorld({ body: ticketBody, labels: [] });
  world.label("priority:high", "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  assert.equal(granted.grant.status, "current");
  world.unlabel("priority:high", "maintainer");
  world.label("priority:low", "maintainer");
  assert.deepEqual((await evaluateWorld(world, [0, 0])).grant, granted.grant);
  world.editBody(ticketBody.replace("caching", "indexing"), "maintainer");
  const stale = await evaluateWorld(world);
  assert.equal(stale.grant.status, "stale");
  world.editBody(ticketBody, "maintainer");
  const restored = await evaluateWorld(world);
  assert.deepEqual(restored.grant, stale.grant);
  assert.deepEqual(labelWrites(world), []);
});

test("a removed Brief publishes stale with its exact deletion identity and never grants its fallback", async () => {
  const world = contractWorld({ body: featureBody, labels: [] });
  const first = world.comment(completeAgentBrief, "maintainer");
  await evaluateWorld(world);
  const selected = world.comment(completeAgentBrief, "reporter");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  assert.equal(granted.contract.source.id, String(selected.id));
  world.deleteComment(selected, "reporter");
  const stale = await evaluateWorld(world);
  assert.equal(stale.contract.source.id, String(first.id));
  assert.equal(stale.grant.status, "stale");
  assert.equal(
    stale.grant.endedBy.id,
    `deleted-comment:COMMENT_${selected.id}`,
  );
  world.comment("Unrelated discussion.", "reporter");
  assert.deepEqual((await evaluateWorld(world)).grant, stale.grant);
  assert.deepEqual(labelWrites(world), []);
});

test("a replayed Brief deletion cannot end a grant made after it was recorded", async () => {
  const world = contractWorld({ body: featureBody, labels: [] });
  world.comment(completeAgentBrief, "maintainer");
  await evaluateWorld(world);
  const newer = world.comment(completeAgentBrief, "reporter");
  await evaluateWorld(world);
  world.deleteComment(newer, "reporter");
  const deletion = world.pending.at(-1);
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  assert.equal(granted.grant.status, "current");
  world.pending.push(deletion);
  assert.deepEqual((await evaluateWorld(world)).grant, granted.grant);
  assert.deepEqual(labelWrites(world), []);
});

test("older Brief deletions preserve later grants across intervening invalidations", async () => {
  const world = contractWorld({ body: featureBody, labels: [] });
  const fallback = world.comment(completeAgentBrief, "maintainer");
  await evaluateWorld(world);
  const deletions = [];
  for (const index of [0, 1]) {
    const newer = world.comment(completeAgentBrief, "reporter");
    await evaluateWorld(world);
    world.deleteComment(newer, "reporter");
    deletions.push(world.pending.at(-1));
    const deleted = await evaluateWorld(world);
    assert.equal(
      deleted.evaluation.sourceInvalidation,
      `deleted-comment:COMMENT_${newer.id}`,
    );
    assert.equal(deleted.grant.status, index === 0 ? "absent" : "stale");
    if (index > 0) {
      world.unlabel("state:ready", "maintainer");
      await evaluateWorld(world);
    }
    world.label("state:ready", "maintainer");
    const granted = await evaluateWorld(world);
    assert.equal(granted.grant.status, "current");
    assert.equal(granted.grant.source.id, String(fallback.id));
    for (const deletion of [...deletions, ...deletions.toReversed()]) {
      world.pending.push(deletion);
      const replayed = await evaluateWorld(world);
      assert.deepEqual(replayed.grant, granted.grant);
      assert.equal(
        replayed.evaluation.sourceInvalidation,
        granted.evaluation.sourceInvalidation,
      );
    }
  }
  const replacement = world.comment(completeAgentBrief, "reporter");
  const stale = await evaluateWorld(world);
  assert.equal(stale.grant.status, "stale");
  assert.equal(stale.grant.endedBy.id, `created:COMMENT_${replacement.id}`);
  world.deleteComment(replacement, "reporter");
  const restored = await evaluateWorld(world);
  assert.equal(restored.contract.source.id, String(fallback.id));
  assert.deepEqual(restored.grant, stale.grant);
  world.pending.push(...deletions.toReversed());
  const replayed = await evaluateWorld(world, [0, 0]);
  assert.deepEqual(replayed.grant, stale.grant);
  assert.equal(
    replayed.evaluation.sourceInvalidation,
    restored.evaluation.sourceInvalidation,
  );
  assert.deepEqual(labelWrites(world), []);
});

test("the live feedback stays the same size while earlier Brief deletions stay replay-safe", async () => {
  const world = contractWorld({
    body: featureBody,
    labels: [],
    sourceHistoryPageSize: 3,
  });
  const fallback = world.comment("Initial discussion.", "maintainer");
  assert.deepEqual(await world.deliver(), [0]);
  let feedbackSize;
  let firstDeletion;
  for (let index = 0; index < 8; index += 1) {
    const brief = world.comment(completeAgentBrief, "reporter");
    // Deliver just the deletion, including when it creates the first notice.
    world.pending.shift();
    world.deleteComment(brief, "reporter");
    firstDeletion ??= world.pending.at(-1);
    await evaluateWorld(world);
    assert.equal(world.comments.length, 2);
    const size = world.comments.at(-1).body.length;
    feedbackSize ??= size;
    assert.equal(size, feedbackSize);
  }
  world.editComment(fallback, completeAgentBrief, "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  world.pending.push(firstDeletion);
  const replayed = await evaluateWorld(world);
  assert.deepEqual(replayed.grant, granted.grant);
  assert.equal(
    replayed.evaluation.sourceInvalidation,
    granted.evaluation.sourceInvalidation,
  );
  assert.deepEqual(labelWrites(world), []);
});

test("deleting discussion beside a Brief preserves its current grant", async () => {
  const world = contractWorld({ body: featureBody, labels: [] });
  world.comment(completeAgentBrief, "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  assert.equal(granted.grant.status, "current");
  const discussion = world.comment("Unrelated discussion.", "reporter");
  world.deleteComment(discussion, "reporter");
  const deleted = await evaluateWorld(world, [0, 0]);
  assert.deepEqual(deleted.grant, granted.grant);
  assert.equal(deleted.evaluation.sourceInvalidation, null);
  assert.deepEqual(labelWrites(world), []);
});

test("a Brief deletion evaluated before any contract notice cannot end a later grant", async () => {
  const world = contractWorld({ body: featureBody, labels: [] });
  const first = world.comment("Initial discussion.", "maintainer");
  const newer = world.comment(completeAgentBrief, "reporter");
  world.deleteComment(newer, "reporter");
  const deletion = world.pending.at(-1);
  assert.deepEqual(await world.deliver(), [0, 0, 0]);
  world.editComment(first, completeAgentBrief, "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  assert.equal(granted.grant.status, "current");
  world.pending.push(deletion);
  const replayed = await evaluateWorld(world);
  assert.deepEqual(replayed.grant, granted.grant);
  assert.equal(
    replayed.evaluation.sourceInvalidation,
    granted.evaluation.sourceInvalidation,
  );
  assert.deepEqual(labelWrites(world), []);
});

test("deleting a Brief-shaped comment on a Wayfinder map leaves it without feedback", async () => {
  const world = contractWorld({
    body: "## Destination\n\nChoose a cache.\n\n## Notes\n\nUse the domain model.\n\n## Decisions so far\n\n<!-- none yet -->\n\n## Not yet specified\n\nEviction policy.\n\n## Out of scope\n\nNone.",
    labels: ["wayfinder:map"],
  });
  const brief = world.comment(completeAgentBrief, "reporter");
  assert.deepEqual(await world.deliver(), [0]);
  world.deleteComment(brief, "reporter");
  assert.deepEqual(await world.deliver(), [0]);
  assert.deepEqual(world.comments, []);
  assert.deepEqual(labelWrites(world), []);
});

test("deleting a Brief beside an unchanged direct body preserves the body's grant", async () => {
  const world = contractWorld({ body: ticketBody, labels: [] });
  world.label("priority:high", "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const granted = await evaluateWorld(world);
  assert.equal(granted.grant.status, "current");
  const brief = world.comment(completeAgentBrief, "reporter");
  world.deleteComment(brief, "reporter");
  const deleted = await evaluateWorld(world, [0, 0]);
  assert.deepEqual(deleted.grant, granted.grant);
  assert.equal(deleted.evaluation.sourceInvalidation, null);
  assert.deepEqual(labelWrites(world), []);
});

test("the installed validator writes no labels on valid, invalid, unauthorized, closed or reopened issues", async (t) => {
  const path = installedValidator(
    t,
    "vendor/repo-canon/validate-issue-contract.mjs",
  );
  const { runIssueContractValidation: validateIssue } = await import(path);
  const world = contractWorld({ body: ticketBody, labels: [], validateIssue });
  world.label("priority:high", "reporter");
  const absent = await evaluateWorld(world);
  assert.deepEqual(absent.observedStops, []);
  world.label("state:ready", "reporter");
  const refused = await evaluateWorld(world, [1]);
  assert.equal(refused.grant.status, "refused");
  assert.equal(refused.grant.application.actor, "reporter");
  assert.equal(refused.grant.grantor, null);
  world.editBody("Missing contract.", "reporter");
  assert.equal((await evaluateWorld(world, [1])).contract.status, "invalid");
  world.label("factory:hold", "maintainer");
  await evaluateWorld(world, [1]);
  world.close("maintainer");
  const beforeClose = world.comments.at(-1).body;
  assert.deepEqual(await world.deliver(), [undefined]);
  assert.equal(world.comments.at(-1).body, beforeClose);
  world.editBody(ticketBody, "maintainer");
  assert.deepEqual(await world.deliver(), [undefined]);
  world.reopen("maintainer");
  assert.equal((await evaluateWorld(world, [1])).grant.status, "refused");
  assert.deepEqual(world.issue.labels, [
    "priority:high",
    "state:ready",
    "factory:hold",
  ]);
  assert.deepEqual(labelWrites(world), []);
});

test("a factory grant retains the exact independently noticed attestation", async () => {
  const factory = "factory[bot]";
  const marker = "factory:run";
  const world = contractWorld({
    body: ticketBody,
    labels: ["state:triage"],
    triageResult: { author: factory, marker },
  });
  world.label("priority:high", "maintainer");
  const notice = await evaluateWorld(world);
  const attestation = world.comment(
    `<!-- ${marker} {"run":"review-7"} -->\n${reviewAttestationLine({
      repository: worldRepository,
      issue: "ISSUE_42",
      run: "review-7",
      revision: notice.contract.revision,
      source: { type: "issue-body", editedAt: null },
    })}`,
    factory,
  );
  const proofNotice = await evaluateWorld(world);
  world.label("state:ready", factory);
  const granted = await evaluateWorld(world);
  assert.equal(granted.grant.status, "current");
  assert.equal(granted.grant.grantor, factory);
  assert.deepEqual(
    granted.grant.attestation,
    proofNotice.factoryReview.attestation,
  );
  world.deleteComment(attestation, factory);
  assert.deepEqual((await evaluateWorld(world)).grant, granted.grant);
  world.unlabel("state:ready", factory);
  await evaluateWorld(world);
  world.label("state:ready", factory);
  assert.equal((await evaluateWorld(world, [1])).grant.status, "refused");
  assert.deepEqual(labelWrites(world), []);
});

test("the body ledger republishes the same grant after trusted feedback is deleted", async () => {
  const roles = { maintainer: "admin" };
  const world = contractWorld({
    body: ticketBody,
    labels: ["state:triage"],
    roles,
    sourceConfiguration: { mode: "body", cutoff: "a".repeat(40) },
  });
  world.label("priority:high", "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const ready = await evaluateWorld(world);
  assert.equal(ready.grant.status, "current");
  const feedback = world.comments.find(
    ({ author }) => author === "github-actions[bot]",
  );
  roles.maintainer = "write";
  world.deleteComment(feedback, "maintainer");
  const restored = await evaluateWorld(world);
  assert.deepEqual(restored.grant, ready.grant);
  assert.equal(restored.contract.publishedAt, ready.contract.publishedAt);
  assert.deepEqual(restored.observedStops, ["state:triage"]);
  assert.deepEqual(labelWrites(world), []);
});

test("each fresh ready application needs an authorized grantor", async () => {
  for (const [role, authorized] of [
    ["admin", true],
    ["maintain", true],
    ["triage", true],
    ["write", false],
    ["read", false],
  ]) {
    const world = contractWorld({
      body: ticketBody,
      labels: [],
      roles: { reviewer: role },
    });
    world.label("priority:high", "reporter");
    await evaluateWorld(world);
    world.label("state:ready", "reviewer");
    const verdict = await evaluateWorld(world, [authorized ? 0 : 1]);
    assert.equal(verdict.grant.status, authorized ? "current" : "refused");
    assert.equal(verdict.grant.grantor, authorized ? "reviewer" : null);
    assert.deepEqual(labelWrites(world), []);
  }
});

test("a new unauthorized application cannot inherit the last authorized grant", async () => {
  const world = contractWorld({ body: ticketBody, labels: [] });
  world.label("priority:high", "maintainer");
  await evaluateWorld(world);
  world.label("state:ready", "maintainer");
  const original = await evaluateWorld(world);
  world.unlabel("state:ready", "maintainer");
  world.label("state:ready", "reporter");
  const result = await evaluateWorld(world, [1, 1]);
  assert.equal(result.grant.status, "refused");
  assert.notEqual(result.grant.application.id, original.grant.application.id);
  assert.equal(result.grant.application.actor, "reporter");
  assert.equal(result.grant.grantor, null);
  assert.deepEqual(labelWrites(world), []);
});
