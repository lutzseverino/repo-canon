// The issue-contract validator's feedback comment leads with its outcome: a
// lead line, anything a person must act on, then the explanation and the full
// revision collapsed. These tests check that layout for every outcome, not its
// wording.
import assert from "node:assert/strict";
import test from "node:test";
import { issueContractResult } from "../vendor/repo-canon/validate-issue-contract.mjs";
import { decideIssueContract } from "./helpers/contract-decision.mjs";
import {
  awaitingTicketFeedback,
  featureBody,
  feedbackLayout,
  neutralEvent,
  publishedState,
  repository,
  role,
  ticketBody,
} from "./helpers/issue-contracts.mjs";

const noticeAt = "2026-09-14T16:59:00Z";
const reviewAt = "2026-09-14T17:00:00Z";
const reviewBy = (login) => ({
  id: 101,
  event: "labeled",
  label: { name: "state:ready" },
  actor: { login },
  created_at: reviewAt,
});

/** @param {Record<string, any>} options */
function snapshot({
  body = ticketBody,
  labels = [],
  comments = [],
  event = { action: "edited", issue: { number: 42 } },
  issueEvents = [],
  permissions = {},
}) {
  return {
    repository,
    event: neutralEvent(event),
    issue: {
      number: 42,
      node_id: "ISSUE_42",
      body,
      labels: labels.map((name) => ({ name })),
      state: "open",
      user: { login: "author" },
      created_at: "2026-09-14T15:00:00Z",
    },
    comments,
    blockedBy: [],
    parent: null,
    bodyRevision: { id: "ISSUE_42", lastEditedAt: null },
    issueEvents,
    permissions,
  };
}

const issue = { node_id: "ISSUE_42", body: ticketBody };
// The awaiting-review notice for the ticket, published before its review,
// with `state` merged into its result.
const awaiting = (state = {}) => {
  const comment = awaitingTicketFeedback(issue);
  const recorded = { ...publishedState(comment.body), ...state };
  return {
    ...comment,
    body: comment.body.replace(
      /(<!-- repo-canon:issue-contract-state ).*( -->)/,
      `$1${JSON.stringify(recorded).replaceAll("$", "$$$$")}$2`,
    ),
    updated_at: noticeAt,
  };
};
const labeled = (login) => ({
  action: "labeled",
  issue: { number: 42 },
  label: { name: "state:ready" },
  sender: { login },
});

const outcomes = [
  {
    name: "needs attention lists the corrections, visible",
    snapshot: snapshot({ body: ticketBody.replace("Add caching.", "") }),
    marker: "👤",
    visible: /^- /,
  },
  {
    name: "awaiting review",
    snapshot: snapshot({}),
    marker: "👤",
  },
  {
    name: "readiness recorded",
    snapshot: snapshot({
      labels: ["state:ready"],
      comments: [awaiting()],
      event: labeled("maintainer"),
      issueEvents: [reviewBy("maintainer")],
      permissions: { maintainer: role("admin") },
    }),
    marker: "✅",
  },
  {
    name: "readiness refused",
    snapshot: snapshot({
      labels: ["state:ready"],
      comments: [awaiting()],
      event: labeled("writer"),
      issueEvents: [reviewBy("writer")],
      permissions: { writer: role("write") },
    }),
    marker: "❌",
  },
  {
    name: "contract not required",
    snapshot: snapshot({
      body: featureBody,
      labels: ["type:enhancement", "wontfix"],
      comments: [awaiting()],
    }),
    marker: "⏭️",
  },
];

test("every feedback outcome leads with its outcome and collapses its explanation", async (t) => {
  const leads = new Set();
  for (const outcome of outcomes) {
    await t.test(outcome.name, () => {
      const { feedback } = decideIssueContract(outcome.snapshot);
      const layout = feedbackLayout(feedback.body);
      assert.equal(layout.marker, outcome.marker);
      assert.notEqual(layout.summary.trim(), "");
      if (outcome.visible) assert.match(layout.visible, outcome.visible);
      else assert.equal(layout.visible, null);
      leads.add(layout.outcome);
    });
  }
  // Each outcome is told apart by its lead line alone.
  assert.equal(leads.size, outcomes.length);
});

function refusal(reason) {
  const grantor = "maintainer";
  return decideIssueContract(
    snapshot({
      labels: ["state:ready"],
      comments: [awaiting()],
      event: labeled(grantor),
      issueEvents: [reviewBy(grantor)],
      permissions: { [grantor]: { error: reason } },
    }),
  ).feedback.body;
}

test("the feedback state stays in one hidden comment and round-trips the reason", () => {
  const error = "Unexpected text: <!-- example --> and --!>.";
  const body = refusal(error);
  const [, stateLine] = body.split("\n");
  const envelope = /^<!-- repo-canon:issue-contract-state (.+) -->$/.exec(
    stateLine,
  );
  assert.ok(envelope);
  const [, json] = envelope;
  assert.doesNotMatch(json, /<!--|--!?>/);

  const comment = { user: { login: "github-actions[bot]" }, body };
  const result = issueContractResult([comment]);
  assert.equal(result.comment, comment);
  assert.ok(result.state.grant.reason.endsWith(error));
  assert.deepEqual(JSON.parse(json), result.state);
});

test("a refusal leads with a short reason and keeps the full reason collapsed", () => {
  const error = `${"A long refusal reason ".repeat(8)}with \`code\` at its end. A second sentence.`;
  const body = refusal(error);
  const reason = publishedState(body).grant.reason;
  const layout = feedbackLayout(body);
  const [, short] = layout.facts;
  assert.ok(reason.startsWith(short.replace(/…$/, "")), short);
  assert.match(short, /…$/);
  assert.equal((short.match(/`/g) ?? []).length % 2, 0);
  assert.ok(layout.details.includes(reason));
  assert.ok(reason.endsWith(error));
});

test("a refusal's lead reason does not split a code span", () => {
  const body = refusal("Denied `state:foo. bar`. A second sentence.");
  const [, short] = feedbackLayout(body).facts;
  assert.equal((short.match(/`/g) ?? []).length % 2, 0);
  assert.doesNotMatch(short, /second sentence/);
});
