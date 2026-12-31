import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  entry,
  repository,
  pullUrl,
  reviewUrl,
  recordedDeclaration,
  recordedChecks,
  deliveryMarker,
  originalBody,
  fixture,
} from "./helpers/babysit-land.mjs";

const { deliveryBody } = await import(
  new URL("./land-evidence.mjs", entry).href
);

test("land requires a caller-selected deadline and emits one outcome line", () => {
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(entry),
      "12",
      "a".repeat(40),
      "https://github.com/example/repository/pull/12#pullrequestreview-1",
      "--validate",
      "pnpm validate",
    ],
    { encoding: "utf8", timeout: 5000 },
  );
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stdout,
    /^error example\/repository#12 a{12} .*--max-duration.* https:\/\/github\.com\/example\/repository\/pull\/12\n$/,
  );
});

test("land requires an explicit owner-approval argument", () => {
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(entry),
      "12",
      "a".repeat(40),
      reviewUrl,
      "--validate",
      "pnpm validate",
      "--max-duration",
      "10",
    ],
    { encoding: "utf8", timeout: 5000 },
  );
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /--owner-approval none\|<review link>/);
});

function rewriteDelivery(checks) {
  return deliveryBody(
    {
      body: originalBody.replace(recordedChecks, checks),
      headCommit: "a".repeat(40),
      url: pullUrl,
    },
    { requiredChecks: ["Test"], location: "github", revision: "b".repeat(40) },
    { checks: [{ name: "Test", state: "pass" }] },
    "git diff --check",
    [],
    { id: null, count: 0 },
  );
}

for (const [format, declaration] of [
  ["code-formatted", `\`${recordedDeclaration}\``],
  ["plain-text", recordedDeclaration],
]) {
  test(`Delivery refresh accepts a ${format} declaration beside its command`, () => {
    const body = rewriteDelivery(
      `PR metadata, [Test](https://example.com/checks) and Read set passed · GitHub · \`pnpm validate\` · declaration ${declaration}`,
    );
    assert.match(body, deliveryMarker);
    assert.equal(
      body.replace(deliveryMarker, ""),
      originalBody
        .replace("old head", "a".repeat(40))
        .replace(
          recordedChecks,
          `[Test](<${pullUrl}/checks>) passed · github · \`pnpm validate\` · declaration ${"b".repeat(40)}`,
        ),
    );
  });
}

for (const [problem, checks] of [
  [
    "a missing command",
    `Test passed · GitHub · declaration ${recordedDeclaration}`,
  ],
  [
    "a declaration without a command",
    `Test passed · GitHub · declaration \`${recordedDeclaration}\``,
  ],
  [
    "a blank command",
    `Test passed · GitHub · \` \` · declaration \`${recordedDeclaration}\``,
  ],
  [
    "multiple commands",
    `Test passed · GitHub · \`pnpm validate\` or \`other command\` · declaration \`${recordedDeclaration}\``,
  ],
]) {
  test(`Delivery refresh refuses ${problem}`, () => {
    assert.throws(() => rewriteDelivery(checks), {
      outcome: "owner",
      message: /Record the repository's required check command/,
    });
  });
}

