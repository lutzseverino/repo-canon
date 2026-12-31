import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  repository,
  pullUrl,
  ownerReviewUrl,
  designatedReview,
  fixture,
} from "./helpers/babysit-land.mjs";
/** @typedef {import("./helpers/babysit-land.mjs").FixtureOptions} FixtureOptions */

/** @type {[string, FixtureOptions, number, RegExp, string][]} */
const cases = [
  [
    "a credential refusal reading checks",
    { setup: { failChecks: 403 } },
    3,
    /Credential refused/,
    "owner",
  ],
  [
    "a credential refusal pushing",
    { setup: { refusePush: true } },
    3,
    /Git credential was refused/,
    "owner",
  ],
  [
    "a credential refusal editing",
    { advance: "none", setup: { editStatus: 403 } },
    3,
    /Credential refused/,
    "owner",
  ],
  [
    "rebase conflict",
    { advance: "conflict" },
    2,
    /Rebase conflicts in feature/,
    "review-needed",
  ],
  [
    "first overlapping advance",
    { advance: "overlap" },
    2,
    /overlaps the base advance or changed the patch/,
    "review-needed",
  ],
  [
    "a live gate",
    { setup: { labels: ["gate:major-release"] } },
    4,
    /gate:major-release/,
    "held",
  ],
  [
    "a repository hold",
    {
      setup: {
        factoryConfiguration: { version: 3, labels: { hold: "factory:hold" } },
        releaseIssues: [
          { number: 44, state: "open", labels: ["factory:hold"] },
        ],
      },
    },
    4,
    /merge hold.*#44/,
    "held",
  ],
  [
    "a release hold",
    {
      setup: {
        factoryConfiguration: {
          version: 3,
          labels: { releaseHold: "factory:release-hold" },
        },
        releaseIssues: [
          {
            number: 44,
            state: "open",
            labels: ["factory:release-hold"],
            pull_request: {},
          },
        ],
      },
    },
    4,
    /merge hold.*#44/,
    "held",
  ],
  [
    "an unsupported runner location",
    {
      setup: {
        reviewConfiguration: {
          requiredChecks: { version: 1, checks: ["Runner checks"] },
        },
      },
    },
    1,
    /Unsupported required-check location runner/,
    "error",
  ],
  [
    "an unsupported self-reported location",
    {
      setup: {
        reviewConfiguration: {
          requiredChecks: { version: 1, checks: ["Review rerun"] },
        },
      },
    },
    1,
    /Unsupported required-check location self-reported/,
    "error",
  ],
  [
    "a stale supplied head",
    { setup: { head: "a".repeat(40), freezeRemote: true } },
    2,
    /PR head changed/,
    "review-needed",
  ],
  [
    "a later review with findings",
    {
      setup: ({ reviews, head }) => ({
        reviews: [
          ...reviews,
          {
            id: 2,
            user: { login: "reviewer" },
            state: "CHANGES_REQUESTED",
            commit_id: head,
            body: "Resolve this finding.",
            submitted_at: "2026-12-03T08:30:00Z",
          },
        ],
      }),
    },
    2,
    /later review needs disposition/,
    "review-needed",
  ],
  [
    "an unresolved review thread",
    {
      setup: {
        threads: [
          {
            id: "THREAD",
            isResolved: false,
            isOutdated: true,
            path: "feature",
            comments: {
              nodes: [{ author: { login: "reviewer", __typename: "User" } }],
            },
          },
        ],
      },
    },
    2,
    /Resolve open pull request review threads/,
    "review-needed",
  ],
  [
    "a failed check",
    {
      setup: ({ checks }) => ({
        checks: [{ ...checks[0], state: "FAILURE" }, checks[1]],
      }),
    },
    5,
    /Validation failed: CI/,
    "failed",
  ],
  [
    "local validation failure",
    { validate: "exit 7" },
    5,
    /Local validation failed/,
    "failed",
  ],
  [
    "local validation timeout",
    { validate: "sleep 30", maxDuration: 4 },
    6,
    /Last completed: replacement proof/,
    "timeout",
  ],
  [
    "Git fetch timeout",
    { setup: { delayFetch: true }, maxDuration: 1 },
    6,
    /Last completed: startup/,
    "timeout",
  ],
  [
    "credential source timeout",
    { setup: { delayCredential: true }, maxDuration: 1 },
    6,
    /Last completed: startup/,
    "timeout",
  ],
  [
    "API read timeout",
    { setup: { delayRequest: "POST /graphql" }, maxDuration: 1 },
    6,
    /Last completed: startup/,
    "timeout",
  ],
  [
    "a timeout after starting the body write",
    {
      advance: "none",
      setup: { delayRequest: "PATCH /repos/example/repository/pulls/12" },
      maxDuration: 3,
    },
    6,
    /Uncertain write: Delivery body edit/,
    "timeout",
  ],
  [
    "only a pre-edit metadata success",
    {
      advance: "none",
      setup: { freezeMetadata: true },
      maxDuration: 4,
    },
    6,
    /Last completed: Delivery body edit/,
    "timeout",
  ],
];

