#!/usr/bin/env node

import { setTimeout as wait } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { runtimeModule } from "./runtime/runtime-module.mjs";

const { factorySkipLabel } =
  /** @type {typeof import("../../../operations/lib/factory-labels.mjs")} */ (
    await import(runtimeModule("operations/lib/factory-labels.mjs"))
  );
const {
  readTrustedResultAccount,
  contractFootprint,
  footprintRefusal,
  issueContractResult,
  isSpecification,
  latestReadinessApplication,
  noticePrecedes,
  observedChangeId,
  readyLabels,
  readIssueContractVerdictObservation,
  readSpecificationFates,
  sourceReadCredentialName,
  specificationSourceConnections,
  stopLabels,
  supersessionRefusal,
  verdictFormat,
} =
  /** @type {typeof import("../../../vendor/repo-canon/validate-issue-contract.mjs")} */ (
    await import(runtimeModule("vendor/repo-canon/validate-issue-contract.mjs"))
  );
const { connectionFor, executedAsScript, pinnedFiles, requestTimeoutMs } =
  /** @type {typeof import("../babysit/platform.mjs")} */ (
    await import(runtimeModule(".agents/skills/babysit/platform.mjs"))
  );

// The validator binds one ready label; a companion carries no other state.
const [readyLabel] = readyLabels;
const triageLabel = "state:triage";

// Seam (deferred): Scriptorium configuration reads; consumers: 6; extraction proposed in https://github.com/lutzseverino/repo-canon/issues/967.
// The model label prefix this readiness needs, or null: only where the
// destination's installed factory rules apply and its factory configuration
// names this ready label. Both come from one pinned default-branch commit,
// independently of the checkout that supplies this command.
async function modelPolicy(connection) {
  try {
    const { files, evidence } = await pinnedFiles(connection, {
      rules: ".repo-standards/rules/factory-workflow.md",
      configuration: ".scriptorium/config.json",
    });
    if (files.rules === null) return null;
    const { labels, modelLabelPrefix } =
      JSON.parse(files.configuration ?? "null") ?? {};
    if (typeof labels?.ready !== "string" || !modelLabelPrefix?.trim?.())
      throw new Error(
        `${evidence}: .scriptorium/config.json names no ready label and model label prefix.`,
      );
    return labels.ready === readyLabel ? modelLabelPrefix : null;
  } catch (error) {
    throw new Error(
      `Could not establish factory applicability: ${error.message}`,
      { cause: error },
    );
  }
}

async function snapshot(connection, number, validatorLogin) {
  const tracker = connection.issueTracker;
  const issue = await tracker.issue(number);
  const comments = await tracker.comments(number);
  const events = await tracker.labelChanges(number);
  const result = issueContractResult(comments, validatorLogin);
  const { state } = result;
  const verdict = state?.format === verdictFormat ? state : null;
  const observed = observedChangeId(events, validatorLogin);
  const evaluated = verdict
    ? verdict.evaluation.observedEventId
    : (state?.observedEventId ?? state?.reviewEventId ?? null);
  let processed = observed === evaluated;
  if (verdict) checkVerdict(verdict);
  if (
    processed &&
    (verdict ||
      state?.format === "repo-canon/issue-contract-state/v2" ||
      state?.baseFormat === "repo-canon/issue-contract-state/v2")
  ) {
    const live = await readIssueContractVerdictObservation(
      connection,
      issue,
      comments,
      events,
      validatorLogin,
    );
    processed = verdict
      ? isDeepStrictEqual(verdict.observation, live)
      : state.observation === live.digest;
    if (processed && verdict?.contract.status === "valid") {
      const { source } = verdict.contract;
      const edit =
        source.type === "issue-body" && source.id === issue.nodeId
          ? live.bodyEdit
          : source.type === "comment"
            ? live.commentEdits.find(({ id }) => id === source.id)?.edit
            : null;
      if (!edit || !isDeepStrictEqual(source.edit, edit))
        throw new Error(
          "The verdict's selected source differs from the live source edit.",
        );
    }
  }
  return { issue, events, observed, processed, verdict, ...result };
}

// Preflight for a new grant: a malformed footprint or a superseded issue
// without a fate. The validator still judges the grant.
async function grantRefusal(
  repository,
  { issue, state, verdict },
  sourceConnectionFor,
) {
  const footprint = footprintRefusal(
    (verdict?.contract ?? state).kind,
    issue.body,
    repository,
  );
  if (footprint || !isSpecification(issue)) return footprint;
  const supersession = await readSpecificationFates({
    specification: { repository, number: issue.number },
    footprint: contractFootprint(issue.body, repository),
    sourceConnectionFor,
  });
  return supersessionRefusal(supersession, repository);
}

function parentNeedsReapply({ issue, events }, label) {
  if (
    !issue.subIssues.length ||
    !issue.linkTime ||
    !issue.labels.includes(label)
  )
    return false;
  const applied = events.findLast(
    (event) => event.label === label && event.action === "added",
  );
  return !applied || Date.parse(applied.time) <= Date.parse(issue.linkTime);
}

