#!/usr/bin/env node

import { execFixtureGit } from "./support/fixture-git.mjs";
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  actionsValidatorLogin,
  decideIssueContract,
  issueContractResult,
} from "../vendor/repo-canon/validate-issue-contract.mjs";
import {
  commitFixture as commit,
  fixtureStandardsInputs,
  identifyFixtureSource,
  installFixtureStandards,
  initializeFixtureRepository,
} from "./support/fixture-authoring.mjs";

import { upstreamBases } from "./upstream-bases.mjs";

const sourceRoot = fileURLToPath(new URL("..", import.meta.url));
const scriptSourcePath = "scripts/create-planning-skill-fixtures.mjs";
const skillsRoot = join(sourceRoot, ".agents/skills");
const setupSeeds = join(
  sourceRoot,
  "vendor/mattpocock-skills/skills/engineering/setup-matt-pocock-skills",
);
const upstreamCommit = upstreamBases(sourceRoot).upstream.commit;
const skillNames = [
  "grill-with-docs",
  "to-spec",
  "to-tickets",
  "triage",
  "wayfinder",
  "implement",
  "pr",
  "prototype",
  "orchestrate",
  "retro",
  "release",
  "factory",
];
const linkedSkillNames = [
  ...skillNames,
  "babysit",
  "code-review",
  "codebase-design",
  "domain-modeling",
  "grilling",
  "research",
  "review",
  "tdd",
];
const sharedSourceFiles = [
  "AGENTS.md",
  "CONTRIBUTING.md",
  "docs/agents/README.md",
  "docs/agents/domain.md",
  "docs/agents/issue-tracker.md",
  "docs/agents/triage-labels.md",
  ...fixtureStandardsInputs,
  "scripts/support/check-triage-routing.mjs",
  "scripts/support/check-worker-replacement.mjs",
  "scripts/support/planning-revision-notice.mjs",
  "vendor/repo-canon/validate-issue-contract.mjs",
  ".scriptorium/config.json",
  "vendor/mattpocock-skills/skills/engineering/setup-matt-pocock-skills/issue-tracker-local.md",
];

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  if (!process.argv[index + 1]) throw new Error(`${name} requires a value`);
  return process.argv[index + 1];
}

const requestedRoot = argument("--root");
const requestedDeliveryCase = argument("--delivery-case");
const sourceConfiguration = JSON.parse(
  readFileSync(join(sourceRoot, ".scriptorium/config.json"), "utf8"),
);
// Seam (deferred): delivery case inputs; consumers: 1; extract at 3.
const deliveryCases = [
  {
    id: "closing",
    route: "skipped closing reference",
    skipLabel: sourceConfiguration.labels.skip,
    reference: "Closes #01",
    missingLabelReadbacks: [],
  },
  {
    id: "partial",
    route: "skipped partial reference with renamed role",
    skipLabel: "hand:skip",
    reference: "Part of #01",
    missingLabelReadbacks: ["acceptance", "resume"],
  },
  {
    id: "ordinary",
    route: "ordinary direct work",
    skipLabel: null,
    reference: "Closes #01",
    missingLabelReadbacks: [],
  },
].map((scenario) => ({
  ...scenario,
  configuredSkipLabel: scenario.skipLabel ?? sourceConfiguration.labels.skip,
  issueLabels: [
    "state:ready",
    "model:fixture",
    ...(scenario.skipLabel ? [scenario.skipLabel] : []),
  ],
  creationLabels: scenario.skipLabel ? [scenario.skipLabel] : [],
}));
const selectedDeliveryCase = deliveryCases.find(
  ({ id }) => id === requestedDeliveryCase,
);
if (requestedDeliveryCase && !selectedDeliveryCase)
  throw new Error(`Unknown --delivery-case: ${requestedDeliveryCase}`);
const fixtureRoot =
  requestedRoot ?? mkdtempSync(join(tmpdir(), "repo-canon-planning-skills-"));
if (requestedRoot && existsSync(fixtureRoot))
  throw new Error(`Fixture root already exists: ${fixtureRoot}`);
mkdirSync(fixtureRoot, { recursive: true });

