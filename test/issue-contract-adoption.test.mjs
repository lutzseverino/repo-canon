import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { githubLabelSetup, setup } from "./helpers/github-setup.mjs";
import { retainedCheck } from "./helpers/operation.mjs";

const script = "operations/setup-issue-contract-evaluation.mjs";
const probe = "operations/probe-issue-contract-evaluation.mjs";
const operation = {
  ...githubLabelSetup.operation,
  id: "issue-contract-evaluation",
};

function adoption(t, options = {}, phase = "fixes") {
  return setup(
    t,
    {
      ...githubLabelSetup,
      script: retainedCheck(t, phase === "fixes" ? script : probe),
      operation: { ...operation, phase },
    },
    { state: { issueEvaluation: true, ...options } },
  );
}

function run(scenario, checks = "github") {
  const outcome = scenario.invoke({ checks });
  assert.equal(outcome.status, 0, outcome.stderr);
  return outcome.result;
}

test("self-reported adoption needs no issue inventory or evaluation", (t) => {
  const scenario = adoption(t, { authenticated: false });
  const result = run(scenario, "self-reported");
  assert.equal(result.status, "unchanged");
  assert.match(result.message, /not applicable/i);
  assert.deepEqual(scenario.readState().requests ?? [], []);
});

const workflow = ".github/workflows/issue-contracts.yml";
const validator = "vendor/repo-canon/validate-issue-contract.mjs";
const verdictSchema = "test/fixtures/issue-contract-v5.schema.json";
const additionalDependencies = [
  ".github/scripts/validate-pr-metadata.mjs",
  ".agents/skills/babysit/platform.mjs",
  ".agents/skills/babysit/required-checks.mjs",
  ".agents/skills/babysit/runtime-module.mjs",
  ".agents/skills/babysit/runtime/module-digests.json",
  "operations/lib/factory-labels.mjs",
];
const installedValidator = Object.fromEntries(
  [
    workflow,
    ".github/scripts/validate.mjs",
    "vendor/repo-canon/validate.mjs",
    validator,
    verdictSchema,
    "scripts/issue-contract-sources.mjs",
    "scripts/issue-contract-store.mjs",
    "operations/lib/canonical-labels.mjs",
    "operations/lib/rendered-markdown.mjs",
    ".agents/skills/babysit/trusted-result-account.mjs",
    "vendor/postern/postern.mjs",
    "vendor/marked/marked.esm.js",
    "vendor/parse5/parse5.esm.js",
    ...additionalDependencies,
  ].map((path) => [
    path,
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
  ]),
);
const checks = ".github/required-checks.json";

test("the upgrade probe defers when default still has a previous validator module", (t) => {
  for (const previous of [validator, "operations/lib/canonical-labels.mjs"]) {
    const scenario = adoption(
      t,
      {
        files: {
          ...installedValidator,
          [previous]: "// previous release",
          [checks]: '{"version":1,"checks":["Test"]}',
        },
      },
      "probes",
    );
    const result = run(scenario);
    assert.equal(result.status, "not-ready");
    assert.match(result.message, /incomplete.*after.*merge.*local adopt/i);
    assert.deepEqual(scenario.readState().dispatches ?? [], []);
  }
});

const time = "2026-02-01T10:00:00Z";
const labeledAt = "2026-02-01T10:01:00Z";
const noticeAt = "2026-02-01T10:02:00Z";
const ticket =
  "## What to build\n\nAdd the index.\n\n## Acceptance criteria\n\n- [ ] Search uses the index.\n\n## Blocked by\n\nNone.";
const page = (nodes) => ({
  nodes,
  pageInfo: { hasNextPage: false, endCursor: null },
});

function issue(number, overrides = {}) {
  return {
    number,
    fullDatabaseId: String(number),
    id: `ISSUE_${number}`,
    state: "OPEN",
    url: `https://github.com/acme/widgets/issues/${number}`,
    title: "Test contract",
    body: "Original request.",
    createdAt: time,
    lastEditedAt: null,
    author: { __typename: "User", login: "reporter" },
    parent: null,
    labels: page([]),
    subIssues: page([]),
    blockedBy: page([]),
    timelineItems: page([]),
    ...overrides,
  };
}

