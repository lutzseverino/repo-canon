#!/usr/bin/env node

// Usage: node round.mjs <number> [--issue <number>]... [--repo <owner/name>]
//        node round.mjs <number> --post <file> [--repo <owner/name>]
//        node round.mjs <number> --reassess <file> [--repo <owner/name>]
//        node round.mjs <number> --ready [--repo <owner/name>]
//
// Rounds are the standing (submitted, undismissed) reviews in the comment
// rules' template that the account running this command posted; no other
// account's review counts. Without an action, prints the pull request's
// round: its head, the round number, whether that head already has this
// account's review, whether the latest complete review of this account holds
// on the current head, whether the PR is a draft, the issues it closes (plus
// each --issue) and every owner gate (`gate:` label) on the PR or those issues.
// Also reports implementation rounds across accounts and added-line growth,
// measured from each head's merge-base with the current PR base commit.
// Run in the target checkout with those immutable commits fetched first.
// --post posts the file as this round's review of the current head, once it is
// a complete review of that head and the head has none of this account's yet.
// --reassess updates this account's latest complete, non-holding review of
// the current head, retaining its previous assessment as quoted history.
// --ready marks the draft PR ready for review once the review held.
// Exit 0: done. 1: invocation or platform error. 2: the file is not a complete
// review of the current head (--post or --reassess), or the review has not
// held (--ready).
// 3: the current head already has this account's review (--post), or there is
// no latest non-holding complete review of this head to update (--reassess).
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runtimeModule } from "./runtime/runtime-module.mjs";

const { connectionFor, executedAsScript, requestData } =
  /** @type {typeof import("../babysit/platform.mjs")} */ (
    await import(runtimeModule(".agents/skills/babysit/platform.mjs"))
  );
const { completeReview, readReview, reviewsSection } =
  /** @type {typeof import("../babysit/review-outcome.mjs")} */ (
    await import(runtimeModule(".agents/skills/babysit/review-outcome.mjs"))
  );
const { ownerGates } =
  /** @type {typeof import("../babysit/owner-gates.mjs")} */ (
    await import(runtimeModule(".agents/skills/babysit/owner-gates.mjs"))
  );

const usage =
  "Usage: round.mjs <number> [--issue <number>]... [--post <file> | --reassess <file> | --ready] [--repo <owner/name>]";
const positive = /^[1-9]\d*$/;
const fullHead = /^[0-9a-f]{40}$/;

// The account this command runs as, the identity whose holding review it
// trusts. GraphQL's viewer serves App installation tokens too; it names a Bot
// without the `[bot]` suffix that REST review authors carry.
const viewerQuery = "query ReviewRoundViewer { viewer { __typename login } }";

const readyMutation = `mutation ReviewRoundReady($id: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } }
}`;

function options(argv) {
  const [number, ...flags] = argv;
  if (!positive.test(number ?? "")) throw new Error(usage);
  const parsed = { number: Number(number), issues: [], action: null };
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index];
    const value = flags[index + 1];
    if (flag === "--issue" && positive.test(value ?? "")) {
      parsed.issues.push(Number(value));
      index++;
    } else if (
      ["--post", "--reassess"].includes(flag) &&
      value &&
      !parsed.action
    ) {
      parsed.action = { file: value, reassess: flag === "--reassess" };
      index++;
    } else if (flag === "--ready" && !parsed.action) parsed.action = "ready";
    else if (flag === "--repo" && value) {
      parsed.repository = value;
      index++;
    } else throw new Error(usage);
  }
  return parsed;
}

// A complete review names its own head, the commit it was posted on; count it
// against that head.
function completedAssessments(reviews) {
  return reviews.flatMap((review) => {
    const assessment = readReview(review.body);
    return assessment?.complete &&
      fullHead.test(assessment.head) &&
      review.commit === assessment.head
      ? [{ review, head: assessment.head, holds: assessment.holds }]
      : [];
  });
}

