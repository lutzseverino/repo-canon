// The fixture repository, pull request and landing run that the landing suites
// share. They are separate files so the test runner can run them at once.
import "./temporary-directory.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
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
import { installedValidator } from "./installed-validator.mjs";
import { fixtureGitEnvironment } from "../../scripts/support/fixture-git.mjs";

export const entry = new URL(
  "../../.agents/skills/babysit/land.mjs",
  import.meta.url,
);

export const repository = "example/repository";
export const pullUrl = `https://github.com/${repository}/pull/12`;
export const reviewUrl = `${pullUrl}#pullrequestreview-1`;
export const recordedDeclaration = "571050df339e404c5992747bc9d00ec0d45bc1aa";
export const recordedChecks =
  "old evidence · github · `pnpm validate` · declaration old";
export const deliveryMarker =
  / <!-- repo-canon:delivery-edit [0-9a-f-]{36}:[0-9a-f]{64} -->/;
export const originalBody = [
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
export function fixture(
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
  const transport = new URL("../fixtures/postern-babysit.mjs", import.meta.url);
  const harness = `
import { main } from ${JSON.stringify(pathToFileURL(target).href)};
import { fixtureFetch } from ${JSON.stringify(transport.href)};
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import timers, { setTimeout } from "node:timers/promises";
// Landing pauses three seconds between polls. Nothing here changes with time
// between two polls, so poll sooner. Every deadline keeps its real length.
const realTimeout = timers.setTimeout;
timers.setTimeout = (delay, ...rest) => realTimeout(delay === 3000 ? 100 : delay, ...rest);
syncBuiltinESMExports();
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

export const ownerReviewUrl = `${pullUrl}#pullrequestreview-2`;
export const designatedReview = (head, overrides = {}) => ({
  id: 2,
  user: { login: "example" },
  state: "APPROVED",
  commit_id: head,
  body: "Approved for merge.",
  ...overrides,
});
