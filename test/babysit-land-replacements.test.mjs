import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  reviewUrl,
  deliveryMarker,
  originalBody,
  ownerReviewUrl,
  designatedReview,
  fixture,
} from "./helpers/babysit-land.mjs";

test("a permitted replacement push spends linked owner approval before any Delivery edit", (t) => {
  const result = fixture(t, {
    ownerApproval: ownerReviewUrl,
    setup: ({ reviews, head }) => ({
      reviews: [...reviews, designatedReview(head)],
    }),
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /renewed owner approval/);
  assert.ok(result.stdout.includes(result.replacement));
  assert.notEqual(result.replacement, result.head);
  assert.equal(result.validated, result.replacement);
  assert.equal(result.state.merge, undefined);
  assert.equal(result.state.reviews.length, 2);
  assert.equal(result.state.bodyEdit, undefined);
});

test("remote-head movement during local validation cannot authorize a push", (t) => {
  const result = fixture(t, {
    validate: ({ bare, tip }) =>
      `git --git-dir="${bare}" update-ref refs/heads/fixture ${tip}`,
  });
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /PR head changed/);
  assert.doesNotMatch(result.gitTrace, /^push /m);
  assert.equal(result.replacement, result.tip);
});

test("destination movement during local validation cannot authorize a push", (t) => {
  const result = fixture(t, {
    validate: ({ bare, base }) =>
      `git --git-dir="${bare}" update-ref refs/heads/main ${base}`,
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /destination changed after validation/);
  assert.doesNotMatch(result.gitTrace, /^push /m);
});

test("no more than three unchanged advances carry in one delivery attempt", (t) => {
  const result = fixture(t, {
    setup: { advanceOnCarry: true },
    maxDuration: 28,
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /base did not settle/);
  assert.equal(result.state.reviews.length, 4);
  assert.equal(result.gitTrace.match(/^push /gm).length, 3);
  assert.equal(result.state.merge, undefined);
  assert.equal(result.state.emitted, undefined);
});

test("a late finding on an intermediate carried head prevents the squash", (t) => {
  const result = fixture(t, {
    setup: { advanceOnCarry: 1, lateFindingOnCarry: 2 },
  });
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /^review-needed .*A later review needs disposition/,
  );
  const carried = result.state.reviews.filter((review) => review.id >= 100);
  assert.equal(carried.length, 2);
  assert.notEqual(carried[0].commit_id, carried[1].commit_id);
  assert.equal(result.state.merge, undefined);
});

test("a configured review dismissed after metadata proof prevents the squash", (t) => {
  const reviewer = JSON.parse(
    readFileSync(
      new URL("./fixtures/reviewers/codex.json", import.meta.url),
      "utf8",
    ),
  );
  const result = fixture(t, {
    advance: "none",
    setup: ({ reviews, head, reviewConfiguration }) => ({
      reviews: [
        ...reviews,
        {
          id: 2,
          user: { login: reviewer.account },
          state: "APPROVED",
          commit_id: head,
          body: "",
        },
      ],
      reviewConfiguration: { ...reviewConfiguration, reviewer },
      reviewerChangesAfterProof: { id: 2, kind: "dismiss" },
    }),
  });
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /Required external review is incomplete/);
  assert.ok(result.state.annotationReads?.length);
  assert.equal(result.state.merge, undefined);
});

for (const { attempt, conclusion, status, diagnostic } of [
  {
    attempt: "failed",
    conclusion: "failure",
    status: 5,
    diagnostic: /Validation failed: PR metadata/,
  },
  {
    attempt: "pending",
    conclusion: null,
    status: 6,
    diagnostic: /Delivery deadline expired/,
  },
  {
    attempt: "successful but unattested",
    conclusion: "success",
    status: 3,
    diagnostic: /settled without proof of the current Delivery body/,
  },
]) {
  test(`landing with a configured reviewer refuses a ${attempt} metadata rerun observed before squash`, (t) => {
    const reviewer = JSON.parse(
      readFileSync(
        new URL("./fixtures/reviewers/codex.json", import.meta.url),
        "utf8",
      ),
    );
    const result = fixture(t, {
      advance: "none",
      // Only the refusal that settles may finish early. Leave it headroom.
      maxDuration: status === 3 ? 40 : 12,
      setup: ({ reviews, head, reviewConfiguration }) => ({
        reviews: [
          ...reviews,
          {
            id: 2,
            user: { login: reviewer.account },
            state: "APPROVED",
            commit_id: head,
            body: "",
          },
        ],
        reviewConfiguration: { ...reviewConfiguration, reviewer },
        metadataRerunOnReviewerRead: { conclusion },
      }),
    });
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.match(result.stdout, diagnostic);
    assert.ok(result.state.checkReadsAfterProof >= 2);
    assert.equal(result.state.merge, undefined);
  });
}

