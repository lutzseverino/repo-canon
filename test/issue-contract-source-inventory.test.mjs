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

function capture() {
  const snapshots = [
    {
      repository: "owner/repo",
      validatorLogin: "github-actions[bot]",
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
