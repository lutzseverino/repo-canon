import { holdingReview, readReview } from "./review-outcome.mjs";
import { ownerGates } from "./owner-gates.mjs";
import { pages, requestData } from "./platform.mjs";
import { runtimeModule } from "./runtime-module.mjs";
import { LandingStop } from "./land-deadline.mjs";

const { marked } =
  /** @type {typeof import("../../../vendor/marked/marked.esm.js")} */ (
    await import(runtimeModule("vendor/marked/marked.esm.js"))
  );

const { evaluatePullRequestMetadata } =
  /** @type {typeof import("../../../.github/scripts/validate-pr-metadata.mjs")} */ (
    await import(runtimeModule(".github/scripts/validate-pr-metadata.mjs"))
  );

export function validateDeliveryBody(pull) {
  const { errors } = evaluatePullRequestMetadata(pull);
  if (errors.length)
    throw new LandingStop(
      "failed",
      `Edited PR metadata failed: ${errors.join(" ")}`,
      pull.url,
    );
}

// Use Markdown to locate the real headings, then work on the original lines.
function deliverySection(body) {
  const normalized = body.replace(/\r\n?/g, "\n");
  const original = body.match(/[^\r\n]*(?:\r\n|\n|\r|$)/g);
  let offset = 0;
  let section = "";
  let start;
  let end;
  let seen = false;
  for (const token of marked.lexer(normalized)) {
    const location = normalized.indexOf(token.raw, offset);
    if (location < 0)
      throw new LandingStop(
        "owner",
        "The PR's Markdown could not be located without changing its bytes.",
      );
    offset = location + token.raw.length;
    if (token.type !== "heading") continue;
    const line = normalized.slice(0, location).split("\n").length - 1;
    if (start !== undefined && end === undefined && token.depth <= 3)
      end = line;
    if (token.depth <= 2) section = token.depth === 2 ? token.text : "";
    if (
      token.depth === 3 &&
      token.text === "Delivery" &&
      section === "Evidence"
    ) {
      if (seen)
        throw new LandingStop(
          "owner",
          "The PR has multiple Delivery subsections.",
        );
      seen = true;
      start = line + 1;
      end = undefined;
    }
  }
  if (start === undefined)
    throw new LandingStop(
      "owner",
      "Add a Delivery subsection under Evidence before landing.",
    );
  return { original, start, end: end ?? original.length };
}

