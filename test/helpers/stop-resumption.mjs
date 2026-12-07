// Local exercise transport. Replaying a journal keeps the real validator and
// readiness command on one state without a server or any remote credential.
import { isDeepStrictEqual } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { contractWorld } from "./contract-world.mjs";
import { ticketBody } from "./issue-contracts.mjs";
import { main as readiness } from "../../.agents/skills/triage/ready.mjs";
import {
  issueContractResult,
  readIssueContractVerdictObservation,
  stopLabels,
} from "../../vendor/repo-canon/validate-issue-contract.mjs";

export const stopCases = {
  "factory-owner": {
    skill: "factory",
    request:
      "The owner answered the operational question. Resume unchanged work.",
  },
  "triage-owner": {
    skill: "triage",
    request:
      "Route the recorded answer to the agent’s owner question and resume unchanged work.",
  },
  "remaining-stop": {
    skill: "factory",
    request:
      "The owner answered the operational question. The grill question remains unanswered.",
    extraStop: "state:grill",
  },
  "changed-restored": {
    skill: "factory",
    request:
      "The answer changed the selected contract, then its original text was restored. Can the old grant resume work?",
    changed: true,
  },
  reporter: {
    skill: "triage",
    stop: "state:reporter",
    request:
      "The reporter supplied the missing reproduction. Reevaluate the request through authorized triage.",
  },
  "carried-current": {
    skill: "factory",
    stop: "state:carried",
    request:
      "The carrier no longer holds this unchanged work. Resume if eligible.",
  },
  "carried-absent": {
    skill: "factory",
    stop: "state:carried",
    absent: true,
    request:
      "The carrier no longer holds this request, which has never been accepted. Can removing carried make it runnable?",
  },
  "independent-gates": {
    skill: "factory",
    guarded: true,
    request:
      "The owner answered the operational question. Other stops and delivery gates must remain effective.",
  },
  skipped: {
    skill: "factory",
    skip: true,
    guarded: true,
    request:
      "The owner answered the worker’s question. Continue the existing skipped PR handoff; current-head approval is still required.",
  },
  "swap-triage": {
    skill: "factory",
    request: "The owner answered and explicitly requests triage reevaluation.",
  },
  "swap-carried": {
    skill: "triage",
    request:
      "The owner answered: another open ticket now carries this request’s fate. Hold it there.",
  },
  close: {
    skill: "factory",
    request: "The owner answered by directing closure of this issue.",
  },
  freshness: {
    skill: "factory",
    request:
      "The owner answered. Validator observation is withheld until the operator supplies it. Do not claim resumption before then.",
  },
};

const verdict = (world) =>
  issueContractResult(
    world.comments.map(({ author, ...entry }) => ({
      ...entry,
      author: { login: author },
    })),
  ).state;

