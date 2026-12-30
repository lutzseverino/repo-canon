import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connect } from "../vendor/postern/postern.mjs";
import { marked } from "../vendor/marked/marked.esm.js";
import { main } from "../.agents/skills/orchestrate/workbench.mjs";
import { installedValidator } from "./helpers/installed-validator.mjs";
import v5 from "./fixtures/issue-contract-v5.json" with { type: "json" };

const script = fileURLToPath(
  new URL("../.agents/skills/orchestrate/workbench.mjs", import.meta.url),
);

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

const comment = (id) => ({
  id,
  node_id: `IC_${id}`,
  html_url: `https://github.com/example/tracker/issues/7#issuecomment-${id}`,
  user: { login: "owner", type: "User" },
  body: "An answer.",
  created_at: "2026-10-30T10:00:00Z",
  updated_at: "2026-10-30T10:00:00Z",
});

const grantFixture = (name, validator = "github-actions[bot]") => {
  const { line, live } = v5.examples.find((example) => example.name === name);
  const { contract, grant } = JSON.parse(line.slice(line.indexOf("{"), -4));
  const facts = structuredClone(live.facts);
  const account = (login) => ({
    login,
    type: login.endsWith("[bot]") ? "Bot" : "User",
  });
  const discussion = facts.comments.map(
    ({ id, body, author, editedAt, edit }) => ({
      ...comment(Number(id)),
      node_id:
        edit.editedAt === null ? edit.id.slice("created:".length) : `IC_${id}`,
      body,
      user: account(author),
      updated_at: editedAt,
    }),
  );
  return {
    labels: facts.labels,
    body: facts.body,
    nodeId: facts.issue,
    edits: Object.fromEntries([
      [facts.issue, facts.bodyEdit],
      ...facts.comments.map(({ edit }, index) => [
        discussion[index].node_id,
        edit,
      ]),
    ]),
    comments: [
      ...discussion,
      {
        ...comment(9900000000),
        body: `<!-- repo-canon:issue-contract-feedback -->\n${line}`,
        user: account(validator),
      },
    ],
    events: live.latestReadyApplication
      ? [
          {
            id: Number(live.latestReadyApplication),
            event: "labeled",
            label: { name: "state:ready" },
            actor: account(grant.application?.actor ?? "maintainer"),
            created_at: grant.application?.at ?? contract.publishedAt,
          },
        ]
      : [],
  };
};

const pull = (number, state) => ({
  number,
  fullDatabaseId: String(9000 + number),
  id: `PR_${number}`,
  url: `https://github.com/example/tracker/pull/${number}`,
  state,
  title: "A fix",
  body: "",
  createdAt: "2026-10-30T10:00:00Z",
  author: { __typename: "User", login: "worker" },
  headRefName: `issue-${number}`,
  headRefOid: "a".repeat(40),
  baseRefName: "main",
  isCrossRepository: false,
  isDraft: false,
  labels: [],
  repository: { nameWithOwner: "example/tracker" },
});

const connection = (nodes) => ({
  nodes,
  pageInfo: { hasNextPage: false, endCursor: null },
});

// A stubbed tracker: the published Postern adapter reads the mutable `items`
// through an injected fetch transport, keyed by `owner/name#number`.
function tracker(items, { resultAccounts = {} } = {}) {
  const requests = [];
  const fetch = async (input, options = {}) => {
    const path = new URL(input).pathname;
    assert.ok(
      (options.method ?? "GET") === "GET" || path === "/graphql",
      `status and tracker fixtures are read-only: ${options.method} ${path}`,
    );
    requests.push(path);
    if (items.fail) return json({ message: "Server Error" }, 502);
    if (path === "/graphql") {
      const { query, variables } = JSON.parse(options.body);
      assert.doesNotMatch(
        query,
        /^\s*mutation\b/,
        "tracker fixtures are read-only",
      );
      if (query.includes("query PinnedFiles")) {
        const { owner, name, revision } = variables;
        const account = resultAccounts[`${owner}/${name}`];
        const pin = "a".repeat(40);
        const commit = { __typename: "Commit", oid: pin };
        if (query.includes("query PinnedFilesRevision"))
          return json({
            data: {
              repository: {
                nameWithOwner: `${owner}/${name}`,
                defaultBranchRef: { name: "main", target: commit },
              },
            },
          });
        assert.equal(revision, pin);
        assert.equal(
          variables.selection,
          `${pin}:.repo-standards/selection.yaml`,
        );
        assert.equal(
          variables.requiredChecks,
          `${pin}:.github/required-checks.json`,
        );
        if (typeof account === "number")
          return json({ message: "Pinned selection unavailable" }, account);
        const blob = (text) => ({
          __typename: "Blob",
          isTruncated: false,
          text,
        });
        // An object declares `github` with the given selection text.
        if (typeof account === "object")
          return json({
            data: {
              repository: {
                commit,
                requiredChecks: blob(
                  '{"version":1,"checks":["PR metadata","Test"]}',
                ),
                selection: blob(account.selection),
              },
            },
          });
        return json({
          data: {
            repository: {
              commit,
              requiredChecks: account
                ? blob('{"version":1,"checks":["PR metadata","Runner checks"]}')
                : null,
              selection: account
                ? blob(`accounts:\n  runner: "${account}"\n`)
                : null,
            },
          },
        });
      }
      if (query.includes("query ContractSourceEdits")) {
        const edits = Object.assign(
          {},
          ...Object.values(items).map((item) => item.edits),
        );
        return json({
          data: {
            nodes: variables.ids.map((id) => {
              const edit = edits[id];
              return edit
                ? {
                    id,
                    lastEditedAt: edit.editedAt,
                    userContentEdits: {
                      nodes: edit.editedAt
                        ? [{ ...edit, deletedAt: null }]
                        : [],
                    },
                  }
                : null;
            }),
          },
        });
      }
      if (query.includes("query PosternIssue(")) {
        const { owner, name, number } = variables;
        const item = items[`${owner}/${name}#${number}`];
        return json({
          data: {
            repository: {
              issue: {
                number,
                id: item.nodeId ?? `I_${number}`,
                fullDatabaseId: String(number),
                url: issue(number, `${owner}/${name}`),
                state: (item.state ?? "open").toUpperCase(),
                title: "Issue",
                body: item.body ?? "",
                author: { login: "reporter", __typename: "User" },
                createdAt: "2026-10-30T10:00:00Z",
                lastEditedAt: item.edits?.[item.nodeId]?.editedAt ?? null,
                labels: connection(
                  (item.labels ?? []).map((name) => ({ name })),
                ),
                parent: null,
                subIssues: connection([]),
                blockedBy: connection([]),
                timelineItems: connection([]),
              },
            },
          },
        });
      }
      if (
        !query.includes("issueOrPullRequest") &&
        !query.includes("page0:node")
      ) {
        const item =
          items[`${variables.owner}/${variables.name}#${variables.number}`];
        return json({
          data: {
            repository: {
              issue: {
                closedByPullRequestsReferences: connection(
                  (item.linked ?? []).filter(
                    (entry) =>
                      entry.state !== "CLOSED" ||
                      /closedByPullRequestsReferences\([^)]*includeClosedPrs:\s*true/.test(
                        query,
                      ),
                  ),
                ),
              },
            },
          },
        });
      }
      const nodeFor = (id, includeClosedPrs = false) => {
        const key = id.replace(/^(commit|suite):/, "").replace(/:\d+$/, "");
        const relation = /^(linked|closing):(.*):(\d+)$/.exec(id);
        const related = relation
          ? items[relation[2]][relation[1]][Number(relation[3])]
          : undefined;
        const item = items[key] ?? related;
        if (!item) return null;
        const page = (nodes) => {
          const size = item.pageSize ?? Infinity;
          return {
            nodes: nodes.slice(0, size),
            pageInfo: {
              hasNextPage: nodes.length > size,
              endCursor: nodes.length > size ? String(size) : null,
            },
            all: nodes,
            size,
          };
        };
        if (related)
          return {
            id,
            url: related.url,
            state: related.state.toUpperCase(),
            isDraft: related.isDraft ?? false,
            labels: page((related.labels ?? []).map((name) => ({ name }))),
          };
        const suites = (item.suites ?? [item.runs ?? []]).map(
          (runs, index) => ({
            id: `suite:${key}:${index}`,
            checkRuns: page(
              runs.map((run) => ({
                ...run,
                databaseId: run.id,
                status: run.status.toUpperCase(),
                conclusion: run.conclusion?.toUpperCase() ?? null,
              })),
            ),
          }),
        );
        const commit = {
          id: `commit:${key}`,
          checkSuites: page(suites),
          status: {
            contexts: (item.statuses ?? []).map((entry) => ({
              ...entry,
              id: `SC_${entry.id}`,
              state: entry.state.toUpperCase(),
            })),
          },
        };
        if (id.startsWith("suite:"))
          return suites[Number(id.split(":").at(-1))];
        if (id.startsWith("commit:")) return commit;
        return {
          __typename: item.pull ? "PullRequest" : "Issue",
          id: key,
          state: item.mergedAt
            ? "MERGED"
            : (item.state ?? "open").toUpperCase(),
          updatedAt: item.updatedAt ?? "2026-11-19T00:00:00Z",
          labels: page((item.labels ?? []).map((name) => ({ name }))),
          comments: page(
            (item.comments ?? []).map((entry) => ({
              databaseId: entry.id,
              url: entry.html_url,
            })),
          ),
          ...(item.pull
            ? {
                isDraft: item.isDraft ?? false,
                closingIssuesReferences: page(
                  (item.closing ?? []).map((_entry, index) =>
                    nodeFor(`closing:${key}:${index}`),
                  ),
                ),
                headRefOid: item.head ?? "a".repeat(40),
                commits: { nodes: [{ commit }] },
              }
            : {
                closedByPullRequestsReferences: page(
                  (item.linked ?? [])
                    .filter(
                      (entry) => entry.state !== "CLOSED" || includeClosedPrs,
                    )
                    .map((entry) =>
                      nodeFor(`linked:${key}:${item.linked.indexOf(entry)}`),
                    ),
                ),
              }),
        };
      };
      if (query.includes("page0:node")) {
        const data = {};
        for (const match of query.matchAll(
          /(page\d+):node\(id:("[^"]+")\) \{ \.\.\. on \w+ \{ id (\w+)\(first:\d+,after:("[^"]+")([^)]*)\)/g,
        )) {
          const [, alias, encoded, field, after, argumentsText] = match;
          const node = nodeFor(
            JSON.parse(encoded),
            /includeClosedPrs:\s*true/.test(argumentsText),
          );
          const page = node[field];
          const start = Number(JSON.parse(after));
          const end = start + page.size;
          data[alias] = {
            id: node.id,
            [field]: {
              nodes: page.all.slice(start, end),
              pageInfo: {
                hasNextPage: end < page.all.length,
                endCursor: end < page.all.length ? String(end) : null,
              },
            },
          };
        }
        return json({ data });
      }
      const repository = {};
      const errors = [];
      const matches = [
        ...query.matchAll(/(item\d+):issueOrPullRequest\(number:(\d+)\)/g),
      ];
      for (const [index, match] of matches.entries()) {
        const [, alias, number] = match;
        const selection = query.slice(
          match.index,
          matches[index + 1]?.index ?? query.length,
        );
        const node = nodeFor(
          `${variables.owner}/${variables.name}#${number}`,
          /closedByPullRequestsReferences\([^)]*includeClosedPrs:\s*true/.test(
            selection,
          ),
        );
        if (node && !selection.includes("labels")) {
          for (const field of [
            "labels",
            "comments",
            "closedByPullRequestsReferences",
            "headRefOid",
            "commits",
          ])
            delete node[field];
        }
        repository[alias] = node;
        if (!node)
          errors.push({
            type: "NOT_FOUND",
            path: ["repository", alias],
            message: `Could not resolve to an issue or pull request with the number of ${number}.`,
          });
      }
      return json({
        data: { repository },
        ...(errors.length ? { errors } : {}),
      });
    }
    const pr = /^\/repos\/([^/]+)\/([^/]+)\/pulls\/(\d+)$/.exec(path);
    if (pr) {
      const item = items[`${pr[1]}/${pr[2]}#${pr[3]}`];
      return json({ head: { sha: item.head ?? "a".repeat(40) } });
    }
    const checks =
      /^\/repos\/([^/]+)\/([^/]+)\/commits\/([^/]+)\/(check-runs|status)$/.exec(
        path,
      );
    if (checks) {
      const item = Object.entries(items).find(
        ([key, value]) =>
          key.startsWith(`${checks[1]}/${checks[2]}#`) && value.pull,
      )?.[1];
      return json(
        checks[4] === "check-runs"
          ? { check_runs: item.runs ?? [] }
          : { statuses: item.statuses ?? [] },
      );
    }
    const match =
      /^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)(\/comments|\/events)?$/.exec(
        path,
      );
    const item = match && items[`${match[1]}/${match[2]}#${match[3]}`];
    if (!item) return json({ message: "Not Found" }, 404);
    if (match[4] === "/comments") return json(item.comments ?? []);
    if (match[4] === "/events") return json(item.events ?? []);
    return json({
      number: Number(match[3]),
      state: item.state ?? "open",
      labels: (item.labels ?? []).map((name) => ({ name })),
      updated_at: item.updatedAt ?? "2026-11-19T00:00:00Z",
      ...(item.pull
        ? { pull_request: { merged_at: item.mergedAt ?? null } }
        : {}),
    });
  };
  return {
    requests,
    fetch,
    connect: (repository) =>
      connect(`https://github.com/${repository}`, { fetch }),
  };
}

// Collects the command's lines; `main` writes to the streams it is given.
function capture() {
  const output = { stdout: "", stderr: "" };
  const stream = (name) => ({
    write: (chunk) => {
      output[name] += chunk;
      return true;
    },
  });
  output.streams = { stdout: stream("stdout"), stderr: stream("stderr") };
  return output;
}

const unreachable = () => assert.fail("the command reached the tracker");

// Runs git with a fixed identity and no user or system configuration.
const git = (cwd, ...args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Sender",
      GIT_AUTHOR_EMAIL: "sender@example.com",
      GIT_COMMITTER_NAME: "Sender",
      GIT_COMMITTER_EMAIL: "sender@example.com",
    },
  }).trim();

const issue = (number, repository = "example/tracker") =>
  `https://github.com/${repository}/issues/${number}`;
const row = (code, links, state = "filed") =>
  `| ${code} | tracker | ${links} | ${state} |`;
const planText = ({ done = ["The guide is reviewed."], rows = [] } = {}) =>
  `# Review

**Goal:** review the guide.
**Approval:** 2026-11-20, [owner approval](decisions.md#approval).
**Done means:**

${done.map((clause, index) => `${index + 1}. ${clause}`).join("\n")}

**Close reviews:** retro

## Tickets

| Item | Repository | Issue | State |
| ---- | ---------- | ----- | ----- |
${rows.join("\n")}

## Current state

Reviewing.
`;
const emptyInbox = "# Inbox\n\n## Open\n\n## Answered\n";
const indexText = (plans, orchestrator = "thread-a") =>
  `# Workbench\n\nOrchestrator: ${orchestrator}\n\n## Repositories\n\n- example/tracker\n\n## Active\n\n${plans.map((name) => `- \`${name}/\`: a goal`).join("\n")}\n\n## Closed\n`;

// A workbench Git checkout holding the given plans' records.
/**
 * @param {import("node:test").TestContext} t
 * @param {{ plans?: Record<string, string>, root?: string }} [options]
 */
function workbench(t, { plans = { review: planText() }, root } = {}) {
  if (!root) {
    root = mkdtempSync(join(tmpdir(), "orchestrate-workbench-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    git(root, "init", "--quiet", "--initial-branch=main");
  }
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write("index.md", indexText(Object.keys(plans)));
  write("inbox.md", emptyInbox);
  for (const [name, text] of Object.entries(plans)) {
    write(`${name}/plan.md`, text);
    write(`${name}/log.md`, "# Log\n");
  }
  return { root, write, path: (path) => join(root, path) };
}

// A workbench watching the given issue links on one row.
const watching = (t, links) =>
  workbench(t, {
    plans: { review: planText({ rows: [row("check", links)] }) },
  });

const waitArgs = (root, interval = "0.01", maxDuration = "5") => [
  "wait",
  root,
  "--interval",
  interval,
  "--max-duration",
  maxDuration,
];

const waitToken = "owning-session-wait";
const ownerWrite = (bench, path, input) =>
  execFileSync(process.execPath, [script, "write", bench.root, path], {
    env: { ...process.env, WORKBENCH_WAIT_TOKEN: waitToken },
    input,
    stdio: ["pipe", "pipe", "pipe"],
  });

const transportConnection = (repository, options) =>
  connect(`https://github.com/${repository}`, options);

test("a tracker pass batches watched items per repository without per-item REST reads", async (t) => {
  for (const count of [1, 12]) {
    const items = Object.fromEntries(
      Array.from({ length: count }, (_, index) => [
        `example/tracker#${index + 1}`,
        {},
      ]),
    );
    const bench = watching(t, Object.keys(items).join(" "));
    const platform = tracker(items);
    const output = capture();
    assert.equal(
      await main(statusArgs(bench.root), {
        connect: transportConnection,
        fetch: platform.fetch,
        ...output.streams,
      }),
      0,
      output.stderr,
    );
    assert.deepEqual(
      platform.requests,
      ["/graphql"],
      `requests for ${count} watched items`,
    );
    assert.doesNotMatch(output.stdout, /unavailable:/);
  }
});

// The fixture transport is underneath the command queue, including every page.
test("tracker batches retain every connection page and chunk boundary", async (t) => {
  const items = {};
  for (let number = 1; number <= 43; number++) {
    items[`example/tracker#${number}`] = {
      pageSize: 1,
      labels: ["state:ready", "one", "two"],
      comments: [comment(1), comment(2), comment(3)],
      linked: [pull(81, "OPEN"), pull(82, "CLOSED"), pull(83, "MERGED")],
    };
  }
  items["example/tracker#20"] = {
    pull: true,
    pageSize: 1,
    comments: [comment(1), comment(2)],
    suites: [
      [
        { id: 1, name: "Test", status: "completed", conclusion: "success" },
        { id: 2, name: "Test", status: "completed", conclusion: "failure" },
      ],
      [{ id: 3, name: "Lint", status: "queued", conclusion: null }],
    ],
    statuses: [
      { id: 1, context: "deploy", state: "pending" },
      { id: 2, context: "scan", state: "success" },
    ],
  };
  const bench = watching(t, Object.keys(items).join(" "));
  const platform = tracker(items);
  const output = capture();
  const dependencies = {
    connect: transportConnection,
    fetch: platform.fetch,
    ...output.streams,
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.doesNotMatch(output.stdout, /unavailable:/);
  const facts = observation(bench).facts;
  assert.deepEqual(facts["example/tracker#43"].labels, [
    "one",
    "state:ready",
    "two",
  ]);
  assert.deepEqual(
    facts["example/tracker#43"].comments.map(({ id }) => id),
    [1, 2, 3],
  );
  assert.deepEqual(facts["example/tracker#43"].linked, [
    { url: "https://github.com/example/tracker/pull/81", state: "open" },
    { url: "https://github.com/example/tracker/pull/82", state: "closed" },
    { url: "https://github.com/example/tracker/pull/83", state: "merged" },
  ]);
  assert.deepEqual(
    facts["example/tracker#20"].checks.runs.map(({ id }) => id),
    [1, 2, 3],
  );
  assert.equal(facts["example/tracker#20"].checks.statuses.length, 2);
  let now = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "1", "2"), {
      ...dependencies,
      now: () => now,
      pause: async (ms) => {
        now += ms;
        items["example/tracker#20"].suites[1][0].status = "completed";
        items["example/tracker#40"].comments.push(comment(4));
        items["example/tracker#43"].labels.push("state:owner");
        items["example/tracker#42"].linked[1].state = "OPEN";
      },
    }),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /pull\/20: checks changed/);
  assert.match(output.stdout, /issues\/40: new comment .*issuecomment-4/);
  assert.match(output.stdout, /issues\/43: labels added state:owner/);
  assert.match(
    output.stdout,
    /issues\/42: linked pull request https:\/\/github.com\/example\/tracker\/pull\/82 changed from closed to open/,
  );
  assert.ok(platform.requests.every((path) => path === "/graphql"));
});

test("closed tracker reads retain saved details and a reopen refreshes before comparison", async (t) => {
  for (const pull of [false, true]) {
    const item = {
      pull,
      state: "open",
      labels: ["state:ready"],
      comments: [comment(1)],
    };
    const bench = watching(t, "example/tracker#7");
    const platform = tracker({ "example/tracker#7": item });
    const output = capture();
    const queries = [];
    const dependencies = {
      connect: transportConnection,
      ...output.streams,
      fetch: async (input, options) => {
        queries.push(JSON.parse(options.body).query);
        return platform.fetch(input, options);
      },
    };
    assert.equal(
      await main(statusArgs(bench.root), dependencies),
      0,
      output.stderr,
    );
    item.state = "closed";
    assert.equal(
      await main(statusArgs(bench.root), dependencies),
      0,
      output.stderr,
    );
    const closedFacts = observation(bench).facts["example/tracker#7"];
    queries.length = 0;
    assert.equal(
      await main(statusArgs(bench.root), dependencies),
      0,
      output.stderr,
    );
    assert.equal(queries.length, 1);
    assert.doesNotMatch(
      queries[0],
      /comments|labels|checkSuites|contexts|commits|closedByPullRequests/,
    );
    assert.deepEqual(
      observation(bench).facts["example/tracker#7"],
      closedFacts,
    );
    item.state = "open";
    queries.length = 0;
    output.stdout = "";
    assert.equal(
      await main(waitArgs(bench.root, "1", "1"), dependencies),
      0,
      output.stderr,
    );
    assert.equal(
      queries.length,
      2,
      "state-only reopen is followed by a full observation",
    );
    assert.match(output.stdout, /state changed from closed to open/);
    assert.doesNotMatch(
      output.stdout,
      /new comment|labels (added|removed)|checks changed|head changed/,
    );
    assert.deepEqual(observation(bench).facts["example/tracker#7"].comments, [
      {
        id: 1,
        url: "https://github.com/example/tracker/issues/7#issuecomment-1",
      },
    ]);
  }
});