const field = (name) => new RegExp(`^(?:- \\*\\*${name}:\\*\\*)[ \\t]+`);
const lineEnd = /(?:\r\n|\r|\n)$/;
const code = (value) => {
  const ticks = "`".repeat(
    Math.max(0, ...(value.match(/`+/g) ?? []).map((run) => run.length)) + 1,
  );
  return `${ticks}${value.includes("`") ? ` ${value} ` : value}${ticks}`;
};
const markdown = (value) => value.replace(/[\\[\]<>*_]/g, "\\$&");
const checksPage = (pull) => `${pull.url}/checks`;

export function deliveryBody(
  pull,
  configuration,
  validation,
  command,
  updates,
) {
  const { original, start, end } = deliverySection(pull.body);
  const fields = Object.fromEntries(
    ["Head", "Required checks", "Validation", "Findings"].map((name) => {
      const match = original
        .slice(start, end)
        .map((line, index) => (field(name).test(line) ? start + index : -1))
        .filter((index) => index >= 0);
      if (match.length !== 1)
        throw new LandingStop(
          "owner",
          `Delivery needs exactly one ${name} field.`,
        );
      return [name, match[0]];
    }),
  );
  const checkLines = configuration.requiredChecks.map((name) => {
    const found = validation.checks.filter((check) => check.name === name);
    return found
      .map((check) => {
        const target = /^https:\/\/[^\s<>]+$/.test(check.link ?? "")
          ? check.link
          : checksPage(pull);
        return `[${markdown(name)}](<${target}>) ${check.state === "pass" ? "passed" : check.state}`;
      })
      .join(", ");
  });
  const put = (name, value) => {
    const index = fields[name];
    const line = original[index];
    original[index] =
      `${field(name).exec(line)[0]}${value}${lineEnd.exec(line)?.[0] ?? ""}`;
  };
  put("Head", pull.headCommit);
  put(
    "Required checks",
    `${checkLines.join(", ")} · github · ${code(command.replace(/\s*\r?\n\s*/g, " "))} · declaration ${configuration.revision}`,
  );
  if (updates.length) {
    let lastValidationLine = fields.Validation;
    while (
      lastValidationLine + 1 < end &&
      /^ {2,}\S/.test(original[lastValidationLine + 1])
    )
      lastValidationLine++;
    const ending = lineEnd.exec(original[lastValidationLine])?.[0];
    const separator =
      ending ?? lineEnd.exec(original[fields.Validation])?.[0] ?? "\n";
    const sentences = updates.map(
      (head) =>
        `  Patch identity verified for this branch update and local validation passed on ${head}.`,
    );
    const append =
      (ending ? "" : separator) + sentences.join(separator) + (ending ?? "");
    original.splice(lastValidationLine + 1, 0, append);
  }
  return original.join("");
}

export async function prRevision(connection, pull) {
  const [owner, name] = connection.repository.path.split("/");
  const response = await requestData(connection, {
    method: "POST",
    path: "/graphql",
    body: {
      query: `query BabysitDeliveryRevision($owner: String!, $name: String!, $number: Int!) {
        repository(owner: $owner, name: $name) { pullRequest(number: $number) {
          headRefOid title body isDraft lastEditedAt editor { login }
          userContentEdits(first: 1) { totalCount nodes { id editedAt deletedAt } }
        } }
      }`,
      variables: { owner, name, number: pull.number },
    },
  });
  const one = response?.data?.repository?.pullRequest;
  const edits = one?.userContentEdits;
  const edit = edits?.nodes?.[0];
  if (one?.headRefOid && one.headRefOid !== pull.headCommit)
    throw new LandingStop(
      "review-needed",
      "PR head changed. Review the live head.",
    );
  if (
    response?.errors?.length ||
    one?.headRefOid !== pull.headCommit ||
    one.body !== pull.body ||
    one.title !== pull.title ||
    !Number.isSafeInteger(edits?.totalCount) ||
    edits.totalCount < 0 ||
    !Array.isArray(edits.nodes) ||
    typeof one.isDraft !== "boolean" ||
    (one.lastEditedAt === null
      ? edits.nodes.length !== 0 || edits.totalCount !== 0
      : edits.nodes.length !== 1 ||
        edits.totalCount < 1 ||
        !Number.isFinite(Date.parse(one.lastEditedAt)) ||
        !edit?.id ||
        edit.deletedAt !== null ||
        edit.editedAt !== one.lastEditedAt)
  )
    throw new LandingStop(
      "owner",
      "The PR body or its exact edit identity could not be confirmed.",
    );
  if (one.isDraft)
    throw new LandingStop(
      "review-needed",
      "The PR is a draft. The reviewer must authorize delivery.",
    );
  return {
    id: edit?.id ?? null,
    editedAt: one.lastEditedAt,
    count: edits.totalCount,
    editor: one.editor?.login,
  };
}

// Fresh workflow creation and the edit identity bind the check to the
// refreshed description. An earlier run's later attempt is insufficient.
export function metadataEvidence(validation, previousRuns, edit, pull) {
  const metadataWorkflow = ".github/workflows/pr-metadata.yml";
  const candidates = validation.latestRuns.filter(
    (run) =>
      !previousRuns.has(run.id) &&
      run.event === "pull_request_target" &&
      run.path?.split("@")[0] === metadataWorkflow &&
      run.head_sha === pull.headCommit &&
      (!edit.editor || run.actor?.login === edit.editor) &&
      Date.parse(run.created_at) >= Date.parse(edit.editedAt) &&
      (!run.pull_requests?.length ||
        run.pull_requests.some(
          (reference) => reference.number === pull.number,
        )),
  );
  for (const run of candidates) {
    const check = validation.checks.find(
      (item) =>
        item.name === "PR metadata" &&
        item.link?.includes(`/runs/${run.id}/job`) &&
        item.state === "pass" &&
        validation.rollup.some(
          (raw) =>
            raw.__typename === "CheckRun" &&
            raw.detailsUrl === item.link &&
            raw.name === item.name &&
            raw.status === "COMPLETED" &&
            raw.conclusion === "SUCCESS",
        ),
    );
    if (run.status === "completed" && run.conclusion === "success" && check)
      return check.link;
  }
}

const standing = (review) =>
  review.submittedAt &&
  review.author?.login &&
  !["PENDING", "DISMISSED"].includes(review.state);
const designation =
  /\b(?:owner[ -]review(?:\s+(?:is\s+)?required|\s+designation|\s+requirement|\*{0,2}:)|gate:owner-review|designated owner (?:review|approval)|requires? (?:an? |the )?owner(?:'s)? (?:review|approval)|owner approval (?:source|required))\b|\*\*Owner review:\*\*/im;
const ownerStates = new Set(["state:owner", "state:grill", "state:reporter"]);
const isOwnerQuestion = (comment) =>
  /^👤\s+\*\*/u.test(comment.body ?? "") &&
  comment.author_association !== "OWNER";
const relatedIssues = (pull) => {
  const sections = marked.lexer(pull.body);
  const start = sections.findIndex(
    (token) =>
      token.type === "heading" &&
      token.depth === 2 &&
      /^Related issue$/i.test(token.text),
  );
  if (start < 0) return [];
  const related = [];
  for (const token of sections.slice(start + 1)) {
    if (token.type === "heading" && token.depth <= 2) break;
    const ownRepository = pull.repository.replace(/[.]/g, "\\.");
    for (const match of token.raw.matchAll(
      new RegExp(
        `(?:https://github\\.com/${ownRepository}/issues/|(?<![\\w/])#)([1-9]\\d*)\\b`,
        "gi",
      ),
    ))
      related.push(Number(match[1]));
  }
  return related;
};

export async function reviewEvidence(
  connection,
  pull,
  original,
  carried,
  { requireApproval = true } = {},
) {
  const descriptor = `/repos/${connection.repository.path}`;
  const { issues, gates } = await ownerGates(
    connection,
    pull.number,
    relatedIssues(pull),
  );
  if (gates.length)
    throw new LandingStop(
      "held",
      `Live gate: ${gates.join(", ")}. Resume after clearance.`,
    );
  const reviews = (await connection.pullRequests.reviews(pull.number)).filter(
    standing,
  );
  const source = reviews.find((review) => String(review.id) === original.id);
  if (
    !source ||
    source.commit !== original.head ||
    !holdingReview(source.body, original.head) ||
    source.state === "CHANGES_REQUESTED"
  )
    throw new LandingStop(
      "review-needed",
      "The supplied review does not hold on the reviewed head.",
      original.url,
    );
  const eligible = new Set([original.head, pull.headCommit]);
  const later = (review) =>
    Date.parse(review.submittedAt) > Date.parse(source.submittedAt) ||
    (review.submittedAt === source.submittedAt &&
      BigInt(review.id) > BigInt(source.id));
  const laterFindings = reviews.some(
    (review) =>
      eligible.has(review.commit) &&
      later(review) &&
      (review.state === "CHANGES_REQUESTED" ||
        (review.body.trim() && !holdingReview(review.body, review.commit))),
  );
  if (laterFindings)
    throw new LandingStop(
      "review-needed",
      "A later review needs disposition before delivery.",
      pull.url,
    );
  if (
    carried &&
    !reviews.some(
      (review) =>
        String(review.id) === carried &&
        review.commit === pull.headCommit &&
        holdingReview(review.body, pull.headCommit),
    )
  )
    throw new LandingStop(
      "review-needed",
      "The carried review no longer holds on the replacement head.",
      pull.url,
    );

  const threads = await connection.pullRequests.reviewThreads(pull.number);
  if (threads.some((thread) => !thread.resolved))
    throw new LandingStop(
      "review-needed",
      "Resolve open pull request review threads before delivery.",
      pull.url,
    );

  const commentsFor = async (number) =>
    (
      await pages(
        connection,
        `${descriptor}/issues/${number}/comments?per_page=100`,
      )
    ).flat();
  const comments = await commentsFor(pull.number);
  let designated =
    designation.test(pull.body) ||
    comments.some((comment) => designation.test(comment.body));
  const question = comments.findLast(isOwnerQuestion);
  if (
    question &&
    !comments.some(
      (comment) =>
        comment.author_association === "OWNER" &&
        BigInt(comment.id) > BigInt(question.id),
    )
  )
    throw new LandingStop(
      "owner",
      "The PR has an owner question. Record its disposition before landing.",
    );
  for (const { number, labels } of issues) {
    if (labels.some((label) => ownerStates.has(label)))
      throw new LandingStop(
        "owner",
        `Issue #${number} needs a decision. Resolve it before landing.`,
      );
    const issue = await requestData(connection, {
      path: `${descriptor}/issues/${number}`,
    });
    if (typeof issue?.body !== "string" && issue?.body !== null)
      throw new LandingStop(
        "owner",
        `The implementation contract on issue #${number} could not be read.`,
      );
    // Include possible legacy Agent Briefs as well as the issue body. When
    // designation is ambiguous, keep the decision with the caller.
    const briefs = (await commentsFor(number)).filter((comment) =>
      /^#{1,6}\s+Agent Brief\b/im.test(comment.body),
    );
    designated ||=
      designation.test(issue.body ?? "") ||
      briefs.some((comment) => designation.test(comment.body));
  }
  if (designated && requireApproval) {
    const approvals = (
      await pages(
        connection,
        `${descriptor}/pulls/${pull.number}/reviews?per_page=100`,
      )
    ).flat();
    const owner = approvals.filter(
      (review) =>
        review.author_association === "OWNER" &&
        review.commit_id === pull.headCommit &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state),
    );
    if (owner.at(-1)?.state !== "APPROVED")
      throw new LandingStop(
        "owner",
        "Designated owner approval is required on the exact current head.",
        pull.url,
      );
  }
  return { source, designated };
}

