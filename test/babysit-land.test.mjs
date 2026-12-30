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

const repository = "example/repository";
const pullUrl = `https://github.com/${repository}/pull/12`;
const reviewUrl = `${pullUrl}#pullrequestreview-1`;
const recordedDeclaration = "571050df339e404c5992747bc9d00ec0d45bc1aa";
const recordedChecks =
  "old evidence · github · `pnpm validate` · declaration old";
const deliveryMarker =
  / <!-- repo-canon:delivery-edit [0-9a-f-]{36}:[0-9a-f]{64} -->/;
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
  `- **Required checks:** ${recordedChecks}`,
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

/** @typedef {{
 * advance?: "none" | "disjoint" | "overlap" | "conflict",
 * setup?: Record<string, any> | ((state: any) => Record<string, any>),
 * installed?: boolean,
 * validate?: string | ((paths: Record<string, string>) => string),
 * retry?: Record<string, any> | ((state: any) => Record<string, any>),
 * maxDuration?: number,
 * ownerApproval?: string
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
    ownerApproval = "none",
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "babysit-land-fixture-"));
  const bare = join(root, "origin.git");
  const work = join(root, "work");
  const statePath = join(root, "state.json");
  const trace = join(root, "git-trace");
  const validation = join(root, "validation");
  const credentialPath = join(root, "credential");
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
  writeFileSync(credentialPath, "fixture-credential\n");
  writeFileSync(`${credentialPath}.next`, "replacement-credential\n");
  writeFileSync(
    join(commands, "gh"),
    `#!/bin/sh
[ "$*" = "auth token --hostname github.com" ] || exit 99
if [ -n "$LAND_DELAY_CREDENTIAL" ]; then
  exec sleep 30
fi
if [ -f "$LAND_CREDENTIAL.fail" ]; then
  printf '%s\\n' replacement-credential
  printf '%s\\n' fixture-credential >&2
  exit 1
fi
exec cat "$LAND_CREDENTIAL"
`,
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
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
const pathname = process.env.FAKE_GH_STATE;
const transport = fixtureFetch(pathname);
const git = (...args) => execFileSync(process.env.LAND_REAL_GIT, ["--git-dir", process.env.LAND_BARE, ...args], { encoding: "utf8" }).trim();
const rerunMetadata = (state, conclusion) => {
  const run = state.runs[0];
  run.run_attempt = 2;
  run.status = conclusion ? "completed" : "in_progress";
  run.conclusion = conclusion;
  const job = { id: 25, name: "PR metadata", run_id: run.id };
  state.attemptJobs[run.id + "/2"] = [{ body: { total_count: 1, jobs: [job] } }];
  state.checks.push({
    ...state.checks.at(-1), detailsUrl: run.html_url + "/job/25",
    status: run.status.toUpperCase(), conclusion: conclusion?.toUpperCase() ?? null,
  });
};
const argv = ${JSON.stringify(["12", head, reviewUrl, "--validate", command, "--max-duration", String(maxDuration), "--owner-approval", ownerApproval])};
process.exitCode = await main(argv, {
  fetch: async (url, options) => {
    const path = new URL(url).pathname;
    const state = JSON.parse(readFileSync(pathname, "utf8"));
    const save = () => writeFileSync(pathname, JSON.stringify(state));
    const currentCredential = readFileSync(process.env.LAND_CREDENTIAL, "utf8").trim();
    if (!currentCredential || existsSync(process.env.LAND_CREDENTIAL + ".fail") ||
        options.headers.authorization !== "Bearer " + currentCredential) {
      state.credentialMismatch = true;
      save();
      return Response.json({ message: "Stale fixture credential" }, { status: 401 });
    }
    if (state.refuseReplacement && currentCredential === "replacement-credential") {
      state.credentialRefusals = (state.credentialRefusals ?? 0) + 1;
      save();
      return Response.json({ message: "Bad credentials: fixture-credential replacement-credential" }, { status: 401 });
    }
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
        if (state.replacementPushTime) state.pushedAt = state.replacementPushTime;
      }
      state.baseCommit = state.defaultRevision = git("rev-parse", "refs/heads/main");
      save();
    }
    if (options.method === "PATCH" && state.editInterruption) {
      if (state.editInterruption === "overwritten") {
        state.body = "A concurrent edit to the summary.";
        state.bodyEdit = {
          id: "OVERWRITTEN_REVISION",
          count: 1,
          deletedAt: null,
          editedAt: "2026-12-03T10:01:00.000Z",
        };
      }
      save();
    }
    if (path.endsWith("/actions/runs") && state.bodyEdit && !state.freezeMetadata) {
      state.metadataReads = (state.metadataReads ?? 0) + 1;
      const competing = state.metadataUnrelated && state.metadataReads < 3;
      const earlier = state.earlierMetadataBody && !state.annotationReads?.length;
      const attempt = state.metadataRerun ? 2 : 1;
      const job = competing || earlier ? 23 : 23 + attempt;
      const id = (competing || earlier ? 123 : 223) + state.bodyEdit.count;
      // The earlier event's run can be created as late as the Delivery run.
      const eventAt = (earlier ? state.earlierMetadataEventAt : undefined)
        ?? state.metadataEventAt ?? state.bodyEdit.editedAt;
      const run = {
        id,
        workflow_id: 321,
        run_attempt: attempt,
        name: "PR metadata validation",
        display_title: competing ? "PR metadata validation" : "Repo Canon PR body edit " + eventAt,
        html_url: "https://github.com/example/repository/actions/runs/" + id,
        status: "completed", conclusion: state.metadataConclusion ?? "success",
        event: "pull_request_target", path: ".github/workflows/pr-metadata.yml",
        head_sha: state.metadataHead ?? state.head,
        created_at: state.metadataEventAt ?? state.bodyEdit.editedAt,
        actor: { login: "delivery-app[bot]" },
        pull_requests: [{ number: state.metadataPull ?? 12 }],
      };
      // The first observation after the edit can still show the old success.
      if ((state.metadataUnrelated || earlier || state.metadataReads >= 2) && state.runs?.[0]?.id !== run.id) {
        state.runs = [run];
        state.attemptJobs = {
          [run.id + "/" + attempt]: [{ body: { total_count: 1, jobs: [{ id: job, name: "PR metadata", run_id: run.id }] } }],
        };
        state.checks = state.checks.filter((check) => (check.context ?? check.name) !== "PR metadata");
        state.checks.push({
          __typename: "CheckRun", name: "PR metadata", status: "COMPLETED", conclusion: "SUCCESS",
          detailsUrl: run.html_url + "/job/" + job, startedAt: run.created_at,
          workflowName: run.name,
        });
        state.metadataDigests ??= {};
        // A superseded job can still have a successful check and annotation.
        if (state.metadataRerun) state.checks.push({
          ...state.checks.at(-1), detailsUrl: run.html_url + "/job/24",
        });
        if (!competing) {
          state.metadataDigests[state.metadataRerun ? 24 : job] = createHash("sha256")
            .update(JSON.stringify([12, state.head, state.title ?? "fix: fixture title", earlier ? state.earlierMetadataBody : state.body]))
            .digest("hex");
        }
        if (state.metadataUnrelatedLater) {
          const later = {
            ...run,
            id: run.id + 100,
            display_title: "PR metadata validation",
            html_url: "https://github.com/example/repository/actions/runs/" + (run.id + 100),
            created_at: new Date(Date.parse(run.created_at) + 1000).toISOString(),
          };
          state.runs.push(later);
          state.attemptJobs[later.id + "/" + attempt] = [{ body: {
            total_count: 1, jobs: [{ id: 23, name: "PR metadata", run_id: later.id }],
          } }];
          state.checks.push({
            ...state.checks.at(-1), detailsUrl: later.html_url + "/job/23", startedAt: later.created_at,
          });
        }
      }
      save();
    }
    if (path.endsWith("/annotations")) {
      const job = path.split("/").at(-2);
      state.annotationReads = [...(state.annotationReads ?? []), path];
      if (state.reviewerChangesAfterProof) {
        const { id, kind } = state.reviewerChangesAfterProof;
        if (kind === "dismiss")
          state.reviews.find((review) => review.id === id).state = "DISMISSED";
        else
          state.reviews.push({
            ...state.reviews.find((review) => review.id === id),
            id: 8,
            state: "CHANGES_REQUESTED",
            submitted_at: "2026-12-03T11:00:00Z",
          });
        delete state.reviewerChangesAfterProof;
      }
      if (state.issueLabelsAfterProof)
        state.issues = state.issueLabelsAfterProof;
      if (state.editBeforeSquash) {
        state.priorBodyEdits = [state.bodyEdit];
        state.bodyEdit = {
          ...state.bodyEdit,
          id: "FINAL_REVISION",
          count: state.bodyEdit.count + 1,
        };
        delete state.editBeforeSquash;
      }
      if (state.metadataRerunAfterProof && job === "24") {
        rerunMetadata(state, "success");
        delete state.metadataRerunAfterProof;
      }
      save();
      if (state.missingMetadataDigest)
        return Response.json([]);
      const digest = state.metadataDigests?.[job];
      if (!digest) return Response.json([]);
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
    if (query && query.includes("BabysitChecks") && state.metadataRerunOnReviewerRead && state.annotationReads?.length) {
      state.checkReadsAfterProof = (state.checkReadsAfterProof ?? 0) + 1;
      if (state.checkReadsAfterProof === 2) {
        // The merge snapshot has passed. A rerun appears on the final reviewer read.
        rerunMetadata(state, state.metadataRerunOnReviewerRead.conclusion);
      }
      save();
    }
    if (query && query.includes("BabysitChecks") && state.pendingAfterRefusal) {
      state.pendingReads = (state.pendingReads ?? 0) + 1;
      state.checks[0].state = state.pendingReads === 1 ? "EXPECTED" : "SUCCESS";
      if (state.rotateCredentialWhileWaiting && state.pendingReads === 1)
        writeFileSync(process.env.LAND_CREDENTIAL, readFileSync(process.env.LAND_CREDENTIAL + ".next"));
      if (state.pendingReads > 1) delete state.mergeChecks;
      save();
    }
    if (path.endsWith("/merge") && state.refusePending && !state.pendingAfterRefusal) {
      state.mergeChecks = "queued";
      state.pendingAfterRefusal = true;
      save();
    }
    if (state.head !== argv[1] && state.replacementChecks) {
      state.checksByHead[state.head] = state.replacementChecks;
      delete state.replacementChecks;
      save();
    }
    if (state.head !== argv[1] && state.replacementObservation && query) {
      const mode = state.replacementObservation;
      const isPull = query.includes("query PosternPullRequest(");
      const isDestination = query.includes("query BabysitPullDestination(");
      let override;
      if (isPull && (mode === "old first" || mode === "old forever")) {
        state.oldReplacementReads = (state.oldReplacementReads ?? 0) + 1;
        if (mode === "old forever" || state.oldReplacementReads === 1)
          override = { headRefOid: argv[1] };
      }
      if (isPull && mode === "platform head")
        override = { headRefOid: "a".repeat(40) };
      if (isPull && mode === "base advance" && !state.confirmationAdvanced) {
        const current = git("rev-parse", "refs/heads/main");
        const next = git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.com",
          "commit-tree", current + "^{tree}", "-p", current, "-m", "advance during confirmation");
        git("update-ref", "refs/heads/main", next, current);
        state.confirmationAdvanced = true;
      }
      if (isPull && mode === "regression" && state.reviews.length > 1)
        override = { headRefOid: argv[1] };
      if (isPull && mode === "remote head") {
        git("update-ref", "refs/heads/fixture", state.baseCommit, state.head);
        state.freezeRemote = true;
        override = { headRefOid: argv[1] };
      }
      if (isDestination && mode === "destination")
        override = { baseRef: { name: "other", target: { __typename: "Commit", oid: state.baseCommit } } };
      if (isDestination && mode === "identity")
        override = { id: "OTHER_PR" };
      if (isDestination && mode === "missing")
        override = { headRefOid: null };
      if (isDestination && mode === "remote destination") {
        git("update-ref", "refs/heads/other", state.baseCommit);
        git("symbolic-ref", "HEAD", "refs/heads/other");
      }
      save();
      if (override) {
        const response = await transport(url, options);
        const body = await response.json();
        Object.assign(body.data.repository.pullRequest, override);
        return Response.json(body);
      }
    }
    const response = await transport(url, options);
    if (state.advanceOnCarry && options.method === "POST" && path.endsWith("/reviews")) {
      const after = JSON.parse(readFileSync(pathname, "utf8"));
      const carried = after.reviews.filter((review) => review.id >= 100);
      if (after.advanceOnCarry === true || carried.length <= after.advanceOnCarry) {
        const current = git("rev-parse", "refs/heads/main");
        const next = git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.com",
          "commit-tree", current + "^{tree}", "-p", current, "-m", "advance after " + state.head);
        git("update-ref", "refs/heads/main", next, current);
      }
      // A late review of an intermediate replacement head arrives after the next carry.
      if (carried.length === after.lateFindingOnCarry) {
        after.reviews.push({
          id: 9,
          user: { login: "external-reviewer" },
          commit_id: carried[0].commit_id,
          state: "COMMENTED",
          submitted_at: "2026-12-03T11:00:00Z",
          body: "Finding: the carried change needs disposition.",
        });
        writeFileSync(pathname, JSON.stringify(after));
      }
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
        LAND_DELAY_CREDENTIAL: switchOn("delayCredential"),
        LAND_REFUSE_PUSH:
          typeof setup !== "function" && setup.refusePush
            ? String(setup.refusePush)
            : "",
        LAND_GIT_TRACE: trace,
        LAND_VALIDATION: validation,
        LAND_CREDENTIAL: credentialPath,
      },
    });
  const first = land();
  assert.ifError(first.error);
  if (retry) {
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    const changes = typeof retry === "function" ? retry(state) : retry;
    writeFileSync(statePath, JSON.stringify({ ...state, ...changes }));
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

const ownerReviewUrl = `${pullUrl}#pullrequestreview-2`;
const designatedReview = (head, overrides = {}) => ({
  id: 2,
  user: { login: "example" },
  state: "APPROVED",
  commit_id: head,
  body: "Approved for merge.",
  ...overrides,
});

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
