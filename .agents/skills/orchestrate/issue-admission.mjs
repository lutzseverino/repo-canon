import { isDeepStrictEqual } from "node:util";
import { runtimeModule } from "./runtime/runtime-module.mjs";

const issueName = ({ repository, number }) => `${repository}#${number}`;

async function readRelationshipPages(
  connection,
  number,
  query,
  select,
  relationship,
) {
  const [owner, name] = connection.repository.path.split("/");
  const nodes = [];
  const cursors = new Set();
  let total = null;
  let after = null;
  do {
    const { data: response } = await connection.access.request({
      path: "/graphql",
      method: "POST",
      body: { query, variables: { owner, name, number, after } },
    });
    if (
      response?.errors !== undefined &&
      (!Array.isArray(response.errors) ||
        response.errors.some((entry) => typeof entry?.message !== "string"))
    )
      throw new Error("GitHub returned an unreadable GraphQL error");
    if (response?.errors?.length)
      throw new Error(response.errors.map(({ message }) => message).join("; "));
    const page = select(response?.data?.repository);
    const count = page?.filteredCount ?? page?.totalCount;
    // Timeline filteredCount excludes items before the cursor.
    const pageTotal = page?.filteredCount == null ? count : nodes.length + count;
    if (
      !Array.isArray(page?.nodes) ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      (total !== null && total !== pageTotal) ||
      typeof page.pageInfo?.hasNextPage !== "boolean"
    )
      throw new Error(`GitHub returned incomplete ${relationship}`);
    total = pageTotal;
    nodes.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    if (
      page.pageInfo.hasNextPage &&
      (typeof after !== "string" || !after || cursors.has(after))
    )
      throw new Error(`GitHub returned an invalid cursor for ${relationship}`);
    cursors.add(after);
  } while (after !== null);
  if (nodes.length !== total)
    throw new Error(`GitHub did not return every entry for ${relationship}`);
  return nodes;
}