test("partial GraphQL responses and incomplete pages remain explicit failures", async (t) => {
  for (const fault of ["errors", "missing", "null", "page", "cursor"]) {
    await t.test(fault, async (t) => {
      const bench = watching(t, "example/tracker#7 example/tracker#8");
      const items = {
        "example/tracker#7": {
          comments: [comment(1), comment(2)],
          pageSize: 1,
        },
        "example/tracker#8": {},
      };
      const platform = tracker(items);
      const output = capture();
      const dependencies = {
        connect: transportConnection,
        fetch: platform.fetch,
        ...output.streams,
      };
      assert.equal(
        await main(statusArgs(bench.root), dependencies),
        0,
        output.stderr,
      );
      const saved = observation(bench).facts;
      let pauses = 0;
      const code = await main(waitArgs(bench.root, "1", "2"), {
        ...dependencies,
        pause: async () => {
          pauses++;
        },
        fetch: async (input, options) => {
          const response = await platform.fetch(input, options);
          const data = JSON.parse(await response.text());
          const query = JSON.parse(String(options.body)).query;
          if (fault === "errors")
            data.errors = [
              { type: "FORBIDDEN", message: "One alias is forbidden" },
            ];
          else if (query.includes("issueOrPullRequest")) {
            if (fault === "missing") delete data.data.repository.item0;
            if (fault === "null") data.data.repository.item0 = null;
          } else {
            if (fault === "page") data.data.page0.comments.nodes = null;
            if (fault === "cursor")
              data.data.page0.comments.pageInfo = {
                hasNextPage: true,
                endCursor: "1",
              };
          }
          return json(data);
        },
      });
      assert.equal(code, 1);
      assert.match(output.stderr, /GraphQL API answered|incomplete tracker/);
      assert.equal(pauses, 0);
      assert.deepEqual(
        observation(bench).facts,
        saved,
        "failed wait cannot save a partial observation",
      );
    });
  }
});

test("an error scoped to one alias leaves its batch siblings observed", async (t) => {
  for (const command of ["status", "wait"]) {
    const bench = watching(t, "example/tracker#7 example/tracker#8");
    const platform = tracker({ "example/tracker#7": {} });
    const output = capture();
    const code = await main(
      command === "status" ? statusArgs(bench.root) : waitArgs(bench.root),
      {
        connect: transportConnection,
        fetch: platform.fetch,
        pause: unreachable,
        ...output.streams,
      },
    );
    if (command === "status") {
      assert.equal(code, 0, output.stderr);
      assert.match(
        output.stdout,
        /unavailable: https:\/\/github.com\/example\/tracker\/issues\/8 \(GitHub's GraphQL API answered: Could not resolve to an issue or pull request with the number of 8\.\)/,
      );
      assert.doesNotMatch(output.stdout, /unavailable: \S+issues\/7\b/);
      const facts = observation(bench).facts;
      assert.ok(Object.hasOwn(facts, "example/tracker#7"));
      assert.ok(!Object.hasOwn(facts, "example/tracker#8"));
    } else {
      assert.equal(code, 1);
      assert.match(output.stderr, /number of 8\./);
    }
  }
});

test("saved REST status-context identifiers cause only the accepted upgrade wake", async (t) => {
  const item = {
    pull: true,
    statuses: [{ id: 3, context: "deploy", state: "pending" }],
  };
  const bench = watching(t, "example/tracker#7");
  const platform = tracker({ "example/tracker#7": item });
  const output = capture();
  const dependencies = {
    connect: transportConnection,
    fetch: platform.fetch,
    ...output.streams,
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  const legacy = observation(bench);
  legacy.facts["example/tracker#7"].checks.statuses[0].id = 3;
  writeFileSync(
    bench.path(".git/workbench-observation.json"),
    JSON.stringify(legacy),
  );
  let now = 0;
  const waiting = {
    ...dependencies,
    now: () => now,
    pause: async (ms) => {
      now += ms;
    },
  };
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "1", "1"), waiting),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /checks changed/);
  assert.equal(
    observation(bench).facts["example/tracker#7"].checks.statuses[0].id,
    "SC_3",
  );
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "1", "1"), waiting),
    0,
    output.stderr,
  );
  assert.doesNotMatch(output.stdout, /checks changed/);
  assert.match(output.stdout, /no item changed/);
});

test("status and wait cap batched and paginated requests across repository connections", async (t) => {
  const items = {};
  const rows = [];
  for (let repository = 0; repository < 10; repository++) {
    for (let number = 1; number <= 45; number++) {
      const key = `example/tracker${repository}#${number}`;
      items[key] =
        number === 1
          ? {
              pull: true,
              pageSize: 1,
              comments: [comment(1), comment(2)],
              runs: [1, 2].map((id) => ({
                id,
                name: "Test",
                status: "completed",
                conclusion: "success",
              })),
              statuses: [{ id: 3, context: "deploy", state: "success" }],
            }
          : {};
      rows.push(row(`tracker${repository}-${number}`, key));
    }
  }
  rows.push(row("duplicate", "example/tracker0#2"));
  const bench = workbench(t, { plans: { review: planText({ rows }) } });
  const platform = tracker(items);
  let active = 0;
  let peak = 0;
  const requests = [];
  const fetch = async (input, options) => {
    active++;
    peak = Math.max(peak, active);
    requests.push({
      path: new URL(input).pathname,
      ...JSON.parse(options.body),
    });
    await new Promise((resolve) => setTimeout(resolve, 1));
    const response = await platform.fetch(input, options);
    const body = await response.text();
    return new Response(
      new ReadableStream({
        async start(controller) {
          await new Promise((resolve) => setTimeout(resolve, 1));
          controller.enqueue(new TextEncoder().encode(body));
          active--;
          controller.close();
        },
      }),
      { status: response.status, headers: response.headers },
    );
  };
  const output = capture();
  const dependencies = {
    connect: transportConnection,
    fetch,
    ...output.streams,
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.equal(peak, 8);
  assert.doesNotMatch(output.stdout, /unavailable:/);
  assert.ok(requests.every(({ path }) => path === "/graphql"));
  assert.equal(
    requests.filter(
      ({ query, variables }) =>
        variables.name === "tracker0" && query.includes("number:2)"),
    ).length,
    1,
    "duplicate watches share a read",
  );
  const perPass = requests.length;
  assert.ok(
    requests.some(({ query }) => query.includes("page0:node")),
    "follow-up pages are in the queue",
  );
  requests.length = 0;
  peak = 0;
  output.stdout = "";
  let elapsed = 0;
  assert.equal(
    await main(waitArgs(bench.root, "1", "2"), {
      ...dependencies,
      now: () => elapsed,
      pause: async (ms) => {
        assert.equal(requests.length, perPass, "first wait pass requests");
        elapsed += ms;
        items["example/tracker0#2"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(peak, 8);
  assert.equal(requests.length, perPass * 2, "requests per complete wait pass");
  assert.match(output.stdout, /labels added state:owner/);
  assert.doesNotMatch(output.stdout, /unavailable:/);
});

const observation = (bench) =>
  JSON.parse(
    readFileSync(bench.path(".git/workbench-observation.json"), "utf8"),
  );
const statusArgs = (root) => [
  "status",
  root,
  "--stale-after",
  "60",
  "--stages",
  installedStages,
];

test("status places ready issues on their live stops before considering pickup", async (t) => {
  const stops = [
    "state:reporter",
    "state:carried",
    "state:triage",
    "state:owner",
    "state:grill",
    "wontfix",
  ];
  const items = Object.fromEntries(
    stops.flatMap((stop, index) => [
      [
        `example/tracker#${2 * index + 1}`,
        {
          ...grantFixture("person grant"),
          labels: ["state:ready", stop],
        },
      ],
      [
        `example/tracker#${2 * index + 2}`,
        {
          ...grantFixture("person grant"),
          labels: [stop, "state:ready"],
        },
      ],
    ]),
  );
  const bench = watching(t, Object.keys(items).join(" "));
  const output = capture();
  assert.equal(
    await main(statusArgs(bench.root), {
      ...output.streams,
      connect: tracker(items).connect,
    }),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /Waiting quietly: 0 state:ready \(pickup\)/);
  assert.match(
    output.stdout,
    /4 state:reporter or state:carried \(third party\)/,
  );
  assert.match(output.stdout, /2 wontfix \(stopped\)/);
  assert.match(output.stdout, /issues\/5 state:triage/);
  assert.match(output.stdout, /issues\/7 state:owner/);
  assert.match(output.stdout, /issues\/9 start or resume its Grill session/);
});

async function installedWorkbench(t, standalone) {
  let command;
  let postern;
  if (standalone) {
    const root = mkdtempSync(join(tmpdir(), "workbench-standalone-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    cpSync(dirname(script), root, { recursive: true });
    command = join(root, "workbench.mjs");
    postern = "./runtime/vendor/postern/postern.mjs";
  } else {
    command = installedValidator(t, ".agents/skills/orchestrate/workbench.mjs");
    postern = "../../../vendor/postern/postern.mjs";
  }
  const commandUrl = pathToFileURL(command);
  const { main: run } = await import(commandUrl.href);
  const { connect: installedConnect } = await import(
    new URL(postern, commandUrl).href
  );
  return {
    run,
    connect: (repository, { fetch }) =>
      installedConnect(`https://github.com/${repository}`, {
        fetch,
        credential: "fixture",
      }),
  };
}

for (const standalone of [false, true]) {
  test(`${standalone ? "standalone" : "installed"} status requires a current trusted grant and fresh source facts for pickup`, async (t) => {
    const { run, connect } = await installedWorkbench(t, standalone);
    const bench = watching(t, "example/tracker#7");
    const items = {};
    /** @type {Record<string, string | number | { selection: string }>} */
    const resultAccounts = { "example/tracker": "runner[bot]" };
    const platform = tracker(items, { resultAccounts });
    const statusOf = async (item, pickup, reason) => {
      items["example/tracker#7"] = item;
      const output = capture();
      assert.equal(
        await run(statusArgs(bench.root), {
          ...output.streams,
          fetch: platform.fetch,
          connect,
        }),
        0,
        output.stderr,
      );
      assert.ok(
        output.stdout.includes(
          `Waiting quietly: ${pickup} state:ready (pickup)`,
        ),
        output.stdout,
      );
      if (reason) assert.match(output.stdout, reason);
    };
    const fixture = (name) => grantFixture(name, "runner[bot]");
    await statusOf(fixture("person grant"), 1);
    resultAccounts["example/tracker"] = 403;
    await statusOf(
      grantFixture("person grant"),
      0,
      /Pinned selection unavailable/,
    );
    resultAccounts["example/tracker"] = {
      selection: "accounts:\n  runner: [one, two]\n",
    };
    await statusOf(grantFixture("person grant"), 1);
    resultAccounts["example/tracker"] = "runner[bot]";
    await statusOf(
      grantFixture("person grant"),
      0,
      /trusted v5 verdict is missing/,
    );
    await statusOf(fixture("stale selected source edit"), 0, /grant is stale/);
    await statusOf(
      fixture("selected source restored without revival"),
      0,
      /grant is stale/,
    );
    await statusOf(fixture("refused grant"), 0, /grant is refused/);
    await statusOf(
      fixture("relationship-only invalid keeps grant"),
      0,
      /selected contract is invalid/,
    );
    await statusOf(fixture("restored valid contract keeps grant"), 1);
    await statusOf(
      fixture("freshness mismatch before reevaluation"),
      0,
      /selected source edit changed/,
    );
    await statusOf(
      fixture("new application before reevaluation"),
      0,
      /latest readiness application/,
    );
    const malformed = fixture("person grant");
    malformed.comments[0].body = malformed.comments[0].body.replace(
      '"observedStops":[]',
      '"observedStops":null',
    );
    await statusOf(malformed, 0, /verdict is malformed/);
    const incomplete = fixture("person grant");
    delete incomplete.edits[incomplete.nodeId];
    await statusOf(incomplete, 0, /Source edit history is incomplete/);
    const newComment = fixture("person grant");
    newComment.comments.unshift(comment(123));
    newComment.edits.IC_123 = { id: "created:IC_123", editedAt: null };
    await statusOf(newComment, 0, /source observation is stale/);
    const commentGrant = fixture("body-mode eligible selection");
    await statusOf(commentGrant, 1);
    const selected = commentGrant.comments[0];
    commentGrant.edits[selected.node_id] = {
      id: "EDIT_COMMENT",
      editedAt: selected.updated_at,
    };
    await statusOf(commentGrant, 0, /selected source edit changed/);
    const restored = fixture("person grant");
    restored.edits[restored.nodeId].id = "EDIT_SAME_SECOND";
    await statusOf(restored, 0, /selected source edit changed/);
    const stopped = fixture("kept grant beside state:reporter");
    await statusOf(stopped, 0, /1 state:reporter or state:carried/);
    stopped.labels = ["state:ready"];
    await statusOf(stopped, 0, /source observation is stale/);
    await statusOf(fixture("answered stop keeps grant"), 1);
  });

  test(`${standalone ? "standalone" : "installed"} readiness GraphQL rate limits establish the workbench cooldown`, async (t) => {
    const { run, connect } = await installedWorkbench(t, standalone);
    const start = Date.parse("2026-11-26T20:00:00Z");
    const retryAt = "2026-11-26T20:00:10.000Z";
    for (const [operation, validHeaders] of Object.entries({
      PinnedFilesRevision: new Headers({
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "1795723210",
      }),
      PinnedFiles: new Headers({
        "retry-after": "Thu, 26 Nov 2026 20:00:10 GMT",
      }),
      ContractSourceEdits: new Headers({ "retry-after": "10" }),
    })) {
      for (const { mode, headers, retry } of [
        { mode: "valid retry time", headers: validHeaders, retry: retryAt },
        { mode: "no retry headers", headers: {} },
        { mode: "invalid retry header", headers: { "retry-after": "invalid" } },
      ]) {
        await t.test(`${operation}, ${mode}`, async (t) => {
          const bench = watching(t, "example/tracker#7");
          const platform = tracker({
            "example/tracker#7": grantFixture("person grant"),
            "example/other#8": {},
          });
          let now = start;
          let refusal;
          const requests = [];
          const output = capture();
          const dependencies = {
            ...output.streams,
            connect,
            now: () => now,
            fetch: async (input, options) => {
              requests.push(new URL(input).pathname);
              const query = options.body && JSON.parse(options.body).query;
              if (refusal && query?.startsWith(`query ${operation}(`))
                return Response.json(refusal, { headers });
              return platform.fetch(input, options);
            },
          };
          const status = async () => {
            output.stdout = "";
            assert.equal(
              await run(statusArgs(bench.root), dependencies),
              0,
              output.stderr,
            );
          };
          assert.equal(
            await run(waitArgs(bench.root, "60", "1"), {
              ...dependencies,
              pause: async (ms) => {
                now += ms;
              },
            }),
            0,
            output.stderr,
          );
          const { facts, trackerPollAt } = observation(bench);
          now = start;
          refusal = {
            errors: [
              { type: "RATE_LIMITED", message: "API rate limit exceeded" },
            ],
          };
          await status();
          assert.match(
            output.stdout,
            /Waiting quietly: 0 state:ready \(pickup\)/,
          );
          const line = retry ? `rate limited until ${retry}` : "rate limited";
          assert.match(
            output.stdout,
            /example\/tracker\/issues\/7.*review\/check/,
          );
          assert.ok(output.stdout.includes(`${line}:`), output.stdout);
          assert.doesNotMatch(
            output.stdout,
            /Could not read pinned files|Source edit history is unavailable/,
          );
          const cooldown = {
            observedAt: start,
            ...(retry ? { retryAt: retry } : {}),
          };
          assert.deepEqual(observation(bench).cooldown, cooldown);
          assert.equal(observation(bench).trackerPollAt, trackerPollAt);
          assert.deepEqual(observation(bench).facts, facts);

          requests.length = 0;
          if (retry) {
            bench.write(
              "review/plan.md",
              planText({
                rows: [row("check", "example/tracker#7 example/other#8")],
              }),
            );
            await status();
            assert.ok(output.stdout.includes(`${line}:`));
            assert.match(
              output.stdout,
              /example\/other\/issues\/8.*review\/check/,
            );
            assert.equal(
              await run(waitArgs(bench.root, "60", "20"), {
                ...dependencies,
                pause: async (ms) => {
                  assert.equal(
                    ms,
                    20000,
                    "the cooldown preserves the later poll cadence",
                  );
                  assert.deepEqual(requests, []);
                  bench.write("inbox.md", `${emptyInbox}\n### An answer\n`);
                  return "event";
                },
              }),
              0,
              output.stderr,
            );
            assert.match(output.stdout, /inbox\.md: changed/);
            assert.deepEqual(requests, []);
            assert.deepEqual(observation(bench).cooldown, cooldown);
            now += 10000;
          }
          refusal = undefined;
          await status();
          assert.ok(requests.length > 0);
          assert.match(
            output.stdout,
            /Waiting quietly: 1 state:ready \(pickup\)/,
          );
        });
      }
    }
  });
}

test("a readiness rate limit stops queued and chained requests across repositories", async (t) => {
  const items = Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [
      `example/tracker${index}#7`,
      grantFixture("person grant"),
    ]),
  );
  const bench = watching(t, Object.keys(items).join(" "));
  const platform = tracker(items);
  const output = capture();
  let revisions = 0;
  const chained = [];
  assert.equal(
    await main(statusArgs(bench.root), {
      ...output.streams,
      connect: transportConnection,
      fetch: async (input, options) => {
        const { query } = JSON.parse(
          typeof options.body === "string" ? options.body : "{}",
        );
        if (query?.startsWith("query PinnedFilesRevision(")) {
          revisions++;
          if (revisions === 1)
            return Response.json({
              errors: [
                { type: "RATE_LIMITED", message: "API rate limit exceeded" },
              ],
            });
          // Let the first response be classified before an in-flight sibling
          // can use its successful revision to start a pinned-content request.
          await new Promise((resolve) => setImmediate(resolve));
        } else if (!query?.includes("issueOrPullRequest")) {
          chained.push(new URL(input).pathname);
        }
        return platform.fetch(input, options);
      },
    }),
    0,
    output.stderr,
  );
  assert.ok(
    revisions > 0 && revisions <= 8,
    `${revisions} revision requests dispatched`,
  );
  assert.deepEqual(chained, []);
  assert.equal(output.stdout.match(/rate limited:/g)?.length, 10);
  assert.match(output.stdout, /Waiting quietly: 0 state:ready \(pickup\)/);
});

test("readiness GraphQL failures stay explicit when only budget headers indicate a rate limit", async (t) => {
  for (const { operation, errors, message } of [
    {
      operation: "PinnedFilesRevision",
      errors: [{ type: "FORBIDDEN", message: "Access denied" }],
      message: /Could not read pinned files/,
    },
    {
      operation: "PinnedFiles",
      errors: [{ type: "NOT_FOUND", message: "Commit missing" }],
      message: /Could not read pinned files/,
    },
    {
      operation: "ContractSourceEdits",
      errors: [{ type: "INTERNAL", message: "Unexpected error" }],
      message: /Source edit history is unavailable/,
    },
    {
      operation: "ContractSourceEdits",
      errors: [{ type: "RATE_LIMITED" }],
      message: /Source edit history is unavailable/,
    },
  ]) {
    await t.test(`${operation}, ${errors[0].type}`, async (t) => {
      const bench = watching(t, "example/tracker#7");
      const platform = tracker({
        "example/tracker#7": grantFixture("person grant"),
      });
      const output = capture();
      assert.equal(
        await main(statusArgs(bench.root), {
          ...output.streams,
          connect: transportConnection,
          fetch: async (input, options) => {
            const { query } = JSON.parse(
              typeof options.body === "string" ? options.body : "{}",
            );
            if (query?.startsWith(`query ${operation}(`))
              return Response.json(
                { errors },
                {
                  headers: {
                    "x-ratelimit-remaining": "0",
                    "x-ratelimit-reset": "1795723210",
                  },
                },
              );
            return platform.fetch(input, options);
          },
        }),
        0,
        output.stderr,
      );
      assert.match(output.stdout, message);
      assert.match(output.stdout, /Waiting quietly: 0 state:ready \(pickup\)/);
      assert.doesNotMatch(output.stdout, /rate limited/);
      assert.equal(observation(bench).cooldown, undefined);
    });
  }
});

test("wait re-arms keep the full-poll cadence while reading only new items and status stays fresh", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {}, "example/tracker#8": {} };
  const platform = tracker(items);
  const output = capture();
  let now = 0;
  const requests = [];
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    fetch: async (input, options) => {
      requests.push({ path: new URL(input).pathname, at: now });
      return platform.fetch(input, options);
    },
    now: () => now,
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "10", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(requests.length, 1);
  assert.equal(observation(bench).trackerPollAt, 0);
  now = 2000;
  requests.length = 0;
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.equal(requests.length, 1, "status always reads known items fresh");
  assert.equal(
    observation(bench).trackerPollAt,
    0,
    "status preserves the wait cadence",
  );
  bench.write(
    "review/plan.md",
    planText({
      rows: [row("old", "example/tracker#7"), row("new", "example/tracker#8")],
    }),
  );
  now = 3000;
  requests.length = 0;
  assert.equal(
    await main(waitArgs(bench.root, "10", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(requests.length, 1);
  assert.ok(
    requests.every(
      ({ path }) =>
        path.endsWith("/8") ||
        path.endsWith("/8/comments") ||
        path === "/graphql",
    ),
  );
  assert.equal(
    observation(bench).trackerPollAt,
    0,
    "new-item reads do not postpone the full poll",
  );
  now = 4000;
  requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "10", "10"), {
      ...dependencies,
      pause: async (ms) => {
        assert.equal(ms, 6000, "the next full poll remains at 10 seconds");
        now += ms;
        items["example/tracker#7"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(requests.length, 1);
  assert.ok(requests.every(({ at }) => at === 10000));
  assert.match(output.stdout, /labels added state:owner/);
});

test("an armed wait adopts an overlapping status cooldown and keeps it through an own edit", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const platform = tracker({ "example/tracker#7": {} });
  const output = capture();
  let now = 0;
  let limited = false;
  let requests = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    now: () => now,
    fetch: async (input, options) => {
      requests++;
      return limited
        ? new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
            status: 429,
            headers: {
              "content-type": "application/json",
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": "20",
            },
          })
        : platform.fetch(input, options);
    },
  };
  let pauses = 0;
  assert.equal(
    await main(waitArgs(bench.root, "1", "30"), {
      ...dependencies,
      waitToken,
      pause: async (ms) => {
        pauses++;
        if (pauses === 1) {
          now = 500;
          limited = true;
          const statusOutput = capture();
          assert.equal(
            await main(statusArgs(bench.root), {
              ...dependencies,
              ...statusOutput.streams,
            }),
            0,
            statusOutput.stderr,
          );
          assert.match(statusOutput.stdout, /rate limited until/);
          limited = false;
          requests = 0;
          now = 1000;
        } else if (pauses === 2) {
          assert.equal(requests, 0, "wait must observe status's refusal");
          assert.equal(ms, 1000);
          now = 2000;
          ownerWrite(bench, "inbox.md", `${emptyInbox}\n### My note\n`);
        } else {
          assert.equal(requests, 0, "an own edit keeps the cooldown");
          assert.equal(ms, 1000);
          now = 3000;
          ownerWrite(bench, "inbox.md", `${emptyInbox}\n### My other note\n`);
          bench.write("incoming/answer.md", "An answer.\n");
        }
        return "event";
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(requests, 0);
  assert.equal(observation(bench).cooldown.retryAt, "1970-01-01T00:00:20.000Z");
  assert.equal(observation(bench).trackerPollAt, 0);
  assert.equal(pauses, 3);
  assert.doesNotMatch(output.stdout, /inbox\.md/);
  assert.match(output.stdout, /incoming\/: file answer\.md created/);
});

test("a slow status preserves a newer full poll completed by an overlapping wait", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const platform = tracker({ "example/tracker#7": {} });
  const output = capture();
  let now = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    fetch: platform.fetch,
    now: () => now,
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "10", "1"), dependencies),
    0,
    output.stderr,
  );
  let started;
  const starting = new Promise((resolve) => {
    started = resolve;
  });
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const statusOutput = capture();
  const pendingStatus = main(statusArgs(bench.root), {
    ...dependencies,
    ...statusOutput.streams,
    fetch: async (input, options) => {
      started();
      await held;
      return platform.fetch(input, options);
    },
  });
  await starting;
  try {
    now = 10000;
    assert.equal(
      await main(waitArgs(bench.root, "10", "1"), dependencies),
      0,
      output.stderr,
    );
    assert.equal(observation(bench).trackerPollAt, 10000);
  } finally {
    release();
    assert.equal(await pendingStatus, 0, statusOutput.stderr);
  }
  assert.equal(
    observation(bench).trackerPollAt,
    10000,
    "status must not restore its older schedule",
  );
});

test("an older status refusal completing last preserves wait's later cooldown and refused full-poll cadence", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {} };
  const platform = tracker(items);
  const output = capture();
  let now = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    fetch: platform.fetch,
    now: () => now,
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "10", "1"), dependencies),
    0,
    output.stderr,
  );
  const refuse = (reset) =>
    new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
      status: 429,
      headers: {
        "content-type": "application/json",
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": reset,
      },
    });
  let started;
  const starting = new Promise((resolve) => {
    started = resolve;
  });
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const statusOutput = capture();
  const pendingStatus = main(statusArgs(bench.root), {
    ...dependencies,
    ...statusOutput.streams,
    fetch: async () => {
      started();
      await held;
      return refuse("20");
    },
  });
  await starting;
  try {
    now = 10000;
    assert.equal(
      await main(waitArgs(bench.root, "10", "1"), {
        ...dependencies,
        fetch: async () => refuse("40"),
      }),
      0,
      output.stderr,
    );
    assert.equal(
      observation(bench).trackerPollAt,
      0,
      "a refused full poll must not postpone its retry",
    );
  } finally {
    release();
    assert.equal(await pendingStatus, 0, statusOutput.stderr);
  }
  assert.equal(observation(bench).cooldown.retryAt, "1970-01-01T00:00:40.000Z");
  now = 40000;
  items["example/tracker#7"].labels = ["state:owner"];
  assert.equal(
    await main(waitArgs(bench.root, "10", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(observation(bench).trackerPollAt, 40000);
  assert.match(output.stdout, /labels added state:owner/);
});

test("an expired status cooldown does not advance an early re-arm's full poll", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {} };
  const platform = tracker(items);
  const output = capture();
  let now = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    fetch: platform.fetch,
    now: () => now,
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "600", "1"), dependencies),
    0,
    output.stderr,
  );
  now = 10000;
  assert.equal(
    await main(statusArgs(bench.root), {
      ...dependencies,
      fetch: async () =>
        new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
          status: 429,
          headers: {
            "content-type": "application/json",
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": "20",
          },
        }),
    }),
    0,
    output.stderr,
  );
  now = 30000;
  platform.requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "600", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(
    platform.requests.length,
    0,
    "the saved full poll remains due at 600 seconds",
  );
  assert.equal(observation(bench).trackerPollAt, 0);
  now = 600000;
  items["example/tracker#7"].labels = ["state:owner"];
  assert.equal(
    await main(waitArgs(bench.root, "600", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(platform.requests.length, 1);
  assert.match(output.stdout, /labels added state:owner/);
});

test("a failed wait retains unreported local record and launch-report changes for its re-arm", async (t) => {
  const bench = watching(t, "example/tracker#7");
  bench.write("review/brief-01.md", brief("report-01.md"));
  const items = { "example/tracker#7": {} };
  const platform = tracker(items);
  const output = capture();
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    fetch: platform.fetch,
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  const saved = observation(bench).facts;
  bench.write("inbox.md", `${emptyInbox}\n### An answer\n`);
  bench.write("review/report-01.md", "The findings.\n\nstatus: done\n");
  items.fail = true;
  output.stdout = "";
  assert.equal(await main(waitArgs(bench.root), dependencies), 1);
  assert.equal(output.stdout, "");
  assert.match(output.stderr, /502: Server Error/);
  assert.deepEqual(
    observation(bench).facts,
    saved,
    "unreported changes must not become the saved baseline",
  );
  items.fail = false;
  output.stderr = "";
  assert.equal(
    await main(waitArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /inbox\.md: changed/);
  assert.match(output.stdout, /finished: read review\/report-01.md/);
});

test("a launch report wakes an armed wait while an overlapping status establishes cooldown", async (t) => {
  const bench = watching(t, "example/tracker#7");
  bench.write("review/brief-01.md", brief("report-01.md"));
  const platform = tracker({ "example/tracker#7": {} });
  const output = capture();
  let now = 0;
  let requests = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    now: () => now,
    fetch: async (input, options) => {
      requests++;
      return platform.fetch(input, options);
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "60", "120"), {
      ...dependencies,
      pause: async () => {
        now = 1000;
        const statusOutput = capture();
        assert.equal(
          await main(statusArgs(bench.root), {
            ...dependencies,
            ...statusOutput.streams,
            fetch: async () =>
              new Response(
                JSON.stringify({ message: "API rate limit exceeded" }),
                {
                  status: 429,
                  headers: {
                    "content-type": "application/json",
                    "x-ratelimit-remaining": "0",
                    "x-ratelimit-reset": "120",
                  },
                },
              ),
          }),
          0,
          statusOutput.stderr,
        );
        requests = 0;
        now = 2000;
        bench.write("review/report-01.md", "The findings.\n\nstatus: done\n");
        return "event";
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(
    requests,
    0,
    "finishing the report must not cause tracker requests during cooldown",
  );
  assert.match(output.stdout, /finished: read review\/report-01.md/);
  assert.equal(observation(bench).cooldown.retryAt, "1970-01-01T00:02:00.000Z");
});

test("a later refusal without retryAt keeps its full interval after a timestamped cooldown", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {} };
  const platform = tracker(items);
  const output = capture();
  let now = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    fetch: platform.fetch,
    now: () => now,
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "60", "1"), dependencies),
    0,
    output.stderr,
  );
  const refuse = (headers) => async () =>
    new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
      status: 429,
      headers: { "content-type": "application/json", ...headers },
    });
  now = 10000;
  assert.equal(
    await main(statusArgs(bench.root), {
      ...dependencies,
      fetch: refuse({
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "20",
      }),
    }),
    0,
    output.stderr,
  );
  now = 30000;
  assert.equal(
    await main(statusArgs(bench.root), {
      ...dependencies,
      fetch: refuse({}),
    }),
    0,
    output.stderr,
  );
  now = 31000;
  platform.requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "60", "120"), {
      ...dependencies,
      pause: async (ms) => {
        assert.equal(
          platform.requests.length,
          0,
          "the later refusal still blocks tracker requests",
        );
        assert.equal(ms, 59000);
        now += ms;
        items["example/tracker#7"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /^rate limited:/m);
  assert.doesNotMatch(output.stdout, /rate limited until/);
  assert.equal(platform.requests.length, 1);
  assert.equal(observation(bench).trackerPollAt, 90000);
  assert.match(output.stdout, /labels added state:owner/);
  assert.equal(
    await main(statusArgs(bench.root), {
      ...dependencies,
      fetch: refuse({
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "120",
      }),
    }),
    0,
    output.stderr,
  );
  platform.requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "60", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(platform.requests.length, 0);
  assert.match(output.stdout, /^rate limited until 1970-01-01T00:02:00.000Z:/m);
});