test("installed landing validates a replacement, leases the push, refreshes Delivery and merges its exact bytes", (t) => {
  const result = fixture(t, {
    installed: true,
    setup: {
      body: originalBody.replace(
        "declaration old",
        `declaration \`${recordedDeclaration}\``,
      ),
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const { head, replacement, state } = result;
  assert.notEqual(head, replacement);
  assert.equal(result.validated, replacement);
  assert.match(
    result.gitTrace,
    new RegExp(
      `push --no-follow-tags --recurse-submodules=no --force-with-lease=refs/heads/fixture:${head} origin ${replacement}:refs/heads/fixture`,
    ),
  );
  assert.equal(
    result.stdout,
    `merged example/repository#12 ${replacement.slice(0, 12)} squashed as cccccccccccc https://github.com/example/repository/commit/${"c".repeat(40)}\n`,
  );
  assert.equal(state.merge.expectedHead, replacement);
  assert.equal(state.merge.method, "squash");
  assert.equal(state.merge.title, "fix: fixture title (#12)");
  assert.equal(state.merge.body, state.body);
  const expected = originalBody
    .replace("old head", replacement)
    .replace(
      recordedChecks,
      `[CI](<${pullUrl}/checks>) passed, [PR metadata](<${pullUrl}/checks>) passed · github · \`pnpm validate\` · declaration ${result.tip}`,
    )
    .replace(
      "Existing validation passed.  ",
      `Existing validation passed.  \r\n  Patch identity verified for this branch update and local validation (\`git rev-parse HEAD > "$LAND_VALIDATION"\`) passed on ${replacement}.`,
    );
  assert.match(state.body, deliveryMarker);
  assert.equal(state.body.replace(deliveryMarker, ""), expected);
  assert.equal(state.reviews.length, 2);
  assert.equal(state.reviews[1].commit_id, replacement);
  assert.equal(
    state.reviews[1].body.split("\n")[0],
    "✅ **Round 1 holds: no findings.** Merging.",
  );
  assert.match(
    state.reviews[1].body,
    /non-overlapping advance and unchanged full patch/,
  );
  assert.equal(state.emitted, undefined);
  assert.ok(state.metadataReads >= 2);
  assert.ok(
    state.annotationReads.includes(
      `/repos/${repository}/check-runs/24/annotations`,
    ),
  );
});

test("installed landing accepts the current edit when event and content edit times differ", (t) => {
  const result = fixture(t, {
    advance: "none",
    installed: true,
    setup: {
      bodyEditedAt: "2026-12-06T07:05:55Z",
      metadataEventAt: "2026-12-06T07:05:56Z",
    },
    maxDuration: 12,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.state.merge.body, result.state.body);
  assert.match(
    result.state.merge.body,
    /Keep this finding byte for byte\. {2}\r\n/,
  );
});

for (const precedingEditAt of [
  "2026-12-06T07:05:54Z",
  "2026-12-06T07:05:55Z",
]) {
  const deliveryEditAt = "2026-12-06T07:05:55Z";
  const sameSecond = precedingEditAt === deliveryEditAt;
  test(`installed initial delivery waits through a delayed ${sameSecond ? "same-second" : "earlier"} body-edit run`, (t) => {
    const result = fixture(t, {
      advance: "none",
      installed: true,
      setup: {
        bodyEdit: {
          id: "PRECEDING_EDIT",
          count: 1,
          deletedAt: null,
          editedAt: precedingEditAt,
        },
        bodyEditedAt: deliveryEditAt,
        metadataEventAt: sameSecond ? deliveryEditAt : "2026-12-06T07:05:56Z",
        earlierMetadataBody: originalBody,
        earlierMetadataEventAt: precedingEditAt,
      },
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(result.state.annotationReads, [
      `/repos/${repository}/check-runs/23/annotations`,
      `/repos/${repository}/check-runs/24/annotations`,
    ]);
    assert.equal(result.state.bodyEdit.count, 2);
    assert.equal(result.state.merge.body, result.state.body);
  });
}

test("a stale Delivery marker after a later body edit is rewritten, not refused", (t) => {
  const staleMarker = ` <!-- repo-canon:delivery-edit ${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}:${"0".repeat(64)} -->`;
  const result = fixture(t, {
    advance: "none",
    setup: {
      body: originalBody.replace(
        "declaration old",
        `declaration \`${recordedDeclaration}\`${staleMarker}`,
      ),
      bodyEdit: {
        id: "LATER_SUMMARY_EDIT",
        count: 2,
        deletedAt: null,
        editedAt: "2026-12-03T09:00:00Z",
      },
      priorBodyEdits: [
        {
          id: "EARLIER_DELIVERY_EDIT",
          count: 1,
          deletedAt: null,
          editedAt: "2026-12-03T08:50:00Z",
        },
      ],
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.ok(!result.state.body.includes(staleMarker));
  assert.match(result.state.body, deliveryMarker);
  assert.equal(
    result.state.body.replace(deliveryMarker, ""),
    originalBody
      .replace("old head", result.head)
      .replace(
        recordedChecks,
        `[CI](<${pullUrl}/checks>) passed, [PR metadata](<${pullUrl}/checks>) passed · github · \`pnpm validate\` · declaration ${result.tip}`,
      ),
  );
  assert.equal(result.state.bodyEdit.count, 3);
  assert.equal(result.state.merge.body, result.state.body);
  assert.ok(
    result.state.annotationReads.includes(
      `/repos/${repository}/check-runs/24/annotations`,
    ),
  );
});

test("a same-second non-edit pass cannot end the wait for this edit's run", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { metadataUnrelated: true },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(result.state.annotationReads, [
    "/repos/example/repository/check-runs/24/annotations",
  ]);
  assert.equal(result.state.merge.body, result.state.body);
  assert.match(result.state.body, / · github · `pnpm validate` · declaration /);
  assert.doesNotMatch(result.state.body, /LAND_VALIDATION/);
});

test("installed landing finds the current edit after a later unrelated metadata run succeeds", (t) => {
  const result = fixture(t, {
    advance: "none",
    installed: true,
    setup: { metadataUnrelatedLater: true },
    maxDuration: 12,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.state.merge.body, result.state.body);
});

for (const proof of [
  "missingMetadataDigest",
  "wrongMetadataDigest",
  "metadataRerun",
]) {
  test(`a completed run for this edit with ${proof} ends delivery`, (t) => {
    const result = fixture(t, {
      advance: "none",
      setup: { [proof]: true },
    });
    assert.equal(result.status, 3, result.stdout);
    assert.match(
      result.stdout,
      /settled without proof of the current Delivery body/,
    );
    assert.deepEqual(result.state.annotationReads, [
      `/repos/example/repository/check-runs/${proof === "metadataRerun" ? 25 : 24}/annotations`,
    ]);
    assert.equal(result.state.merge, undefined);
  });
}

for (const { label, setup, status } of [
  { label: "another PR", setup: { metadataPull: 13 }, status: 6 },
  { label: "another head", setup: { metadataHead: "e".repeat(40) }, status: 6 },
  {
    label: "an unsuccessful run",
    setup: { metadataConclusion: "failure" },
    status: 5,
  },
]) {
  test(`land refuses metadata from ${label}`, (t) => {
    const result = fixture(t, {
      advance: "none",
      setup: { ...setup, metadataReads: 1 },
      maxDuration: 6,
    });
    assert.equal(result.status, status, result.stdout);
    assert.equal(result.state.annotationReads, undefined);
    assert.equal(result.state.merge, undefined);
  });
}

test("an HTTP 200 GraphQL authorization refusal stops before dependent reads", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      checksResponse: {
        errors: [
          { type: "FORBIDDEN", message: "Checks require additional access" },
        ],
      },
    },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(
    result.stdout,
    /Credential refused: .*Checks require additional access/,
  );
  assert.equal(result.state.requests.at(-1), "POST /graphql");
  assert.ok(
    !result.state.requests.some((request) => request.endsWith("/actions/runs")),
  );
  assert.equal(result.state.bodyEdit, undefined);
  assert.equal(result.state.merge, undefined);
});

test("an HTTP 200 GraphQL refusal of the destination read stops as owner", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      pullDestinationErrors: [
        {
          type: "FORBIDDEN",
          message: "Destination requires additional access",
        },
      ],
    },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stdout, /^owner .*Credential refused: /);
  assert.equal(result.state.bodyEdit, undefined);
  assert.equal(result.state.merge, undefined);
});

test("malformed GraphQL errors invalidate otherwise usable check data", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: ({ checks }) => ({
      checksResponse: {
        errors: "unreadable",
        data: {
          repository: {
            object: {
              statusCheckRollup: {
                contexts: {
                  nodes: checks,
                  pageInfo: { hasNextPage: false, endCursor: null },
                },
              },
            },
          },
        },
      },
    }),
  });
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /Could not read pull request checks/);
  assert.ok(
    !result.state.requests.some((request) => request.endsWith("/actions/runs")),
  );
  assert.equal(result.state.merge, undefined);
});

