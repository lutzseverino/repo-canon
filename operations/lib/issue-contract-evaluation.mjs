import { readFileSync } from "node:fs";
import { pinnedFiles } from "../../.agents/skills/babysit/platform.mjs";
import {
  checkLocation,
  parseRequiredChecks,
  requiredChecksTarget,
} from "../../.agents/skills/babysit/required-checks.mjs";
import {
  attestationPayload,
  isFactoryTriageAuthor,
} from "../../scripts/issue-contract-sources.mjs";
import {
  contractSourceMode,
  requestContractEvaluation,
} from "../../scripts/issue-contract-store.mjs";
import {
  actionsValidatorLogin,
  inspectIssueContractGrant,
  parseFactoryTriageResult,
  readTrustedResultAccount,
} from "../../vendor/repo-canon/validate-issue-contract.mjs";
import {
  labelManagementRole,
  prepareGithubRepository,
  readOperationRequest,
  writeOperationResult,
} from "./github-operation.mjs";

const operation = "Open issue contract evaluation";
const recovery =
  "After the installed validator merges to default, run local adopt.";
const runnerRecovery =
  "Have the repository runner evaluate each affected issue via node vendor/repo-canon/validate.mjs <neutral-input.json> with its configured credential.";
const validatorFiles = {
  receiver: ".github/workflows/issue-contracts.yml",
  trigger: ".github/scripts/validate.mjs",
  command: "vendor/repo-canon/validate.mjs",
  validator: "vendor/repo-canon/validate-issue-contract.mjs",
  sources: "scripts/issue-contract-sources.mjs",
  store: "scripts/issue-contract-store.mjs",
};
const policyFiles = {
  requiredChecks: requiredChecksTarget,
  mode: ".github/issue-contracts.json",
  factory: ".scriptorium/config.json",
};

async function openIssues(connection) {
  const issues = await connection.issueTracker.issues({ state: "open" });
  return [
    ...new Map(
      issues
        .filter((issue) => issue.state === "open")
        .map((issue) => [issue.number, issue]),
    ).values(),
  ].sort((left, right) => left.number - right.number);
}

function issueList(numbers) {
  return numbers.map((number) => `#${number}`).join(", ") || "none";
}

function writerLinePresent(body) {
  const value = attestationPayload(body, "repo-canon:run");
  return (
    value?.format === "repo-canon/run/v1" &&
    Object.keys(value).length === 2 &&
    typeof value.run === "string" &&
    Boolean(value.run.trim())
  );
}

async function setup(request, phase) {
  const location = request.checks ?? "github";
  const probing = phase === "probes";
  if (location === "self-reported") {
    writeOperationResult(
      probing ? "ready" : "unchanged",
      `${operation} is not applicable at self-reported.`,
    );
    return;
  }
  const incomplete = (message) =>
    writeOperationResult(
      probing ? "not-ready" : "unchanged",
      `${operation} is incomplete. ${message}`,
    );
  const prepared = await prepareGithubRepository(request, operation);
  if (prepared.blocked) {
    incomplete(
      `Affected issues: all open issues. ${prepared.blocked} Run local adopt after resolving access.`,
    );
    return;
  }
  const { connection, connectionFor, identity, repository } = prepared;
  if (
    location === "github" &&
    !labelManagementRole.granted(repository.permissions ?? {})
  ) {
    incomplete(
      `Affected issues: all open issues in ${identity}. Use an account with ${labelManagementRole.access} for repository dispatch, then rerun local adopt.`,
    );
    return;
  }
  const paths =
    location === "github" ? { ...policyFiles, ...validatorFiles } : policyFiles;
  try {
    const snapshot = await pinnedFiles(connection, paths);
    const differs =
      location === "github" &&
      Object.entries(validatorFiles).some(
        ([key, path]) =>
          snapshot.files[key] !==
          readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"),
      );
    if (
      differs ||
      checkLocation(parseRequiredChecks(snapshot.files.requiredChecks)) !==
        location
    ) {
      const affected = await openIssues(connection);
      incomplete(
        `${snapshot.evidence} does not carry the installed validator at ${location}. Affected issues: ${issueList(affected.map(({ number }) => number))}. ${recovery}`,
      );
      return;
    }
    const sourceConfiguration =
      snapshot.files.mode === null
        ? { mode: "prepared" }
        : contractSourceMode(JSON.parse(snapshot.files.mode));
    if (!sourceConfiguration)
      throw new Error("Trusted issue-contract mode is invalid.");
    const triageResult =
      snapshot.files.factory === null
        ? null
        : parseFactoryTriageResult(snapshot.files.factory);
    if (probing) {
      writeOperationResult(
        "ready",
        `${operation} can inspect ${identity} at ${location}.`,
      );
      return;
    }
    const candidates = await openIssues(connection);
    const resultAccount =
      location === "runner" ? await readTrustedResultAccount(connection) : null;
    await evaluateOpenIssues(candidates, connection, snapshot, {
      sourceConfiguration,
      triageResult,
      sourceConnectionFor: connectionFor,
      validatorLogin: resultAccount?.login ?? actionsValidatorLogin,
      grantInspectionError:
        resultAccount &&
        (resultAccount.error ||
          (!resultAccount.configured &&
            "Configure the repository's runner result account.")),
      location,
    });
  } catch (error) {
    incomplete(
      `Affected issues: all open issues in ${identity} (inventory unavailable). ${error.message} Restore the required facts and run local adopt again.`,
    );
  }
}

async function evaluateOpenIssues(issues, connection, snapshot, options) {
  const regrants = [];
  const missingWriter = [];
  const unknownGrants = [];
  const requested = [];
  const failed = [];
  for (const issue of issues) {
    const { number } = issue;
    if (
      isFactoryTriageAuthor(issue.author?.login, options.triageResult) &&
      !writerLinePresent(issue.body)
    )
      missingWriter.push(number);
    if (!issue.labels.includes("state:ready")) continue;
    try {
      if (options.grantInspectionError)
        throw new Error(options.grantInspectionError);
      const grant = await inspectIssueContractGrant(connection, issue, options);
      if (grant.status !== "current") regrants.push(number);
    } catch (error) {
      unknownGrants.push(`#${number} (${error.message})`);
    }
  }
  if (options.location === "github") {
    for (const { number } of issues) {
      try {
        await requestContractEvaluation(connection, number, snapshot);
        requested.push(number);
      } catch (error) {
        failed.push(`#${number} (${error.message})`);
      }
    }
  }

  const affected = issueList(issues.map(({ number }) => number));
  const requests =
    options.location === "runner" && issues.length
      ? `Evaluation incomplete at runner. Affected issues: ${affected}. ${runnerRecovery}`
      : `Requested evaluations for ${issueList(requested)}.`;
  const message = [
    requests,
    failed.length &&
      `Evaluation incomplete. Failed requests: ${failed.join(", ")}. Resolve the dispatch failures and run local adopt again or request those issue evaluations directly.`,
    `Readiness that does not carry over: ${issueList(regrants)}.`,
    unknownGrants.length &&
      `Grant inventory incomplete for ${unknownGrants.join(", ")}. Restore the missing facts and repeat the inventory before hand re-grants.`,
    `Factory-opened issues without a Canon writer line: ${issueList(missingWriter)}.`,
  ]
    .filter(Boolean)
    .join(" ");
  writeOperationResult(requested.length ? "changed" : "unchanged", message);
}

export async function runIssueContractEvaluationSetup(phase) {
  try {
    await setup(readOperationRequest(operation, phase), phase);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
