import assert from "node:assert/strict";
import test from "node:test";
import { connect } from "../vendor/postern/postern.mjs";
import {
  legacyFactoryInputPresent,
  pinnedFiles,
} from "../.agents/skills/babysit/platform.mjs";

const revision = "b".repeat(40);
const later = "c".repeat(40);
const blob = { __typename: "Blob", text: "trusted text", isTruncated: false };

function destination(files, options = {}) {
  let tip = revision;
  return connect("https://github.com/owner/repo", {
    credential: "fixture",
    fetch: async (_input, init) => {
      const { variables } = JSON.parse(init.body);
      const repository = variables.revision
        ? {
            commit: { __typename: "Commit", oid: variables.revision },
            ...Object.fromEntries(
              Object.entries(files).map(([key, value]) => {
                assert.equal(variables[key], `${revision}:${key}.txt`);
                return [key, value];
              }),
            ),
            ...options.response,
          }
        : {
            nameWithOwner: "owner/repo",
            defaultBranchRef: {
              name: "main",
              target: { __typename: "Commit", oid: tip },
            },
          };
      tip = later;
      return new Response(JSON.stringify({ data: { repository } }), {
        headers: { "content-type": "application/json" },
      });
    },
  });
}

test("pinned files returns present text and verified absence from one immutable tip", async () => {
  const result = await pinnedFiles(
    destination({ present: blob, absent: null }),
    {
      present: "present.txt",
      absent: "absent.txt",
    },
  );
  assert.deepEqual(result, {
    revision,
    evidence: `owner/repo default branch main@${revision}`,
    files: { present: "trusted text", absent: null },
  });
});

test("incomplete, truncated and oversized blobs never count as absence", async () => {
  for (const present of [
    undefined,
    {},
    { __typename: "Tree" },
    { ...blob, isTruncated: true },
    { ...blob, text: null },
  ]) {
    await assert.rejects(
      pinnedFiles(destination({ present }), { present: "present.txt" }),
      /Could not read complete present.txt/,
    );
  }
});

test("a missing or mismatched pinned commit never returns files", async () => {
  for (const commit of [null, { __typename: "Commit", oid: later }]) {
    await assert.rejects(
      pinnedFiles(destination({ present: blob }, { response: { commit } }), {
        present: "present.txt",
      }),
      /Could not read the pinned commit/,
    );
  }
});

test("permission refusals retain their platform classification", async () => {
  const connection = connect("https://github.com/owner/repo", {
    credential: "fixture",
    fetch: async () =>
      new Response(JSON.stringify({ message: "Forbidden" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
  });
  await assert.rejects(
    pinnedFiles(
      connection,
      { present: "present.txt" },
      { revision, evidence: "pinned" },
    ),
    { reason: "forbidden" },
  );
});

const rootTree = "d".repeat(40);
const factoryTree = "e".repeat(40);
const treeEntry = {
  path: ".scriptorium",
  mode: "040000",
  type: "tree",
  sha: factoryTree,
};
const configEntry = {
  path: "config.json",
  mode: "100644",
  type: "blob",
  sha: "f".repeat(40),
};
const tree = (sha, entries) => ({ sha, truncated: false, tree: entries });
const pin = {
  revision,
  evidence: `owner/repo default branch main@${revision}`,
};

function metadataDestination(overrides = {}) {
  const responses = {
    [`/git/commits/${revision}`]: { sha: revision, tree: { sha: rootTree } },
    [`/git/trees/${rootTree}`]: tree(rootTree, [treeEntry]),
    [`/git/trees/${factoryTree}`]: tree(factoryTree, [configEntry]),
    ...overrides,
  };
  const observed = [];
  const connection = connect("https://github.com/owner/repo", {
    credential: "fixture",
    fetch: async (input, init) => {
      const { pathname, search } = new URL(input);
      assert.equal(init.method, "GET");
      assert.equal(search, "");
      assert.ok(pathname.startsWith("/repos/owner/repo/"));
      const path = pathname.slice("/repos/owner/repo".length);
      assert.ok(Object.hasOwn(responses, path), path);
      observed.push(path);
      const response = responses[path];
      return Response.json(response ?? { message: "Unavailable" }, {
        status: response === null ? 403 : 200,
      });
    },
  });
  return { connection, observed };
}

test("the legacy detector reads only metadata at the supplied commit", async () => {
  const { connection, observed } = metadataDestination();
  assert.equal(await legacyFactoryInputPresent(connection, pin), true);
  assert.deepEqual(observed, [
    `/git/commits/${revision}`,
    `/git/trees/${rootTree}`,
    `/git/trees/${factoryTree}`,
  ]);
});

test("the legacy detector proves absence from complete directory entries", async () => {
  for (const [missingFrom, entries, calls] of [
    [rootTree, [], 2],
    [factoryTree, [{ ...configEntry, path: "other.json" }], 3],
  ]) {
    const { connection, observed } = metadataDestination({
      [`/git/trees/${missingFrom}`]: tree(missingFrom, entries),
    });
    assert.equal(await legacyFactoryInputPresent(connection, pin), false);
    assert.equal(observed.length, calls);
  }
});

test("unobservable, partial or malformed metadata cannot prove absence", async () => {
  /** @type {[string, object | null, RegExp | { reason: string }][]} */
  const invalid = [
    [
      `/git/commits/${revision}`,
      { sha: later, tree: { sha: rootTree } },
      /pinned commit/,
    ],
    [
      `/git/trees/${rootTree}`,
      { ...tree(rootTree, []), truncated: true },
      /complete tree/,
    ],
    [`/git/trees/${rootTree}`, { sha: rootTree, tree: [] }, /complete tree/],
    [`/git/trees/${rootTree}`, tree(later, []), /complete tree/],
    [`/git/trees/${rootTree}`, tree(rootTree, [{}]), /tree entry/],
    [
      `/git/trees/${rootTree}`,
      tree(rootTree, [{ ...configEntry, mode: 100644 }]),
      /tree entry/,
    ],
    [
      `/git/trees/${rootTree}`,
      tree(rootTree, [treeEntry, treeEntry]),
      /tree entry/,
    ],
    [
      `/git/trees/${rootTree}`,
      tree(rootTree, [{ ...configEntry, path: ".scriptorium" }]),
      /\.scriptorium.*directory/,
    ],
    [
      `/git/trees/${factoryTree}`,
      tree(factoryTree, [{ ...configEntry, mode: "120000" }]),
      /config\.json.*regular file/,
    ],
    [`/git/trees/${factoryTree}`, null, { reason: "forbidden" }],
  ];
  for (const [path, response, error] of invalid) {
    const { connection } = metadataDestination({ [path]: response });
    await assert.rejects(legacyFactoryInputPresent(connection, pin), error);
  }
});