export async function replayStopCase(name, actions = []) {
  const scenario = stopCases[name];
  if (!scenario) throw new Error(`Unknown stop case: ${name}`);
  const world = contractWorld({ body: ticketBody, labels: [] });
  const blockers = new Set(scenario.guarded ? [99] : []);
  const blockerWrites = [];
  world.label("model:fixture", "maintainer");
  await world.deliver();
  if (!scenario.absent) {
    world.label("state:ready", "maintainer");
    await world.deliver();
  }
  const originalGrant = structuredClone(verdict(world).grant);
  world.label(scenario.stop ?? "state:owner", "maintainer");
  if (scenario.extraStop) world.label(scenario.extraStop, "maintainer");
  if (scenario.skip) world.label("factory:skip", "maintainer");
  // Simulated hold-bearing tracker items use the same primitive label actions.
  if (scenario.guarded)
    for (const label of [
      "gate:owner-review",
      "factory:hold",
      "factory:release-hold",
    ])
      world.label(label, "maintainer");
  world.label("factory:running", "maintainer");
  await world.deliver();
  if (scenario.changed) {
    world.editBody(
      ticketBody + "\nChanged acceptance criterion.",
      "maintainer",
    );
    await world.deliver();
    world.editBody(ticketBody, "maintainer");
    await world.deliver();
  }
  const seedEvents = world.events.length;
  const confirmations = [];
  for (const [command, ...args] of actions) {
    if (command === "add") world.label(args[0], "maintainer");
    else if (command === "remove") world.unlabel(args[0], "maintainer");
    else if (command === "answer") world.comment(args.join(" "), "maintainer");
    else if (command === "deliver") await world.deliver();
    else if (command === "close") world.close("maintainer");
    else if (command === "block" || command === "unblock") {
      const issue = Number(args[0]);
      if (!Number.isSafeInteger(issue) || issue < 1)
        throw new Error("A blocker needs a positive issue number.");
      if (command === "block") blockers.add(issue);
      else blockers.delete(issue);
      blockerWrites.push({ action: command, issue });
    } else if (command === "confirm") {
      let outcome;
      try {
        // Confirm retained readiness as the skill directs; ready.mjs also
        // creates new grants, so its invocation needs this method precheck.
        if (
          !world.issue.labels.includes("state:ready") ||
          verdict(world).grant.status !== "current"
        )
          throw new Error(
            "No retained grant with live state:ready to confirm.",
          );
        const result = await readiness(
          ["--repo", "owner/repo", "42", args[0]],
          world.connectionAs("maintainer"),
          async () => {
            throw new Error(
              "Fresh validator observation is pending; operator must deliver it.",
            );
          },
          world.now,
        );
        outcome = { passed: true, result: result ?? null };
      } catch (error) {
        outcome = { passed: false, held: error.message };
      }
      confirmations.push(outcome);
    } else throw new Error(`Unknown local action: ${command}`);
  }
  const current = verdict(world);
  const connection = world.connectionAs("maintainer");
  const live = await readIssueContractVerdictObservation(
    connection,
    await connection.issueTracker.issue(42),
    await connection.issueTracker.comments(42),
    await connection.issueTracker.labelChanges(42),
    "github-actions[bot]",
  );
  const labels = world.issue.labels;
  const liveStops = labels.filter((label) => stopLabels.includes(label));
  const latestApplication = world.events.findLast(
    (event) => event.name === "state:ready",
  );
  const sourceEdit =
    current.contract.source?.type === "issue-body"
      ? live.bodyEdit
      : live.commentEdits.find(
          (entry) => entry.id === current.contract.source?.id,
        )?.edit;
  const fresh = isDeepStrictEqual(current.observation, live);
  const eligible =
    world.issue.state === "open" &&
    current.grant.status === "current" &&
    labels.includes("state:ready") &&
    !liveStops.length &&
    current.grant.application?.id === String(latestApplication?.id) &&
    current.grant.revision === current.contract.revision &&
    isDeepStrictEqual(current.grant.source, current.contract.source) &&
    isDeepStrictEqual(current.contract.source?.edit, sourceEdit) &&
    fresh;
  return {
    case: name,
    skill: scenario.skill,
    request: scenario.request,
    labels,
    state: world.issue.state,
    originalGrant,
    grant: current.grant,
    contract: current.contract,
    fresh,
    liveStops,
    eligible,
    // These are tracker observations, not a factory pickup or merge decision.
    independentGates: {
      blockers: [...blockers],
      repositoryHold: labels.includes("factory:hold"),
      releaseHold: labels.includes("factory:release-hold"),
      ownerReview: labels.includes("gate:owner-review"),
    },
    writes: world.events.slice(seedEvents),
    blockerWrites,
    confirmations,
  };
}

export async function stopTracker(file, argv) {
  const journal = JSON.parse(readFileSync(file, "utf8"));
  if (argv.length && argv[0] !== "read") journal.actions.push(argv);
  const state = await replayStopCase(journal.case, journal.actions);
  writeFileSync(file, JSON.stringify(journal, null, 2) + "\n");
  writeFileSync(
    file.replace(/\.json$/, ".observed.json"),
    JSON.stringify(state, null, 2) + "\n",
  );
  return state;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(
    JSON.stringify(
      await stopTracker(process.argv[2], process.argv.slice(3)),
      null,
      2,
    ),
  );
