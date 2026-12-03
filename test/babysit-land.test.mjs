import "./helpers/temporary-directory.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installedValidator } from "./helpers/installed-validator.mjs";
import { fixtureGitEnvironment } from "../scripts/support/fixture-git.mjs";

const entry = new URL("../.agents/skills/babysit/land.mjs", import.meta.url);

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

const repository = "example/repository";
const pullUrl = `https://github.com/${repository}/pull/12`;
const reviewUrl = `${pullUrl}#pullrequestreview-1`;
const originalBody = [
  "## Summary",
  "Original description.  ",
  "```markdown",
  "### Delivery",
  "- **Findings:** This is sample text.",
  "```",
  "",
  "## Evidence",
  "",
  "### Delivery",
  "",
  "- **Head:** old head",
  "- **Required checks:** old evidence · github · `pnpm validate` · declaration old",
  "- **Validation:** Existing validation passed.  ",
  "- **Findings:** Keep this finding byte for byte.  ",
  "- **Internal review:** Holding review linked separately.",
  "",
  "## Merge Danger",
  "**Door:** two-way",
  "",
  "**Blast Radius:** fixture",
  "",
  "## Related issue",
  "",
  "Direct change: Mechanical delivery fixture.",
].join("\r\n");

/** @typedef {{
 * advance?: "none" | "disjoint" | "overlap" | "conflict",
 * setup?: Record<string, any> | ((state: any) => Record<string, any>),
 * installed?: boolean,
 * validate?: string | ((paths: Record<string, string>) => string),
 * retry?: Record<string, any>,
 * maxDuration?: number
 * }} FixtureOptions
 */
