import "./helpers/temporary-directory.mjs";
import { contractFacts } from "./helpers/contract-facts.mjs";
// Exercise the published contract seams; this suite deliberately knows no host
// frame/state format. Inert host-marker examples are opaque payloads only.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { pathToFileURL } from "node:url";
import { installedValidator } from "./helpers/installed-validator.mjs";
import * as current from "../vendor/repo-canon/validate-issue-contract.mjs";
const installedReader = installedValidator(
  { after },
  "vendor/repo-canon/validate-issue-contract.mjs",
);
const installed = await import(pathToFileURL(installedReader).href);
import {
  attestationPayload,
  reviewAttestationLine,
  reviewAttestationMarker,
} from "../scripts/issue-contract-sources.mjs";
import {
  bot,
  completeAgentBrief,
  featureBody,
} from "./helpers/issue-contracts.mjs";

// The posting recipe: fence AND escape recognition syntax, since some supported
// evidence readers inspect raw lines even inside Markdown fences.
const escaped = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("#", "&#35;");
const example = (value) => {
  const fence = "`".repeat(
    Math.max(
      3,
      ...[...value.matchAll(/`+/g)].map((match) => match[0].length + 1),
    ),
  );
  return `\n\n${fence}text\n${escaped(value)}\n${fence}\n`;
};
const collapsed = (value) =>
  `<details>\n<summary>Prior observations</summary>\n\n${value}\n\n</details>`;
const brief = {
  id: 12,
  node_id: "C12",
  body: completeAgentBrief,
  updated_at: "2026-11-08T00:00:00Z",
  user: { login: "triager" },
};
const ordinary = (body, login = "operator") => ({
  id: 30,
  node_id: "C30",
  body,
  updated_at: "2026-11-09T00:00:00Z",
  user: { login },
});
function snapshot(comments) {
  return {
    repository: "example/repository",
    event: { kind: "commentCreated", actor: { login: "operator" } },
    issue: {
      number: 42,
      node_id: "I42",
      state: "open",
      body: featureBody,
      labels: [],
    },
    comments,
    sourceEdits: {
      I42: { id: "created:I42", editedAt: null },
      ...Object.fromEntries(
        comments.map(({ node_id }) => [
          node_id,
          { id: `created:${node_id}`, editedAt: null },
        ]),
      ),
    },
    evaluatedAt: "2026-11-10T00:00:00Z",
    blockedBy: [],
    parent: null,
    issueEvents: [],
    permissions: {},
    bodyRevision: { id: "I42", lastEditedAt: null },
    seamsBoundary: {
      tag: "v99.0.0",
      commit: "c".repeat(40),
      publishedAt: "2026-11-10T00:00:00Z",
    },
    supersession: { unfated: [] },
    repositoryLabels: [],
  };
}
const reviewLine = reviewAttestationLine({
  repository: "example/repository",
  issue: "I42",
  run: "review-7",
  revision: `sha256:${"a".repeat(64)}`,
  source: { type: "issue-body", editedAt: null },
});
const payloads = [
  completeAgentBrief,
  `\`\`\`md\n${completeAgentBrief}\n\`\`\`\nAgent Brief\n-----------`,
  "## What to build\n\nA copied ticket.\n\n## Acceptance criteria\n\n- [ ] Copied",
  reviewLine,
  '<!-- repo-canon:triage-attestation {"run":"copied"} -->',
  '<!-- example:result {"run":"copied","outcome":"done"} -->',
  '<!-- example:hold {"reason":"copied"} -->',
  '<!-- example:action {"recipient":"copied"} -->',
];

const postingGuide = installedValidator(
  { after },
  ".agents/skills/writing-for-agents/POSTING-CHECK.md",
);
const command = /```sh\n([^\n]+)\n```/.exec(
  readFileSync(postingGuide, "utf8"),
)?.[1];
assert.ok(command, "The installed guide must have a shell command");
const [executable, script, ...inputs] = command.split(/\s+/);
const postingScript = installedValidator({ after }, script);
const historicalReview = JSON.parse(
  readFileSync(
    new URL(
      "./fixtures/issue-contract-review-attestation.json",
      import.meta.url,
    ),
    "utf8",
  ),
).cases;

function postingSnapshots(name) {
  const { snapshot: earlier, state } = historicalReview.find(
    (entry) => entry.name === name,
  );
  const before = {
    ...earlier,
    evaluatedAt: "2026-11-18T00:00:00Z",
    sourceEdits: {
      [earlier.bodyRevision.id]: {
        id: `created:${earlier.bodyRevision.id}`,
        editedAt: null,
      },
      ...earlier.sourceEdits,
    },
  };
  const draft = ordinary(
    `✅ **Hand summary**\n\n${collapsed(example(before.comments[0].body))}`,
  );
  draft.created_at = draft.updated_at = before.evaluatedAt;
  const proposed = {
    ...before,
    comments: [...before.comments, draft],
    sourceEdits: {
      ...before.sourceEdits,
      [draft.node_id]: { id: `created:${draft.node_id}`, editedAt: null },
    },
  };
  return { before, proposed, state };
}

function runPostingCheck(
  directory,
  before,
  proposed,
  reader = installedReader,
) {
  const beforePath = join(directory, "before.json");
  const proposedPath = join(directory, "after.json");
  writeFileSync(beforePath, JSON.stringify(before));
  writeFileSync(proposedPath, JSON.stringify(proposed));
  const paths = {
    "/absolute/reader/vendor/repo-canon/validate-issue-contract.mjs": reader,
    "/absolute/before.json": beforePath,
    "/absolute/after.json": proposedPath,
  };
  const run = spawnSync(
    executable,
    [postingScript, ...inputs.map((input) => paths[input] ?? input)],
    { encoding: "utf8", timeout: 10_000 },
  );
  assert.ifError(run.error);
  return run;
}

function postingDirectory(t) {
  const directory = mkdtempSync(join(tmpdir(), "repo-canon-posting-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

const awaitingReview =
  "v2: a native body-mode ticket without an attestation awaits review";
const grantedReview =
  "v4 over v2: a native body-mode ticket's factory readiness is approved";
for (const [fixture, grantStatus] of [
  [awaitingReview, "absent"],
  [grantedReview, "current"],
]) {
  test(`the installed posting command preserves a v5 ticket when the grant is ${grantStatus}`, (t) => {
    const { before, proposed } = postingSnapshots(fixture);
    if (grantStatus === "current") {
      const draft = proposed.comments.at(-1);
      before.comments = [
        ...before.comments,
        { ...draft, body: "Prior discussion." },
      ];
      before.sourceEdits = {
        ...before.sourceEdits,
        [draft.node_id]: { id: `created:${draft.node_id}`, editedAt: null },
      };
      draft.updated_at = "2026-11-18T00:00:01Z";
      proposed.evaluatedAt = draft.updated_at;
      proposed.sourceEdits[draft.node_id] = {
        id: "edit:C30",
        editedAt: draft.updated_at,
      };
    }
    const verdict = (input) =>
      installed.issueContractResult([
        { user: bot, body: installed.decideIssueContract(input).feedback.body },
      ]).state;
    assert.equal(verdict(before).grant.status, grantStatus);
    assert.notEqual(
      verdict(proposed).observation.digest,
      verdict(before).observation.digest,
    );
    const run = runPostingCheck(postingDirectory(t), before, proposed);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^PASS: selection and authority preserved/m);
  });
}

// Replay published verdicts so CI can cover the older wire shape in a shallow
// checkout. Notice selection and verdict decoding still use the real reader.
function replayReader(directory) {
  const path = join(directory, "replay.mjs");
  writeFileSync(
    path,
    `export { issueContractResult } from ${JSON.stringify(pathToFileURL(installedReader).href)};
export function decideIssueContract({ feedback }) { return { feedback }; }
`,
  );
  return path;
}

function feedbackWithState(state, commentId = 13) {
  return {
    commentId,
    body: `<!-- repo-canon:issue-contract-feedback -->\n<!-- repo-canon:issue-contract-state ${JSON.stringify(state)} -->`,
  };
}

test("the installed posting command accepts published older verdicts and rejects changed legacy authority", (t) => {
  const directory = postingDirectory(t);
  const reader = replayReader(directory);
  for (const fixture of [awaitingReview, grantedReview]) {
    const { before, proposed, state } = postingSnapshots(fixture);
    before.feedback = feedbackWithState(state);
    proposed.feedback = feedbackWithState({
      ...state,
      evaluatedAt: proposed.evaluatedAt,
    });
    const run = runPostingCheck(directory, before, proposed, reader);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^PASS: selection and authority preserved/m);
  }
  const { before, proposed, state } = postingSnapshots(grantedReview);
  before.feedback = feedbackWithState(state);
  proposed.feedback = feedbackWithState({
    ...state,
    factoryReview: { ...state.factoryReview, run: "another-review" },
  });
  const run = runPostingCheck(directory, before, proposed, reader);
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /AssertionError.*factoryReview/);
});

/** @type {[string, (snapshot: any) => void, RegExp][]} */
const verdictChanges = [
  [
    "the selected source",
    (snapshot) => {
      snapshot.issue.body += "\n\nDocument cache eviction.";
    },
    /AssertionError.*contract/,
  ],
  [
    "the readiness application",
    (snapshot) => {
      snapshot.issueEvents.at(-1).id = 999;
    },
    /AssertionError.*grant/,
  ],
  [
    "an absent verdict",
    (snapshot) => {
      delete snapshot.evaluatedAt;
    },
    /Reader must return a contract state/,
  ],
  [
    "an absent feedback result",
    (snapshot) => {
      snapshot.issue.state = "closed";
    },
    /Reader must return feedback and its destination/,
  ],
];
for (const [name, change, error] of verdictChanges) {
  test(`the installed posting command rejects ${name}`, (t) => {
    const { before, proposed } = postingSnapshots(grantedReview);
    const changed = structuredClone(proposed);
    change(changed);
    const run = runPostingCheck(postingDirectory(t), before, changed);
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, error);
  });
}

/** @type {[string, (snapshot: any) => void, RegExp][]} */
const evidenceChanges = [
  [
    "draft evidence",
    (proposed) => {
      const draft = proposed.comments.at(-1);
      draft.user = bot;
      draft.body = proposed.feedback.body;
    },
    /An ordinary draft cannot be validator evidence/,
  ],
  [
    "a changed notice",
    (proposed) => {
      proposed.comments.shift();
    },
    /The selected validator notice must stay intact/,
  ],
  [
    "a changed feedback destination",
    (proposed) => {
      proposed.feedback.commentId = 31;
    },
    /The validator must keep its feedback destination/,
  ],
];
for (const [name, change, error] of evidenceChanges) {
  test(`the installed posting command rejects ${name}`, (t) => {
    const directory = postingDirectory(t);
    const { before, proposed } = postingSnapshots(grantedReview);
    before.feedback = installed.decideIssueContract(before).feedback;
    proposed.feedback = installed.decideIssueContract(proposed).feedback;
    change(proposed);
    const run = runPostingCheck(
      directory,
      before,
      proposed,
      replayReader(directory),
    );
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, error);
  });
}

for (const { name, reader } of [
  { name: "authored", reader: current },
  { name: "installed", reader: installed },
]) {
  const state = (comments) =>
    contractFacts(
      reader.issueContractResult([
        {
          user: bot,
          body: reader.decideIssueContract(snapshot(comments)).feedback.body,
        },
      ]).state,
    );
  test(`${name}: raw Brief inside plain details is a competing source`, () => {
    const before = state([brief]);
    assert.equal(before.source.id, "12");
    const after = state([
      brief,
      ordinary(`✅ **Hand summary**\n\n${collapsed(completeAgentBrief)}`),
    ]);
    assert.notEqual(after.revision, before.revision);
    assert.equal(after.status, "needs-attention");
  });
  test(`${name}: safe run and hand examples preserve the selected revision without granting readiness`, () => {
    const before = state([brief]);
    for (const heading of ["Run result", "Hand summary"]) {
      for (const payload of payloads) {
        const after = state([
          brief,
          ordinary(`✅ **${heading}**\n\n${collapsed(example(payload))}`),
        ]);
        assert.equal(after.source.id, "12");
        assert.equal(after.revision, before.revision);
        assert.equal(after.status, "awaiting-review");
        assert.equal(after.label, null);
      }
    }
  });
  test(`${name}: escaped validator result cannot replace genuine standalone evidence even under its trusted author`, () => {
    const decision = reader.decideIssueContract(snapshot([brief]));
    const notice = { id: 20, user: bot, body: decision.feedback.body };
    const expected = reader.issueContractResult([notice]);
    const safe = ordinary(collapsed(example(notice.body)), bot.login);
    assert.equal(reader.issueContractResult([safe]).comment, null);
    assert.deepEqual(reader.issueContractResult([notice, safe]), expected);
    const copied = ordinary(notice.body);
    assert.deepEqual(reader.issueContractResult([notice, copied]), expected);
  });
}

test("escaped review evidence has no raw attestation; a separate genuine line still decodes", () => {
  const genuine = attestationPayload(reviewLine, reviewAttestationMarker);
  assert.ok(genuine);
  assert.equal(
    attestationPayload(collapsed(example(reviewLine)), reviewAttestationMarker),
    null,
  );
  // A fence alone does not contain a raw-line attestation reader.
  assert.deepEqual(
    attestationPayload(
      `\`\`\`\n${reviewLine}\n\`\`\``,
      reviewAttestationMarker,
    ),
    genuine,
  );
});
