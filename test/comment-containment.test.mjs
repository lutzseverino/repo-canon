import "./helpers/temporary-directory.mjs";
import { contractFacts } from "./helpers/contract-facts.mjs";
// Exercise the published contract seams; this suite deliberately knows no host
// frame/state format. Inert host-marker examples are opaque payloads only.
import assert from "node:assert/strict";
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