function legacyApproval(item, eventId, login = "github-actions[bot]") {
  const identity = {
    type: "issue-body",
    id: item.id,
    editedAt: null,
  };
  const revision =
    "sha256:" +
    createHash("sha256")
      .update(
        JSON.stringify({
          format: "repo-canon/issue-contract-revision/v1",
          kind: "implementation ticket",
          source: identity,
          body: item.body,
        }),
      )
      .digest("hex");
  const recorded = {
    status: "approved",
    revision,
    source: { type: "issue-body", editedAt: null },
    label: "state:ready",
    reviewer: "maintainer",
    reviewEventId: String(eventId),
    publishedAt: noticeAt,
  };
  return {
    id: 100 + item.number,
    node_id: `COMMENT_${item.number}`,
    html_url: `${item.url}#issuecomment-${100 + item.number}`,
    user: { type: "Bot", login },
    body: `<!-- repo-canon:issue-contract-feedback -->\n<!-- repo-canon:issue-contract-state ${JSON.stringify(recorded)} -->`,
    created_at: noticeAt,
    updated_at: noticeAt,
  };
}

const readinessApplication = {
  id: 32,
  event: "labeled",
  label: { name: "state:ready" },
  actor: { type: "User", login: "maintainer" },
  created_at: labeledAt,
};
const factory = { __typename: "Bot", login: "factory" };
const files = {
  ...installedValidator,
  [checks]: '{"version":1,"checks":["Test"]}',
  ".repo-standards/selection.yaml": "accounts:\n  factory: factory[bot]\n",
};