export async function carryReview(
  connection,
  pull,
  original,
  integrated,
  previous,
) {
  const round =
    /\bround ([1-9]\d*)\s*·\s*head /.exec(original.source.body)?.[1] ?? "1";
  // A fresh internal record names the replacement; the original review
  // (including any fixed or filed findings) remains available by permalink.
  const body = [
    `✅ **Round ${round} holds: no open findings.**`,
    "",
    "**Standards** ✅ Pass · **Spec** ✅ Pass",
    "",
    `Completed [holding review](${original.url}) carried after branch-update verified a non-overlapping advance and unchanged full patch.`,
    "",
    `Reviewed base/head: \`${original.base}\` / \`${original.head}\`. Previous integrated base/head: \`${previous.base}\` / \`${previous.head}\`. Replacement base/head: \`${integrated.base}\` / \`${integrated.head}\`.`,
    "",
    `<sub>Generated by AI · round ${round} · head ${integrated.head}</sub>`,
  ].join("\n");
  if (
    !holdingReview(body, integrated.head) ||
    !readReview(original.source.body)?.holds
  )
    throw new Error("Could not construct a completed carried review.");
  const response = await requestData(connection, {
    method: "POST",
    path: `/repos/${connection.repository.path}/pulls/${pull.number}/reviews`,
    body: { commit_id: integrated.head, event: "COMMENT", body },
  });
  if (
    !/^\d+$/.test(String(response?.id)) ||
    response.commit_id !== integrated.head ||
    response.state !== "COMMENTED" ||
    response.body !== body
  )
    throw new LandingStop(
      "owner",
      "The carried-review write could not be confirmed. Verify the review on GitHub.",
    );
  return String(response.id);
}
