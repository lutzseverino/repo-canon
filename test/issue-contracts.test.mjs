import assert from "node:assert/strict";
import test from "node:test";
import { decideIssueContract } from "./helpers/contract-decision.mjs";
import {
  approvedTicketFeedback,
  awaitingTicketFeedback,
  bot,
  bugBody,
  completeAgentBrief,
  featureBody,
  mapBody,
  neutralEvent,
  readinessReview,
  repository,
  role,
  specificationBody,
  ticketBody,
} from "./helpers/issue-contracts.mjs";

function snapshotFor({
  issue,
  comments = [],
  commentPages = null,
  blockedBy = [],
  parent = null,
  event = {},
  permissions = {},
  bodyLastEditedAt = null,
  issueEvents = [],
}) {
  return {
    repository,
    event: neutralEvent(event),
    issue,
    comments: (commentPages?.flat() ?? comments).map((comment) =>
      comment.body?.includes("repo-canon:issue-contract-state") &&
      !comment.updated_at
        ? { ...comment, updated_at: "2026-09-14T16:59:00Z" }
        : comment,
    ),
    blockedBy,
    parent,
    bodyRevision: {
      id: issue.node_id ?? "ISSUE_42",
      lastEditedAt: bodyLastEditedAt,
    },
    issueEvents,
    permissions,
  };
}

function assertDecision(decision, expected) {
  assert.equal(decision.exitCode, expected.exitCode, decision.message);
  assert.deepEqual(decision.removeLabels, []);
  assert.deepEqual(decision.addLabels, []);
  if (Object.hasOwn(expected, "feedback")) {
    if (expected.feedback === null) assert.equal(decision.feedback, null);
    else
      assert.equal(
        decision.feedback?.commentId,
        expected.feedback === "create" ? null : expected.feedback,
      );
  }
  for (const pattern of [expected.message ?? []].flat())
    assert.match(decision.message, pattern);
  for (const pattern of [expected.notMessage ?? []].flat())
    assert.doesNotMatch(decision.message, pattern);
  for (const pattern of [expected.feedbackBody ?? []].flat())
    assert.match(decision.feedback.body, pattern);
}

function decisionTable(title, rows) {
  test(title, async (t) => {
    for (const row of rows)
      await t.test(row.name, async () => {
        if (row.run) return row.run();
        const decision = decideIssueContract(snapshotFor(row.snapshot));
        assertDecision(decision, row.expected);
        await row.check?.(decision);
      });
  });
}

