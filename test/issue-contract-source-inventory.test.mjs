import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  captureSourceInventory,
  compareSourceInventory,
} from "../scripts/issue-contract-source-inventory.mjs";
import { sourceContentHistories as completeSourceHistory } from "../scripts/issue-contract-store.mjs";
import {
  actionsValidatorLogin,
  decideIssueContract,
  seamsReleaseTag,
} from "../vendor/repo-canon/validate-issue-contract.mjs";
import { ticketBody } from "./helpers/issue-contracts.mjs";
import verdictFixtures from "./fixtures/issue-contract-v5.json" with { type: "json" };

function runnerInventoryConnection(author) {
  const repository = "owner/repo";
  const head = "a".repeat(40);
  const tag = "b".repeat(40);
  const blob = (value) => ({
    __typename: "Blob",
    text: JSON.stringify(value),
    isTruncated: false,
  });
  return {
    repository: { path: repository },
    access: {
      async request({ path, body }) {
        const commit = { __typename: "Commit", oid: head };
        if (body?.query.includes("PinnedFilesRevision"))
          return {
            data: {
              data: {
                repository: {
                  nameWithOwner: repository,
                  defaultBranchRef: { name: "main", target: commit },
                },
              },
            },
          };
        if (body?.query.includes("query PinnedFiles("))
          return {
            data: {
              data: {
                repository: {
                  commit,
                  mode: null,
                  factory: blob({ contractResult: { author } }),
                  requiredChecks: blob({
                    version: 1,
                    checks: ["Runner checks"],
                  }),
                },
              },
            },
          };
        const responses = {
          [`/repos/${repository}/actions/variables/REPO_CANON_RUNNER_ACCOUNT`]:
            {
              value: " Contract-Runner[bot]\n",
            },
          [`/repos/lutzseverino/repo-canon/releases/tags/${seamsReleaseTag}`]: {
            tag_name: seamsReleaseTag,
            draft: false,
            prerelease: false,
            published_at: "2026-11-01T00:00:00Z",
          },
          [`/repos/lutzseverino/repo-canon/git/ref/tags/${seamsReleaseTag}`]: {
            ref: `refs/tags/${seamsReleaseTag}`,
            object: { type: "tag", sha: tag },
          },
          [`/repos/lutzseverino/repo-canon/git/tags/${tag}`]: {
            tag: seamsReleaseTag,
            sha: tag,
            object: { type: "commit", sha: head },
          },
        };
        assert.ok(Object.hasOwn(responses, path), `Unexpected request ${path}`);
        return { data: responses[path] };
      },
    },
    issueTracker: {
      labels: async () => [],
      issues: async () => [],
    },
  };
}

test("source inventory accepts case variants of the same configured result author", async () => {
  const captured = await captureSourceInventory(
    runnerInventoryConnection("contract-runner[bot]"),
  );
  assert.equal(captured.complete, true);
  assert.equal(captured.resultAccount.login, "Contract-Runner[bot]");
  for (const author of ["contract-runner2[bot]", "contract-runner"]) {
    await assert.rejects(
      captureSourceInventory(runnerInventoryConnection(author)),
      /disagrees with trusted configuration/,
    );
  }
});

const first = {
  id: "EDIT2",
  editedAt: "2026-11-01T00:00:02Z",
  deletedAt: null,
  diff: "Current body.",
};
const second = {
  id: "EDIT1",
  editedAt: "2026-11-01T00:00:01Z",
  deletedAt: null,
  diff: "Prior body.",
};

function historyConnection(pages) {
  const cursors = [];
  return {
    cursors,
    access: {
      async request({ body }) {
        cursors.push(body.variables.after);
        return { data: { data: { node: pages.shift() } } };
      },
    },
  };
}
function historyPage(nodes, next = false, totalCount = 2) {
  return {
    id: "ISSUE",
    lastEditedAt: first.editedAt,
    userContentEdits: {
      totalCount,
      nodes,
      pageInfo: { hasNextPage: next, endCursor: next ? "next" : null },
    },
  };
}

test("source inventory traverses every authenticated edit page", async () => {
  const connection = historyConnection([
    historyPage([first], true),
    historyPage([second]),
  ]);
  const result = await completeSourceHistory(connection, ["ISSUE", "ISSUE"]);
  assert.deepEqual(connection.cursors, [null, "next"]);
  assert.deepEqual(result, {
    ISSUE: { complete: true, edits: [first, second] },
  });
});