for (const [label, options, status, detail, outcome] of cases) {
  test(`land refuses ${label}`, (t) => {
    const result = fixture(t, options);
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.ok(
      result.stdout.startsWith(`${outcome} example/repository#12 `),
      result.stdout,
    );
    assert.match(result.stdout, detail);
    assert.equal(result.state.merge, undefined);
    assert.equal(result.state.emitted, undefined);
    assert.equal(result.replacement, result.head);
    if (label === "a credential refusal reading checks")
      assert.equal(result.state.requests.at(-1), "POST /graphql");
    if (label === "a credential refusal editing")
      assert.equal(
        result.state.requests.at(-1),
        "PATCH /repos/example/repository/pulls/12",
      );
  });
}

test("none uses the caller's designation and question decision without inferring either from prose", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      closes: [44],
      issues: { 44: ["state:ready"] },
      bodies: {
        44: "## What to build\n\nMerging this PR requires maintainer approval.",
      },
      comments: [
        {
          login: "agent",
          body: 'Owner decision required? <!-- scriptorium:action {"occasion":"stop:factory-run"} -->',
          createdAt: "2026-12-03T08:30:00Z",
        },
      ],
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(
    !result.state.requests.some((request) => request.endsWith("/comments")),
  );
  assert.ok(!result.state.requests.includes("GET /user"));
});

for (const ownerApproval of ["none", ownerReviewUrl]) {
  for (const label of ["state:owner", "state:grill", "state:reporter"]) {
    test(`${ownerApproval === "none" ? "none" : "a review link"} stops for linked issue ${label}`, (t) => {
      const result = fixture(t, {
        advance: "none",
        ownerApproval,
        setup: { closes: [44], issues: { 44: [label] } },
      });
      assert.equal(result.status, 3, result.stdout);
      assert.match(result.stdout, /Issue #44 needs a decision/);
      assert.equal(result.state.merge, undefined);
    });
  }

  test(`a live gate takes precedence over owner conditions with ${ownerApproval}`, (t) => {
    const result = fixture(t, {
      advance: "none",
      ownerApproval,
      setup: {
        closes: [44],
        issues: { 44: ["state:owner", "gate:owner-review"] },
      },
    });
    assert.equal(result.status, 4, result.stdout);
    assert.match(result.stdout, /gate:owner-review/);
    assert.equal(result.state.merge, undefined);
  });
}

test("a repository hold takes precedence over a linked issue owner stop", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      closes: [44],
      issues: { 44: ["state:owner"] },
      factoryConfiguration: { version: 3, labels: { hold: "factory:hold" } },
      releaseIssues: [{ number: 45, state: "open", labels: ["factory:hold"] }],
    },
  });
  assert.equal(result.status, 4, result.stdout);
  assert.match(result.stdout, /merge hold.*#45/);
});

for (const link of ["markdown", "shorthand", "closing reference"]) {
  test(`a cross-repository ${link} preserves issue identity and its owner state`, (t) => {
    const linked = "elsewhere/contracts";
    const url = `https://github.com/${linked}/issues/44`;
    const result = fixture(t, {
      advance: "none",
      setup: ({ body }) => ({
        body:
          link === "closing reference"
            ? body
            : body.replace(
                "Direct change: Mechanical delivery fixture.",
                link === "shorthand"
                  ? `Part of ${linked}#44`
                  : `Part of [#44](${url})`,
              ),
        closes: link === "closing reference" ? [44] : [],
        closingRepositories: { 44: linked },
        issues: link === "closing reference" ? { 44: ["state:owner"] } : {},
        linkedIssues: {
          [`/repos/${linked}/issues/44`]: { labels: ["state:owner"] },
        },
      }),
    });
    assert.equal(result.status, 3, result.stdout);
    assert.ok(result.stdout.includes(url), result.stdout);
    assert.ok(
      !result.state.requests.some((request) =>
        request.includes(`/repos/${repository}/issues/44`),
      ),
    );
    assert.equal(result.state.merge, undefined);
  });
}