async function viewerLogin(connection) {
  const response = await requestData(connection, {
    method: "POST",
    path: "/graphql",
    body: { query: viewerQuery },
  });
  const viewer = response?.data?.viewer;
  if (
    response?.errors?.length ||
    !["User", "Bot"].includes(viewer?.__typename) ||
    !viewer.login?.trim()
  )
    throw new Error("Could not read the account this command runs as.");
  return viewer.__typename === "Bot" && !viewer.login.endsWith("[bot]")
    ? `${viewer.login}[bot]`
    : viewer.login;
}

const gitRead = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    timeout: 15_000,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });

// Read immutable objects from the target checkout; never substitute working-tree
// stats or GitHub's file-limited comparison. Missing history stops the reader.
function additions(git, base, head) {
  const ancestor = git("merge-base", base, head).trim();
  if (!fullHead.test(ancestor)) throw new Error("Unreadable PR merge-base.");
  const entries = git(
    "diff",
    "--numstat",
    "-z",
    "--find-renames",
    ancestor,
    head,
    "--",
  ).split("\0");
  if (entries.at(-1) !== "")
    throw new Error("Unreadable PR added-line statistics.");
  let total = 0;
  for (let index = 0; index < entries.length - 1; index++) {
    const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(entries[index]);
    if (!match) throw new Error("Unreadable PR added-line statistics.");
    // With -z a rename has an empty path followed by two NUL-delimited paths.
    if (match[3] === "") {
      if (!entries[index + 1] || !entries[index + 2])
        throw new Error("Unreadable PR rename statistics.");
      index += 2;
    }
    total += match[1] === "-" ? 0 : Number(match[1]);
  }
  return total;
}

function simplifyFacts(pull, assessments, git) {
  const base = pull.base?.sha;
  if (!fullHead.test(base ?? "")) throw new Error("Unreadable PR base.");
  const head = pull.head.sha;
  const first = assessments[0]?.head ?? head;
  const latestByHead = new Map(assessments.map((entry) => [entry.head, entry]));
  // Initial implementation plus completed non-holding heads followed by another
  // implementation. Reassessment and reviewer-only holding heads add no attempt.
  const implementRounds =
    1 +
    [...latestByHead.values()].filter(
      (entry) => !entry.holds && entry.head !== head,
    ).length;
  const firstAdded = additions(git, base, first);
  const currentAdded = first === head ? firstAdded : additions(git, base, head);
  const growth =
    firstAdded === 0
      ? currentAdded === 0
        ? "0%"
        : "unbounded"
      : `${((currentAdded - firstAdded) * 100) / firstAdded}%`;
  return {
    implementRounds,
    first,
    firstAdded,
    currentAdded,
    growth,
    simplify: implementRounds >= 3 || currentAdded * 100 > firstAdded * 130,
  };
}

async function round(connection, { number, issues: extra }, git) {
  const repository = connection.repository.path;
  const pull = await requestData(connection, {
    method: "GET",
    path: `/repos/${repository}/pulls/${number}`,
  });
  const head = pull?.head?.sha;
  if (!fullHead.test(head ?? "") || pull.state !== "open")
    throw new Error(
      `Pull request #${number} is not open with a readable head.`,
    );
  const { issues, gates } = await ownerGates(connection, number, extra);
  // Complete assessments from this account record rounds, oldest first. Each
  // reviewed head is one round; the current head's round is the next one until
  // its review is posted. The review held when the latest one is a holding
  // review of the current head.
  const viewer = (await viewerLogin(connection)).toLowerCase();
  const standing = (await connection.pullRequests.reviews(number)).filter(
    (review) => !["PENDING", "DISMISSED"].includes(review.state),
  );
  const allAssessments = completedAssessments(standing);
  const assessments = allAssessments.filter(
    (entry) => entry.review.author?.login?.toLowerCase() === viewer,
  );
  const heads = new Set(assessments.map((entry) => entry.head));
  const latest = assessments.at(-1);
  return {
    pull,
    head,
    round: heads.size + (heads.has(head) ? 0 : 1),
    reviewed: heads.has(head),
    held: latest?.head === head && latest.holds,
    latest,
    issues,
    gates,
    ...simplifyFacts(pull, allAssessments, git),
  };
}