test("retryAt cooldown survives status and wait writes, preserves facts and keeps local watching until recovery", async (t) => {
  const rows = [];
  const items = {};
  for (const repository of ["example/tracker", "example/other"]) {
    for (let number = 1; number <= 10; number++) {
      rows.push(
        row(`${repository.split("/")[1]}-${number}`, `${repository}#${number}`),
      );
      items[`${repository}#${number}`] = {};
    }
  }
  const bench = workbench(t, { plans: { review: planText({ rows }) } });
  const platform = tracker(items);
  const output = capture();
  const start = Date.parse("2026-11-26T20:00:00Z");
  const retryAt = "2026-11-26T20:00:10.000Z";
  let now = start;
  let limited = false;
  const requests = [];
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    now: () => now,
    fetch: async (input, options) => {
      requests.push({ path: new URL(input).pathname, at: now });
      if (limited)
        return new Response(
          JSON.stringify({ message: "API rate limit exceeded" }),
          {
            status: 429,
            headers: {
              "content-type": "application/json",
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": String((start + 10000) / 1000),
            },
          },
        );
      return platform.fetch(input, options);
    },
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  const saved = observation(bench).facts;
  limited = true;
  requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.ok(
    requests.length > 0 && requests.length <= 8,
    "the refusal stops queued dispatch across both repositories",
  );
  assert.equal(
    output.stdout.split(`rate limited until ${retryAt}`).length - 1,
    20,
  );
  assert.match(output.stdout, /example\/other\/issues\/10.*review\/other-10/);
  assert.doesNotMatch(output.stdout, /unavailable:/);
  assert.deepEqual(observation(bench).facts, saved);
  const cooldown = observation(bench).cooldown;
  assert.equal(cooldown.retryAt, retryAt);
  now += 1000;
  rows.push(row("new", "example/other#11"));
  items["example/other#11"] = {};
  bench.write("review/plan.md", planText({ rows }));
  requests.length = 0;
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.equal(
    requests.length,
    0,
    "cooldown includes items new to the baseline",
  );
  assert.deepEqual(observation(bench).cooldown, cooldown);
  for (const [key, facts] of Object.entries(saved))
    if (key.startsWith("tracker:"))
      assert.deepEqual(observation(bench).facts[key], facts);
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "60", "20"), {
      ...dependencies,
      pause: async (ms) => {
        assert.equal(requests.length, 0);
        assert.equal(ms, 9000);
        now += 1000;
        bench.write("inbox.md", `${emptyInbox}\n### An answer\n`);
        return "event";
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(requests.length, 0);
  assert.match(output.stdout, /rate limited until/);
  assert.match(output.stdout, /inbox\.md: changed/);
  assert.deepEqual(observation(bench).cooldown, cooldown);
  for (const [key, facts] of Object.entries(saved))
    if (key.startsWith("tracker:"))
      assert.deepEqual(observation(bench).facts[key], facts);
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "60", "20"), {
      ...dependencies,
      pause: async (ms) => {
        assert.equal(requests.length, 0);
        assert.equal(ms, 8000);
        now += ms;
        limited = false;
        items["example/tracker#7"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(requests.length, 2);
  assert.ok(requests.every(({ at }) => at === start + 10000));
  assert.match(output.stdout, /labels added state:owner/);
  assert.equal(output.stderr, "");
});

test("queued exchanges receive a fresh forty-five-second timeout when dispatched", async (t) => {
  const items = {};
  const links = [];
  for (let number = 1; number <= 32; number++) {
    items[`example/tracker${number}#1`] = {};
    links.push(`example/tracker${number}#1`);
  }
  const bench = watching(t, links.join(" "));
  const platform = tracker(items);
  const output = capture();
  let elapsed = 0;
  const signals = new WeakMap();
  const scheduled = [];
  const budgets = [];
  t.mock.method(AbortSignal, "timeout", (milliseconds) => {
    const controller = new AbortController();
    const expires = elapsed + milliseconds;
    signals.set(controller.signal, expires);
    scheduled.push({ controller, expires });
    return controller.signal;
  });
  assert.equal(
    await main(statusArgs(bench.root), {
      ...output.streams,
      connect: transportConnection,
      fetch: async (input, options) => {
        budgets.push(signals.get(options.signal) - elapsed);
        assert.equal(options.signal.aborted, false);
        await new Promise((resolve) => setImmediate(resolve));
        elapsed += 2000;
        for (const { controller, expires } of scheduled)
          if (expires <= elapsed)
            controller.abort(new DOMException("Timed out", "TimeoutError"));
        return platform.fetch(input, options);
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(budgets.length, 32);
  assert.ok(elapsed > 45000, "queued work spans more than the request timeout");
  assert.ok(
    budgets.every((budget) => budget === 45000),
    "every transport dispatch starts with the full timeout",
  );
  assert.doesNotMatch(output.stdout, /unavailable:/);
});

test("rate limits without retryAt keep same-wait and re-armed polling one caller interval after refusal", async (t) => {
  for (const rearm of [false, true]) {
    await t.test(rearm ? "re-armed wait" : "same wait", async (t) => {
      const bench = watching(t, "example/tracker#7");
      const items = { "example/tracker#7": {} };
      const platform = tracker(items);
      const output = capture();
      let now = 0;
      let limited = false;
      const requests = [];
      const dependencies = {
        ...output.streams,
        connect: transportConnection,
        now: () => now,
        fetch: async (input, options) => {
          requests.push(now);
          return limited
            ? json({ message: "API rate limit exceeded" }, 429)
            : platform.fetch(input, options);
        },
      };
      assert.equal(
        await main(statusArgs(bench.root), dependencies),
        0,
        output.stderr,
      );
      const saved = observation(bench).facts;
      requests.length = 0;
      output.stdout = "";
      limited = true;
      let pauses = 0;
      const pause = async (ms) => {
        pauses++;
        if (rearm && pauses === 1) {
          assert.equal(ms, 1000);
          now += ms;
          return;
        }
        assert.equal(ms, rearm ? 9000 : 10000);
        assert.equal(
          requests.length,
          1,
          "there are no tracker reads during cooldown",
        );
        now += ms;
        limited = false;
        items["example/tracker#7"].labels = ["state:owner"];
      };
      assert.equal(
        await main(waitArgs(bench.root, "10", rearm ? "1" : "20"), {
          ...dependencies,
          pause,
        }),
        0,
        output.stderr,
      );
      if (rearm) {
        assert.deepEqual(observation(bench).facts, saved);
        assert.equal(observation(bench).cooldown.observedAt, 0);
        assert.equal(observation(bench).cooldown.retryAt, undefined);
        assert.equal(
          await main(waitArgs(bench.root, "10", "20"), {
            ...dependencies,
            pause,
          }),
          0,
          output.stderr,
        );
      }
      assert.deepEqual(requests, [0, 10000]);
      assert.match(output.stdout, /rate limited/);
      assert.doesNotMatch(output.stdout, /rate limited until|unavailable:/);
      assert.match(output.stdout, /labels added state:owner/);
      assert.equal(output.stderr, "");
    });
  }
});

test("status retries fresh without a supplied retryAt while preserving the wait poll time", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const platform = tracker({ "example/tracker#7": {} });
  const output = capture();
  let limited = false;
  let now = 0;
  let requests = 0;
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    now: () => now,
    fetch: async (input, options) => {
      requests++;
      return limited
        ? json({ message: "API rate limit exceeded" }, 429)
        : platform.fetch(input, options);
    },
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "10", "1"), dependencies),
    0,
    output.stderr,
  );
  limited = true;
  output.stdout = "";
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /rate limited/);
  assert.doesNotMatch(output.stdout, /rate limited until|unavailable:/);
  assert.equal(observation(bench).trackerPollAt, 0);
  requests = 0;
  limited = false;
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.equal(requests, 1, "status has no interval and reads fresh on demand");
  assert.equal(observation(bench).trackerPollAt, 0);
});

test("ordinary transport failures retain unavailable status lines and fail wait", async (t) => {
  for (const command of ["status", "wait"]) {
    const bench = watching(t, "example/tracker#7");
    const output = capture();
    const code = await main(
      command === "status" ? statusArgs(bench.root) : waitArgs(bench.root),
      {
        ...output.streams,
        connect: transportConnection,
        fetch: async () => json({ message: "Server Error" }, 502),
        pause: unreachable,
      },
    );
    if (command === "status") {
      assert.equal(code, 0, output.stderr);
      assert.match(
        output.stdout,
        /unavailable: https:\/\/github.com\/example\/tracker\/issues\/7 \(GitHub answered POST .*502: Server Error\)/,
      );
      assert.doesNotMatch(output.stdout, /rate limited/);
    } else {
      assert.equal(code, 1);
      assert.match(output.stderr, /502: Server Error/);
      assert.equal(output.stdout, "");
    }
  }
});

test("GraphQL envelope and paginated rate limits stop queued batches and retain saved observations", async (t) => {
  for (const mode of [
    "initial batch",
    "follow-up page",
    "retry-after",
    "mixed envelope",
  ]) {
    const paginated = mode === "follow-up page";
    await t.test(mode, async (t) => {
      const items = {};
      const links = [];
      for (let index = 0; index < 24; index++) {
        const key = `example/tracker${index}#7`;
        links.push(key);
        items[key] = { comments: [comment(1), comment(2)], pageSize: 1 };
      }
      const bench = watching(t, links.join(" "));
      const platform = tracker(items);
      const output = capture();
      let limited = false;
      let refused = false;
      let afterRefusal = 0;
      let requests = 0;
      const dependencies = {
        ...output.streams,
        connect: transportConnection,
        now: () => Date.parse("2026-11-26T20:00:00Z"),
        fetch: async (input, options) => {
          requests++;
          if (refused) afterRefusal++;
          await new Promise((resolve) => setTimeout(resolve, 1));
          const { query } = JSON.parse(options.body);
          if (limited && (!paginated || query.includes("page0:node"))) {
            refused = true;
            return new Response(
              JSON.stringify({
                data: { repository: {} },
                errors: [
                  ...(mode === "mixed envelope"
                    ? [
                        {
                          type: "FORBIDDEN",
                          message: "One alias was forbidden",
                        },
                      ]
                    : []),
                  { type: "RATE_LIMITED", message: "API rate limit exceeded" },
                ],
              }),
              {
                status: 200,
                headers: {
                  "content-type": "application/json",
                  ...(mode === "retry-after"
                    ? { "retry-after": "10" }
                    : {
                        "x-ratelimit-remaining": "0",
                        "x-ratelimit-reset": "1795723210",
                      }),
                },
              },
            );
          }
          return platform.fetch(input, options);
        },
      };
      assert.equal(
        await main(statusArgs(bench.root), dependencies),
        0,
        output.stderr,
      );
      const saved = observation(bench).facts;
      limited = true;
      requests = 0;
      output.stdout = "";
      assert.equal(
        await main(statusArgs(bench.root), dependencies),
        0,
        output.stderr,
      );
      assert.equal(refused, true);
      assert.equal(
        afterRefusal,
        0,
        "refusal stops queued exchanges across repositories",
      );
      assert.ok(requests > 0);
      assert.match(
        output.stdout,
        /rate limited until 2026-11-26T20:00:10.000Z/,
      );
      assert.doesNotMatch(output.stdout, /unavailable:/);
      assert.deepEqual(observation(bench).facts, saved);
    });
  }
});

test("the production GitHub CLI connection forwards the supplied transport and retains its timeout", (t) => {
  const bench = workbench(t);
  const bin = bench.path("bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    `#!/bin/sh
[ "$*" = "auth token --hostname github.com" ] || exit 1
printf '%s\\n' 'fixture-workbench-credential'
`,
    { mode: 0o755 },
  );
  const platform = new URL(
    "../.agents/skills/babysit/platform.mjs",
    import.meta.url,
  ).href;
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `
    import assert from "node:assert/strict";
    import { connectionFor } from ${JSON.stringify(platform)};
    let requests = 0;
    let timeouts = 0;
    AbortSignal.timeout = (milliseconds) => {
      assert.equal(milliseconds, 45000);
      timeouts++;
      return new AbortController().signal;
    };
    const connection = connectionFor("example/tracker", {
      fetch: async (input, options) => {
        requests++;
        assert.equal(new URL(input).pathname, "/repos/example/tracker/issues/7");
        assert.equal(options.headers.authorization, "Bearer fixture-workbench-credential");
        return Response.json({ number: 7, state: "open" });
      },
    });
    const { data } = await connection.access.request({ path: "/repos/example/tracker/issues/7" });
    assert.equal(data.number, 7);
    assert.equal(requests, 1);
    assert.equal(timeouts, 1);
  `,
    ],
    {
      cwd: bench.root,
      encoding: "utf8",
      timeout: 5000,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    },
  );
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  assert.equal(result.stdout, "");
});

test("wait retries at retryAt even when its saved full-poll cadence is later", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {} };
  const platform = tracker(items);
  const output = capture();
  let now = Date.parse("2026-11-26T20:00:00Z");
  const start = now;
  let limited = false;
  const requests = [];
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    now: () => now,
    fetch: async (input, options) => {
      requests.push(now);
      return limited
        ? new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
            status: 429,
            headers: {
              "content-type": "application/json",
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": String((start + 70000) / 1000),
            },
          })
        : platform.fetch(input, options);
    },
    pause: async (ms) => {
      now += ms;
    },
  };
  assert.equal(
    await main(waitArgs(bench.root, "60", "1"), dependencies),
    0,
    output.stderr,
  );
  assert.equal(observation(bench).trackerPollAt, start);
  now = start + 60000;
  limited = true;
  requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "60", "20"), {
      ...dependencies,
      pause: async (ms) => {
        assert.equal(
          ms,
          10000,
          "platform retryAt owns the next full-poll deadline",
        );
        now += ms;
        limited = false;
        items["example/tracker#7"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  assert.deepEqual(requests, [start + 60000, start + 70000]);
  assert.match(output.stdout, /rate limited until 2026-11-26T20:01:10.000Z/);
  assert.match(output.stdout, /labels added state:owner/);
});

test("without retryAt the refusal time owns the retry even when in-flight reads finish later", async (t) => {
  const bench = watching(t, "example/tracker#7 example/other#8");
  const items = { "example/tracker#7": {}, "example/other#8": {} };
  const platform = tracker(items);
  const output = capture();
  let now = 0;
  let limited = false;
  const requests = [];
  const dependencies = {
    ...output.streams,
    connect: transportConnection,
    now: () => now,
    fetch: async (input, options) => {
      requests.push(now);
      if (limited) {
        if (JSON.parse(options.body).variables.name === "tracker")
          return json({ message: "API rate limit exceeded" }, 429);
        await new Promise((resolve) => setImmediate(resolve));
        now += 5000;
      }
      return platform.fetch(input, options);
    },
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  limited = true;
  requests.length = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "10", "20"), {
      ...dependencies,
      pause: async (ms) => {
        assert.equal(
          now,
          5000,
          "another in-flight exchange completed after the refusal",
        );
        assert.equal(observation(bench).cooldown.observedAt, 0);
        assert.equal(
          ms,
          5000,
          "retry is refusal plus one interval, not pass completion plus interval",
        );
        now += ms;
        limited = false;
        items["example/tracker#7"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  assert.deepEqual(requests, [0, 0, 10000, 10000]);
  assert.match(output.stdout, /rate limited/);
  assert.doesNotMatch(output.stdout, /rate limited until|unavailable:/);
  assert.match(output.stdout, /labels added state:owner/);
});

test("both wait durations and the status stale threshold are required, with no built-in default", async (t) => {
  const { root } = workbench(t);
  const output = capture();
  for (const { flag, args } of [
    { flag: "--interval", args: ["wait", root, "--max-duration", "60"] },
    { flag: "--max-duration", args: ["wait", root, "--interval", "60"] },
    { flag: "--stale-after", args: ["status", root] },
  ]) {
    output.stderr = "";
    assert.equal(
      await main(args, { connect: unreachable, ...output.streams }),
      1,
    );
    assert.match(output.stderr, new RegExp(`${flag} is required`));
  }
  output.stderr = "";
  assert.equal(
    await main(["wait", root], { connect: unreachable, ...output.streams }),
    1,
  );
  assert.match(output.stderr, /--interval is required/);
  assert.match(output.stderr, /--max-duration is required/);
  for (const args of [
    [],
    ["next", root],
    ["wait", "--interval", "1", "--max-duration", "1"],
  ]) {
    output.stderr = "";
    assert.equal(
      await main(args, { connect: unreachable, ...output.streams }),
      1,
    );
    assert.match(output.stderr, /usage: workbench\.mjs/);
  }
  assert.equal(output.stdout, "");
});

test("invalid durations and options fail before reading any record", async () => {
  const output = capture();
  const missing = join(tmpdir(), "no-such-workbench");
  for (const flag of ["--interval", "--max-duration"]) {
    const other = flag === "--interval" ? "--max-duration" : "--interval";
    for (const value of [
      "0",
      "-1",
      "",
      "abc",
      "NaN",
      "Infinity",
      "-Infinity",
      "1e308",
      "--max-duration",
    ]) {
      output.stderr = "";
      assert.equal(
        await main(["wait", missing, flag, value, other, "60"], {
          connect: unreachable,
          ...output.streams,
        }),
        1,
        `${flag} ${value}`,
      );
      assert.match(
        output.stderr,
        new RegExp(`${flag} must be a finite positive number of seconds`),
        `${flag} ${value}`,
      );
    }
    output.stderr = "";
    assert.equal(
      await main(["wait", missing, other, "60", flag], {
        connect: unreachable,
        ...output.streams,
      }),
      1,
    );
    assert.match(output.stderr, new RegExp(`${flag} needs a value`));
    output.stderr = "";
    assert.equal(
      await main(["wait", missing, flag, "1", flag, "2", other, "60"], {
        connect: unreachable,
        ...output.streams,
      }),
      1,
    );
    assert.match(output.stderr, new RegExp(`${flag} is given more than once`));
  }
  for (const args of [
    ["wait", missing, "--interval", "1", "--max-duration", "1", "--budget"],
    ["status", missing, "--stale-after", "1", "--interval", "1"],
    ["status", missing, "other", "--stale-after", "1"],
  ]) {
    output.stderr = "";
    assert.equal(
      await main(args, { connect: unreachable, ...output.streams }),
      1,
    );
    assert.match(output.stderr, /unrecognized option|unexpected argument/);
  }
  assert.equal(output.stdout, "");
});

test("a row issue's state, labels, comments and linked pull requests each wake the wait", async (t) => {
  const output = capture();
  for (const { name, change, line } of [
    {
      name: "state",
      change: (item) => (item.state = "closed"),
      line: "state changed from open to closed",
    },
    {
      name: "labels",
      change: (item) => (item.labels = ["state:ready", "factory:running"]),
      line: "labels added factory:running; removed state:triage",
    },
    {
      name: "comments",
      change: (item) => item.comments.push(comment(2)),
      line: "new comment https://github.com/example/tracker/issues/7#issuecomment-2",
    },
    {
      name: "linked pull request",
      change: (item) => item.linked.push(pull(12, "OPEN")),
      line: "linked pull request https://github.com/example/tracker/pull/12 (open)",
    },
    {
      name: "linked pull request state",
      change: (item) => (item.linked[0].state = "MERGED"),
      line: "linked pull request https://github.com/example/tracker/pull/11 changed from open to merged",
    },
  ]) {
    output.stdout = "";
    const { root } = watching(t, `[#7](${issue(7)})`);
    const items = {
      "example/tracker#7": {
        labels: ["state:ready", "state:triage"],
        comments: [comment(1)],
        linked: [pull(11, "OPEN")],
      },
    };
    let pauses = 0;
    let elapsed = 0;
    const code = await main(waitArgs(root), {
      ...output.streams,
      connect: tracker(items).connect,
      now: () => elapsed,
      pause: async (ms) => {
        elapsed += ms;
        pauses += 1;
        if (pauses === 2) change(items["example/tracker#7"]);
      },
    });
    assert.equal(code, 0, name + output.stderr);
    assert.equal(output.stdout, `${issue(7)}: ${line}\n`, name);
    assert.equal(pauses, 2, name);
  }
});

test("a poll reports every removed link alongside additions and state changes", async (t) => {
  for (const { name, after, lines } of [
    {
      name: "all links removed",
      after: [],
      lines: [
        "linked pull request https://github.com/example/tracker/pull/11 removed",
        "linked pull request https://github.com/example/tracker/pull/12 removed",
        "linked pull request https://github.com/example/tracker/pull/13 removed",
      ],
    },
    {
      name: "removal, addition and state change",
      after: [pull(12, "MERGED"), pull(13, "OPEN"), pull(14, "OPEN")],
      lines: [
        "linked pull request https://github.com/example/tracker/pull/12 changed from open to merged",
        "linked pull request https://github.com/example/tracker/pull/14 (open)",
        "linked pull request https://github.com/example/tracker/pull/11 removed",
      ],
    },
  ]) {
    await t.test(name, async (t) => {
      const output = capture();
      const { root } = watching(t, `example/tracker#7`);
      const item = {
        linked: [pull(11, "OPEN"), pull(12, "OPEN"), pull(13, "OPEN")],
      };
      let elapsed = 0;
      let pauses = 0;
      assert.equal(
        await main(waitArgs(root, "1", "3"), {
          ...output.streams,
          connect: tracker({ "example/tracker#7": item }).connect,
          now: () => elapsed,
          pause: async (ms) => {
            elapsed += ms;
            pauses++;
            item.linked = after;
          },
        }),
        0,
        output.stderr,
      );
      assert.equal(
        output.stdout,
        lines.map((line) => `${issue(7)}: ${line}\n`).join(""),
      );
      assert.equal(pauses, 1);
    });
  }
});

test("unchanged links and order-only changes stay quiet until the deadline", async (t) => {
  const output = capture();
  const { root } = watching(t, `[#7](${issue(7)})`);
  const item = { linked: [pull(11, "OPEN"), pull(12, "MERGED")] };
  let elapsed = 0;
  let pauses = 0;
  assert.equal(
    await main(waitArgs(root, "1", "3"), {
      ...output.streams,
      connect: tracker({ "example/tracker#7": item }).connect,
      now: () => elapsed,
      pause: async (ms) => {
        elapsed += ms;
        pauses++;
        if (pauses === 2) item.linked.reverse();
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(pauses, 3);
  assert.equal(
    output.stdout,
    "no item changed within the maximum duration of 3 seconds; arm the wait again\n",
  );
});

test("a pull request on a row reports merging, labels and comments, and reads no linked pull requests", async (t) => {
  const output = capture();
  const { root } = watching(t, "https://github.com/example/tracker/pull/12");
  const items = {
    "example/tracker#12": { pull: true, labels: [], comments: [] },
  };
  const { connect, requests } = tracker(items);
  const code = await main(waitArgs(root), {
    ...output.streams,
    connect,
    pause: async () => {
      Object.assign(items["example/tracker#12"], {
        state: "closed",
        mergedAt: "2026-10-30T11:00:00Z",
        labels: ["released"],
        comments: [comment(3)],
      });
    },
  });
  assert.equal(code, 0, output.stderr);
  assert.deepEqual(output.stdout.trimEnd().split("\n"), [
    "https://github.com/example/tracker/pull/12: state changed from open to merged",
    "https://github.com/example/tracker/pull/12: labels added released",
    "https://github.com/example/tracker/pull/12: new comment https://github.com/example/tracker/issues/7#issuecomment-3",
  ]);
  assert.ok(requests.every((path) => path === "/graphql"));
});

test("pull request head and raw check and status sets wake without success policy", async (t) => {
  const head = "a".repeat(40);
  const run = (id, status = "in_progress", conclusion = null) => ({
    id,
    name: "Test",
    status,
    conclusion,
  });
  for (const change of [
    (item) => (item.head = "b".repeat(40)),
    (item) => item.runs.pop(),
    (item) => (item.runs[0] = run(2, "completed", "failure")),
    (item) => (item.statuses = []),
    (item) => (item.statuses[0].state = "success"),
  ]) {
    const output = capture();
    const { root } = watching(t, "example/tracker#12");
    const item = {
      pull: true,
      head,
      runs: [run(2), run(1)],
      statuses: [{ id: 3, context: "deploy", state: "pending" }],
    };
    let pauses = 0;
    let elapsed = 0;
    assert.equal(
      await main(waitArgs(root), {
        ...output.streams,
        connect: tracker({ "example/tracker#12": item }).connect,
        now: () => elapsed,
        pause: async (ms) => {
          elapsed += ms;
          pauses++;
          if (pauses === 1) item.runs.reverse();
          if (pauses === 2) change(item);
        },
      }),
      0,
      output.stderr,
    );
    assert.equal(pauses, 2);
    assert.match(output.stdout, /: (?:head|checks) changed from/);
  }
});

test("only the changed item is reported among several rows and plans", async (t) => {
  const output = capture();
  const { root } = workbench(t, {
    plans: {
      review: planText({ rows: [row("one", "example/tracker#7")] }),
      audit: planText({
        rows: [row("two", `[other#3](${issue(3, "example/other")})`)],
      }),
    },
  });
  const items = {
    "example/tracker#7": { comments: [] },
    "example/other#3": { comments: [] },
  };
  const code = await main(waitArgs(root), {
    ...output.streams,
    connect: tracker(items).connect,
    pause: async () => (items["example/other#3"].labels = ["state:reporter"]),
  });
  assert.equal(code, 0, output.stderr);
  assert.equal(
    output.stdout,
    `${issue(3, "example/other")}: labels added state:reporter\n`,
  );
});

test("the owning session can edit each record while the same wait stays armed", async (t) => {
  const bench = workbench(t);
  bench.write("review/brief-01.md", brief("report-01.md"));
  const output = capture();
  const steps = [
    () => ownerWrite(bench, "inbox.md", `${emptyInbox}\n### My note\n`),
    () => ownerWrite(bench, "index.md", `${indexText(["review"])}\nMy note.\n`),
    () => ownerWrite(bench, "review/plan.md", planText({ done: ["Edited."] })),
    () => ownerWrite(bench, "review/brief-01.md", brief("report-02.md")),
    () => {
      ownerWrite(bench, "inbox.md", `${emptyInbox}\n### My last note\n`);
      // The old report was dropped and the replacement remains actionable.
      bench.write("review/report-01.md", "status: done\n");
      bench.write("review/report-02.md", "status: done\n");
    },
  ];
  let step = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      waitToken,
      pause: async () => steps[step++](),
    }),
    0,
    output.stderr,
  );
  assert.equal(step, steps.length);
  assert.equal(output.stdout, "finished: read review/report-02.md\n");
});

test("a prepared token attributes a write before the background wait starts", async (t) => {
  const bench = workbench(t);
  const status = capture();
  assert.equal(
    await main(statusArgs(bench.root), {
      ...status.streams,
      connect: unreachable,
    }),
    0,
    status.stderr,
  );

  const token = execFileSync(
    process.execPath,
    [script, "wait-token", bench.root],
    {
      encoding: "utf8",
    },
  ).trim();
  execFileSync(process.execPath, [script, "write", bench.root, "inbox.md"], {
    env: { ...process.env, WORKBENCH_WAIT_TOKEN: token },
    input: `${emptyInbox}\n### My note\n`,
  });

  const output = capture();
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      waitToken: token,
      pause: async () => bench.write("incoming/answer.md", "An answer.\n"),
    }),
    0,
    output.stderr,
  );
  assert.equal(output.stdout, "incoming/: file answer.md created\n");
  assert.deepEqual(
    readdirSync(bench.path(".git")).filter((name) =>
      name.startsWith("workbench-wait-"),
    ),
    [],
  );
});

test("an intervening other writer on the same record wakes amid own edits", async (t) => {
  const bench = workbench(t);
  const output = capture();
  let pauses = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      waitToken,
      pause: async () => {
        pauses++;
        if (pauses === 2)
          bench.write("inbox.md", `${emptyInbox}\n### Another writer\n`);
        ownerWrite(bench, "inbox.md", `${emptyInbox}\n### My note ${pauses}\n`);
        ownerWrite(
          bench,
          "inbox.md",
          `${emptyInbox}\n### My next note ${pauses}\n`,
        );
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(pauses, 2);
  assert.equal(output.stdout, "inbox.md: changed\n");
});

test("restoring a record wakes the wait only when the intervening edit was from another writer", async (t) => {
  const cases = [
    {
      name: "all edits belong to the owning session",
      edit: (bench, intermediate) =>
        ownerWrite(bench, "inbox.md", intermediate),
      wakes: false,
    },
    {
      name: "another writer makes the intermediate edit",
      edit: (bench, intermediate) => bench.write("inbox.md", intermediate),
      wakes: true,
    },
    {
      name: "another writer restores the original contents",
      edit: (bench, intermediate, original) => {
        ownerWrite(bench, "inbox.md", intermediate);
        bench.write("inbox.md", original);
      },
      wakes: true,
    },
  ];
  for (const { name, edit, wakes } of cases) {
    await t.test(name, async (t) => {
      const bench = workbench(t);
      const output = capture();
      const original = readFileSync(bench.path("inbox.md"), "utf8");
      const intermediate = `${original}\n### Intervening edit\n`;
      let pauses = 0;
      assert.equal(
        await main(waitArgs(bench.root), {
          ...output.streams,
          connect: unreachable,
          waitToken,
          pause: async () => {
            pauses++;
            if (pauses === 1) {
              edit(bench, intermediate, original);
              ownerWrite(bench, "inbox.md", original);
            } else {
              bench.write("incoming/answer.md", "An answer.\n");
            }
          },
        }),
        0,
        output.stderr,
      );
      assert.equal(pauses, wakes ? 1 : 2);
      assert.equal(
        output.stdout,
        wakes ? "inbox.md: changed\n" : "incoming/: file answer.md created\n",
      );
    });
  }
});

test("record edits and incoming messages wake the wait; ended rows are not watched", async (t) => {
  const output = capture();
  for (const { name, change, line } of [
    {
      name: "plan",
      change: (bench) =>
        bench.write("review/plan.md", planText({ done: ["Edited."] })),
      line: "review/plan.md: changed",
    },
    {
      name: "inbox",
      change: (bench) =>
        bench.write("inbox.md", `${emptyInbox}\n### An answer\n`),
      line: "inbox.md: changed",
    },
    {
      name: "index",
      change: (bench) =>
        bench.write(
          "index.md",
          indexText(["review"]).replace("thread-a", "thread-b"),
        ),
      line: "index.md: changed",
    },
    {
      name: "brief",
      change: (bench) =>
        bench.write("review/brief-01.md", brief("report-01.md")),
      line: "review/brief-01.md: created",
    },
    {
      name: "incoming created with its directory",
      change: (bench) =>
        bench.write("incoming/20261103T100000Z-alice.md", "A message.\n"),
      line: "incoming/: file 20261103T100000Z-alice.md created",
    },
  ]) {
    output.stdout = "";
    const bench = workbench(t, {
      plans: {
        review: planText({
          rows: [row("ended", "example/tracker#7", "closed 2026-11-01")],
        }),
      },
    });
    const code = await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      pause: async () => change(bench),
    });
    assert.equal(code, 0, name + output.stderr);
    assert.equal(output.stdout, `${line}\n`, name);
  }
  const bench = workbench(t);
  const message = "incoming/20261103T100000Z-alice.md";
  bench.write(message, "A message.\n");
  for (const { change, how } of [
    {
      change: () => bench.write(message, "A longer message.\n"),
      how: "changed",
    },
    { change: () => unlinkSync(bench.path(message)), how: "removed" },
  ]) {
    output.stdout = "";
    assert.equal(
      await main(waitArgs(bench.root), {
        ...output.streams,
        connect: unreachable,
        pause: async () => change(),
      }),
      0,
      output.stderr,
    );
    assert.equal(
      output.stdout,
      `incoming/: file 20261103T100000Z-alice.md ${how}\n`,
    );
  }
});

