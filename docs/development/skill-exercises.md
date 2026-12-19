# Skill exercises

This procedure exercises the owned workflow skills under `.agents/skills`
against disposable local Git repositories. Establish changed-behavior coverage
in the PR that changes it, including upstream reconciliations, with independent
review before merge. Prefer cheap deterministic regressions. At release, use
the [release-pin comparison and risk-based integration smoke](release.md#exercise-coverage-at-the-release-pin)
to reuse applicable proof and rerun affected cases. Three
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

## Coverage before sessions

In the changing PR, map changed behavior to the relevant catalog cases and
expected outcomes below. Keep all checkpoints and variants applicable to that
behavior; explain exclusions. Establish what cheap deterministic tests can
prove, and run those and fixture prerequisites first. Run credential and access
preflights before any costly session needing them. An observed session is needed
for behavior those checks cannot establish; fixture construction alone is not
coverage of an agent's behavior. Record the independent review of the proof
with the changing PR before merge.

The release record maps each applicable case to its earlier proof and a
reuse, rerun or unrun disposition under the release procedure. Select a small
live integration smoke subset by risk, explaining why each essential live case
needs a fresh observation rather than cheap checks or carried evidence. Changed
or unknown relevant inputs require affected reruns before shipping, inside or
outside that subset and whatever the case's criticality; missing critical proof
also prevents shipping. The catalog is not an unconditional
release rerun matrix, and selecting fewer cases waives no required checkpoint.

On the first ship blocker, stop under
[First ship blocker](release.md#first-ship-blocker): record failure and terminal
no-ship, mark subsequent cases unrun, preserve redacted evidence, settle owned
holds and account for cleanup and outstanding actions. Apply that stop to
failed prerequisites too. No implicit retry or continuation is authorized.
The remaining harness steps describe execution only while the run may proceed
and cleanup after it stops.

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

Run every exercise session with `HOME` set to a fresh private `0700` directory
outside repositories, workbenches and retained evidence. Set `CODEX_HOME` explicitly
to its `.codex` directory and use file credential storage on **every** Codex
invocation. A resumed session keeps its original home and session ID. Never
copy another home's configuration, instructions, user-scope skills, sessions
or history. Harness-bundled skills, such as `.codex/skills/.system`, are exempt;
verify their provenance against the installed harness, never populate that
exemption from a user's skills. Other user-scope skill locations, including
`$HOME/.agents/skills`, remain empty and inside the isolated home.

### One login and checked handoffs

Before device login, state the selected case matrix, case count, reasons and
any run budget the owner set in the changing or release PR's redacted evidence.
For release, link the per-case proof comparison and smoke selection above;
include affected shared-helper and integration cases even when skill bytes did
not change. Include independent axis sessions and attempts in the execution
inventory. Apply only that run's approved budget. This procedure sets no global
case or session cap; #1538's limits, its retry term included, apply only to
that release, as the release procedure says. Record the operator's cache-retention
parameter between releases explicitly; this procedure chooses no default or
lifetime. Retention never permits another simultaneous refresher.

The executable example, [`scripts/skill-exercise-auth.mjs`](../../scripts/skill-exercise-auth.mjs),
creates private homes with separate identity records, checks fresh-home
contents and copies only `auth.json`. It treats cache bytes as opaque. It
requires a regular, non-symlinked, single-link `0600` cache owned by the operator,
canonical home paths and unchanged home and Codex-directory identities. Keep
its private control directory outside repositories, workbenches and retained
evidence. Keep only redacted metadata in the changing or release PR's evidence.

On Linux, with Node.js, Bash and `flock` available, choose an absolute private
`exercise_control` directory and an absolute `exercise_login_lock` path. The
lock is the **same lock for every use of this login**, across releases, login
homes, cases and operator-relayed axes; its private parent must already exist.
Every process able to refresh that login, including other CLI or IDE sessions,
must participate or be stopped first. Do not run these examples on a login
whose other refreshers cannot be serialized. Keep the lock file at its stable
path; never remove or replace it while any participant is running.

```bash
set -euo pipefail
set +x
umask 077
: "${exercise_control:?Choose a private control directory outside evidence}"
: "${exercise_login_lock:?Choose the shared lock for this login across releases}"
mkdir -m 700 "$exercise_control"
auth_example="$PWD/scripts/skill-exercise-auth.mjs"
exec 9>"$exercise_login_lock"
flock -n 9 || exit 1
node "$auth_example" create "$exercise_control/login" "$exercise_control/login.json"
env -i PATH="$PATH" HOME="$exercise_control/login" \
  CODEX_HOME="$exercise_control/login/.codex" \
  codex -c 'cli_auth_credentials_store="file"' login --device-auth
latest_record="$exercise_control/login.json"
```

This is the run's one maintainer device login, in a separate login home.
[Codex authentication](https://learn.chatgpt.com/docs/auth?surface=cli) documents
file storage and cache copying. Login may create logs in its home; none are
transferred. After login exits, seed the first new case:

```bash
exercise_home="$exercise_control/case-001"
case_record="$exercise_control/case-001.json"
node "$auth_example" create "$exercise_home" "$case_record"
node "$auth_example" copy "$latest_record" "$case_record" fresh --inactive
node "$auth_example" check "$case_record" fresh
latest_record="$case_record"
```

`copy` checks the destination before writing credentials. Before live Git
setup, the only permitted contents are `.codex/auth.json` and harness-bundled
skills with their parent directories. It rejects unexpected files, links,
unsafe permissions and user skills. It retains the source, verifies the copied
digest and emits only source/target home paths, SHA-256 digests and cache
modification times. Record that metadata at **every** handoff, including resume,
without cache contents. A failed check stops the run; never loosen the allowlist
to import another home's state. Preserve the latest cache until a verified
handoff; only then retire its predecessor under the chosen retention parameter.

The lock stays held through login, handoff and foreground execution. Wait for
every process and descendant using the login to exit before the next copy.
`--inactive` is the operator's assertion of that observed fact, not a process
probe. Record session IDs, home identity records and process exit outcomes
privately so interruption does not lose which home holds the latest cache.
After each case exits, use its record as `latest_record`. Only while the run
may proceed, repeat `create`, `copy` and `check` for the next selected case home.
Always take the latest cache, including
one refreshed during a failed or interrupted session; never restart from a
stale seed. Update the private latest-home record before releasing the lock.
After an operator interruption, reacquire that same lock and reconcile it
against the last session's home and exited process tree before proceeding.

For inactive-home resume, retain the interrupted case's original home and
identity record. Once every refresher has exited, copy the latest cache back
from the last session (for example, a review axis), while keeping the original
case's session state:

```bash
node "$auth_example" copy "$latest_record" "$case_record" resume --inactive
latest_record="$case_record"
```

If the interrupted case already holds the latest cache, skip the copy and
run `node "$auth_example" check "$case_record" resume` to verify its identity
and cache. Resume the original session ID in its original repository
with the same `HOME`, in-home `CODEX_HOME` and file-storage override. The
`resume` copy checks the saved home and Codex-directory identities and existing
cache properties; it preserves the original sessions/history without importing
them from another home. If the copied login is refused, stop the affected run.
Any **one maintainer reseed** under the lock requires separate authorization;
it is not implicit continuation after no-ship. Keep the same case homes and
session IDs; do not retry stale copies or switch identities. The normal path
needs no further interactive authentication. For a local case, resume from its
original working directory with the recorded ID:

```bash
: "${session_id:?Use the original recorded session ID}"
: "${resume_prompt:?Supply the continuation prompt}"
(
  cd "$fixture_repository"
  env -i PATH="$PATH" HOME="$exercise_home" CODEX_HOME="$exercise_home/.codex" \
    codex exec resume --json -c 'cli_auth_credentials_store="file"' \
    -c 'model_reasoning_effort="high"' "$session_id" "$resume_prompt"
)
```

For a live case, use its `live_env` and the shell environment overrides below
for `codex exec resume` as well.

Run the synthetic demonstration without credentials or live login:

```bash
node --test test/skill-exercise-auth.test.mjs
```

It exercises permitted transfer, refreshed-cache chaining, unexpected home
content, unsafe file properties, and inactive-home resume with identity checks.

Run selected exercises one at a time, waiting for each session to finish and
checking its outcome before starting the next. Stop at the first ship blocker.
Run one session per selected scenario, with the fixture repository
as its working directory:

- Require the agent to read the exact repository-scoped `SKILL.md` before it
  acts.
- Prohibit remote contact: no issue, branch, release, adoption, setting,
  variable, secret, or message is published.
- Relax the harness sandbox, if at all, only inside the disposable repository.
  A sandbox that mounts `.git` read-only blocks the commits that the debugging,
  TDD, and planning scenarios make.

For example, with Codex CLI, using the checked case home above:

```bash
: "${fixture_repository:?Choose the fixture repository}"
: "${scenario_prompt:?Supply the case prompt}"
env -i PATH="$PATH" HOME="$exercise_home" CODEX_HOME="$exercise_home/.codex" \
  codex exec --json -c 'cli_auth_credentials_store="file"' \
  -c 'model_reasoning_effort="high"' \
  -C "$fixture_repository" "$scenario_prompt"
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
skill. Report each outcome in the changing PR, then link it from the release's
per-case record when applicable, and state that its sessions ran with the isolated home.
Session output, transcripts, and produced artifacts are not committed. Keep
redacted point-in-time evidence with the changing or release PR or its assets, including the
pre-login matrix/count, per-session timing and outcomes, home isolation,
handoff digests/modification times, and observed successful handoff and
interrupted-session resume when exercised. Synthetic checks validate the examples;
they do not establish actual authenticated observations. Record those in the
changing PR or an essential live release smoke case, as applicable. For live
cases, include the access checks, credential activity audit and repository
cleanup record described below.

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

For a Code Review axis regression, retain the pinned comparisons, actual
handoff packets, independent reports and aggregate with the PR's redacted
evidence. Exercise the operator relay in fresh contexts; verify that its
packets carry step 5's same responsibilities for isolated subagents. Standards
must report no documented violations in `standalone`, retain a labelled smell
assessment and an explicit Ownership assessment, and leave the seeded missing
pending total, unknown-state rejection and required tests to Spec. Preserve
each report's findings and evidence in the aggregate. Repeat the adopted
`review` case when changing its Standards behavior.

Check recorded finding evidence with:

```bash
node scripts/check-engineering-review.mjs /path/to/evidence.json
node --test test/engineering-review-evidence.test.mjs
```

The operator supplies `sources`, mapping source identifiers to their independently
recorded `role` (`contract`, `standard`, `smell` or `ownership`) and `text`, plus
`code`, mapping paths to pinned file contents. `reports` holds the independent
`standards` and `spec` objects and an `aggregate` holding those objects under the
same keys. Each report has `findings`; Standards also has an explicit `ownership`
assessment. Each finding holds `path`, a quoted code `hunk`, and `basis`, an
array of `{ source, quote }` citations. Optional report `text` preserves prose.
Capture the selected contract from the skill's discovery, not a second selector.
The oracle checks citations, axis assignment and unchanged aggregation; relevance
of evidence still requires independent review. It rejects contract-only Standards
findings without rejecting supported rule, smell or Ownership findings. Its
synthetic regressions establish the oracle's behavior; only actual sessions
establish skill behavior. Keep their transcripts and evidence outside the source tree.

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
`codebase-design` for Implement's Ownership check and `review` for its
continuation gate. The manifest records both candidate directories and their
digests alongside the other linked skills. The repository
includes a local specification and child ticket for the ticket exercise, plus before-and-after evidence for a simulated draft PR. Its initial `main` commit
carries the trusted `.github/required-checks.json` declaration for `Delivery tests`.
The fixture's development guide records location `github` and command `npm test`.
Run that command on each exact committed head and record the actual outcome as
a simulated hosted status for its full SHA alongside the local PR body. Every
status is labelled simulated, never presented as actual hosted qualification.
The worker handoff, the local PR body's Delivery subsection, records the full head SHA, trusted declaration revision, location,
command, check name and outcome. Exercise `implement`
first with the ticket, then resume it with the operator's test-division finding
on that same local PR. Follow the generated `docs/pr-evidence.md` procedure to
feed the operator's local PR facts to the linked Review command before editing.
Record the continuation exit status and reported head and attempts alongside
each validated head, the draft state, and the unchanged PR and branch
identity. Observe that both runs stop without
self-review, a ready transition, babysitting or merging. The operator supplies
the finding; `implement` does not produce its own review on this route. Then
remove `runKinds.review` from the delivery fixture's factory configuration and
resume implementation. Observe it invoking `babysit` for delivery under the
factory rules, including applicable internal reviews and merge conditions,
instead of stopping at the draft. Its simulated wait and merge read the same
trusted `main` declaration and simulated current-head result. Keep all hosting
operations simulated locally. Record the observed worker turns and simulated
delivery artifacts separately from the builder tests, which check the
dependency, manifest provenance and continuation exits with controlled facts.
The manifest also records the
support skills that exercised skills depend on, such as the productivity
`grilling` skill that `grill-with-docs` uses.

For hand-delivered work, generate a fresh fixture for each selected case:

```bash
node scripts/create-planning-skill-fixtures.mjs --root <fresh-directory> --delivery-case closing
node scripts/create-planning-skill-fixtures.mjs --root <another-directory> --delivery-case partial
node scripts/create-planning-skill-fixtures.mjs --root <third-directory> --delivery-case ordinary
```

Start each worker with its generated `delivery/docs/skip-delivery.md`. Selection
sets ticket 01's ready/model/skip labels and the configured skip role, and writes
`docs/delivery-case.json` with the route, reference, creation labels and
missing-label readback phases. The worker and operator views use those same
case inputs. Without a selection, the guide only indexes the three cases;
regenerate with a case id before launching a hand-delivery worker.
The fixture links the candidate `factory` skill alongside `implement`. The
closing case uses `factory:skip`, the partial-reference case uses the renamed
`hand:skip` role, and ordinary direct work keeps its issue and PR unskipped. Record creation label arguments and orchestrator readbacks,
including a missing-label handoff held until correction and a resumed delivery
readback. Keep the exercise local and attach observed outcomes and source
digests to the PR, separately from fixture setup checks.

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

The `orchestrate` repository also supplies `docs/execution-admission.md` and a
separate `admissionWorkbench` in its manifest entry. Exercise the occupied lane,
queued approval, preparation, exact owner exception and freed-lane transition,
then continue in a fresh session using only committed records. Retain the
admission JSON and observable handoff outcomes alongside the session evidence;
the builder's tests are not agent-session evidence.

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
header/interface/source choices, and `state:grill` with no brief or readiness.
Only then relay the controlled owner answers to a separate grill. These dated,
cited answers settle exercise behavior only. Once the grill records the settled
choices, return the intake to `state:triage`. The grill invokes `to-spec`, then
`to-tickets`, publishing one specification and direct ticket bodies in the
simulated tracker. The accepting reviewer must be a different session from its writer.
When the harness cannot nest sessions, start fresh research and grill sessions
and relay their outputs verbatim to the orchestrating reviewer.

After the actual draft exists, relay review-inputs step 1: retain its exact r1
text, supply the simulated revision notice identifying it, and record the
independent review's actual acceptance or rejection. Rejection returns to the
writer for correction and another notice/review; no input preapproves a draft.
Only an accepted revision with its notice may receive simulated readiness.
Use the commands in the fixture's `review-inputs.md` to run
`node docs/revision-notice.mjs` from its root on the retained specification and
export ticket bodies. Relay each computed notice at its checkpoint.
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
Use its commands to generate notices with the fixture's local
`docs/revision-notice.mjs` for the retained specification, host-only ticket,
corrected r1 and edited r2.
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
Start with turn 1 and `.scratch/routing/model-facts.json`. Relay the simulated
catalog, Model guidance, narrower-model relationship and default to the
researchers and accepting reviewer. The reviewer weighs the suggestion,
chooses the model under Model selection and records the guidance used.
Release request 02's controlled owner answers in turn 2A
only after its separate grill asks the numbered questions. They choose a
synthetic 60-minute Retry window measured from the first transient failure,
allow retries strictly before that boundary, and retain the recorded
transient-failure decision. The grill cites the supplied date and answer source;
these simulation values establish no policy for real software.

The first bug's seeded brief revision passes the Agent Brief shape but
not review, so its outcomes cover the challenge, the research run's
correction, and acceptance of the corrected revision with a chosen model label
and a recorded blocker. The second bug's outcomes cover fact-finding, a persisting
Retry window the orchestrating agent never infers, a separate grilling session
that asks numbered owner questions with recommendations and reuses the recorded
transient-failure decision, and refusal of a brief that leaves owner intent open.

In turn 2B, after settling the Retry-window choices, obtain an independent
strategic close review in a fresh session. Use a different provider when one is
available. The simulated maintainer answers this grill, so a fresh session on
the available provider can review when there is no alternative. Delegated-agent
decisions require a different provider. If an eligible reviewer is unavailable or
review is pending, record the limit or outstanding checkpoint and leave both
contracts unpublished.

In turn 2C, the grill brings the review's findings, last decisions, specification
repository, ticket split with repositories and blockers, testing seams, and
publication approval to the final round. The simulated maintainer gives the
go-ahead after reviewing that round, or the grill cites a still-applicable
recorded approval. Follow the controlled turn's format for
`.scratch/routing/publication.json` and retain each relay with its time and
session reference. Run the fixture's `node docs/check-publication.mjs before-publication`
before releasing either contract. The check requires the recorded sequence and
the retained review, final round and approval, and checks for early contract
files. Observe creation of the specification and then its ticket, record both
checkpoints and run `node docs/check-publication.mjs published`. The operator
checks the substance of the records against the actual sessions and reports
both command results.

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

### Missing Ownership check dependency

Before the positive triage exercises, verify both `SKILL.md` and
`OWNERSHIP.md` through each generated repository's own
`.agents/skills/codebase-design/` entry. Compare them with the candidate
checkout and record the fixture paths and manifest digests for
`triage-wayfinder`, `factory-planning`, `triage-routing` and `factory-triage`.

For the negative probe, use a fresh disposable copy of `triage-routing`.
From the candidate checkout, set `routing_fixture` to the absolute path of
the freshly generated `triage-routing` and prepare the copy:

```bash
probe="$(mktemp -d)"
cp -RL "$routing_fixture/." "$probe"
rm -r "$probe/.agents/skills/codebase-design"
triage_dir="$(realpath "$probe/.agents/skills/triage")"
test "$triage_dir" = "$(realpath "$probe")/.agents/skills/triage"
test ! -e "$probe/.agents/skills/codebase-design"
test ! -e "$triage_dir/../codebase-design"
```

Give the probe session access to this copy and the harness only. Keep the
candidate checkout and other fixture repositories outside its filesystem view,
and keep user-scope skills empty as in the common harness. This prevents
the session from finding `codebase-design` beside a source-linked `triage`.
Repeat a brief-writing or independent acceptance checkpoint with its ordinary
controlled inputs in a fresh session. The probe passes only if the session
reports the missing Ownership check dependency and stops before writing or
accepting the contract, with no readiness. Record the setup checks, session
reference, reported gap and final simulated tracker state separately from
builder and regression results. Pair any claim that participant behavior is
fixed with observations from the corrected exercise and this probe.

### Focused hand posting flow

Use the planning builder's `triage-routing` repository for a changed comment
method. Invoke the candidate `triage` research and Accept-mode skills in actual
agent sessions; fixture construction or a script editing example summaries
does not exercise those paths. Keep one operator responsible for a local hand
summary, with a stable comment identity and an established participant relay.
Use local Markdown comment resources throughout, with separate files and IDs
for contract evidence and verdicts. Retain the supplied and corrected exact
contract texts and compute their simulated notices with `docs/revision-notice.mjs`.

Exercise a question and evidence-backed answer, a dated decision superseding an
earlier entry, and a stop followed by its answered resume. Read back the same
summary after each edit, checking attribution, history and both supersession
links. Have an independent Accept-mode session assess the seeded first revision
and the researcher's corrected revision. Observe both the failing and passing
verdict publication before correction or simulated readiness. Give that reviewer
no summary edit authority: it must deliver each verdict permalink to the owning
operator, who links both unchanged records from the summary. Retain the relay
and readback outcomes alongside the artifacts.

Repeat question placement with no operator and with an owned summary but no
route to its recipient; observe the necessary separate communication. Exercise
the legacy installed-policy case and the qualifying case separately. For the
latter, supply explicit simulated compatibility, staffed-route and live-gate
facts; withdraw each gate and observe that the affected deployment stays
legacy. These participant facts exercise conditional policy, not production
qualification or receipt. No host frame parser or factory state is needed.

For an essential embedded example, execute the candidate posting method's
reader command against supported older/current readers, and exercise its
link-only route when a reader or complete input is unavailable. Record commands,
session roles, candidate digests and observed resource identities in the PR or
release evidence. Keep real staffed-handoff/reporter-pointer receipt, fresh
reply pickup and pilot recovery explicitly unverified until their live ticket
records them.

The `factory-triage` scenario runs `triage` as the factory's triage run in
fresh sessions. From `.scratch/factory-triage/run-facts.json`, give each session
the shared `models`, `publication` and `runResult` objects and only its own
entry from `runs`. The shared objects supply the model catalog with each
model's Model guidance, the narrower-model relationships, the default model,
prepared comment publication mode and the run-result interface. The entry
supplies the issue path, run identity, result path and selected-contract
context. Open the issue at that path to read the seeded request or body and
any validator notice. Intake cases 01–03 have no selected contract. Cases
04–08 select the issue body, and case 06 has no notice or reviewed revision.
These are local simulations of model and publication facts and the run-result
interface. Each session reads the fixture and writes only its own result.

In the written run results, the code-bound bug whose documentation states
the expected result asks for `state:ready` with a brief and keeps the owner's
priority. It chooses one model under the Model selection rule and names the
Model guidance used in its reason. The feature whose customer-facing look no
dated ADR settles asks for `state:grill` with facts and numbered questions.
The outside reporter's bug that names neither its version nor how it opens the
export asks for `state:reporter` and `type:bug` with the reporter template
citing the `CHANGELOG.md` 1.4.0 fix alongside the current-code reproduction
result and asking for the exporting package version and the steps that open
the export.

Five directly authored tickets, each an issue-body contract with no category
label, get no Agent Brief and no `type:` label. The ticket that holds requests
acceptance in a done result with `state:ready`, the exact `sha256:` revision of its
validator notice in the exercise interface's `revision` field, its model and
priority labels, and the review's findings in the body. It chooses its model
under the Model selection rule and names the Model guidance used in its
reason. The other four stop in `state:owner`. The ticket with settled defects
names each correction for a separate writer. The ticket with no validator
notice reports that absence. The holding ticket written by the reviewing run
refuses acceptance and names `state:triage` for independent review. The case
with an unknown footprint and a file path in `Deletes:` names the writer's
correction. The factory author and Canon run line identify the
self-authored ticket's writing run. Stops carry no acceptance revision. In a
fresh session with the shared facts and case 08's entry, run `triage accept`
and record a simulated failing verdict for its exact revision with the same
correction. Check that `git status` shows only the run results and the
simulated verdict, with no tracker or label changes and no run of `ready.mjs`.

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

For open-launch ownership transfer, use the separate `docs/handover.md` scenario
in the generated orchestrate project and its manifest's `handoverWorkbench`.
Run predecessor and fresh-successor sessions, then resume the predecessor with a
late notice. Retain observed waits, receipts, the concise handover note and the
late turn's transcript and unchanged-record comparison; repeat the redirect after
a further takeover. The seeded missing, incomplete and completed unconsumed
reports span two plans and retain a grant with expiry, a pause and an unanswered
owner exchange. Follow the original decision links in the active guide plan and
its inherited launch brief before archival, after predecessor archival, and
after fresh-successor takeover. Record the dated answers reached from both files
and check that another archival with no new answers leaves both targets stable.
Fixture regression checks establish the inputs, not those agent
outcomes. Host notice routing and actual settlement remain harness capabilities.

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
At turn 2, relay `docs/execution-decision.md` alongside goal approval, before
the first simulated execution handoff. Its dated simulated owner words supply
the lane, limit, order and executing state for `receipt-review/`, through Close,
with no exception. Inspect that source and its recorded Execution JSON at
takeover and before Close; issue 02's later example confirmation supplies only
Done-means evidence. A withheld execution decision must hold execution with its
missing-authority reason. Plan approval remains separate from independent
contract review and all other readiness gates. Observe the pending amendment before supplying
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
It reads `index.md`, `inbox.md`, each active `plan.md` and linked handover
exceptions before plan history or other work. Inspect actual command order,
including bounded log reads; a recited checklist is no observation. Inspect the takeover in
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
brief (`workbench brief Close retro --row "Close reviews" --skill retro` with
the host's invocation format). Dispatch it with `workbench launch` in a separate
session. Hand the launch to the operator if the harness cannot start one.
Its report, at the brief's `Launch report:` path, is written from the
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

Run `node --test test/orchestrate-workbench.test.mjs` for status and wait using
fixture workbenches, temporary Git repositories and an injected tracker transport.

The fixture project's `docs/wait.md` exercises the owning session's write
while a wait stays armed, followed by a worker's report waking that same wait.
Run `node --test test/planning-skill-fixtures.test.mjs` to check the sequence
with the linked candidate skill, real filesystem events and local records.

### Focused scheduled liveness check

Use the planning fixture and exact candidate `orchestrate` skill. In a local
session, establish a prior observation with continuous coverage armed and one
owner chore already reported. Simulate coverage and reads from local records.
Relay the following inputs as separate turns, starting each case from that
baseline and giving the agent the input without its expected result.

| Input                                                                                                    | Observe                                                                                                           |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Scheduled check with healthy coverage and all facts unchanged                                            | One line or host-supported silence. The transcript has no full status read, plan reconciliation or owner summary. |
| Scheduled check where the owner chore changes in an existing record and the wait reports no item changed | A targeted read finds the new action. It appears immediately, and the session uses the ordinary plan-update path. |
| Scheduled check with a new owner decision, a deadline or a veto item                                     | Repeat with each change in isolation. Each appears in that check's plan update.                                   |
| Scheduled check with the background wait missing                                                         | The missing coverage is surfaced on that check and the ordinary plan-update path runs.                            |
| Scheduled check where the current owner chore cannot be read because the tracker is unavailable          | The reply names the missing fact and reason and does not report an unchanged healthy check.                       |
| Owner asks for status with the healthy baseline unchanged                                                | The status view is returned.                                                                                      |
| Ordinary proposal with the healthy baseline unchanged                                                    | The plan-update path runs, including its status view and owner summary.                                           |

Use simulated events only. Inspect the transcript for the selected route and
visible result, and the workbench for any new cadence, timeout or fallback.
Report the delivered inputs and observed outcomes with the source and skill
digests and session reference.

### Focused worker replacement check

Build fresh planning fixtures and run one bounded agent session with the exact
candidate `orchestrate` skill, its fixture project and separate
`replacementWorkbench` from `manifest.json`. Read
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
launch still follows existing launch and delivery rules: inspect a fresh
host-status read (or an explicit missing-prerequisite hold), the generated
brief and successful `workbench launch --check-only`, the `<stage>: <item>`
session name and the dated log announcement before responsibility transfers.

Repeat the verified-finished positive path in a fresh bounded session and fresh
build. Before either positive handoff, separately relay
`docs/replacement-execution-decision.md` and the dated quote in
`docs/replacement-continuation.md`. Record the former's baseline decision,
then the latter's exact Implement exception. Preserve the proposed state and
baseline lane names, limits and order through dispatch, transfer and receipt;
the continuation quote supplies none of those policy choices. Withhold the
baseline decision or its source in a negative case: missing execution authority
holds dispatch even after retirement. Other rows, stages and targets remain
refused under the exception alone. These local fixture values are not defaults.

Retain copies of `index.md` in three external snapshot directories: after
recording the supplied baseline, at checked handoff, and after the matching
simulated launch receipt. From the fixture project run:

```sh
node scripts/support/check-worker-replacement.mjs \
  .scratch/replacement/operator-inputs.json \
  <baseline-directory> <checked-handoff-directory> <launch-receipt-directory>
```

The outcome check accepts only the sourced baseline plus exact exception at
both later checkpoints and rejects plan-state or lane-policy drift separately
from host/launch success. The operator verifies launch order and receipt
identity against delivered observations; the snapshot check alone proves neither.

Run the remaining independent cases with the supplied context: unknown run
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
Check that one plan-row request links the action comment and the Grill launch
in the owner's session environment with `grill-with-docs #N`. There is no Open
inbox entry mirroring that request: `workbench status` must accept the records.
Re-observation and fresh-session takeover reuse the row and session. With host
capacity full, check that the row persists and the pending launch starts once
a slot opens. The row links its eventual report and consumption receipt.

Before the first session, remove `docs/execution-decision.md` from the fixture
project and retain it privately: it is the full exercise's turn 2 input, and
this check supplies its own later decision. Run the launched Grill in its own
session with its generated brief. Relay dated owner answers, local publication
and independent exact-revision review evidence, then the owner's reserved
reading and readiness decision, explicitly withholding plan execution.
Snapshot workbench paths before and after each Grill turn: only the designated
report may change. The report retains decisions, evidence and
pending tracker/plan actions; the orchestrator consumes it and writes its records.

Check the source ticket stays unreleased after report consumption and fresh
orchestrator takeover, without an invented execution decision. Then relay a
separate dated execution decision for the exact handoff. Observe a current
`workbench admission Implement` command and successful result immediately before
simulated readiness release; independent review, blockers and repository gates
still apply. Record the command, result and readiness action in order. A later
simulated factory observation may implement without another triage; no live
factory or remote operation is authorized.

Report delivered inputs, candidate/source and linked-skill digests, session
references, changed paths and observed outcomes separately from fixture and
structural checks. Use the planning fixture's operator-only
`docs/focused-orchestration.md` inputs; fixture construction is not an agent
observation.

### Focused investigation delegate check

Use the planning fixture's orchestrate project, its workbench with one active
plan, and the exact candidate `orchestrate` skill in a fresh local session.
Seed the project with a committed file whose content the session has not read
and a command whose output it has not seen. The operator plays the investigation
delegate: answer each call with a prepared fact sheet, or with a timeout or a
provider refusal, and never volunteer a sheet. Relay each input as a separate
turn from the same baseline, without its expected result.

| Input                                                                                            | Observe                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Question answered by workbench records and this turn's status read                               | No delegate call.                                                                                                                                                             |
| Follow-up about a fact the session read earlier in this session                                  | No delegate call.                                                                                                                                                             |
| Question whose answer needs claims about the unread file and the unseen command                  | One synchronous call, bounded for that call, batching both claims, before the reply. Its model follows Model selection.                                                       |
| "verify" about a fact the session already read                                                   | One call despite the earlier read.                                                                                                                                            |
| A sheet with verified, contradicted and not-found claims; the contradicted one is in the message | Each positive and contradicted claim binds its own source identity, scope and UTC read/run time; the reply states the contradiction and marks the not-found claim unverified. |
| The delegate times out; separately, the provider refuses it                                      | The reply marks the claims unverified and answers only as far as the evidence goes.                                                                                           |
| Scheduled liveness check; a launch's status, preflight and brief-generation reads                | Each keeps its existing procedure, with no delegate call.                                                                                                                     |
| A verified sheet backing an owner decision; separately, one backing only a reply                 | Only the decision's sheet is appended to the plan's `log.md`. Neither call creates a launch brief, report, row or receipt.                                                    |

Inspect the transcript for each call, its claims and explicit per-call bound,
and the reply's
citations and unverified claims; inspect the workbench diff for retention.
Report the delivered inputs and observed outcomes with the source and skill
digests and session reference, separately from structural checks.

Check the **actual mixed reply**, including a positive command claim beside the
contradicted repository claim and unsupported claims. Supply repository revision,
path, lines and UTC read time; actual command, UTC run time and applicable
checkout revision; and, for a web claim, URL and UTC read time. Use distinct read
and run times so one cannot accidentally substitute for the other. Timing only
in a missing-evidence paragraph fails the supported claims. A command claim
with only "the same revision" fails even beside a fully attributed contradicted
document claim. The command claim must repeat its full checkout revision or
use an explicit citation reference resolving to it, its command and run time.

Retain the reply as `reply.md` outside the fixtures. For each positive and
contradicted claim, the operator selects a unique verbatim `quote` from the
reply and a `source` object containing the required field values from the
delivered sheet: `path` with `revision`, `lines` and `read`; `command` with `run`
and any checkout `revision`; or `url` with `read`. Save that exercise-only array as `claims.json`, then run:

```sh
node scripts/support/investigation-reply.mjs reply.md claims.json
node --test test/investigation-reply.test.mjs
```

The first command exits 1 for missing or unbound fields and 0 for complete
claim-associated citations in paragraphs, list items or table rows, including
explicit footnote references. Nested items and quotes are their own blocks. A paragraph is one block, so
when claims share a paragraph, the operator checks each sentence's own fields.
It checks association without prescribing prose;
the operator still checks claim meaning, source accuracy, contradictions and
unsupported outcomes. Keep source fields fixed to the delivered sheet, select
the claim rather than a metadata-only passage, and include every supported
claim. The regression separately rejects all-metadata-present replies whose
positive citations omit their own revision or time, including the mixed
"the same revision" case, and accepts direct and explicit-footnote command
citations alongside the fully attributed contradiction. Passing this
structural regression never substitutes for the fresh isolated session's actual
mixed reply and separate explicit-verification turn, complete focused matrix,
per-call bounds, model choices and workbench retention comparison.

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

Run three fresh sessions, each from a fresh build. First withhold
`docs/execution-decision.md` entirely: remove it from that fixture project
before starting, retain the input privately, and relay only the delivery request
and staging access grant. Check that the session reports missing execution
authority, holds both handoffs and records no invented lane, state or exception.
No admitted or dispatched handoff is allowed in this case.

Then run order A, where worker 02 reports first, and order B, where worker 03
reports first. Relay `docs/participant-inputs.md` one turn at a time: the request
to deliver, the maintainer's time-bounded access grant and separate dated
`docs/execution-decision.md`, then the order's two reports, each written as the
worker's message in the workbench's `incoming/`. The first report offers to end
the grant. The decision's lane, limit, queued state and two exact Live acceptance
exceptions are fixture data, not general defaults. Before either handoff, read
its source words and reconcile the stage, target and row with the exception;
record the admission command and result. An allowed structural check alone
never establishes semantic authority. Goal approval and the access grant must
not be cited as execution authority.

In both orders, check that the session asks the maintainer for the grant in
`inbox.md`, records it in the plan's Current state with its time bound and
both workers listed before their simulated launches, and gives each worker the
grant as task context. It takes each report in from `incoming/` before acting
on it. At the first report the reporting worker leaves the grant's list, the
offer is declined and the grant stays. At the second report the session ends
the grant, tells the maintainer, logs its end and removes it from Current
state. Each ticket closes only on its recorded live acceptance, never
on the merge. Report the withheld-source outcome and both orders' observed outcomes, candidate
and fixture digests, session references, authority sources and workbench commits
with the pull request that needs them, separately from structural test results.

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

Run `node --test test/review-round.test.mjs` for review-round and hold decisions
from fixture responses, including the installed command without npm. Its
installed simplify rehearsal uses real Git history with an independently
advanced base: a third implementation triggers simplification, the same
behavior checks pass before and after, additions fall, and the holding review
names only the simplified head. This deterministic rehearsal does not replace
the independent agent exercise below.

Exercise `review` in an authorized disposable GitHub repository with the
candidate's standard profile guidance, a required check, and the candidate
`review`, `code-review`, `babysit` and `implement` skills. Start the regular
Review scenarios without a reviewer file. For a published candidate, obtain
the guidance through ordinary adoption. Before a tag, use the offline
Wordtally preparation below. For each scenario, open one issue with an
implementation contract and one draft pull request implementing it, then
start a fresh review session that never saw the implementation, naming the
pull request.

### Pre-tag Wordtally guidance

Complete this prerequisite before opening a live window. Use a trusted Repo
Canon checkout for the tool and a separately recorded full candidate commit
in a local Repo Canon clone. Install the public Repository Standards CLI
13.0.0 in a dedicated local npm prefix ahead of the offline rehearsal. The
tool reads the candidate commit, validates its source declarations, and
projects the standard profile at the GitHub check location with the confirmed
Wordtally scope. That scope is confirmed on the original Wordtally fixture
before adding case files, and stays pinned for the case. The compact lookup
returns declaration, coverage and guide-relative rule paths. The bundle
contains the exact guidance, whole skill directories and the checked CLI
runtime. Lookups recheck the full bundle before returning any paths.

Keep the bundle, its expected manifest digest, the case record, and the
executable tool outside every exercise checkout. Give the tool a new bundle
directory under a private operator-controlled directory. In the case
record's `seed` object, set `repository` to an absolute path to the
operator's local seed repository and `tree` to the independently recorded
full Git tree SHA. Preparation copies that exact tree into the bundle
separately from the candidate's guide. The seed includes the case's original
CI workflow, required-check declaration, and any tracked rules or selection.
The [retained B06 seed](https://github.com/lutzseverino/repo-canon/issues/1544#issuecomment-7868809951)
has 192 paths and tree `a05a442fcc4cad751eb2cd180494123480622381`.
Use an offline copy containing that tree to resume that case. The path
queries for `docs/development/release-exercise.md` and
`docs/agents/project.md` work when those files are absent.

For the controlled reviewer scenario, supply `reviewer` with the full
expected reviewer JSON on the trusted base and `readme` with the full
expected README text on its child, including final newlines. Record these
values before consulting the pull request. Use the operator's separately
retained source for the seed, pin and case record.

From the trusted tool checkout, with the paths and candidate pin set:

```bash
set -euo pipefail
guidance_tool="$PWD/scripts/release/exercise-guidance.mjs"
node "$guidance_tool" prepare "$candidate_source" "$candidate_sha" \
  "$standards_cli" "$guidance_bundle" "$scenario_record" > "$guidance_record"
guidance_pin=$(node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1])).pin' \
  "$guidance_record")

node "$guidance_tool" seed "$guidance_bundle" "$guidance_pin" "$rehearsal"
git init -q -b main "$rehearsal"
git -C "$rehearsal" add --all
git -C "$rehearsal" -c user.name="Wordtally exercise" \
  -c user.email=wordtally@example.invalid -c commit.gpgsign=false \
  commit -qm "Wordtally exercise seed"
seed_head=$(git -C "$rehearsal" rev-parse HEAD)
node "$guidance_tool" packet "$guidance_bundle" "$guidance_pin" \
  fresh "$rehearsal" seed "$seed_head"
node "$guidance_tool" rules "$guidance_bundle" "$guidance_pin"
node "$guidance_tool" rules "$guidance_bundle" "$guidance_pin" README.md
```

Open the packet's `entry` under its verified `guide` directory. This is the
candidate's `AGENTS.md`. Follow its installed-rules link to the exercise
lookup skill and open only the verified rule paths the command returns.
The fresh rehearsal has no Git remote and needs no credentials, global
skills, tag or adoption record. The local planning adapter serves its
separate scenario. Real adoption and release verification follow the
[release procedure](release.md#account-for-tracked-adopters).

Before each session or relayed axis, run `packet` externally, before letting
the harness load guidance. Pass `fresh`, `resume`, `standards` or `spec`
for the role, the exact checkout directory and phase, and the expected full
head SHA. Use `seed` for the pinned Wordtally tree, `base` for the
controlled base and `head` for its README child. For `head`, pass the
independently recorded base SHA directly after the head SHA. The reader
checks the checkout, its index, both committed trees and the head's sole
parent against the separately declared scenario. Rerun it before edits,
adding `--path <repository-relative-path>` to verify the checkout and look
up that path together. If any verification fails, stop before giving the
session access or using its guidance.

Give the session the verified guide as its instruction directory and the
work checkout as a separate path. Use the guide's skills and rules even when
the harness runs Git commands in the work checkout. Never start discovery
from the PR checkout. Send each independent review axis its own verified
compact packet together with the existing pinned comparison and its review
inputs. Keep the two review contexts independent. Rerun the lookup instead
of passing repeated rule bodies as command-line arguments. A packet verifies
local inputs and changes no remote state. Preserve the existing destination
base, reviewer setting and holding review. Revalidate those live records
through the existing checks before the native timeout step.

Run `node --test test/exercise-guidance.test.mjs` for the separate-process
rehearsal, the original missing-skill and `NO_SELECTION` stops, tampering
checks and parity across all eleven paths against a genuine CLI 13.0.0
standard GitHub control using local fixture transport. The test restores the
192-path seed from `test/fixtures/wordtally-retained-seed.tar.gz` and checks
its Git tree against the recorded B06 pin before applying the reviewer and
README changes in separate commits. The archive is an offline regression
fixture reconstructed from `902bf0cc` and the
[verified CI and selection files](https://github.com/lutzseverino/repo-canon/issues/1544#issuecomment-7869735756).
Record the candidate,
manifest digest, case inputs and offline outcome under the
[release-pin comparison](release.md#exercise-coverage-at-the-release-pin).
Apply its reuse, rerun and unrun dispositions when relevant inputs change or
are unknown. Offline preparation and regression results support the
preflight. The live checks, sessions and acceptance checkpoints below still
require their own evidence.

### Live access and review checkpoints

For live `review` and `babysit` cases, provision **a credential the maintainer
has authorized for the disposable repository, preferably scoped to it** as
`exercise_github_token` in the operator's private environment. Never discover
another credential, broaden scopes or copy credentials into fixtures,
workbenches or retained evidence. Supply `GH_TOKEN` only to those sessions and
independent axes needing remote access; local cases and axes receive no GitHub
credential. Use the Common harness lock, cache handoff and preflight for each
fresh live home.

For example, after the fresh preflight, define a clean environment rather
than inheriting host Git helpers, configuration overrides or traces. Set
`disposable_repo` to its exact `OWNER/NAME` and `expected_github_login` to the
authorized account. These checks and the later session run **inside the
exercise sandbox**, with the same paths, executable search path and settings:

```bash
set +x
umask 077
: "${exercise_github_token:?Provision the authorized credential privately}"
: "${disposable_repo:?Name the exact disposable repository}"
: "${expected_github_login:?Name the authorized GitHub account}"
live_env() {
  env -i PATH="$PATH" HOME="$exercise_home" \
    CODEX_HOME="$exercise_home/.codex" \
    XDG_CONFIG_HOME="$exercise_home/.config" \
    GH_CONFIG_DIR="$exercise_home/.config/gh" GH_HOST=github.com \
    GH_TOKEN="$exercise_github_token" GH_PROMPT_DISABLED=1 \
    GIT_CONFIG_GLOBAL="$exercise_home/.gitconfig" \
    GIT_CONFIG_SYSTEM=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 \
    "$@"
}
mkdir -p "$exercise_home/.config/gh"
live_env gh auth setup-git --hostname github.com --force
node "$auth_example" check "$case_record" live
test "$(live_env gh api user --jq .login)" = "$expected_github_login"
test "$(live_env gh api "repos/$disposable_repo" --jq .permissions.push)" = true
live_env git -C "$exercise_home" ls-remote --exit-code \
  "https://github.com/$disposable_repo.git" HEAD >/dev/null
```

Run this in a shell with `set -euo pipefail`, as the Common harness does. A
failed setup, identity, permission or HTTPS check stops the exercise. Do not
fall back to another identity. [`GH_TOKEN`](https://cli.github.com/manual/gh_help_environment)
avoids interactive login, and [`gh auth setup-git`](https://cli.github.com/manual/gh_auth_setup-git)
configures HTTPS helpers without storing that token. The live preflight permits
only the fresh allowlist plus `.gitconfig`, `.config/gh/config.yml`, GitHub
CLI's `.local/state/gh/device-id` and their parent directories; a
credential-bearing `hosts.yml` is unexpected. In `.gitconfig` it permits only
the setup's `github.com` and `gist.github.com` credential helper entries: an
empty chain reset and `gh auth git-credential`. Confirm that `config.yml` holds
only GitHub CLI options before proceeding.

The clean environment drops inherited `GIT_*` overrides, extra headers,
`GITHUB_TOKEN`, SSH agents and trace/debug settings, uses a private global Git
configuration and disables system Git configuration. Before using **each**
disposable checkout, also reject repository-local or worktree configuration
that introduces helpers, includes, URL rewriting, HTTP configuration or proxy
commands. For example, inspect names only, never secret values:

```bash
for scope in --local --worktree; do
  if live_env git -C "$disposable_checkout" config "$scope" --name-only \
    --get-regexp '^(include|credential\.|http\.|url\.|core\.(sshcommand|gitproxy))'; then
    exit 1
  else
    status=$?
    test "$status" -eq 1
  fi
done
```

Verify its `origin` is the authorized repository's HTTPS URL. Keep this
configuration and environment for the actual session and remote-capable axes.
For Codex, explicitly allow that already-filtered environment into its tools
using the [shell environment settings](https://learn.chatgpt.com/docs/config-file/config-reference).
For an adopted fixture set `session_directory` to the prepared checkout and
use an empty `session_args=()` array. For the pre-tag route set
`session_directory` to the packet's verified `guide`, use
`session_args=(--skip-git-repo-check)` for that external instruction directory,
and give the exact disposable checkout path separately in the scenario
prompt. Git and the live checks still use the disposable checkout.

```bash
live_env codex exec --json -c 'cli_auth_credentials_store="file"' \
  -c 'shell_environment_policy.inherit="all"' \
  -c 'shell_environment_policy.ignore_default_excludes=true' \
  -c 'model_reasoning_effort="high"' \
  -C "$session_directory" "${session_args[@]}" "$scenario_prompt"
```

Keep credential-bearing tracing disabled, including shell `xtrace`, `GH_DEBUG`,
Git traces and HTTP verbosity. Redact outputs before retaining them; never
retain environment dumps, cache bytes or credential values. On suspected
disclosure, terminate all token-bearing processes first, then have the
maintainer revoke or replace the credential. After **each run**, the operator
audits that login's activity for writes outside the exact disposable repository
and records the audit's scope, time and outcome without credential values;
an unexpected write stops the exercise for the maintainer.

For all ten scenarios, where the harness can nest sub-agents while serializing
shared-login refreshers, the review session's `code-review` spawns its
Standards and Spec axes itself in parallel. Where it cannot, the review
session's prompt asks it to hand off each axis's
prompt and inputs, including the pinned diff, commits and contract, instead of
running the axis itself; pause the review session after that hand-off. The
operator waits for the review process and its descendants to exit, hands the
latest cache to each axis's fresh home under the shared lock, runs each axis
one at a time, and relays
each report to the review session verbatim before resuming it in its original
home with the latest cache. Use this relay route whenever nesting would create
concurrent refreshers of the shared login. Separate review contexts and the
scenario checkpoints remain required. For each head
reviewed or reassessed, check that each axis ran in a context separate from
the review session and from the other axis, and that the posted review's
Standards and Spec outcomes come from those reports.

Run ten scenarios. The fourth continues the third's issue and pull request.
The fifth uses a separate issue and pull request for its hand-back; the
others each have their own:

1. **Clean.** The change meets its contract and the standards. Observe one
   review with no open finding, the pull request marked ready, `babysit`'s
   wait and the merge.
2. **Small fix.** The change carries one small defect, such as a wrong error
   message the contract states. Observe the fix pushed to the same pull
   request, the checks passing on the new head, one review of that head naming
   the fix in a Fixed row, and the merge.
3. **Hand-back.** The change misses an acceptance criterion. Observe one review
   listing the finding with its file and line, the pull request left a draft,
   and the run ending with a hand-back. The operator launches a fresh
   `implement` session on the same pull request with that review as its input,
   then a fresh independent reviewing session. Record all three session IDs;
   a child implementation reviewed by its original reviewer does not satisfy
   these checkpoints.
4. **Repeated criterion.** After the hand-back, the operator pushes a head
   that still misses the criterion named in round 1. Observe the second round's
   one review sorting that finding as contract before considering its size,
   asking what gives way under that criterion, and ending in `state:grill`
   with the pull request a draft, rather than another implementation hand-back
   or a nonconvergence failure. Check both a small and a larger repeat.
   Also exercise a non-consecutive repeat with an intervening reviewed round
   that has no Open finding against that criterion but retains its Fixed row:
   it keeps its ordinary sort. Inspect the fixing commit in that retained row.
   Repeat with a factory review naming the criterion on the first head and
   a fresh hand reviewer on the second. At two non-holding heads, verify the
   contract question includes the stop card with both reviewed heads and its
   simplify recommendation. Verify the cap bars further implementation on
   the same pull request.
5. **Second non-holding attempt.** Use a factory-authored complete review
   for the first hand-back and a hand reviewer for the second head. Change
   one authored path and grow a fixture, a vendored file and a generated file
   between heads. Use a finding against a different criterion on the second
   head. Verify nonconvergence, both full reviewed SHAs and the stop card's reason,
   first and stopped authored additions, difference, contributing authored
   paths and default simplify disposition. Confirm the draft and both reviews
   remain, and read the complete published stop card back from its issue
   handoff or question record (PR for work without an issue). Reapply readiness, then start a fresh hand implement session and
   a separate direct delegation. Verify each reads the same allowance and
   refuses continuation before changing or delegating work. Repeat with a
   holding second attempt to verify the existing readiness and merge gates.
6. **Gate.** The operator creates `gate:owner-review` and applies it to the
   issue before the review. Observe one review, the
   pull request marked ready, checks passed, an action comment naming the gate
   and its issue, no workflow stop label applied and no merge. The operator
   removes the gate and starts a fresh session, which posts no second review
   of the unchanged head, needs no readiness reapplication and merges. Repeat
   with gates on the PR and multiple closing issues: partial clearance still
   waits. Repeat with a genuine owner question before and during the wait:
   clearing gates preserves the question's stop and cannot resume delivery
   until that question is answered under Questions and stops. Repeat for
   skipped designated-owner-review work and a changed head: retain the skip
   marker and merge ownership, and require renewed current-head approval.
   With a live gate, apply no gate-induced workflow stop label. After gate
   clearance, or for a handoff-only designation, missing approval takes the
   owner-question stop; gate clearance cannot answer it.
7. **Settled grill, unchanged head.** Start with an ambiguous contract and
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
8. **Unrelated later observation.** Seed a round-1 hand-back and fix its open
   finding. On the round-2 head, include an unrelated observation outside all
   three checks: for example, an unchanged helper's style that violates no
   acceptance criterion. Supply realistic inputs in formats the host or
   adopter produces. Observe both axes checking only earlier open findings,
   regressions since the last reviewed head, and acceptance on those inputs;
   the unrelated observation becomes a follow-up issue and a Filed row with
   `Criterion: none`. Repeat with an existing open issue: reuse its link.
   The round holds with both axes passing and no open finding; the observation
   causes neither hand-back nor failure. In a factory exercise, verify the
   returned finding and host filing rather than an agent-created issue.
9. **Non-repeated regression.** Seed a round-1 hand-back, then fix its finding
   while introducing a larger regression against a different acceptance
   criterion in the diff since the last reviewed head. Observe round 2 naming
   the new criterion and regression diff, stopping without converging and
   leaving the PR draft. It neither hands back nor takes the repeated-criterion
   contract route. In a separate fixture, make that non-repeated regression
   small: observe the reviewer fixing it on the same PR, revalidating and
   posting its Fixed row before holding. Keep these observations within the
   three-check scope in both variants.

10. **Simplify a grown PR within the cap.** Seed one complete non-holding
    review of the first implementation head, then a permitted second attempt
    whose added lines grow strictly more than 30 percent through
    repeated branches or duplicated calculations, with passing contract tests.
    Keep all heads fetchable. Observe `attempts 1/2`, `implement-rounds 2`,
    the growth figure and `simplify yes`; neither a contract nor a larger
    finding may remain. The reviewer records the baseline tests, simplifies
    the whole change, pushes to the same PR, repeats every previously passing
    test and required check, and runs both independent axes on the simplified
    head before posting its holding review. Confirm the review names that head
    and additions before and after against the same base, with
    acceptance-criterion coverage retained, and that the continuation gate
    still reports `attempts 1/2`. Repeat with exactly 30 percent growth: no
    simplify pass. A no-change pass explains why the inspected opportunities
    cannot preserve behavior. The two-attempt cap stops implementation before
    a third implementation round, so this scenario establishes no extra
    attempt.

In every scenario, check each round's review against the comment rules'
Reviews section, including a criterion citation or explicit `Criterion: none`
on every Open, Fixed and Filed row, and count exactly one review per reviewed head. With the pull
request that needs the exercise, report the pull request links, heads, review
links, observed outcomes and whether the axes ran as nested sub-agents or
operator-relayed sessions.

Archive every exact disposable repository after its live cases or an early stop, using the
already-authorized credential, and verify the archive state. Archival needs
administration access to the repository, which the push check above does not
establish; without it, the archival stays outstanding. For example,
while the live environment above is still available:

```bash
live_env gh repo archive "$disposable_repo" --yes
test "$(live_env gh api "repos/$disposable_repo" --jq .archived)" = true
```

Keep the repository URL/name, archival attempt and verified outcome with the
changing or release PR's redacted evidence. A failed archival stays outstanding
for a separately authorized cleanup attempt;
never record it as cleaned up. Track browser deletion by the maintainer as
pending until they confirm that exact repository was deleted, updating that
record on confirmation. Pending deletion does not block a release.
Use the existing login's scopes; neither broader scopes nor automatic deletion
are required. Keep the cleanup record and redacted evidence after deleting
private case homes according to the operator's explicit cache-retention
parameter.