test("the history reader refuses truncated and changing edit histories", async () => {
  for (const pages of [
    [historyPage([{ ...first, diff: null }], false, 1)],
    [historyPage([first])],
    [historyPage([first], true), historyPage([second], false, 3)],
    [historyPage([first], true), historyPage([first])],
  ]) {
    await assert.rejects(
      completeSourceHistory(historyConnection(pages), ["ISSUE"]),
      /unavailable|repeats|changed/,
    );
  }
});

function inventoryIssue(repository, number, parent = null) {
  return {
    number,
    parent,
    nodeId: `${repository}#${number}`,
    url: `https://github.com/${repository}/issues/${number}`,
    body: "Issue context.",
    bodyEditTime: null,
    blockedBy: [],
  };
}

function inventoryConnection(listed) {
  const path = "owner/repo";
  const commit = { __typename: "Commit", oid: "a".repeat(40) };
  const tagObject = "b".repeat(40);
  const ref = `refs/tags/${seamsReleaseTag}`;
  const releases = "/repos/lutzseverino/repo-canon";
  const reads = {
    [`${releases}/releases/tags/${seamsReleaseTag}`]: {
      tag_name: seamsReleaseTag,
      draft: false,
      prerelease: false,
      published_at: "2026-11-10T00:00:00Z",
    },
    [`${releases}/git/ref/tags/${seamsReleaseTag}`]: {
      ref,
      object: { type: "tag", sha: tagObject },
    },
    [`${releases}/git/tags/${tagObject}`]: {
      tag: seamsReleaseTag,
      sha: tagObject,
      object: { type: "commit", sha: commit.oid },
    },
  };
  const repositories = {
    PinnedFilesRevision: {
      nameWithOwner: path,
      defaultBranchRef: { name: "main", target: commit },
    },
    PinnedFiles: {
      commit,
      mode: null,
      factory: null,
      requiredChecks: {
        __typename: "Blob",
        isTruncated: false,
        text: '{"version":1,"checks":["Test"]}',
      },
    },
  };
  return {
    repository: { path, host: "github.com" },
    issueTracker: {
      issues: async () => listed,
      labels: async () => [],
      comments: async () => [],
      labelChanges: async () => [],
      /** @returns {Promise<ReturnType<typeof inventoryIssue>>} */
      issue: async (number) => {
        throw new Error(`Unexpected lookup of ${path}#${number}.`);
      },
    },
    access: {
      async request(request) {
        if (Object.hasOwn(reads, request.path))
          return { data: reads[request.path] };
        const operation = /^query (\w+)/.exec(request.body?.query)?.[1];
        if (Object.hasOwn(repositories, operation))
          return { data: { data: { repository: repositories[operation] } } };
        if (operation === "ContractSourceEdits") {
          const nodes = request.body.variables.ids.map((id) => ({
            id,
            lastEditedAt: null,
            userContentEdits: { nodes: [] },
          }));
          return { data: { data: { nodes } } };
        }
        assert.fail(`Unexpected request to ${request.path}: ${operation}.`);
      },
    },
  };
}

const resultAccount = async () => ({
  login: "github-actions[bot]",
  configured: false,
  error: null,
});
const externalParent = {
  repository: "other/project",
  number: 42,
  state: "open",
};

async function readExternalParent(reference) {
  assert.deepEqual(reference, externalParent);
  return inventoryIssue("other/project", 42);
}

test("inventory captures a cross-repository parent whose number is absent locally", async () => {
  const child = inventoryIssue("owner/repo", 1, externalParent);
  const capture = await captureSourceInventory(
    inventoryConnection([child]),
    resultAccount,
    readExternalParent,
  );
  assert.equal(capture.snapshots[0].parent.node_id, "other/project#42");
});

test("inventory captures the cross-repository parent when the same number exists locally", async () => {
  const child = inventoryIssue("owner/repo", 1, externalParent);
  const sameNumber = inventoryIssue("owner/repo", 42);
  const capture = await captureSourceInventory(
    inventoryConnection([child, sameNumber]),
    resultAccount,
    readExternalParent,
  );
  assert.equal(capture.snapshots[0].parent.node_id, "other/project#42");
});

