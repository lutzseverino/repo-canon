import { stringify } from "yaml";
import assert from "node:assert/strict";
import test from "node:test";
import { contractWorld } from "./helpers/contract-world.mjs";
import { ticketBody, completeAgentBrief } from "./helpers/issue-contracts.mjs";
import {
  issueContractResult,
  contractCutoffInventory,
  readIssueContractObservation,
} from "../vendor/repo-canon/validate-issue-contract.mjs";

import { main as inspect } from "../scripts/issue-contract-cutoff.mjs";

const runner = "contract-runner[bot]";
const result = (world) =>
  issueContractResult(
    world.comments.map((comment) => ({
      ...comment,
      author: { login: comment.author },
    })),
    runner,
  ).state;
const createWorld = (options = {}) =>
  contractWorld({
    body: ticketBody,
    labels: ["state:triage"],
    validatorLogin: runner,
    runnerAccount: runner,
    ...options,
  });

// Each observation below crosses Postern's HTTP transport, including ledger
// storage and label events. No validator collaborator is replaced.
test("runner refusals retain the application until a person withdraws and reapplies ready", async () => {
  const world = createWorld();
  world.editBody(ticketBody, "reporter");
  await world.deliver();
  const revision = result(world).contract.revision;
  world.label("state:ready", "outsider");
  assert.deepEqual(await world.deliver(), [1]);
  const rejected = result(world);
  assert.equal(rejected.grant.status, "refused");
  assert.equal(world.issue.labels.includes("state:ready"), true);
  world.comment("Check the same contract again.", "reporter");
  await world.deliver();
  assert.equal(
    result(world).evaluation.observedEventId,
    rejected.evaluation.observedEventId,
  );
  assert.deepEqual(result(world).grant, rejected.grant);
  world.unlabel("state:ready", "maintainer");
  await world.deliver();
  world.label("state:ready", "maintainer");
  await world.deliver();
  assert.equal(result(world).grant.status, "current");
  assert.equal(result(world).grant.revision, revision);
  assert.deepEqual(result(world).observedStops, ["state:triage"]);
  assert.deepEqual(world.issue.labels, ["state:triage", "state:ready"]);
});

test("body-mode runner results exclude their own feedback and retain the saved notice author", async () => {
  const world = createWorld({
    runnerAccount: "Contract-Runner[bot]",
    sourceConfiguration: { mode: "body", cutoff: "a".repeat(40) },
  });
  world.editBody(ticketBody, "reporter");
  await world.deliver();
  world.comment("Confirm this revision.", "reporter");
  await world.deliver();
  const state = result(world);
  assert.equal(state.format, "repo-canon/issue-contract-state/v5");
  const connection = world.connectionAs("maintainer");
  const issue = await connection.issueTracker.issue(42);
  const comments = await connection.issueTracker.comments(42);
  const events = await connection.issueTracker.labelChanges(42);
  assert.equal(
    state.observation.digest,
    await readIssueContractObservation(
      connection,
      issue,
      comments,
      events,
      "Contract-Runner[bot]",
    ),
  );
  assert.notEqual(
    state.observation.digest,
    await readIssueContractObservation(connection, issue, comments, events),
  );
  assert.equal(
    world.files.get("issues/42.json").value.notice.user.login,
    runner,
  );
  // Retain the original publication when replaceable live feedback disappears.
  const publishedAt = state.contract.publishedAt;
  world.comments.splice(0);
  world.wait(5);
  world.comment("Recover the deleted result.", "reporter");
  await world.deliver();
  assert.equal(result(world).contract.publishedAt, publishedAt);
  assert.equal(
    world.comments.filter(({ author }) => author === runner).length,
    1,
  );
  assert.equal(
    world.requests.some(({ path }) => path.includes("/actions/variables/")),
    false,
  );

  let output;
  const log = console.log;
  console.log = (value) => {
    output = value;
  };
  try {
    await inspect(
      ["inspect", "--repo", "owner/repo", "--issue", "42"],
      () => connection,
    );
  } finally {
    console.log = log;
  }
  assert.ok(
    world.requests.every(({ path }) => !path.includes("/actions/variables/")),
  );
  const inspection = JSON.parse(output);
  assert.equal(inspection.result.current, true);
  assert.equal(
    inspection.result.state.contract.revision,
    state.contract.revision,
  );
  assert.deepEqual(inspection.resultAccount, {
    login: "Contract-Runner[bot]",
    configured: true,
    error: null,
  });
});

test("cutoff inventory retains only the trusted runner's legacy notice", async () => {
  for (const [runnerAccount, login] of [
    ["Contract-Runner[bot]", "Contract-Runner[bot]"],
    [runner, runner],
  ]) {
    const world = contractWorld({ validatorLogin: runner, runnerAccount });
    world.comment(completeAgentBrief, "reporter");
    await world.deliver();
    const ownNotice = world.comments.find(({ author }) => author === runner);
    assert.ok(ownNotice);
    world.comment(ownNotice.body, "contract-runner2[bot]");
    world.comment(ownNotice.body, "contract-runner");
    const inventory = await contractCutoffInventory(
      world.connectionAs("maintainer"),
    );
    assert.deepEqual(inventory.resultAccount, {
      login,
      configured: true,
      error: null,
    });
    assert.equal(inventory.issues[0].legacy.notice.id, ownNotice.id);
    assert.ok(
      world.requests.every(({ path }) => !path.includes("/actions/variables/")),
    );
  }
});

test("both cutoff readers refuse missing or malformed runner declarations", async () => {
  for (const selection of [
    "platform: github\n",
    "accounts:\n  runner: [runner]\n",
  ]) {
    const world = createWorld({ selection });
    const connection = world.connectionAs("maintainer");
    await assert.rejects(
      () => inspect(["inspect", "--repo", "owner/repo"], () => connection),
      /accounts(?:\.runner| map).*selection\.yaml/,
    );
    await assert.rejects(
      () => contractCutoffInventory(connection),
      /accounts(?:\.runner| map).*selection\.yaml/,
    );
    assert.ok(
      world.requests.every(({ path }) => !path.includes("/actions/variables/")),
    );
  }
});

test("cutoff inventory accepts platform logins serialized by Repository Standards", async () => {
  for (const login of [
    "TrUe",
    "0O32",
    "true",
    "1e-4",
    "0xFF",
    "factory_account[bot]",
  ]) {
    const selection = stringify({
      platform: "github",
      checks: "runner",
      accounts: { runner: login },
    });
    const world = createWorld({ selection });
    const inventory = await contractCutoffInventory(
      world.connectionAs("maintainer"),
    );
    assert.equal(inventory.resultAccount.login, login);
  }
});