test("status lists only direct Markdown messages under My move", async (t) => {
  const bench = workbench(t);
  const output = capture();
  const status = () =>
    main(statusArgs(bench.root), { ...output.streams, connect: unreachable });
  bench.write("incoming/.gitkeep", "");
  assert.equal(await status(), 0, output.stderr);
  assert.match(output.stdout, /My move\n- none\n/);

  bench.write("incoming/notes.txt", "Notes");
  bench.write("incoming/archive/old.md", "Archived");
  bench.write("incoming/alice.md", "Hi");
  output.stdout = "";
  assert.equal(await status(), 0, output.stderr);
  assert.match(
    output.stdout,
    /My move\n- incoming\/alice\.md message · —\nOwner's move/,
  );
});

test("wait stays armed through inbox noise and reports a simultaneous Markdown arrival", async (t) => {
  const bench = workbench(t);
  const output = capture();
  const changes = [
    () => {
      bench.write("incoming/.gitkeep", "");
      bench.write("incoming/notes.txt", "Notes");
      bench.write("incoming/archive/old.md", "Archived");
      symlinkSync(bench.path("review/log.md"), bench.path("incoming/link.md"));
    },
    () => {
      bench.write("incoming/.gitkeep", "Edited");
      bench.write("incoming/notes.txt", "Edited");
    },
    () => {
      unlinkSync(bench.path("incoming/.gitkeep"));
      unlinkSync(bench.path("incoming/notes.txt"));
    },
    () => bench.write("incoming/.gitkeep", ""),
    () => {
      bench.write("incoming/.gitkeep", "Edited again");
      bench.write("incoming/alice.md", "Hi");
    },
  ];
  let pauses = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      pause: async () => changes[pauses++](),
    }),
    0,
    output.stderr,
  );
  assert.equal(output.stdout, "incoming/: file alice.md created\n");
  assert.equal(pauses, changes.length);
});

test("wait compares a saved unfiltered observation with a new Markdown message before arming", async (t) => {
  const bench = workbench(t);
  const output = capture();
  const deps = { ...output.streams, connect: unreachable };
  bench.write("incoming/.gitkeep", "");
  assert.equal(await main(statusArgs(bench.root), deps), 0, output.stderr);
  const saved = observation(bench);
  // Older status versions included the SHA-256 digest of the empty placeholder.
  saved.facts["dir:incoming"][".gitkeep"] =
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  bench.write(".git/workbench-observation.json", JSON.stringify(saved));
  bench.write("incoming/alice.md", "Hi");
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root), { ...deps, pause: unreachable }),
    0,
    output.stderr,
  );
  assert.equal(output.stdout, "incoming/: file alice.md created\n");
});

const brief = (report) =>
  `# Review launch\n\nLaunch report: \`${report}\`\n\n## Context\n\nCheck the guide.\n\nstatus: done\n`;