// Creates each required companion the repository lacks, keeping existing
// labels' metadata: model labels under the factory prefix and the skip label.
async function provisionLabels(connection, prefix, companions) {
  const requiredLabels = companions
    .filter((name) => prefix !== null && name.startsWith(prefix))
    .map((name) => ({
      name,
      color: "5319e7",
      description: `Factory model: ${name.slice(prefix.length)}`,
    }));
  if (prefix !== null && companions.includes(factorySkipLabel.name))
    requiredLabels.push(factorySkipLabel);
  if (!requiredLabels.length) return;
  const existing = await connection.issueTracker.labels();
  for (const definition of requiredLabels) {
    if (!existing.some((entry) => entry.name === definition.name))
      await connection.issueTracker.createLabel(definition);
  }
}

const revisionPattern = /^sha256:[a-f0-9]{64}$/;

function checkVerdict({ contract, grant, observation, evaluation }) {
  if (
    !["valid", "invalid", "absent"].includes(contract.status) ||
    (contract.status === "valid" &&
      (!revisionPattern.test(contract.revision) ||
        typeof contract.kind !== "string" ||
        !["issue-body", "comment"].includes(contract.source?.type) ||
        !contract.source.id ||
        !contract.source.edit?.id)) ||
    !["current", "absent", "stale", "refused", "withdrawn"].includes(
      grant.status,
    ) ||
    (grant.status === "current" &&
      (typeof grant.grantor !== "string" ||
        !grant.grantor ||
        grant.grantor !== grant.application?.actor ||
        grant.revision !== contract.revision ||
        !isDeepStrictEqual(grant.source, contract.source) ||
        grant.endedBy !== null)) ||
    !revisionPattern.test(observation.digest) ||
    !observation.bodyEdit?.id ||
    !Array.isArray(observation.commentEdits) ||
    !(
      evaluation.observedEventId === null ||
      typeof evaluation.observedEventId === "string"
    )
  )
    throw new Error("The validator's readiness verdict is malformed.");
}

function checkContract(current, revision) {
  if (!current.state)
    throw new Error(
      current.comment
        ? "The validator's contract result has an unknown format; update this command."
        : "The validator's contract revision notice is missing.",
    );
  const { status, revision: published } =
    current.verdict?.contract ?? current.state;
  if (status === "invalid" || status === "needs-attention")
    throw new Error(`Incomplete contract.\n${current.comment.body}`);
  if (!["valid", "awaiting-review", "approved"].includes(status))
    throw new Error(
      "The feedback does not report a complete contract awaiting review.",
    );
  if (published !== revision)
    throw new Error(
      "The reviewed revision differs from the current revision; review the current notice again.",
    );
}

function currentGrant({ issue, events, verdict, state }) {
  if (!issue.labels.includes(readyLabel)) return null;
  const application = latestReadinessApplication(issue, events);
  if (verdict?.grant.status === "current") {
    if (
      !application ||
      !isDeepStrictEqual(verdict.grant.application, application)
    )
      throw new Error(
        "The verdict's grant does not match the latest readiness application.",
      );
    return verdict.grant.grantor;
  }
  if (!verdict && state.status === "approved" && state.label === readyLabel) {
    if (
      state.reviewEventId !== application?.id ||
      state.reviewer !== application?.actor
    )
      throw new Error(
        "The validator's approval does not match the latest readiness application.",
      );
    return state.reviewer;
  }
  return null;
}

function reportGrant({ issue, verdict }, revision, grantor) {
  const report = `Issue #${issue.number}: ${readyLabel} approved at ${revision} by @${grantor}.`;
  const stops = verdict
    ? stopLabels.filter((label) => issue.labels.includes(label))
    : [];
  if (stops.length)
    throw new Error(
      `${report} Live stops hold readiness: ${stops.join(", ")}.`,
    );
  console.log(report);
  return 0;
}

function argumentsFor(argv) {
  const args = [...argv];
  let repository;
  const flag = args.indexOf("--repo");
  if (flag !== -1) {
    repository = args[flag + 1];
    args.splice(flag, 2);
  }
  const [issue, revision, ...companions] = args;
  const number = Number(issue);
  if (
    !/^[1-9]\d*$/.test(issue ?? "") ||
    !Number.isSafeInteger(number) ||
    !revisionPattern.test(revision ?? "") ||
    companions.some(
      (name) =>
        !name.trim() ||
        name.startsWith("--") ||
        name.startsWith("state:") ||
        name === "wontfix",
    ) ||
    (flag !== -1 && (!repository || repository.startsWith("--")))
  )
    throw new Error(
      "Usage: node ready.mjs <issue> <sha256:reviewed-revision> [companion-label ...] [--repo owner/name]",
    );
  return {
    number,
    revision,
    companions: [...new Set(companions)],
    repository,
  };
}