function assertDeferred(t, destinationFiles) {
  for (const [phase, expected] of [
    ["probes", "not-ready"],
    ["fixes", "unchanged"],
  ]) {
    const scenario = adoption(
      t,
      {
        files: destinationFiles,
        issues: [issue(40), issue(41, { state: "CLOSED" }), issue(42)],
      },
      phase,
    );
    const result = run(scenario);
    assert.equal(result.status, expected, result.message);
    assert.match(result.message, /is incomplete/);
    assert.match(result.message, /does not carry the installed validator/);
    assert.match(result.message, /Affected issues: #40, #42\./);
    assert.match(
      result.message,
      /After the installed validator merges to default, run local adopt\./,
    );
    assert.deepEqual(scenario.readState().dispatches ?? [], []);
  }
}

test("adoption defers when only the destination verdict schema differs", (t) => {
  assertDeferred(t, { ...files, [verdictSchema]: "{}\n" });
});

test("adoption defers when default lacks the verdict schema", (t) => {
  const destinationFiles = { ...files };
  delete destinationFiles[verdictSchema];
  assertDeferred(t, destinationFiles);
});

test("adoption defers when an audited receiver dependency differs", async (t) => {
  for (const path of additionalDependencies) {
    await t.test(path, (t) => {
      assertDeferred(t, { ...files, [path]: `${files[path]}\n` });
    });
  }
});

test("matching receiver and schema bytes allow evaluation of each open issue once", (t) => {
  const open = issue(40);
  const options = {
    files,
    issues: [open, open, issue(41, { state: "CLOSED" }), issue(42)],
  };
  const probe = adoption(t, options, "probes");
  assert.equal(run(probe).status, "ready");
  assert.deepEqual(probe.readState().dispatches ?? [], []);

  const setup = adoption(t, options);
  const result = run(setup);
  assert.equal(result.status, "changed", result.message);
  assert.deepEqual(setup.readState().dispatches, [40, 42]);
});

test("adoption and upgrade request each open issue once and report the two drains independently", (t) => {
  const current = issue(11, {
    body: ticket,
    labels: page([{ name: "state:ready" }]),
  });
  const ends = issue(12, {
    body: ticket,
    labels: page([{ name: "state:ready" }]),
  });
  const legacy = issue(14, {
    author: factory,
    body: '<!-- scriptorium:run {"run":"legacy"} -->',
  });
  const canon = issue(15, {
    author: factory,
    body: '<!-- repo-canon:run {"format":"repo-canon/run/v1","run":"writer"} -->',
  });
  const scenario = adoption(t, {
    files: { ...files, [validator]: "// previous validator" },
    issues: [
      current,
      ends,
      issue(13, { state: "CLOSED" }),
      legacy,
      legacy,
      canon,
    ],
    comments: {
      11: [legacyApproval(current, 32)],
      12: [legacyApproval(ends, 31)],
    },
    events: { 11: [readinessApplication], 12: [readinessApplication] },
    failDispatch: 14,
  });
  const deferred = run(scenario);
  assert.match(deferred.message, /Affected issues: #11, #12, #14, #15\./);
  assert.deepEqual(scenario.readState().dispatches ?? [], []);
  scenario.updateState({ files, issuePages: [] });
  const delivered = run(scenario);
  assert.equal(delivered.status, "changed", delivered.message);
  assert.deepEqual(scenario.readState().issuePages, [0, 2, 4]);
  assert.deepEqual(scenario.readState().dispatches, [11, 12, 14, 15]);
  assert.match(delivered.message, /Requested evaluations for #11, #12, #15\./);
  assert.match(
    delivered.message,
    /Evaluation incomplete\. Failed requests: #14 .*Dispatch refused by fixture/,
  );
  assert.match(delivered.message, /Readiness that does not carry over: #12\./);
  assert.match(
    delivered.message,
    /Factory-opened issues without a Canon writer line: #14\./,
  );
  assert.doesNotMatch(delivered.message, /Grant inventory incomplete/);
  assert.deepEqual(
    scenario
      .readState()
      .requests.filter((request) =>
        /^(PATCH|PUT|DELETE)|^POST .*\/comments/.test(request),
      ),
    [],
  );

  scenario.updateState({ dispatches: [], failDispatch: null });
  const repeated = run(scenario);
  assert.match(
    repeated.message,
    /Requested evaluations for #11, #12, #14, #15\./,
  );
  assert.deepEqual(scenario.readState().dispatches, [11, 12, 14, 15]);
});

test("runner reports its affected issues and the neutral recovery without dispatching", (t) => {
  const scenario = adoption(t, {
    files: {
      ...files,
      [checks]: '{"version":1,"checks":["PR metadata","Runner checks"]}',
    },
    issues: [issue(40, { author: factory }), issue(41, { state: "CLOSED" })],
  });
  const result = run(scenario, "runner");
  assert.equal(result.status, "unchanged");
  assert.match(
    result.message,
    /Evaluation incomplete at runner\. Affected issues: #40\./,
  );
  assert.match(
    result.message,
    /node vendor\/repo-canon\/validate\.mjs <neutral-input\.json>/,
  );
  assert.match(result.message, /without a Canon writer line: #40\./);
  assert.deepEqual(scenario.readState().dispatches ?? [], []);
});

test("adoption inventories factory issues from the destination selection after migration", (t) => {
  const scenario = adoption(t, {
    files: {
      ...installedValidator,
      [checks]: files[checks],
      ".repo-standards/selection.yaml":
        'platform: github\naccounts:\n  factory: "Factory[bot]"\n',
    },
    issues: [issue(40, { author: factory }), issue(41)],
  });
  const result = run(scenario);
  assert.match(result.message, /Requested evaluations for #40, #41\./);
  assert.match(result.message, /without a Canon writer line: #40\./);
});

test("Standard adoption reports writer inventory as inapplicable without a serving factory", (t) => {
  const standardFiles = { ...installedValidator, [checks]: files[checks] };
  for (const destinationFiles of [
    standardFiles,
    {
      ...standardFiles,
      ".repo-standards/selection.yaml":
        'platform: github\naccounts:\n  runner: "runner[bot]"\n',
    },
  ]) {
    const scenario = adoption(t, {
      files: destinationFiles,
      issues: [issue(40), issue(41)],
    });
    const result = run(scenario);
    assert.match(
      result.message,
      /Factory writer inventory is not applicable\./,
    );
    assert.doesNotMatch(
      result.message,
      /inventory unavailable|Restore the account facts/,
    );
    assert.match(result.message, /Readiness that does not carry over: none\./);
    assert.deepEqual(scenario.readState().dispatches, [40, 41]);
  }
});

test("adoption reports incomplete factory writer inventory and still requests evaluation", (t) => {
  for (const [factoryFiles, reason] of [
    [
      {
        ...files,
        ".repo-standards/selection.yaml":
          "accounts:\n  factory: factory[bot]\n  factory: other[bot]\n",
      },
      "Invalid accounts map",
    ],
    [
      {
        ...files,
        ".repo-standards/selection.yaml":
          'platform: github\n  accounts:\n    factory: "factory[bot]"\n',
      },
      "Invalid accounts map",
    ],
    [
      { ...files, ".repo-standards/selection.yaml": null },
      "Could not read complete .repo-standards/selection.yaml.",
    ],
    [
      {
        ...installedValidator,
        [checks]: files[checks],
        ".scriptorium/config.json": null,
      },
      "Could not read complete .scriptorium/config.json.",
    ],
    [
      {
        ...installedValidator,
        [checks]: files[checks],
        ".scriptorium/config.json":
          '{"triageResult":{"author":"factory[bot]","marker":"scriptorium:run"}}',
      },
      "The destination does not declare accounts.factory.",
    ],
  ]) {
    const scenario = adoption(t, {
      files: factoryFiles,
      issues: [issue(40, { author: factory })],
    });
    const result = run(scenario);
    assert.match(result.message, /Requested evaluations for #40\./);
    assert.match(
      result.message,
      /Factory writer inventory unavailable for #40\./,
    );
    assert.ok(result.message.includes(reason), result.message);
    assert.match(
      result.message,
      /Restore the account facts and run local adopt again/,
    );
    assert.doesNotMatch(
      result.message,
      /not applicable|without a Canon writer line/,
    );
    assert.deepEqual(scenario.readState().dispatches, [40]);
  }
});

test("runner inventory uses the destination's pinned runner account", (t) => {
  const ready = issue(40, {
    body: ticket,
    labels: page([{ name: "state:ready" }]),
  });
  const runnerFiles = {
    ...files,
    [checks]: '{"version":1,"checks":["PR metadata","Runner checks"]}',
  };
  const scenario = adoption(t, {
    files: runnerFiles,
    issues: [ready],
    comments: { 40: [legacyApproval(ready, 32, "runner[bot]")] },
    events: { 40: [readinessApplication] },
  });
  const unavailable = run(scenario, "runner");
  assert.match(
    unavailable.message,
    /Grant inventory incomplete for #40.*accounts\.runner/,
  );
  scenario.updateState({
    files: {
      ...runnerFiles,
      ".repo-standards/selection.yaml": "accounts:\n  runner: runner[bot]\n",
    },
  });
  const inspected = run(scenario, "runner");
  assert.match(inspected.message, /Readiness that does not carry over: none\./);
  assert.doesNotMatch(inspected.message, /Grant inventory incomplete/);
  scenario.updateState({
    files: {
      ...runnerFiles,
      ".repo-standards/selection.yaml":
        'accounts:\n  factory: "factory[bot]"\n  runner: "other-runner[bot]"\n',
    },
  });
  assert.match(run(scenario, "runner").message, /does not carry over: #40\./);
  scenario.updateState({
    files: {
      ...runnerFiles,
      ".repo-standards/selection.yaml": "accounts:\n  runner: [one, two]\n",
    },
  });
  assert.match(
    run(scenario, "runner").message,
    /Grant inventory incomplete for #40.*Invalid accounts map/,
  );
  assert.deepEqual(scenario.readState().dispatches ?? [], []);
});

test("body-mode grants need authenticated cutoff and source records", (t) => {
  const ready = issue(40, {
    body: ticket,
    labels: page([{ name: "state:ready" }]),
  });
  const cutoff = "c".repeat(40);
  const receipt = {
    format: "repo-canon/issue-contract-cutoff/v1",
    repository: "acme/widgets",
    complete: true,
    publicationFrozen: true,
    release: "v0.33.0",
    sha: "d".repeat(40),
    epoch: time,
    issues: [{ issue: ready.id, number: ready.number }],
  };
  const ledger = {
    "issues/40.json": {
      issue: ready.id,
      cutoff,
      migrated: false,
      retired: false,
      intake: null,
    },
  };
  const scenario = adoption(t, {
    files: {
      ...files,
      ".github/issue-contracts.json": JSON.stringify({ mode: "body", cutoff }),
    },
    issues: [ready],
    comments: { 40: [legacyApproval(ready, 32)] },
    events: { 40: [readinessApplication] },
    contractFiles: { "repo-canon/issue-contracts": ledger },
  });
  const absent = run(scenario);
  assert.match(absent.message, /does not carry over: none\./);
  assert.match(
    absent.message,
    /Grant inventory incomplete for #40.*cutoff receipt unavailable/i,
  );
  scenario.updateState({
    contractFiles: { [cutoff]: { "cutoff.json": receipt } },
  });
  const lostRecord = run(scenario);
  assert.match(lostRecord.message, /does not carry over: none\./);
  assert.match(
    lostRecord.message,
    /Grant inventory incomplete for #40.*source record unavailable/i,
  );
  scenario.updateState({
    contractFiles: {
      [cutoff]: { "cutoff.json": receipt },
      "repo-canon/issue-contracts": ledger,
    },
  });
  const restored = run(scenario);
  assert.match(restored.message, /does not carry over: none\./);
  assert.doesNotMatch(restored.message, /Grant inventory incomplete/);
  assert.deepEqual(scenario.readState().dispatches, [40, 40, 40]);
  assert.deepEqual(
    scenario
      .readState()
      .requests.filter((request) =>
        /^(PATCH|PUT|DELETE)|^POST .*\/comments/.test(request),
      ),
    [],
  );
});

test("dispatch transport failures stay unconfirmed before the batch deadline", (t) => {
  const scenario = adoption(t, {
    files,
    issues: [issue(40), issue(41), issue(42), issue(43), issue(44)],
    dispatchErrors: { 40: "timeout", 41: "disconnected", 42: 502, 43: 408 },
  });
  const result = run(scenario);
  assert.deepEqual(scenario.readState().dispatches, [40, 41, 42, 43, 44]);
  assert.match(result.message, /Requested evaluations for #44\./);
  assert.match(result.message, /Unconfirmed requests: #40, #41, #42, #43\./);
  assert.match(
    result.message,
    /Check for a fresh notice on each unconfirmed issue/,
  );
  assert.doesNotMatch(result.message, /Failed requests|deadline reached/);
});

test("adoption reports accepted and outstanding issues when the batch reaches its deadline", (t) => {
  const scenario = adoption(t, {
    files,
    issues: [
      issue(40),
      issue(41),
      issue(42, { labels: page([{ name: "state:ready" }]) }),
    ],
    expireOnDispatch: 41,
  });
  const result = run(scenario);
  assert.equal(result.status, "changed", result.message);
  assert.deepEqual(scenario.readState().dispatches, [40, 41]);
  assert.match(result.message, /Requested evaluations for #40\./);
  assert.match(result.message, /Outstanding issues: #41, #42\./);
  assert.match(result.message, /Unconfirmed requests: #41\./);
  assert.match(result.message, /Grant inventory incomplete for #42/);
  assert.match(
    result.message,
    /Check for a fresh notice.*before repeating its request/,
  );
});