test("an active external review request blocks landing before a replacement push", (t) => {
  const reviewer = JSON.parse(
    readFileSync(
      new URL("./fixtures/reviewers/codex.json", import.meta.url),
      "utf8",
    ),
  );
  const result = fixture(t, {
    setup: ({ reviews, head, reviewConfiguration }) => ({
      reviews: [
        ...reviews,
        {
          id: 2,
          user: { login: reviewer.account },
          state: "PENDING",
          commit_id: head,
          body: "",
        },
      ],
      reviewConfiguration: { ...reviewConfiguration, reviewer },
      comments: [
        {
          login: "agent",
          body: reviewer.request.comment,
          createdAt: new Date().toISOString(),
        },
      ],
    }),
  });
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /Required external review is incomplete/);
  assert.equal(result.replacement, result.head);
  assert.equal(result.state.emitted, undefined);
});

const landingReviewer = {
  version: 1,
  account: "external-reviewer",
  request: { comment: "@external-reviewer review", onOpen: true },
  unavailable: ["Review unavailable"],
  bounds: { responseMinutes: 5, reviewMinutes: 10, reviewRequests: 2 },
};

test("a terminal no-response outcome permits a validated private-plan branch update after an old-head read", (t) => {
  for (const installed of [false, true]) {
    const result = fixture(t, {
      installed,
      setup: ({ reviewConfiguration }) => ({
        reviewConfiguration: {
          ...reviewConfiguration,
          reviewer: landingReviewer,
        },
        createdAt: "2026-12-03T08:30:00Z",
        replacementPushTime: "2026-12-03T09:00:00Z",
        replacementObservation: "old first",
        private: true,
        planRulesets: true,
        protectionStatus: 403,
        protectionMessage: "Resource not accessible by integration",
        factoryConfiguration: { version: 3, labels: { skip: "custom:hand" } },
        labels: ["custom:hand"],
      }),
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(result.state.oldReplacementReads > 1);
    assert.notEqual(result.replacement, result.head);
    assert.equal(result.validated, result.replacement);
    assert.equal(result.state.merge.expectedHead, result.replacement);
    assert.equal(result.state.reviews.at(-1).commit_id, result.replacement);
    assert.ok(result.state.reviews.at(-1).body.includes(reviewUrl));
    assert.ok(
      result.state.reviews.at(-1).body.includes("unchanged full patch"),
    );
    assert.match(result.state.body, deliveryMarker);
    assert.ok(result.state.annotationReads.length);
    assert.deepEqual(result.state.emitted, [
      `✅ **Delivered without configured review**\n\nHead \`${result.replacement}\` · No review request was required for this head.\n\n<sub>Generated by AI</sub>`,
    ]);
  }
});

/** @type {[string, number, RegExp][]} */
const confirmationStops = [
  ["platform head", 2, /GitHub returned a{40}/],
  ["remote head", 2, /remote PR head changed on origin/],
  ["destination", 3, /destination read returned other@/],
  ["identity", 3, /PR identity or destination changed/],
  ["remote destination", 3, /remote PR destination changed.*HEAD → other\./],
  ["missing", 1, /Could not verify the current PR destination and head/],
  ["old forever", 6, /Delivery deadline expired.*Replacement confirmation/],
];
for (const [mode, status, reason] of confirmationStops) {
  for (const installed of [false, true]) {
    test(`${installed ? "installed" : "source"} replacement confirmation stops on ${mode}`, (t) => {
      const result = fixture(t, {
        installed,
        setup: { replacementObservation: mode },
        maxDuration: mode === "old forever" ? 7 : 22,
      });
      assert.equal(result.status, status, result.stdout + result.stderr);
      assert.match(result.stdout, reason);
      assert.equal(result.gitTrace.match(/^push /gm).length, 1);
      assert.equal(
        result.replacement,
        mode === "remote head" ? result.tip : result.validated,
      );
      assert.ok(result.stdout.includes(result.validated));
      assert.match(result.stdout, /fixture.*main@/);
      if (mode === "remote head") assert.ok(result.stdout.includes(result.tip));
      if (mode === "old forever") {
        assert.ok(result.stdout.includes(result.head));
        assert.ok(result.state.oldReplacementReads > 1);
      }
      assert.equal(result.state.reviews.length, 1);
      assert.equal(result.state.body, originalBody);
      assert.equal(result.state.merge, undefined);
    });
  }
}

test("a base advance during replacement confirmation updates again", (t) => {
  for (const installed of [false, true]) {
    const result = fixture(t, {
      installed,
      setup: { replacementObservation: "base advance" },
      maxDuration: 28,
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(result.state.confirmationAdvanced);
    assert.equal(result.gitTrace.match(/^push /gm).length, 2);
    const carried = result.state.reviews.filter((review) => review.id >= 100);
    assert.equal(carried.length, 2);
    assert.equal(carried.at(-1).commit_id, result.replacement);
    assert.equal(result.state.merge.expectedHead, result.replacement);
  }
});

test("the old PR head is rejected after replacement confirmation", (t) => {
  const result = fixture(t, {
    setup: { replacementObservation: "regression" },
  });
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /PR head changed/);
  assert.ok(result.stdout.includes(result.head));
  assert.ok(result.stdout.includes(result.replacement));
  assert.equal(result.gitTrace.match(/^push /gm).length, 1);
  assert.equal(result.state.reviews.length, 2);
  assert.equal(result.state.body, originalBody);
  assert.equal(result.state.merge, undefined);
});

for (const [label, checkState, status] of [
  ["successful only on the previous head", null, 6],
  ["pending on the replacement", "EXPECTED", 6],
  ["failing on the replacement", "FAILURE", 5],
]) {
  test(`replacement cannot merge with required checks ${label}`, (t) => {
    const result = fixture(t, {
      maxDuration: 7,
      setup: ({ head, checks }) => ({
        checksByHead: { [head]: checks },
        replacementChecks: checkState
          ? [{ ...checks[0], state: checkState }, checks[1]]
          : [],
      }),
    });
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.equal(result.validated, result.replacement);
    assert.equal(result.state.reviews.at(-1).commit_id, result.replacement);
    assert.equal(result.state.body, originalBody);
    assert.equal(result.state.merge, undefined);
  });
}

/** @type {[string, string[], Record<string, string>, RegExp][]} */
const settledReviewerCases = [
  ["no response", [], {}, /did not respond within 5 minutes/],
  ["unavailable", ["Review unavailable"], {}, /reviewer unavailable/],
  [
    "review deadline expired",
    ["Review started"],
    {},
    /did not review within 10 minutes/,
  ],
  [
    "request bound reached",
    [],
    { pushedAt: "2026-12-03T08:31:00Z" },
    /review request bound reached \(2\)/,
  ],
];
for (const [label, replies, overrides, reason] of settledReviewerCases) {
  test(`landing records the settled reviewer outcome when ${label}`, (t) => {
    const now = "2026-12-03T08:30:00Z";
    const result = fixture(t, {
      advance: "none",
      setup: ({ reviewConfiguration }) => ({
        reviewConfiguration: {
          ...reviewConfiguration,
          reviewer: landingReviewer,
        },
        createdAt: now,
        comments: [
          {
            login: "agent",
            body: landingReviewer.request.comment,
            createdAt: now,
          },
          ...replies.map((body) => ({
            login: landingReviewer.account,
            body,
            createdAt: now,
          })),
        ],
        ...overrides,
      }),
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(result.state.merge.expectedHead, result.head);
    assert.equal(result.state.emitted.length, 1);
    assert.match(result.state.emitted[0], reason);
    assert.match(result.state.emitted[0], new RegExp(result.head));
  });
}

test("a settled GitHub merge failure does not retry", (t) => {
  const result = fixture(t, { advance: "none", setup: { mergeStatus: 405 } });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /GitHub answered PUT.*405/);
  assert.equal(
    result.state.requests.filter(
      (line) => line === "PUT /repos/example/repository/pulls/12/merge",
    ).length,
    1,
  );
});

test("the exact edited body must pass metadata validation even if a check passed", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: ({ body }) => ({
      body: body.replace("## Merge Danger", "## Untitled"),
    }),
  });
  assert.equal(result.status, 5, result.stdout + result.stderr);
  assert.match(result.stdout, /Edited PR metadata failed/);
  assert.ok(result.state.bodyEdit);
  assert.equal(result.state.merge, undefined);
});