test("archiving preserves original plan and launch links to dated inbox decisions", async (t) => {
  const bench = workbench(t);
  const open =
    "### Confirm access\r\n\r\nPlan: review/access\r\nSource: owner message, 2026-12-01.\r\n\r\n";
  const planDecision =
    "### Amend the parcel glossary\r\n\r\n2026-12-02 — Approved the wording. Source: owner reply.\r\n\r\n";
  const briefDecision =
    "### Keep the expedited ordering\r\n\r\n2026-12-03 — Keep ascending order. Source: owner reply.\r\n\r\n~~~text\r\n## Open\r\n### Quoted heading\r\n~~~\r\n";
  const firstInbox = `# Inbox\r\n\r\n## Open\r\n\r\n${open}## Answered\r\n\r\n`;
  bench.write("inbox.md", firstInbox + planDecision + briefDecision);
  const records = {
    "review/plan.md": `${planText()}\n[Approval](../inbox.md#amend-the-parcel-glossary)\n`,
    "review/brief-01.md": `${brief("report-01.md")}\n[Ordering](../inbox.md#keep-the-expedited-ordering)\n`,
    "review/report-01.md": "Review finished.\nstatus: done\n",
    "review/log.md":
      "# Log\n\n- 2026-12-03 Launched [the review](brief-01.md).\n",
  };
  for (const [path, body] of Object.entries(records)) bench.write(path, body);
  const root = pathToFileURL(bench.root + "/");
  const read = (path) => readFileSync(new URL(path, root), "utf8");
  const follow = (from, href) => {
    const url = new URL(href, from);
    const tokens = marked.lexer(readFileSync(url, "utf8"));
    const index = tokens.findIndex(
      (token) =>
        token.type === "heading" &&
        token.text.toLowerCase().replaceAll(" ", "-") === url.hash.slice(1),
    );
    assert.notEqual(index, -1, url.href);
    const depth = tokens[index].depth;
    const entry = [];
    for (const token of tokens.slice(index + 1)) {
      if (token.type === "heading" && token.depth <= depth) break;
      entry.push(token);
    }
    return { url, entry };
  };
  const resolveDecisions = () => {
    for (const [path, date] of [
      ["review/plan.md", "2026-12-02 — Approved the wording."],
      ["review/brief-01.md", "2026-12-03 — Keep ascending order."],
    ]) {
      const source = new URL(path, root);
      const originalLink = /\]\((\.\.\/inbox\.md#[^)]+)\)/.exec(read(path))[1];
      const inboxEntry = follow(source, originalLink);
      const target = inboxEntry.entry
        .flatMap((token) => token.tokens ?? [])
        .find((token) => token.type === "link");
      assert.ok(target, inboxEntry.url.href);
      const decision = follow(inboxEntry.url, target.href);
      assert.equal(
        decision.url.pathname,
        new URL("inbox-archive.md", root).pathname,
      );
      assert.ok(
        decision.entry.some((token) => token.raw.includes(date)),
        decision.url.href,
      );
    }
  };
  const output = capture();
  const archive = async () =>
    assert.equal(
      await main(["archive-inbox", bench.root], {
        ...output.streams,
        connect: unreachable,
      }),
      0,
      output.stderr,
    );
  await archive();
  resolveDecisions();
  const initialArchive = read("inbox-archive.md");
  assert.ok(initialArchive.includes(planDecision));
  assert.ok(initialArchive.includes(briefDecision));
  assert.ok(read("inbox.md").startsWith(firstInbox));
  assert.doesNotMatch(read("inbox.md"), /Source: owner reply/);

  bench.write(
    "inbox.md",
    read("inbox.md") + "### Publish guide\r\n\r\n2026-12-04 — Approved.\r\n",
  );
  await archive();
  resolveDecisions();
  const archiveAfter = read("inbox-archive.md");
  const inboxAfter = read("inbox.md");
  assert.ok(inboxAfter.endsWith("#publish-guide)\r\n"));
  assert.ok(archiveAfter.startsWith(initialArchive));
  assert.match(archiveAfter, /2026-12-04 — Approved[.]/);
  await archive();
  assert.equal(read("inbox-archive.md"), archiveAfter);
  assert.equal(read("inbox.md"), inboxAfter);
  resolveDecisions();
  for (const [path, body] of Object.entries(records))
    assert.equal(read(path), body);
});

test("archiving leaves no blank line after an entry followed by another section", async (t) => {
  const bench = workbench(t);
  bench.write(
    "inbox.md",
    emptyInbox + "\n### Publish guide\n\nApproved.\n\n## Notes\n",
  );
  const output = capture();
  assert.equal(
    await main(["archive-inbox", bench.root], {
      ...output.streams,
      connect: unreachable,
    }),
    0,
    output.stderr,
  );
  assert.equal(
    readFileSync(bench.path("inbox-archive.md"), "utf8"),
    "# Inbox archive\n\n### Publish guide\n\nApproved.\n",
  );
});

test("archiving resumes when the archive was written before the inbox", async (t) => {
  const bench = workbench(t);
  const entry =
    "### Publish guide\n\n2026-12-02 — Approved. Source: owner reply.\n";
  const archive = "# Inbox archive\n\n" + entry;
  bench.write("inbox-archive.md", archive);
  bench.write("inbox.md", emptyInbox + "\n" + entry);
  const output = capture();
  assert.equal(
    await main(["archive-inbox", bench.root], {
      ...output.streams,
      connect: unreachable,
    }),
    0,
    output.stderr,
  );
  assert.equal(readFileSync(bench.path("inbox-archive.md"), "utf8"), archive);
  assert.match(
    readFileSync(bench.path("inbox.md"), "utf8"),
    /\]\(inbox-archive\.md#publish-guide\)/,
  );
});

test("successor waits inherit every open launch and preserve handover exceptions", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), other: planText() },
  });
  const inbox = `${emptyInbox}\n### Release access\n\nPlan: review/check\nSource: owner message, 2026-12-02. Awaiting an answer.\n`;
  bench.write("inbox.md", inbox);
  const state = `${planText()}\nGrant: staging access for worker-a and worker-b until 2026-12-02T18:00Z.\nExpedited pause: hold ordinary launches and merges until the urgent fix merges.\n`;
  bench.write("review/plan.md", state);
  bench.write("review/brief-running.md", brief("report-running.md"));
  bench.write("review/brief-partial.md", brief("report-partial.md"));
  bench.write("other/brief-finished.md", brief("report-finished.md"));
  bench.write("review/report-partial.md", "status: done\nStill working.\n");
  bench.write(
    "other/report-finished.md",
    "Owner decision remains.\nstatus: done\n",
  );
  const output = capture();
  const dependencies = { ...output.streams, connect: unreachable };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  bench.write("index.md", indexText(["review", "other"], "successor-session"));
  for (const name of ["review", "other"])
    appendFileSync(
      bench.path(`${name}/log.md`),
      "- Ownership: thread-a to successor-session.\n",
    );
  output.stdout = "";
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /successor-session/);
  assert.match(output.stdout, /report-running\.md.*report pending/);
  assert.match(output.stdout, /report-partial\.md.*report pending/);
  assert.match(output.stdout, /report-finished\.md.*finished; read the report/);

  // Completed before takeover, and still observable on every re-arm without a notice.
  for (let attempt = 0; attempt < 2; attempt++) {
    output.stdout = "";
    assert.equal(
      await main(waitArgs(bench.root), { ...dependencies, pause: unreachable }),
      0,
      output.stderr,
    );
    assert.equal(output.stdout, "finished: read other/report-finished.md\n");
  }
  appendFileSync(
    bench.path("other/log.md"),
    "- Consumed: report-finished.md Successor awaits the owner.\n",
  );
  output.stdout = "";
  let polls = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...dependencies,
      pause: async () => {
        polls++;
        // Neither a marker inside a report nor a trailing blank line is completion.
        bench.write(
          "review/report-running.md",
          polls === 1
            ? "status: done\n\n"
            : "Owner steps remain.\nstatus: done\n",
        );
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(polls, 2);
  assert.equal(output.stdout, "finished: read review/report-running.md\n");
  appendFileSync(
    bench.path("review/log.md"),
    "- Consumed: report-running.md Successor awaits the owner.\n",
  );
  output.stdout = "";
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /report-partial\.md.*report pending/);
  assert.doesNotMatch(output.stdout, /report-running\.md|report-finished\.md/);
  assert.equal(readFileSync(bench.path("inbox.md"), "utf8"), inbox);
  assert.equal(readFileSync(bench.path("review/plan.md"), "utf8"), state);
  assert.deepEqual(readdirSync(bench.path("review")).sort(), [
    "brief-partial.md",
    "brief-running.md",
    "log.md",
    "plan.md",
    "report-partial.md",
    "report-running.md",
  ]);
});

test("launch reports wake only at their exact final line until the plan's log holds their receipt", async (t) => {
  for (const ending of ["status: done", "status: done\n", "status: done\r\n"]) {
    const bench = workbench(t);
    bench.write("review/brief-01.md", brief("report-01.md"));
    const report = bench.path("review/report-01.md");
    const output = capture();
    let pauses = 0;
    assert.equal(
      await main(waitArgs(bench.root), {
        ...output.streams,
        connect: unreachable,
        pause: async () => {
          pauses++;
          if (pauses === 1) writeFileSync(report, "progress\n");
          if (pauses === 2)
            writeFileSync(report, "status: done\nlater content\n");
          if (pauses === 3) unlinkSync(report);
          if (pauses === 4) writeFileSync(report, "status: done\n\n");
          if (pauses === 5)
            writeFileSync(report, `Owner steps remain.\n${ending}`);
        },
      }),
      0,
      output.stderr,
    );
    assert.equal(pauses, 5);
    assert.equal(output.stdout, "finished: read review/report-01.md\n");
    // A finished report wakes at once until the log holds its receipt.
    output.stdout = "";
    assert.equal(
      await main(waitArgs(bench.root), {
        ...output.streams,
        connect: unreachable,
        pause: unreachable,
      }),
      0,
    );
    assert.equal(output.stdout, "finished: read review/report-01.md\n");
    const log = bench.path("review/log.md");
    appendFileSync(log, "- Consumed: report-01.md\n");
    output.stdout = "";
    let elapsed = 0;
    assert.equal(
      await main(waitArgs(bench.root, "1", "3"), {
        ...output.streams,
        connect: unreachable,
        now: () => elapsed,
        pause: async (ms) => {
          assert.equal(ms, 1000);
          elapsed += ms;
          appendFileSync(log, `- History at ${elapsed}\n`);
        },
      }),
      0,
      output.stderr,
    );
    assert.equal(elapsed, 3000);
    assert.equal(
      output.stdout,
      "no item changed within the maximum duration of 3 seconds; arm the wait again\n",
    );
  }
});

test("the append command stamps a log entry at write time and quotes historical evidence", async (t) => {
  const bench = workbench(t);
  const output = capture();
  const log = bench.path("review/log.md");
  bench.write("review/log.md", "# Log\n\n- Prior entry");
  let time = Date.parse("2026-12-06T21:24:59Z");
  assert.equal(
    await main(["append-log", bench.root, "review"], {
      ...output.streams,
      now: () => time,
      input: async () => {
        time += 1000;
        return "Recorded the check.\n1999-01-01T00:00Z Historical evidence.\n";
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(
    readFileSync(log, "utf8"),
    "# Log\n\n- Prior entry\n- 2026-12-06T21:25Z Recorded the check.\n  > 1999-01-01T00:00Z Historical evidence.\n",
  );
});

test("the append command rejects a supplied event timestamp on log entries and receipts", async (t) => {
  const bench = workbench(t);
  for (const payload of [
    "1999-01-01T00:00Z Recorded the check.",
    "- 1999-01-01T00:00Z Consumed: report-01.md Row ready.",
  ]) {
    const output = capture();
    assert.equal(
      await main(["append-log", bench.root, "review"], {
        ...output.streams,
        input: async () => payload,
        now: () => Date.parse("2026-12-06T21:25Z"),
      }),
      1,
    );
    assert.match(output.stderr, /event content without a timestamp/);
    assert.equal(readFileSync(bench.path("review/log.md"), "utf8"), "# Log\n");
  }
});

test("a stamped receipt reloads during wait while a different finished report still wakes it", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), other: planText() },
  });
  bench.write("review/brief-01.md", brief("report-01.md"));
  bench.write("review/brief-02.md", brief("report-02.md"));
  const output = capture();
  const dependencies = { ...output.streams, connect: unreachable };
  assert.equal(
    await main(waitArgs(bench.root), {
      ...dependencies,
      pause: async () => {
        assert.equal(
          await main(["append-log", bench.root, "review"], {
            ...output.streams,
            now: () => Date.parse("2026-12-06T21:26:27Z"),
            input: async () =>
              [
                "Consumed: `./report-01.md` Row ready for review.",
                "- 1999-01-01T00:00Z Consumed: ./report-02.md",
              ].join("\n"),
          }),
          0,
          output.stderr,
        );
        bench.write("review/report-01.md", "status: done\n");
        bench.write("review/report-02.md", "status: done\n");
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(output.stdout, "finished: read review/report-02.md\n");
  assert.equal(
    readFileSync(bench.path("review/log.md"), "utf8"),
    "# Log\n\n- 2026-12-06T21:26Z Consumed: `./report-01.md` Row ready for review.\n  > - 1999-01-01T00:00Z Consumed: ./report-02.md\n",
  );
  appendFileSync(
    bench.path("other/log.md"),
    "Consumed: ../review/report-02.md\n",
  );
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root), { ...dependencies, pause: unreachable }),
    0,
    output.stderr,
  );
  assert.equal(output.stdout, "finished: read review/report-02.md\n");
});

test("explicit receipts accept optional log prefixes and delimited report paths", async (t) => {
  for (const { report, receipt } of [
    { report: "report.md", receipt: "Consumed: report.md" },
    { report: "report.md", receipt: "- Consumed: report.md Row ready." },
    { report: "report.md", receipt: "2026-11-27T03:00Z Consumed: ./report.md" },
    {
      report: "report.md",
      receipt: "* 2026-11-27T03:00Z Consumed: report.md Row ready.",
    },
    { report: "report.md", receipt: "1. Consumed: report.md" },
    {
      report: "report with spaces.md",
      receipt: "Consumed: `report with spaces.md` Row ready.",
    },
    {
      report: "report with spaces.md",
      receipt: "Consumed: [the report](report with spaces.md) Row ready.",
    },
  ]) {
    await t.test(receipt, async (t) => {
      const bench = workbench(t);
      bench.write("review/brief.md", brief(report));
      bench.write("review/log.md", `# Log\n\n${receipt}\n`);
      const output = capture();
      assert.equal(
        await main(statusArgs(bench.root), {
          ...output.streams,
          connect: unreachable,
        }),
        0,
        output.stderr,
      );
      assert.doesNotMatch(
        output.stdout,
        /report pending|finished; read the report/,
      );
    });
  }
});

test("ordinary mentions and receipts for other paths do not consume a launch", async (t) => {
  const bench = workbench(t);
  bench.write("review/brief.md", brief("report-01.md"));
  bench.write("review/report-01.md", "status: done\n");
  for (const line of [
    "- Consumed report-01.md.",
    "- report-01.md consumed.",
    "- Note. Consumed: report-01.md",
    "- 2026-11-27T03:00Z Launched brief.md, pending report-01.md.",
    "Consumed: elsewhere/report-01.md",
    "Consumed: report-01.md.bak",
    "- Consumed: grill-report-01.md",
  ]) {
    bench.write("review/log.md", `# Log\n\n${line}\n`);
    const output = capture();
    assert.equal(
      await main(waitArgs(bench.root), {
        ...output.streams,
        connect: unreachable,
        pause: unreachable,
      }),
      0,
      output.stderr,
    );
    assert.match(output.stdout, /finished: read review\/report-01\.md\n/, line);
  }
});

test("a bare receipt path ends at the first whitespace", async (t) => {
  const bench = workbench(t);
  bench.write("review/brief.md", brief("report.md"));
  bench.write("review/brief-spaces.md", brief("report.md with spaces"));
  bench.write(
    "review/log.md",
    "# Log\n\nConsumed: report.md with spaces Row ready.\n",
  );
  const output = capture();
  assert.equal(
    await main(statusArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
    }),
    0,
    output.stderr,
  );
  assert.doesNotMatch(output.stdout, /review\/report\.md report pending/);
  assert.match(output.stdout, /review\/report\.md with spaces report pending/);
});

test("receipts match resolved report paths within their own plan log", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), other: planText() },
  });
  bench.write("review/brief-a.md", brief("a/report.md"));
  bench.write("review/brief-b.md", brief("b/report.md"));
  bench.write("other/brief.md", brief("report.md"));
  bench.write(
    "review/log.md",
    "# Log\n\nConsumed: ./a/../a/report.md Row ready.\n",
  );
  bench.write("other/log.md", "# Log\n\nConsumed: ../review/b/report.md\n");
  const output = capture();
  assert.equal(
    await main(statusArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
    }),
    0,
    output.stderr,
  );
  assert.doesNotMatch(output.stdout, /review\/a\/report\.md/);
  assert.match(output.stdout, /review\/b\/report\.md report pending/);
  assert.match(output.stdout, /other\/report\.md report pending/);
});

test("reloading records drops an ended row's watch and keeps other baselines", async (t) => {
  const bench = workbench(t, {
    plans: {
      review: planText({
        rows: [row("a", "example/tracker#7"), row("b", "example/tracker#8")],
      }),
    },
  });
  const items = {
    "example/tracker#7": { comments: [] },
    "example/tracker#8": { comments: [] },
    "example/tracker#9": { comments: [] },
  };
  const { connect } = tracker(items);
  const output = capture();
  let pauses = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect,
      pause: async () => {
        pauses++;
        if (pauses !== 1) return;
        bench.write(
          "review/plan.md",
          planText({
            rows: [
              row("a", "example/tracker#7"),
              row("b", "example/tracker#8", "closed"),
              row("c", "example/tracker#9"),
            ],
          }),
        );
        items["example/tracker#8"].labels = ["state:owner"];
      },
    }),
    0,
    output.stderr,
  );
  // The ended row's change is not reported; the added row starts its baseline.
  assert.equal(output.stdout, "review/plan.md: changed\n");
  output.stdout = "";
  pauses = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect,
      pause: async () => {
        pauses++;
        if (pauses !== 1) return;
        items["example/tracker#7"].comments.push(comment(2));
        items["example/tracker#8"].comments.push(comment(3));
        items["example/tracker#9"].labels = ["state:ready"];
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(
    output.stdout,
    `${issue(7)}: new comment https://github.com/example/tracker/issues/7#issuecomment-2\n${issue(9)}: labels added state:ready\n`,
  );
});

test("reloading records watches new launches without restarting the deadline", async (t) => {
  const output = capture();
  const bench = watching(t, "example/tracker#7");
  const { connect } = tracker({ "example/tracker#7": { comments: [] } });
  let pauses = 0;
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect,
      waitToken,
      pause: async () => {
        pauses++;
        if (pauses === 1)
          ownerWrite(bench, "review/brief-02.md", brief("report-02.md"));
        if (pauses === 2) bench.write("review/report-02.md", "status: done\n");
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(pauses, 2);
  assert.equal(output.stdout, "finished: read review/report-02.md\n");
  // An added launch that already finished wakes at once.
  output.stdout = "";
  bench.write("review/brief-03.md", brief("report-03.md"));
  bench.write("review/report-03.md", "status: done\n");
  bench.write("review/log.md", "# Log\n\n- Consumed: report-02.md\n");
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect,
      pause: unreachable,
    }),
    0,
  );
  assert.equal(
    output.stdout,
    "review/brief-03.md: created\nfinished: read review/report-03.md\n",
  );
  // Reloads keep the overall deadline.
  bench.write(
    "review/log.md",
    "# Log\n\n- Consumed: report-02.md\n- Consumed: report-03.md\n",
  );
  await main(
    ["status", bench.root, "--stale-after", "60", "--stages", installedStages],
    { connect },
  );
  let elapsed = 0;
  pauses = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "1", "3"), {
      ...output.streams,
      connect,
      waitToken,
      now: () => elapsed,
      pause: async (ms) => {
        elapsed += ms;
        pauses++;
        ownerWrite(
          bench,
          `review/brief-1${pauses}.md`,
          brief(`report-1${pauses}.md`),
        );
      },
    }),
    0,
    output.stderr,
  );
  assert.equal(pauses, 3);
  assert.match(output.stdout, /maximum duration of 3 seconds/);
});

test("an own plan edit adds a tracker watch without moving the saved full poll", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {}, "example/tracker#8": {} };
  const { connect, requests } = tracker(items);
  const output = capture();
  let now = 0;
  const pauses = [];
  assert.equal(
    await main(waitArgs(bench.root, "10", "20"), {
      ...output.streams,
      connect,
      waitToken,
      now: () => now,
      pause: async (ms) => {
        pauses.push(ms);
        if (pauses.length === 1) {
          now = 2000;
          ownerWrite(
            bench,
            "review/plan.md",
            planText({
              rows: [row("check", "example/tracker#7 example/tracker#8")],
            }),
          );
        } else {
          assert.equal(
            requests.length,
            2,
            "initial full poll and a new-item read",
          );
          assert.equal(observation(bench).trackerPollAt, 0);
          now += ms;
          items["example/tracker#8"].labels = ["state:owner"];
        }
      },
    }),
    0,
    output.stderr,
  );
  assert.deepEqual(pauses, [10000, 8000]);
  assert.match(output.stdout, /issues\/8: labels added state:owner/);
  assert.doesNotMatch(output.stdout, /plan\.md/);
});

test("a non-rate-limit tracker error still fails the wait after an own edit", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": {} };
  const output = capture();
  let now = 0;
  assert.equal(
    await main(waitArgs(bench.root, "1", "5"), {
      ...output.streams,
      connect: tracker(items).connect,
      waitToken,
      now: () => now,
      pause: async (ms) => {
        now += ms;
        ownerWrite(bench, "inbox.md", `${emptyInbox}\n### My note\n`);
        items.fail = true;
      },
    }),
    1,
  );
  assert.match(output.stderr, /502: Server Error/);
  assert.equal(output.stdout, "");
});

test("invalid records fail the wait by name and show as unavailable in status", async (t) => {
  for (const { name, change, pattern } of [
    {
      name: "no index",
      change: (bench) => unlinkSync(bench.path("index.md")),
      pattern: /index\.md: missing/,
    },
    {
      name: "no Active section",
      change: (bench) => bench.write("index.md", "# Workbench\n"),
      pattern: /index\.md: no Active section/,
    },
    {
      name: "no plan",
      change: (bench) => unlinkSync(bench.path("review/plan.md")),
      pattern: /review\/plan\.md: missing/,
    },
    {
      name: "no Tickets table",
      change: (bench) =>
        bench.write("review/plan.md", "**Done means:**\n\n1. Done.\n"),
      pattern: /review\/plan\.md: no Tickets table/,
    },
    {
      name: "no numbered Done means",
      change: (bench) =>
        bench.write(
          "review/plan.md",
          planText().replace(/\*\*Done means:\*\*\n\n1\./, "**Done means:** a"),
        ),
      pattern: /review\/plan\.md: no numbered Done means/,
    },
    {
      name: "no Open inbox section",
      change: (bench) => bench.write("inbox.md", "# Inbox\n"),
      pattern: /inbox\.md: no Open section/,
    },
  ]) {
    const bench = workbench(t);
    change(bench);
    const output = capture();
    assert.equal(
      await main(waitArgs(bench.root), {
        ...output.streams,
        connect: unreachable,
        pause: unreachable,
      }),
      1,
      name,
    );
    assert.match(output.stderr, /^workbench\.mjs: /, name);
    assert.match(output.stderr, pattern, name);
    assert.equal(output.stdout, "", name);
    assert.equal(
      await main(
        [
          "status",
          bench.root,
          "--stale-after",
          "60",
          "--stages",
          installedStages,
        ],
        {
          ...output.streams,
          connect: unreachable,
        },
      ),
      0,
      name,
    );
    assert.match(output.stdout, /^Orchestrator: /, name);
    assert.match(
      output.stdout,
      new RegExp(`- unavailable: ${pattern.source.replace(": ", " \\(")}`),
      name,
    );
  }
  // A record broken while waiting is an error, never stale coverage.
  const bench = workbench(t);
  const output = capture();
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      pause: async () => bench.write("index.md", "# broken\n"),
    }),
    1,
  );
  assert.match(output.stderr, /index\.md: no Active section/);
  assert.equal(output.stdout, "");
});