test("landing stops when reading push activity is forbidden", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { failActivity: true, activityStatus: 403 },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stdout, /Credential refused/);
  assert.equal(
    result.state.requests.at(-1),
    `GET /repos/${repository}/activity`,
  );
  assert.equal(result.state.merge, undefined);
});

for (const interruption of ["overwritten", "unverifiable"]) {
  test(`a Delivery write leaves ${interruption} history for the caller without restoring any bytes`, (t) => {
    const result = fixture(t, {
      advance: "none",
      setup: { editInterruption: interruption },
    });
    assert.equal(result.status, 3, result.stdout);
    assert.match(
      result.stdout,
      interruption === "overwritten"
        ? /overwrote intervening PR body revision OVERWRITTEN_REVISION/
        : /exact edit identity could not be confirmed/,
    );
    assert.equal(
      result.state.requests.filter(
        (line) => line === `PATCH /repos/${repository}/pulls/12`,
      ).length,
      1,
    );
    assert.equal(result.state.merge, undefined);
  });
}

for (const restoredAt of ["2026-12-06T07:05:55Z", "2026-12-06T07:05:56Z"]) {
  test(`retry refuses a restoration at ${restoredAt} even with a matching older attestation`, (t) => {
    const result = fixture(t, {
      advance: "none",
      setup: {
        bodyEditedAt: "2026-12-06T07:05:55Z",
        metadataEventAt: "2026-12-06T07:05:56Z",
        delayRequest: `PUT /repos/${repository}/pulls/12/merge`,
      },
      retry: ({ bodyEdit, priorBodyEdits }) => ({
        freezeMetadata: true,
        delayRequest: null,
        bodyEdit: {
          ...bodyEdit,
          id: "RESTORED",
          editedAt: restoredAt,
          count: 4,
        },
        priorBodyEdits: [
          { ...bodyEdit, id: "INTERVENING", count: 3 },
          bodyEdit,
          ...priorBodyEdits,
        ],
      }),
      maxDuration: 12,
    });
    assert.equal(result.first.status, 6, result.first.stdout);
    assert.match(result.first.stdout, /PR metadata validated/);
    assert.equal(result.status, 3, result.stdout);
    assert.match(
      result.stdout,
      /Delivery marker does not identify the current PR body revision/,
    );
    assert.equal(result.state.bodyEdit.id, "RESTORED");
    assert.equal(result.state.annotationReads.length, 1);
    assert.equal(result.state.merge, undefined);
  });
}

