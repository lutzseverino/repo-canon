import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  connect,
  PlatformError,
  platformErrorReasons,
} from "../vendor/postern/postern.mjs";
import {
  checkRollup,
  workflowRuns,
  reviewComments,
  pushActivity,
  conversationComments,
} from "../.agents/skills/babysit/platform.mjs";
import { fixtureFetch } from "./fixtures/postern-babysit.mjs";
import { main as wait } from "../.agents/skills/babysit/wait.mjs";
import { main as merge } from "../.agents/skills/babysit/merge.mjs";
import { runIssueContractValidation } from "../vendor/repo-canon/validate-issue-contract.mjs";
import {
  awaitingTicketFeedback,
  ticketBody,
} from "./helpers/issue-contracts.mjs";

const head = "a".repeat(40);
const json = (data) =>
  new Response(JSON.stringify(data), {
    headers: { "content-type": "application/json" },
  });
const page = (nodes, more = false, cursor = null) => ({
  nodes,
  pageInfo: { hasNextPage: more, endCursor: cursor },
});
const rollup = (contexts) => ({
  data: { repository: { object: { statusCheckRollup: { contexts } } } },
});
const check = {
  __typename: "CheckRun",
  name: "CI",
  status: "COMPLETED",
  conclusion: "SUCCESS",
  detailsUrl: "https://ci/1",
  startedAt: "2026-10-01T01:00:00Z",
};
const repository = "https://github.com/example/repository";

test("the published Postern bundle and license match their recorded checksums", () => {
  const metadata = readFileSync(
    new URL("../vendor/postern/README.md", import.meta.url),
    "utf8",
  );
  assert.match(metadata, /postern-1\.4\.0\.tgz/);
  for (const [file, label] of [
    ["postern.mjs", "Bundle"],
    ["LICENSE", "License"],
  ]) {
    const bytes = readFileSync(
      new URL(`../vendor/postern/${file}`, import.meta.url),
    );
    const digest = createHash("sha256").update(bytes).digest("hex");
    assert.ok(metadata.includes(`${label} SHA-256: \`${digest}\``));
  }
  assert.match(
    metadata,
    /94df0e101ce43fecefabe685f5785199bc4d8f49292057551634e9f8eae58c43/,
  );
});

test("a check read succeeds after a single GitHub 503", async () => {
  const responses = [
    new Response(null, { status: 503 }),
    json(rollup(page([check]))),
  ];
  const connection = connect(repository, {
    fetch: async () => responses.shift(),
  });
  const checks = await checkRollup(connection, head);
  assert.equal(checks[0].detailsUrl, check.detailsUrl);
});

test("check reads paginate by immutable head and retain links and workflow identity", async () => {
  const calls = [];
  const connection = connect(repository, {
    fetch: async (_url, options) => {
      const { query, variables } = JSON.parse(options.body);
      assert.ok(query.includes("object(expression: $head)"));
      calls.push(variables);
      return json(
        rollup(
          variables.after === null
            ? page(
                [
                  {
                    ...check,
                    checkSuite: {
                      workflowRun: { workflow: { name: "CI workflow" } },
                    },
                  },
                ],
                true,
                "next",
              )
            : page([
                {
                  __typename: "StatusContext",
                  context: "external",
                  state: "SUCCESS",
                  targetUrl: "https://ci/2",
                },
              ]),
        ),
      );
    },
  });
  const checks = await checkRollup(connection, head);
  assert.deepEqual(
    calls.map(({ head: commit, after }) => [commit, after]),
    [
      [head, null],
      [head, "next"],
    ],
  );
  assert.equal(checks[0].workflowName, "CI workflow");
  assert.equal(checks[0].detailsUrl, "https://ci/1");
  assert.equal(checks[1].targetUrl, "https://ci/2");
});

test("missing, failed and unknown check facts fail instead of passing", async () => {
  for (const response of [
    {},
    { data: { repository: { object: null } } },
    { errors: [{ message: "denied" }], ...rollup(page([])) },
    rollup({ nodes: [] }),
    rollup(page([null])),
    rollup(page([{ ...check, status: undefined }])),
    rollup(page([{ ...check, status: "UNKNOWN" }])),
    rollup(page([{ ...check, conclusion: null }])),
    rollup(page([{ ...check, startedAt: null }])),
    rollup(page([{ ...check, conclusion: "UNKNOWN" }])),
    rollup(
      page([
        { __typename: "StatusContext", context: "external", state: "UNKNOWN" },
      ]),
    ),
    rollup(page([], true, null)),
    rollup(page([], true, "loop")),
  ]) {
    const connection = connect(repository, {
      fetch: async () => json(response),
    });
    await assert.rejects(checkRollup(connection, head), {
      reason: "invalidResponse",
    });
  }
});

test("conversation comments retain their latest edit time when supplied", () => {
  const comment = {
    user: { login: "reviewer[bot]" },
    created_at: "2026-11-11T02:47:43Z",
    body: "Review in progress",
  };
  assert.deepEqual(
    conversationComments([
      [comment],
      [{ ...comment, updated_at: "2026-11-11T04:54:46Z" }],
    ]),
    [
      {
        login: "reviewer[bot]",
        createdAt: "2026-11-11T02:47:43Z",
        body: "Review in progress",
      },
      {
        login: "reviewer[bot]",
        createdAt: "2026-11-11T02:47:43Z",
        updatedAt: "2026-11-11T04:54:46Z",
        body: "Review in progress",
      },
    ],
  );
  for (const updated_at of ["not a time", "", null]) {
    assert.throws(() => conversationComments([[{ ...comment, updated_at }]]), {
      reason: "invalidResponse",
    });
  }
});

