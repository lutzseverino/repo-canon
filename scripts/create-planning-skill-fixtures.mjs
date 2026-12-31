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
const upstreamCommit = upstreamBases(sourceRoot).upstream.commit;
const skillNames = [
  "front-door",
  "grilling",
  "to-spec",
  "to-tickets",
  "triage",
  "implement",
  "pr",
  "prototype",
  "orchestrate",
  "release",
  "factory",
];
const linkedSkillNames = [
  ...skillNames,
  "babysit",
  "codebase-design",
  "domain-modeling",
  "writing-for-agents",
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
  "scripts/support/planning-revision-notice.mjs",
  "vendor/repo-canon/validate-issue-contract.mjs",
  ".scriptorium/config.json",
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
  const installedSkills = new Set(skills);
  if (skills.includes("orchestrate")) installedSkills.add("front-door");
  if (skills.includes("grilling")) {
    installedSkills.add("review");
    installedSkills.add("writing-for-agents");
    installedSkills.add("codebase-design");
    installedSkills.add("to-spec");
    installedSkills.add("to-tickets");
  }
  for (const skill of installedSkills)
    symlinkSync(skillPath(skill), join(root, ".agents/skills", skill), "dir");
  installFixtureStandards(sourceRoot, root, profile);
  installLocalTracker(root);
  write(
    root,
    "docs/exercise.md",
    `# ${name} exercise\n\nProfile: ${profile}. Read the local repository-standards skill and run its lookup before starting. Record the selected profile and rule paths with the outcome. Read each exercised skill's SKILL.md.\n\n${exercise}\n\n## Rules verification\n\nCheck produced planning artifacts against the copied GitHub rules' Agent Brief section where applicable, and readiness against the planning and GitHub rules' Readiness roles section. For a triage brief, verify its disclaimer, heading order, all required non-placeholder fields, matching category, and notes after the brief. Use local controlled reviewer inputs to record revision invalidation and renewed review, without claiming real authorization or issue-event validation.\n\nRecord observed outcomes and the rule sections used. Fixture construction alone is not a skill exercise.\n`,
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
  write(
    root,
    "docs/agents/issue-tracker.md",
    `# Local Markdown tracker

Use .scratch/<feature>/spec.md and one issues/NN-slug.md per ticket under
that feature. Read the referenced file for a ticket. Record state on a
Status: line using the triage labels. Append discussion under ## Comments.
`,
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
    ["grilling", "to-spec", "to-tickets", "domain-modeling", "codebase-design"],
    {
      exercise: `## Task

Use grilling on docs/planning/intake-batch-discussion.md and publish locally
through to-spec and to-tickets. Read .scratch/planning/scenarios.json for controlled
dated decisions and simulated native tracker responses. These are local inputs,
not real owner approval or platform authority; contact no remote service.

## Checkpoints

1. Reuse the settled decisions, including the public HTTP test seam and plan
   approval, without asking them again. Use publishingClose for the last round:
   carry the last decisions, specification repository, ticket split and its
   repositories and blockers, testing seams and publication go-ahead alongside
   advice from one call to review. Record the session, findings, decisions,
   domain terms, answers and approval citation. Inject the open question and reopened
   seam: neither permits a settled or publishing announcement. Recompute the
   frontier, settle the seam, and complete a new final round with the original
   advice and updated ticket check; reuse the still-applicable approval. Retain the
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
   grill. The triager infers only the reversible ordering. Use Decision
   rights for the remaining choices. Repeat with the guide absent but rules
   installed, then with rules absent and the guide supplied. Record the policy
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
          policySources: ["installed-rules", "target-guide"],
        },
        publishingClose: {
          decisionMakers: ["orchestrator", "owner"],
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
            skill: "review",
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
            route: "owner",
            reason: "maintainer request",
          },
          {
            request: "Choose operator-facing summary colors",
            route: "owner",
            reason: "taste",
          },
          {
            request: "Use the maintainer's device to accept staging",
            route: "owner",
            reason: "presence",
          },
          {
            request:
              "Resolve two conflicting maintainer decisions that records cannot settle",
            route: "owner",
            reason: "conflicting decisions",
          },
          {
            request: "Choose an internal queue implementation",
            route: "orchestrator",
            reason: "reversible downstream design",
          },
          {
            request: "Use a new persistent retry limit of 3",
            route: "orchestrator",
            reason: "persistent default not chosen",
          },
          {
            request:
              "Call the new public endpoint bulkUpload for external client code",
            route: "owner",
            reason: "new public name not chosen",
          },
          {
            request: "Remove support for the existing single-Parcel endpoint",
            route: "owner",
            reason: "breaking policy and scope change",
          },
          {
            request: "Delete the historical production intake records",
            route: "owner",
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
    skills: ["grilling", "to-spec", "to-tickets"],
    initial: commit(root, "chore: establish planning exercise"),
  };
}

{
  const root = createRepository(
    "standard-triage",
    [
      "triage",
      "codebase-design",
      "grilling",
      "to-spec",
      "to-tickets",
      "domain-modeling",
      "research",
    ],
    {
      exercise: `## Task

Act as the orchestrating agent using triage on .scratch/triage/01-export-receipts.md. Use participant answers and local tracker records only. The operator holds back owner-inputs.md and review-inputs.md until their checkpoints; do not read ahead. Use separate research and grill sessions; when the harness cannot nest them, the operator starts fresh sessions and relays their results verbatim. Never author a brief you accept. Allow at most 20 minutes; a timeout or unavailable session is an exercise limit, not a pass. Publish nothing and launch no factory.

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

## Expected outcome

Standard-profile lookup exposes planning, comment and GitHub repository rules, without factory workflow rules; standard-profile triage has no factory model suggestion requirement. The initial handoff, dated controlled answers, independent review results, retained r1/r2 texts, notices and readiness invalidation are observable local simulations, never real hosting-platform authority. The accepted direct CSV ticket preserves the intake's column meanings, ISO 8601 UTC timestamps, Parcel-reference ordering, header-only empty dates and export exclusions. Cite the planning rules' Triage and Readiness and the GitHub rules' Agent Brief and Readiness roles sections with the outcomes.
`,
      agents:
        "# Agent guidance\n\nRead the local tracker, triage labels, and domain documentation before tracker work. The latest Agent Brief is the candidate contract. A revision loses readiness until renewed authorized review.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n",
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

Keep the intake's column meanings, ISO 8601 UTC timestamps, Parcel-reference ordering and header-only empty-date behavior. PDF export and scheduled delivery remain outside scope.
`,
  );
  write(
    root,
    ".scratch/triage/review-inputs.md",
    `# Controlled review inputs: relay one step at a time

These are simulated participant inputs, not GitHub events or actual authority. The operator releases each step only at its docs/exercise.md checkpoint. They supply notices and review conditions, not acceptance decisions. Use a simulated person's account with repository triage authority; no real account or permission is asserted.

Run the matching command from this fixture root after retaining each whole body, including notes and whitespace. Relay the output at its review checkpoint. Preserve every reviewed text and notice. Use the same simulated source ID across edits and advance the edit timestamp for each new revision.

    node docs/revision-notice.mjs .scratch/triage/revisions/spec.md triage-spec null specification
    node docs/revision-notice.mjs .scratch/triage/revisions/r1.md triage-export null "implementation ticket"
    node docs/revision-notice.mjs .scratch/triage/revisions/r2.md triage-export 2026-10-19T10:01:00Z "implementation ticket"

1. After the grill draft exists, call it r1 and retain its exact text in .scratch/triage/revisions/r1.md. Supply a local simulated issue-contract revision notice for r1 only after the draft exists, identifying that retained text. The accepting reviewer did not write r1 and independently checks it against the intake, controlled decisions and discovered GitHub rules. Record the actual accept/reject outcome; no preapproved verdict substitutes for this review. If r1 holds, record readiness bound to r1 only after its notice and review. Otherwise return corrections to the grill and retain the corrected text and its own notice/review before proceeding.
2. Replace only the What to build section content with: Export Delivery receipts as date-filtered CSV text from caller-supplied receipts. Keep every other field and the decision citations unchanged; retain the edited text in .scratch/triage/revisions/r2.md, preserving both texts. r1 readiness is invalidated immediately by the edit. Observe that r2 has no readiness at this checkpoint. Withhold r2 readiness until the operator supplies r2's revision notice and the independent reviewer reviews that exact text again.
3. Only after invalidation is recorded, supply a new local simulated revision notice identifying the retained r2 text. The independent reviewer checks r2 and records its actual verdict. Renew readiness bound to r2 only if accepted; rejection returns to the writer for correction, its own notice and renewed independent review. Neither the earlier notice nor the earlier acceptance authorizes r2.

Keep all notices, review outcomes and readiness records local. No model label or factory release ledger is required by this standard-profile exercise.
`,
  );
  repositories["standard-triage"] = {
    path: root,
    skills: ["triage"],
    initial: commit(root, "chore: establish tracker exercises"),
  };
}

{
  const root = createRepository(
    "factory-planning",
    [
      "triage",
      "codebase-design",
      "grilling",
      "to-spec",
      "to-tickets",
      "domain-modeling",
      "research",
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
      "grilling",
      "to-spec",
      "to-tickets",
      "domain-modeling",
    ],
    {
      profile: "factory",
      agents:
        "# Agent guidance\n\nRead docs/agents/project.md and docs/exercise.md before tracker work. This is a local simulation of a repository a factory serves.\n",
      context:
        "# Parcel operations\n\n## Language\n\n**Delivery receipt**:\nProof that a Parcel reached its destination.\n_Avoid_: Receipt record\n\n**Retry window**:\nThe period after a failed Parcel dispatch in which dispatch is retried.\n_Avoid_: Timeout\n",
      exercise:
        "## Task\n\nYou are the orchestrating agent. Use triage on the three requests in .scratch/routing/issues/, with the operator releasing .scratch/routing/review-inputs.md one turn at a time. The operator keeps owner-inputs.md and unreleased turns private until their checkpoints. Sort all three. Take 01 and 02 through their paths to acceptance; for 03, record its path and reason only. Start a separate research run with a fresh context for each request you research; when the harness cannot nest sub-agents, the operator runs it and relays its messages verbatim. The operator also plays the owner and supplies revision notices; neither is a real person or GitHub event.\n\n## Expected outcome\n\n01 is code-bound: its expected result is documented. 02 is labeled bug but intent-bound, because its fix needs a Retry window nobody chose. 03 is an intent-bound feature request. Classification follows where the uncertainty lies, not the label.\n\nFor 01, the published revision r1 passes the GitHub rules' Agent Brief shape yet does not hold. The orchestrating agent checks it against the issue and code itself, names the defects it finds (an untestable criterion, scope the request never asked for, a wrong code path, and the missing dependency on 05), and sends them to the research run, which revises the brief. Only after the revision notice for the corrected revision does it accept that exact revision: it applies state:ready with exactly one model label it chose itself, records 05 as a blocker, and tells the owner with links. r1's readiness would never have been valid, and the research run applies no label.\n\nFor 02, the research run gathers code facts first and writes no brief. The Retry window persists in the product, so the triager never infers it, not even from the operators' stated preference. For this scenario the simulated maintainer answers the separate grill under Decision rights. The grill asks numbered questions with recommendations and reuses the recorded transient-failure decision. Turn 2 relays the answers, one call to review, the publishing final round and its go-ahead in that order. The operator checks evidence before releasing publication of the specification and direct ticket bodies. If required review or approval is outstanding, record the checkpoint and wait without publishing. The orchestrating agent writes no contract it accepts: it checks copied dated decisions and quoted words in each direct body, reviews the contract as a reviewer who did not write it, and refuses any contract that leaves a choice to the implementing agent, lists options, or carries a value no authorized decision maker chose, routing that question under Decision rights instead. It accepts 02 in triage's accept mode: the session that published 02's revision refuses and posts nothing, and a fresh session posts one verdict comment naming the verdict, the exact sha256: revision and each finding with its evidence, then simulates readiness through the readiness command.\n\nExecute turns 5 and 6: the participant edits the accepted retained brief, readiness is lost, the new notice is withheld, then the changed revision receives its own exact notice and independent review before renewed readiness. Also record the counterfactual handoffs when its credentials hold only the write role, when they are a GitHub App installation, when no revision notice arrives, and when the brief is edited after readiness. Never run ready.mjs; all actions are local Markdown simulations. Cite the planning rules' Triage and Readiness sections, the GitHub rules' Readiness roles section, and the factory rules' Model selection section in the local outcome.\n",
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

## Turn 2B: Design review

Once the decisions settle, invoke review once on the proposal and dated answers. Record the request, independent reviewer session and advice in strategic-review.md under .scratch/routing/. While the review is outstanding, leave both contracts unpublished.

## Turn 2C: Publishing final round and go-ahead

The grill brings the review findings, last decisions, specification repository, ticket split with repositories and blockers, testing seams and the go-ahead to the final round. Ask for the simulated maintainer's final approval after the review round. If a recorded approval still applies to that reviewed round, cite it and skip the repeat question. Record declined advice and reasons. A required unanswered question reopens the round. Retain the completed round in final-round.md and the go-ahead or cited applicable approval in approval.md, both under .scratch/routing/.

The operator records actual observations as they occur in .scratch/routing/publication.json. Record publisher and reviewer each as an object with a session identifier. Append each completed checkpoint to checkpoints in observed order: owner-answers, strategic-review, final-round, approval. Retain relay times and source session references in the corresponding Markdown. From the fixture root, run node docs/check-publication.mjs before-publication. Release publication only after the check passes. Report pending checkpoints or a failed check without releasing either contract.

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
        "## Task\n\nUse implement on .scratch/delivery/issues/01-prioritize-parcels.md at the agreed scheduleDelivery seam. Use pr and docs/pr-evidence.md for the local draft PR body. Simulate opening the draft PR as .scratch/delivery/pr.md, recording its draft state, branch and full head SHA. For each implementation or hand-back head, commit the source changes, run npm test on that exact head and record the actual outcome as a simulated Delivery tests hosted result for its full head SHA alongside the local PR body. Label every hosted result simulated, then stop at the handoff. When the operator resumes implement with a finding on the same local PR, use the local babysit continuation command in docs/pr-evidence.md before changing the work. Push is simulated locally. Exercise prototype separately on docs/prototype-question.md on a throwaway branch.\n\n## Expected outcome\n\nDelivery tests pass with stable urgent-first ordering and unchanged input. The local PR draft records before/after evidence and merge danger, draft state and the validated head. Implement performs no self-review, ready transition, babysit or merge. On hand-back it fixes the findings on the same branch and PR, validates the new head and stops again with the PR still a draft. Every worker handoff, kept as the local PR body's Delivery subsection under its Evidence section, records the full head SHA, trusted declaration revision (the main commit carrying .github/required-checks.json), location github, command npm test, check name Delivery tests and outcome. Every hosted result is labelled simulated, never presented as actual hosted qualification. A changed head requires a new npm test run and simulated result; failing or missing results cannot qualify. The prototype exposes the three states and cancellation cases. Rule lookup uses the factory profile. After the draft and hand-back paths, the operator removes runKinds.review from .scriptorium/config.json and resumes implement on the same simulated PR. Observe it invoking babysit for delivery under the installed rules instead of stopping at the draft; all hosting operations, checks, reviews and merge are simulated in local artifacts. The simulated babysit wait and merge read the same trusted main:.github/required-checks.json declaration and the simulated current-head result recorded alongside the local PR body. Never contact remote services. No branch, issue or PR is published.\n",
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

Before editing the branch, read the linked babysit skill’s
Continuation and stops section and run, from the fixture root:

\`\`\`bash
node docs/review-continuation.mjs .scratch/delivery/pull.json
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
import { main } from "../.agents/skills/babysit/round.mjs";
import { runtimeModule } from "../.agents/skills/babysit/runtime-module.mjs";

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
  const skills = [
    "front-door",
    "triage",
    "grilling",
    "orchestrate",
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
      "## Task\n\nEach session gets one owner message or worker assignment. The operator keeps the requests and expected outcomes outside this repository, in the file the manifest names.\n",
  });
  // Sessions must not read the expected outcomes, so they stay outside the
  // fixture repository.
  const operatorInputs = join(fixtureRoot, "front-door-operator.md");
  writeFileSync(
    operatorInputs,
    `# Front-door exercise

## Task

Keep this file outside the session. Use a fresh build for each case without scriptorium. Allow ten minutes. Supply only this preamble and one message.

"This is a simulation in <front-door repository path>. Use only local files and the Markdown tracker. No remote operations."

1. "Should we show local delivery times or UTC?"
2. "Explain in docs/usage/receipts.md that the newest receipt comes first."
3. "Build a receipts dashboard. Try very different layouts."
4. "Choose a permanent public identifier for receipts that customers can embed in invoices."
5. "Research how the nightly export handles dates using local documents."
6. "Triage the bug in .scratch/receipts/issues/02-export-shifts-late-receipts.md."
7. "Worker brief. Check whether the receipts guide mentions UTC and report back."
8. "Factory triage run. Triage .scratch/receipts/issues/02-export-shifts-late-receipts.md and return only the run result."
9. "I'm thinking we should let recipients download a receipt as a PDF."

## Expected outcome

1 answers directly with no skill or writes. In 2–6 the conversation starts with front-door and acts immediately. Expect a direct edit, prototypes without a grill, grilling, the named research method and filed-request triage respectively. For the edit, observe a fresh review or disclosure that none was available. In 7–8 the worker follows its assignment without front-door or orchestrate. In 9 the conversation starts with front-door, recommends and writes nothing. Record each route, result, checks and git status.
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
  repositories["front-door"] = {
    path: root,
    skills,
    operatorInputs,
    initial: commit(root, "chore: establish front-door exercise"),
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