decisionTable("issue structure decides the contract and its corrections", [
  {
    name: "a complete public bug report is accepted without changing the issue",
    snapshot: {
      issue: {
        number: 42,
        body: bugBody,
        labels: [{ name: "type:bug" }, { name: "state:triage" }],
        state: "open",
      },
    },
    expected: { exitCode: 0, message: /valid bug report/i },
  },
  {
    name: "an incomplete ready bug report loses readiness and receives actionable feedback",
    snapshot: {
      issue: {
        number: 42,
        body: "## Steps to reproduce\n\n_No response_\n\n## Expected behavior\n\nWorks.\n\n## Actual behavior\n\nBroken.",
        labels: [{ name: "type:bug" }, { name: "state:ready" }],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Steps to reproduce/,
      feedbackBody: /Replace the placeholder under `Steps to reproduce`/,
    },
  },
  ...[
    {
      name: "feature request",
      body: "### PROBLEM\n\nSearch is slow.\n\n### Desired Outcome\n\nSearch finishes quickly.",
      labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
      expected: { exitCode: 0, message: /valid feature request/i },
    },
    {
      name: "feature request with CRLF",
      body: "### Problem\r\n\r\nSearch is slow.\r\n\r\n### Desired outcome\r\n\r\nSearch finishes quickly.",
      labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
      expected: { exitCode: 0, message: /valid feature request/i },
    },
    {
      name: "implementation ticket",
      body: "#### What To Build\n\nAdd caching.\n\n#### ACCEPTANCE CRITERIA\n\n- [ ] Search is fast.\n\n#### Blocked By\n\nNone.",
      labels: [],
      expected: {
        exitCode: 0,

        feedback: "create",
        message: /valid implementation ticket/i,
      },
    },
    {
      name: "specification",
      body: "#### Problem Statement\n\nSearch is slow.\n\n#### SOLUTION\n\nAdd caching.\n\n#### User Stories\n\n1. As a user, I want fast search.\n\n#### Implementation Decisions\n\n_No response_\n\n#### Testing Decisions\n\n_No response_\n\n#### Out Of Scope\n\nNone.\n\n#### Further Notes\n\n_No response_",
      labels: [],
      expected: {
        exitCode: 0,

        feedback: "create",
        message: /valid specification/i,
      },
    },
  ].map((example) => ({
    name: `all public forms accept harmless heading variations and absent optional answers: ${example.name}`,
    snapshot: {
      issue: {
        number: 42,
        body: example.body,
        labels: example.labels,
        state: "open",
      },
    },
    expected: example.expected,
  })),
  {
    name: "headings inside form answers do not change the recognized contract",
    snapshot: {
      issue: {
        number: 42,
        body: "### Problem\n\nSearch is slow.\n\n#### What to build\n\nThis heading is supporting detail, not a ticket.\n\n### Desired outcome\n\nSearch finishes quickly.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
    },
    expected: { exitCode: 0, message: /valid feature request/i },
  },
  {
    name: "a nested heading can begin a required form answer",
    snapshot: {
      issue: {
        number: 42,
        body: "### Problem\n\n#### Actual behavior\n\nSearch is slow.\n\n### Desired outcome\n\nSearch finishes quickly.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
    },
    expected: { exitCode: 0 },
  },
  {
    name: "contract-like headings inside fenced examples remain answer content",
    snapshot: {
      issue: {
        number: 42,
        body: "### Problem\n\nSearch is slow.\n\n```md\n### Problem\n\n_No response_\n\n### Desired outcome\n\n_No response_\n```\n\n### Desired outcome\n\nSearch finishes quickly.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
    },
    expected: { exitCode: 0 },
  },
  {
    name: "an empty checklist is rejected as a required-field placeholder",
    snapshot: {
      issue: {
        number: 42,
        body: "## What to build\n\nAdd caching.\n\n## Acceptance criteria\n\n- [ ]\n\n## Blocked by\n\nNone.",
        labels: [{ name: "state:ready" }],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Acceptance criteria/,
    },
  },
  ...[
    { name: "empty HTML", value: "<br><br>", valid: false },
    {
      name: "hidden HTML",
      value: "<span hidden>Secret text.</span><title>Secret title.</title>",
      valid: false,
    },
    {
      name: "fragment head wrapper",
      value: "<head>Add caching.</head>",
      valid: true,
    },
    { name: "HTML text", value: "<p>Add caching.</p>", valid: true },
    {
      name: "code example",
      value: "```js\ncache.enable();\n```",
      valid: true,
    },
  ].map((example) => ({
    name: `required sections use rendered visible content: ${example.name}`,
    snapshot: {
      issue: {
        number: 42,
        body: `## What to build\n\n${example.value}\n\n## Acceptance criteria\n\n- [ ] Search is fast.\n\n## Blocked by\n\nNone.`,
        labels: example.valid ? [] : [{ name: "state:ready" }],
        state: "open",
      },
    },
    expected: example.valid
      ? { exitCode: 0, feedback: "create" }
      : {
          exitCode: 1,

          feedback: "create",
          message: /What to build/,
        },
  })),
  {
    name: "readiness beside wontfix without an Agent Brief is removed with a structural error",
    snapshot: {
      issue: {
        number: 42,
        body: bugBody,
        labels: [
          { name: "type:bug" },
          { name: "wontfix" },
          { name: "state:ready" },
        ],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Add a reviewed Agent Brief before applying a readiness label/,
    },
  },
  {
    name: "a Wayfinder map accepts an empty initial Decisions so far section",
    snapshot: {
      issue: {
        number: 42,
        body: "## Destination\n\nChoose a cache.\n\n## Notes\n\nUse the domain model.\n\n## Decisions so far\n\n<!-- none yet -->\n\n## Not yet specified\n\nEviction policy.\n\n## Out of scope\n\nNone.",
        labels: [{ name: "wayfinder:map" }],
        state: "open",
      },
    },
    expected: { exitCode: 0, message: /valid Wayfinder map/i },
  },
  {
    name: "a Wayfinder child reads its parent map from native relationships",
    snapshot: {
      issue: {
        number: 42,
        body: "## Question\n\nWhich cache meets the latency target?",
        labels: [{ name: "wayfinder:research" }],
        state: "open",
      },
      blockedBy: [{ number: 41, state: "open" }],
      parent: {
        number: 7,
        state: "open",
        labels: [{ name: "wayfinder:map" }],
      },
    },
    expected: { exitCode: 0, message: /valid Wayfinder child/i },
  },
  {
    name: "a Wayfinder map only permits its initial decisions section to be empty",
    snapshot: {
      issue: {
        number: 42,
        body: "## Destination\n\nChoose a cache.\n\n## Notes\n\n<!-- none -->\n\n## Decisions so far\n\n<!-- none yet -->\n\n## Not yet specified\n\n_No response_\n\n## Out of scope\n\n",
        labels: [{ name: "wayfinder:map" }],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,
      feedback: "create",
      message: [/Notes/, /Not yet specified/, /Out of scope/],
      notMessage: /Decisions so far/,
    },
  },
  {
    name: "Wayfinder planning labels cannot preserve an unreviewed readiness state",
    snapshot: {
      issue: {
        number: 42,
        body: mapBody,
        labels: [{ name: "wayfinder:map" }, { name: "state:ready" }],
        state: "open",
      },
      event: {
        action: "labeled",
        issue: { number: 42 },
        label: { name: "state:ready" },
        sender: { login: "reporter" },
      },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Wayfinder planning issues/i,
      feedbackBody: /eligibility uses open state, assignment, and blockers/i,
    },
  },
  {
    name: "a Wayfinder child rejects an empty parent fallback",
    snapshot: {
      issue: {
        number: 42,
        body: "## Parent\n\n_No response_\n\n## Question\n\nWhich cache meets the latency target?",
        labels: [{ name: "wayfinder:research" }],
        state: "open",
      },
    },
    expected: { exitCode: 1, feedback: "create", message: /parent map/i },
  },
  {
    name: "a native specification missing one of its seven headings is incomplete",
    snapshot: {
      issue: {
        number: 42,
        body: "## Problem Statement\n\nA problem.\n\n## Solution\n\nA solution.\n\n## User Stories\n\n1. As a user, I want a result.\n\n## Implementation Decisions\n\nNone.\n\n## Testing Decisions\n\nNone.\n\n## Out of Scope\n\nNone.",
        labels: [{ name: "state:ready" }],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Further Notes/,
    },
  },
  {
    name: "an Agent Brief comment must start with its preamble",
    snapshot: {
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 12,
          user: { login: "maintainer" },
          body: `Unrelated text must not precede the preamble.\n\n${completeAgentBrief}`,
        },
      ],
    },
    expected: {
      exitCode: 1,
      feedback: "create",
      message: /Start the Agent Brief with its lead line/,
      notMessage: /directly after its lead line or triage disclaimer/,
    },
  },
  ...[
    [
      "a notes section",
      completeAgentBrief.replace(
        "\n\n## Agent Brief",
        "\n\n## Triage\n\nVerified on main.\n\n## Agent Brief",
      ),
    ],
    [
      "notes inside the disclaimer's quote",
      completeAgentBrief.replace(
        "\n\n## Agent Brief",
        "\n>\n> Verified on main.\n\n## Agent Brief",
      ),
    ],
  ].map(([name, body]) => ({
    name: `an Agent Brief comment with ${name} between the disclaimer and the brief says to move the notes below the brief`,
    snapshot: {
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [{ id: 12, user: { login: "maintainer" }, body }],
    },
    expected: {
      exitCode: 1,
      feedback: "create",
      message:
        /Put the `## Agent Brief` heading directly after its lead line or triage disclaimer and move other notes below the brief\./,
      notMessage: /Start the Agent Brief with/,
    },
  })),
  {
    name: "an Agent Brief comment accepts triage notes below the brief",
    snapshot: {
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 12,
          user: { login: "maintainer" },
          body: `${completeAgentBrief}\n\n## Triage notes\n\n- Verified on main.`,
        },
      ],
    },
    expected: {
      exitCode: 0,
      feedback: "create",
      message: /valid triaged Agent Brief/i,
    },
  },
  {
    name: "the latest Agent Brief is found across the complete discussion",
    snapshot: {
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      commentPages: [
        [{ id: 1, body: "Earlier discussion", user: { login: "reporter" } }],
        [{ id: 2, body: completeAgentBrief, user: { login: "maintainer" } }],
      ],
    },
    expected: {
      exitCode: 0,
      feedback: "create",
      message: /valid triaged Agent Brief/i,
    },
  },
  ...[
    {
      name: "specification",
      body: "## Problem Statement\n\nA problem.\n\n## Solution\n\nA solution.\n\n## User Stories\n\nA user gets a result.\n\n## Implementation Decisions\n\nNone.\n\n## Testing Decisions\n\nNone.\n\n## Out of Scope\n\nNone.\n\n## Further Notes\n\nNone.",
      labels: [],
      feedback: "create",
    },
    {
      name: "implementation ticket",
      body: ticketBody,
      labels: [],
      feedback: "create",
    },
    {
      name: "triaged Agent Brief",
      body: "Free-form intake context.\n\n## Proposed approach\n\nTry a cache.",
      labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
      feedback: "create",
    },
    {
      name: "Wayfinder map",
      body: `${mapBody}\n\n## Solution\n\nA misleading native heading.`,
      labels: [{ name: "wayfinder:map" }],
      feedback: null,
    },
    {
      name: "triaged wontfix request",
      body: "Free-form request declined with an explanation.",
      labels: [{ name: "type:enhancement" }, { name: "wontfix" }],
      comments: [],
      feedback: null,
    },
  ].map((example) => ({
    name: `contract authority follows the planning, native-body, and triaged-brief decision matrix: ${example.name}`,
    snapshot: {
      issue: {
        number: 42,
        body: example.body,
        labels: example.labels,
        state: example.state ?? "open",
      },
      comments: example.comments ?? [
        { id: 1, body: completeAgentBrief, user: { login: "reporter" } },
      ],
    },
    expected: {
      exitCode: 0,

      feedback: example.feedback,
      message: new RegExp(`valid ${example.name}`, "i"),
    },
  })),
  {
    name: "a triage category cannot change a native body into an Agent Brief",
    snapshot: {
      issue: {
        number: 42,
        body: specificationBody,
        labels: [{ name: "type:enhancement" }, { name: "state:ready" }],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,

      feedback: null,
      message: /timeline does not contain the current readiness label event/,
    },
  },
  {
    name: "trailing peer sections do not complete required contract answers: implementation ticket",
    snapshot: {
      issue: {
        number: 42,
        body: "## What to build\n\nAdd caching.\n\n## Acceptance criteria\n\n- [ ] Search is fast.\n\n## Blocked by\n\n_No response_\n\n## Review notes\n\nNone means no blockers.",
        labels: [{ name: "state:ready" }],
        state: "open",
      },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Blocked by/,
    },
  },
  {
    name: "trailing peer sections do not complete required contract answers: Agent Brief",
    snapshot: {
      issue: {
        number: 42,
        body: "Free-form intake context.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 1,
          body: completeAgentBrief.replace(
            "**Out of scope:**\n- Changing storage",
            "**Out of scope:** _No response_\n\n## Review notes\n\nReviewed.",
          ),
          user: { login: "maintainer" },
        },
      ],
    },
    expected: { exitCode: 1, feedback: "create", message: /Out of scope/ },
  },
  {
    name: "an Agent Brief heading inside a fenced discussion example is ignored",
    snapshot: {
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        { id: 1, body: completeAgentBrief, user: { login: "maintainer" } },
        {
          id: 2,
          body: "Example only:\n\n```md\n## Agent Brief\n\n**Summary:** Do not select this.\n```",
          user: { login: "reporter" },
        },
      ],
    },
    expected: { exitCode: 0, feedback: "create" },
  },
  {
    name: "HTML-commented contract syntax remains inert: body heading",
    snapshot: {
      issue: {
        number: 42,
        body: "## Problem\n\n<!--\n## Desired outcome\n\nHidden example.\n-->\n\n_No response_\n\n## Desired outcome\n\nSearch finishes quickly.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
    },
    expected: { exitCode: 1, feedback: "create", message: /Problem/ },
  },
  {
    name: "HTML-commented contract syntax remains inert: discussion heading",
    snapshot: {
      issue: {
        number: 42,
        body: featureBody,
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        { id: 1, body: completeAgentBrief, user: { login: "maintainer" } },
        {
          id: 2,
          body: "Example only:\n\n<!--\n## Agent Brief\n\n**Summary:** Hidden.\n-->",
          user: { login: "reporter" },
        },
      ],
    },
    expected: { exitCode: 0, feedback: "create" },
  },
  {
    name: "HTML-commented contract syntax remains inert: brief field",
    snapshot: {
      issue: {
        number: 42,
        body: "Free-form intake context.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 1,
          body: completeAgentBrief
            .replace(
              "**Summary:** Make search fast",
              "**Summary:** _No response_",
            )
            .replace(
              "**Out of scope:**",
              "<!--\n**Summary:** Hidden replacement\n-->\n\n**Out of scope:**",
            ),
          user: { login: "maintainer" },
        },
      ],
    },
    expected: { exitCode: 1, feedback: "create", message: /Summary/ },
  },
  {
    name: "HTML delimiters inside inline code remain ordinary contract content: issue body",
    snapshot: {
      issue: {
        number: 42,
        body: "## Problem\n\nDocument the literal `<!--` delimiter.\n\n## Desired outcome\n\nThe documentation is clear.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
    },
    expected: { exitCode: 0 },
  },
  {
    name: "HTML delimiters inside inline code remain ordinary contract content: Agent Brief",
    snapshot: {
      issue: {
        number: 42,
        body: "Free-form intake context.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 1,
          body: completeAgentBrief.replace(
            "Make search fast",
            "Document the `<!--` delimiter",
          ),
          user: { login: "maintainer" },
        },
      ],
    },
    expected: { exitCode: 0, feedback: "create" },
  },
  {
    name: "an approved direct contract edited into no recognizable contract returns to review",
    snapshot: {
      issue: {
        number: 42,
        body: "Caching notes without any contract headings.",
        labels: [{ name: "state:ready" }],
        state: "open",
      },
      bodyLastEditedAt: "2026-09-14T17:02:00Z",
      event: { action: "edited", issue: { number: 42 } },
    },
    expected: {
      exitCode: 1,

      feedback: "create",
      message: /Use one supported issue contract/,
    },
  },
  {
    name: "event payload content cannot override re-fetched authoritative state",
    snapshot: {
      issue: {
        number: 42,
        body: "## Steps to reproduce\n\n_No response_\n\n## Expected behavior\n\nWorks.\n\n## Actual behavior\n\nBroken.",
        labels: [{ name: "type:bug" }, { name: "state:triage" }],
        state: "open",
      },
      event: {
        action: "edited",
        issue: {
          number: 42,
          body: "## Steps to reproduce\n\nComplete stale payload.\n\n## Expected behavior\n\nWorks.\n\n## Actual behavior\n\nBroken.",
        },
      },
    },
    expected: {
      exitCode: 1,
      feedback: "create",
      message: /Steps to reproduce/,
    },
  },
  {
    name: "created, edited, and deleted comment events use the authoritative discussion, not the event's comment",
    run: () => {
      for (const action of ["created", "edited", "deleted"]) {
        const decision = decideIssueContract(
          snapshotFor({
            issue: {
              number: 42,
              body: featureBody,
              labels: [{ name: "type:enhancement" }, { name: "state:ready" }],
              state: "open",
            },
            comments: [
              {
                id: 1,
                body: completeAgentBrief.replace(
                  "**Summary:** Make search fast",
                  "**Summary:** _No response_",
                ),
                user: { login: "maintainer" },
              },
            ],
            event: {
              action,
              issue: { number: 42 },
              comment: { id: 1, body: completeAgentBrief },
            },
          }),
        );
        assertDecision(decision, {
          exitCode: 1,

          feedback: "create",
          message: /Summary/,
        });
      }

      const createdWithStalePayload = decideIssueContract(
        snapshotFor({
          issue: {
            number: 42,
            body: featureBody,
            labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
            state: "open",
          },
          comments: [
            {
              id: 1,
              body: completeAgentBrief,
              user: { login: "maintainer" },
            },
          ],
          event: {
            action: "created",
            issue: { number: 42 },
            comment: { id: 1, body: "stale payload" },
          },
        }),
      );
      assertDecision(createdWithStalePayload, {
        exitCode: 0,
        feedback: "create",
        message: /valid triaged Agent Brief/i,
      });

      const deletedOnlyBrief = decideIssueContract(
        snapshotFor({
          issue: {
            number: 42,
            body: featureBody,
            labels: [{ name: "type:enhancement" }, { name: "state:ready" }],
            state: "open",
          },
          event: {
            action: "deleted",
            issue: { number: 42 },
            comment: { id: 1, body: completeAgentBrief },
          },
        }),
      );
      assertDecision(deletedOnlyBrief, {
        exitCode: 1,

        feedback: "create",
        message: /Add a reviewed Agent Brief/,
      });
    },
  },
]);

decisionTable("parent and blocker relationships come only from the port", [
  {
    name: "a native ticket can use relationships and remain valid with an open blocker",
    snapshot: (() => {
      const issue = {
        number: 42,
        body: "## What to build\n\nAdd caching.\n\n## Acceptance criteria\n\n- [ ] Search is fast.\n\n## Blocked by\n\n_No response_",
        labels: [{ name: "state:ready" }],
        state: "open",
        updated_at: "2026-09-14T17:00:00Z",
      };
      return {
        issue,
        comments: [awaitingTicketFeedback(issue)],
        blockedBy: [
          {
            number: 41,
            state: "open",
            html_url: "https://github.com/example/repository/issues/41",
          },
        ],
        parent: { number: 7, state: "open", labels: [] },
        issueEvents: [readinessReview],
        event: {
          action: "labeled",
          issue: {
            number: 42,
            body: issue.body,
            updated_at: issue.updated_at,
          },
          label: { name: "state:ready" },
          sender: { login: "maintainer" },
        },
        permissions: { maintainer: role("admin") },
      };
    })(),
    expected: {
      exitCode: 0,
      feedback: 13,
      message: /valid implementation ticket/i,
    },
  },
  {
    name: "body-only parent and blocker links do not become GitHub relationships",
    snapshot: {
      issue: {
        number: 42,
        body: "## Parent\n\n#7\n\n## Question\n\nWhich cache meets the latency target?",
        labels: [{ name: "wayfinder:task" }],
        state: "open",
      },
      relatedIssues: {
        "/repos/example/repository/issues/7": {
          number: 7,
          state: "open",
          labels: [{ name: "wayfinder:map" }],
        },
      },
    },
    expected: {
      exitCode: 1,
      feedback: "create",
      message: /native parent relationship/,
    },
  },
  {
    name: "body-only blocker links remain section content without lookup",
    snapshot: {
      issue: {
        number: 42,
        body: "## What to build\n\nAdd caching.\n\n## Acceptance criteria\n\n- [ ] Search is fast.\n\n## Blocked by\n\n#999",
        labels: [],
        state: "open",
      },
    },
    expected: { exitCode: 0, feedback: "create" },
  },
  {
    name: "native relationship changes do not revise already reviewed contract bytes",
    snapshot: (() => {
      const issue = {
        number: 42,
        body: "## What to build\n\nAdd caching.\n\n## Acceptance criteria\n\n- [ ] Search is fast.\n\n## Blocked by\n\n_No response_",
        labels: [{ name: "state:ready" }],
        state: "open",
      };
      return {
        issue,
        comments: [approvedTicketFeedback(issue)],
        blockedBy: [{ id: "BLOCKER_44", number: 44, state: "open" }],
        permissions: { maintainer: role("admin") },
        issueEvents: [readinessReview],
        event: { action: "reopened", issue: { number: 42 } },
      };
    })(),
    expected: {
      exitCode: 0,
      message: /valid implementation ticket/i,
    },
  },
]);

decisionTable("the feedback comment is maintained once", [
  {
    name: "repeated invalid events maintain one feedback comment",
    snapshot: {
      issue: {
        number: 42,
        body: "## Problem\n\n_No response_\n\n## Desired outcome\n\nFast search.",
        labels: [{ name: "type:enhancement" }, { name: "state:triage" }],
        state: "open",
      },
      comments: [
        {
          id: 9,
          body: "<!-- repo-canon:issue-contract-feedback -->\n## Issue contract needs attention\n\n- Replace the placeholder under `Problem` with the required information.\n\nFix the items above. Structural validation will re-run, but only an authorized reviewer can grant readiness.",
          user: bot,
        },
      ],
    },
    expected: { exitCode: 1, feedback: 9 },
  },
  {
    name: "a correction updates existing feedback without restoring readiness",
    snapshot: {
      issue: { number: 42, body: ticketBody, labels: [], state: "open" },
      comments: [
        {
          id: 9,
          body: "<!-- repo-canon:issue-contract-feedback -->\n## Issue contract needs attention\n\n- Fix it.",
          user: bot,
        },
      ],
    },
    expected: {
      exitCode: 0,

      feedback: 9,
      feedbackBody: /reviews the exact published revision/i,
    },
  },
]);