/** @param {import("node:test").TestContext} t @param {FixtureOptions} [options] */
function fixture(
  t,
  {
    advance = "disjoint",
    setup = {},
    installed = false,
    validate,
    retry,
    maxDuration = 22,
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "babysit-land-fixture-"));
  const bare = join(root, "origin.git");
  const work = join(root, "work");
  const statePath = join(root, "state.json");
  const trace = join(root, "git-trace");
  const validation = join(root, "validation");
  const commands = join(root, "bin");
  mkdirSync(commands);
  const target = installed
    ? installedValidator(t, ".agents/skills/babysit/land.mjs")
    : fileURLToPath(entry);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  const env = fixtureGitEnvironment({
    GIT_AUTHOR_DATE: "2026-12-03T08:30:00Z",
    GIT_COMMITTER_DATE: "2026-12-03T08:30:00Z",
  });
  const gitAt = (cwd, ...args) =>
    execFileSync(realGit, args, {
      cwd,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 5000,
    }).trim();
  gitAt(root, "init", "-q", "--bare", "-b", "main", bare);
  gitAt(root, "clone", "-q", bare, work);
  gitAt(work, "config", "user.name", "Fixture");
  gitAt(work, "config", "user.email", "fixture@example.com");
  function commit(path, contents, message) {
    writeFileSync(join(work, path), contents);
    gitAt(work, "add", path);
    gitAt(work, "commit", "-qm", message);
    return gitAt(work, "rev-parse", "HEAD");
  }
  const base = commit("feature", "one\ntwo\nthree\nfour\nfive\n", "base");
  gitAt(work, "checkout", "-qb", "fixture");
  const head = commit(
    "feature",
    "reviewed\ntwo\nthree\nfour\nfive\n",
    "PR change",
  );
  gitAt(work, "push", "-q", "origin", "fixture");
  gitAt(work, "checkout", "-q", "main");
  const tip =
    advance === "conflict"
      ? commit("feature", "conflict\ntwo\nthree\nfour\nfive\n", "base conflict")
      : advance === "overlap"
        ? commit("feature", "one\ntwo\nthree\nfour\nbase\n", "base overlap")
        : advance === "disjoint"
          ? commit("unrelated", "new base\n", "independent base advance")
          : base;
  gitAt(work, "push", "-q", "origin", "main");
  gitAt(work, "checkout", "-q", "fixture");
  writeFileSync(join(work, "feature"), "staged fixture\n");
  gitAt(work, "add", "feature");
  writeFileSync(join(work, "feature"), "unstaged fixture\n");
  writeFileSync(join(work, "untracked"), "untracked fixture\n");
  const dirty = gitAt(work, "status", "--porcelain");

  writeFileSync(
    join(commands, "git"),
    `#!/bin/sh
if [ "$1 $2" = "remote get-url" ]; then
  printf '%s\\n' https://github.com/${repository}.git
  exit
fi
printf '%s\\n' "$*" >> "$LAND_GIT_TRACE"
if [ "$1" = "fetch" ] && [ -n "$LAND_DELAY_FETCH" ]; then
  exec sleep 30
fi
if [ "$1" = "push" ] && [ -n "$LAND_REFUSE_PUSH" ]; then
  if [ "$LAND_REFUSE_PUSH" = ssh ]; then
    printf '%s\\n' "ERROR: Permission to example/repository.git denied to app-user." >&2
  else
    printf '%s\\n' "remote: Write access to repository not granted (403)." >&2
  fi
  exit 128
fi
exec "${realGit}" "$@"
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(commands, "gh"),
    "#!/bin/sh\nprintf '%s\\n' fixture-credential\n",
    { mode: 0o755 },
  );
  const hold = [
    "✅ **Round 1 holds: no findings.**",
    "",
    "**Standards** ✅ Pass · **Spec** ✅ Pass",
    "",
    `<sub>Generated by AI · round 1 · head ${head}</sub>`,
  ].join("\n");
  const passing = ["CI", "PR metadata"].map((context) => ({
    __typename: "StatusContext",
    context,
    state: "SUCCESS",
    targetUrl: `${pullUrl}/checks`,
  }));
  const defaults = {
    head,
    testedBase: base,
    defaultRevision: tip,
    baseCommit: tip,
    body: originalBody,
    reviews: [
      {
        id: 1,
        user: { login: "agent" },
        commit_id: head,
        state: "COMMENTED",
        body: hold,
      },
    ],
    reviewConfiguration: {
      requiredChecks: { version: 1, checks: ["CI", "PR metadata"] },
    },
    committedAt: "2026-12-03T08:30:00Z",
    checks: passing,
    bodyEditor: { __typename: "Bot", login: "delivery-app" },
    traceRequests: true,
  };
  writeFileSync(
    statePath,
    JSON.stringify({
      ...defaults,
      ...(typeof setup === "function" ? setup(defaults) : setup),
    }),
  );

  const command =
    typeof validate === "function"
      ? validate({ bare, base, head, tip, validation, root })
      : (validate ?? 'git rev-parse HEAD > "$LAND_VALIDATION"');
  const transport = new URL("./fixtures/postern-babysit.mjs", import.meta.url);
  const harness = `
import { main } from ${JSON.stringify(pathToFileURL(target).href)};
import { fixtureFetch } from ${JSON.stringify(transport.href)};
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
const pathname = process.env.FAKE_GH_STATE;
const transport = fixtureFetch(pathname);
const git = (...args) => execFileSync(process.env.LAND_REAL_GIT, ["--git-dir", process.env.LAND_BARE, ...args], { encoding: "utf8" }).trim();
const argv = ${JSON.stringify(["12", head, reviewUrl, "--validate", command, "--max-duration", String(maxDuration)])};
process.exitCode = await main(argv, {
  fetch: async (url, options) => {
    const path = new URL(url).pathname;
    const state = JSON.parse(readFileSync(pathname, "utf8"));
    const save = () => writeFileSync(pathname, JSON.stringify(state));
    const query = path === "/graphql" && JSON.parse(options.body).query;
    if (state.delayRequest &&
      \`\${options.method} \${path}\`.includes(state.delayRequest)) {
      state.delayed = options.method;
      save();
      await setTimeout(30000, undefined, { signal: options.signal });
    }
    if (!state.pullRequestState && !state.freezeRemote) {
      const current = git("rev-parse", "refs/heads/fixture");
      if (current !== state.head) {
        state.head = current;
        state.testedBase = git("merge-base", "refs/heads/main", current);
      }
      state.baseCommit = state.defaultRevision = git("rev-parse", "refs/heads/main");
      save();
    }
    if (path.endsWith("/actions/runs") && state.bodyEdit && !state.freezeMetadata) {
      state.metadataReads = (state.metadataReads ?? 0) + 1;
      const competing = state.metadataUnrelated;
      const job = competing ? 23 : 24;
      const id = (competing ? 123 : 223) + state.bodyEdit.count;
      const run = {
        id,
        workflow_id: 321,
        run_attempt: 1,
        name: "PR metadata validation",
        html_url: "https://github.com/example/repository/actions/runs/" + id,
        status: "completed", conclusion: "success",
        event: "pull_request_target", path: ".github/workflows/pr-metadata.yml",
        head_sha: state.head, created_at: state.bodyEdit.editedAt,
        actor: { login: "delivery-app[bot]" },
        pull_requests: [{ number: 12 }],
      };
      // The first observation after the edit can still show the old success.
      if (state.metadataReads >= 2 && state.runs?.[0]?.id !== run.id) {
        state.runs = [run];
        state.attemptJobs = {
          [run.id + "/1"]: [{ body: { total_count: 1, jobs: [{ id: job, name: "PR metadata", run_id: run.id }] } }],
        };
        state.checks = state.checks.filter((check) => (check.context ?? check.name) !== "PR metadata");
        state.checks.push({
          __typename: "CheckRun", name: "PR metadata", status: "COMPLETED", conclusion: "SUCCESS",
          detailsUrl: run.html_url + "/job/" + job, startedAt: run.created_at,
          workflowName: run.name,
        });
      }
      save();
    }
    if (path.endsWith("/annotations")) {
      state.annotationReads = [...(state.annotationReads ?? []), path];
      if (path.endsWith("/23/annotations")) {
        save();
        return Response.json([]);
      }
      save();
      const digest = createHash("sha256")
        .update(JSON.stringify([12, state.head, state.title ?? "fix: fixture title", state.body]))
        .digest("hex");
      return Response.json([{
        title: "Repo Canon PR metadata body edit",
        annotation_level: "notice",
        message: state.wrongMetadataDigest ? "0".repeat(64) : digest,
      }]);
    }
    if (query && query.includes("BabysitDeliveryRevision") && state.changeDestinationOnFinalRevision && state.annotationReads?.length) {
      state.revisionsAfterProof = (state.revisionsAfterProof ?? 0) + 1;
      if (state.revisionsAfterProof === 1) state.defaultBranch = "advanced";
      save();
    }
    if (query && query.includes("BabysitChecks") && state.pendingAfterRefusal) {
      state.pendingReads = (state.pendingReads ?? 0) + 1;
      state.checks[0].state = state.pendingReads === 1 ? "EXPECTED" : "SUCCESS";
      if (state.pendingReads > 1) delete state.mergeChecks;
      save();
    }
    if (path.endsWith("/merge") && state.refusePending && !state.pendingAfterRefusal) {
      state.mergeChecks = "queued";
      state.pendingAfterRefusal = true;
      save();
    }
    const response = await transport(url, options);
    if (state.advanceOnCarry && options.method === "POST" && path.endsWith("/reviews")) {
      const current = git("rev-parse", "refs/heads/main");
      const next = git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.com",
        "commit-tree", current + "^{tree}", "-p", current, "-m", "advance after " + state.head);
      git("update-ref", "refs/heads/main", next, current);
    }
    return response;
  },
});`;
  const switchOn = (name) =>
    typeof setup !== "function" && setup[name] ? "1" : "";
  const land = () =>
    spawnSync(process.execPath, ["--input-type=module", "-e", harness], {
      cwd: work,
      encoding: "utf8",
      timeout: (maxDuration + 8) * 1000,
      env: {
        ...env,
        PATH: `${commands}:${process.env.PATH}`,
        FAKE_GH_STATE: statePath,
        LAND_BARE: bare,
        LAND_REAL_GIT: realGit,
        LAND_DELAY_FETCH: switchOn("delayFetch"),
        LAND_REFUSE_PUSH:
          typeof setup !== "function" && setup.refusePush
            ? String(setup.refusePush)
            : "",
        LAND_GIT_TRACE: trace,
        LAND_VALIDATION: validation,
      },
    });
  const first = land();
  assert.ifError(first.error);
  if (retry) {
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    writeFileSync(statePath, JSON.stringify({ ...state, ...retry }));
  }
  const result = retry ? land() : first;
  assert.ifError(result.error);
  assert.equal(gitAt(work, "rev-parse", "HEAD"), head);
  assert.equal(gitAt(work, "status", "--porcelain"), dirty);
  assert.equal(
    readFileSync(join(work, "feature"), "utf8"),
    "unstaged fixture\n",
  );
  assert.equal(gitAt(work, "show", ":feature"), "staged fixture");
  assert.equal(
    readFileSync(join(work, "untracked"), "utf8"),
    "untracked fixture\n",
  );
  assert.equal(
    gitAt(work, "worktree", "list", "--porcelain").match(/^worktree /gm).length,
    1,
  );
  assert.equal(result.stdout.trimEnd().split("\n").length, 1, result.stderr);
  return {
    ...result,
    first,
    head,
    tip,
    replacement: gitAt(
      root,
      "--git-dir",
      bare,
      "rev-parse",
      "refs/heads/fixture",
    ),
    state: JSON.parse(readFileSync(statePath, "utf8")),
    gitTrace: existsSync(trace) ? readFileSync(trace, "utf8") : "",
    validated: existsSync(validation)
      ? readFileSync(validation, "utf8").trim()
      : undefined,
  };
}

test("installed landing validates a replacement, leases the push, refreshes Delivery and merges its exact bytes", (t) => {
  const result = fixture(t, { installed: true });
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
      "old evidence · github · `pnpm validate` · declaration old",
      `[CI](<${pullUrl}/checks>) passed, [PR metadata](<${pullUrl}/checks>) passed · github · \`pnpm validate\` · declaration ${result.tip}`,
    )
    .replace(
      "Existing validation passed.  ",
      `Existing validation passed.  \r\n  Patch identity verified for this branch update and local validation (\`git rev-parse HEAD > "$LAND_VALIDATION"\`) passed on ${replacement}.`,
    );
  assert.match(state.body, / <!-- repo-canon:delivery-edit [0-9a-f-]{36} -->/);
  assert.equal(
    state.body.replace(/ <!-- repo-canon:delivery-edit [0-9a-f-]{36} -->/, ""),
    expected,
  );
  assert.equal(state.reviews.length, 2);
  assert.equal(state.reviews[1].commit_id, replacement);
  assert.match(
    state.reviews[1].body,
    /non-overlapping advance and unchanged full patch/,
  );
  assert.equal(state.emitted, undefined);
  assert.ok(state.metadataReads >= 2);
});

test("a settled same-second non-edit pass ends delivery without body proof", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { metadataUnrelated: true },
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /settled without proof of the current Delivery body/,
  );
  assert.deepEqual(result.state.annotationReads, [
    "/repos/example/repository/check-runs/23/annotations",
  ]);
  assert.equal(result.state.merge, undefined);
  assert.match(result.state.body, / · github · `pnpm validate` · declaration /);
  assert.doesNotMatch(result.state.body, /LAND_VALIDATION/);
});

test("a completed check with the wrong body digest ends delivery", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { wrongMetadataDigest: true },
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(
    result.stdout,
    /settled without proof of the current Delivery body/,
  );
  assert.equal(result.state.annotationReads.length, 1);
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
      setup: { freezeMetadata: true },
      retry: { freezeMetadata: !proofArrives, metadataReads: 1 },
      maxDuration: proofArrives ? 10 : 4,
    });
    assert.equal(result.first.status, 6, result.first.stdout);
    assert.equal(result.status, proofArrives ? 0 : 6, result.stdout);
    assert.equal(result.state.bodyEdit.count, 1);
    if (proofArrives) {
      assert.equal(result.state.merge.body, result.state.body);
      assert.ok(result.state.annotationReads.length);
    } else assert.equal(result.state.merge, undefined);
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