const report = (facts) =>
  [
    `head ${facts.head}`,
    `base ${facts.pull.base.sha}`,
    `round ${facts.round}`,
    `reviewed ${facts.reviewed ? "yes" : "no"}`,
    `held ${facts.held ? "yes" : "no"}`,
    `draft ${facts.pull.draft ? "yes" : "no"}`,
    `implement-rounds ${facts.implementRounds}`,
    `first-reviewed-head ${facts.first}`,
    `first-added-lines ${facts.firstAdded}`,
    `added-lines ${facts.currentAdded}`,
    `growth ${facts.growth}`,
    `simplify ${facts.simplify ? "yes" : "no"}`,
    `issues ${facts.issues.map(({ number }) => `#${number}`).join(" ") || "none"}`,
    `gates ${facts.gates.join(", ") || "none"}`,
  ].join("\n") + "\n";

export const main = async (
  argv = process.argv.slice(2),
  connection,
  git = gitRead,
) => {
  try {
    const parsed = options(argv);
    connection ??= connectionFor(parsed.repository);
    const facts = await round(connection, parsed, git);
    const { number, action } = parsed;
    if (action === null) {
      process.stdout.write(report(facts));
      return 0;
    }
    if (action === "ready") {
      if (!facts.held) {
        process.stderr.write(
          `round.mjs: the review of ${facts.head} has not held for this account; a round holds only once this account's review, posted as ${reviewsSection} describes, leaves no open finding.\n`,
        );
        return 2;
      }
      if (facts.pull.draft)
        await requestData(connection, {
          method: "POST",
          path: "/graphql",
          body: {
            query: readyMutation,
            variables: { id: facts.pull.node_id },
          },
        }).then((response) => {
          if (
            response?.errors?.length ||
            response?.data?.markPullRequestReadyForReview?.pullRequest
              ?.isDraft !== false
          )
            throw new Error(`Could not mark #${number} ready for review.`);
        });
      process.stdout.write(`${facts.head}: #${number} is ready for review\n`);
      return 0;
    }
    const body = readFileSync(action.file, "utf8");
    if (!completeReview(body, facts.head)) {
      process.stderr.write(
        `round.mjs: the file is not a complete review of ${facts.head}; fill the template ${reviewsSection} gives, with that head.\n`,
      );
      return 2;
    }
    if (action.reassess) {
      const latest = facts.latest;
      if (latest?.head !== facts.head || !latest.review.id || latest.holds) {
        process.stderr.write(
          `round.mjs: no latest complete non-holding review of ${facts.head} for this account to reassess.\n`,
        );
        return 3;
      }
      const previous = latest.review;
      const history = previous.body
        .split(/\r?\n/)
        .map((line) => `> ${line}`)
        .join("\n");
      const updated = await requestData(connection, {
        method: "PUT",
        path: `/repos/${connection.repository.path}/pulls/${number}/reviews/${previous.id}`,
        body: {
          body: `${body}\n\nPrevious assessment (retained for traceability):\n\n${history}\n`,
        },
      });
      process.stdout.write(
        `${facts.head}: reassessed round ${facts.round} review ${updated?.html_url ?? ""}\n`,
      );
      return 0;
    }
    if (facts.reviewed) {
      process.stderr.write(
        `round.mjs: ${facts.head} already has this account's review; post none for it.\n`,
      );
      return 3;
    }
    const posted = await requestData(connection, {
      method: "POST",
      path: `/repos/${connection.repository.path}/pulls/${number}/reviews`,
      body: { commit_id: facts.head, body, event: "COMMENT" },
    });
    process.stdout.write(
      `${facts.head}: posted round ${facts.round} review ${posted?.html_url ?? ""}\n`,
    );
    return 0;
  } catch (error) {
    process.stderr.write(`round.mjs: ${error.message}\n`);
    return 1;
  }
};

if (import.meta.main ?? executedAsScript(import.meta.url)) {
  process.exitCode = await main();
}