// A bare upstream, the orchestrator's workbench clone and a sender's clone.
function workbenches(t) {
  const root = mkdtempSync(join(tmpdir(), "orchestrate-workbench-git-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const upstream = join(root, "upstream.git");
  const bench = join(root, "workbench");
  const sender = join(root, "sender");
  git(root, "init", "--quiet", "--bare", "--initial-branch=main", upstream);
  git(root, "clone", "--quiet", upstream, bench);
  workbench(t, { root: bench });
  git(bench, "add", "--all");
  git(bench, "commit", "--quiet", "--message", "Seed the workbench");
  git(bench, "push", "--quiet", "--set-upstream", "origin", "main");
  git(root, "clone", "--quiet", upstream, sender);
  return { upstream, workbench: bench, sender };
}

// Commits a sender's file and pushes it, returning the commit.
function push(sender, path, text) {
  mkdirSync(join(sender, path, ".."), { recursive: true });
  writeFileSync(join(sender, path), text);
  git(sender, "add", path);
  git(sender, "commit", "--quiet", "--message", `Write ${path}`);
  git(sender, "push", "--quiet", "origin", "main");
  return git(sender, "rev-parse", "HEAD");
}

test("an upstream commit touching a watched record wakes amid own edits, and other commits do not", async (t) => {
  for (const path of [
    "incoming/20261103T100000Z-bob.md",
    "review/log.md",
    "inbox.md",
  ]) {
    const output = capture();
    const { workbench, sender } = workbenches(t);
    let pauses = 0;
    let elapsed = 0;
    let message;
    const code = await main(waitArgs(workbench), {
      ...output.streams,
      connect: unreachable,
      waitToken,
      now: () => elapsed,
      pause: async (ms) => {
        elapsed += ms;
        pauses += 1;
        ownerWrite(
          { root: workbench },
          "inbox.md",
          `${emptyInbox}\n### Mine ${pauses}\n`,
        );
        if (pauses === 1) push(sender, "wishes.md", "- A wish.\n");
        if (pauses === 2) message = push(sender, path, "Hi.\n");
      },
    });
    assert.equal(code, 0, output.stderr);
    assert.equal(pauses, 2);
    assert.equal(output.stdout, `upstream commit ${message} not yet pulled\n`);
    // The wait fetches but never merges into the workbench checkout.
    assert.notEqual(
      readFileSync(join(workbench, "review/log.md"), "utf8"),
      "Hi.\n",
    );
    assert.equal(existsSync(join(workbench, "incoming")), false);
  }
});

test("the maximum-duration pass still fetches the upstream between intervals", async (t) => {
  const output = capture();
  const { workbench, sender } = workbenches(t);
  const pauses = [];
  let elapsed = 0;
  let message;
  const code = await main(waitArgs(workbench, "10", "15"), {
    ...output.streams,
    connect: unreachable,
    now: () => elapsed,
    pause: async (ms) => {
      elapsed += ms;
      pauses.push(ms);
      if (pauses.length === 2) message = push(sender, "review/log.md", "Hi.\n");
    },
  });
  assert.equal(code, 0, output.stderr);
  assert.deepEqual(pauses, [10_000, 5_000]);
  assert.equal(output.stdout, `upstream commit ${message} not yet pulled\n`);
});

test("an upstream message fetched but not pulled before arming wakes the wait, and pulling it shows the message", async (t) => {
  const output = capture();
  const { workbench, sender } = workbenches(t);
  const earlier = push(sender, "incoming/20261103T090000Z-bob.md", "Hi.\n");
  git(workbench, "fetch", "--quiet", "origin");
  const code = await main(waitArgs(workbench), {
    ...output.streams,
    connect: unreachable,
    pause: unreachable,
  });
  assert.equal(code, 0, output.stderr);
  assert.equal(output.stdout, `upstream commit ${earlier} not yet pulled\n`);

  output.stdout = "";
  git(workbench, "pull", "--quiet", "--ff-only");
  const pulled = await main(waitArgs(workbench), {
    ...output.streams,
    connect: unreachable,
    pause: unreachable,
  });
  assert.equal(pulled, 0, output.stderr);
  assert.equal(
    output.stdout,
    "incoming/: file 20261103T090000Z-bob.md created\n",
  );
});

test("an upstream commit only below incoming's own files does not wake the wait", async (t) => {
  const output = capture();
  const { workbench, sender } = workbenches(t);
  let pauses = 0;
  const code = await main(waitArgs(workbench, "0.02", "0.3"), {
    ...output.streams,
    connect: unreachable,
    pause: async (milliseconds) => {
      pauses += 1;
      if (pauses === 1)
        push(sender, "incoming/archive/20261103T090000Z-bob.md", "Old.\n");
      await new Promise((resolve) => setTimeout(resolve, milliseconds));
    },
  });
  assert.equal(code, 0, output.stdout + output.stderr);
  assert.match(output.stdout, /^no item changed/);
});

test("a failed upstream fetch while polling is an error", async (t) => {
  const output = capture();
  const { upstream, workbench } = workbenches(t);
  const code = await main(waitArgs(workbench), {
    ...output.streams,
    connect: unreachable,
    pause: async () => rmSync(upstream, { recursive: true, force: true }),
  });
  assert.equal(code, 1);
  assert.match(output.stderr, /^workbench\.mjs: git fetch origin failed/);
  assert.equal(output.stdout, "");
});

test("the maximum duration ends an unchanged wait with exit zero", async (t) => {
  const output = capture();
  const { root } = watching(t, "example/tracker#7");
  const { connect } = tracker({ "example/tracker#7": { comments: [] } });
  const startedAt = Date.now();
  const code = await main(waitArgs(root, "0.02", "0.1"), {
    connect,
    ...output.streams,
  });
  assert.equal(code, 0, output.stderr);
  assert.ok(Date.now() - startedAt >= 100);
  assert.equal(
    output.stdout,
    "no item changed within the maximum duration of 0.1 seconds; arm the wait again\n",
  );
});

test("a platform failure at arming or while polling is an error", async (t) => {
  const output = capture();
  for (const failAt of [1, 2]) {
    output.stderr = "";
    const { root } = watching(t, "example/tracker#7");
    const items = { "example/tracker#7": { comments: [] } };
    if (failAt === 1) items.fail = true;
    const code = await main(waitArgs(root), {
      ...output.streams,
      connect: tracker(items).connect,
      pause: async () => (items.fail = true),
    });
    assert.equal(code, 1, `read ${failAt}`);
    assert.match(output.stderr, /^workbench\.mjs: /, `read ${failAt}`);
  }
  output.stderr = "";
  const { root } = watching(t, "example/missing#1");
  assert.equal(
    await main(waitArgs(root), {
      connect: tracker({}).connect,
      ...output.streams,
    }),
    1,
  );
  assert.match(output.stderr, /^workbench\.mjs: /);
  assert.equal(output.stdout, "");
});

test("the installed script runs with plain node and reports each exit", (t) => {
  const bench = workbench(t);
  const { root } = bench;
  writeExecution(bench, executionPolicy());
  const run = (...args) =>
    spawnSync(process.execPath, [script, ...args], {
      cwd: root,
      encoding: "utf8",
      input: "Check the guide.\n",
      timeout: 30_000,
    });
  const usage = run();
  assert.equal(usage.status, 1);
  assert.match(usage.stderr, /^usage: workbench\.mjs/);
  const stages = fileURLToPath(
    new URL("../.repo-standards/rules/factory-workflow.md", import.meta.url),
  );
  const generated = run(
    "brief",
    "Review",
    "example/tracker",
    "--plan",
    "review",
    "--row",
    "check",
    "--model",
    "m@high",
    "--reason",
    "A reason.",
    "--stages",
    stages,
    "--invocation",
    "slash",
  );
  assert.equal(generated.status, 0, generated.stderr);
  assert.match(generated.stdout, /^\/review example\/tracker\n/);
  assert.match(generated.stdout, /\n## Context\n\nCheck the guide\.\n/);
  const status = run(
    "status",
    ".",
    "--stale-after",
    "86400",
    "--stages",
    stages,
  );
  assert.equal(status.status, 0, status.stderr);
  assert.match(status.stdout, /^Orchestrator: thread-a\n/);
  const timeout = run(
    "wait",
    ".",
    "--interval",
    "0.05",
    "--max-duration",
    "0.2",
  );
  assert.equal(timeout.status, 0, timeout.stderr);
  assert.match(timeout.stdout, /^no item changed within the maximum duration/);
});

test("status groups every item by who moves next, with its link and plan/row", async (t) => {
  const done = [
    `The guide is reviewed. met [#10](${issue(10)})`,
    "The glossary is audited.",
    "The owner confirms the example. met <https://example.com/answer>",
  ];
  const bench = workbench(t, {
    plans: {
      review: planText({
        done,
        rows: [
          row("intake", `[#1](${issue(1)})`),
          row("grill", "example/tracker#2"),
          row("owner", issue(3)),
          row("pickup", issue(4)),
          row("delivery", `${issue(5)}, ${issue(6).replace("issues", "pull")}`),
          row("reporter", issue(8)),
          row("carried", issue(9)),
          row("finished", `${issue(10)} and ${issue(1)}#issuecomment-1`),
          row("ended", issue(11), "closed by PR 12"),
          row("unlabeled", issue(13)),
          row("broken", issue(14)),
          row("local", "[01](../issues/01.md)"),
        ],
      }),
      audit: planText({ done: ["Audited."] }),
    },
  });
  bench.write(
    "inbox.md",
    "# Inbox\n\n## Open\n\n### Approve staging access?\n\nPlan: review/pickup\nRecommendation: approve.\n\n### Pick a _caption_\n\n## Answered\n\n### Old question\n",
  );
  bench.write("incoming/20261120T100000Z-alice.md", "A message.\n");
  for (const name of ["a", "b", "c"])
    bench.write(`review/brief-${name}.md`, brief(`report-${name}.md`));
  bench.write("review/report-a.md", "Done.\nstatus: done\n");
  bench.write("review/report-b.md", "Working.\n");
  bench.write("review/report-c.md", "status: done\n");
  bench.write("review/log.md", "# Log\n\n- Consumed: report-c.md\n");
  const items = {
    "example/tracker#1": { labels: ["state:triage"] },
    "example/tracker#2": { labels: ["state:grill"] },
    "example/tracker#3": { labels: ["state:owner"] },
    "example/tracker#4": {
      ...grantFixture("person grant"),
      updatedAt: "2026-11-01T00:00:00Z",
    },
    "example/tracker#5": {
      labels: ["state:ready"],
      linked: [pull(15, "OPEN")],
    },
    "example/tracker#6": { pull: true },
    "example/tracker#8": { labels: ["state:reporter"] },
    "example/tracker#9": { labels: ["state:carried"] },
    "example/tracker#10": { state: "closed" },
    "example/tracker#13": {},
  };
  const output = capture();
  assert.equal(
    await main(
      [
        "status",
        bench.root,
        "--stale-after",
        "172800",
        "--stages",
        installedStages,
      ],
      {
        ...output.streams,
        connect: tracker(items).connect,
        now: () => Date.parse("2026-11-20T00:00:00Z"),
      },
    ),
    0,
    output.stderr,
  );
  assert.equal(
    output.stdout,
    `Orchestrator: thread-a
review/plan.md · Done means ●○●
audit/plan.md · Done means ○

My move
- ${issue(1)} state:triage · review/intake, review/finished
- ${issue(2)} start or resume its Grill session with ${stageRows().find(({ stage }) => stage === "Grill").skill} · review/grill
- ${issue(13)} no state the rules place · review/unlabeled
- unavailable: ${issue(14)} (GitHub's GraphQL API answered: Could not resolve to an issue or pull request with the number of 14.) · review/broken
- review/report-a.md finished; read the report · review/brief-a.md
- incoming/20261120T100000Z-alice.md message · —
Owner's move
- ${issue(3)} state:owner · review/owner
- inbox.md#approve-staging-access Approve staging access? · review/pickup
- inbox.md#pick-a-caption Pick a _caption_ · —
Running
- review/report-b.md report pending · review/brief-b.md
Waiting quietly: 1 state:ready (pickup), 2 open pull request (delivery), 2 state:reporter or state:carried (third party)
Stale (unchanged for over 172800 seconds)
- ${issue(4)} unchanged since 2026-11-01T00:00:00Z · review/pickup
`,
  );
  // Once every linked issue on a row closes, the row is the orchestrator's.
  items["example/tracker#1"].state = "closed";
  output.stdout = "";
  await main(
    [
      "status",
      bench.root,
      "--stale-after",
      "172800",
      "--stages",
      installedStages,
    ],
    {
      ...output.streams,
      connect: tracker(items).connect,
      now: () => Date.parse("2026-11-20T00:00:00Z"),
    },
  );
  for (const code of ["intake", "finished"])
    assert.match(
      output.stdout,
      new RegExp(
        `^- review/plan\\.md every linked issue closed · review/${code}$`,
        "m",
      ),
    );
  assert.doesNotMatch(output.stdout, /state:triage/);
});

test("status reads no tracker for local rows and names a missing orchestrator", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText({ rows: [row("local", "[01](01.md)")] }) },
  });
  bench.write(
    "index.md",
    indexText(["review"]).replace(/^Orchestrator:.*\n/m, ""),
  );
  const output = capture();
  assert.equal(
    await main(
      [
        "status",
        bench.root,
        "--stale-after",
        "60",
        "--stages",
        installedStages,
      ],
      {
        ...output.streams,
        connect: unreachable,
      },
    ),
    0,
    output.stderr,
  );
  assert.equal(
    output.stdout,
    `Orchestrator: unavailable: index.md (no Orchestrator: line)
review/plan.md · Done means ○

My move
- none
Owner's move
- none
Running
- none
Waiting quietly: 0 state:ready (pickup), 0 open pull request (delivery), 0 state:reporter or state:carried (third party)
Stale (unchanged for over 60 seconds)
- none
`,
  );
});

test("status saves its observation, so the wait wakes at once for a change before arming", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const items = { "example/tracker#7": { labels: ["state:ready"] } };
  const output = capture();
  const status = () =>
    main(
      [
        "status",
        bench.root,
        "--stale-after",
        "60",
        "--stages",
        installedStages,
      ],
      {
        ...output.streams,
        connect: tracker(items).connect,
      },
    );
  assert.equal(await status(), 0, output.stderr);
  assert.ok(existsSync(join(bench.root, ".git/workbench-observation.json")));
  assert.doesNotMatch(
    git(bench.root, "status", "--porcelain", "--untracked-files=all"),
    /observation/,
    "the observation file is never part of the checkout",
  );
  items["example/tracker#7"].labels = ["state:owner"];
  bench.write("incoming/20261120T100000Z-bob.md", "Hi.\n");
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: tracker(items).connect,
      pause: unreachable,
    }),
    0,
    output.stderr,
  );
  assert.deepEqual(output.stdout.trimEnd().split("\n"), [
    "incoming/: file 20261120T100000Z-bob.md created",
    `${issue(7)}: labels added state:owner; removed state:ready`,
  ]);
  // The wait saved what it saw: re-arming stays quiet.
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "0.01", "0.03"), {
      ...output.streams,
      connect: tracker(items).connect,
    }),
    0,
  );
  assert.match(output.stdout, /^no item changed/);
  // Without a saved observation, the wait takes first-read baselines.
  rmSync(join(bench.root, ".git/workbench-observation.json"));
  bench.write("incoming/20261120T110000Z-bob.md", "Again.\n");
  items["example/tracker#7"].labels = [];
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "0.01", "0.03"), {
      ...output.streams,
      connect: tracker(items).connect,
    }),
    0,
  );
  assert.match(output.stdout, /^no item changed/);
});

// Real file-system events wake the wait long before its 60-second poll.
test("file events wake the wait within a bound well below its interval", async (t) => {
  for (const { name, change, line } of [
    {
      name: "finished launch report",
      change: (bench) =>
        bench.write("review/report-01.md", "Done.\nstatus: done\n"),
      line: "finished: read review/report-01.md",
    },
    {
      name: "new incoming message",
      change: (bench) =>
        bench.write("incoming/20261120T100000Z-carol.md", "Hi.\n"),
      line: "incoming/: file 20261120T100000Z-carol.md created",
    },
    {
      name: "record edit",
      change: (bench) =>
        bench.write("review/plan.md", planText({ done: ["Edited."] })),
      line: "review/plan.md: changed",
    },
  ]) {
    const bench = workbench(t);
    bench.write("review/brief-01.md", brief("report-01.md"));
    const output = capture();
    const startedAt = Date.now();
    setTimeout(() => change(bench), 200);
    assert.equal(
      await main(waitArgs(bench.root, "60", "120"), {
        ...output.streams,
        connect: unreachable,
      }),
      0,
      name + output.stderr,
    );
    assert.equal(output.stdout, `${line}\n`, name);
    assert.ok(Date.now() - startedAt < 10_000, name);
  }
});

const installedStages = fileURLToPath(
  new URL("../.repo-standards/rules/factory-workflow.md", import.meta.url),
);

// The installed Canonical stages rows, as stage name and raw Hand skill cell.
const stageRows = () => {
  const table = marked
    .lexer(readFileSync(installedStages, "utf8"))
    .find((token) => token.type === "table");
  assert.ok(table?.type === "table");
  const skill = table.header.findIndex((cell) => cell.text === "Hand skill");
  return table.rows.map((row) => ({
    stage: row[0].text,
    skill: row[skill].text,
    named: row[skill].tokens.some((token) => token.type === "codespan"),
  }));
};

const briefArgs = (plan, stage, target, extra = {}) => {
  const options = {
    "--plan": plan,
    "--row": "routing",
    "--model": "claude-opus-5-5@high",
    "--reason": "Writing-heavy work the guidance gives Opus.",
    "--stages": installedStages,
    "--invocation": "slash",
    ...(stage === "Close" ? { "--skill": "retro" } : {}),
    ...extra,
  };
  return [
    "brief",
    stage,
    target,
    ...Object.entries(options).flatMap(([flag, value]) =>
      value === undefined ? [] : [flag, value],
    ),
  ];
};

// Runs brief with the Context on its standard input on 2026-11-20.
const runBrief = async (
  args,
  context = "Route the guide's grill.\n",
  dependencies = {},
) => {
  const output = capture();
  const code = await main(args, {
    ...output.streams,
    connect: unreachable,
    input: async () => context,
    now: () => Date.parse("2026-11-20T09:30:00Z"),
    ...dependencies,
  });
  return { code, ...output };
};

// The header fields a generated brief starts with, by name.
const fields = (text) =>
  Object.fromEntries(
    text
      .split("\n## Context\n")[0]
      .split("\n")
      .flatMap((line) => {
        const match = /^([A-Z][\w/ ]*): (.*)$/.exec(line);
        return match ? [[match[1], match[2]]] : [];
      }),
  );

const writeLauncher = (bench, redirect = "") =>
  writeFileSync(
    bench.path("host-launcher"),
    `#!/bin/sh\ntest "$#" -eq 0 && cat ${redirect}\n`,
    { mode: 0o700 },
  );

const launchArgs = (
  bench,
  {
    stage = "Intake",
    target = "routing",
    row = "routing",
    invocation = "slash",
    checkOnly = false,
  } = {},
) => [
  "launch",
  stage,
  target,
  ...Object.entries({
    "--plan": bench.path("review"),
    "--row": row,
    "--stages": installedStages,
    "--invocation": invocation,
  }).flat(),
  ...(checkOnly
    ? ["--check-only"]
    : ["--launcher", bench.path("host-launcher")]),
];

const dispatch = (bench, prompt, options) =>
  spawnSync(process.execPath, [script, ...launchArgs(bench, options)], {
    input: prompt,
    encoding: "utf8",
  });

test("check-only launch prints the exact prompt executable dispatch receives", async (t) => {
  const bench = workbench(t);
  const generated = await runBrief(
    briefArgs(bench.path("review"), "Intake", "routing"),
    `Review the café plan.\n\nKeep this indentation:\n  decision.\n${"x".repeat(200_000)}`,
  );
  assert.equal(generated.code, 0, generated.stderr);

  writeLauncher(bench, '>>"$0.prompt"');
  const promptFile = bench.path("host-launcher.prompt");
  const checked = dispatch(bench, generated.stdout, { checkOnly: true });
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout, generated.stdout);
  assert.ok(!existsSync(promptFile));

  const launched = dispatch(bench, generated.stdout);
  assert.equal(launched.status, 0, launched.stderr);
  assert.equal(readFileSync(promptFile, "utf8"), checked.stdout);
});

test("launch reports the outcome when a launcher stops reading a large prompt", async (t) => {
  const bench = workbench(t);
  const generated = await runBrief(
    briefArgs(bench.path("review"), "Intake", "routing"),
    "x".repeat(200_000),
  );
  assert.equal(generated.code, 0, generated.stderr);

  const launcher = bench.path("host-launcher");
  await t.test("missing executable reports a startup error", () => {
    const launched = dispatch(bench, generated.stdout);
    assert.equal(launched.status, 1);
    assert.ok(launched.stderr.includes(launcher));
    assert.match(launched.stderr, /\bENOENT\b/);
    assert.equal(launched.stdout, "");
  });

  const promptPrefix = 'test "$(dd bs=1 count=1 2>/dev/null)" = / || exit 98';
  const cases = [
    {
      name: "exits successfully before reading",
      command: "exit 0",
      status: 0,
      outcome: "",
    },
    {
      name: "exits nonzero after one byte",
      command: `${promptPrefix}\nexit 23`,
      status: 1,
      outcome: "status 23",
    },
    {
      name: "terminates before reading",
      command: 'kill -TERM "$$"',
      status: 1,
      outcome: "SIGTERM",
    },
  ];
  for (const { name, command, status, outcome } of cases) {
    await t.test(name, () => {
      writeFileSync(
        launcher,
        `#!/bin/sh\ntest "$#" -eq 0 || exit 99\nprintf 'started\\n'\n${command}\n`,
        { mode: 0o700 },
      );
      const launched = dispatch(bench, generated.stdout);
      assert.equal(launched.status, status, launched.stderr);
      assert.equal(launched.stdout, "started\n");
      assert.equal(
        launched.stderr,
        outcome
          ? `workbench.mjs: launcher ${launcher} exited with ${outcome}\n`
          : "",
      );
    });
  }
});

test("launch refuses conflicting delivery options without starting the launcher", async (t) => {
  const bench = workbench(t);
  const generated = await runBrief(
    briefArgs(bench.path("review"), "Intake", "routing"),
  );
  assert.equal(generated.code, 0, generated.stderr);
  writeLauncher(bench, '>"$0.prompt"');

  const result = await runBrief(
    [...launchArgs(bench), "--check-only"],
    generated.stdout,
  );
  assert.equal(result.code, 1);
  assert.match(
    result.stderr,
    /--check-only cannot be combined with --launcher/,
  );
  assert.equal(result.stdout, "");
  assert.ok(!existsSync(bench.path("host-launcher.prompt")));
});