test("a new body revision after metadata validation prevents the squash even when the bytes match", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { editBeforeSquash: true },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stdout, /verified Delivery body was edited again/);
  assert.equal(result.state.merge, undefined);
});

test("landing rechecks the attestation if a newer attempt supersedes it before squash", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { metadataRerunAfterProof: true },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.deepEqual(result.state.annotationReads, [
    `/repos/${repository}/check-runs/24/annotations`,
    `/repos/${repository}/check-runs/25/annotations`,
  ]);
  assert.equal(result.state.merge, undefined);
});

test("the final edit check precedes the private-plan destination check", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      private: true,
      planRulesets: true,
      planProtection: true,
      changeDestinationOnFinalRevision: true,
    },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stdout, /PR destination changed/);
  assert.equal(result.state.revisionsAfterProof, 1);
  assert.equal(result.state.merge, undefined);
});

for (const proofArrives of [false, true]) {
  test(`retry after a confirmed Delivery edit ${proofArrives ? "uses the matching proof" : "cannot reuse the pre-edit pass"}`, (t) => {
    const result = fixture(t, {
      advance: "none",
      setup: {
        freezeMetadata: true,
        bodyEditedAt: "2026-12-06T07:05:55Z",
        metadataEventAt: "2026-12-06T07:05:56Z",
      },
      retry: { freezeMetadata: !proofArrives, metadataReads: 1 },
      maxDuration: proofArrives ? 10 : 4,
    });
    assert.equal(result.first.status, 6, result.first.stdout);
    assert.equal(result.status, proofArrives ? 0 : 6, result.stdout);
    assert.equal(result.state.bodyEdit.count, 2);
    if (proofArrives) {
      assert.equal(result.state.merge.body, result.state.body);
      assert.ok(result.state.annotationReads.length);
    } else assert.equal(result.state.merge, undefined);
  });
}