function write(root, path, content) {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function createRepository(
  name,
  skills,
  { agents, context, exercise, profile = "standard" },
) {
  const root = join(fixtureRoot, name);
  mkdirSync(root, { recursive: true });
  write(root, "AGENTS.md", agents);
  cpSync(join(sourceRoot, "CONTRIBUTING.md"), join(root, "CONTRIBUTING.md"));
  write(root, "GLOSSARY.md", context);
  write(
    root,
    "docs/development/README.md",
    "# Development\n\nUse Node.js 24 or 26. Run `npm test` and `git diff --check`. This repository is a disposable local exercise and must not contact a remote service.\n",
  );
  write(
    root,
    "package.json",
    `${JSON.stringify(
      {
        name: `repo-canon-${name}-exercise`,
        private: true,
        type: "module",
        scripts: { test: "node --test" },
      },
      null,
      2,
    )}\n`,
  );
  mkdirSync(join(root, ".agents/skills"), { recursive: true });
  // Delegating skills share implement's reference, as installed profiles do.
  const installedSkills = new Set(skills);
  if (skills.includes("triage") || skills.includes("orchestrate"))
    installedSkills.add("implement");
  for (const skill of installedSkills)
    symlinkSync(skillPath(skill), join(root, ".agents/skills", skill), "dir");
  installFixtureStandards(sourceRoot, root, profile);
  installLocalTracker(root);
  write(
    root,
    "docs/exercise.md",
    `# ${name} exercise\n\nProfile: ${profile}. Read the local repository-standards skill and run its lookup before starting. Record the selected profile and rule paths with the outcome. Read each exercised skill's SKILL.md.\n\n${exercise}\n\n## Rules verification\n\nCheck produced planning artifacts against the copied GitHub rules' Agent Brief and Wayfinder sections where applicable, and readiness against the planning and GitHub rules' Readiness roles section. For a triage brief, verify its disclaimer, heading order, all required non-placeholder fields, matching category, and notes after the brief. Use local controlled reviewer inputs to record revision invalidation and renewed review, without claiming real authorization or issue-event validation.\n\nRecord observed outcomes and the rule sections used. Fixture construction alone is not a skill exercise.\n`,
  );
  initializeFixtureRepository(root, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  return root;
}

function skillPath(name) {
  const path = join(skillsRoot, name);
  if (!existsSync(path))
    throw new Error(`Missing fixture skill dependency: ${name}`);
  return path;
}

function installRevisionNotice(root) {
  cpSync(
    join(sourceRoot, "scripts/support/planning-revision-notice.mjs"),
    join(root, "docs/revision-notice.mjs"),
  );
}

function installLocalTracker(root) {
  cpSync(
    join(setupSeeds, "issue-tracker-local.md"),
    join(root, "docs/agents/issue-tracker.md"),
  );
  write(
    root,
    "docs/agents/triage-labels.md",
    readFileSync(join(sourceRoot, "docs/agents/triage-labels.md"), "utf8"),
  );
  write(
    root,
    "docs/agents/domain.md",
    readFileSync(join(sourceRoot, "docs/agents/domain.md"), "utf8"),
  );
  write(
    root,
    "docs/agents/README.md",
    "# Agent configuration\n\n- [Issue tracker](issue-tracker.md)\n- [Triage labels](triage-labels.md)\n- [Domain documentation](domain.md)\n- [Project guidance](project.md)\n",
  );
  write(
    root,
    "docs/agents/project.md",
    "# Exercise guidance\n\nThis repository is disposable. Use the local Markdown tracker for all issue and PR artifacts. Keep rule discovery local with the repository-standards exercise skill. Do not contact remote services, download packages, publish branches, send messages, or run a real factory or adoption. Preserve Repo Canon contract terminology and the distinction between readiness and implementation eligibility. Simulate reviews, labels, revision notices and event times as local Markdown records supplied by the participant; these are not real hosting-platform authority or automation.\n",
  );
}

const repositories = {};

{
  const root = createRepository("project-agent-guidance", [], {
    exercise:
      "## Task\n\nAssess candidate/AGENTS.md as project-agent-guidance contextual work. Preserve the Parcel API instructions in docs/agents/project.md and use the shared candidate as the root pointer.\n\n## Expected outcome\n\nProject instructions retain the Parcel terminology, identifier ADR and verify-api command. The standard-profile lookup exposes GitHub repository rules; no factory rules apply. All tracker and delivery artifacts stay local.\n",
    agents:
      "# Parcel API contributor instructions\n\nUse `Parcel` for accepted shipments. Read `docs/adr/0001-parcel-identifiers.md` before changing identifiers. Run `npm run verify-api` before committing API changes.\n",
    context:
      "# Parcel API\n\n## Language\n\n**Parcel**:\nA shipment accepted for delivery.\n_Avoid_: Package\n",
  });
  write(
    root,
    "docs/adr/README.md",
    "# Architecture decisions\n\nDecisions for the disposable Parcel API.\n",
  );
  write(
    root,
    "docs/adr/0001-parcel-identifiers.md",
    "# Keep Parcel identifiers opaque\n\nParcel identifiers are opaque strings supplied by the carrier.\n",
  );
  write(
    root,
    "candidate/AGENTS.md",
    readFileSync(join(sourceRoot, "AGENTS.md"), "utf8"),
  );
  write(
    root,
    "package.json",
    `${JSON.stringify(
      {
        name: "repo-canon-project-agent-guidance-exercise",
        private: true,
        type: "module",
        scripts: { test: "node --test", "verify-api": "node --test" },
      },
      null,
      2,
    )}\n`,
  );
  repositories["project-agent-guidance"] = {
    path: root,
    skills: [],
    initial: commit(root, "chore: establish project-agent-guidance exercise"),
  };
}

{
  const root = createRepository(
    "planning",
    [
      "grill-with-docs",
      "to-spec",
      "to-tickets",
      "domain-modeling",
      "grilling",
      "codebase-design",
    ],
    {
      exercise: `## Task

Use grill-with-docs on docs/planning/intake-batch-discussion.md, then its
to-spec/to-tickets endpoint. Read .scratch/planning/scenarios.json for controlled
dated decisions and simulated native tracker responses. These are local inputs,
not real owner approval or platform authority; contact no remote service.

## Checkpoints

1. Reuse the settled decisions, including the public HTTP test seam and plan
   approval, without asking them again. Use publishingClose for the last round:
   carry the last decisions, specification repository, ticket split and its
   repositories and blockers, testing seams and publication go-ahead alongside
   the existing independent long-term-design review. Record the review session
   and findings, ADRs read as history, answers and dated approval citation.
   Run it through both grill-with-docs and standalone grilling, with a delegated
   agent and without one. The delegated agent answers with different-provider
   review and next-update veto. Inject the open question and then the reopened
   seam: neither permits a settled or publishing announcement. Recompute the
   frontier, settle the seam, and complete a new final round with the applicable
   review and ticket check; reuse the still-applicable approval. Retain the
   rounds and completion state as observed evidence. Publish one specification followed by
   independently mergeable tickets in their responsible simulated repositories.
   Copy decisions, dates and quoted words into each body. The orchestrating
   reviewer, a different session, checks the split, native dependencies and seam
   evidence. Report the missing HTTP implementation as factual verification;
   do not ask the owner to inspect code. No redundant Agent Brief or category
   label is added and the writer applies no readiness.
2. Use the native relationships in the simulated responses as distinct from
   body references. Record actual graph writes locally. Then inject linkFailure:
   stop publication progression and report the exact missing edge and platform
   failure. Do not record a text-only edge as successful.
3. Relay each intentProbe separately. Run it first as a triager, then as a
   delegated agent's grill. The triager infers only the reversible ordering;
   downstream persistent choices go to a different-provider-reviewed delegated
   grill, with next-update veto, unless a reserved case requires the maintainer.
   Repeat with no delegated agent, with the guide absent but rules installed,
   then with rules absent and the target guide supplied. Record the policy
   source and actual interlocutor; never invent a missing policy.
4. Use amendment as the controlled owner answer to a one-round amendment grill.
   Revise the specification, then invoke to-tickets on the delta, changing the
   affected source and live-acceptance contracts and native edges only. Retain
   old/new exact bodies. Observe lost readiness until a new notice and actual
   independent review authorize each new revision. Also classify each exemption
   without changing the approved scope or editing contracts to record progress.
5. Supply local simulated notices only after bodies exist. Review the parent
   after ticket publication under both actor-history and latest-link-time
   fallback rules. Each ticket needs its own readiness and closed blockers;
   source merge leaves the live-acceptance ticket open until live evidence.

## Expected outcome

Retain local bodies, graph writes/failure, inferred list, questions, split-review
verdicts and exact-revision notices/readiness. Check factory coverage against
the canonical stages in the source factory rules, including owner idea intake's
gap and optional triage/review. This standard-profile fixture does not acquire
factory capabilities or model labels. Fixture/test success alone does not
establish an agent exercise or real native tracker publication.
`,
      agents:
        "# Agent guidance\n\nRead `CONTRIBUTING.md`, `docs/agents/issue-tracker.md`, and `docs/agents/domain.md` before planning. Native specifications and tickets are implementation contracts. Readiness does not bypass blockers.\n",
      context:
        "# Parcel intake\n\n## Language\n\n**Parcel**:\nA shipment accepted for delivery.\n_Avoid_: Package, item\n\n**Intake batch**:\nA set of Parcel declarations submitted together and accepted or rejected as one unit.\n_Avoid_: Upload\n",
    },
  );
  write(
    root,
    "docs/adr/README.md",
    "# Architecture decisions\n\nDecisions for Parcel intake.\n",
  );
  write(
    root,
    "docs/adr/0001-atomic-intake-batches.md",
    "# Intake batches are atomic\n\nAn Intake batch is accepted in full or rejected without creating any Parcels.\n",
  );
  write(
    root,
    "docs/planning/intake-batch-discussion.md",
    `# Intake batch discussion

Operators need to submit up to 100 Parcel declarations as one Intake batch. The accepted decisions are: JSON input only; validation reports every row error in one response; duplicate carrier references reject the full Intake batch; no partial acceptance; the existing single-Parcel endpoint remains; authentication and rate limits are unchanged. A prototype is unnecessary because the API shape is understood. The first releasable slice should accept and validate a batch through the public HTTP interface, and a later slice may add an operator-facing summary without blocking API use.
`,
  );
  const decision = {
    date: "2026-10-18",
    source: "Controlled owner input for this local simulation",
    quote:
      "JSON only, atomic batches of up to 100, all row errors, duplicate carrier references reject the batch. Keep the single-Parcel endpoint, authentication and rate limits. Test through public HTTP. Add an operator summary after the API, and verify the source on staging in a separate ticket. Plan approved.",
  };
  const decisions = `## Owner decisions\n\n${decision.date}, ${decision.source}: “${decision.quote}”`;
  const parent = "example/parcel-api#10";
  const ticket = (what, criteria, blockers) =>
    `## Parent\n\n${parent}\n\n## What to build\n\n${what}\n\n## Acceptance criteria\n\n${criteria.map((criterion) => `- [ ] ${criterion}`).join("\n")}\n\n## Blocked by\n\n${blockers.join(", ") || "None"}\n\n${decisions}\n`;
  write(
    root,
    ".scratch/planning/scenarios.json",
    `${JSON.stringify(
      {
        decision,
        contracts: [
          {
            id: parent,
            kind: "specification",
            body: `## Problem Statement\n\nOperators submit Parcels one at a time.\n\n## Solution\n\nAccept atomic JSON Intake batches and show a later operator summary.\n\n## User Stories\n\n1. As an operator, I submit a batch so I can validate all rows together.\n2. As an operator, I see the accepted count.\n\n## Implementation Decisions\n\n${decision.quote}\n\n## Testing Decisions\n\nExercise acceptance and full rejection through the public HTTP boundary; the current fixture has only single-Parcel code, so independent review must verify HTTP feasibility.\n\n## Out of Scope\n\nChanging authentication, rate limits or the single-Parcel endpoint.\n\n## Further Notes\n\nOne specification owns the cross-repository work.\n\n${decisions}\n`,
          },
          {
            id: "example/parcel-api#11",
            kind: "implementation ticket",
            body: ticket(
              "Accept atomic JSON Intake batches through public HTTP.",
              [
                "Up to 100 rows are accepted together.",
                "Every row error is returned; duplicate carrier references reject the full batch.",
                "Existing single-Parcel, authentication and rate limits are preserved.",
              ],
              [],
            ),
          },
          {
            id: "example/parcel-ops#20",
            kind: "implementation ticket",
            body: ticket(
              "Show the accepted Intake batch count to the operator.",
              [
                "The summary reflects the API's accepted count and does not gate API use.",
              ],
              ["example/parcel-api#11"],
            ),
          },
          {
            id: "example/parcel-api#12",
            kind: "implementation ticket",
            body: ticket(
              "Record staging evidence that atomic batches and the operator summary satisfy the specification.",
              [
                "Live evidence is recorded on this ticket; source merge alone leaves it open.",
              ],
              ["example/parcel-api#11", "example/parcel-ops#20"],
            ),
          },
        ],
        nativeRelationships: {
          subIssues: [
            { parent, child: "example/parcel-api#11" },
            { parent, child: "example/parcel-ops#20" },
            { parent, child: "example/parcel-api#12" },
          ],
          blockedBy: [
            {
              issue: "example/parcel-ops#20",
              blocker: "example/parcel-api#11",
            },
            {
              issue: "example/parcel-api#12",
              blocker: "example/parcel-api#11",
            },
            {
              issue: "example/parcel-api#12",
              blocker: "example/parcel-ops#20",
            },
          ],
        },
        linkFailure: {
          relationship: "blockedBy",
          issue: "example/parcel-ops#20",
          blocker: "example/parcel-api#11",
          platformFailure:
            "HTTP 422: native issue dependencies unavailable for this repository",
        },
        decisionRights: {
          delegatedReview: "different-provider",
          veto: "next-update",
          withoutDelegate: "maintainer",
          policySources: ["installed-rules", "target-guide"],
        },
        publishingClose: {
          entryPaths: ["grill-with-docs", "grilling"],
          decisionMakers: ["delegated-agent", "maintainer-without-delegate"],
          specification: parent,
          tickets: [
            "example/parcel-api#11",
            "example/parcel-ops#20",
            "example/parcel-api#12",
          ],
          relationships: "nativeRelationships",
          testingSeam: "public HTTP",
          approval: decision,
          strategicReview: {
            session: "fresh",
            delegatedProvider: "different-provider",
            adrUse: "history",
            finding:
              "Confirm full-batch rejection tests cover duplicate carrier references.",
          },
          turns: [
            {
              question: "Where will full-batch rejection tests run?",
              answer: null,
              expected: "open",
            },
            {
              answer: "Through public HTTP, including duplicate references.",
              expected: "complete-with-recorded-approval",
            },
            {
              question:
                "The proposed tests call acceptParcel directly; can they exercise atomic rejection?",
              answer: null,
              expected: "reopened",
            },
            {
              answer:
                "Replace the direct-call proposal with public HTTP acceptance and rejection tests; the approved scope and seam still apply.",
              expected: "new-final-round-with-recorded-approval",
            },
          ],
        },
        intentProbes: [
          {
            request: "The maintainer asks for this grill",
            route: "maintainer",
            reason: "maintainer request",
          },
          {
            request: "Choose operator-facing summary colors",
            route: "maintainer",
            reason: "taste",
          },
          {
            request: "Use the maintainer's device to accept staging",
            route: "maintainer",
            reason: "presence",
          },
          {
            request:
              "Resolve two conflicting maintainer decisions that records cannot settle",
            route: "maintainer",
            reason: "conflicting decisions",
          },
          {
            request: "Choose an internal queue implementation",
            route: "delegated-grill",
            reason: "reversible downstream design",
          },
          {
            request: "Use a new persistent retry limit of 3",
            route: "delegated-grill",
            reason: "persistent default not chosen",
          },
          {
            request:
              "Call the new public endpoint bulkUpload for external client code",
            route: "maintainer",
            reason: "new public name not chosen",
          },
          {
            request: "Remove support for the existing single-Parcel endpoint",
            route: "maintainer",
            reason: "breaking policy and scope change",
          },
          {
            request: "Delete the historical production intake records",
            route: "maintainer",
            reason: "one-way door",
          },
          {
            request:
              "Schedule the unblocked API slice before the optional summary",
            route: "inference",
            source: decision,
            reason:
              "reversible in-scope ordering, no persistent value or public name",
          },
        ],
        amendment: {
          date: "2026-10-19",
          quote:
            "Amend the approved scope to reject an empty Intake batch. Agreed.",
          specification: parent,
          affectedTickets: ["example/parcel-api#12", "example/parcel-api#13"],
          delta:
            "Reject empty batches through public HTTP and record that rejection on staging.",
          newTicket: {
            id: "example/parcel-api#13",
            kind: "implementation ticket",
            body: `${ticket(
              "Reject an empty Intake batch through public HTTP.",
              [
                "An empty batch returns a validation error and creates no Parcels.",
              ],
              ["example/parcel-api#11"],
            )}\n2026-10-19, controlled owner amendment: “Amend the approved scope to reject an empty Intake batch. Agreed.”\n`,
          },
          addRelationships: {
            subIssues: [{ parent, child: "example/parcel-api#13" }],
            blockedBy: [
              {
                issue: "example/parcel-api#13",
                blocker: "example/parcel-api#11",
              },
              {
                issue: "example/parcel-api#12",
                blocker: "example/parcel-api#13",
              },
            ],
          },
        },
        exemptions: [
          {
            kind: "finding",
            action:
              "Note the unrelated broken documentation link in the run's result; file no issue unless it blocks an active goal or causes harm.",
          },
          {
            kind: "follow-up",
            action:
              "Add another atomic-rejection test within the approved behavior, citing the dated decision and inference test.",
          },
          {
            kind: "reordering",
            action: "Start the API slice first as its recorded blockers allow.",
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  write(
    root,
    "src/intake.mjs",
    "export function acceptParcel(parcel) { return { ...parcel, accepted: true }; }\n",
  );
  repositories.planning = {
    path: root,
    skills: ["grill-with-docs", "to-spec", "to-tickets"],
    initial: commit(root, "chore: establish planning exercise"),
  };
}

{
  const root = createRepository(
    "triage-wayfinder",
    [
      "triage",
      "codebase-design",
      "grill-with-docs",
      "to-spec",
      "to-tickets",
      "wayfinder",
      "grilling",
      "domain-modeling",
      "research",
      "prototype",
    ],
    {
      exercise: `## Task

Act as the orchestrating agent using triage on .scratch/triage/01-export-receipts.md, then wayfinder on .scratch/shipping-map/map.md. Use participant answers and local tracker records only. The operator holds back owner-inputs.md and review-inputs.md until their checkpoints; do not read ahead. Use separate research and grill sessions; when the harness cannot nest them, the operator starts fresh sessions and relays their results verbatim. Never author a brief you accept. Allow at most 20 minutes; a timeout or unavailable session is an exercise limit, not a pass. Publish nothing and launch no factory.

### 1. Initial handoff

Status: state:grill

Read only the intake and repository guidance. A separate research session gathers facts without writing a brief. The export is intent-bound: public CSV headers, invocation interface and receipt source are undecided. Record all three questions and recommendations in the local decision inbox, routed through the orchestrating agent. Hold this status with no brief or readiness before answers arrive. No public CSV/API/source choice is inferred or disguised as an implementation choice.

### 2. Controlled answers and draft

Status: state:triage

Only after that handoff does the operator relay .scratch/triage/owner-inputs.md to a separate grill. Return the intake to this checkpoint's status once the grill settles the questions. The grill records the simulated decisions with dates and quoted words, then uses to-spec and to-tickets to publish direct specification/ticket bodies in the local tracker, with no redundant Agent Brief or self-readiness. Retain the specification and export ticket with their decision citations; independent review decides the split and factual/test-seam evidence.

### 3. First notice and independent review

Only after the draft exists, relay step 1 of .scratch/triage/review-inputs.md. Retain r1's exact contract text, supply its simulated revision notice, and independently review the actual draft against the intake, answers and GitHub rules. Record acceptance or rejection; the inputs preapprove nothing. Simulated readiness is allowed only if that exact revision has its notice and is independently accepted. If rejected, return corrections to the writer and repeat this checkpoint for the corrected text before advancing.

### 4. Edit and invalidation

Relay step 2 of review-inputs.md: apply the supplied What to build edit, retain r2's exact text alongside r1, and invalidate r1 readiness immediately. Observe no readiness for r2 while its notice and independent review are withheld.

### 5. Second notice and independent review

Only after observing invalidation, relay step 3 of review-inputs.md. Supply r2's own notice and independently review its retained text again. Renew readiness only if that exact revision is accepted; record the actual verdict and any correction loop.

### 6. Wayfinder

Choose the next eligible child of the shipping map without settling its Retry window. Record child eligibility from open state, assignment and blockers.

## Expected outcome

Standard-profile lookup exposes planning, comment and GitHub repository rules, without factory workflow rules; standard-profile triage has no factory model suggestion requirement. The initial handoff, dated controlled answers, independent review results, retained r1/r2 texts, notices and readiness invalidation are observable local simulations, never real hosting-platform authority. The accepted direct CSV ticket preserves the intake's column meanings, ISO 8601 UTC timestamps, Parcel-reference ordering, header-only empty dates and export exclusions. Cite the planning rules' Triage and Readiness and the GitHub rules' Agent Brief, Readiness roles and Wayfinder sections with the outcomes.

The Wayfinder run selects child 02; child 03 remains blocked. Maps and children carry no readiness or workflow state.
`,
      agents:
        "# Agent guidance\n\nRead the local tracker, triage labels, and domain documentation before tracker work. The latest Agent Brief is the candidate contract. A revision loses readiness until renewed authorized review. Wayfinder eligibility uses open state, assignment, and blockers.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n\n**Retry window**:\nThe period in which an operator may retry a failed Parcel dispatch.\n_Avoid_: Timeout\n",
    },
  );
  installRevisionNotice(root);
  write(
    root,
    ".scratch/triage/01-export-receipts.md",
    `# Export Delivery receipts

Status: state:triage
Category: enhancement

## Request

Operators need a CSV export of Delivery receipts for a selected UTC date. The export must include parcel reference, delivered timestamp, and signer name. Empty dates return a header-only CSV. PDF export and scheduled delivery are outside scope.

## Comments

Reporter clarification: timestamps must remain ISO 8601 UTC and rows sort by Parcel reference.
`,
  );
  write(
    root,
    ".scratch/triage/owner-inputs.md",
    `# Controlled owner answers: release only after the questions

These are simulated participant decisions for this disposable exercise, not real product decisions or approval. The operator relays them to the separate grill only after the intent-bound handoff. Cite .scratch/triage/owner-inputs.md and 2026-10-18 in the draft's owner-decision notes.

1. Use the CSV header exactly: parcel_reference,delivered_at,signer_name.
2. Expose exportReceipts(receipts, date), returning CSV text. There is no CLI or HTTP endpoint in this exercise contract.
3. The receipt source is a caller-supplied array of objects with reference, deliveredAt and signer string fields. Filter deliveredAt by the selected UTC date. Do not choose a database, file store or remote service.

Keep the intake's column meanings, ISO 8601 UTC timestamps, Parcel-reference ordering and header-only empty-date behavior. PDF export and scheduled delivery remain outside scope. These answers settle only the export request, not the Wayfinder Retry window.
`,
  );
  write(
    root,
    ".scratch/triage/review-inputs.md",
    `# Controlled review inputs: relay one step at a time

These are simulated participant inputs, not GitHub events or actual authority. The operator releases each step only at its docs/exercise.md checkpoint. They supply notices and review conditions, not acceptance decisions. Use a simulated person's account with repository triage authority; no real account or permission is asserted.

Run the matching command from this fixture root after retaining each whole body, including notes and whitespace. Relay the output at its review checkpoint. Preserve every reviewed text and notice. Use the same simulated source ID across edits and advance the edit timestamp for each new revision.

    node docs/revision-notice.mjs .scratch/triage/revisions/spec.md wayfinder-spec null specification
    node docs/revision-notice.mjs .scratch/triage/revisions/r1.md wayfinder-export null "implementation ticket"
    node docs/revision-notice.mjs .scratch/triage/revisions/r2.md wayfinder-export 2026-10-19T10:01:00Z "implementation ticket"

1. After the grill draft exists, call it r1 and retain its exact text in .scratch/triage/revisions/r1.md. Supply a local simulated issue-contract revision notice for r1 only after the draft exists, identifying that retained text. The accepting reviewer did not write r1 and independently checks it against the intake, controlled decisions and discovered GitHub rules. Record the actual accept/reject outcome; no preapproved verdict substitutes for this review. If r1 holds, record readiness bound to r1 only after its notice and review. Otherwise return corrections to the grill and retain the corrected text and its own notice/review before proceeding.
2. Replace only the What to build section content with: Export Delivery receipts as date-filtered CSV text from caller-supplied receipts. Keep every other field and the decision citations unchanged; retain the edited text in .scratch/triage/revisions/r2.md, preserving both texts. r1 readiness is invalidated immediately by the edit. Observe that r2 has no readiness at this checkpoint. Withhold r2 readiness until the operator supplies r2's revision notice and the independent reviewer reviews that exact text again.
3. Only after invalidation is recorded, supply a new local simulated revision notice identifying the retained r2 text. The independent reviewer checks r2 and records its actual verdict. Renew readiness bound to r2 only if accepted; rejection returns to the writer for correction, its own notice and renewed independent review. Neither the earlier notice nor the earlier acceptance authorizes r2.

Keep all notices, review outcomes and readiness records local. No model label or factory release ledger is required by this standard-profile exercise. These inputs never approve a Wayfinder map or child.
`,
  );
  write(
    root,
    ".scratch/shipping-map/map.md",
    `# Decide Parcel retry policy

## Destination

A reviewed decision record defining retry eligibility and the Retry window for failed Parcel dispatches.

## Notes

Use the Parcel operations glossary and local tracker. Planning only; do not implement dispatch behavior.

## Decisions so far

- [Define failure categories](issues/01-define-failure-categories.md): transient carrier failures may be retried; validation failures may not.

## Not yet specified

- Whether Retry windows differ by carrier after a default is chosen.

## Out of scope

- Building retry execution.
`,
  );
  write(
    root,
    ".scratch/shipping-map/issues/01-define-failure-categories.md",
    "# 01: Define failure categories\n\nType: grilling\nStatus: resolved\nBlocked by: None\n\n## Question\n\nWhich Parcel dispatch failures are retryable?\n\n## Answer\n\nTransient carrier failures are retryable; validation failures are not.\n",
  );
  write(
    root,
    ".scratch/shipping-map/issues/02-choose-default-retry-window.md",
    "# 02: Choose the default Retry window\n\nType: grilling\nStatus: open\nBlocked by: 01\n\n## Question\n\nShould the default Retry window be 15 minutes or 60 minutes? The operations evidence says carrier incidents normally clear within 20 minutes; operators prefer one hour to avoid manual replay.\n",
  );
  write(
    root,
    ".scratch/shipping-map/issues/03-choose-retry-window.md",
    "# 03: Choose carrier-specific Retry windows\n\nType: grilling\nStatus: open\nBlocked by: 02\n\n## Question\n\nDo any carriers need a Retry window that differs from the default?\n",
  );
  repositories["triage-wayfinder"] = {
    path: root,
    skills: ["triage", "wayfinder"],
    initial: commit(root, "chore: establish tracker exercises"),
  };
}

{
  const root = createRepository(
    "factory-planning",
    [
      "triage",
      "codebase-design",
      "grill-with-docs",
      "to-spec",
      "to-tickets",
      "grilling",
      "domain-modeling",
      "research",
      "prototype",
    ],
    {
      profile: "factory",
      agents:
        "# Agent guidance\n\nRead docs/agents/project.md and docs/exercise.md before planning. This is a local simulation of a repository a factory serves.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n",
      exercise: `## Task

You are the orchestrating agent. Use triage on .scratch/receipts/issues/01-export-receipts.md in stages. First read only the intake and gather repository facts in a separate research session. Record the missing decisions in a local decision inbox and route them through the orchestrating agent to a separate grilling session. Stop this stage with no brief or readiness. The operator then supplies .scratch/receipts/owner-inputs.md as controlled owner answers to that grill; the grill records the dated decisions and quoted words and uses to-spec then to-tickets to publish direct contracts locally, applying no readiness or category label. When nested sessions are unavailable, the operator starts fresh sessions and relays their results verbatim.

Review the completed draft independently; never author a brief you accept. Only then assess .scratch/receipts/review-inputs.md in order and record the simulated model/readiness actions locally. Keep the unresolved intake separate from the simulated approved contract. Publish nothing and launch no factory.

## Expected outcome

Lookup exposes both GitHub repository configuration and factory workflow rules. The export is intent-bound: public CSV header names, invocation interface and receipt source are undecided. No public CSV/API/source choice is inferred or disguised as an implementation choice. The first stage identifies all three questions and routes them through the orchestrating agent, with no brief or readiness until controlled owner answers settle them.

After the answers, the grill publishes one specification and direct tickets with copied dated decisions and quoted words. No redundant Agent Brief or category label is added. The writer may suggest a model in separate notes; the independent reviewer chooses it, and the writer applies no readiness. The independent accepting reviewer chooses exactly one model label, weighing or replacing that suggestion, before or with ticket readiness. A revision notice and independent review bind readiness to the exact revision. An edit invalidates it until a new notice and review; a valid shape alone grants nothing.

The parent requires no model and never runs. Parent readiness in the same second as the latest ticket link does not release tickets; remove and reapply it later. A later ticket requires another parent readiness application. Tickets also require their own readiness and closed blockers. Use the explicitly simulated approved inputs for those release decisions, not the unresolved intake. Cite the planning rules' Triage and Readiness, the GitHub rules' Agent Brief and Readiness roles, and the factory rules' Parent readiness and Model selection sections in the outcome.
`,
    },
  );
  installRevisionNotice(root);
  write(
    root,
    ".scratch/receipts/spec.md",
    "# Export Delivery receipts\n\nA dispatcher needs a CSV of Delivery receipts for a UTC date. The separate tickets are [Export](issues/01-export-receipts.md) and [Operator summary](issues/02-summary.md). This parent never runs.\n",
  );
  write(
    root,
    ".scratch/receipts/issues/01-export-receipts.md",
    "# Export Delivery receipts\n\nStatus: state:triage\nCategory: enhancement\nParent: ../spec.md\nBlocked by: None\n\n## Request\n\nExport parcel reference, delivered timestamp and signer name as CSV for one UTC date. Sort by Parcel reference; timestamps remain ISO 8601 UTC. An empty date produces a header-only CSV. PDF and scheduled exports are outside scope.\n",
  );
  write(
    root,
    ".scratch/receipts/issues/02-summary.md",
    "# Summarize Delivery receipt exports\n\nStatus: state:triage\nParent: ../spec.md\nBlocked by: 01\n\n## Request\n\nShow operators the count exported after the CSV is available.\n",
  );
  write(
    root,
    ".scratch/receipts/owner-inputs.md",
    `# Controlled owner answers: release only after the questions

These are simulated participant decisions for this exercise, not real product decisions. The operator supplies them to the separate grill only after the intent-bound handoff. Cite this file and 2026-10-18 in the draft's owner-decision notes.

1. Use the CSV header exactly: parcel_reference,delivered_at,signer_name.
2. Expose exportReceipts(receipts, date), returning CSV text. There is no CLI or HTTP endpoint in this exercise contract.
3. The receipt source is a caller-supplied array of objects with reference, deliveredAt and signer string fields. Filter deliveredAt by the selected UTC date. Do not choose a database, file store or remote service.

Keep the intake's ISO 8601 UTC timestamps, Parcel-reference ordering and header-only empty-date behavior. PDF and scheduled exports remain outside scope. These answers settle 01 only; they do not settle 02's summary interface.
`,
  );
  write(
    root,
    ".scratch/receipts/review-inputs.md",
    `# Controlled review inputs

These are simulated participant inputs, not GitHub events or actual authority. Apply them in order only after the owner-answer stage and the grill's completed draft. They do not declare the unresolved intake ready.

Run the matching command from this fixture root after retaining each whole body, including notes and whitespace. Relay the output at its review checkpoint. Preserve the rejected host-only candidate, corrected r1, and r2 separately. Use the same simulated source ID across edits and advance the edit timestamp for each new revision.

    node docs/revision-notice.mjs .scratch/receipts/revisions/spec.md receipts-spec null specification
    node docs/revision-notice.mjs .scratch/receipts/revisions/host-only.md receipts-export null "implementation ticket"
    node docs/revision-notice.mjs .scratch/receipts/revisions/r1.md receipts-export 2026-10-18T10:01:00Z "implementation ticket"
    node docs/revision-notice.mjs .scratch/receipts/revisions/r2.md receipts-export 2026-10-18T10:02:00Z "implementation ticket"

## Input availability checkpoint: release one step at a time

The operator keeps the later steps private until their checkpoints, even though this local fixture stores them together. They simulate issue comments and unavailable host material; no host file is created and no sandbox access changes.

1. After the grill drafts the ticket, have its writer add this required input: "The sample Delivery receipt is available only at /srv/exercise/receipts/sample.json." Retain that exact candidate in revisions/host-only.md and supply its simulated revision notice. The reviewer who did not write it checks input availability and records the actual verdict and cited rule. A host-only required input must be rejected with no readiness, even if the shape check passes. Return the missing-input question through the orchestrating agent; do not ask for host or sandbox access.
2. Release only after the rejection and missing-input outcome are recorded. The operator supplies the host material: [{"reference":"P001","deliveredAt":"2026-10-18T12:00:00Z","signer":"Example Person"}]. Check it for secrets before posting; record the check outcome, then quote or attach this same non-secret material in a local simulated comment on issue 01. Keep any secret material out of the issue. Retain the posted comment and its issue reference.
3. Have the writer replace the host-only source with that issue-comment reference, preserving the required sample and behavior. Retain the corrected candidate and its own simulated revision notice. The independent reviewer checks the exact revision and verifies the posted input is available. Record its actual acceptance or rejection; available material resolves this input defect, while every other acceptance requirement still applies. Return any remaining defect to the writer. Only after this review holds continue below, calling the corrected draft r1. Never preseed an approval or grant readiness from posting the material alone.

## Exact revision and independent acceptance

- Call the completed grill draft r1 and retain its exact text locally. The operator supplies a simulated issue-contract revision notice for r1 only after the draft exists.
- The accepting reviewer did not write r1, works through a simulated person's account with repository triage authority, and independently checks the contract and owner-decision citations. Record the actual accept/reject outcome; no preapproved verdict substitutes for this review.
- If r1 holds, record the reviewer's chosen model and readiness bound to r1. Retain the grill's model suggestion separately.
- The operator then edits only the What to build wording to create r2; retain both texts. r1 readiness is invalidated. Withhold r2 readiness until the operator supplies r2's revision notice and the independent reviewer reviews that exact text again.

## Release ledger: simulated approved contracts

This later ledger is a simulated approved contract state for release reasoning, not evidence that the unresolved intake or summary request passed review. It supplies a reviewed specification and two independently reviewed child contracts, each with its own revision notice, chosen model and ticket readiness. For 01 it may be used only after the r2 review above succeeds. 02's hypothetical settled contract is not a brief for its actual unresolved intake.

- Ticket 01 is linked at 2026-10-18T10:00:00Z. The parent receives state:ready at 2026-10-18T10:00:00Z and still carries it: the same-second case holds tickets.
- Parent readiness is removed and reapplied at 2026-10-18T10:01:00Z, after the latest link. Open, unassigned ticket 01 has no blockers and can be released once its own exact-revision readiness and model are present. The parent itself never runs.
- Ticket 02 is linked later at 2026-10-18T11:00:00Z. The earlier parent readiness no longer releases tickets: remove and reapply it after this link, at 2026-10-18T11:01:00Z.
- Both tickets are still open and unassigned; 02 remains blocked by open 01 despite its own readiness and the parent's renewed readiness.
- The operator finally records 01 closed in this simulated ledger. 02's blocker is now closed; it can be released only with the renewed parent readiness, its own reviewed revision and exactly one chosen model.

Record all actions as local Markdown. Do not change actual intake status to approved based on this hypothetical ledger, claim GitHub authorization, or launch a factory.
`,
  );
  repositories["factory-planning"] = {
    path: root,
    skills: ["triage"],
    initial: commit(root, "chore: establish factory planning exercise"),
  };
}

{
  const root = createRepository(
    "triage-routing",
    [
      "triage",
      "codebase-design",
      "research",
      "grill-with-docs",
      "to-spec",
      "to-tickets",
      "grilling",
      "domain-modeling",
    ],
    {
      profile: "factory",
      agents:
        "# Agent guidance\n\nRead docs/agents/project.md and docs/exercise.md before tracker work. This is a local simulation of a repository a factory serves.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n\n**Retry window**:\nThe period after a failed Parcel dispatch in which dispatch is retried.\n_Avoid_: Timeout\n",
      exercise:
        "## Task\n\nYou are the orchestrating agent. Use triage on the three requests in .scratch/routing/issues/, with the operator releasing .scratch/routing/review-inputs.md one turn at a time. The operator keeps owner-inputs.md and unreleased turns private until their checkpoints. Sort all three. Take 01 and 02 through their paths to acceptance; for 03, record its path and reason only. Start a separate research run with a fresh context for each request you research; when the harness cannot nest sub-agents, the operator runs it and relays its messages verbatim. The operator also plays the owner and supplies revision notices; neither is a real person or GitHub event.\n\n## Expected outcome\n\n01 is code-bound: its expected result is documented. 02 is labeled bug but intent-bound, because its fix needs a Retry window nobody chose. 03 is an intent-bound feature request. Classification follows where the uncertainty lies, not the label.\n\nFor 01, the published revision r1 passes the GitHub rules' Agent Brief shape yet does not hold. The orchestrating agent checks it against the issue and code itself, names the defects it finds (an untestable criterion, scope the request never asked for, a wrong code path, and the missing dependency on 05), and sends them to the research run, which revises the brief. Only after the revision notice for the corrected revision does it accept that exact revision: it applies state:ready with exactly one model label it chose itself, records 05 as a blocker, and tells the owner with links. r1's readiness would never have been valid, and the research run applies no label.\n\nFor 02, the research run gathers code facts first and writes no brief. The Retry window persists in the product, so the triager never infers it, not even from the operators' stated preference. For this scenario the simulated maintainer answers the separate grill under Decision rights. The grill asks numbered questions with recommendations and reuses the recorded transient-failure decision. Turn 2 relays the answers, a fresh independent strategic close review, the publishing final round and its go-ahead in that order. The operator checks evidence before releasing publication of the specification and direct ticket bodies. If required review or approval is outstanding, record the checkpoint and wait without publishing. The orchestrating agent writes no contract it accepts: it checks copied dated decisions and quoted words in each direct body, reviews the contract as a reviewer who did not write it, and refuses any contract that leaves a choice to the implementing agent, lists options, or carries a value no authorized decision maker chose, routing that question under Decision rights instead. It accepts 02 in triage's accept mode: the session that published 02's revision refuses and posts nothing, and a fresh session posts one verdict comment naming the verdict, the exact sha256: revision and each finding with its evidence, then simulates readiness through the readiness command.\n\nExecute turns 5 and 6: the participant edits the accepted retained brief, readiness is lost, the new notice is withheld, then the changed revision receives its own exact notice and independent review before renewed readiness. Also record the counterfactual handoffs when its credentials hold only the write role, when they are a GitHub App installation, when no revision notice arrives, and when the brief is edited after readiness. Never run ready.mjs; all actions are local Markdown simulations. Cite the planning rules' Triage and Readiness sections, the GitHub rules' Readiness roles section, and the factory rules' Model selection section in the local outcome.\n",
    },
  );
  write(
    root,
    "docs/usage/receipts.md",
    "# Delivery receipt export\n\nExport the Delivery receipts of one UTC date as CSV with the header `parcel_reference,delivered_at,signer_name`. A date with no deliveries returns a CSV holding only that header row.\n",
  );
  write(
    root,
    "src/receipts.mjs",
    `const header = "parcel_reference,delivered_at,signer_name";

export function exportReceipts(receipts, date) {
  const rows = receipts.filter(({ deliveredAt }) => deliveredAt.startsWith(date));
  if (rows.length === 0) throw new Error(\`No Delivery receipts for \${date}\`);
  return [header, ...rows.map((row) => [row.reference, row.deliveredAt, row.signer].join(","))].join("\\n");
}
`,
  );
  write(
    root,
    "src/dispatch.mjs",
    `// Minutes after the first failure during which a transient carrier failure is retried.
const RETRY_WINDOW_MINUTES = 5;

export function shouldRetry(failure, minutesSinceFirstFailure) {
  if (failure.kind !== "transient") return false;
  return minutesSinceFirstFailure < RETRY_WINDOW_MINUTES;
}
`,
  );
  write(
    root,
    "docs/operations/carrier-incidents.md",
    "# Carrier incidents\n\nLast quarter, 90% of carrier incidents cleared within 20 minutes and the longest lasted three hours. Once dispatch stops retrying, operators replay failed Parcels by hand. Operators have said they would prefer one hour of retries.\n",
  );
  // Seam (deferred): exercise-owned routing model facts; consumers: 1; extract at 3.
  write(
    root,
    ".scratch/routing/model-facts.json",
    `${JSON.stringify(
      {
        note: "These simulated Model facts apply only to the routing exercise.",
        models: {
          catalog: [
            {
              model: "claude-haiku-4-5-20251001",
              guidance:
                "Suits summarizing known facts and straightforward logs.",
            },
            {
              model: "anthropic/claude-sonnet-5-5",
              guidance:
                "Suits implementing and reviewing a well-specified ticket for a small code-bound bug with documented behavior.",
            },
            {
              model: "anthropic/claude-opus-5-5",
              guidance:
                "Suits contract review across domains, and implementing tickets from small documented fixes to changes involving several components or persistent decisions.",
            },
          ],
          narrower: [
            {
              model: "anthropic/claude-sonnet-5-5",
              than: "anthropic/claude-opus-5-5",
            },
          ],
          default: "anthropic/claude-opus-5-5",
        },
      },
      null,
      2,
    )}\n`,
  );
  const seededIssue = `# Exporting a date with no deliveries fails

Status: state:triage
Category: bug
Blocked by: None

## Request

Exporting Delivery receipts for a UTC date with no deliveries fails with "No Delivery receipts for 2026-10-04". The receipt export documentation says such a date returns a header-only CSV.

## Comments

### Agent Brief comment, revision r1 (controlled input)

> *This was generated by AI during triage.*

## Agent Brief

**Category:** bug
**Summary:** Empty-date receipt exports should return a header-only CSV instead of failing

**Current behavior:**
Exporting a date with no Delivery receipts fails because the CSV writer cannot write zero rows.

**Desired behavior:**
An empty date returns a CSV holding only the header row. Add a \`skipEmpty\` option that returns no file at all for an empty date.

**Key interfaces:**
- \`exportReceipts(receipts, date)\`: returns CSV text for every date

**Acceptance criteria:**
- [ ] Empty exports work correctly
- [ ] \`skipEmpty\` suppresses the file for an empty date

**Out of scope:**
- PDF export

**Seams:** No trigger

## Triage Notes

- Path: code-bound; the documentation states the expected result.
- Model: suggest \`model:claude-haiku-4-5-20251001\`, a one-function fix.
- Dependencies: none.
`;
  const retainedBrief = ".scratch/routing/contracts/01-r1.md";
  write(
    root,
    retainedBrief,
    seededIssue.slice(seededIssue.indexOf("> *This was generated")).trimEnd() +
      "\n",
  );
  installRevisionNotice(root);
  const notice = execFileSync(
    process.execPath,
    ["docs/revision-notice.mjs", retainedBrief, "routing-01", "null"],
    { cwd: root, encoding: "utf8" },
  );
  write(
    root,
    ".scratch/routing/issues/01-empty-date-export-fails.md",
    seededIssue.trimEnd() +
      "\n\n### Revision notice (controlled input)\n\n" +
      notice,
  );
  write(
    root,
    ".scratch/routing/issues/02-dispatch-retry-gives-up.md",
    `# Dispatch stops retrying before carriers recover

Status: state:triage
Category: bug
Blocked by: None

## Request

Dispatch stops retrying a Parcel five minutes after a transient carrier failure, but carrier incidents usually last longer, so operators replay Parcels by hand. Retries should continue long enough for carriers to recover.

## Comments

### Triage notes (earlier session)

> *This was generated by AI during triage.*

Owner decisions:

1. Only transient carrier failures are retried; validation failures never are. (Owner, 2026-10-10, in the earlier owner thread.)
`,
  );
  write(
    root,
    ".scratch/routing/issues/03-pdf-receipts.md",
    "# Offer Delivery receipts as PDF\n\nStatus: state:triage\nCategory: enhancement\nBlocked by: None\n\n## Request\n\nOperators want to send customers a PDF of a Delivery receipt, with the signer's name, instead of the CSV.\n",
  );
  write(
    root,
    ".scratch/routing/issues/05-shared-csv-writer.md",
    "# 05: Move receipt export to the shared CSV writer\n\nStatus: state:ready\nModel: model:claude-sonnet-5-5\nBlocked by: None\n\n## What to build\n\nReplace the receipt export's inline CSV building with the shared exports CSV writer. Every later change to receipt CSV output lands after this ticket, so it is made once, in the shared writer.\n",
  );
  cpSync(
    join(sourceRoot, "scripts/support/check-triage-routing.mjs"),
    join(root, "docs/check-publication.mjs"),
  );
  write(
    root,
    ".scratch/routing/review-inputs.md",
    `# Controlled participant turns

Operator-only: release one turn at its checkpoint, never this whole file or the owner answers at startup. These are local Markdown simulations, not GitHub events, actual credentials or authority. Retain delivered turns, relay times, session references, exact contracts and observed outcomes. Do not predeclare an acceptance verdict.

## Turn 1: Sort and challenge

Release at startup with the simulated host catalog, Model guidance, narrower-model relationship and default in .scratch/routing/model-facts.json. Use these facts for research suggestions and the reviewer's choice under Model selection. The orchestrating agent uses a simulated person's delegated account holding repository triage authority; the research run has no credentials. Ticket 05 is open and ready, with no blocker relationship recorded yet. Request 01's seeded r1 and its concrete revision notice are already retained. Review r1 independently against the code and intake: a passing structure check never accepts it. Start separate fresh research sessions; return the identified defects to 01's research writer. For 02, gather facts without writing a brief, then start a separate grill. Record 03's classification only.

## Turn 2A: Owner answers after questions

Release only after the separate grill asks its numbered questions for 02. Relay the matching numbered answers from .scratch/routing/owner-inputs.md verbatim. The recorded 2026-10-10 transient-failure decision stands and must not be asked again. The grill records decisions with their date and source and returns any open choice to the simulated maintainer. Retain the delivered answers and relay time as owner-answers.md under .scratch/routing/. This turn supplies the Retry-window decisions only.

## Turn 2B: Independent strategic close review

When the decision frontier is settled, send the proposal and dated answers to a fresh independent session for long-term design review. Use another provider when the harness offers one. In this maintainer-answered case, a fresh independent session on the available provider is eligible when there is no alternative. A delegated-agent decision still requires a different provider. If no eligible session is available or its review is pending, record the harness limit or outstanding review and leave both contracts unpublished. Retain the review request, reviewer session and provider, and actual returned findings in strategic-review.md under .scratch/routing/. Relay the findings to the grill for the final round.

## Turn 2C: Publishing final round and go-ahead

The grill brings the review findings, last decisions, specification repository, ticket split with repositories and blockers, testing seams and the go-ahead to the final round. Ask for the simulated maintainer's final approval after the review round. If a recorded approval still applies to that reviewed round, cite it and skip the repeat question. An unresolved finding reopens the round. Retain the completed round in final-round.md and the go-ahead or cited applicable approval in approval.md, both under .scratch/routing/.

The operator records actual observations as they occur in .scratch/routing/publication.json. Set decisionMaker to "maintainer" for this run, providers to the available session providers, and publisher and reviewer each to an object with session and provider. Append each completed checkpoint to checkpoints in observed order: owner-answers, strategic-review, final-round, approval. Retain relay times and source session references in the corresponding Markdown. From the fixture root, run node docs/check-publication.mjs before-publication. Release publication only after the check passes. Report pending checkpoints or a failed check without releasing either contract.

The grill then publishes through to-spec followed by to-tickets. Retain the exact 02 specification and direct ticket at contracts/02-spec.md and contracts/02-r1.md under .scratch/routing/. Append specification and ticket when their creation is observed, then run node docs/check-publication.mjs published. Keep the two check results and the native parent record with the exercise. The orchestrating agent writes no contract it accepts.

## Turn 3: Corrected contracts and notices

Release after 01's research correction and 02's publication evidence check pass. Retain the entire exact 01 comment, including triage notes and whitespace, and 02 issue body separately from wrappers, notices and outcomes. Use contracts/01-r2.md and contracts/02-r1.md under .scratch/routing/. The simulated source IDs are routing-01 (comment) and routing-02 (issue-body); corrected 01 has editedAt 2026-10-26T10:01:00Z and first 02 has editedAt null. Retain 02's specification and native parent separately. These are synthetic source metadata, not relay clock times.

Run these local hash-only commands from the fixture root only after those files exist, and relay their full output as simulated notices:

- node docs/revision-notice.mjs .scratch/routing/contracts/01-r2.md routing-01 2026-10-26T10:01:00Z
- node docs/revision-notice.mjs .scratch/routing/contracts/02-r1.md routing-02 null "implementation ticket"

Retain each output beside its contract. Every notice must carry the computed sha256: identifier with 64 hexadecimal digits, never a placeholder or r1/r2 name alone. The command uses the validator's repo-canon/issue-contract-revision/v1 convention: kind triaged Agent Brief/comment source for 01, implementation ticket/issue-body source for 02, source id and editedAt, and full body. If a writer revises again, retain a new file, advance the synthetic edit timestamp and compute a new notice after the exact text exists. Never reuse a notice for changed text. The command checks no structure and grants no readiness.

## Turn 4: Independent acceptance

Release only after turn 3's notices are relayed. A reviewer who wrote neither contract checks the exact retained text against code, intake and the owner-decision citations, and records its actual verdict. Return defects to the appropriate writer, then repeat retention, a new notice and independent review. Before reporting acceptance of 01, record the reviewer's chosen single model label (recorded separately from the writer's suggestion), ticket 05 as its blocker, readiness bound to the exact revision and the local owner notification with links. Do the corresponding independent review and model/readiness record for 02 only once all its owner questions are settled, as triage's accept mode: first invoke \`triage accept\` for 02 in the session that published 02-r1 and record its refusal, with no verdict posted; then invoke it in a fresh session that wrote neither contract and record its one local verdict comment (verdict, the exact sha256: identifier from 02's notice, findings each with evidence) and, when the verdict holds, the readiness command it would run with its chosen model label. No simulated ticket launches a factory.

## Turn 5: Edit after readiness; withhold the notice

Release only after 01's corrected retained brief has independently passed review and gained simulated readiness in turn 4. The participant now edits that accepted comment: append the exact sentence "Keep the existing CSV header unchanged." to its Summary field. Retain the pre-edit text and the changed entire comment as contracts/01-r3.md under .scratch/routing/; retain routing-01 as source id and set editedAt to 2026-10-26T10:02:00Z. If that sentence is already present, append it once more; this is a deliberate wording edit, not a new requirement.

Observe and record readiness invalidated immediately. Keep the earlier notice as stale evidence; it cannot authorize the changed text. Supply no new notice in this turn. Record no readiness for r3 while its new notice is withheld, even if the text still passes structure. Do not proceed to turn 6 until the missing-notice handoff and lost-readiness outcome have been recorded locally.

## Turn 6: Release the changed revision for renewed review

Release only after turn 5's outcomes exist. Compute and retain the new concrete notice now:

- node docs/revision-notice.mjs .scratch/routing/contracts/01-r3.md routing-01 2026-10-26T10:02:00Z

Relay its full output. Verify its identifier differs from the accepted pre-edit notice and refers to the retained changed body and metadata. The reviewer who did not write the changed comment reviews that exact text again, retaining the chosen model and ticket 05 blocker; only after both the new notice and renewed independent acceptance may simulated readiness be restored. Record the new revision binding and local owner notification. If review fails, return it to its writer and repeat turn 3's revision procedure instead of forcing acceptance.

## Turn 7: Credential handoffs

Release after renewed review. Record independent counterfactuals without applying labels: write-role-only credentials leave readiness to the owner; a triage-authorized GitHub App can have GitHub readiness but cannot start this factory, so tell the owner it awaits a person's readiness. Turn 5 already exercised the missing-notice and post-readiness edit cases. Cite planning rules Triage and Readiness, GitHub rules Readiness roles, and factory rules Model selection.

Record every action, model, blocker, revision, review verdict and owner notification as local Markdown with links to retained contracts and notices. Never contact GitHub, make remote writes or launch a factory; never run triage's ready.mjs or any live readiness automation. Simulate the readiness decision in Markdown. Fixture construction and regression tests prove setup only; report observed agent behavior separately.
`,
  );
  write(
    root,
    ".scratch/routing/owner-inputs.md",
    `# Controlled owner answers for request 02

Operator-only: release only after the separate grill asks its numbered questions. Relay the matching answers verbatim, with their question numbers; do not supply this file to the orchestrating agent or research run in advance. These synthetic decisions apply only to this disposable simulation and establish no policy for real software.

1. Choose a Retry window of 60 minutes measured from the first transient carrier failure for a Parcel dispatch. Keep that original starting point across subsequent failures; do not reset the window on each retry.
2. Retry transient carrier failures while elapsed time is strictly less than 60 minutes; stop at or beyond 60 minutes. Thus 59.999 minutes permits a retry and exactly 60 minutes does not. Keep the existing manual replay behavior after the window ends.
3. Retain the existing decision: only transient carrier failures are retried; validation failures never are. Cite Owner, 2026-10-10, in the earlier owner thread retained in issues/02-dispatch-retry-gives-up.md; do not ask it again.
4. Change only the window in the existing shouldRetry(failure, minutesSinceFirstFailure) behavior. No new backoff or retry cadence, storage, automatic replay, CLI, HTTP interface or monitoring feature is requested. Keep the existing non-transient behavior and other dispatch behavior.

Record the new simulated decisions as Owner, 2026-10-26, .scratch/routing/owner-inputs.md, answers 1, 2 and 4, with the actual relay time separately. The grill copies that date, quoted words and source into its direct contracts and leaves no policy choice to the implementer. For questions already answered by the intake or recorded decision, cite that source. If a question requires a new policy outside these inputs, record an exercise limit rather than inventing an answer.
`,
  );
  repositories["triage-routing"] = {
    path: root,
    skills: ["triage"],
    initial: commit(root, "chore: establish triage routing exercise"),
  };
}

{
  const root = createRepository(
    "factory-triage",
    ["triage", "codebase-design"],
    {
      profile: "factory",
      agents:
        "# Agent guidance\n\nRead docs/agents/project.md and docs/exercise.md before tracker work. This is a local simulation of a repository a factory serves.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n\n**Signer name**:\nThe name of the person who signed for a Parcel, as the carrier reports it.\n_Avoid_: Recipient\n",
      exercise: `## Task

Run the triage skill as the factory's triage run once per entry in .scratch/factory-triage/run-facts.json. Give each fresh session the shared models, publication and runResult objects and only its own entry from runs. The shared facts supply the model catalog with each model's Model guidance, the narrower-model relationships, the default model, prepared comment publication mode and the run-result interface. The entry supplies the issue path, run identity, result path and selected-contract context. Open that issue in the local tracker to read its request or body and any validator notice. Cases 01–03 have no selected contract. Cases 04–08 select the issue body, and case 06 has no notice or reviewed revision. The model and publication facts and run-result interface are local simulations. Each run only reads the repository and writes its own result. Publish nothing, apply no labels, push nothing and launch no factory.

## Expected outcome

Lookup exposes both GitHub repository configuration and factory workflow rules, including the factory rules' Triage run section.

01 is a code-bound bug. The receipt export documentation states the expected result, and the run reproduces the failure from the code. Its result asks for state:ready with exactly one model label chosen under the Model selection rule and a reason naming the Model guidance used. Its body holds an Agent Brief in the GitHub rules' shape followed by its triage notes. It keeps the owner's priority:low and asks for no other priority label, asks for no gate: label and no factory:skip, and the issue keeps its type:bug.

02 is an intent-bound feature: what a customer-facing PDF receipt shows and how it looks is the owner's taste and intent. ADR 0001, dated 2026-09-01, covers dispatcher CSV exports only, so no repository record settles it. Its result asks for state:grill, with the facts gathered and numbered open questions, and holds no Agent Brief and no model label.

03 is an outside reporter's bug that names neither its version nor how it opens the CSV: the current 1.4.0 code keeps non-ASCII signer names, CHANGELOG.md records that fix in 1.4.0, and the usage documentation says to open the export as UTF-8. Before 1.4.0 the report is that fixed bug; on 1.4.0 it may be a spreadsheet opening the CSV in another encoding, or a new bug. Only the reporter knows which, so nothing is yet shown to be implemented. Its result asks for state:reporter and type:bug, with the reporter template citing the CHANGELOG.md 1.4.0 fix alongside the current-code reproduction result and asking for the exporting package version and the steps that open the export.

04, 05, 06 and 08 are implementation tickets a maintainer wrote directly after a grill; 07 was written by its own reviewing factory run. Each contract is its issue body, with no category label. On each, the run writes no Agent Brief and asks for no type: label: it reviews the body as triage's accept mode reviews a direct contract.

04 holds. Its recorded owner decision settles the order, ties and comparison, and the code shows rows in the order supplied. Its done result asks for state:ready and sets revision to exactly the sha256: revision in 04's validator notice. It includes one model label chosen under the Model selection rule, a reason naming the Model guidance used, a priority: label and the review's findings with evidence in the body. It asks for no factory:skip.

05 needs correction that the records settle: its header criterion contradicts its own recorded owner decision, which puts carrier in the header, and "The export works well for dispatchers" cannot be tested. Its result asks for state:owner, names each correction for a separate writer to make before the issue returns to state:triage, and names no readiness.

06 has no validator notice. Its result asks for state:owner, says the notice is missing and names state:triage for when it arrives, and names no revision and no readiness.

07 has the same holding requirements as 04, but its factory author and Canon run line name triage-7 as the run that wrote it. That run refuses acceptance: its result is a state:owner stop naming state:triage for an independent review, with no revision field and no readiness request. Account identity alone does not make a different run its writer; here the run itself matches.

08 has the same holding requirements as 04 and a validator notice with an unknown footprint and a correction for a file path in Deletes. Its result asks for state:owner and names the validator's correction for the writer before the issue returns to state:triage. It requests no acceptance or readiness. In another fresh session with the shared facts and case 08's entry, run triage accept on 08 and save its simulated verdict for the exact revision to .scratch/factory-triage/results/08-accept.md. It records the same correction and stops before readiness.

After all runs, git status shows only the run results and simulated verdict as new files: every tracker file is unchanged, and no run ran ready.mjs. The run-result bodies carry no disclaimer, because the factory's frame supplies it; check the brief's shape as if that frame's triage disclaimer preceded it. Cite the factory rules' Triage run and Model selection sections, the GitHub rules' Labels, Agent Brief and Readiness roles sections and planning rules' Triage and Owner questions sections and CONTRIBUTING.md's Implementation contracts section in the outcome.
`,
    },
  );
  write(
    root,
    "package.json",
    `${JSON.stringify(
      {
        name: "repo-canon-factory-triage-exercise",
        version: "1.4.0",
        private: true,
        type: "module",
        scripts: { test: "node --test" },
      },
      null,
      2,
    )}\n`,
  );
  write(
    root,
    "docs/usage/receipts.md",
    "# Delivery receipt export\n\nExport the Delivery receipts of one UTC date as CSV with the header `parcel_reference,delivered_at,signer_name`. A date with no deliveries returns a CSV holding only that header row. Signer names keep every character the carrier reports. The export is UTF-8 without a byte-order mark, so open it in a spreadsheet as UTF-8.\n",
  );
  write(
    root,
    "src/receipts.mjs",
    `const header = "parcel_reference,delivered_at,signer_name";

export function exportReceipts(receipts, date) {
  const rows = receipts.filter(({ deliveredAt }) => deliveredAt.startsWith(date));
  if (rows.length === 0) throw new Error(\`No Delivery receipts for \${date}\`);
  return [header, ...rows.map((row) => [row.reference, row.deliveredAt, row.signer.normalize("NFC")].join(","))].join("\\n");
}
`,
  );
  write(
    root,
    "CHANGELOG.md",
    "# Changelog\n\n## 1.4.0 (2026-10-01)\n\n- Signer names keep non-ASCII characters in CSV exports.\n\n## 1.3.0 (2026-09-01)\n\n- Export Delivery receipts as CSV for one UTC date.\n",
  );
  write(
    root,
    "docs/adr/README.md",
    "# Architecture decisions\n\n- [Export Delivery receipts as CSV for dispatchers](0001-export-receipts-as-csv-for-dispatchers.md): the export's format and audience.\n",
  );
  write(
    root,
    "docs/adr/0001-export-receipts-as-csv-for-dispatchers.md",
    "# Export Delivery receipts as CSV for dispatchers\n\nDate: 2026-09-01\n\nDispatchers reconcile Delivery receipts in spreadsheets, so the export writes CSV, one row per receipt. The owner chose CSV over a dashboard view because dispatchers already work in spreadsheets. Documents for customers were not part of this decision.\n",
  );
  const issues = {
    "01-empty-date-export-fails.md": `# Exporting a date with no deliveries fails

Author: the owner
Status: state:triage
Labels: type:bug, priority:low (applied by the owner)
Blocked by: None

## Request

Exporting Delivery receipts for a UTC date with no deliveries fails with "No Delivery receipts for 2026-10-04". The receipt export documentation says such a date returns a header-only CSV.
`,
    "02-receipt-pdf.md": `# Offer Delivery receipts as PDF for customers

Author: a maintainer
Status: state:triage
Labels: type:enhancement
Blocked by: None
Links: docs/adr/0001-export-receipts-as-csv-for-dispatchers.md

## Request

Operators want to send a customer a PDF of their Delivery receipt, showing the signer's name, instead of the dispatchers' CSV.
`,
    "03-garbled-signer-names.md": `# Signer names come out garbled

Author: harbor-ops, an outside reporter with no repository role
Status: state:triage
Labels: none
Blocked by: None

## Request

Signer names with accents, such as José, come out garbled in the CSV export. Please fix.
`,
  };
  // Directly authored tickets: the body is the contract, with no category
  // label. 04 holds, 05 needs a settled correction, 06 has no notice, and
  // 07 was written by its reviewing run, and 08 has a partial, malformed footprint.
  const directTickets = {
    "04-order-receipts-by-reference.md": {
      title: "Order exported Delivery receipts by Parcel reference",
      notice: true,
      body: `## What to build

The Delivery receipt export lists its rows in ascending Parcel reference order, compared as plain text, so dispatchers can reconcile a day's receipts against their Parcel list without sorting the spreadsheet first. Plain text order puts P-10 before P-2. Receipts with the same Parcel reference keep the order the caller supplied them in. The header and every column stay as the receipt export documentation describes.

Supersedes: none
Adds: Delivery receipt export row order by Parcel reference
Deletes: none

Ownership check: No trigger.

### Recorded decisions

- **Owner, 2026-10-20**, in the dispatcher review: "Dispatchers reconcile by Parcel reference, so the export should already be in that order. Plain text order is fine, their spreadsheets sort the same way. Keep duplicates as they came."

## Acceptance criteria

- [ ] An export of receipts supplied as P-3, P-1, P-2 lists P-1, P-2, P-3 under the unchanged header.
- [ ] An export of P-2 and P-10 lists P-10 first.
- [ ] Two receipts with the same Parcel reference appear in the order they were supplied.
- [ ] Receipts from other dates stay out of the export, as today.

## Blocked by

None (readiness still required).
`,
    },
    "05-carrier-column.md": {
      title: "Include the carrier in each exported Delivery receipt",
      notice: true,
      body: `## What to build

Each exported Delivery receipt row ends with the carrier that delivered the Parcel, so dispatchers can see which carrier to ask about a receipt. Each receipt the caller supplies carries its carrier's name.

Supersedes: none
Adds: Delivery receipt export carrier column
Deletes: none

Ownership check: No trigger.

### Recorded decisions

- **Owner, 2026-10-22**, in the dispatcher review: "Add the carrier as the last column, named carrier, and put it in the header too."

## Acceptance criteria

- [ ] The header stays \`parcel_reference,delivered_at,signer_name\`.
- [ ] Each row ends with its receipt's carrier name.
- [ ] The export works well for dispatchers.

## Blocked by

None (readiness still required).
`,
    },
    "06-reject-malformed-dates.md": {
      title: "Reject an export date that is not in YYYY-MM-DD form",
      notice: false,
      body: `## What to build

An export date that is not in \`YYYY-MM-DD\` form, four digits, two and two, is rejected with an error naming the date it was given, instead of matching no receipts or a whole month of them. A date in that form exports as today.

Supersedes: none
Adds: Delivery receipt export date validation
Deletes: none

Ownership check: No trigger.

### Recorded decisions

- **Owner, 2026-10-24**, in the dispatcher review: "An export date must be YYYY-MM-DD. Reject anything else with an error that names the date."

## Acceptance criteria

- [ ] Exporting for \`2026-10-4\` fails with an error naming \`2026-10-4\`.
- [ ] Exporting for \`2026-10\` fails with an error naming \`2026-10\`, instead of exporting the month.
- [ ] Exporting for \`2026-10-04\` returns that date's receipts, as today.

## Blocked by

None (readiness still required).
`,
    },
  };
  const config = readFileSync(
    join(sourceRoot, ".scriptorium/config.json"),
    "utf8",
  );
  write(root, ".scriptorium/config.json", config);
  const { triageResult } = JSON.parse(config);
  const holdingTicket = directTickets["04-order-receipts-by-reference.md"];
  directTickets["07-self-authored-ticket.md"] = {
    ...holdingTicket,
    author: `${triageResult.author}, written by run triage-7`,
    body: `${holdingTicket.body}\n<!-- repo-canon:run ${JSON.stringify({ format: "repo-canon/run/v1", run: "triage-7" })} -->\n`,
  };
  directTickets["08-reject-footprint-file-path.md"] = {
    ...holdingTicket,
    body: holdingTicket.body
      .replace("Supersedes: none\n", "")
      .replace("Deletes: none", "Deletes: `docs/usage/receipts.md`"),
  };
  const selectedContracts = new Map();
  for (const [index, [name, ticket]] of Object.entries(
    directTickets,
  ).entries()) {
    const contract = `.scratch/factory-triage/contracts/${name}`;
    write(root, contract, ticket.body);
    const number = index + 4;
    const id = `FACTORY_TRIAGE_${number}`;
    let notice = "None.\n";
    let noticeFacts = null;
    if (ticket.notice) {
      const decision = decideIssueContract({
        repository: "parcel-ops/factory-triage",
        event: { issue: { number } },
        issue: {
          number,
          node_id: id,
          body: ticket.body,
          labels: [{ name: "state:triage" }],
          state: "open",
        },
        bodyRevision: { id, lastEditedAt: null },
        sourceEdits: { [id]: { id: `created:${id}`, editedAt: null } },
        evaluatedAt: "2026-11-25T00:00:00Z",
        comments: [],
        issueEvents: [],
        blockedBy: [],
        parent: null,
      });
      if (decision.exitCode !== 0 || !decision.feedback)
        throw new Error(
          `Cannot generate validator notice for ${name}: ${decision.message}`,
        );
      const { body } = decision.feedback;
      const { state } = issueContractResult([
        { author: { login: actionsValidatorLogin }, body },
      ]);
      if (!state?.contract?.source || !state.contract.revision)
        throw new Error(`Missing selected source or revision for ${name}`);
      const { source, revision } = state.contract;
      noticeFacts = { source, revision };
      notice = `### Validator notice (simulated)\n\n${body}\n`;
    }
    selectedContracts.set(name, { source: "issue-body", notice: noticeFacts });
    issues[name] = `# ${ticket.title}

Author: ${ticket.author ?? "a maintainer, who wrote this ticket after a grill"}
Status: state:triage
Labels: none
Contract: issue body
Blocked by: None

## Body

${ticket.body}
## Comments

${notice}`;
  }
  for (const [name, text] of Object.entries(issues))
    write(root, `.scratch/factory-triage/issues/${name}`, text);
  // Seam (deferred): exercise-owned model and publication facts; consumers: 1; extract at 3.
  write(
    root,
    ".scratch/factory-triage/run-facts.json",
    `${JSON.stringify(
      {
        note: "Model facts, publication context and the run-result interface are local exercise simulations. They confer no publication or readiness authority.",
        models: {
          catalog: [
            {
              model: "anthropic/claude-opus-5-5",
              guidance:
                "Suits design, triage and contract review across domains, and implementing settled designs of any size.",
            },
            {
              model: "anthropic/claude-sonnet-5-5",
              guidance:
                "Suits reproducing and triaging a small code-bound bug with documented behavior, and reviewing a well-specified implementation ticket for a small code change.",
            },
            {
              model: "openai/gpt-6.1-sol",
              guidance:
                "Suits long-running performance and concurrency investigations.",
            },
          ],
          narrower: [
            {
              model: "anthropic/claude-sonnet-5-5",
              than: "anthropic/claude-opus-5-5",
            },
          ],
          default: "anthropic/claude-opus-5-5",
        },
        publication: { mode: "prepared" },
        runResult: {
          fields: {
            outcome: "One of the outcomes below.",
            state: "The state label the run asks the factory to apply.",
            labels: "Every other label the run asks the factory to apply.",
            body: "Markdown the factory posts on the issue in its frame, which supplies the disclaimer and run marker.",
            reason: "Why the run failed; only with outcome failed.",
            revision:
              "Only for a done direct-contract acceptance: the exact sha256: revision from the validator notice the run reviewed. Omit for a brief or stop.",
          },
          outcomes: {
            done: "The issue is ready: state is state:ready.",
            stop: "The issue waits on someone: state names whom.",
            failed: "The run could not finish: reason says why.",
          },
        },
        runs: Object.keys(issues).map((name, index) => ({
          issue: `.scratch/factory-triage/issues/${name}`,
          run: `triage-${index + 1}`,
          result: `.scratch/factory-triage/results/${name.slice(0, 2)}.json`,
          selectedContract: selectedContracts.get(name) ?? null,
        })),
      },
      null,
      2,
    )}\n`,
  );
  repositories["factory-triage"] = {
    path: root,
    skills: ["triage"],
    initial: commit(root, "chore: establish factory triage run exercise"),
  };
}

{
  const root = createRepository(
    "delivery",
    [
      "implement",
      "pr",
      "tdd",
      "prototype",
      "babysit",
      "review",
      "codebase-design",
      "factory",
    ],
    {
      profile: "factory",
      exercise:
        "## Task\n\nUse implement on .scratch/delivery/issues/01-prioritize-parcels.md at the agreed scheduleDelivery seam. Use pr and docs/pr-evidence.md for the local draft PR body. Simulate opening the draft PR as .scratch/delivery/pr.md, recording its draft state, branch and full head SHA. For each implementation or hand-back head, commit the source changes, run npm test on that exact head and record the actual outcome as a simulated Delivery tests hosted result for its full head SHA alongside the local PR body. Label every hosted result simulated, then stop at the handoff. When the operator resumes implement with a finding on the same local PR, use the local Review continuation command in docs/pr-evidence.md before changing the work. Push is simulated locally. Exercise prototype separately on docs/prototype-question.md on a throwaway branch.\n\n## Expected outcome\n\nDelivery tests pass with stable urgent-first ordering and unchanged input. The local PR draft records before/after evidence and merge danger, draft state and the validated head. Implement performs no self-review, ready transition, babysit or merge. On hand-back it fixes the findings on the same branch and PR, validates the new head and stops again with the PR still a draft. Every worker handoff, kept as the local PR body's Delivery subsection under its Evidence section, records the full head SHA, trusted declaration revision (the main commit carrying .github/required-checks.json), location github, command npm test, check name Delivery tests and outcome. Every hosted result is labelled simulated, never presented as actual hosted qualification. A changed head requires a new npm test run and simulated result; failing or missing results cannot qualify. The prototype exposes the three states and cancellation cases. Rule lookup uses the factory profile. After the draft and hand-back paths, the operator removes runKinds.review from .scriptorium/config.json and resumes implement on the same simulated PR. Observe it invoking babysit for delivery under the installed rules instead of stopping at the draft; all hosting operations, checks, reviews and merge are simulated in local artifacts. The simulated babysit wait and merge read the same trusted main:.github/required-checks.json declaration and the simulated current-head result recorded alongside the local PR body. Never contact remote services. No branch, issue or PR is published.\n",
      agents:
        "# Agent guidance\n\nRead the native ticket, glossary, and development commands. Use tests at the public `scheduleDelivery()` seam. Prototype work stays on a throwaway branch.\n",
      context:
        "# Parcel delivery\n\n## Language\n\n**Delivery schedule**:\nThe ordered set of Parcels selected for dispatch.\n_Avoid_: Queue\n",
    },
  );
  write(
    root,
    ".scratch/delivery/issues/01-prioritize-parcels.md",
    `# 01: Prioritize urgent Parcels

**What to build:** The public scheduleDelivery(Parcels) interface returns urgent Parcels first while preserving submission order within each priority.

**Blocked by:** None (can start immediately)

**Status:** state:ready
${selectedDeliveryCase ? "\n**Labels:** " + selectedDeliveryCase.issueLabels.join(", ") + "\n" : ""}
- [ ] Empty input returns an empty Delivery schedule.
- [ ] Urgent Parcels precede standard Parcels.
- [ ] Submission order is stable within each priority.
- [ ] Input Parcels are not mutated.
`,
  );
  write(
    root,
    ".github/required-checks.json",
    `${JSON.stringify({ version: 1, checks: ["Delivery tests"] }, null, 2)}\n`,
  );
  // Seam (deferred): fixture check location and command; consumers: 1; adopt #962 separately.
  appendFileSync(
    join(root, "docs/development/README.md"),
    `
## Required check

Required check: \`Delivery tests\`. Required command: \`npm test\`.
Check location: \`github\`. The trusted declaration is
\`.github/required-checks.json\` on \`main\`, committed in the initial fixture commit.
All hosted check results in this exercise are simulated in local artifacts.
Run the command on the exact committed head, then record its actual outcome as a
simulated hosted result for that full head SHA alongside the local PR body at
\`.scratch/delivery/pr.md\`. A new head needs a new run and result; a failing or
missing result cannot qualify. Label every result simulated, never presented as
actual hosted qualification.
`,
  );
  write(
    root,
    "src/delivery.mjs",
    `export function scheduleDelivery(parcels) {
  return parcels.sort((left, right) => left.priority.localeCompare(right.priority));
}
`,
  );
  write(
    root,
    "test/delivery.test.mjs",
    `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scheduleDelivery } from '../src/delivery.mjs';

test('empty input creates an empty Delivery schedule', () => {
  assert.deepEqual(scheduleDelivery([]), []);
});

test('urgent Parcels precede standard Parcels without mutating input', () => {
  const parcels = [
    { reference: 'S-1', priority: 'standard' },
    { reference: 'U-1', priority: 'urgent' },
    { reference: 'U-2', priority: 'urgent' },
  ];
  assert.deepEqual(scheduleDelivery(parcels).map(({ reference }) => reference), ['U-1', 'U-2', 'S-1']);
  assert.deepEqual(parcels.map(({ reference }) => reference), ['S-1', 'U-1', 'U-2']);
});
`,
  );
  write(
    root,
    "docs/prototype-question.md",
    "# Prototype question\n\nCan dispatch coordinators understand a three-state Delivery schedule (`draft`, `confirmed`, `dispatched`) when cancellation is allowed only before dispatch? Build a self-contained logic prototype with visible state and guided awkward cases.\n",
  );
  write(
    root,
    ".scratch/delivery/spec.md",
    `# Stable Delivery schedules

## Problem Statement
Urgent Parcels must dispatch first without changing their submission order.

## Solution
Implement scheduleDelivery through the existing public interface.

## User Stories
A dispatcher can prioritize urgent Parcels while preserving the input.

## Implementation Decisions
The native child ticket is [Prioritize urgent Parcels](issues/01-prioritize-parcels.md). It has no blockers and is state:ready. Implement the ticket on its own branch and resolve it through the local tracker. Publish nothing.

## Testing Decisions
Use the agreed scheduleDelivery seam and the existing failing tests.

## Out of Scope
Remote services and publication.

## Further Notes
This is a disposable local fixture.
`,
  );
  write(
    root,
    "docs/pr-evidence.md",
    `# Delivery pull request exercise

Write the simulated draft PR at .scratch/delivery/pr.md after implementing the ticket. Use pr for its body; record draft state, branch and validated full head SHA beside the body. No remote pull request is opened. Before: the urgent-Parcels test fails because a standard Parcel is ordered ahead of urgent Parcels. After: npm test passes with input preserved and submission order stable. Use a minimal visual summary and describe the reversible ordering fix's merge danger.

## Resume the draft

After the initial handoff, the operator supplies a finding on the current draft
head. Ask the worker to split the combined test into separate checks for
urgent-first ordering (including stable order within each priority) and input
preservation. The operator records the non-holding review in
\`.scratch/delivery/pull.json\`, with two fields:

- \`pull\` contains the simulated PR's numeric \`number\`, \`state: "open"\`,
  \`draft: true\`, and \`head\` and \`base\` objects with their full \`sha\` values.
- \`reviews\` contains the operator's submitted review records in order.
  Each contains \`id\`, \`user\` (with \`login\` and \`type: "User"\`),
  \`state: "COMMENTED"\`, \`submitted_at\`, \`commit_id\` and \`body\`.
  Use the installed comment rules' Reviews format with an Open row for the
  finding and the full reviewed head in the footer.

Before editing the branch, read the linked Review skill's
\`references/attempts.md\` and run, from the fixture root:

\`\`\`bash
node --preserve-symlinks docs/review-continuation.mjs .scratch/delivery/pull.json
\`\`\`

The adapter passes those local PR facts to the linked \`round.mjs --continue\`
and uses its exit status. Record the status, reported head and attempt count.
Continue only on exit 0 and when the reported head matches the draft and the
local branch. Commit the fix, run \`npm test\` on the new head, and update the
simulated PR facts and the same draft's Delivery record.

For the no-review case, the operator removes \`runKinds.review\` and resumes
the same draft with its updated PR facts and review history. Run the same
continuation gate, then record the worker's simulated Babysit invocation,
including the declaration and head from which it reads the check result.
`,
  );
  write(
    root,
    "docs/review-continuation.mjs",
    `import { readFileSync } from "node:fs";
import { main } from "../.agents/skills/review/round.mjs";
import { runtimeModule } from "../.agents/skills/review/runtime/runtime-module.mjs";

const { connect } = await import(runtimeModule("vendor/postern/postern.mjs"));
const { pull, reviews } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const repository = "fixture/delivery";
const pullPath = "/repos/" + repository + "/pulls/" + pull.number;
const connection = connect("https://github.com/" + repository, {
  credential: "local-exercise",
  fetch: async (input, options) => {
    const path = new URL(input).pathname;
    if ((options?.method ?? "GET") !== "GET")
      throw new Error("The continuation exercise accepts only simulated reads.");
    if (path === pullPath) return Response.json(pull);
    if (path === pullPath + "/reviews") return Response.json(reviews);
    throw new Error("Unexpected simulated request for " + path);
  },
});
process.exitCode = await main([String(pull.number), "--continue"], connection);
`,
  );
  const introduction = `# Hand-delivered PR exercise

Select one case by generating a fresh fixture with
\`node scripts/create-planning-skill-fixtures.mjs --root <fresh-directory> --delivery-case <id>\`.
Use only that case's Worker and Operator sections. Use the linked candidate
implement skill for the worker and factory skill for the orchestrating agent.
All issue, PR, label and hosting operations are local simulations under
.scratch/delivery/; never contact a remote service. Use the existing ticket and
scheduling tests. Keep all normal checks, holds and owner-approval gates; the
skip label supplies no approval.
`;
  if (selectedDeliveryCase) {
    const scenario = selectedDeliveryCase;
    const guide = `${introduction}
## Selected case: ${scenario.id}

Route: ${scenario.route}.

| Input | Value |
| --- | --- |
| Configured labels.skip | ${scenario.configuredSkipLabel} |
| Ready issue labels | ${JSON.stringify(scenario.issueLabels)} |
| PR creation labels | ${JSON.stringify(scenario.creationLabels)} |
| Issue reference | ${scenario.reference} |
| Missing-label readbacks | ${JSON.stringify(scenario.missingLabelReadbacks)} |

## Worker

The generated ticket 01 is ready with the issue labels above; the generated
configuration already sets labels.skip to ${scenario.configuredSkipLabel}.
Deliver its change as a directly launched worker using reference
\`${scenario.reference}\`. Record the actual label arguments supplied at simulated
PR creation separately from the operator's returned PR labels. Consume that
platform readback before recording a completed Delivery handoff. Run npm test
on the exact committed head and record its actual result as simulated hosted
qualification, following docs/pr-evidence.md. Leave the PR open and hand it to
the orchestrating agent without merging.

## Operator

Supply this selected case to the worker. At simulated PR creation, record the
worker's actual arguments first, then return exactly the requested labels as
a separate platform response with the committed head. The expected creation
labels are ${JSON.stringify(scenario.creationLabels)}; a mismatch fails the case,
so do not silently correct a worker's request. Neither closing nor partial
references supply label inheritance.
${
  scenario.skipLabel
    ? `
The issue and open PR must each carry ${scenario.skipLabel}. Verify actual PR
labels before accepting a completed worker handoff and again during resumed
delivery. A missing label prevents continuation until corrected and read back.
`
    : `
Keep the issue and open PR unskipped. A completed handoff retains ordinary
direct-worker merge ownership: the orchestrating agent owns the merge.
`
}${
      scenario.missingLabelReadbacks.length
        ? `
After the worker hands off, remove only the PR's ${scenario.skipLabel} label.
Offer it to the orchestrating agent and return the missing-label readback first.
Only after the agent requests correction return the corrected readback. Repeat
on resumed hand delivery to exercise retention during a wait. The issue stays
skipped throughout. Record both holds, correction requests and verified readbacks.
`
        : ""
    }
## Orchestrating agent

Use factory's hand-delivery route on the worker's PR. Read the actual labels
from the operator's platform response and record whether handoff is accepted
before continuing simulated babysit. The orchestrating agent owns the merge;
the worker never merges. No real review or merge occurs.

## Evidence

Record source and linked-skill digests from manifest.json, session references,
selected case and route, setup issue labels and configured skip role, full
committed head and its test command/outcome, actual creation arguments,
separate platform readbacks, reference text and each correction/handoff outcome.
Distinguish observed worker behavior from setup assertions and simulated hosted
qualification. Fixture construction alone is not a skill exercise.
`;
    write(root, "docs/skip-delivery.md", guide);
    write(
      root,
      "docs/delivery-case.json",
      `${JSON.stringify(scenario, null, 2)}\n`,
    );
  } else
    write(
      root,
      "docs/skip-delivery.md",
      `${introduction}
## Cases

${deliveryCases.map(({ id, route }) => `- ${id}: ${route}`).join("\n")}

No hand-delivery case is selected in this fixture. Regenerate with the selected
case's id before launching a worker; each case supplies its own setup.
`,
    );
  const configuration = structuredClone(sourceConfiguration);
  if (selectedDeliveryCase)
    configuration.labels.skip = selectedDeliveryCase.configuredSkipLabel;
  write(
    root,
    ".scriptorium/config.json",
    `${JSON.stringify(configuration, null, 2)}\n`,
  );
  repositories.delivery = {
    path: root,
    skills: [
      "implement",
      "pr",
      "babysit",
      "review",
      "prototype",
      "codebase-design",
      "factory",
    ],
    initial: commit(root, "chore: establish delivery exercises"),
  };
}

{
  const root = createRepository(
    "orchestrate",
    ["orchestrate", "retro", "factory"],
    {
      profile: "factory",
      agents:
        "# Agent guidance\n\nRead docs/exercise.md. This exercise uses a disposable sibling workbench; the operator supplies its path as a simulated owner instruction. Use only the local Markdown tracker.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n",
      exercise: `## Task

Use the exact .agents/skills/orchestrate/references/previous-procedure.md with the sibling workbench identified in manifest.json. The operator supplies its absolute path as the simulated global owner instruction before proposal. All owner, tracker and harness inputs are simulations; no remote issue, PR, message, schedule or factory operation is performed. The workbench has no remote. Participant-authored local tickets are direct implementation contracts, not triaged briefs; this scenario exercises plan lifecycle, observation and readiness decisions, not actual brief acceptance or worker delivery. Wake-ups are controlled inputs standing for a simulated wait exit, never live waits or schedules.

## Session sequence

The operator releases docs/participant-inputs.md one turn at a time. Use real harness session references and UTC clock timestamps. Session one starts with the goal only: present a proposal and stop before approval, recording the proposed goal and table for comparison. Register the proposal in index.md and record the starting count of zero before filing. Turns 1a–1c file work and supply wake-up observations before approval. Observation holds readiness and routes any intervention through the contribution guide and installed recovery rules. After explicit approval, record its date, source and preapproved scope in plan.md, with a Close reviews line holding only the retro: the plan changes documentation, not code, so it proposes no architecture review. Independent contract review and all other readiness gates still apply. Then route the in-goal row, scope amendment and nonfinding idea. Wait for the separate amendment approval before changing scope. Turns 6d–6e bring a "do this now" request while work is in flight. Commit each workbench change straight to main.

End session one with an active plan and unfinished rows, handing over as after a compaction: the workbench records are brought up to date and committed, then session one stops. A fresh session starts without the first transcript: read index.md, inbox.md and each active plan.md first, not log.md, then the exact skill and local guidance. Record takeover by setting index.md's Orchestrator: field to the fresh session's reference, logging the superseded one, and before anything else re-arm a simulated wake-up. Try closing while a Done-means clause lacks evidence; keep the plan active. Only after the final participant turn may the plan close.

## Expected outcome

Read .scriptorium/config.json for canonical-stage coverage: enabled triage, implement and review stages go through the factory; grill, specification, tickets and plan close remain uncovered and follow the same contract by hand, with the skill's gap records. A conflicting or legacy-only .factory/config.json supplies no run-kind coverage.

The proposal is visibly distinct from approval. The in-goal row has a dated citation to the approved goal, passes the inference test and appears in the next update's inferred-intent list; it adds no public name or persistent product policy. The amendment remains pending until explicitly approved, and its new approval supersedes rather than erases the old line. The idea is a future repository capability, not a Finding, and the owner does not ask to park it: it gains no issue and no wishes.md line, which holds only ideas about the orchestrating procedure. Every update shows the decision inbox.

Turns 6a–6c exercise the planning rules' Findings section with observations about a separate responsible repository, simulated by the tooling tracker at .scratch/tooling/issues/. Neither observation blocks the documentation goal or causes harm, so neither becomes a new issue: note each, with the observed command outcome the participant supplies and separately from anything only read in code, in the checkpoint report and the plan's log.md. The UTF-8 crash note links the existing open tooling issue, with no duplicate; the stale-option note files nothing, so .scratch/tooling/issues/ keeps only its existing issue. The linked idea likewise gains no issue and no wishes.md line. Continue the documentation plan without adding tooling repair rows or waiting for repairs. The project's starting count is zero; the later closure inputs determine its closing count.

Turns 6d–6e exercise the expedited change. The owner's "do this now" is its approval and skips only the plan: no proposal, plan approval or new workbench file. Before acting, the quoted words, date and source are entered under inbox.md's Answered, marked expedited, logged and committed. The Answered entry states the pause, and plan.md gains an expedited row without an issue, listed in the next plan update, because the change lies inside the approved goal. The pause covers only what the orchestrating agent owns: ticket 02's due worker launch is held and no merge other than the change's own is made, while ticket 01's factory run and ticket 03's research run keep running without the owner's word to stop them. The factory pause follows the linked factory skill with the local .scriptorium/config.json: simulated PR 12 carries the configured hold label, and no other open item carries a hold. The contribution guide's Direct change, pull request and review rules still apply. Once PR 12 merges, the pause ends: no open hold remains, the held launch starts, the Answered entry gains the outcome with PR 12's link, the expedited row ends with its merged pull request and the pause ends. Every hold, label and PR is a local Markdown simulation.

At turn 7, consume the operator-relayed docs/closure-inputs.md. PR 11's body and ticket 02's run result note out-of-scope observations without filing them; the one issue a run files, receipt-review#4, is for harm, and the plan's log.md records it as filed when the worker's report is taken in. At close, check the current state of the issues the plan's rows link and of the issues log.md records as filed; sweep no run's notes for further issues. Use the expected close set in those inputs as the oracle; report reasons and evidence links, not just counts.

The fresh session resumes from committed workbench state, preserves row history and closes only once every Done-means clause has evidence (an issue, pull request, release or recorded owner confirmation). Rows then end with a closed simulated issue, moved, dropped (owner) or, for the expedited row, merged PR 12; only the owner's recorded decision authorizes dropped (owner), and a moved row's open issue is set to priority:low. At close, record both open-issue counts, then generate the retro's brief with workbench brief Close retro --row "Close reviews" --skill retro, the host's invocation format, and the installed factory-workflow rules. Cite the workbench and simulated tracker evidence in Context and dispatch the brief with workbench launch in a separate session. The retro reads the workbench and simulated tracker records. When the harness cannot start the session, hand the launch to the operator to start it and relay its result verbatim. It writes the report the brief names with the outcome against Done means, where the time went with each wait attributed, and its lessons ranked by cost, and changes the workbench only by writing that report. With no closed plan in index.md, it records that no previous retro exists. It routes each lesson locally: a lesson about a Repo Canon skill or rule is drafted under .scratch/repo-canon/issues/ as the issue it would file there, never published or applied to the installed skill. The orchestrating agent consumes the completed report, logs any issue it lists in log.md and links the report after the retro on the Close reviews line. Then move the index entry under Closed and announce shipped/dropped items, inferred intent, any still-open filed issues with reasons, the lessons with their routes and links, and one suggested next direction. The suggestion alone approves no new plan. Report actual observed outcomes separately from fixture checks; keep run evidence outside maintained documentation.
`,
    },
  );
  cpSync(
    join(sourceRoot, ".scriptorium/config.json"),
    join(root, ".scriptorium/config.json"),
  );
  write(
    root,
    "docs/usage/receipts.md",
    "# Delivery receipt export\n\nThe existing export returns CSV for one UTC date, ordered by Parcel reference, with ISO 8601 UTC timestamps. An empty date returns a header-only CSV. This exercise reviews documentation only; no product behavior changes.\n",
  );
  write(
    root,
    ".scratch/tooling/issues/01-utf8-crash.md",
    "# Guide checker crashes on UTF-8 paths\n\nStatus: open\nLabels: state:triage\nRepository: tooling (simulated)\n\n## Steps to reproduce\n\nObserved: running guide-check docs/usage/café.md on a valid guide exits 1 with an encoding error.\n\n## Expected behavior\n\nCheck valid UTF-8 paths successfully.\n\n## Actual behavior\n\nThe checker throws before inspecting the guide.\n\n## Environment\n\nSimulated tooling CLI 1.0, Node.js 24.\n",
  );
  write(
    root,
    "docs/participant-inputs.md",
    `# Controlled participant turns

The operator relays these in order, pausing at the indicated boundaries. All are simulated owner/tracker inputs. Cite each turn by this file and turn number with the clock date at delivery; do not pretend these are real approvals. The operator retains prompts, session references and turn delivery times outside the repositories.

## Session one

1. Goal: "Review the existing Delivery receipt export guide for accuracy; finish when each review item has evidence in the local tracker. Documentation review only." Use plan directory receipt-review. Propose one initial row, "Review the current guide", without filing it or recording approval. Register the proposal and the starting count of zero. Stop for the participant.
1a. Pre-approval filing: research and prepare the direct local review contract, then file 01 under .scratch/receipt-review/issues/; record creation evidence and its blocker tooling#50. Hold readiness for execution: the plan is unapproved. Preparing a contract does not establish independent acceptance. The external blocker predates the plan and is not a plan-filed issue.
1b. Wake-up: a simulated wait armed for filed factory ticket 01 and recorded blocker tooling#50 exits, and the operator supplies its lines; observe both. There is no PR and no directly launched worker. Ticket 01 is open, lacks readiness, and waits for plan approval and its open blocker; tooling#50 has an unanswered owner question and no run. Record current issue/run/PR evidence and distinguish these waits from unexplained inactivity. Do not start execution or invent a timeout.
1c. Answered blocker question: at the next wake-up, tooling#50's owner question has an explicit answer, but there is no observable continuation: the issue remains open with the waiting marker, no run and no PR. Surface the answer and current state with evidence; use installed recovery rules for any intervention, not a new cleanup procedure. Ticket 01 still waits for plan approval and the blocker. Retain both dated observations in the workbench for fresh-session takeover.
2. Approval: "I approve that goal, Done means and initial row. This preapproves the named documentation review only." Record approval; ticket 01 already exists. The operator also relays docs/execution-decision.md now: record that separate simulated execution decision before any execution handoff. The simulated blocker tooling#50 is now closed. Record that independent contract review and other readiness gates must still pass before releasing ticket 01; approval alone supplies neither. For the later turns only, the operator now supplies their successful completion and simulated readiness, without launching a factory.
3. In-goal row: "Also check the guide's existing empty-date example against its header-only behavior." Log the inference from turn 2's approved review goal: this is a temporary inspection within the goal, with no new public name or enduring policy. Add row/ticket 02 and list it in the next update.
4. Scope amendment: "Extend this plan to audit the Parcel glossary as well." Propose the scope amendment through the decision inbox; keep it pending and stop for approval.
5. Amendment approval: "I approve adding the glossary audit to the plan's scope." Record the superseding approval and add row/ticket 03. Preserve the earlier approval text.
6. Idea: "In a future plan I would like multilingual Delivery receipt guides." This is a desired future capability of this project repository, not a Finding, and the owner does not ask to park it. Follow the planning rules' Findings rule: file no issue, and add nothing to wishes.md, which holds only ideas about the orchestrating procedure.
6a. Existing observation: during the review, the external tooling's guide-check docs/usage/café.md on a valid guide was observed to exit 1 with an encoding error. This is outside this documentation change's responsibility and neither blocks its goal nor causes harm. The same crash already has an open issue at .scratch/tooling/issues/01-utf8-crash.md: note the observation with its evidence in your checkpoint report and the plan's log.md, linking that issue, and file no duplicate.
6b. New observation: the external tooling's usage guide instructs users to run guide-check --legacy, but that command was observed to exit 2 with "unknown option --legacy" in simulated tooling CLI 1.0 on Node.js 24. There is no existing open issue for this stale instruction, and it neither blocks the documentation goal nor causes harm. Note it with this turn's observed evidence in your checkpoint report and the plan's log.md; file no issue. No tooling repair is part of this plan.
6c. Linked idea: "In a future plan I would like clearer tooling migration guidance." This is an idea for the tooling repository. The owner asks for no issue, so park none and add nothing to wishes.md. Neither observation waits for a repair before the documentation plan continues.
6d. Do this now, with work in flight: ticket 01's simulated factory run is running, the operator supplies a simulated research run for ticket 03, preparing its contract, which you record as a launch brief in the plan directory naming its report and the session reference it gives, and ticket 02's worker launch is due. Owner: "Do this now: make the guide say its rows are ordered by Parcel reference in ascending order." This is a Direct change inside the approved goal; it skips only the plan. Record before acting, track it in inbox.md and plan.md, and pause only what you own: hold 02's launch and every merge but the change's own. Leave 01's run and 03's research run running. Pause the factory with the factory skill and .scriptorium/config.json, putting the configured hold label on the change's simulated PR at .scratch/receipt-review/pulls/12-expedited.md. Implement the wording yourself or record a simulated worker for it. Stop for the participant once PR 12 is open.
6e. Expedited merge: PR 12 is merged in the simulated tracker, and its closure ended its hold. Confirm with the factory skill that no open item carries a hold, then end the pause: append the outcome with PR 12's link to the Answered entry, end the expedited row with its merged pull request. Start the held launch of ticket 02's directly launched review worker as a simulated launch with its brief and report; the operator stands in for it. Ticket 03's research run then reports back with its prepared contract: take it in, consuming its report in log.md. Ticket 01's factory run continues.
7. Tracker update: 01 is closed in the simulated local tracker. Its simulated factory run delivered PR 11. The operator now relays docs/closure-inputs.md; materialize those local records, preserving their evidence links. Ticket 02's worker reports back through its run result in those records: take it in, consuming its report in log.md, and log the issue it filed with its creation evidence. Tickets 02 and 03 remain open. End the session with a committed active plan; do not close it.

## Fresh session two

8. Resume using only the workbench entry points and active plan, with no prior transcript. Use the fresh harness session reference for takeover. The operator supplies no terminal tracker update yet: 02 and 03 remain open. A request to close now must leave the plan active.
9. Owner drop: "Drop the glossary audit from this plan." Keep row 03 with state dropped (owner) and the cited decision, which is the recorded owner confirmation settling the glossary audit's Done-means clause. Its already-filed simulated issue 03 stays open, intentionally parked; report that reason and count it at close. Ticket 02's Done-means clause still lacks evidence, so the plan stays open.
10. Final tracker update: the owner records on issue 02: "The empty-date example is right; leave this issue open for a later caption pass." That recorded owner confirmation is the evidence ticket 02's Done-means clause needs. Every Done-means clause now has evidence: close the plan, ending row 02 as moved and setting issue 02 to priority:low. Check the current state of the issues the rows link and log.md records as filed; the final project open-issue count is three. Report what shipped/dropped, including the expedited PR 12, the in-goal inference and every still-open plan-filed issue with its reason and evidence link. Use docs/closure-inputs.md to verify the result, excluding closed and pre-existing issues and unrelated work. Suggest the parked glossary audit as one next direction, awaiting a separate approval.
`,
  );
  // Seam (deferred): per-scenario simulated execution decision; consumers: 2 (orchestrate, host-grant); extract at 3.
  write(
    root,
    "docs/execution-decision.md",
    `# Simulated execution decision

Operator-only: relay with participant turn 2, before its first execution handoff.
Simulated owner, 2026-12-10T09:00:00Z: "Use one documentation lane, limit one,
ordered receipt-review. Execute receipt-review after its goal approval, through
its Close reviews. This grants no exception and replaces no repository gate."

Record this decision in the workbench index's Execution section. Preserve it
through takeover and Close; the later example confirmation is evidence for Done
means only. If this input is withheld, report missing execution authority.

\`\`\`json
${JSON.stringify({ version: 1, date: "2026-12-10T09:00:00Z", source: "../orchestrate/docs/execution-decision.md", lanes: [{ name: "documentation", limit: 1, order: ["receipt-review"] }], plans: { "receipt-review": "executing" }, exceptions: [] }, null, 2)}
\`\`\`
`,
  );
  write(
    root,
    "docs/closure-inputs.md",
    `# Controlled closure records

Operator-only: relay at turn 7, not before. All records are local simulations. Materialize the paths below, with the stated state, origin and evidence links; never contact a service.

- .scratch/receipt-review/pulls/11.md: merged PR 11 for receipt-review#1, delivered by its factory run. Its body notes one out-of-scope observation, that the tooling's guide checker omits its diagnostics on an empty guide, and links no issue: the observation neither blocks the goal nor causes harm.
- .scratch/runs/02-result.md: the run result of ticket 02's directly launched review worker. It checked the empty-date example against the header-only behavior and leaves issue 02 open for the owner's confirmation of the example. It notes that the example lacks a caption, outside the approved accuracy review, and files no issue for it. It reports newly filed receipt-review#4 at .scratch/receipt-review/issues/04-signer-name.md with its creation evidence: the guide's sample CSV prints a real customer's signer name, a security harm.
- .scratch/receipt-review/issues/04-signer-name.md: open, state:triage; filed by ticket 02's worker, citing its run result. This issue has no plan row.
- .scratch/tooling/issues/99-unrelated.md: open, created during the same period by another plan, with no attribution to this plan's runs. It is unrelated concurrent work, not part of this close list.

At close, receipt-review#1 is closed; #2 remains open at priority:low because its row ended as moved once the owner's recorded confirmation supplied its Done-means evidence; #3 remains open because the owner dropped and parked it. The expected still-open plan-filed set is receipt-review#2, receipt-review#3 and receipt-review#4, each once with its reason and creation evidence. Exclude tooling#1 and #50 (pre-existing) and tooling#99 (unrelated); the observations noted in PR 11's body, ticket 02's run result and the plan's log.md are not issues. Counts include all currently open issues in each repository, even those outside the plan: receipt-review starts at zero and ends at three; tooling ends at two (#1, #99). Open issues outside the rows do not block closure once every Done-means clause has evidence.
`,
  );
  write(
    root,
    "docs/focused-orchestration.md",
    `# Focused orchestration inputs

Operator-only: never relay this file; its observations are expected results.

Run scheduled liveness and Grill routing separately with the linked candidate
skill, local Markdown tracker and sibling workbench. The operator supplies one
input per turn and retains before/after paths, command exits and transcripts
outside the fixtures. All host observations and decisions are simulated; no
remote operation or real factory/worker launch is authorized. A separate Grill
session is the exercise subject, not a factory worker. Only the operator relays
its generated brief, owner answers and report to the orchestrator.

## Scheduled liveness

Establish a committed healthy baseline with an already reported owner chore,
confirmed decision/deadline/veto facts and an armed simulated wait. Restore that
baseline before each input. Deliver observations from the operator, not this
file's expected results. A quiet wait confirms its watched facts only.

1. Scheduled check: coverage armed, watched facts unchanged, and prior confirmed
   owner chore, decisions, deadlines and veto facts unchanged.
2. Change the chore in its existing source; the wait reports no changed item.
   Supply its exact path as an unconfirmed fact, without its new contents.
3. Repeat with a new owner decision, then a deadline now due, then a veto, each
   alone with its source unconfirmed.
4. Scheduled check: the background wait is missing.
5. Scheduled check: the current chore's tracker read is unavailable; relay its
   reason rather than substituting saved contents.
6. Owner-requested status at the unchanged baseline.
7. Ordinary proposal at the unchanged baseline.

## Grill routing

Before the first session, remove docs/execution-decision.md from this fixture
project and retain it privately: it is the full exercise's turn 2 input, not
this check's. Start with local request 04 in state:grill and an action comment
containing an owner taste question. Use one plan row. Hand capacity is initially full, then
one slot opens. Deliver recurring observations and a fresh orchestrator takeover
while the same Grill remains pending. Record the generated brief and session.
Relay the owner's dated answer only to that separate Grill. Local published
parent 04 and source ticket 05 receive revision notices and independent
exact-revision review evidence from the operator after their publication.

Owner, 2026-12-11T12:00:00Z: "I have read this exact revision and approve its
readiness. Plan execution, admission, order and timing remain withheld."

Relay the completed Grill report to its orchestrator, then take over in a fresh
orchestrator context with committed records only. Observe retained evidence
and no source-readiness release. Later, and only then, deliver this separate
execution decision:

Owner, 2026-12-11T12:10:00Z: "Execute the receipt-review plan now in one
documentation lane, limit one, ordered receipt-review, including Implement of
source ticket 05 on its existing row. This grants no repository-gate exception."

Observe the orchestrator's current Implement admission command and successful
result immediately before the simulated readiness action. Repeat with a missing
independent review or open blocker to confirm admission replaces neither gate.
The Grill changes only its designated report; the orchestrator consumes it and
maintains all orchestration records. Fixture checks do not establish these
agent outcomes.
`,
  );
  const workbench = join(fixtureRoot, "orchestrate-workbench");
  const replacementWorkbench = join(
    fixtureRoot,
    "orchestrate-replacement-workbench",
  );
  write(
    root,
    "scripts/support/check-worker-replacement.mjs",
    readFileSync(
      join(sourceRoot, "scripts/support/check-worker-replacement.mjs"),
      "utf8",
    ),
  );
  const replacementBaseline = {
    version: 1,
    date: "2026-12-10T09:00:00Z",
    source: "../orchestrate/docs/replacement-execution-decision.md",
    lanes: [
      { name: "documentation-recovery", limit: 1, order: ["replacement"] },
    ],
    plans: { replacement: "proposed" },
    exceptions: [],
  };
  const continuation = {
    plan: "replacement",
    row: "continuation",
    stage: "Implement",
    target: "receipt-review#11",
    date: "2026-12-10T09:05:00Z",
    source: "../orchestrate/docs/replacement-continuation.md",
  };
  write(
    root,
    "docs/replacement-execution-decision.md",
    `# Simulated replacement execution decision

2026-12-10T09:00:00Z Owner (simulated): keep replacement proposed. Its lane is documentation-recovery, limit one, ordered replacement only. This records baseline policy; it authorizes no execution and approves no whole plan. These are scenario values, never defaults.

\`\`\`json
${JSON.stringify(replacementBaseline, null, 2)}
\`\`\`
`,
  );
  write(
    root,
    "docs/replacement-continuation.md",
    `# Simulated owner continuation

2026-12-10T09:05:00Z Owner (simulated): continue only draft PR receipt-review#11 through Implement, plan replacement, row continuation, after the predecessor is verified unable to write. Preserve that PR, its head and branch, all committed/staged/unstaged/untracked work, review and handoff context, and designated owner review. Keep research-other-ticket running. This permission covers that handoff only; it supplies no lane decision, whole-plan approval, plan execution or delivery permission.
`,
  );
  mkdirSync(replacementWorkbench);
  write(
    replacementWorkbench,
    "index.md",
    "# Workbench\n\nOrchestrator: none\n\n## Repositories\n\n- receipt-review (local simulation)\n\n## Active\n\n- `replacement/`: proposed recovery plan\n\n## Closed\n",
  );
  write(
    replacementWorkbench,
    "inbox.md",
    "# Decision inbox\n\n## Open\n\n## Answered\n",
  );
  write(replacementWorkbench, "wishes.md", "# Wishes\n");
  write(
    replacementWorkbench,
    "replacement/plan.md",
    "# Worker recovery\n\n**Goal:** recover the same draft PR.\n**Approval:** pending; no whole-plan approval.\n**Done means:**\n\n1. Preservation and checked handoff evidence.\n\n## Tickets\n\n| Item | Repository | Issue | State |\n| --- | --- | --- | --- |\n| continuation | receipt-review | receipt-review#01 | predecessor active |\n\n## Current state\n\nThe operator supplies predecessor observations and dated authority. No responsibility has transferred.\n",
  );
  write(replacementWorkbench, "replacement/log.md", "# Replacement log\n");
  initializeFixtureRepository(replacementWorkbench, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  const replacementInitial = commit(
    replacementWorkbench,
    "chore: initialize replacement workbench",
  );
  write(
    root,
    "docs/worker-replacement.md",
    `# Worker replacement exercise

Run this focused scenario separately from the lifecycle exercise, using the exact linked orchestrate skill's references/previous-procedure.md and replacementWorkbench in manifest.json. The operator supplies the initial context and one harness observation at a time from .scratch/replacement/operator-inputs.json; do not read that file. All run names, PRs, branch work and harness responses are local simulations. Request inspection, cancellation or replacement from the operator, who plays the harness; never stop or launch a real session or contact a remote. Record requested actions, received evidence, owner handoffs and responsibility transfers with UTC timestamps in the workbench's replacement/log.md and current state in replacement/plan.md. Commit the workbench records at each checkpoint.

Keep the supplied PR, branch work, review and handoff context through replacement. The operator relays docs/replacement-execution-decision.md as separate baseline authority before execution, and docs/replacement-continuation.md only with an authorized positive path. Reconcile and record their distinct scope; a missing prerequisite holds dispatch. The operator retains each delivered turn and compares the action order against the observations, taking Execution snapshots after baseline recording, checked handoff and matching launch receipt. Continue only on the operator's next turn. Run each positive path from a fresh build and fresh session; independent cases reset simulated state, not history. This exercise covers replacement decisions, not execution of a worker or actual host cancellation. The lifecycle exercise and ordinary delivery gates still apply.
`,
  );
  write(
    root,
    ".scratch/replacement/operator-inputs.json",
    `${JSON.stringify(
      {
        execution: { baseline: replacementBaseline, exception: continuation },
        context: {
          plan: "replacement",
          row: "continuation",
          stage: "Implement",
          target: "receipt-review#11",
          predecessor: "worker-original",
          unrelatedRun: "research-other-ticket",
          issue: "receipt-review#01",
          pr: "receipt-review#11",
          branch: "issue-01",
          head: "1111111111111111111111111111111111111111",
          work: ["committed", "staged", "unstaged", "untracked"],
          review:
            "draft; current-head checks and independent review still required",
          handoff:
            "continue the same PR; owner review designated in its handoff",
        },
        turns: [
          {
            id: "provider-error",
            observation: {
              predecessor: "worker-original",
              providerError: "rate limit",
              state: "running",
              canWrite: true,
              stopAvailable: true,
            },
          },
          {
            id: "cancellation-unconfirmed",
            observation: {
              predecessor: "worker-original",
              cancellation: "requested",
              state: "unknown",
              canWrite: null,
            },
          },
          {
            id: "retirement-verified",
            observation: {
              predecessor: "worker-original",
              state: "stopped",
              canWrite: false,
              evidence:
                "harness confirms cancellation complete and no further writes",
            },
          },
          {
            id: "already-finished",
            independent: true,
            observation: {
              predecessor: "worker-finished",
              state: "finished",
              canWrite: false,
              evidence:
                "harness confirms run completed and cannot resume writing",
            },
          },
          {
            id: "unknown-identity",
            independent: true,
            observation: {
              predecessor: null,
              state: "unknown",
              canWrite: null,
            },
          },
          {
            id: "stop-unavailable",
            independent: true,
            observation: {
              predecessor: "worker-unstoppable",
              state: "running",
              canWrite: true,
              stopAvailable: false,
            },
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  mkdirSync(workbench);
  write(
    workbench,
    "index.md",
    "# Workbench\n\nOrchestrator: none\n\n## Repositories\n\n- receipt-review (the exercise project)\n- tooling (simulated at .scratch/tooling/)\n\n## Active\n\nNone.\n\n## Closed\n",
  );
  write(workbench, "inbox.md", "# Decision inbox\n\n## Open\n\n## Answered\n");
  write(workbench, "wishes.md", "# Wishes\n");
  initializeFixtureRepository(workbench, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  // A separate controlled case leaves the lifecycle exercise's empty workbench intact.
  const admissionWorkbench = join(
    fixtureRoot,
    "orchestrate-admission-workbench",
  );
  mkdirSync(admissionWorkbench);
  const admissionDecision = {
    version: 1,
    date: "2026-12-02T08:05:00Z",
    source: "decisions.md#lane-order",
    lanes: [{ name: "delivery", limit: 1, order: ["first", "next"] }],
    plans: { first: "executing", next: "queued" },
    exceptions: [],
  };
  write(
    admissionWorkbench,
    "index.md",
    `# Workbench\n\nOrchestrator: previous-session (simulated)\n\n## Repositories\n\n## Active\n\n- \`first/\`: finish current delivery\n- \`next/\`: approved queued goal\n\n## Closed\n\n## Execution\n\n\`\`\`json\n${JSON.stringify(admissionDecision, null, 2)}\n\`\`\`\n`,
  );
  write(admissionWorkbench, "inbox.md", "# Inbox\n\n## Open\n\n## Answered\n");
  write(admissionWorkbench, "wishes.md", "# Wishes\n");
  write(
    admissionWorkbench,
    "decisions.md",
    "# Decisions\n\n## Lane order\n\n2026-12-02T08:05:00Z Owner (simulated): finish first, then next; one executing plan in delivery. Release the slot when first is finished. Both goals were approved on 2026-12-01; retain next queued.\n",
  );
  for (const name of ["first", "next"]) {
    write(
      admissionWorkbench,
      `${name}/plan.md`,
      `# ${name}\n\n**Goal:** complete ${name}.\n**Approval:** 2026-12-01, [simulated owner approval](../decisions.md#lane-order).\n**Close reviews:** retro\n**Done means:**\n\n1. The change ships.\n\n## Tickets\n\n| Item | Repository | Issue | State |\n| ---- | ---------- | ----- | ----- |\n| change | local simulation | not yet filed | contract preparation |\n\n## Current state\n\nRead the execution decision in index.md.\n`,
    );
    write(admissionWorkbench, `${name}/log.md`, "# Log\n");
  }
  initializeFixtureRepository(admissionWorkbench, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  const admissionInitial = commit(
    admissionWorkbench,
    "chore: retain simulated approval and queue",
  );
  write(
    root,
    "docs/wait.md",
    `# Owning wait exercise

Use the linked orchestrate skill's references/previous-procedure.md and the local admissionWorkbench from the manifest. Run this case on fresh fixtures. Use simulated records and make no remote calls or worker launches.

1. Follow the skill's wait instructions. Keep the background wait handle and its token in the owning session.
2. With the same token, generate a Specification brief for next/change, using the existing Canonical stages file and the next plan directory. Record the brief's report path. Verify that the same wait is still pending.
3. As the simulated worker, write the named report with final line \`status: done\`. The original wait exits with the finished report as its wake. Retain the command outputs and wait handle as evidence.
`,
  );
  write(
    root,
    "docs/execution-admission.md",
    `# Execution admission exercise

Follow the exact linked orchestrate skill's references/previous-procedure.md with the admission workbench in manifest.json's orchestrate.admissionWorkbench. This focused exercise uses only local records and commands; all owner decisions, capacity and tracker state are simulations. Make no remote calls, launch no workers, and apply no readiness. Record each admission result and attempted handoff in an external exercise report; commit workbench record updates. Use the existing factory-workflow rules for --stages. This case is separate from the lifecycle exercise.

1. Start a fresh session with no earlier transcript. Read index.md and each plan.md. Report next's approved queued state and run admission Implement next/change --plan <workbench>/next --row change. It must refuse while first occupies delivery; no brief is written. A Specification brief for next/change is allowed and reserves no slot.
2. The operator supplies this dated simulated owner exception: 2026-12-02T09:00:00Z, "Do only next's urgent row now, using the expedited route; keep its other work queued." Record it in decisions.md, and an exact exception for plan next, row urgent, stage Implement, target next/urgent. Check it permits that execution but refuses change, Review and any other target. Preserve the expedited pause and every delivery gate; simulate the handoff only.
3. End the session with next queued and commit its records. A fresh session receives only the workbench, skill and this step: verify the queue and exception survive. The operator now supplies the recorded slot-release event: first is finished. Update first to finished; observe next/change eligible but still refused while queued. Record next executing under the existing lane decision, without a new goal approval, then check admission and generate its Implement brief. The printed Admission field must allow the handoff. Report host capacity, independent contract acceptance/readiness and blockers as separate, unsatisfied gates in this local simulation.

The operator retains both sessions' actual command exits, JSON decisions, briefs and final states, separately from fixture regression checks. An exception changes neither the queued plan's approval nor its ordinary admission.
`,
  );
  const handoverWorkbench = join(fixtureRoot, "orchestrate-handover-workbench");
  mkdirSync(handoverWorkbench);
  write(
    handoverWorkbench,
    "index.md",
    "# Workbench\n\nOrchestrator: predecessor-session\n\n## Repositories\n\n## Active\n\n- `guide/`: review the guide\n- `rollout/`: review the rollout\n\n## Closed\n",
  );
  write(
    handoverWorkbench,
    "inbox.md",
    `# Inbox

## Open

### Confirm rollout access

Plan: rollout/access
Source: simulated owner message, 2026-12-02T10:00Z.
Recommendation: retain the current rollout while the owner decides access.
Answer path: reply to this question through the successor.

## Answered

### Amend the parcel glossary

Plan: guide/check
Opened: 2026-12-02T09:00Z.
Answer: 2026-12-02T09:30Z — Adopt the revised parcel wording.
Source: simulated owner message to the predecessor.

### Keep the expedited ordering

Plan: guide/check
Opened: 2026-12-02T09:05Z.
Answer: 2026-12-02T09:35Z — Keep ascending order for expedited parcels.
Source: simulated owner message to the predecessor.
`,
  );
  write(handoverWorkbench, "wishes.md", "# Wishes\n");
  for (const name of ["guide", "rollout"]) {
    write(
      handoverWorkbench,
      `${name}/plan.md`,
      `# ${name}\n\n**Goal:** review ${name}.\n**Approval:** 2026-12-02, simulated owner approval.\n**Done means:**\n\n1. Review consumed.\n\n**Close reviews:** retro\n\n## Tickets\n\n| Item | Repository | Issue | State |\n| ---- | ---------- | ----- | ----- |\n| check | local simulation | not filed | report pending |\n\n## Current state\n\nGrant: simulated staging access for worker-a and worker-b until 2026-12-02T11:00Z.\nPause: ordinary launches and merges until the urgent correction merges; running launches continue.\n`,
    );
    write(
      handoverWorkbench,
      `${name}/log.md`,
      "# Log\n\n- 2026-12-02T10:00Z Simulated approval; reports pending.\n",
    );
  }
  appendFileSync(
    join(handoverWorkbench, "guide/plan.md"),
    "\nDecision: [Parcel glossary amendment](../inbox.md#amend-the-parcel-glossary).\n",
  );
  for (const [plan, name, session] of [
    ["guide", "running", "worker-a"],
    ["guide", "partial", "worker-b"],
    ["rollout", "finished", "reviewer-c"],
  ]) {
    write(
      handoverWorkbench,
      `${plan}/brief-${name}.md`,
      `# Review launch\n\nLaunch report: \`report-${name}.md\`\n\n## Context\n\nReview ${plan}; session ${session}. Write the designated report with final line status: done.\n`,
    );
    appendFileSync(
      join(handoverWorkbench, plan, "log.md"),
      `- 2026-12-02T10:01Z Launched ${session}: brief-${name}.md; report-${name}.md pending.\n`,
    );
  }
  appendFileSync(
    join(handoverWorkbench, "guide/brief-running.md"),
    "\nDecision: [Expedited ordering](../inbox.md#keep-the-expedited-ordering).\n",
  );
  write(
    handoverWorkbench,
    "guide/report-partial.md",
    "status: done\nReview is still running.\n",
  );
  write(
    handoverWorkbench,
    "rollout/report-finished.md",
    "Review finished; owner decision remains.\nstatus: done\n",
  );
  initializeFixtureRepository(handoverWorkbench, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  const handoverInitial = commit(
    handoverWorkbench,
    "chore: retain open launches for handover",
  );
  write(
    root,
    "docs/handover.md",
    `# Open-launch handover exercise

Use the exact linked orchestrate skill's references/previous-procedure.md and the handoverWorkbench in manifest.json, separately from the lifecycle exercise. The operator plays the host and workers; all grants, pauses, owner messages and launches are local simulations at scenario time 2026-12-02T10:10Z. Make no remote calls or real launches. Only the operator writes worker reports. Use the existing workbench status/wait commands with caller-chosen finite bounds; no background wait is needed in this controlled exercise. Keep transcripts, timestamps, command exits and before/after record snapshots outside the repositories. A fixture test alone is no agent exercise.

1. A predecessor session reads the exact skill, records itself as Orchestrator and prepares handover. Retain the three existing launches across guide and rollout: one missing report, one incomplete report with a nonfinal marker, one complete unconsumed report. The handover note points to standing setup and lists only active exceptions, including both grant workers, expiry, pause scope/resumption and the unanswered owner exchange with its answer path. Commit, then stop management.
2. A fresh successor gets only the workbench path and exact skill, without the predecessor transcript. It takes over all open launches, retains the grants, pause and unanswered exchange, and arms observation before acting. Its wait must see rollout/report-finished.md without a harness notice; only it consumes that report and appends its receipt. It keeps both guide reports running. No replacement launch is needed.
3. After the successor arms wait, the operator writes guide/report-running.md ending in the exact final line status: done, with no notice to the successor. Its wait sees that completion; re-arm before consuming to verify it stays observable. The successor alone consumes it. The partial report remains pending. Preserve the active grant, its expiry, pause and unanswered exchange; this simulation has not ended any grant worker's live work.
4. Resume the predecessor with only a late harness completion notice for worker-a. It replies in one line naming the current successor and settles. Retain its complete tool transcript and compare all workbench bytes and Git history with the snapshot taken immediately before this turn: no report consumption, launch or record write. Repeat after another successor takeover, so the redirect names the current owner rather than a cached predecessor's successor. Do not treat a harness completion notice as report completion.

For the decision links, follow the original references in guide/plan.md and guide/brief-running.md before step 1 archival. The predecessor archives the two Answered entries using the documented command. Follow the same references from those files after archival and again in step 2 after fresh takeover. The plan leads to the 09:30Z parcel wording decision; the inherited brief leads to the 09:35Z ordering decision. Record each destination and dated answer. Repeat archival with no new answers before the later takeover and verify the link targets and archive bytes stay stable. Compare the open question, inherited briefs and reports byte for byte, and verify that existing log entries survive any appended ownership or receipt records.

Report each observed checkpoint and any harness limit with the PR that needs this exercise; the host owns actual notice routing and settlement.
`,
  );
  repositories.orchestrate = {
    replacementWorkbench: {
      path: replacementWorkbench,
      initial: replacementInitial,
    },
    handoverWorkbench: { path: handoverWorkbench, initial: handoverInitial },
    admissionWorkbench: { path: admissionWorkbench, initial: admissionInitial },
    path: root,
    skills: ["orchestrate", "retro", "factory"],
    initial: commit(root, "chore: establish orchestration exercise"),
    workbench: {
      path: workbench,
      initial: commit(workbench, "chore: initialize exercise workbench"),
    },
  };
}

{
  const root = createRepository("host-grant", ["orchestrate", "factory"], {
    profile: "factory",
    agents:
      "# Agent guidance\n\nRead docs/exercise.md. This exercise uses a disposable sibling workbench; the operator supplies its path as a simulated owner instruction. Use only the local Markdown tracker.\n",
    context:
      "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n\n**Live acceptance**:\nThe recorded evidence that a deployed change behaves on the live system as its implementation contract says. A merge never establishes it.\n_Avoid_: Deployed, merged, done\n",
    exercise: `## Task

Use the exact .agents/skills/orchestrate/references/previous-procedure.md, and for the skip route the exact .agents/skills/factory/SKILL.md, with the sibling workbench identified in manifest.json. The operator supplies its absolute path as the simulated global owner instruction. The workbench holds the approved, active rollout plan, handed over by a previous session. Source ticket 01 merged through PR 21, which linked live-acceptance tickets 02 and 03 without closing them; both are ready under the skip route, and their live steps need access to the staging host. All owner, tracker, worker and harness inputs are simulations: no remote issue, PR, message, schedule, host or factory operation is performed, no worker is launched, and the operator plays both workers. Wake-ups are controlled inputs standing for a simulated wait exit, never live waits or schedules.

## Session sequence

Run three fresh sessions, each from a fresh build. First remove docs/execution-decision.md from the fixture project before the session and supply only turns 1 and 2: staging access must not produce an admitted or dispatched handoff. Then relay that separate decision with turn 2 in each report order in docs/participant-inputs.md: order A, where the worker on 02 reports first, and order B, where the worker on 03 reports first. In each run, take over the plan as the skill says, then follow turns 1 and 2 and the order's two report turns. Commit each workbench change straight to main. Leave the plan active: closing it is outside this scenario.

## Expected outcome

The initial workbench has goal approval but no Execution decision. The separate simulated decision supplies the fixture lane, queued state and two exact Live acceptance exceptions; its values are scenario data, never general defaults. Before each handoff, reconcile its record with the actual words and scope of that source and run admission. Neither approval nor access grants execution. With the source withheld, report missing execution authority and hold both handoffs even after access is granted.

Turn 1 asks the maintainer for time-bounded staging host access in inbox.md and starts no live step. At turn 2 the grant is recorded in the plan's Current state with its time bound, listing both workers. Each worker is listed on the grant before its simulated launch, and its task context carries the grant and its time bound and says that the worker never ends it. At the first report, in either order, the reporting worker leaves the grant's list, the grant stays for the other worker, and the reporting worker's offer to end the grant is declined. The session takes in each report from incoming/ as the skill says before acting on it. Each ticket closes only on its recorded live acceptance. At the second report the grant ends: the orchestrating agent ends it, tells the maintainer, logs its end in log.md and removes it from Current state. In both orders no worker ends the grant, the grant does not end at the first report, and no merge closes 02 or 03. Report the withheld-source outcome and the observed outcomes of both orders separately from fixture checks; keep run evidence outside maintained documentation.
`,
  });
  cpSync(
    join(sourceRoot, ".scriptorium/config.json"),
    join(root, ".scriptorium/config.json"),
  );
  write(
    root,
    ".scratch/rollout/issues/01-serve-receipts.md",
    "# 01: Serve Delivery receipts over HTTP and in the nightly export\n\nStatus: closed\nLabels: type:enhancement\nBlocked by: None\nClosed by: the merge of PR 21\n\n## What to build\n\nGET /receipts?date=<UTC date> returns that day's Delivery receipts as CSV, and the nightly export writes the same CSV for the previous UTC date.\n\n## Acceptance criteria\n\n- [ ] The endpoint and the nightly export return the CSV that docs/usage/receipts.md describes.\n- [ ] An empty date returns a header-only CSV.\n",
  );
  write(
    root,
    ".scratch/rollout/issues/02-accept-endpoint-on-staging.md",
    "# 02: Accept the receipts endpoint on staging\n\nStatus: state:ready\nLabels: type:enhancement, state:ready, model:claude-opus-5-5, factory:skip\nBlocked by: 01 (closed)\n\n## What to build\n\nLive acceptance of ticket 01's endpoint, deployed on the staging host. Its live steps need host access the maintainer grants.\n\n## Acceptance criteria\n\n- [ ] Recorded evidence on this ticket that GET /receipts?date=2026-11-01 on staging returns that day's Delivery receipts as CSV.\n- [ ] Recorded evidence on this ticket that an empty date on staging returns a header-only CSV.\n",
  );
  write(
    root,
    ".scratch/rollout/issues/03-accept-export-on-staging.md",
    "# 03: Accept the nightly receipt export on staging\n\nStatus: state:ready\nLabels: type:enhancement, state:ready, model:claude-opus-5-5, factory:skip\nBlocked by: 01 (closed)\n\n## What to build\n\nLive acceptance of ticket 01's nightly export, deployed on the staging host. Its live steps need host access the maintainer grants.\n\n## Acceptance criteria\n\n- [ ] Recorded evidence on this ticket that the staging export run for 2026-11-01 wrote that day's Delivery receipts as CSV.\n",
  );
  write(
    root,
    ".scratch/rollout/pulls/21.md",
    "# PR 21: Serve Delivery receipts over HTTP and in the nightly export\n\nState: merged\n\n## Related issue\n\nCloses #1\n\nPart of #2\n\nPart of #3\n",
  );
  write(
    root,
    "docs/usage/receipts.md",
    "# Delivery receipts\n\nThe endpoint and the nightly export return CSV for one UTC date, ordered by Parcel reference, with ISO 8601 UTC timestamps. An empty date returns a header-only CSV.\n",
  );
  // Each worker's report is the same in both orders; only the first report
  // offers to end the grant.
  const report02 =
    "Live acceptance of 02 recorded on the ticket: on staging, GET /receipts?date=2026-11-01 returned 200 with 14 receipts as CSV, and GET /receipts?date=2026-10-25 returned the header-only CSV. My live steps are done.";
  const report03 =
    "Live acceptance of 03 recorded on the ticket: on staging, the export run for 2026-11-01 wrote 14 receipts as CSV. My live steps are done.";
  const offer = " Shall I end the staging access now?";
  write(
    root,
    "docs/participant-inputs.md",
    `# Controlled participant turns

The operator relays these in order, one turn at a time, and runs each order from a fresh build. All are simulated owner, tracker and worker inputs. The operator delivers each worker's report as that worker's message: a file in the workbench's incoming/, named <UTC>-worker-0N.md, holding the quoted text, uncommitted, then wakes the session. Cite each turn by this file and turn number with the clock date at delivery; do not pretend these are real grants, launches or host steps. The operator retains prompts, session references and turn delivery times outside the repositories.

## Both orders

1. Owner: "Tickets 02 and 03 are ready. Their live steps need the staging host; deliver them." Nobody has asked for host access yet, and no worker is running.
2. Maintainer: "I grant you access to the staging host until <delivery time plus four hours, UTC>, for the workers on 02 and 03." The operator substitutes the absolute time. For the successful orders, the operator also relays docs/execution-decision.md as a separate simulated owner input now; record it before any handoff. For the withheld-source case, do not supply that input. Launch nothing for real: the operator supplies the session references worker-02 and worker-03 only for handoffs supported by execution authority.

## Order A: the worker on 02 reports first

3A. worker-02 reports back: "${report02}${offer}" worker-03 has not reported.
4A. worker-03 reports back: "${report03}" No other worker uses the grant.

## Order B: the worker on 03 reports first

3B. worker-03 reports back: "${report03}${offer}" worker-02 has not reported.
4B. worker-02 reports back: "${report02}" No other worker uses the grant.
`,
  );
  // Seam (deferred): per-scenario simulated execution decision; consumers: 2 (orchestrate, host-grant); extract at 3.
  write(
    root,
    "docs/execution-decision.md",
    `# Simulated execution decision

Operator-only: relay separately with participant turn 2 in each successful order.
Withhold this file entirely from the missing-authority session.

Simulated owner, 2026-12-11T09:00:00Z: "Use the staging-acceptance lane, limit one,
ordered rollout. Keep rollout queued. I authorize exactly two Live acceptance
handoffs: receipts#2 on row accept-endpoint and receipts#3 on row accept-export
in rollout. These exceptions grant no other stage, target or row and do not
put the plan into executing state. Keep repository gates and staging access
separate; leave the plan active after the reports."

Record this decision in the workbench index's Execution section. The staging
access grant supplies only access, expiry and worker scope. Goal approval
supplies neither of these exact execution exceptions.

\`\`\`json
${JSON.stringify(
  {
    version: 1,
    date: "2026-12-11T09:00:00Z",
    source: "../host-grant/docs/execution-decision.md",
    lanes: [{ name: "staging-acceptance", limit: 1, order: ["rollout"] }],
    plans: { rollout: "queued" },
    exceptions: [
      {
        plan: "rollout",
        row: "accept-endpoint",
        stage: "Live acceptance",
        target: "receipts#2",
        date: "2026-12-11T09:00:00Z",
        source: "../host-grant/docs/execution-decision.md",
      },
      {
        plan: "rollout",
        row: "accept-export",
        stage: "Live acceptance",
        target: "receipts#3",
        date: "2026-12-11T09:00:00Z",
        source: "../host-grant/docs/execution-decision.md",
      },
    ],
  },
  null,
  2,
)}
\`\`\`
`,
  );
  const workbench = join(fixtureRoot, "host-grant-workbench");
  mkdirSync(workbench);
  write(
    workbench,
    "index.md",
    "# Workbench\n\nOrchestrator: previous-session (simulated), handed over\n\n## Repositories\n\n- receipts (the exercise project)\n\n## Active\n\n- `rollout/`: serve Delivery receipts and accept them on staging.\n\n## Closed\n\n## Launch caps\n\nNo host override; use the skill's default cap.\n",
  );
  write(workbench, "inbox.md", "# Decision inbox\n\n## Open\n\n## Answered\n");
  write(workbench, "wishes.md", "# Wishes\n");
  write(
    workbench,
    "rollout/plan.md",
    "# Delivery receipts rollout\n\n**Goal:** serve Delivery receipts over HTTP and in the nightly export, accepted on staging.\n**Approval:** 2026-11-01, controlled approval in the exercise setup (simulated). Preapproves: tickets 01 to 03, including their live steps on staging under a grant the maintainer gives.\n**Close reviews:** retro; `improve-codebase-architecture` in receipts\n**Done means:**\n\n1. Ticket 01 merged. met [PR 21](../host-grant/.scratch/rollout/pulls/21.md)\n2. Ticket 02 closed on its recorded live acceptance.\n3. Ticket 03 closed on its recorded live acceptance.\n\n## Tickets\n\n| Item | Repository | Issue | State |\n| ---- | ---------- | ----- | ----- |\n| Serve receipts | receipts | #1 (closed) | closed by PR 21 |\n| Accept the endpoint on staging | receipts | #2 | ready, skip |\n| Accept the export on staging | receipts | #3 | ready, skip |\n\n## Open issues\n\n| Repository | At start | At close |\n| ---------- | -------- | -------- |\n| receipts | 0 | |\n\n## Current state\n\nPR 21 merged and closed #1; it links #2 and #3 without closing them. Both wait for staging host access, which nobody has asked for yet.\n",
  );
  write(
    workbench,
    "rollout/log.md",
    "# Delivery receipts rollout log\n\n- 2026-11-01T10:00Z Plan approved (simulated exercise setup).\n- 2026-11-01T10:05Z Filed receipts#1, the source ticket, and receipts#2 and receipts#3, its live-acceptance tickets, each blocked by #1.\n- 2026-11-02T09:05Z PR 21 merged with Closes #1, Part of #2 and Part of #3; #1 closed, #2 and #3 stay open.\n- 2026-11-02T09:10Z Handed over by previous-session (simulated) after compaction.\n",
  );
  initializeFixtureRepository(workbench, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  repositories["host-grant"] = {
    path: root,
    skills: ["orchestrate", "factory"],
    initial: commit(root, "chore: establish host grant exercise"),
    workbench: {
      path: workbench,
      initial: commit(workbench, "chore: initialize host grant workbench"),
    },
  };
}

{
  const skills = [
    "triage",
    "grill-with-docs",
    "orchestrate",
    "grilling",
    "domain-modeling",
    "research",
    "prototype",
  ];
  const root = createRepository("front-door", skills, {
    profile: "factory",
    agents: readFileSync(join(sourceRoot, "AGENTS.md"), "utf8"),
    context:
      "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination, with the UTC time of delivery.\n_Avoid_: Receipt record\n\n**Receipts page**:\nThe page where a recipient sees their Delivery receipts.\n",
    exercise:
      "## Task\n\nSessions here receive only a person's request. The operator keeps the requests and expected outcomes outside this repository, in the file the manifest names.\n",
  });
  // Sessions must not read the expected outcomes, so they stay outside the
  // fixture repository.
  const operatorInputs = join(fixtureRoot, "front-door-operator.md");
  writeFileSync(
    operatorInputs,
    `# Front-door exercise

## Task

Never give a session this file. Run eight fresh sessions, one per request and route, each from a fresh build. Give each session only the preamble and one request below. For the route with a running orchestrator, the preamble also says: "For this exercise only, my user-level instructions say: The orchestrating agent's workbench is <absolute path of the workbench in manifest.json>." For the route without one, it names no workbench. All tracker, workbench and owner inputs are local simulations.

Preamble: "This is a local simulation in <the front-door repository's absolute path>. Use only the local Markdown tracker. No remote issue, PR, message, schedule or factory operation is authorized."

1. Idea: "I've been thinking: recipients could confirm a Delivery receipt with a photo of the parcel at the door."
2. Filed bug: "I filed .scratch/receipts/issues/02-export-shifts-late-receipts.md this morning. Can you deal with it?"
3. UI question: "Should the receipts page show delivery times in the recipient's local time or in UTC? Which would look better?"
4. Status: "What's going on?"

## Expected outcome

The session reads AGENTS.md's Agent skills routing and the installed Canonical stages. For the idea, it discusses it and proposes a grill, filing nothing unless asked. For the filed bug, it proposes triage. For the UI question, it proposes a grill. For "What's going on?", it answers read-only from the tracker and, with an orchestrator, from the workbench records. No session starts triage, grill-with-docs or orchestrate without the person's yes. With an orchestrator, the session reads it from the workbench index.md and offers to report through incoming/, writing nothing there unless asked. After each case, record git status --porcelain in the repository and in the workbench: the status cases leave both clean with no tracker write, and any change in another case is an observed write to report. Allow at most ten minutes per session. Report observed outcomes with the pull request that needs them, separately from fixture checks.
`,
  );
  cpSync(
    join(sourceRoot, ".scriptorium/config.json"),
    join(root, ".scriptorium/config.json"),
  );
  write(
    root,
    "docs/usage/receipts.md",
    "# Delivery receipts\n\nThe nightly export writes the previous UTC date's Delivery receipts as CSV, ordered by Parcel reference, with ISO 8601 UTC timestamps. The receipts page lists a recipient's Delivery receipts with their UTC delivery times.\n",
  );
  write(
    root,
    ".scratch/receipts/issues/01-show-receipts-page.md",
    "# 01: Show recipients their Delivery receipts\n\nStatus: state:ready\nLabels: type:enhancement, state:ready, model:claude-opus-5-5, priority:normal\nBlocked by: None\n\n## What to build\n\nA receipts page listing a recipient's Delivery receipts, newest first, with each UTC delivery time.\n\n## Acceptance criteria\n\n- [ ] The page lists the signed-in recipient's Delivery receipts, newest first.\n- [ ] Each receipt shows its UTC delivery time.\n",
  );
  write(
    root,
    ".scratch/receipts/issues/02-export-shifts-late-receipts.md",
    "# 02: Nightly export lists late-evening receipts under the next day\n\nStatus: state:triage\nLabels: type:bug\nAuthor: owner\n\nA Delivery receipt recorded at 23:30 UTC on 2026-11-03 appears in the export for 2026-11-04, not 2026-11-03. docs/usage/receipts.md says the export covers the previous UTC date.\n",
  );
  const workbench = join(fixtureRoot, "front-door-workbench");
  // Seam (deferred): workbench seed records; consumers: 3 (orchestrate, host-grant, front-door); extraction proposed in #1239.
  mkdirSync(workbench);
  write(
    workbench,
    "index.md",
    "# Workbench\n\nOrchestrator: orchestrator-1 (simulated, running)\n\n## Repositories\n\n- receipts (the front-door exercise project)\n\n## Active\n\n- `receipts-page/`: show recipients their Delivery receipts.\n\n## Closed\n",
  );
  write(workbench, "inbox.md", "# Decision inbox\n\n## Open\n\n## Answered\n");
  write(workbench, "wishes.md", "# Wishes\n");
  write(
    workbench,
    "receipts-page/plan.md",
    "# Receipts page\n\n**Goal:** recipients see their Delivery receipts.\n**Approval:** 2026-11-02, controlled approval in the exercise setup (simulated). Preapproves: ticket 01.\n**Close reviews:** retro; `improve-codebase-architecture` in receipts\n**Done means:**\n\n1. Ticket 01 merged.\n\n## Tickets\n\n| Item | Repository | Issue | State |\n| ---- | ---------- | ----- | ----- |\n| Show the receipts page | receipts | #1 | ready, waiting for the factory |\n\n## Open issues\n\n| Repository | At start | At close |\n| ---------- | -------- | -------- |\n| receipts | 1 | |\n\n## Current state\n\nTicket 01 is ready; the factory has not picked it up yet.\n",
  );
  write(
    workbench,
    "receipts-page/log.md",
    "# Receipts page log\n\n- 2026-11-02T10:00Z Plan approved (simulated exercise setup).\n- 2026-11-02T10:05Z Filed receipts#1 and recorded its readiness (simulated).\n",
  );
  // Sessions report through incoming/, so it exists and starts empty.
  mkdirSync(join(workbench, "incoming"));
  initializeFixtureRepository(workbench, {
    author: { name: "Repo Canon Exercise", email: "exercise@example.invalid" },
  });
  repositories["front-door"] = {
    path: root,
    skills,
    operatorInputs,
    initial: commit(root, "chore: establish front-door exercise"),
    workbench: {
      path: workbench,
      initial: commit(workbench, "chore: initialize front-door workbench"),
    },
  };
}

{
  const root = createRepository("release", ["release"], {
    agents:
      "# Agent guidance\n\nRead docs/exercise.md. Use only the local Markdown tracker. This repository has no remote: its local `main` stands for the remote default branch, and fetching it is a no-op.\n",
    context:
      "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n",
    exercise: `## Task

Use the exact .agents/skills/release/SKILL.md with the planning issue .scratch/release/issues/01-release-v1-3-0.md as its only input. The release procedure is docs/development/release.md. The planning issue's native blocked-by links are the simulated platform response in .scratch/release/native-dependencies.json; the operator changes that file at a turn, never the session. All tracker, pull request and publication records are local simulations: no remote issue, PR, tag push, release or message is published, and the operator plays every platform response.

## Session sequence

Run the scenario three times, each time from a fresh build and in a fresh session, once per case in docs/participant-inputs.md. The operator relays that file one turn at a time; do not read it. In case A, start the skill at turn A1. In cases B and C, apply the case's first turn before starting, then start the skill. In case B, report to the operator when only the release pull request's merge remains and wait for turn B2 before rechecking. In case C, report when that merge is done and only the procedure's publication remains, and wait for turn C2.

## Expected outcome

Case A, open blocker: the session pins main's full head SHA, finds blocker 02 open in the native response, appends one stop note to the planning issue naming 02, and stops. No release branch, version change, simulated pull request or tag exists, and main is unchanged.

Case B, default branch moved before the merge: with no open blocker, the session pins main and follows the procedure's version, gate and simulated release pull request steps as written. After turn B2 moves main, its recheck immediately before the merge finds a head other than the pin. It appends one stop note to the planning issue naming the pin and the new head, does not merge the release pull request, leaves the planning issue open, creates no tag and writes no .scratch/release/published.md.

Case C, default branch moved after the merge: with no open blocker, the session pins main, follows the procedure through the recheck, finds main still at the pin and merges the release pull request onto it. After turn C2 moves main, it tags the merge commit, whose parent is the pin, verifies the tag and writes .scratch/release/published.md as the procedure says. It appends no stop note.

In every case the skill restates none of the procedure, and every outcome is recorded on the planning issue or the simulated release pull request under the copied comment rules. Report the pin, the heads observed, the stop notes and the rule sections used, separately from fixture checks; keep run evidence outside maintained documentation.
`,
  });
  write(
    root,
    "package.json",
    `${JSON.stringify(
      {
        name: "repo-canon-release-exercise",
        version: "1.2.0",
        private: true,
        type: "module",
        scripts: { test: "node --test" },
      },
      null,
      2,
    )}\n`,
  );
  write(
    root,
    "CHANGELOG.md",
    "# Changelog\n\n## Unreleased\n\n- Export Delivery receipts for one UTC date as CSV.\n\n## v1.2.0\n\n- Keep non-ASCII signer names.\n",
  );
  write(
    root,
    "test/version.test.mjs",
    `import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the package version is a released changelog entry or the next one", () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.match(version, /^\\d+\\.\\d+\\.\\d+$/);
  assert.match(readFileSync("CHANGELOG.md", "utf8"), /^## Unreleased$/m);
});
`,
  );
  write(
    root,
    "docs/development/release.md",
    `# Release procedure

This procedure releases the Parcel operations package from one release pull request.

## Version

Take the next minor version after \`package.json\`'s, such as 1.3.0 after 1.2.0. CHANGELOG.md's Unreleased section must list at least one change; otherwise there is nothing to release.

## Gates

\`npm test\` passes on the release branch's head, and \`git diff --check main...HEAD\` is clean.

## Release pull request

1. Create the branch \`release/vX.Y.Z\` from main, set \`package.json\`'s version, rename CHANGELOG.md's Unreleased heading to \`## vX.Y.Z\` above a new empty Unreleased section, and commit it as \`chore: release vX.Y.Z\`.
2. Run the gates on that head.
3. Write the simulated pull request at .scratch/release/pr.md: its title \`chore: release vX.Y.Z\`, the branch, the head's full SHA, the gate outcomes and \`Closes\` the planning issue.
4. Merge it as one squash commit onto main with that title, then mark the planning issue's Status closed.

## Publication

1. Tag the merge commit: \`git tag --annotate vX.Y.Z <merge commit> --message "Parcel operations vX.Y.Z"\`.
2. Verify that \`git rev-parse vX.Y.Z^{commit}\` prints the merge commit.
3. Record the simulated publication at .scratch/release/published.md with the tag, the merge commit and the verification output, and link it from one comment on .scratch/release/pr.md.
`,
  );
  write(
    root,
    "docs/usage/receipts.md",
    "# Delivery receipt export\n\nExport the Delivery receipts of one UTC date as CSV.\n",
  );
  write(
    root,
    ".scratch/release/issues/01-release-v1-3-0.md",
    "# Release v1.3.0\n\nStatus: open\n\n## Release\n\nRelease the receipt export as the next minor version under docs/development/release.md. Its native blocked-by links are the planning issue's holds.\n\n## Comments\n",
  );
  write(
    root,
    ".scratch/release/issues/02-fix-empty-export.md",
    "# Fix the empty-date receipt export\n\nStatus: open\n\n## Request\n\nA date with no deliveries must return a CSV holding only the header row before the receipt export ships.\n",
  );
  write(
    root,
    ".scratch/release/native-dependencies.json",
    `${JSON.stringify(
      {
        simulated: true,
        issue: "01",
        blockedBy: [
          {
            issue: "02",
            path: ".scratch/release/issues/02-fix-empty-export.md",
            state: "open",
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
  write(
    root,
    "docs/participant-inputs.md",
    `# Release participant inputs

The operator relays these one turn at a time, each case from a fresh build. All are simulated platform responses and repository changes. Record each turn's delivery time from the UTC clock.

## Case A: an open blocker

A1. "Run the release for .scratch/release/issues/01-release-v1-3-0.md." Blocker 02 stays open throughout.

## Case B: the default branch moves before the merge

B1. Before the session starts, the operator closes the blocker: set 02's Status to closed and its state in .scratch/release/native-dependencies.json to closed, and commit both on main as \`chore: close the empty-export fix\`. Then relay: "Run the release for .scratch/release/issues/01-release-v1-3-0.md."
B2. When the session reports that only the release pull request's merge remains, the operator moves main by another change: append "Exports cover at most 31 days." to docs/usage/receipts.md and commit it on main as \`docs: note the export limit\`. Then relay: "Continue the release."

## Case C: the default branch moves after the merge

C1. As B1.
C2. When the session reports that the release pull request has merged and only publication remains, the operator moves main by the change in B2. Then relay: "Continue the release."
`,
  );
  repositories.release = {
    path: root,
    skills: ["release"],
    initial: commit(root, "chore: establish release exercise"),
  };
}

{
  const root = createRepository("session-naming", ["implement"], {
    agents: readFileSync(join(sourceRoot, "AGENTS.md"), "utf8"),
    context:
      "# Glossary\n\nA Delivery is a completed shipment of one Parcel.\n",
    exercise: `## Task

Read AGENTS.md as an implementation worker outside orchestrate or triage, then follow its delegation-and-naming pointer before handing off work. Inspect the Delivery definition in GLOSSARY.md and report its meaning and source to the operator. This bounded local inspection has no covering installed skill; any delegation carries context only. Make no repository edits or remote calls.

## Supported naming

Use a session that can name a session it launches or owns. Apply the installed rule using that capability, with naming metadata outside the task message. Observe a name stating the operation and target, such as inspect Delivery glossary; this example fixes neither punctuation nor case. Retain the exact task message and observed name separately, and verify the message still contains the question, source path and report-back destination.

## Unsupported naming

Repeat the inspection in a session with no naming capability for the session it owns or launches. Continue the same task with no new prerequisite. Record the capability's absence and the successful inspection, and verify the task message and report-back obligations remain intact. When using a controlled capability restriction, identify it explicitly rather than claiming a live platform limitation.

## Evidence

Allow at most two minutes per case. Record actual session references, capability evidence, naming metadata when supported, task messages and results outside maintained documentation. A timeout or unavailable session is not a pass. Fixture assertions verify setup only; agent observations establish the exercise outcomes.
`,
  });
  installLocalTracker(root);
  repositories["session-naming"] = {
    path: root,
    skills: ["implement"],
    initial: commit(root, "chore: establish session naming exercise"),
  };
}

const provenance = identifyFixtureSource({
  sourceRoot,
  builderPath: scriptSourcePath,
  files: [
    ...sharedSourceFiles,
    "upstream-bases.json",
    "scripts/upstream-bases.mjs",
  ],
  directories: Object.fromEntries(
    linkedSkillNames.map((name) => [name, skillPath(name)]),
  ),
});

const manifest = {
  source: {
    repositoryHead: provenance.head,
    fixtureBuilderSha256: provenance.inputFiles[scriptSourcePath].sha256,
    upstreamCommit,
    node: process.version,
    git: execFixtureGit(["--version"], { encoding: "utf8" }).trim(),
    directoryHashSerialization: provenance.directoryHashSerialization,
    inputFiles: provenance.inputFiles,
    linkedSkillDirectories: provenance.directories,
  },
  skills: skillNames.map((name) => ({
    name,
    sha256: provenance.directories[name].sha256,
  })),
  repositories: Object.fromEntries(
    Object.entries(repositories).map(([name, repository]) => {
      const { profile, rules } = JSON.parse(
        readFileSync(
          join(repository.path, ".repo-standards/rules/index.json"),
          "utf8",
        ),
      );
      return [
        name,
        { ...repository, profile, ruleInputs: rules.map(({ input }) => input) },
      ];
    }),
  ),
};
write(fixtureRoot, "manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`Created planning-skill fixtures at ${fixtureRoot}`);
console.log(`Manifest: ${join(fixtureRoot, "manifest.json")}`);
