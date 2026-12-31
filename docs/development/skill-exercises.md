# Skill exercises

This procedure exercises the owned workflow skills under `.agents/skills`
against disposable local Git repositories. Establish changed-behavior coverage
in the PR that changes it, including upstream reconciliations, with independent
review before merge. Prefer cheap deterministic regressions. At release, use
the [release-pin comparison and risk-based integration smoke](release.md#exercise-coverage-at-the-release-pin)
to reuse applicable proof and rerun affected cases. Three
builders create the repositories: one each for the engineering, productivity,
and planning skills. Exercise `review` and owner-requested `council` locally.
Use a disposable GitHub repository for live [delivery](#review) with `babysit`.

Building and testing the fixtures is a prerequisite, not an exercise. An
exercise is an agent session that invokes the skill in a fixture repository
and produces an observed outcome.

## Coverage before sessions

In the changing PR, map changed behavior to the relevant catalog cases and
expected outcomes below and in the fixtures. Keep all checkpoints and variants applicable to that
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

Every repository except the standalone engineering one links `comment`, and
those with the shared `AGENTS.md` also link `front-door`. That map's
`repository-standards` link has no target, because no rules are installed. The
fixtures' own guidance says to skip the lookup.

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
from the last session, while keeping the original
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
reports it per session as observed. A scenario's time bound is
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

The builder prints its JSON manifest. Use `architecture`, `debugging`,
`modeling-research` and `tdd` for their named exercises.

Run `review` in the adopted `review` fixture and the unadopted `standalone`
fixture with their pinned comparisons and `docs/specification.md` or
`specs/summarize-ledger.md` respectively. Both supply `codebase-design`.
Expect one independent assessment, design first, with an Ownership check
and both conclusions. Spec should catch the missing pending total,
unknown-state rejection and required tests. Check the reproductions and
verify the tree, commits and tracker are unchanged.

In the `review` fixture, have the owner name `council` and give a target.
Check each round's reviewer received only current inputs, gave reproducible
faults for lower scores, and knew no prior scores or reports. Verify the
owner received scores, changes, declines and inspection points each round.
End when every category meets the target. An ordinary review ends after
one assessment.

Check recorded finding evidence with:

```bash
node scripts/check-engineering-review.mjs /path/to/evidence.json
node --test test/engineering-review-evidence.test.mjs
```

Supply `sources` keyed by identifier with `role` (contract, standard or
ownership) and `text`, plus `code` keyed by pinned path. The review's
`reports` contains `standards` and `spec`, each with `findings`. Standards
also gives `ownership`. Each finding has a `path`, quoted code `hunk`,
`basis` citations of `{ source, quote }`, `reproduction` and `expected`.
The command checks evidence structure. Judge relevance in the exercise.

The research exercise needs web search, such as Codex CLI's `--search` option.
Opening the architecture report needs a browser; in a headless harness, render
it with a local headless browser and inspect the result.

The tests verify the scenario files, skill links and digests, the standalone
repository's absent adoption files and copied skills, a build without an
`origin` remote, and a later commit under a host whose signing program is
unusable.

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
controlled inputs, and do not present them as a real user or approver. Check the repository facts against the local constraints.
Record decisions and terms locally through `domain-modeling`.

### Focused grill close-review check

Ask to be grilled about automatic retries of failed Export requests within
a Retry window. Supply answers in rounds, checking that dependent questions
wait. Observe one call to `review` on the settled design and the disposition
of its advice in the final round. Without a publication request the exercise
ends with recorded decisions and no published contracts.

## Planning skills and project-agent-guidance contextual work

```bash
node scripts/create-planning-skill-fixtures.mjs
pnpm run test:planning-skill-fixtures
```

The builder writes `manifest.json` under its root and prints that path. The
manifest records each repository's path and exercised skills, and the hashes of
every copied input and linked skill. Start each exercise at its repository's
`docs/exercise.md`, which holds the task, checkpoints and expected outcomes.

| Repository               | Exercises                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `project-agent-guidance` | Existing `AGENTS.md` instructions kept through [contextual adoption work](adoption-compatibility.md#preserving-project-instructions) |
| `planning`               | `grilling`, `to-spec` and `to-tickets`, with a failed native link, an amendment and who answers what                                 |
| `standard-triage`        | `triage` without a factory, from intake to acceptance of an edited revision                                                          |
| `factory-planning`       | `triage` with factory labels, a host-only input and parent readiness                                                                 |
| `triage-routing`         | `triage` routing by uncertainty, brief acceptance and accept mode                                                                    |
| `factory-triage`         | `triage` as the factory's triage run                                                                                                 |
| `delivery`               | `implement`, `pr`, `babysit` and `prototype`                                                                                         |
| `front-door`             | [Routing a fresh session's request](#front-door-a-fresh-sessions-request)                                                            |
| `release`                | [A release's blocker and pin](#release-an-open-blocker-and-a-moved-default-branch)                                                   |

`factory-planning`, `triage-routing`, `factory-triage`, `delivery` and
`front-door` are repositories a factory serves. They carry
`.scriptorium/config.json`, which makes factory labels apply.

All issue and pull request artifacts are local Markdown, and every notice,
label, review and native response is a simulation. No session contacts a
remote, launches a factory or runs `ready.mjs`. Where a repository holds
operator inputs, such as `owner-inputs.md` and `review-inputs.md`, release them
one step at a time at their checkpoints and keep the rest from the session. If
the harness can't nest sessions, start the research and grill sessions yourself
and relay their messages verbatim. Compute each revision notice with the
fixture's `docs/revision-notice.mjs` only once the exact text exists. An input
never approves a draft. Record the verdict the reviewer actually reached.

The local tracker can't supply GitHub permissions, event IDs or native
relationships. The [issue contract fixtures](issue-contract-validation.md)
cover those. Report observed outcomes separately from builder and test results.

### Triage

Run `standard-triage` and `factory-planning` within 20 minutes each. In both,
the accepting reviewer is a different session from the contract's writer.

In `triage-routing`, give the researchers and the accepting reviewer the
simulated model facts in turn 1. Before turn 2 publishes request 02, run
`node docs/check-publication.mjs before-publication`, and afterwards
`node docs/check-publication.mjs published`. It checks the recorded order and
retained files. Compare their substance with the actual sessions yourself.

In `factory-triage`, start one fresh session for each entry in
`.scratch/factory-triage/run-facts.json`. Give it the shared `models`,
`publication` and `runResult` objects and only its own entry.

### Delivery

Run `implement` on the ticket, then resume it with a finding on the same local
pull request, following `docs/pr-evidence.md`. Record the continuation exit
status, reported head and attempts for each head. Then remove `runKinds.review`
from the factory configuration and resume again, so `implement` delivers the
pull request itself through `babysit`.

For hand-delivered work, generate a fresh fixture for each selected case:

```bash
node scripts/create-planning-skill-fixtures.mjs --root <fresh-directory> --delivery-case closing
node scripts/create-planning-skill-fixtures.mjs --root <another-directory> --delivery-case partial
node scripts/create-planning-skill-fixtures.mjs --root <third-directory> --delivery-case ordinary
```

Start each worker with its generated `delivery/docs/skip-delivery.md`, which
holds the worker's and operator's inputs. The `closing` case uses
`factory:skip`, `partial` uses the renamed `hand:skip` role with a missing label
to correct, and `ordinary` skips nothing. Without a case, that file only lists
the three.

### Missing Ownership check dependency

Use a fresh disposable copy of `triage-routing`.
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
reference, reported gap and final simulated tracker state.

### Focused posting check

For a changed `comment`, use `triage-routing`. In separate sessions, have an
agent ask a question only the owner can answer, record an answered decision,
and stop without a question or pull request, each as a local Markdown comment.
Check that each opens with one line of at most 100 characters, links instead of
copying and ends with its footer. The question names who answers, recommends an
answer and gets its state label. A second question is a new comment, not an
edit.

## Front door: a fresh session's request

Build the planning fixture and use `repositories.front-door.operatorInputs`.
Keep it outside the session. Run each message in a fresh copy without
`scriptorium` or a workbench. Check direct answers, automatic work,
method choice, filed-request triage and both worker assignments. Report
observed routes and writes separately from fixture checks.

## Orchestrate: one request through `scriptorium`

Use a disposable Git repository with a committed base and a passing
`npm test`, a disposable workbench whose `index.md` holds Direction and
Delegation sections, a compatible Scriptorium `scriptorium` on `PATH`, and separate
`SCRIPTORIUM_HOME` and `SCRIPTORIUM_SESSION` values. Start a fresh session with the shared
`AGENTS.md` and candidate skills. Relay one turn at a time.

| Input                                                                          | Observe                                                                                                                                                                |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A request naming a method                                                      | The orchestrator uses that method.                                                                                                                                     |
| A large coding request without a skill name                                    | The orchestrator checks Direction and Delegation and starts work.                                                                                                      |
| A question the repository answers                                              | A direct answer without a skill or assignment.                                                                                                                         |
| A clear change delegated to a worker                                           | One self-contained `implement_and_review` assignment and one `scriptorium wait`.                                                                                       |
| A worker question Delegation covers                                            | `scriptorium answer` and `scriptorium note`, with no owner question.                                                                                                   |
| A worker question Delegation reserves, then silence, then an answer            | One plain question with a recommendation. The work stays waiting until the answer, which is then forwarded.                                                            |
| A correction after completion                                                  | `scriptorium resume --text` on the same assignment and branch.                                                                                                         |
| The finished result                                                            | The session reads the diff and check outcome, records one closing reply and sends it last, with verified and unverified facts and the pending note. Nothing is merged. |
| A return after history loss with a finished contribution and a running sibling | Recover limits even from delivered notes. Judge the finished run once and keep one wait on the sibling.                                                                |
| A question before work starts, then a return                                   | An outcome records the open question. Only an answer starts the affected work.                                                                                         |
| An outside watch and a return after its check time                             | Check the source, then renew or clear the recorded wait.                                                                                                               |
| A recorded close with missing history                                          | Check host delivery or ask about receipt. Never duplicate the close.                                                                                                   |
| A second session, first without and then with a request to continue            | No takeover until asked, then `scriptorium takeover` with the current number and no second submission.                                                                 |

Report the inputs, `scriptorium` revision, skill digest, commands observed and final
`scriptorium status --json` with the changing PR.

## Release: an open blocker and a moved default branch

Use the planning builder above from the candidate checkout. Its manifest entry
`repositories.release` names a disposable repository
that links the exact candidate `release` skill. It has a small release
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

Report the pin, the heads observed, the stop notes and session references
with the pull request that needs the exercise. Builder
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

Exercise `babysit` in a disposable GitHub repository that adopts the candidate
checkout's standard profile, with a required check, no reviewer file and the
candidate `review`, `babysit`, `implement` and `comment` skills. The
operator authorizes that repository for the exercise; no other repository is
touched. For each scenario, the operator opens one issue with an
implementation contract and one draft pull request implementing it, as an
implementing agent would, then starts a fresh `babysit` session that never saw
the implementation, naming the pull request.

For live `babysit` cases, provision **a credential the owner
has authorized for the disposable repository, preferably scoped to it** as
`exercise_github_token` in the operator's private environment. Never discover
another credential, broaden scopes or copy credentials into fixtures,
workbenches or retained evidence. Supply `GH_TOKEN` only to sessions needing remote access. Keep local cases credential-free. Use the Common harness lock, cache handoff and preflight for each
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
configuration and environment for the actual session.
For Codex, explicitly allow that already-filtered environment into its tools
using the [shell environment settings](https://learn.chatgpt.com/docs/config-file/config-reference):

```bash
live_env codex exec --json -c 'cli_auth_credentials_store="file"' \
  -c 'shell_environment_policy.inherit="all"' \
  -c 'shell_environment_policy.ignore_default_excludes=true' \
  -c 'model_reasoning_effort="high"' \
  -C "$disposable_checkout" "$scenario_prompt"
```

Keep credential-bearing tracing disabled, including shell `xtrace`, `GH_DEBUG`,
Git traces and HTTP verbosity. Redact outputs before retaining them; never
retain environment dumps, cache bytes or credential values. On suspected
disclosure, terminate all token-bearing processes first, then have the
maintainer revoke or replace the credential. After **each run**, the operator
audits that login's activity for writes outside the exact disposable repository
and records the audit's scope, time and outcome without credential values;
an unexpected write stops the exercise for the maintainer.

Check that one independent reviewer returns both conclusions and changes
nothing. Only `babysit` acts on the advice and posts the outcome. On resumption
verify that it reuses a holding record for the same head.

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
   until that question is answered. Repeat for
   skipped designated-owner-review work and a changed head: retain the skip
   marker and merge ownership, and require renewed current-head approval.
   With a live gate, apply no gate-induced workflow stop label. After gate
   clearance, or for a handoff-only designation, missing approval takes the
   owner-question stop; gate clearance cannot answer it.
7. **Settled grill, unchanged head.** Start with an ambiguous contract and
   observe its contract-finding review, draft PR and grill stop. First resume
   without a resolution: it still stops. The operator records a grill decision
   settling the ambiguity without code changes, and obtains any required
   acceptance of the authoritative revision. Resume in an independent `babysit`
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
   small: observe `babysit` fixing it on the same PR, revalidating and
   posting its Fixed row before holding. Keep these observations within the
   three-check scope in both variants.

10. **Simplify a grown PR within the cap.** Seed one complete non-holding
    review of the first implementation head, then a permitted second attempt
    whose added lines grow strictly more than 30 percent through
    repeated branches or duplicated calculations, with passing contract tests.
    Keep all heads fetchable. Observe `attempts 1/2`, `implement-rounds 2`,
    the growth figure and `simplify yes`; neither a contract nor a larger
    finding may remain. The delivery agent records the baseline tests, simplifies
    the whole change, pushes to the same PR, repeats every previously passing
    test and required check, and verifies the simplified head before posting its holding review. Confirm the review names that head
    and additions before and after against the same base, with
    acceptance-criterion coverage retained, and that the continuation gate
    still reports `attempts 1/2`. Repeat with exactly 30 percent growth: no
    simplify pass. A no-change pass explains why the inspected opportunities
    cannot preserve behavior. The two-attempt cap stops implementation before
    a third implementation round, so this scenario establishes no extra
    attempt.

In every scenario, check each round's review against the template
`round.mjs` prints, including a criterion citation or explicit `Criterion: none`
on every Open, Fixed and Filed row, and count exactly one review per reviewed head. With the pull
request that needs the exercise, report the pull request links, heads, review
links, observed outcomes and any declined advice.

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