for (const superseded of [false, true]) {
  test(`installed retry ${superseded ? "refuses an unattested rerun of the identified edit" : "waits for the current edit after seeing an earlier body-edit attestation"}`, (t) => {
    const result = fixture(t, {
      advance: "none",
      installed: true,
      setup: {
        freezeMetadata: true,
        bodyEditedAt: "2026-12-06T07:05:55Z",
        metadataEventAt: "2026-12-06T07:05:56Z",
      },
      retry: {
        freezeMetadata: false,
        earlierMetadataBody: originalBody,
        metadataRerunAfterProof: superseded,
      },
      maxDuration: superseded ? 22 : 12,
    });
    assert.equal(result.first.status, 6, result.first.stdout);
    assert.match(result.first.stdout, /Last completed: Delivery body edit/);
    const jobs = superseded ? [23, 24, 25] : [23, 24];
    assert.deepEqual(
      result.state.annotationReads,
      jobs.map((job) => `/repos/${repository}/check-runs/${job}/annotations`),
      result.stdout,
    );
    assert.equal(result.status, superseded ? 3 : 0, result.stdout);
    assert.equal(result.state.bodyEdit.count, 2);
    if (superseded) {
      assert.match(
        result.stdout,
        /settled without proof of the current Delivery body/,
      );
      assert.equal(result.state.merge, undefined);
    } else assert.equal(result.state.merge.body, result.state.body);
  });
}

test("the trusted metadata entry point attests only an edited body it validated", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "babysit-metadata-event-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const event = join(dir, "event.json");
  const head = "b".repeat(40);
  const title = "fix: fixture title";
  const invoke = (action, body) => {
    writeFileSync(
      event,
      JSON.stringify({
        action,
        changes: action === "edited" ? { body: { from: "prior body" } } : {},
        pull_request: { number: 12, title, body, head: { sha: head } },
      }),
    );
    return spawnSync(
      process.execPath,
      [".github/scripts/validate.mjs", "pr-metadata"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: "pull_request_target",
          GITHUB_EVENT_PATH: event,
        },
      },
    );
  };
  const digest = createHash("sha256")
    .update(JSON.stringify([12, head, title, originalBody]))
    .digest("hex");
  const edited = invoke("edited", originalBody);
  assert.equal(edited.status, 0, edited.stderr);
  assert.match(
    edited.stdout,
    new RegExp(`::notice title=Repo Canon PR metadata body edit::${digest}`),
  );
  const reopened = invoke("reopened", originalBody);
  assert.equal(reopened.status, 0, reopened.stderr);
  assert.doesNotMatch(reopened.stdout, /::notice/);
  const invalid = invoke("edited", "");
  assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
  assert.doesNotMatch(invalid.stdout, /::notice/);
});

test("the SSH permission diagnostic stops the attempted push with an owner handoff", (t) => {
  const result = fixture(t, { setup: { refusePush: "ssh" } });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /Git credential was refused/);
  assert.equal(result.gitTrace.match(/^push /gm).length, 1);
  assert.equal(result.replacement, result.head);
  assert.equal(result.state.bodyEdit, undefined);
  assert.equal(result.state.merge, undefined);
});

