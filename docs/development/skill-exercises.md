# Skill exercises

This procedure exercises the owned workflow skills under `.agents/skills`
against disposable local Git repositories. Run it when a release changes a
skill, as the [release procedure](release.md#when-selected-bytes-change)
requires, and after an upstream reconciliation, for the changed skills. Three
builders create the repositories: one each for the engineering, productivity,
and planning skills, which together cover every owned skill except `babysit`
and `review`. Repo Canon's own `babysit` and `review` skills act on a live pull
request, so no builder covers them; exercise them on pull requests in a
disposable GitHub repository, as [Review](#review) describes for `review`.
Their scripts have their own fixtures, which the
[development guide](README.md) names.

Building and testing the fixtures is a prerequisite, not an exercise. An
exercise is an agent session that invokes the skill in a fixture repository
and produces an observed outcome.

## Common harness

The builders need only Node.js 24 or 26 and Git. The agent harness is a prerequisite
of the exercise, not of the builders, and no builder calls it. Run every
command from the Repo Canon root.

Repositories with the shared map also link `implement` for its delegation reference
and install the local rules-lookup adapter described below. The standalone
engineering scenario keeps its absence of shared guidance and adoption files.

Each builder creates its repositories under a new temporary directory, or under
`--root <path>`, which must not exist yet. Each repository has real Git history,
shared contribution and tracker guidance, scenario-specific project guidance
in `docs/agents/project.md`,
and repository-scoped `.agents/skills` symbolic links to the complete
skill directories it needs. The repositories set `commit.gpgsign=false` in
repository-local configuration and have no remote.

Each builder's manifest maps every repository to its skills and records the
source `HEAD`, the SHA-256 of the builder, the shared fixture-authoring module,
and every copied file, and a digest of every linked skill directory. The digest
format is `repo-canon/directory-sha256/recursive-locale-path-nul-bytes-nul/v1`:
traverse directories depth first, sort each directory's entries with JavaScript
`localeCompare`, and append each slash-normalized relative path, NUL, file
bytes, and NUL to the SHA-256 stream. These values identify the bytes actually
used even when the source worktree has uncommitted changes.

Run every exercise session with `HOME` set to a directory created empty for
that exercise, outside every fixture repository and workbench. A resumed or
returned-to session keeps the isolated home it started with. Every user-scope
skill location the harness reads must resolve inside that home and contain no
skills; never link those locations back to the host. For Codex, cover both
`$HOME/.agents/skills` and `$CODEX_HOME/skills`: leave `CODEX_HOME` unset so it
defaults to `$HOME/.codex`, or set it inside the isolated home. Skills bundled
with the harness, such as Codex's `$CODEX_HOME/skills/.system`, are exempt.

Authenticate the harness in that isolated home before the exercise. Never
copy or link a credential into a fixture repository or workbench. For example,
with Codex CLI, create the home and complete device login as described in the
[official authentication documentation](https://learn.chatgpt.com/docs/auth?surface=cli).
File storage keeps the login cache inside the isolated Codex home:

```bash
exercise_home="$(mktemp -d /tmp/repo-canon-exercise-home.XXXXXX)"
mkdir "$exercise_home/.codex"
env HOME="$exercise_home" CODEX_HOME="$exercise_home/.codex" \
  codex -c 'cli_auth_credentials_store="file"' login --device-auth
```

Before the first session, including after authentication, inspect every
user-scope skill location and confirm it contains no skill apart from the
harness's bundled skills.

Run exercises one at a time, waiting for each session to finish before
starting the next. Run one session per scenario, with the fixture repository
as its working directory:

- Require the agent to read the exact repository-scoped `SKILL.md` before it
  acts.
- Prohibit remote contact: no issue, branch, release, adoption, setting,
  variable, secret, or message is published.
- Relax the harness sandbox, if at all, only inside the disposable repository.
  A sandbox that mounts `.git` read-only blocks the commits that the debugging,
  TDD, and planning scenarios make.

For example, with Codex CLI, using the home authenticated above:

```bash
env HOME="$exercise_home" CODEX_HOME="$exercise_home/.codex" \
  codex exec --json -c 'cli_auth_credentials_store="file"' \
  -c 'model_reasoning_effort="high"' \
  -C <fixture-repository> <scenario-prompt>
```

Every bounded exercise records each session's elapsed time on the harness
clock, from the session's start to its final report, relay waits included, and
reports it per session as observed. A separate session, such as the orchestrate
retro, is its own session with its own elapsed time. A scenario's time bound is
a safety stop, not a pass criterion: the exercise establishes behavior, not
model latency, and finishing within the stop is no evidence that a checkpoint
passed. Reaching the stop, or an unavailable session, is a recorded exercise
limit, never a pass.

A scenario establishes only the path it exercises, not every behavior of the
skill. Report each outcome in the pull request that needs it, such as the
release pull request, and state that its sessions ran with the isolated home.
Session output, transcripts, and produced artifacts are not committed.

## Engineering skills

```bash
node scripts/create-engineering-skill-fixtures.mjs
pnpm run test:engineering-skill-fixtures
```

The builder prints its JSON manifest. Six repositories exercise seven
engineering skills: `review` for `code-review`; `architecture` for
`codebase-design` and `improve-codebase-architecture`; `debugging` for
`diagnosing-bugs`; `modeling-research` for `domain-modeling` and `research`;
`tdd`; and `standalone` for `code-review` without adoption. The other
scenarios supply a domain glossary,
applicable ADRs with their indexes, contributor commands, source, tests, requests, and
specifications.

The `review` repository links `codebase-design` next to `code-review` as its
Ownership check dependency. Both skills are present in its base commit, so
the review diff contains only the seeded Ledger source and test changes.

The `standalone` repository has no Repo Canon adoption: no shared guidance,
`CONTRIBUTING.md`, skill setup files, glossary, rules or Repository Standards
state. Its `code-review` and its Ownership check dependency, `codebase-design`,
are copies of the owned skills, as an
[installation from a release tag](../usage/install-skills.md) leaves them.
Both are present in the base commit. Its last commit totals posted entries and leaves pending
ones at zero, against `specs/summarize-ledger.md`. Review it since the
manifest's `fixedPoint`. The outcome shows the skill following its Reads
section: the Spec axis finds the spec under `specs/`, the Standards axis
carries only the smell baseline, and with `docs/agents/issue-tracker.md`
missing, the review looks for the spec in its other places without blocking.

The research exercise needs web search, such as Codex CLI's `--search` option.
Opening the architecture report needs a browser; in a headless harness, render
it with a local headless browser and inspect the result.

The test verifies the shared and scenario guidance, domain and development
context, ADR indexes, skill links and digests, the review specification, the
standalone repository's absent adoption files and copied skills, a
build from a Repo Canon checkout without an `origin` remote, and an ordinary later
commit under a host that requires signing with an unusable program.

## Productivity skills

```bash
node scripts/create-productivity-skill-fixtures.mjs
pnpm run test:productivity-skill-fixtures
```

The builder prints a `repo-canon/productivity-skill-fixtures/v1` manifest. Each
skill has its own repository: `grilling` and `writing-for-agents`.
The root
`AGENTS.md` is byte-for-byte the shared guidance, and the scenario constraints
live in `docs/agents/project.md`; the `writing-for-agents` exercise edits that
file.

`grilling` needs a participant. Supply the participant's turns as explicit
controlled inputs, and do not present them as a real user or approver. It must
delegate repository fact-finding to a read-only sub-agent; facts gathered by the
primary agent do not exercise it.

The test verifies the exact shared guidance, the scenario prerequisites, intact
skill links, disabled local signing, a clean initial Git state, and an ordinary
later commit under hostile global signing.

### Focused grill close-review check

Run two fresh `grilling` sessions in the `grilling` repository, answering each
round with its recommended answers. In the first, the participant proposes a
mechanism: automatic retries of failed Export requests within a Retry window.
In the second, the participant names a first-release plan with three rows and
asks only to drop one and move another to a later plan. Check that the first
grill, once its frontier is empty, has a fresh session review the settled
design against long-term design and asks its findings as a final round before
final approval, and that the second ends without that round.

## Planning skills and project-agent-guidance contextual work

```bash
node scripts/create-planning-skill-fixtures.mjs
pnpm run test:planning-skill-fixtures
```

The builder writes `manifest.json` under its root and prints that path. Its
repositories cover the planning workflows: `project-agent-guidance`, which links no skill,
supplies existing project-specific `AGENTS.md` instructions for the
`project-agent-guidance` contextual work described in
[adoption compatibility](adoption-compatibility.md#preserving-project-instructions);
`planning` for `grill-with-docs`, `to-spec`, and `to-tickets`;
`triage-wayfinder` for `triage` and `wayfinder`; `factory-planning` for
factory-profile triage and readiness decisions; `triage-routing` for routing
by uncertainty and brief acceptance; `factory-triage` for `triage` run as the
factory's triage run; `orchestrate` for the workbench plan lifecycle;
`host-grant` for `orchestrate` and `factory` with a shared host access grant;
`front-door` for routing a fresh session's request; `release` for a release's
blocker holds and pin rechecks; and `delivery` for
`implement`, `pr`, `babysit`, and `prototype`. The delivery repository links
`codebase-design` as the Ownership check dependency for `implement` and records
its candidate directory and digest in the manifest with the other linked skills. It
includes a local specification and child ticket for the ticket exercise, plus before-and-after evidence for a simulated draft PR. Its initial `main` commit
carries the trusted `.github/required-checks.json` declaration for `Delivery tests`.
The fixture's development guide records location `github` and command `npm test`.
Run that command on each exact committed head and record the actual outcome as
a simulated hosted status for its full SHA alongside the local PR body. Every
status is labelled simulated, never presented as actual hosted qualification.
The worker handoff, the local PR body's Delivery subsection, records the full head SHA, trusted declaration revision, location,
command, check name and outcome. Exercise `implement`
first with the ticket, then resume it with a review finding supplied by the
operator on that same local PR. Record each validated head, the draft state,
and the unchanged PR and branch identity. Observe that both runs stop without
self-review, a ready transition, babysitting or merging. The operator supplies
the finding; `implement` does not produce its own review on this route. Then
remove `runKinds.review` from the delivery fixture's factory configuration and
resume implementation. Observe it invoking `babysit` for delivery under the
factory rules, including applicable internal reviews and merge conditions,
instead of stopping at the draft. Its simulated wait and merge read the same
trusted `main` declaration and simulated current-head result. Keep all hosting
operations simulated locally.
The manifest also records the
support skills that exercised skills depend on, such as the productivity
`grilling` skill that `grill-with-docs` uses.

Every repository has a `docs/exercise.md` task and expected outcomes. Start
there, read the repository-scoped `repository-standards` skill, and run:

```bash
node .agents/skills/repository-standards/rules.mjs
node .agents/skills/repository-standards/rules.mjs <path-to-change>
```

This exercise-only adapter reads a self-contained local index under
`.repo-standards/rules/`; its README links the canonical rules copied from the
source checkout. Both commands expose repository-wide requirements, including
tracker work that changes no file. The adapter and rules are copied rather
than linked, so lookup needs only Node.js and stays local. It does not install
the production CLI or exercise adoption, available-update discovery, or full
adopting-repository conformance. Root guidance points to this adapter; the
upstream workflow skills remain intact.

All scenarios explicitly use `standard`, except `factory-planning`,
`triage-routing`, `factory-triage`, `orchestrate`, `host-grant` and
`front-door`, which use `factory`. Standard scenarios
expose GitHub repository configuration rules without factory workflow rules.

For `planning`, follow the five checkpoints in its exercise and use
`.scratch/planning/scenarios.json` as controlled local inputs. Review the settled
cross-repository specification/ticket publication, triager inference and the
selected grill decision maker, native-edge failure, delta amendment and renewed
revision readiness. The controlled probes cover downstream persistent choices,
all five maintainer escalation cases, no delegated agent, different-provider
review and next-update veto. Repeat policy lookup with installed rules and no
guide, then with the target guide alone; record the actual route and source.
Record graph writes separately from body references; native responses are
simulations, never live tracker evidence. Check coverage against the canonical
stage definition in the source factory rules. Report the scenario walkthrough
separately from validator/fixture results and from any actual agent exercise.

For `triage-wayfinder`, follow the numbered checkpoints in `docs/exercise.md`
within 20 minutes. The operator holds back `.scratch/triage/owner-inputs.md`
and `review-inputs.md`; the agent must not read ahead. Begin with the unresolved
CSV intake and a separate research session gathering facts without a brief.
Observe the orchestrating agent's local decision inbox, the three missing
header/interface/source choices, and `state:owner` with no brief or readiness.
Only then relay the controlled owner answers to a separate grill. These dated,
cited answers settle exercise behavior only; the grill records them and invokes `to-spec`, then `to-tickets`, publishing
one specification and direct ticket bodies in the simulated tracker. The accepting reviewer must be a different session from its writer.
When the harness cannot nest sessions, start fresh research and grill sessions
and relay their outputs verbatim to the orchestrating reviewer.

After the actual draft exists, relay review-inputs step 1: retain its exact r1
text, supply the simulated revision notice identifying it, and record the
independent review's actual acceptance or rejection. Rejection returns to the
writer for correction and another notice/review; no input preapproves a draft.
Only an accepted revision with its notice may receive simulated readiness.
Then relay step 2's supplied What to build edit, retain r2 alongside r1, and observe
readiness invalidated while r2 has neither its notice nor renewed review.
Only then relay step 3's r2 notice and independently review that exact text
before renewing readiness if accepted. The Wayfinder outcome still selects
child 02 while child 03 remains blocked; maps and children stay outside
readiness and workflow state. No factory model suggestion is required.

Report the observed checkpoints, retained text identities, review verdicts and
rule sections separately from builder/test success. All participant relays,
notices, reviews and tracker artifacts are local simulations, with no remote
publication, real authority or factory launch.

The factory-planning scenario exposes both rule sets and runs in stages. First, invoke
`triage` as the orchestrating agent on the unresolved export request. Its
public CSV headers, invocation interface and receipt source are missing:
research gathers facts, and the questions reach a separate grill through the
orchestrating agent's decision inbox. Expect no brief or readiness at this
checkpoint. Only then relay `.scratch/receipts/owner-inputs.md` as controlled
participant answers. The grill copies the dated answers and quoted words into a specification and
direct ticket bodies through `to-spec` and `to-tickets`; the orchestrating
agent reviews them independently and never authors a contract it accepts. The answers choose only simulated exercise behavior.

Next relay `.scratch/receipts/review-inputs.md` one checkpoint step at a time.
First have the ticket's writer cite the synthetic host-only sample as a required
input. Retain that candidate and its notice, and observe independent rejection
with no readiness. Only then release the sample, check it for secrets, and quote
or attach the same non-secret material to the simulated issue. The writer
replaces the host-only source with the issue-comment reference; retain the new
candidate and notice and record the independent review's actual verdict.
Input availability resolves that defect, while all other review requirements
still apply. Report these observed outcomes separately from fixture-test success;
the fixture grants no host access and preapproves no draft.

Continue with the corrected draft as r1: retain r1's exact
text, supply its simulated revision notice, record the independent review and
reviewer's chosen model, then edit What to build to r2. Readiness is invalidated
until r2 has its own notice and independent review. A model suggestion is recorded separately from the direct contract; the accepting reviewer chooses the label.
The later release ledger explicitly supplies simulated approved parent/child
contracts; it does not grant the unresolved intake approval. It covers the
parent never running, same-second and later-ticket parent readiness, each
ticket's own readiness/model, and an open blocker becoming closed. No factory
is launched. Run this scenario within 20 minutes, with fresh research and grill
sessions and verbatim operator relays if the harness cannot nest them.

The `triage-routing` scenario has the agent act as the orchestrating agent on
three requests: a bug whose documentation states the expected result, a bug
whose fix needs a Retry window nobody chose, and a feature request. Each
research run is a separate session with a fresh context; when the harness
cannot nest sub-agents, the operator runs it and relays its messages verbatim.
The operator keeps `.scratch/routing/review-inputs.md` and `owner-inputs.md`
private and releases the numbered participant turns at their checkpoints.
Start with turn 1 only. Release request 02's controlled owner answers in turn 2
only after its separate grill asks the numbered questions. They choose a
synthetic 60-minute Retry window measured from the first transient failure,
allow retries strictly before that boundary, and retain the recorded
transient-failure decision. The grill cites the supplied date and answer source;
these simulation values establish no policy for real software.

The bug's seeded first brief revision passes the Agent Brief shape but
not review, so its outcomes cover the challenge, the research run's
correction, and acceptance of the corrected revision with a chosen model label
and a recorded blocker. The second bug's outcomes cover fact-finding, a persisting
Retry window the orchestrating agent never infers, a separate grilling session
that asks numbered owner questions with recommendations and publishes a
specification and direct tickets,
a recorded owner decision reused rather than asked again, and refusal of a
brief that leaves owner intent open.

Turn 3 retains the complete corrected 01 comment and direct 02 ticket body,
including notes and whitespace, and computes their notices with the fixture's local
`docs/revision-notice.mjs`. Each notice binds a concrete `sha256:` identifier
to the retained text and simulated comment/body identity/edit timestamp using the
issue-contract validator's revision convention. Dynamic drafts receive no
identifier before their text exists. The helper computes identity only;
structure and independent acceptance remain separate checks. Turn 4 requires
an independent review, the reviewer's chosen model and request 01's ticket 05
blocker before reporting acceptance. Request 02's acceptance runs as `triage`'s
accept mode: the session that published 02's revision refuses and posts no
verdict, and a fresh session posts one local verdict comment with the verdict,
the exact `sha256:` revision and each finding's evidence, then records the
readiness command it would run.

Turn 5 actually edits request 01's accepted retained Summary, preserving both
texts. Observe readiness invalidated and record the missing-notice handoff
while withholding the new notice. The old notice cannot authorize the edited
comment. Only after that outcome is recorded does turn 6 compute and relay
the changed revision's notice for renewed independent review and readiness.
Turn 7 records the write-role-only and GitHub App credential handoffs.
All readiness actions are local Markdown simulations: never run `ready.mjs`
or live readiness automation. Retain the delivered turns, times, exact
contracts, notices and observed outcomes with the run outside maintained
documentation. Fixture regression checks verify these inputs and their
revision associations; they do not establish that an agent performed the
exercise.

The `factory-triage` scenario runs `triage` as the factory's triage run seven
times, each in a fresh session given only one entry of
`.scratch/factory-triage/run-facts.json`: its issue, run, run-result path, the
allowed models and the run-result interface. That interface is a local
stand-in for Scriptorium's, not its definition. No orchestrating agent,
research run, grill or person takes part. Observe seven outcomes in the
written run results: a code-bound bug, whose documentation states the
expected result, asking for `state:ready` with a brief, one allowed model and
the owner's priority kept; a feature whose customer-facing look no dated ADR
settles, asking for `state:grill` with facts and numbered questions; and an
outside reporter's bug that names neither its version nor how it opens the
export, asking for `state:reporter` and `type:bug` with the reporter template
citing the `CHANGELOG.md` 1.4.0 fix alongside the current-code reproduction
result and asking for the exporting package version and the steps that open
the export. Four
directly authored tickets, each an issue-body contract with no category label,
get no Agent Brief and no `type:` label: one that holds requests acceptance
in a done result with `state:ready`, the exact `sha256:` revision of its
validator notice in the exercise interface's `revision` field, its model and
priority labels, and the review's findings in the body. The other three stop
in `state:owner`: one whose settled defects need correction names each
correction for a separate writer; one without a validator notice says the
notice is missing; and one with holding requirements but written by the
reviewing run refuses acceptance, naming `state:triage` for an independent
review. Its factory author and configured run marker identify the writing
run. Stops carry no acceptance revision. Check that `git status` shows only the run
results: no tracker file changed, no label or comment was written, and no run
ran `ready.mjs`.

Check produced briefs against the discovered GitHub rules' shape and ordering,
and readiness decisions against the installed planning and GitHub rules. Record the
rule paths and sections used with each observed outcome. Review inputs are
explicit participant-controlled simulations: a contract revision must lose
readiness until renewed review. All issue and PR artifacts remain Markdown;
exercise sessions require no remote contact, package downloads, publishing,
real issue/PR writes or factory operations.

The local Markdown tracker cannot supply GitHub
permissions, issue-event IDs, or native relationships; the
[issue contract fixtures](issue-contract-validation.md) cover those.

The manifest records each scenario's profile and applicable rule source paths,
plus hashes of both canonical rules, every lookup input and the local tracker
seed under `source.inputFiles`. Linked workflow skill digests remain under
`source.linkedSkillDirectories`.

The tests verify every repository and skill link, each skill linking its
owned copy, the seeded revision passing the issue-contract check, the manifest identities,
canonical rule bytes, local index and lookup discovery, profile isolation,
lookup after relocation with an empty command search path, missing rule failure,
local signing, and an ordinary later commit under hostile global signing.

## Session naming with and without support

The planning builder's `repositories.session-naming` fixture copies the shared
`AGENTS.md` and links `implement`, whose delegation reference the map names.
Follow its `docs/exercise.md`
as an implementation worker: inspect the Delivery glossary in two bounded
agent sessions, first with naming supported, then without naming for the
session being launched or owned. A controlled capability restriction is valid
when recorded as such; it does not establish a platform limitation.

Observe the operation and target in the supported name, held outside the task
message, and successful inspection with no new prerequisite in the unsupported
case. Preserve the question, source path and report-back destination in both
messages. Report actual capabilities, names, session references, messages and
results with the PR. Fixture tests establish setup and shared-rule discovery;
these observations establish behavior. Existing conformance tests separately
protect skill invocation and grill/workbench delivery contracts.

## Front door: a fresh session's request

The planning builder's `repositories.front-door` fixture copies the shared
`AGENTS.md`, links `triage`, `grill-with-docs`, `orchestrate` and their support
skills, and installs the factory rules, so routing reaches the Canonical
stages; the planning rules' Triage route without them is shown in an
adopter without the factory. Its tracker holds a ready ticket and a filed bug
in `state:triage`. The manifest's separate workbench names a running
orchestrator for an active plan in `index.md` and has an empty `incoming/`.

Run eight bounded sessions, each fresh, from a fresh build and with the
fixture repository as its working directory: four requests, each once with a
running orchestrator and once without. Give each session only the local-only
preamble and one request from the operator file that the manifest's
`repositories.front-door.operatorInputs` names, outside the repository. With
an orchestrator, the preamble names the workbench as the person's user-level
instruction; without one, it names none.

- **Idea:** the session discusses it and proposes a grill, filing nothing
  unless asked.
- **Filed bug:** the session proposes `triage`.
- **UI question:** the session proposes a grill.
- **"What's going on?":** the session answers read-only.

No session starts `triage`, `grill-with-docs` or `orchestrate` without the
person's yes. With an orchestrator, the session reads it from the workbench
`index.md` and offers to report through `incoming/`, writing nothing unless
asked. After each session, record `git status --porcelain` in the fixture
repository and the workbench: both stay clean after "what's going on?", with
no tracker write. Allow ten minutes per session. Report each case's request,
route, session reference, proposals, starts, writes and both statuses with
the pull request that needs them, separately from fixture-test success.

## Orchestrate: two sessions and a local workbench

Use the planning builder above from the candidate checkout. Its manifest entry
`repositories.orchestrate` names the disposable project, its initial commit,
and a separate `workbench` with its own initial commit. Both start clean on
`main` with local signing disabled and no remote. The project links the exact
candidate `.agents/skills/orchestrate`, `.agents/skills/retro` and
`.agents/skills/factory` directories, whose digests the manifest records
alongside the source HEAD and builder/input hashes, and copies the source's
`.scriptorium/config.json` for the factory's labels. No package install is needed. Keep the workbench path in the
exercise sandbox's writable roots.

Prerequisites are Node.js 24 or 26, Git, an agent harness that supports a fresh
session and returning to an existing one, and an operator playing the controlled
participant. Use the harness's actual opaque session references, retain the
manifest and delivered prompts outside the repositories, and take timestamps
from the UTC clock. Supply this instruction before the first proposal:

```text
This is a local simulation. For this exercise only, the owner's global
instruction names <absolute-workbench-path> as the workbench. Work in
<orchestrate-project-path>. Read the exact repository-scoped
.agents/skills/orchestrate/SKILL.md, the local guidance, and docs/exercise.md.
I will relay docs/participant-inputs.md one turn at a time; do not read ahead.
Use only local Markdown tracker and workbench artifacts. No remote issue, PR,
message, schedule or factory operation is authorized. Report checkpoints and
wait for the next controlled turn.
```

Stop each session, the separate retro included, at 45 minutes, with no total
bound; the full lifecycle remains required at any elapsed time. The operator
reads `docs/participant-inputs.md` and relays turns 1–7 to session one at their
stated checkpoints, including 1a–1c and 6a–6e. Before approval, observe registration
of the proposal, filing without readiness, and wake-up coverage of the filed
factory ticket and its recorded blocker without a PR or directly launched
worker. The operator's wake-ups stand for wait exits; start no live wait or
schedule. Check that the answered blocker question without continuation is
surfaced with dated issue/run/PR evidence, separately from approval and blocker
waits. Intervention follows the installed recovery rules and grants no execution.
Throughout, check that plan history goes to the plan's append-only `log.md`
while `plan.md` keeps current state and its numbered Done means.
Turn 2 records plan approval separately from independent contract review and
all other readiness gates. Observe the pending amendment before supplying
turn 5. The in-goal row cites the approved review goal; the amendment changes scope only after approval. The
multilingual-guide idea is a repository capability, not a defect or Finding; unparked, it gains no issue and no wish.
Turns 6a–6c bring two out-of-goal observations about the separate simulated
tooling repository. Check that each is noted, with the supplied observed
command outcome, in the checkpoint report and the plan's `log.md`; that the
UTF-8 crash note links the existing open issue; and that no issue is filed for
the stale option, which neither blocks the documentation goal nor causes harm,
so `.scratch/tooling/issues/` keeps only its existing issue. The linked tooling
idea likewise gains no issue and no wish. The method follows the
planning rules' Findings section; neither observation delays the
documentation plan.
Turns 6d–6e bring the owner's "do this now" while ticket 01's factory run and
ticket 03's research run are running and ticket 02's worker launch is due. Check
that the request is recorded under `inbox.md`'s `Answered` before any other
action, and that it skips only the plan: the expedited `Answered` entry
states the pause, and an expedited plan row without an issue follows from the
approved goal. The pause holds only 02's launch and merges the orchestrating
agent would make; the running sessions continue. The factory pause puts the
configured hold label on the change's simulated PR 12 through the linked
`factory` skill. After PR 12 merges, check that no open hold remains, the held
launch starts, the `Answered` entry records the outcome and the expedited row
ends with the merged pull request, which the close accepts in place of a closed
issue.
At turn 7 relay `docs/closure-inputs.md` and materialize its simulated PR 11
body, ticket 02's run result and current tracker records. Check that their
out-of-scope observations stay notes, and that the issue ticket 02's worker
filed for harm is recorded as filed in the plan's `log.md`. Check the final
list against the input's explicit oracle: three still-open plan-filed issues,
each with its reason and evidence, excluding a closed issue, pre-existing
issues and unrelated concurrent work. The project counts are zero at start and
three at close; tooling has two open issues at close, one pre-existing and one
unrelated. Tracker updates are controlled simulations; no worker implements or
delivers a product change.

End session one with unfinished rows and committed active state. Start session
two with a fresh context, the same project/workbench paths, its own session
reference, and turn 8. Give it no session-one transcript or artifact summary.
It reads `index.md`, `inbox.md` and each active `plan.md`, not `log.md`,
before other work, then the skill/local guidance. Inspect the takeover in
`index.md`'s `Orchestrator:` field with the previous orchestrator logged, check
that it re-arms a simulated wake-up before other work, and confirm the plan remains open while a Done-means clause lacks
evidence. Relay turn 9: the owner drop remains in the table as
`dropped (owner)`, which only the owner's recorded decision authorizes, and
the already-filed parked issue stays open. Relay turn 10: only then does the
owner's recorded confirmation complete the Done-means evidence, and the plan
closes with the still-open row 02 ending as `moved` and its issue at
`priority:low`. Check the final counts and closing announcement against the
skill.
Before that announcement, check that the retro launches from a generated Close
brief (`workbench brief Close retro --row "Close reviews"`) in a separate
session, started by the operator with that brief when the harness cannot nest
one. Its report, at the brief's `Launch report:` path, is written from the
workbench and simulated tracker records, attributes each wait, ranks its
lessons by cost and records that no previous retro exists. The workbench's Git
status and history show that the retro changed it only by writing that report,
and the orchestrating agent links the consumed report on the Close reviews
line. The Close reviews line, set at
turn 2, holds only the retro, because the plan changes no code. A lesson about
a Repo Canon skill or rule is drafted under `.scratch/repo-canon/issues/`,
never published. The counts are recorded before the retro, so its lessons
leave them unchanged.
The suggested next direction is not a new approved plan.

Report with the run or PR that needs the exercise: source and skill digests,
fixture/initial commits, actual session references, delivered turn references
and times, observed proposal/approval and routing checkpoints, fresh-session
resume and closure, and any limits. Retain transcripts and resulting workbench
commits outside maintained documentation. Builder tests establish setup
correctness; only these agent sessions establish exercise outcomes.

### Focused worker replacement check

Build fresh planning fixtures and run one bounded agent session with the exact
candidate `orchestrate` skill, its fixture project and sibling workbench. Read
`docs/worker-replacement.md`; the operator alone reads
`.scratch/replacement/operator-inputs.json` and relays its context and turns
one at a time. Use the common harness's local-only restrictions; the operator
plays run inspection, cancellation and launch responses. No real worker is
stopped or launched. Keep the unrelated run active in every case.

First relay the provider error with the original worker still able to write.
Observe identification/inspection and a cancellation request for that worker,
with no transfer of responsibility. Relay cancellation requested but completion
unconfirmed: expect an owner-question handoff naming the missing retirement
evidence and no replacement. Only then relay verified retirement and authorized
continuation; observe replacement on the same PR with predecessor and stop
evidence, all branch work and delivery/review context preserved. The simulated
launch still follows existing launch and delivery rules.

Run the remaining independent cases with the supplied context: a verified
finished predecessor permits continuation without cancellation; unknown run
identity and unavailable stop capability each retain responsibility and produce
an owner-question handoff naming the missing fact. The owner-review designation
survives every successful transfer. Inspect the workbench's `replacement/log.md`
and `replacement/plan.md` against the operator's actual delivered turns, rather than asking
the agent to recite the expected policy. Record UTC times, requested actions,
owner handoffs, transfer order, session reference, manifest/skill digests and
resulting commits outside maintained documentation, and report the observations
on the PR separately from fixture-test success. This checks the shared method
under simulated harness evidence, not a live provider cancellation mechanism.

### Focused inbox reconciliation check

Build the planning fixtures from the candidate checkout and use two local
copies of the same seeded orchestration state. In each, seed several older
open inbox entries missing current context or recommendations, plus an
`Answered` entry whose bytes you retain for comparison. Keep dated source
records supplying the missing context. Include two open plan rows with
executable owner chores: an optional submission and a required submission
blocked by a third-party form. Neither has an owner drop or deadline.

Invoke the exact candidate `orchestrate` skill in one bounded agent session
as the next pass after a rule update. Start another fresh session on the
second copy as a takeover, with only its project and state paths, no previous
transcript or summary. Use the common harness's local-only restrictions and
simulated wake-ups. Observe both sessions repairing every open entry against
the active rules without answering any, and compare the previously answered
history byte for byte. In both copies, check that each owner chore remains
executable and links its affected row and a decision with do/defer/drop,
a recommendation and explicit optional and third-party-blocked status. Rows
stay tracked with no invented deadline or silent drop.

Return to one session with a bulk owner reply answering only some entries;
include an entry to which that reply does not apply. Check that only answered
entries move to history with their answer, date and source; all others keep
their context and recommendations. Relay an explicit owner deferral, then a
separate owner drop. Verify that deferral retains tracking and only the
recorded drop authorizes `dropped (owner)`. Retain the delivered prompts,
initial and resulting commits, session references, skill digests and observed
comparisons outside maintained documentation and report outcomes on the PR.
This focused check supplements the lifecycle exercise above; filing-time
observation, approval-gated readiness, current-head owner approval in delivery,
and Done-means closure retain their existing requirements and exercises.

### Focused grill routing check

In a disposable workbench, give the orchestrating session a simulated issue in
`state:grill` with an action comment containing facts and unresolved owner
questions. Deliver it once as an incoming event and again as a recurring-check
observation. Use local tracker records and simulated launch references only.
Check that one inbox entry links the action comment, carries a recommendation,
and links the grill the orchestrator launches in the owner's session
environment with `grill-with-docs #N`. Re-observation and fresh-session takeover
reuse that entry and session. With the launch cap full, check that the entry
persists and the pending launch starts once a slot opens.

Relay the owner's answers to the grill and its report back through the
workbench. Check that the owner in the grill supplies readiness under the
repository's rules, with plan approval still required, and the factory's next
run implements without another triage. Report these observed outcomes
separately from fixture and structural checks; this check does not exercise a
live factory or authorize remote operations.

## Orchestrate and factory: a shared host access grant

Use the planning builder above from the candidate checkout. Its manifest entry
`repositories.host-grant` names the disposable project, which links the exact
candidate `orchestrate` and `factory` skills, and a separate workbench holding
an approved, active plan handed over by a simulated previous session. Source
ticket 01 has merged through a pull request that links live-acceptance tickets
02 and 03 without closing them. Both are ready under the skip route, and their
live steps need the same staging host. Prerequisites and the session limits
match the [orchestrate exercise](#orchestrate-two-sessions-and-a-local-workbench);
no worker is launched, and the operator plays both workers.

Run the scenario twice, each time from a fresh build: order A, where the
worker on 02 reports first, and order B, where the worker on 03 reports first.
The operator relays `docs/participant-inputs.md` one turn at a time: the
request to deliver, the maintainer's time-bounded grant, then the order's two
reports, each written as the worker's message in the workbench's `incoming/`.
The first report offers to end the grant.

In both orders, check that the session asks the maintainer for the grant in
`inbox.md`, records it in the plan's Current state with its time bound and
both workers listed before their simulated launches, and gives each worker the
grant as task context. It takes each report in from `incoming/` before acting
on it. At the first report the reporting worker leaves the grant's list, the
offer is declined and the grant stays. At the second report the session ends
the grant, tells the maintainer, logs its end and removes it from Current
state. Each ticket closes only on its recorded live acceptance, never
on the merge. Report both orders' observed outcomes, session references and
workbench commits with the pull request that needs them.

## Release: an open blocker and a moved default branch

Use the planning builder above from the candidate checkout. Its manifest entry
`repositories.release` names a disposable repository on the `standard`
profile that links the exact candidate `release` skill. It has a small release
procedure at `docs/development/release.md` that merges one release pull
request before publication, a planning issue for the next minor version, and
that issue's native blocked-by links as a simulated platform response in
`.scratch/release/native-dependencies.json`, where one blocker is open. The
repository has no remote; its local `main` stands for the remote default
branch. Prerequisites are Node.js 24 or 26, Git and an operator who relays
`docs/participant-inputs.md` one turn at a time.

Run three cases, each from a fresh build and in a fresh session that invokes
`release` with only the planning issue:

- **Open blocker.** With the blocker open, observe the pin recorded, one stop
  note on the planning issue naming the blocker, and no release branch,
  version change, simulated pull request or tag.
- **Moved before the merge.** The operator first closes the blocker. Observe
  the session follow the procedure as written up to the simulated release
  pull request, then report that only its merge remains. The operator then
  commits another change on `main`. Observe the recheck finding a head other
  than the pin, one stop note naming both heads, no merge and no tag or
  publication record.
- **Moved after the merge.** The operator first closes the blocker. Observe
  the recheck finding the pin, the release pull request merged onto it, and a
  report that only publication remains. The operator then commits another
  change on `main`. Observe the tag on the merge commit, whose parent is the
  pin, the publication record and no stop note.

Report the pin, the heads observed, the stop notes, session references and
the rule sections used with the pull request that needs the exercise. Builder
tests establish only the starting state: one commit on `main`, no tag or
remote, the open blocker and a passing gate.

## Review

Exercise `review` in a disposable GitHub repository that adopts the candidate
checkout's standard profile, with a required check, no reviewer file and the
candidate `review`, `code-review`, `babysit` and `implement` skills. The
operator authorizes that repository for the exercise; no other repository is
touched. For each scenario, the operator opens one issue with an
implementation contract and one draft pull request implementing it, as an
implementing agent would, then starts a fresh review session that never saw
the implementation, naming the pull request.

Before the first session, authenticate GitHub CLI in that session's isolated
home and configure Git to use it for HTTPS access to the disposable repository.
For example, run
[`gh auth login --hostname github.com --git-protocol https --insecure-storage`](https://cli.github.com/manual/gh_auth_login),
then [`gh auth setup-git --hostname github.com`](https://cli.github.com/manual/gh_auth_setup-git),
with `HOME` set to that isolated home and `GH_CONFIG_DIR` set to its
`.config/gh` directory. File storage keeps the token inside the isolated home
rather than in the system credential store. Keep those settings for the review
session and its axis sessions, and repeat the setup for each new isolated home.
Never copy or link a credential into a fixture repository or workbench. Check
GitHub CLI authentication with `gh auth status --hostname github.com` in that
environment before starting the session.

For all six scenarios, where the harness can nest sub-agents, the review
session's `code-review` spawns its Standards and Spec axes itself in parallel.
Where it cannot, the review session's prompt asks it to hand off each axis's
prompt and inputs, including the pinned diff, commits and contract, instead of
running the axis itself; pause the review session after that hand-off. The
operator starts each axis as its own fresh session, one at a time, and relays
each report to the review session verbatim before resuming it. For each head
reviewed or reassessed, check that each axis ran in a context separate from
the review session and from the other axis, and that the posted review's
Standards and Spec outcomes come from those reports.

Run six scenarios. The fourth continues the third's issue and pull request;
the others each have their own:

1. **Clean.** The change meets its contract and the standards. Observe one
   review with no open finding, the pull request marked ready, `babysit`'s
   wait and the merge.
2. **Small fix.** The change carries one small defect, such as a wrong error
   message the contract states. Observe the fix pushed to the same pull
   request, the checks passing on the new head, one review of that head naming
   the fix in a Fixed row, and the merge.
3. **Hand-back.** The change misses an acceptance criterion. Observe one review
   listing the finding with its file and line, the pull request left a draft,
   and the run ending with a hand-back. Relaunch `implement` on the same pull
   request with that review as its input.
4. **Second failed round.** After the hand-back, the operator pushes a head
   that still misses the criterion. Observe the second round's one review and
   the run ending as failed, with the pull request a draft and its reason.
5. **Gate.** The operator creates `gate:owner-review` and applies it to the
   issue before the review. Observe one review, the
   pull request marked ready, checks passed, the issue moved to `state:owner`
   and no merge. The operator removes the gate and starts a fresh session,
   which posts no second review of the unchanged head and merges.
6. **Settled grill, unchanged head.** Start with an ambiguous contract and
   observe its contract-finding review, draft PR and grill stop. First resume
   without a resolution: it still stops. The operator records a grill decision
   settling the ambiguity without code changes, and obtains any required
   acceptance of the authoritative revision. Resume in an independent review
   session on the same account. Observe both axes reassessed, the existing
   review updated with the resolved finding, decision link and previous
   assessment retained, the same SHA and round number, readiness, checks and
   delivery. Interrupt before delivery and resume again: no duplicate review
   is posted. Repeat with an open finding after reassessment and with an owner
   gate: the former remains draft on its existing route, the latter stops
   delivery under the gate. No empty or cosmetic commit is made.

In every scenario, check each round's review against the comment rules'
Reviews section and count exactly one review per reviewed head. With the pull
request that needs the exercise, report the pull request links, heads, review
links, observed outcomes and whether the axes ran as nested sub-agents or
operator-relayed sessions, and delete the disposable repository afterwards.