for (const repository of ["owner/repo", "Owner/Repo"]) {
  test(`inventory reuses the listed local parent referenced as ${repository}`, async () => {
    const child = inventoryIssue("owner/repo", 1, {
      ...externalParent,
      repository,
    });
    const parent = inventoryIssue("owner/repo", 42);
    const capture = await captureSourceInventory(
      inventoryConnection([child, parent]),
      resultAccount,
      async () => assert.fail("Unexpected cross-repository lookup."),
    );
    assert.equal(capture.snapshots[0].parent.node_id, "owner/repo#42");
  });
}

test("inventory reads an unlisted local parent from the captured repository", async () => {
  const child = inventoryIssue("owner/repo", 1, {
    ...externalParent,
    repository: "owner/repo",
    state: "closed",
  });
  const connection = inventoryConnection([child]);
  connection.issueTracker.issue = async (number) => {
    assert.equal(number, 42);
    return inventoryIssue("owner/repo", 42);
  };
  const capture = await captureSourceInventory(
    connection,
    resultAccount,
    async () => assert.fail("Unexpected cross-repository lookup."),
  );
  assert.equal(capture.snapshots[0].parent.node_id, "owner/repo#42");
});

test("inventory rejects an unreadable cross-repository parent and names it", async () => {
  const child = inventoryIssue("owner/repo", 1, externalParent);
  await assert.rejects(
    captureSourceInventory(
      inventoryConnection([child]),
      resultAccount,
      async () => {
        throw new Error("Issue unavailable.");
      },
    ),
    /other\/project#42: Issue unavailable\./,
  );
});

function capture() {
  const snapshots = [
    {
      repository: "owner/repo",
      validatorLogin: "github-actions[bot]",
      evaluatedAt: "2026-11-01T00:00:02Z",
      issue: {
        number: 1,
        node_id: "ISSUE",
        body: ticketBody,
        labels: ["state:triage", "factory:skip"],
      },
      comments: [],
      blockedBy: [],
      parent: null,
      issueEvents: [],
      permissions: {},
      repositoryLabels: [],
      contractSources: { mode: "prepared" },
      bodyRevision: {
        id: "ISSUE",
        lastEditedAt: null,
        editId: "created:ISSUE",
      },
      sourceEdits: { ISSUE: { id: "created:ISSUE", editedAt: null } },
      sourceHistory: { ISSUE: { complete: true, edits: [] } },
    },
  ];
  return {
    format: "repo-canon/source-selection-inventory/v1",
    repository: "owner/repo",
    complete: true,
    snapshots,
    digest: `sha256:${createHash("sha256").update(JSON.stringify(snapshots)).digest("hex")}`,
  };
}

test("inventory compares the complete production decisions without skipping held issues", () => {
  const result = compareSourceInventory(capture(), decideIssueContract);
  assert.equal(result.issueCount, 1);
  assert.deepEqual(result.switches, []);
  assert.equal(result.issues[0].before.kind, "implementation ticket");
  assert.match(result.issues[0].before.revision, /^sha256:/);
  assert.equal(result.issues[0].before.source.type, "issue-body");
});

test("inventory records approval only for a valid contract with a current grant", () => {
  const decision = (name) => {
    const example = verdictFixtures.examples.find(
      (example) => example.name === name,
    );
    assert.ok(example, name);
    return () => ({
      exitCode: 0,
      message: "Published verdict",
      addLabels: [],
      removeLabels: [],
      feedback: {
        body: `<!-- repo-canon:issue-contract-feedback -->\n${example.line}`,
      },
    });
  };
  const original = decision("person grant");
  /** @type {[string, string, boolean][]} */
  const cases = [
    ["relationship-only invalid keeps grant", "needs-attention", false],
    ["repeated invalid evaluation keeps grant", "needs-attention", false],
    ["restored valid contract keeps grant", "approved", false],
    ["edit during structural invalidity", "needs-attention", true],
    [
      "valid restoration after invalid edit never revives grant",
      "awaiting-review",
      true,
    ],
    ["deletion during structural invalidity", "no-contract", true],
    ["withdrawal during structural invalidity", "needs-attention", false],
    [
      "valid restoration after invalid withdrawal never revives grant",
      "awaiting-review",
      false,
    ],
  ];
  for (const [name, status, switched] of cases) {
    const {
      issues: [issue],
    } = compareSourceInventory(capture(), original, decision(name));
    assert.equal(issue.before.status, "approved", name);
    assert.equal(issue.after.status, status, name);
    assert.equal(issue.freshReviewRequired, switched, name);
  }
});