test("a fenced Delivery example cannot supply the actual fields", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: ({ body }) => ({
      body: body
        .replace("- **Head:** old head", "```markdown\r\n- **Head:** old head")
        .replace(
          "- **Internal review:** Holding review linked separately.",
          "- **Internal review:** Holding review linked separately.\r\n```",
        ),
    }),
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /Delivery needs exactly one Head field/);
  assert.equal(result.state.bodyEdit, undefined);
});

test("landing refuses a code-formatted declaration alone before editing Delivery or merging", (t) => {
  const body = originalBody.replace(
    recordedChecks,
    `Test passed · GitHub · declaration \`${recordedDeclaration}\``,
  );
  const result = fixture(t, { advance: "none", setup: { body } });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /Record the repository's required check command/);
  assert.equal(result.state.body, body);
  assert.equal(result.state.bodyEdit, undefined);
  assert.equal(result.state.merge, undefined);
});

test("landing uses the replacement credential while waiting for a typed pending check", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { refusePending: true, rotateCredentialWhileWaiting: true },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^merged /);
  assert.equal(result.state.pendingAfterRefusal, true);
  assert.ok(result.state.pendingReads >= 2);
  assert.equal(
    result.state.requests.filter(
      (line) => line === "PUT /repos/example/repository/pulls/12/merge",
    ).length,
    2,
  );
  assert.equal(
    result.state.requests.filter(
      (line) => line === "PATCH /repos/example/repository/pulls/12",
    ).length,
    1,
  );
  assert.equal(result.state.merge.body, result.state.body);
});

test("installed landing uses the credential supplied after local validation", (t) => {
  const result = fixture(t, {
    installed: true,
    validate:
      'git rev-parse HEAD > "$LAND_VALIDATION" && cp "$LAND_CREDENTIAL.next" "$LAND_CREDENTIAL"',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.validated, result.replacement);
  assert.equal(result.state.merge.expectedHead, result.validated);
  assert.doesNotMatch(
    result.stdout + result.stderr + result.state.body,
    /fixture-credential|replacement-credential/,
  );
});

/** @type {[string, string, RegExp][]} */
const credentialSourceFailures = [
  ["empty", ': > "$LAND_CREDENTIAL"', /credential source supplied no token/],
  [
    "unreadable",
    ': > "$LAND_CREDENTIAL.fail"',
    /credential source failed to supply a token/,
  ],
];
for (const [label, command, detail] of credentialSourceFailures) {
  test(`landing hands an ${label} credential to the owner before sending the request`, (t) => {
    const result = fixture(t, {
      validate: `git rev-parse HEAD > "$LAND_VALIDATION" && ${command}`,
    });
    assert.equal(result.status, 3, result.stdout + result.stderr);
    assert.match(result.stdout, /^owner .*[^.]\. Ask the owner how to proceed/);
    assert.match(result.stdout, detail);
    assert.doesNotMatch(
      result.stdout + result.stderr + result.state.body,
      /fixture-credential|replacement-credential/,
    );
    assert.ok(result.validated);
    assert.equal(result.state.credentialMismatch, undefined);
    assert.equal(result.replacement, result.head);
    assert.equal(result.state.body, originalBody);
    assert.equal(result.state.merge, undefined);
  });
}

test("landing hands a 401 for the replacement credential to the owner without retrying", (t) => {
  const result = fixture(t, {
    setup: { refuseReplacement: true },
    validate: 'cp "$LAND_CREDENTIAL.next" "$LAND_CREDENTIAL"',
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /^owner .*with 401: Bad credentials/);
  assert.doesNotMatch(
    result.stdout + result.stderr + result.state.body,
    /fixture-credential|replacement-credential/,
  );
  assert.equal(result.state.credentialRefusals, 1);
  assert.equal(result.replacement, result.head);
  assert.equal(result.state.body, originalBody);
  assert.equal(result.state.merge, undefined);
});