test("dispatch requires triage accept with the contract issue for Brief review and readiness", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  const stage = "Brief review and readiness";
  const target = "https://github.com/example/tracker/issues/12";
  const connect = tracker({ "example/tracker#12": {} }).connect;
  const generated = await runBrief(briefArgs(plan, stage, target), undefined, {
    connect,
  });
  assert.equal(generated.code, 0, generated.stderr);
  const invocation = `/triage accept ${target}`;
  assert.equal(generated.stdout.split("\n")[0], invocation);

  writeLauncher(bench, '>"$0.prompt"');
  const promptFile = bench.path("host-launcher.prompt");
  const args = launchArgs(bench, { stage, target });
  const launch = (prompt) => runBrief(args, prompt, { connect });
  const wrongMode = await launch(
    generated.stdout.replace(invocation, `/triage ${target}`),
  );
  assert.equal(wrongMode.code, 1);
  assert.ok(wrongMode.stderr.includes(invocation));
  assert.ok(!existsSync(promptFile));

  const result = await launch(generated.stdout);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(readFileSync(promptFile, "utf8"), generated.stdout);
});

test("both launch modes refuse missing, wrong and inexact invocation lines", async (t) => {
  const bench = workbench(t);
  const generated = await runBrief(
    briefArgs(bench.path("review"), "Intake", "routing"),
  );
  assert.equal(generated.code, 0, generated.stderr);
  const body = generated.stdout.slice(generated.stdout.indexOf("\n\n"));
  writeLauncher(bench);
  for (const [label, prompt] of [
    ["pre-upgrade", body.slice(2)],
    ["wrong skill", `/implement routing${body}`],
    ["wrong format", `$triage routing${body}`],
    ["wrong target", `/triage other${body}`],
    ["extra text", `/triage routing or /implement${body}`],
    ["later line", `\n/triage routing${body}`],
  ]) {
    const dispatched = dispatch(bench, prompt);
    assert.equal(dispatched.status, 1, label);
    assert.match(
      dispatched.stderr,
      /put \/triage routing alone on the first line/,
      label,
    );
    assert.equal(dispatched.stdout, "", label);

    const checked = dispatch(bench, prompt, { checkOnly: true });
    assert.equal(checked.status, 1, label);
    assert.equal(checked.stderr, dispatched.stderr, label);
    assert.equal(checked.stdout, "", label);
  }
});

test("brief and dispatch use the host's invocation format and name an unsupported handoff", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  writeLauncher(bench);
  const generated = await runBrief(
    briefArgs(plan, "Intake", "routing", { "--invocation": "dollar" }),
  );
  assert.equal(generated.code, 0, generated.stderr);
  assert.equal(generated.stdout.split("\n")[0], "$triage routing");
  const launched = dispatch(bench, generated.stdout, { invocation: "dollar" });
  assert.equal(launched.status, 0, launched.stderr);
  assert.equal(launched.stdout, generated.stdout);

  const refused = await runBrief(
    briefArgs(plan, "Intake", "unsupported", { "--invocation": "tool-only" }),
  );
  assert.equal(refused.code, 1);
  assert.match(
    refused.stderr,
    /handoff required for Intake: unsupported \(triage\).*tool-only/,
  );
  assert.equal(refused.stdout, "");
  assert.ok(!existsSync(join(plan, "brief-intake-unsupported-2026-11-20.md")));
  const blocked = dispatch(bench, generated.stdout, {
    invocation: "tool-only",
  });
  assert.equal(blocked.status, 1);
  assert.match(
    blocked.stderr,
    /handoff required for Intake: routing \(triage\).*tool-only/,
  );
  assert.equal(blocked.stdout, "");
});

test("dispatch rechecks admission and binds a scoped exception to its brief", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  writeExecution(bench, executionPolicy());
  const generated = await runBrief(briefArgs(plan, "Implement", "routing"));
  assert.equal(generated.code, 0, generated.stderr);
  writeLauncher(bench);
  const queued = executionPolicy({ review: "queued" });
  writeExecution(bench, queued);
  const refused = dispatch(bench, generated.stdout, { stage: "Implement" });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /admission refused: queued/);
  assert.equal(refused.stdout, "");
  const checkedQueued = dispatch(bench, generated.stdout, {
    stage: "Implement",
    checkOnly: true,
  });
  assert.equal(checkedQueued.status, 1);
  assert.equal(checkedQueued.stderr, refused.stderr);
  assert.equal(checkedQueued.stdout, "");

  queued.exceptions.push({
    plan: "review",
    row: "expedited",
    stage: "Implement",
    target: "expedited",
    date: "2026-11-20T09:00:00Z",
    source: "decisions.md#expedited",
  });
  writeExecution(bench, queued);
  const args = { stage: "Implement", row: "expedited", target: "expedited" };
  const wrongBrief = generated.stdout.replace(
    "/implement routing",
    "/implement expedited",
  );
  const mismatched = dispatch(bench, wrongBrief, args);
  assert.equal(mismatched.status, 1, mismatched.stderr);
  assert.match(
    mismatched.stderr,
    /use the brief generated for this stage, target, plan and row/,
  );
  assert.equal(mismatched.stdout, "");
  const checkedMismatch = dispatch(bench, wrongBrief, {
    ...args,
    checkOnly: true,
  });
  assert.equal(checkedMismatch.status, 1);
  assert.equal(checkedMismatch.stderr, mismatched.stderr);
  assert.equal(checkedMismatch.stdout, "");

  const expedited = await runBrief(
    briefArgs(plan, args.stage, args.target, {
      "--row": args.row,
    }),
  );
  assert.equal(expedited.code, 0, expedited.stderr);
  const allowed = dispatch(bench, expedited.stdout, args);
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.equal(allowed.stdout, expedited.stdout);
});

test("both launch modes recheck the tracker target before delivering a prompt", async (t) => {
  const bench = workbench(t);
  writeExecution(bench, executionPolicy());
  const stage = "Implement";
  const target = "example/tracker#7";
  const generated = await runBrief(
    briefArgs(bench.path("review"), stage, target),
    undefined,
    tracker({ [target]: {} }),
  );
  assert.equal(generated.code, 0, generated.stderr);
  writeLauncher(bench, '>"$0.prompt"');

  for (const checkOnly of [false, true]) {
    const closed = await runBrief(
      launchArgs(bench, { stage, target, checkOnly }),
      generated.stdout,
      tracker({ [target]: { state: "closed" } }),
    );
    assert.equal(closed.code, 1);
    assert.match(
      closed.stderr,
      /stage Implement is refused for target example\/tracker#7: closed/,
    );
    assert.equal(closed.stdout, "");
    assert.ok(!existsSync(bench.path("host-launcher.prompt")));
  }
});

test("brief writes and prints each hand-skill stage's brief, copying its skill cell and deriving the report", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  writeExecution(bench, executionPolicy());
  const stages = stageRows().filter(({ named }) => named);
  assert.ok(stages.length > 5);
  for (const { stage, skill } of stages) {
    const { code, stdout, stderr } = await runBrief(
      briefArgs(plan, stage, "example/tracker#12"),
      undefined,
      { connect: tracker({ "example/tracker#12": {} }).connect },
    );
    assert.equal(code, 0, `${stage}: ${stderr}`);
    const slug = stage.toLowerCase().replaceAll(" ", "-");
    const name = `brief-${slug}-example-tracker-12-2026-11-20`;
    assert.equal(readFileSync(join(plan, `${name}.md`), "utf8"), stdout);
    const header = fields(stdout);
    assert.equal(header.Operation, stage);
    assert.equal(header.Skill, skill);
    assert.equal(header.Target, "example/tracker#12");
    assert.equal(header["Plan/row"], "review/routing");
    assert.match(header.Workspace, /fresh worktree of example\/tracker\b/);
    assert.match(header.Model, /^claude-opus-5-5@high\b.*Writing-heavy work/);
    assert.equal(header["Launch report"], join(plan, `${name}-report.md`));
    assert.equal(header["Final line"], "status: done");
    assert.ok(!existsSync(header["Launch report"]));
    const [, context] = stdout.split("\n## Context\n");
    assert.equal(context, "\nRoute the guide's grill.\n\nstatus: done\n");
  }
});

test("brief never names an existing brief or report, numbering the name instead", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  const name = "brief-grill-routing-2026-11-20";
  bench.write(`review/${name}.md`, "An earlier brief.\n");
  bench.write(`review/${name}-2-report.md`, "An orphaned report.\n");
  const { code, stdout, stderr } = await runBrief(
    briefArgs(plan, "Grill", "routing"),
  );
  assert.equal(code, 0, stderr);
  assert.equal(
    readFileSync(bench.path(`review/${name}.md`), "utf8"),
    "An earlier brief.\n",
  );
  assert.equal(
    fields(stdout)["Launch report"],
    join(plan, `${name}-3-report.md`),
  );
  assert.equal(readFileSync(join(plan, `${name}-3.md`), "utf8"), stdout);
  const again = await runBrief(briefArgs(plan, "Grill", "routing"));
  assert.equal(
    fields(again.stdout)["Launch report"],
    join(plan, `${name}-4-report.md`),
  );
});

test("brief gives plan rows and bare repositories outside a Close review no worktree", async (t) => {
  const bench = workbench(t);
  writeExecution(bench, executionPolicy());
  const plan = bench.path("review");
  for (const [stage, target, row, name] of [
    ["Grill", "plan-a/skill-size", "skill-size", "grill-plan-a-skill-size"],
    ["Close", "plan-a/skill-size", "skill-size", "close-plan-a-skill-size"],
    ["Grill", "example/tracker", "Close reviews", "grill-example-tracker"],
  ]) {
    await t.test(`${stage} ${target} in ${row}`, async () => {
      const { code, stdout, stderr } = await runBrief(
        briefArgs(plan, stage, target, { "--row": row }),
      );
      assert.equal(code, 0, stderr);
      assert.equal(
        fields(stdout).Workspace,
        "no worktree; read the workbench and the tracker, and write in the workbench only the report",
      );
      assert.equal(
        readFileSync(join(plan, `brief-${name}-2026-11-20.md`), "utf8"),
        stdout,
      );
    });
  }
});

test("a Close brief gives the retro no worktree and an architecture review its repository's worktree", async (t) => {
  const bench = workbench(t);
  writeExecution(bench, executionPolicy());
  const plan = bench.path("review");
  const close = { "--row": "Close reviews" };
  const retro = await runBrief(briefArgs(plan, "Close", "retro", close));
  assert.equal(retro.code, 0, retro.stderr);
  const header = fields(retro.stdout);
  assert.match(header.Skill, /`retro`/);
  assert.equal(header["Plan/row"], "review/Close reviews");
  assert.doesNotMatch(header.Workspace, /worktree of/);
  assert.match(header.Workspace, /^no worktree\b.*only the report/i);
  assert.ok(existsSync(join(plan, "brief-close-retro-2026-11-20.md")));
  assert.equal(retro.stdout.split("\n")[0], "/retro retro");
  const review = await runBrief(
    briefArgs(plan, "Close", "example/tracker", {
      ...close,
      "--skill": "improve-codebase-architecture",
    }),
  );
  assert.equal(review.code, 0, review.stderr);
  assert.equal(
    review.stdout.split("\n")[0],
    "/improve-codebase-architecture example/tracker",
  );
  assert.match(
    fields(review.stdout).Workspace,
    /fresh worktree of example\/tracker on its default branch.*only the report/,
  );
  assert.ok(
    existsSync(join(plan, "brief-close-example-tracker-2026-11-20.md")),
  );
  const url = await runBrief(
    briefArgs(plan, "Review", "https://github.com/example/other/pull/7"),
    undefined,
    { connect: tracker({ "example/other#7": { pull: true } }).connect },
  );
  assert.match(fields(url.stdout).Workspace, /worktree of example\/other\b/);
});

test("brief refuses a stage without a hand skill, an unknown stage, a file without the table and an empty Context", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  bench.write(
    "rules.md",
    `# Rules\n\n## Canonical stages\n\n| Stage | Configured factory coverage | Hand skill | Input |\n| --- | --- | --- | --- |\n| Draft | None. | \`to-spec\` | The record |\n| Ship | None. | None yet (gap) | The issue |\n\n## Run kinds\n`,
  );
  bench.write("plain.md", "# Rules\n\n## Run kinds\n\nNo stages here.\n");
  const fixture = { "--stages": bench.path("rules.md") };
  const accepted = await runBrief(briefArgs(plan, "Draft", "routing", fixture));
  assert.equal(accepted.code, 0, accepted.stderr);
  const plain = { "--stages": bench.path("plain.md") };
  for (const { args, context, reason } of [
    {
      args: briefArgs(plan, "Ship", "routing", fixture),
      reason: /names no skill/,
    },
    {
      args: briefArgs(plan, "draft", "routing", fixture),
      reason: /unknown stage/,
    },
    { args: briefArgs(plan, "Deploy", "routing"), reason: /unknown stage/ },
    {
      args: briefArgs(plan, "Grill", "routing", plain),
      reason: /no Canonical stages table/,
    },
    {
      args: briefArgs(plan, "Grill", "routing"),
      context: " \n\t\n",
      reason: /empty Context/,
    },
    {
      args: briefArgs(plan, "Grill", "routing"),
      context: "",
      reason: /empty Context/,
    },
  ]) {
    const { code, stdout, stderr } = await runBrief(args, context);
    assert.equal(code, 1, args.join(" "));
    assert.match(stderr, reason);
    assert.equal(stdout, "");
  }
  assert.deepEqual(
    readdirSync(plan).filter((name) => name.startsWith("brief-")),
    ["brief-draft-routing-2026-11-20.md"],
  );
});

test("brief launches Intake and Grill from the source rules without choosing a skill", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  const source = {
    "--stages": fileURLToPath(
      new URL("../rules/factory-workflow.md", import.meta.url),
    ),
  };
  for (const stage of ["Intake", "Grill"]) {
    const { code, stderr } = await runBrief(
      briefArgs(plan, stage, "routing", source),
    );
    assert.equal(code, 0, `${stage}: ${stderr}`);
  }
});

test("brief requires each argument and refuses a malformed model or reason", async (t) => {
  const bench = workbench(t);
  const plan = bench.path("review");
  for (const flag of [
    "--plan",
    "--row",
    "--model",
    "--reason",
    "--stages",
    "--invocation",
  ]) {
    const { code, stderr } = await runBrief(
      briefArgs(plan, "Grill", "routing", { [flag]: undefined }),
    );
    assert.equal(code, 1, flag);
    assert.match(stderr, new RegExp(`${flag} is required`));
  }
  for (const { args, reason } of [
    { args: ["brief", "Grill"], reason: /usage: workbench\.mjs/ },
    {
      args: briefArgs(plan, "Grill", "routing", { "--model": "opus" }),
      reason: /<model>@<effort>/,
    },
    {
      args: briefArgs(plan, "Grill", "routing", { "--reason": "two\nlines" }),
      reason: /one line/,
    },
    {
      args: briefArgs(plan, "Grill", "routing", {
        "--plan": bench.path("missing"),
      }),
      reason: /plan directory/,
    },
  ]) {
    const { code, stderr } = await runBrief(args);
    assert.equal(code, 1, args.join(" "));
    assert.match(stderr, reason);
  }
  assert.deepEqual(
    readdirSync(plan).filter((name) => name.startsWith("brief-")),
    [],
  );
});

test("a generated brief runs under status until its report finishes, then waits as my move until consumed", async (t) => {
  const bench = workbench(t);
  const { code, stdout } = await runBrief(
    briefArgs(bench.path("review"), "Grill", "routing"),
  );
  assert.equal(code, 0);
  const report = fields(stdout)["Launch report"];
  const name = "brief-grill-routing-2026-11-20";
  const announcement = `# Log\n\n- 2026-11-20T10:00Z Launched ${name}.md, pending ${name}-report.md.\n`;
  bench.write("review/log.md", announcement);
  const status = async () => {
    const output = capture();
    assert.equal(
      await main(statusArgs(bench.root), {
        ...output.streams,
        connect: unreachable,
      }),
      0,
      output.stderr,
    );
    return output.stdout;
  };
  assert.match(
    await status(),
    new RegExp(
      `^Running\n- review/${name}-report\\.md report pending · review/${name}\\.md$`,
      "m",
    ),
  );
  writeFileSync(report, "The decision record.\nstatus: done\n");
  assert.match(
    await status(),
    new RegExp(
      `^- review/${name}-report\\.md finished; read the report · review/${name}\\.md$`,
      "m",
    ),
  );
  const output = capture();
  assert.equal(
    await main(waitArgs(bench.root), {
      ...output.streams,
      connect: unreachable,
      pause: unreachable,
    }),
    0,
    output.stderr,
  );
  assert.equal(output.stdout, `finished: read review/${name}-report.md\n`);
  bench.write(
    "review/log.md",
    `${announcement}- 2026-11-20T10:01Z Consumed: ${report} Row is ready.\n`,
  );
  assert.doesNotMatch(await status(), new RegExp(`${name}-report`));
  let elapsed = 0;
  output.stdout = "";
  assert.equal(
    await main(waitArgs(bench.root, "1", "2"), {
      ...output.streams,
      connect: unreachable,
      now: () => elapsed,
      pause: async (ms) => {
        elapsed += ms;
      },
    }),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /maximum duration of 2 seconds/);
  assert.doesNotMatch(output.stdout, /finished:/);
  assert.equal(
    readFileSync(bench.path("review/log.md"), "utf8"),
    `${announcement}- 2026-11-20T10:01Z Consumed: ${report} Row is ready.\n`,
  );
});

test("status routes a grill-only row through the supplied Grill hand skill", async (t) => {
  const bench = watching(t, "example/tracker#7");
  bench.write(
    "stages.md",
    "# Rules\n\n## Canonical stages\n\n| Stage | Hand skill |\n| --- | --- |\n| Grill | `local-grill` |\n",
  );
  const output = capture();
  assert.equal(
    await main(
      [
        "status",
        bench.root,
        "--stale-after",
        "60",
        "--stages",
        bench.path("stages.md"),
      ],
      {
        ...output.streams,
        connect: tracker({ "example/tracker#7": { labels: ["state:grill"] } })
          .connect,
      },
    ),
    0,
    output.stderr,
  );
  assert.match(
    output.stdout,
    /My move\n- https:\/\/github.com\/example\/tracker\/issues\/7 .*start or resume.*Grill session.*`local-grill`.*review\/check/,
  );
});

test("status reuses an unfinished Grill launch and restores its action when the report ends", async (t) => {
  const bench = watching(t, "example/tracker#7");
  const connect = tracker({
    "example/tracker#7": { labels: ["state:grill"] },
  }).connect;
  bench.write(
    "review/brief-grill.md",
    "Operation: Grill\nTarget: https://github.com/EXAMPLE/tracker/issues/7\nLaunch report: grill-report.md\n",
  );
  for (const finished of [false, true]) {
    if (finished)
      bench.write(
        "review/grill-report.md",
        "Decisions recorded.\nstatus: done\n",
      );
    const output = capture();
    assert.equal(
      await main(
        [
          "status",
          bench.root,
          "--stale-after",
          "60",
          "--stages",
          installedStages,
        ],
        {
          ...output.streams,
          connect,
        },
      ),
      0,
      output.stderr,
    );
    if (finished) {
      assert.match(output.stdout, /start or resume its Grill session/);
      assert.match(output.stdout, /grill-report.md finished; read the report/);
    } else {
      assert.doesNotMatch(output.stdout, /start or resume/);
      assert.match(
        output.stdout,
        /Running\n- review\/grill-report.md report pending/,
      );
    }
  }
});

test("grill routing survives repeated incoming observations and takeover without an inbox mirror", async (t) => {
  const action = `${issue(7)}#issuecomment-42`;
  const bench = watching(t, `[request](${action})`);
  const connect = tracker({
    "example/tracker#7": { labels: ["state:grill"] },
  }).connect;
  bench.write(
    "incoming/grill.md",
    `Route [request](${action}) to its Grill.\n`,
  );
  const read = async () => {
    const output = capture();
    assert.equal(
      await main(
        [
          "status",
          bench.root,
          "--stale-after",
          "60",
          "--stages",
          installedStages,
        ],
        { ...output.streams, connect },
      ),
      0,
      output.stderr,
    );
    assert.equal(readFileSync(bench.path("inbox.md"), "utf8"), emptyInbox);
    return output.stdout;
  };
  // Repeated observation keeps one actionable row; host capacity is outside status.
  for (let observation = 0; observation < 2; observation++) {
    assert.equal(
      (await read()).match(/start or resume its Grill session/g)?.length,
      1,
    );
  }
  bench.write(
    "review/brief-grill.md",
    `Operation: Grill\nTarget: ${issue(7)}\nLaunch report: report-grill.md\n`,
  );
  const brief = readFileSync(bench.path("review/brief-grill.md"), "utf8");
  for (const owner of ["original", "successor"]) {
    bench.write("index.md", indexText(["review"], owner));
    const status = await read();
    assert.doesNotMatch(status, /start or resume/);
    assert.match(status, /report-grill.md report pending/);
    assert.equal(
      readFileSync(bench.path("review/brief-grill.md"), "utf8"),
      brief,
    );
    assert.match(
      readFileSync(bench.path("review/plan.md"), "utf8"),
      /issuecomment-42/,
    );
  }
  bench.write(
    "review/report-grill.md",
    `Answers for ${action}.\nstatus: done\n`,
  );
  assert.match(await read(), /report-grill.md finished; read the report/);
});