test("Access supplements reject missing workflow, review-thread and push facts", () => {
  for (const pages of [
    [{}],
    [{ workflow_runs: [null] }],
    [{ workflow_runs: [{ workflow_id: 1, name: "CI", status: "unknown" }] }],
    [
      {
        workflow_runs: [
          { workflow_id: 1, name: "CI", status: "completed", conclusion: null },
        ],
      },
    ],
  ])
    assert.throws(() => workflowRuns(pages), { reason: "invalidResponse" });
  for (const pages of [
    [{}],
    [[{}]],
    [[{ pull_request_review_id: 1, in_reply_to_id: "invalid" }]],
  ])
    assert.throws(() => reviewComments(pages), { reason: "invalidResponse" });
  for (const pages of [
    [{}],
    [[{}]],
    [[{ after: head, timestamp: "unreadable" }]],
  ])
    assert.throws(() => pushActivity(pages), { reason: "invalidResponse" });
  for (const pages of [
    [{}],
    [[{}]],
    [[{ body: "text", created_at: "unreadable", user: null }]],
  ])
    assert.throws(() => conversationComments(pages), {
      reason: "invalidResponse",
    });
  assert.deepEqual(reviewComments([[{ pull_request_review_id: 1 }]]), [
    { pull_request_review_id: 1 },
  ]);
});

test("unavailable prerequisite reads abort; role failures publish refusal", async (t) => {
  for (const reason of platformErrorReasons)
    for (const stage of ["issue", "comments", "labelChanges", "role"]) {
      let mutations = 0;
      const issue = {
        number: 42,
        id: 42,
        nodeId: "ISSUE_42",
        body: ticketBody,
        state: "open",
        labels: ["state:ready"],
        createdAt: "2026-09-14T16:00:00Z",
        bodyEditTime: null,
        parent: null,
        blockedBy: [],
        author: { login: "reporter", bot: false },
      };
      const notice = awaitingTicketFeedback(issue);
      const connection = {
        issueTracker: {
          capabilities: { bodyEditTime: true },
          issue: async () => issue,
          comments: async () => [
            {
              ...notice,
              nodeId: notice.node_id,
              author: { login: "github-actions[bot]", bot: true },
              updatedAt: "2026-09-14T16:59:00Z",
            },
          ],
          labels: async () => [],
          labelChanges: async () => [
            {
              id: 101,
              action: "added",
              label: "state:ready",
              actor: { login: "maintainer", bot: false },
              time: "2026-09-14T17:00:00Z",
            },
          ],
          removeLabel: async () => mutations++,
          addLabels: async () => mutations++,
          createComment: async () => mutations++,
          updateComment: async () => mutations++,
        },
        access: {
          role: async () => "admin",
          request: async ({ body }) => {
            const source = {
              id: issue.nodeId,
              lastEditedAt: null,
              userContentEdits: {
                totalCount: 0,
                nodes: [],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            };
            if (body.query.includes("ContractSourceEdits"))
              return { data: { data: { nodes: [source] } } };
            assert.match(body.query, /ContractSourceHistory/);
            return { data: { data: { node: source } } };
          },
        },
      };
      (stage === "role" ? connection.access : connection.issueTracker)[stage] =
        async () => {
          throw new PlatformError(reason, "Fixture read failed.");
        };
      const run = () =>
        runIssueContractValidation(
          {
            repository: "example/repository",
            issue: 42,
            kind: "edited",
            actor: { login: "reporter", bot: false },
            label: null,
          },
          connection,
        );
      if (stage === "role") {
        const messages = [];
        const error = t.mock.method(console, "error", (message) =>
          messages.push(message),
        );
        try {
          assert.equal(await run(), 1);
          assert.deepEqual(messages, [
            reason === "notFound"
              ? "@maintainer is not authorized to grant readiness. Use a repository admin, maintainer, or collaborator with the triage role."
              : "Could not verify @maintainer's review authority: Fixture read failed.",
          ]);
          assert.equal(mutations, 1); // Update feedback only.
        } finally {
          error.mock.restore();
        }
      } else {
        await assert.rejects(run, { reason });
        assert.equal(mutations, 0, `${reason} at ${stage}`);
      }
    }
});

test("wait failures never report readiness and merge queue reads fail before merging", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "postern-reviewer-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const statePath = join(directory, "state.json");
  writeFileSync(
    statePath,
    JSON.stringify({
      reviewConfiguration: {
        reviewer: JSON.parse(
          readFileSync(
            new URL("./fixtures/reviewers/github-review.json", import.meta.url),
            "utf8",
          ),
        ),
      },
    }),
  );
  const connection = connect(repository, { fetch: fixtureFetch(statePath) });
  const original = process.stderr.write;
  let output = "";
  process.stderr.write = (chunk) => {
    output += chunk;
    return true;
  };
  try {
    for (const reason of platformErrorReasons) {
      const failure = async () => {
        throw new PlatformError(reason, `Fixture ${reason}`);
      };
      const code = await wait(["12", "--limit", "0.05"], {
        ...connection,
        pullRequests: {
          capabilities: { reviewCommits: true },
          pullRequest: failure,
        },
      });
      assert.equal(code, 1, reason);
      let mutations = 0;
      await assert.rejects(
        merge(["12", head], {
          ...connection,
          pullRequests: {
            pullRequest: async () => ({ headCommit: head }),
            mergesThroughQueue: failure,
            squashMerge: async () => mutations++,
          },
        }),
        { reason },
      );
      assert.equal(mutations, 0, reason);
    }
    const code = await wait(["12"], {
      ...connection,
      pullRequests: { capabilities: {} },
    });
    assert.equal(code, 1);
    assert.match(output, /Review commits are unavailable/);
  } finally {
    process.stderr.write = original;
  }
});