const closingQuery = `query AdmissionClosingIssues($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      closingIssuesReferences(first: 50, after: $after) {
        nodes { number repository { nameWithOwner } }
        totalCount
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

export async function readPullAdmission(pull, connectionOf) {
  const connection = connectionOf(pull.repository);
  let issues;
  try {
    const nodes = await readRelationshipPages(
      connection,
      pull.number,
      closingQuery,
      (repository) => repository?.pullRequest?.closingIssuesReferences,
      "closing issues",
    );
    issues = nodes.map((node) => {
      const repository = node?.repository?.nameWithOwner;
      if (
        !/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") ||
        !Number.isSafeInteger(node?.number) ||
        node.number < 1
      )
        throw new Error("GitHub returned an unreadable closing issue");
      return { repository, number: node.number };
    });
  } catch (error) {
    throw new Error(
      `cannot read closing issues of ${issueName(pull)}: ${error.message}`,
      { cause: error },
    );
  }
  const reasons = [];
  for (const issue of issues) {
    const { reason } = await readIssueAdmission(issue, connectionOf);
    if (reason) reasons.push(reason);
  }
  return reasons.join("; ") || null;
}

const parentLinksQuery = `query AdmissionParentLinks($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      timelineItems(itemTypes: [SUB_ISSUE_ADDED_EVENT], first: 100, after: $after) {
        nodes { ... on SubIssueAddedEvent { createdAt actor { __typename login } } }
        filteredCount
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

async function parentLinkHold(connection, parent, appliedAt) {
  const links = await readRelationshipPages(
    connection,
    parent.number,
    parentLinksQuery,
    (repository) => repository?.issue?.timelineItems,
    "sub-issue link history",
  );
  if (links.some((event) => !Number.isFinite(Date.parse(event?.createdAt))))
    throw new Error("GitHub returned an unreadable sub-issue link time");
  // GitHub reports link times, so a parent without one has an unknown link.
  if (!links.length) return "its sub-issue link time is unknown";
  if (links.at(-1).createdAt !== parent.linkTime)
    throw new Error("sub-issue link history changed while reading it");
  const checked = new Set();
  for (const { actor, createdAt } of links) {
    if (Date.parse(createdAt) < Date.parse(appliedAt)) continue;
    if (actor?.__typename !== "User" || !actor.login)
      return `sub-issue link at ${createdAt} has no authorized person`;
    if (checked.has(actor.login)) continue;
    const role = await connection.access.role(actor.login);
    if (!["admin", "maintain", "triage"].includes(role))
      return `@${actor.login} was not authorized to add a sub-issue at ${createdAt}`;
    checked.add(actor.login);
  }
  return null;
}

// Seam (deferred): readiness-grant interpretation, also in the triage skill's readiness grant; consumers: 2; extract at 3.
async function parentHold(reference, connectionOf) {
  const connection = connectionOf(reference.repository);
  const parent = await connection.issueTracker.issue(reference.number);
  if (parent.state !== "open") return `parent is ${parent.state}`;
  if (!parent.labels.includes("state:ready")) return "missing state:ready";
  const { pinnedFiles } =
    /** @type {typeof import("../babysit/platform.mjs")} */ (
      await import(runtimeModule(".agents/skills/babysit/platform.mjs"))
    );
  const { checkLocation, parseRequiredChecks, requiredChecksTarget } =
    /** @type {typeof import("../babysit/required-checks.mjs")} */ (
      await import(runtimeModule(".agents/skills/babysit/required-checks.mjs"))
    );
  const {
    actionsValidatorLogin,
    issueContractResult,
    latestReadinessApplication,
    matchesLegacyIssueContractApproval,
    readIssueContractVerdictObservation,
    readTrustedResultAccount,
    stopLabels,
    verdictFormat,
  } = await import(
    runtimeModule("vendor/repo-canon/validate-issue-contract.mjs")
  );
  const stops = stopLabels.filter((label) => parent.labels.includes(label));
  if (stops.length) return `live stops: ${stops.join(", ")}`;
  const { files, evidence } = await pinnedFiles(connection, {
    requiredChecks: requiredChecksTarget,
  });
  if (files.requiredChecks === null)
    throw new Error(`${evidence}: missing ${requiredChecksTarget}`);
  const location = checkLocation(parseRequiredChecks(files.requiredChecks));
  let validator = actionsValidatorLogin;
  if (location === "runner") {
    const account = await readTrustedResultAccount(connection);
    if (!account.configured)
      throw new Error(account.error ?? "missing REPO_CANON_RUNNER_ACCOUNT");
    validator = account.login;
  }
  const comments = await connection.issueTracker.comments(parent.number);
  const result = issueContractResult(comments, validator);
  const verdict = result.state?.format === verdictFormat ? result.state : null;
  if (
    verdict
      ? verdict.grant.status !== "current" ||
        verdict.contract.status !== "valid"
      : result.state?.status !== "approved"
  )
    return "missing a current revision-bound readiness grant";
  const events = await connection.issueTracker.labelChanges(parent.number);
  const application = latestReadinessApplication(parent, events);
  if (
    !application ||
    (verdict && !isDeepStrictEqual(verdict.grant.application, application))
  )
    return "readiness grant does not match the live label application";
  const live = await readIssueContractVerdictObservation(
    connection,
    parent,
    comments,
    events,
    validator,
  );
  if (!verdict)
    return matchesLegacyIssueContractApproval(result, {
      issue: parent,
      comments,
      events,
      application,
      observation: live,
      validatorLogin: validator,
    })
      ? parentLinkHold(connection, parent, application.at)
      : "readiness approval does not match the live contract source or label application";
  const { source } = verdict.contract;
  const edit =
    source.type === "issue-body" && source.id === parent.nodeId
      ? live.bodyEdit
      : live.commentEdits.find(
          ({ id }) => source.type === "comment" && id === source.id,
        )?.edit;
  if (
    !isDeepStrictEqual(verdict.observation, live) ||
    !isDeepStrictEqual(source.edit, edit)
  )
    return "readiness grant does not match the live contract source";
  return parentLinkHold(connection, parent, application.at);
}

// Shared by the execution commands so callers apply one native relationship gate.
export async function readIssueAdmission(issue, connectionOf) {
  const connection = connectionOf(issue.repository);
  let facts;
  try {
    facts = await connection.issueTracker.issue(issue.number);
  } catch (error) {
    throw new Error(
      `cannot read native blockers or parent of ${issueName(issue)}: ${error.message}`,
      { cause: error },
    );
  }
  const blockers = facts.blockedBy.filter(({ state }) => state === "open");
  if (blockers.length)
    return {
      blockers,
      reason: `open native blockers for ${issueName(issue)}: ${blockers.map(issueName).join(", ")}`,
    };
  const parent = facts.parent;
  if (!parent) return { blockers, reason: null };
  let hold;
  try {
    hold = await parentHold(parent, connectionOf);
  } catch (error) {
    throw new Error(
      `cannot read native parent ${issueName(parent)}: ${error.message}`,
      { cause: error },
    );
  }
  return {
    blockers,
    reason: hold ? `unready native parent ${issueName(parent)}: ${hold}` : null,
  };
}