test("the owning user's native current-head review authorizes a distinct merging account", (t) => {
  const result = fixture(t, {
    advance: "none",
    ownerApproval: ownerReviewUrl,
    setup: ({ reviews, head }) => ({
      reviews: [...reviews, designatedReview(head)],
    }),
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(result.state.requests.includes("GET /user"));
  assert.equal(result.state.reviews.length, 2);
});

for (const [label, link, overrides, setup, detail] of [
  [
    "a comment permalink",
    `${pullUrl}#issuecomment-2`,
    {},
    {},
    /native GitHub review on this PR/,
  ],
  [
    "another PR's review",
    ownerReviewUrl.replace("/12#", "/13#"),
    {},
    {},
    /native GitHub review on this PR/,
  ],
  [
    "an organization-owned repository",
    ownerReviewUrl,
    {},
    { repositoryOwnerType: "Organization" },
    /user-owned repository/,
  ],
  [
    "the same merging account",
    ownerReviewUrl,
    {},
    { viewerLogin: "example" },
    /differ from the merging account/,
  ],
  [
    "another author's review",
    ownerReviewUrl,
    { user: { login: "contributor" } },
    {},
    /owning user.*current head/,
  ],
  [
    "an older head",
    ownerReviewUrl,
    { commit_id: "b".repeat(40) },
    {},
    /owning user.*current head/,
  ],
  [
    "a dismissed review",
    ownerReviewUrl,
    { state: "DISMISSED" },
    {},
    /owning user.*current head/,
  ],
  [
    "comment text that claims approval",
    ownerReviewUrl,
    {
      state: "COMMENTED",
      body: "Approved the plan. I do not approve merging.",
    },
    {},
    /owning user.*current head/,
  ],
]) {
  test(`land hands back ${label}`, (t) => {
    const result = fixture(t, {
      advance: "none",
      ownerApproval: String(link),
      setup: ({ reviews, head }) => ({
        ...Object(setup),
        reviews: [...reviews, designatedReview(head, overrides)],
      }),
    });
    assert.equal(result.status, 3, result.stdout);
    assert.match(result.stdout, /** @type {RegExp} */ (detail));
    assert.equal(result.state.merge, undefined);
  });
}

for (const kind of ["dismiss", "request changes"]) {
  test(`owner approval is rechecked before squash after the owner can ${kind}`, (t) => {
    const result = fixture(t, {
      advance: "none",
      ownerApproval: ownerReviewUrl,
      setup: ({ reviews, head }) => ({
        reviews: [...reviews, designatedReview(head)],
        reviewerChangesAfterProof: { id: 2, kind },
      }),
    });
    assert.equal(result.status, 3, result.stdout);
    assert.match(
      result.stdout,
      kind === "dismiss"
        ? /owning user.*current head/
        : /requested changes after the supplied approval/,
    );
    assert.equal(result.state.merge, undefined);
  });
}

for (const ownerApproval of ["none", ownerReviewUrl]) {
  for (const [labels, status] of [
    { labels: ["state:reporter"], status: 3 },
    { labels: ["state:reporter", "gate:owner-review"], status: 4 },
  ].map(({ labels, status }) => /** @type {const} */ ([labels, status]))) {
    test(`landing rechecks linked issue labels before squash with ${ownerApproval} and returns ${status}`, (t) => {
      const result = fixture(t, {
        advance: "none",
        ownerApproval,
        setup: ({ reviews, head }) => ({
          closes: [44],
          reviews: [...reviews, designatedReview(head)],
          issueLabelsAfterProof: { 44: labels },
        }),
      });
      assert.equal(result.status, status, result.stdout);
      assert.equal(result.state.merge, undefined);
    });
  }
}