// The caller bounds this foreground wait. Reuse the validator's two-second
// timeline polling cadence; there is no invocation timeout here.
/**
 * @param {string[]} [argv]
 * @param {any} [connection]
 * @param {(milliseconds: number) => Promise<unknown>} [pause]
 * @param {() => number} [now]
 * @param {{ fetch?: typeof globalThis.fetch }} [options]
 */
export async function main(
  argv = process.argv.slice(2),
  connection,
  pause = wait,
  now = Date.now,
  { fetch } = {},
) {
  const args = argumentsFor(argv);
  connection ??= connectionFor(args.repository);
  const sourceConnectionFor = specificationSourceConnections(
    connection,
    connectionFor,
    {
      credential: process.env[sourceReadCredentialName],
      fetch,
      timeoutMs: requestTimeoutMs,
    },
  );
  const resultAccount = await readTrustedResultAccount(connection);
  try {
    return await applyReadiness(
      args,
      connection,
      pause,
      now,
      resultAccount.login,
      sourceConnectionFor,
    );
  } catch (error) {
    if (resultAccount.error)
      throw new Error(`${error.message}\n${resultAccount.error}`, {
        cause: error,
      });
    throw error;
  }
}

async function applyReadiness(
  args,
  connection,
  pause,
  now,
  validatorLogin,
  sourceConnectionFor,
) {
  const { number, revision, companions } = args;
  const prefix = await modelPolicy(connection);
  const tracker = connection.issueTracker;
  const isModel = (name) => prefix !== null && name.startsWith(prefix);
  let before;
  for (;;) {
    before = await snapshot(connection, number, validatorLogin);
    checkContract(before, revision);
    if (before.issue.state !== "open")
      throw new Error("Readiness requires an open issue.");
    if (
      !before.processed ||
      (before.issue.subIssues.length && !before.issue.linkTime)
    ) {
      await pause(2000);
      continue;
    }
    const missing = companions.filter(
      (name) => !before.issue.labels.includes(name),
    );
    const grantor = currentGrant(before);
    const renewParent = grantor && parentNeedsReapply(before, readyLabel);
    if (grantor && !renewParent && !missing.length)
      return reportGrant(before, revision, grantor);

    if (
      prefix !== null &&
      !before.issue.subIssues.length &&
      !isSpecification(before.issue) &&
      new Set([...before.issue.labels, ...companions].filter(isModel)).size !==
        1
    )
      throw new Error(
        `Factory agent readiness requires exactly one ${prefix} label in the resulting issue state; choose one and remove conflicting labels before retrying.`,
      );

    if (grantor && !renewParent) {
      await provisionLabels(connection, prefix, missing);
      await tracker.addLabels(number, missing);
      await pause(2000);
      continue;
    }
    if (!grantor && before.issue.labels.includes(readyLabel))
      throw new Error(
        before.verdict?.grant.reason ??
          "Readiness is already present; remove the stale attempt and review the revision notice again.",
      );
    if (
      !before.verdict &&
      !renewParent &&
      before.state.status !== "awaiting-review"
    )
      throw new Error(
        "The feedback does not report a complete contract awaiting review.",
      );

    // A grant follows the revision notice and the parent's latest link in a
    // strictly later second.
    const second = Math.floor(now() / 1000) * 1000;
    if (
      !noticePrecedes(
        before,
        new Date(second).toISOString().replace(".000Z", "Z"),
      ) ||
      Date.parse(before.issue.linkTime) >= second
    ) {
      await pause(2000);
      continue;
    }
    const refusal = await grantRefusal(
      connection.repository.path,
      before,
      sourceConnectionFor,
    );
    if (refusal) throw new Error(refusal);
    if (renewParent) {
      await tracker.removeLabel(number, readyLabel);
      await pause(2000);
      continue;
    }
    break;
  }
  await provisionLabels(connection, prefix, companions);
  await tracker.addLabels(number, [...companions, readyLabel]);
  // Only a new, validator-confirmed grant answers the triage stop.
  let removeTriage = before.issue.labels.includes(triageLabel);
  for (;;) {
    const current = await snapshot(connection, number, validatorLogin);
    checkContract(current, revision);
    if (current.issue.state !== "open")
      throw new Error("Readiness requires an open issue.");
    if (!current.processed || current.observed === before.observed) {
      await pause(2000);
      continue;
    }
    const reason =
      current.verdict?.grant.reason ?? current.state.rejectionReason;
    if (reason) throw new Error(reason);
    const grantor = currentGrant(current);
    if (!grantor)
      throw new Error(
        "The validator did not approve the latest readiness application.",
      );
    if (parentNeedsReapply(current, readyLabel))
      return applyReadiness(
        args,
        connection,
        pause,
        now,
        validatorLogin,
        sourceConnectionFor,
      );
    if (
      current.verdict &&
      removeTriage &&
      current.issue.labels.includes(triageLabel)
    ) {
      await tracker.removeLabel(number, triageLabel);
      removeTriage = false;
      await pause(2000);
      continue;
    }
    return reportGrant(current, revision, grantor);
  }
}

if (import.meta.main ?? executedAsScript(import.meta.url)) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