test("inventory refuses a modified or partial capture", () => {
  const value = capture();
  value.snapshots[0].comments.push({ id: 99 });
  assert.throws(
    () => compareSourceInventory(value, decideIssueContract),
    /Complete unmodified/,
  );
  assert.throws(
    () =>
      compareSourceInventory(
        { ...capture(), complete: false },
        decideIssueContract,
      ),
    /Complete unmodified/,
  );
});

test("inventory capture refuses redacted history even with authenticated current content", async () => {
  const issue = { number: 1, nodeId: "ISSUE", body: ticketBody, blockedBy: [] };
  const commit = "a".repeat(40);
  const tag = "b".repeat(40);
  const current = { ...first, diff: issue.body };
  let prior = second;
  const connection = {
    repository: { path: "owner/repo" },
    issueTracker: {
      issues: async () => [issue],
      comments: async () => [],
      labelChanges: async () => [],
      labels: async () => [],
    },
    access: {
      async request({ path, body }) {
        const source = "/repos/lutzseverino/repo-canon";
        if (path === `${source}/releases/tags/${seamsReleaseTag}`)
          return {
            data: {
              tag_name: seamsReleaseTag,
              draft: false,
              prerelease: false,
              published_at: first.editedAt,
            },
          };
        if (path === `${source}/git/ref/tags/${seamsReleaseTag}`)
          return {
            data: {
              ref: `refs/tags/${seamsReleaseTag}`,
              object: { type: "tag", sha: tag },
            },
          };
        if (path === `${source}/git/tags/${tag}`)
          return {
            data: {
              tag: seamsReleaseTag,
              sha: tag,
              object: { type: "commit", sha: commit },
            },
          };
        assert.equal(path, "/graphql");
        const target = { __typename: "Commit", oid: commit };
        if (body.query.includes("query PinnedFilesRevision"))
          return {
            data: {
              data: {
                repository: {
                  nameWithOwner: "owner/repo",
                  defaultBranchRef: { name: "main", target },
                },
              },
            },
          };
        if (body.query.includes("query PinnedFiles("))
          return {
            data: {
              data: {
                repository: {
                  commit: target,
                  mode: null,
                  factory: null,
                  requiredChecks: {
                    __typename: "Blob",
                    text: JSON.stringify({ version: 1, checks: ["Test"] }),
                    isTruncated: false,
                  },
                },
              },
            },
          };
        if (body.query.includes("query ContractSourceEdits"))
          return { data: { data: { nodes: [historyPage([current])] } } };
        assert.match(body.query, /query ContractSourceHistory/);
        return { data: { data: { node: historyPage([current, prior]) } } };
      },
    },
  };
  const capture = () =>
    captureSourceInventory(connection, async () => ({
      login: actionsValidatorLogin,
      configured: false,
      error: null,
    }));

  assert.equal((await capture()).complete, true);
  prior = { ...second, deletedAt: first.editedAt, diff: null };
  await assert.rejects(
    capture(),
    /Complete authenticated source content history is unavailable for ISSUE/,
  );
});

test("inventory comparison refuses redacted history even with authenticated current content", async () => {
  const value = capture();
  const [snapshot] = value.snapshots;
  const connection = historyConnection([
    historyPage([
      { ...first, diff: snapshot.issue.body },
      { ...second, deletedAt: first.editedAt, diff: null },
    ]),
  ]);
  snapshot.sourceEdits.ISSUE = { id: first.id, editedAt: first.editedAt };
  const sourceHistory = await completeSourceHistory(connection, ["ISSUE"]);
  const snapshots = [{ ...snapshot, sourceHistory }];
  const digest = `sha256:${createHash("sha256").update(JSON.stringify(snapshots)).digest("hex")}`;
  assert.throws(
    () =>
      compareSourceInventory(
        { ...value, snapshots, digest },
        decideIssueContract,
      ),
    /Incomplete current-content proof for ISSUE/,
  );
});