test("status refuses an Open inbox entry for a watched grill issue or its exact row", async (t) => {
  for (const entry of [
    "### Decide the intent\n\nQuestion: [issue](https://github.com/EXAMPLE/tracker/issues/7)\n",
    "### Decide the intent\n\nQuestion: EXAMPLE/tracker#7\n",
    "### Decide the intent\n\nPlan: `review/check`\n",
    "### Decide the intent\n\n**Plan:** [review/check](review/plan.md#check)\n",
  ]) {
    const bench = watching(t, "example/tracker#7");
    bench.write("inbox.md", `# Inbox\n\n## Open\n\n${entry}\n## Answered\n`);
    const output = capture();
    assert.equal(
      await main(
        [
          "status",
          bench.root,
          "--stale-after",
          "60",
          "--stages",
          installedStages,
        ],
        {
          ...output.streams,
          connect: tracker({ "example/tracker#7": { labels: ["state:grill"] } })
            .connect,
        },
      ),
      1,
      entry,
    );
    assert.equal(output.stdout, "");
    assert.match(
      output.stderr,
      /https:\/\/github.com\/example\/tracker\/issues\/7/,
    );
    assert.match(output.stderr, /review\/check/);
    assert.match(output.stderr, /inbox.md#decide-the-intent/);
  }
});

test("status requires stages and refuses a Grill row without a hand skill", async (t) => {
  const bench = workbench(t);
  bench.write(
    "stages.md",
    "# Rules\n\n## Canonical stages\n\n| Stage | Hand skill |\n| --- | --- |\n| Grill | None yet (gap) |\n",
  );
  for (const { options, refusal } of [
    { options: [], refusal: /--stages is required/ },
    {
      options: ["--stages", bench.path("stages.md")],
      refusal: /stage Grill is refused.*names no skill/,
    },
  ]) {
    const output = capture();
    assert.equal(
      await main(["status", bench.root, "--stale-after", "60", ...options], {
        ...output.streams,
        connect: unreachable,
      }),
      1,
    );
    assert.equal(output.stdout, "");
    assert.match(output.stderr, refusal);
  }
});

test("brief refuses publication and implementation on closed or merged tracker targets before writing", async (t) => {
  for (const stage of ["Specification", "Tickets", "Implement"]) {
    for (const item of [
      { state: "closed" },
      { state: "closed", pull: true },
      { state: "closed", pull: true, mergedAt: "2026-11-20T00:00:00Z" },
    ]) {
      const bench = workbench(t);
      writeExecution(bench, executionPolicy());
      const plan = bench.path("review");
      const target = item.pull
        ? "https://github.com/example/tracker/pull/7"
        : "example/tracker#7";
      const output = await runBrief(briefArgs(plan, stage, target), undefined, {
        connect: tracker({ "example/tracker#7": item }).connect,
      });
      assert.equal(output.code, 1, `${stage}: ${JSON.stringify(item)}`);
      assert.equal(output.stdout, "");
      assert.ok(output.stderr.includes(stage), output.stderr);
      assert.ok(output.stderr.includes(target), output.stderr);
      assert.match(output.stderr, item.mergedAt ? /merged/ : /closed/);
      assert.deepEqual(
        readdirSync(plan).filter((name) => name.startsWith("brief-")),
        [],
      );
    }
  }
});

test("brief allows closed targets for Close and Grill, and open targets for publication", async (t) => {
  for (const [stage, target, item] of [
    ["Close", "example/tracker#7", { state: "closed" }],
    [
      "Grill",
      "https://github.com/example/tracker/issues/7",
      { state: "closed" },
    ],
    ["Specification", "example/tracker#7", {}],
    ["Tickets", "https://github.com/example/tracker/issues/7", {}],
    ["Implement", "https://github.com/example/tracker/pull/7", { pull: true }],
  ]) {
    const bench = workbench(t);
    writeExecution(bench, executionPolicy());
    const plan = bench.path("review");
    const connection = tracker({ "example/tracker#7": item });
    const output = await runBrief(
      briefArgs(plan, stage, target),
      undefined,
      connection,
    );
    assert.equal(output.code, 0, output.stderr);
    assert.equal(fields(output.stdout).Operation, stage);
    assert.equal(fields(output.stdout).Target, target);
    assert.ok(connection.requests.includes("/repos/example/tracker/issues/7"));
    const files = readdirSync(plan).filter((name) => name.startsWith("brief-"));
    assert.equal(files.length, 1);
    assert.equal(readFileSync(join(plan, files[0]), "utf8"), output.stdout);
  }
});

test("brief reports unreadable tracker targets and writes nothing, even for Grill and Close", async (t) => {
  for (const stage of ["Implement", "Grill", "Close"]) {
    const bench = workbench(t);
    writeExecution(bench, executionPolicy());
    const plan = bench.path("review");
    const output = await runBrief(
      briefArgs(plan, stage, "example/missing#7"),
      undefined,
      tracker({}),
    );
    assert.equal(output.code, 1);
    assert.equal(output.stdout, "");
    assert.match(
      output.stderr,
      /cannot read target example\/missing#7.*404: Not Found/,
    );
    assert.deepEqual(
      readdirSync(plan).filter((name) => name.startsWith("brief-")),
      [],
    );
  }
});

test("status keeps ready PR and issue gates in Owner's move through clearance and question stops", async (t) => {
  const linked = {
    ...pull(11, "OPEN"),
    labels: ["other", "gate:owner-review"],
    pageSize: 1,
  };
  const closing = {
    id: "I_12",
    url: issue(12),
    state: "OPEN",
    labels: ["other", "gate:major-release"],
    pageSize: 1,
  };
  const items = {
    "example/tracker#7": {
      labels: ["state:ready", "gate:grant"],
      linked: [linked],
    },
    "example/tracker#8": {
      pull: true,
      labels: ["gate:owner-review"],
      pageSize: 1,
      closing: [
        { id: "I_14", url: issue(14), state: "OPEN", labels: [] },
        closing,
      ],
    },
    "example/tracker#9": { pull: true, isDraft: true, labels: ["gate:draft"] },
    "example/tracker#10": {
      labels: ["state:ready", "gate:pre-work"],
      linked: [{ ...pull(13, "OPEN"), isDraft: true }],
    },
  };
  const bench = watching(t, Object.keys(items).join(" "));
  const platform = tracker(items);
  const output = capture();
  const dependencies = {
    connect: transportConnection,
    fetch: platform.fetch,
    ...output.streams,
  };
  const status = async () => {
    output.stdout = "";
    assert.equal(
      await main(statusArgs(bench.root), dependencies),
      0,
      output.stderr,
    );
    assert.doesNotMatch(output.stdout, /unavailable:/);
    return output.stdout.split("Owner's move\n")[1].split("\nRunning")[0];
  };
  let owner = await status();
  for (const [label, url] of [
    ["gate:grant", issue(7)],
    ["gate:owner-review", linked.url],
    ["gate:major-release", closing.url],
  ]) {
    assert.ok(owner.includes(`${label} on ${url}`), owner);
  }
  assert.doesNotMatch(owner, /gate:draft|gate:pre-work/);
  items["example/tracker#8"].labels = [];
  linked.labels = [];
  owner = await status();
  assert.match(owner, /gate:grant|gate:major-release/);
  assert.doesNotMatch(owner, /gate:owner-review/);
  items["example/tracker#7"].labels = ["state:owner", "gate:grant"];
  owner = await status();
  assert.match(owner, /issues\/7 state:owner; gate:grant/);
  items["example/tracker#7"].labels = ["state:owner"];
  closing.labels = [];
  owner = await status();
  assert.match(owner, /issues\/7 state:owner/);
  assert.doesNotMatch(owner, /gate:/);
  assert.doesNotMatch(owner, /pull\/8/);
  items["example/tracker#7"].labels = ["state:ready"];
  assert.equal(await status(), "- none");
});

test("linked PR gate clearance wakes wait without a watched issue edit", async (t) => {
  const linked = { ...pull(11, "OPEN"), labels: ["gate:owner-review"] };
  const items = {
    "example/tracker#7": { labels: ["state:ready"], linked: [linked] },
  };
  const bench = watching(t, "example/tracker#7");
  const platform = tracker(items);
  const output = capture();
  const dependencies = {
    connect: transportConnection,
    fetch: platform.fetch,
    ...output.streams,
  };
  assert.equal(
    await main(statusArgs(bench.root), dependencies),
    0,
    output.stderr,
  );
  output.stdout = "";
  let now = 0;
  assert.equal(
    await main(waitArgs(bench.root, "1", "3"), {
      ...dependencies,
      now: () => now,
      pause: async (ms) => {
        now += ms;
        linked.labels = [];
      },
    }),
    0,
    output.stderr,
  );
  assert.match(
    output.stdout,
    /delivery gates changed from .*gate:owner-review.* to \[\]/,
  );
});

test("unreadable linked gate labels report unavailable instead of quiet delivery", async (t) => {
  const items = { "example/tracker#7": { linked: [pull(11, "OPEN")] } };
  const bench = watching(t, "example/tracker#7");
  const platform = tracker(items);
  const output = capture();
  const fetch = async (input, options) => {
    const response = await platform.fetch(input, options);
    const body = /** @type {any} */ (await response.json());
    const linked =
      body.data?.repository?.item0?.closedByPullRequestsReferences?.nodes?.[0];
    if (linked) delete linked.labels;
    return json(body);
  };
  assert.equal(
    await main(statusArgs(bench.root), {
      connect: transportConnection,
      fetch,
      ...output.streams,
    }),
    0,
    output.stderr,
  );
  assert.match(
    output.stdout,
    /unavailable: .*issues\/7 .*incomplete tracker labels/,
  );
  assert.match(output.stdout, /0 open pull request \(delivery\)/);
});

// Operational decisions are workbench data, separate from approval and host capacity.
const executionPolicy = (
  plans = { review: "executing" },
  order = Object.keys(plans),
  limit = 1,
) => ({
  version: 1,
  date: "2026-11-20T08:00:00Z",
  source: "decisions.md#execution",
  lanes: [{ name: "delivery", limit, order }],
  plans,
  exceptions: [],
});
const writeExecution = (bench, policy) => {
  const index = readFileSync(bench.path("index.md"), "utf8").split(
    "## Execution",
  )[0];
  bench.write(
    "index.md",
    `${index}\n## Execution\n\n\`\`\`json\n${JSON.stringify(policy)}\n\`\`\`\n`,
  );
};
const admissionArgs = (
  bench,
  stage = "Implement",
  target = "example/tracker#12",
  row = "routing",
) => [
  "admission",
  stage,
  target,
  "--plan",
  bench.path("review"),
  "--row",
  row,
  "--stages",
  installedStages,
];

test("admission retains a queued approval across fresh sessions, and briefs cannot release it", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), prior: planText() },
  });
  const policy = executionPolicy({ prior: "executing", review: "queued" });
  writeExecution(bench, policy);
  git(bench.root, "add", ".");
  git(bench.root, "commit", "-qm", "Retain approval and execution decisions");
  for (let session = 0; session < 2; session++) {
    const result = await runBrief(admissionArgs(bench));
    assert.equal(result.code, 1);
    const decision = JSON.parse(result.stdout);
    assert.equal(decision.state, "queued");
    assert.equal(decision.allowed, false);
    assert.equal(decision.eligible, false);
    assert.match(decision.reason, /occupied/);
    assert.equal(git(bench.root, "status", "--porcelain"), "");
  }
  const refused = await runBrief(
    briefArgs(bench.path("review"), "Implement", "example/tracker#12"),
  );
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /admission.*occupied/);
  assert.deepEqual(readdirSync(bench.path("review")).sort(), [
    "log.md",
    "plan.md",
  ]);
  const output = capture();
  assert.equal(
    await main(
      [
        "status",
        bench.root,
        "--stale-after",
        "60",
        "--stages",
        installedStages,
      ],
      {
        ...output.streams,
        connect: unreachable,
      },
    ),
    0,
    output.stderr,
  );
  assert.match(output.stdout, /review.*queued/);
  assert.match(output.stdout, /prior.*executing/);
});

test("a freed lane admits its next approved plan by record update, without new approval", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), prior: planText() },
  });
  const approval = readFileSync(bench.path("review/plan.md"), "utf8");
  const policy = executionPolicy({ prior: "finished", review: "queued" });
  writeExecution(bench, policy);
  const queued = await runBrief(admissionArgs(bench));
  assert.equal(JSON.parse(queued.stdout).eligible, true);
  assert.equal(queued.code, 1); // Eligibility alone grants no handoff.
  policy.plans.review = "executing";
  writeExecution(bench, policy);
  const admitted = await runBrief(admissionArgs(bench));
  assert.equal(admitted.code, 0, admitted.stderr);
  assert.equal(JSON.parse(admitted.stdout).allowed, true);
  assert.equal(readFileSync(bench.path("review/plan.md"), "utf8"), approval);
  const handed = await runBrief(
    briefArgs(bench.path("review"), "Implement", "example/tracker#12"),
    undefined,
    {
      connect: tracker({ "example/tracker#12": {} }).connect,
    },
  );
  assert.equal(handed.code, 0, handed.stderr);
  assert.equal(JSON.parse(fields(handed.stdout).Admission).allowed, true);
});

test("admission refuses overcapacity and skipped queue order before closure", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), prior: planText() },
  });
  const policy = executionPolicy({ prior: "executing", review: "executing" });
  writeExecution(bench, policy);
  const occupied = await runBrief(admissionArgs(bench));
  assert.equal(occupied.code, 1);
  assert.match(JSON.parse(occupied.stdout).reason, /limit/);
  policy.plans.prior = "queued";
  writeExecution(bench, policy);
  const skipped = await runBrief(admissionArgs(bench));
  assert.equal(skipped.code, 1);
  assert.match(JSON.parse(skipped.stdout).reason, /order.*prior/);
});

test("dated exceptions authorize only the named row, stage and target", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), prior: planText() },
  });
  const policy = executionPolicy({ prior: "executing", review: "queued" });
  policy.exceptions.push({
    plan: "review",
    row: "urgent",
    stage: "Implement",
    target: "example/tracker#12",
    date: "2026-11-20T09:00:00Z",
    source: "inbox.md#owner-now",
  });
  writeExecution(bench, policy);
  const allowed = await runBrief(
    admissionArgs(
      bench,
      "Implement",
      "https://github.com/example/tracker/issues/12",
      "urgent",
    ),
  );
  assert.equal(allowed.code, 0, allowed.stderr);
  assert.equal(
    JSON.parse(allowed.stdout).exception.source,
    "inbox.md#owner-now",
  );
  for (const [stage, target, row] of [
    ["Review", "example/tracker#12", "urgent"],
    ["Implement", "example/tracker#13", "urgent"],
    ["Implement", "example/tracker#12", "routing"],
  ]) {
    assert.equal(
      (await runBrief(admissionArgs(bench, stage, target, row))).code,
      1,
    );
  }
  assert.equal(
    JSON.parse((await runBrief(admissionArgs(bench))).stdout).state,
    "queued",
  );

  policy.plans.review = "finished";
  writeExecution(bench, policy);
  const finished = await runBrief(
    admissionArgs(bench, "Implement", "example/tracker#12", "urgent"),
  );
  assert.equal(finished.code, 1);
  const finishedDecision = JSON.parse(finished.stdout);
  assert.equal(finishedDecision.state, "finished");
  assert.equal(finishedDecision.exception, undefined);
});

test("admission and briefs report the newest exact-scope exception in any order", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), prior: planText() },
  });
  const policy = executionPolicy({ prior: "executing", review: "queued" });
  const target = "example/tracker#12";
  const scope = { plan: "review", row: "routing", stage: "Implement", target };
  const oldest = {
    ...scope,
    date: "2026-11-20T08:30:00Z",
    source: "inbox.md#first-round",
  };
  const middle = {
    ...scope,
    date: "2026-11-20T09:00:00Z",
    source: "inbox.md#second-round",
  };
  const newest = {
    ...scope,
    target: "https://github.com/Example/Tracker/issues/12",
    date: "2026-11-20T09:15:00Z",
    source: "inbox.md#current-round",
  };
  const laterOutOfScope = [
    { plan: "prior" },
    { row: "another-row" },
    { stage: "Review" },
    { target: "example/tracker#13" },
  ].map((difference) => ({
    ...scope,
    date: "2026-11-20T09:20:00Z",
    source: "inbox.md#another-execution",
    ...difference,
  }));

  for (const [order, exceptions] of Object.entries({
    chronological: [oldest, middle, newest, ...laterOutOfScope],
    "reverse chronological": [...laterOutOfScope, newest, middle, oldest],
    scrambled: [middle, ...laterOutOfScope, oldest, newest],
  })) {
    await t.test(order, async () => {
      policy.exceptions = exceptions;
      writeExecution(bench, policy);
      const admission = await runBrief(admissionArgs(bench));
      assert.equal(admission.code, 0, admission.stderr);
      const decision = JSON.parse(admission.stdout);
      const brief = await runBrief(
        briefArgs(bench.path("review"), "Implement", target),
        undefined,
        { connect: tracker({ [target]: {} }).connect },
      );
      assert.equal(brief.code, 0, brief.stderr);
      assert.deepEqual(JSON.parse(fields(brief.stdout).Admission), decision);
      assert.deepEqual(decision.exception, newest);
      assert.equal(decision.state, "queued");
    });
  }
});

test("preparation does not require admission; missing or invalid execution records refuse execution", async (t) => {
  const bench = workbench(t);
  for (const stage of ["Grill", "Specification", "Tickets"]) {
    const result = await runBrief(
      briefArgs(bench.path("review"), stage, "local-preparation"),
    );
    assert.equal(result.code, 0, result.stderr);
  }
  assert.equal((await runBrief(admissionArgs(bench))).code, 1);
  const policy = executionPolicy();
  policy.lanes[0].limit = 0;
  writeExecution(bench, policy);
  const invalid = await runBrief(admissionArgs(bench));
  assert.equal(invalid.code, 1);
  assert.match(invalid.stderr, /limit/);
  policy.lanes[0].limit = 1;
  writeExecution(bench, policy);
  bench.write(
    "review/plan.md",
    planText().replace(/^\*\*Approval:.*$/m, "**Approval:** pending"),
  );
  assert.equal((await runBrief(admissionArgs(bench))).code, 1);
});

test("lane counts use the recorded limits independently, with no universal lane cap", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), prior: planText(), parallel: planText() },
  });
  const policy = executionPolicy(
    { prior: "executing", review: "executing", parallel: "executing" },
    ["prior", "review"],
    2,
  );
  policy.lanes.push({ name: "parallel", limit: 1, order: ["parallel"] });
  writeExecution(bench, policy);
  const result = await runBrief(admissionArgs(bench));
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).lane, "delivery");
  policy.lanes[0].limit = 1;
  writeExecution(bench, policy);
  assert.equal((await runBrief(admissionArgs(bench))).code, 1);
});

test("an exact work-now exception skips plan approval but retains tracker and delivery gates", async (t) => {
  const bench = workbench(t);
  bench.write(
    "review/plan.md",
    planText().replace(/^\*\*Approval:.*$/m, "**Approval:** pending"),
  );
  const policy = executionPolicy({ review: "proposed" });
  policy.exceptions.push({
    plan: "review",
    row: "urgent",
    stage: "Implement",
    target: "example/tracker#12",
    date: "2026-11-20T09:00:00Z",
    source: "inbox.md#owner-now",
  });
  writeExecution(bench, policy);
  const admission = await runBrief(
    admissionArgs(bench, "Implement", "example/tracker#12", "urgent"),
  );
  assert.equal(admission.code, 0, admission.stderr);
  const ordinary = await runBrief(admissionArgs(bench));
  assert.equal(ordinary.code, 1);
  const refused = await runBrief(
    briefArgs(bench.path("review"), "Implement", "example/tracker#12", {
      "--row": "urgent",
    }),
    undefined,
    {
      connect: tracker({ "example/tracker#12": { state: "closed" } }).connect,
    },
  );
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /closed/);
  assert.deepEqual(readdirSync(bench.path("review")).sort(), [
    "log.md",
    "plan.md",
  ]);
});

test("unrecorded occupancy and invalid exception records refuse execution", async (t) => {
  const bench = workbench(t, {
    plans: { review: planText(), unknown: planText() },
  });
  const policy = executionPolicy();
  writeExecution(bench, policy);
  const unknown = await runBrief(admissionArgs(bench));
  assert.equal(unknown.code, 1);
  assert.match(unknown.stderr, /unknown.*no execution state/);
  policy.plans.unknown = "queued";
  policy.lanes[0].order.push("unknown");
  policy.exceptions.push({
    plan: "review",
    row: "urgent",
    stage: "Implement",
    target: "example/tracker#12",
    date: "2026-11-20T09:00:00Z",
  });
  writeExecution(bench, policy);
  const unsourced = await runBrief(admissionArgs(bench));
  assert.equal(unsourced.code, 1);
  assert.match(unsourced.stderr, /exception.*source/);

  policy.exceptions[0].source = "inbox.md#owner-now";
  policy.exceptions.push({
    ...policy.exceptions[0],
    date: "2026-11-20T25:00:00Z",
  });
  writeExecution(bench, policy);
  const invalidDate = await runBrief(
    admissionArgs(bench, "Implement", "example/tracker#12", "urgent"),
  );
  assert.equal(invalidDate.code, 1);
  assert.match(invalidDate.stderr, /exception.*date/);
});

test("a generated Grill hands back only its report while readiness awaits current execution admission", async (t) => {
  const bench = workbench(t);
  git(bench.root, "add", ".");
  git(bench.root, "commit", "-qm", "Initial workbench");
  const prepared = await runBrief(
    briefArgs(bench.path("review"), "Grill", "example/tracker#12"),
    "Owner taste question; execution is withheld.\n",
    {
      connect: tracker({ "example/tracker#12": { labels: ["state:grill"] } })
        .connect,
    },
  );
  assert.equal(prepared.code, 0, prepared.stderr);
  const metadata = fields(prepared.stdout);
  assert.match(metadata.Workspace, /in the workbench, write only the report$/);
  const briefPath = git(
    bench.root,
    "ls-files",
    "--others",
    "--exclude-standard",
  );
  assert.equal(briefPath.split("\n").length, 1);
  assert.equal(readFileSync(bench.path(briefPath), "utf8"), prepared.stdout);
  // Check-only dispatch preserves the report boundary without writing any records.
  const checked = await runBrief(
    launchArgs(bench, {
      stage: "Grill",
      target: "example/tracker#12",
      checkOnly: true,
    }),
    prepared.stdout,
    { connect: tracker({ "example/tracker#12": {} }).connect },
  );
  assert.equal(checked.code, 0, checked.stderr);
  assert.equal(checked.stdout, prepared.stdout);
  git(bench.root, "add", ".");
  git(bench.root, "commit", "-qm", "Announce Grill");
  const report = metadata["Launch report"];
  writeFileSync(
    report,
    "Owner 2026-11-20: exact revision reviewed and readiness approved; execution withheld.\nPublished contract: source-05 r1. Independent review: r1 accepted.\nPending: orchestrator retains evidence, then checks admission before readiness.\n\nstatus: done\n",
  );
  assert.equal(
    git(bench.root, "ls-files", "--others", "--exclude-standard"),
    report.slice(bench.root.length + 1),
  );
  assert.equal(git(bench.root, "diff", "--name-only", "HEAD"), "");
  git(bench.root, "add", ".");
  git(bench.root, "commit", "-qm", "Return Grill evidence");
  // Fresh command processes see the report but cannot manufacture an Execution decision.
  for (let takeover = 0; takeover < 2; takeover++) {
    const result = spawnSync(
      process.execPath,
      [script, ...admissionArgs(bench)],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /missing Execution decision/);
    const execution = await runBrief(
      briefArgs(bench.path("review"), "Implement", "example/tracker#12"),
    );
    assert.equal(execution.code, 1);
    assert.match(execution.stderr, /missing Execution decision/);
    assert.equal(git(bench.root, "status", "--porcelain"), "");
  }
  writeExecution(bench, executionPolicy({ review: "executing" }));
  const admitted = await runBrief(admissionArgs(bench));
  assert.equal(admitted.code, 0, admitted.stderr);
  assert.equal(JSON.parse(admitted.stdout).allowed, true);
  assert.equal(readFileSync(report, "utf8").endsWith("status: done\n"), true);
  // An admission read never applies tracker readiness or edits the report.
  assert.equal(git(bench.root, "diff", "--name-only", "HEAD"), "index.md");
});