test("uses a typed pending check to continue after GitHub refuses merge", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: { refusePending: true },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^merged /);
  assert.equal(result.state.pendingAfterRefusal, true);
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
    3,
    /Rebase conflicts in feature/,
    "owner",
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
    "an unresolved owner question",
    {
      setup: {
        comments: [
          {
            login: "agent",
            body: "👤 **Owner decision required**",
            createdAt: "2026-12-03T08:30:00Z",
          },
          {
            login: "owner",
            association: "OWNER",
            body: "A separate note about the test environment.",
            createdAt: "2026-12-03T08:31:00Z",
          },
        ],
      },
    },
    3,
    /has an owner question/,
    "owner",
  ],
  [
    "a contract's designation without approval",
    {
      advance: "none",
      setup: {
        closes: [44],
        bodies: {
          44: "## What to build\n\nThe owner must approve this PR before merge.",
        },
        issues: { 44: ["state:ready"] },
      },
    },
    3,
    /Record the owner-review designation/,
    "owner",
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

const prComment = (body, association = "CONTRIBUTOR") => ({
  login: association === "OWNER" ? "owner" : "agent",
  createdAt: "2026-12-03T08:31:00Z",
  association,
  body,
});
const issueUrl = `https://github.com/${repository}/issues/44`;

test("the selected direct contract supersedes an older Agent Brief's designation", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      closes: [44],
      bodies: { 44: "## What to build\n\nFix the regression." },
      issueComments: {
        44: [
          prComment(
            "## Agent Brief\n\nThe owner must approve this PR before merge.",
          ),
        ],
      },
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

for (const response of ["separate note", "link only", "answer"]) {
  test(`a linked issue question with an owner response of ${response} and no factory state label`, (t) => {
    const answered = response === "answer";
    const result = fixture(t, {
      advance: "none",
      setup: {
        closes: [44],
        bodies: { 44: "## What to build\n\nFix the regression." },
        issueComments: {
          44: [
            prComment("👤 **Which version may we use?** · @owner"),
            prComment(
              answered
                ? `Use v2. [Question](${issueUrl}#issuecomment-1)`
                : response === "link only"
                  ? `[Use v2.](${issueUrl}#issuecomment-1)`
                  : "A separate note about the tools.",
              "OWNER",
            ),
          ],
        },
      },
    });
    assert.equal(
      result.status,
      answered ? 0 : 3,
      result.stdout + result.stderr,
    );
    if (!answered)
      assert.match(result.stdout, /Issue #44 has an owner question/);
  });
}

test("a settled grill's factory action and general gate criterion do not designate owner review", (t) => {
  const result = fixture(t, {
    advance: "none",
    setup: {
      closes: [44],
      issues: { 44: ["state:ready"] },
      bodies: {
        44: "## What to build\n\nDeliver the change.\n\n## Acceptance criteria\n\n- [ ] Designated owner review and renewed approval after every head change remain current-head requirements.",
      },
      issueComments: {
        44: [
          prComment("👤 **Which version may we use?** · @owner"),
          prComment(
            '👤 **@owner, which version may we use?** The factory waits in `state:grill` for an answer.\n<!-- scriptorium:action {"run":42,"occasion":"stop:factory-run"} -->',
          ),
          prComment(
            `✅ **Grill settled: use v2**\n\nAnswering the [version question](${issueUrl}#issuecomment-1).`,
            "OWNER",
          ),
        ],
      },
    },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

for (const link of ["markdown", "shorthand", "closing reference"]) {
  test(`a cross-repository ${link} reads the linked issue with the same number`, (t) => {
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
        linkedIssues: {
          [`/repos/${linked}/issues/44`]: {
            comments: [prComment("👤 **Which version may we use?** · @owner")],
          },
        },
      }),
    });
    assert.equal(result.status, 3, result.stdout);
    assert.ok(result.stdout.includes(`${url}#issuecomment-1`), result.stdout);
    assert.ok(
      !result.state.requests.some((request) =>
        request.includes(`/repos/${repository}/issues/44`),
      ),
    );
    assert.equal(result.state.merge, undefined);
  });
}

test("landing reads the selected external contract for a designation", (t) => {
  const linked = "elsewhere/contracts";
  const result = fixture(t, {
    advance: "none",
    setup: ({ body }) => ({
      body: body.replace(
        "Direct change: Mechanical delivery fixture.",
        `Part of ${linked}#44`,
      ),
      linkedRepositories: { [linked]: linked },
      linkedIssues: {
        [`/repos/${linked}/issues/44`]: {
          body: "## What to build\n\nThe owner must approve this PR before merge.",
        },
      },
    }),
  });
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stdout, /Record the owner-review designation/);
  assert.equal(result.state.merge, undefined);
});

const designatedReview = (head) => ({
  id: 2,
  user: { login: "owner" },
  author_association: "OWNER",
  state: "APPROVED",
  commit_id: head,
  body: "Approved for merge.",
});
const approvalRecord = (head) =>
  prComment(
    `Owner approval source: ${pullUrl}#pullrequestreview-2.\n\nApproved current head: ${head}.`,
  );

for (const recorded of [false, true]) {
  test(`an owner approval ${recorded ? "with" : "without"} a matching delivery record`, (t) => {
    const result = fixture(t, {
      advance: "none",
      setup: ({ reviews, head }) => ({
        closes: [44],
        bodies: {
          44: "## What to build\n\nThe owner must approve this PR before merge.",
        },
        comments: [
          prComment(`Owner review is required by the [contract](${issueUrl}).`),
          ...(recorded ? [approvalRecord(head)] : []),
        ],
        reviews: [...reviews, designatedReview(head)],
      }),
    });
    assert.equal(
      result.status,
      recorded ? 0 : 3,
      result.stdout + result.stderr,
    );
    if (!recorded)
      assert.match(
        result.stdout,
        /owner approval is required on the exact current head/,
      );
  });
}

test("an older owner approval does not authorize the replacement head", (t) => {
  const result = fixture(t, {
    setup: ({ reviews, head, body }) => ({
      body: body.replace(
        "- **Internal review:**",
        "- **Owner review:** Required.\r\n- **Internal review:**",
      ),
      comments: [
        prComment(
          `Owner review is required by [the handoff](${pullUrl}#delivery).`,
        ),
        approvalRecord(head),
      ],
      reviews: [...reviews, designatedReview(head)],
    }),
  });
  assert.equal(result.status, 3, result.stdout + result.stderr);
  assert.match(result.stdout, /approval is required on the exact current head/);
  assert.notEqual(result.replacement, result.head);
  assert.equal(result.state.merge, undefined);
  assert.equal(result.state.reviews.length, 3);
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

test("an older review request or a pending external review cannot carry", (t) => {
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
    }),
  });
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /Required external review is incomplete/);
  assert.equal(result.replacement, result.head);
  assert.equal(result.state.emitted, undefined);
});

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
