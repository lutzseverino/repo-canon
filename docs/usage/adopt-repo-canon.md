# Adopt Repo Canon with Repo Standards 13

Use Repo Standards 13 if a factory serves your repository or your checks
run outside GitHub Actions. Otherwise follow the
[installation in the README](../../README.md#installation).

Before adopting in a remote project, [declare the required checks](../../guidance/github-repository-configuration.md#required-checks)
on the default branch. Run this command from a clean checkout.

```sh
npx @lutzseverino/repo-standards@13.0.0 adopt https://github.com/lutzseverino/repo-canon
```

For updates omit the repository URL. The
[CLI guide](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/guides/adopt.md)
covers the prompts at a terminal and through an agent.

## Choose a profile

Repo Canon supplies three profiles:

- `standard`: project files and setup for repositories without a factory.
- `factory`: the standard profile plus factory labels, setup checks,
  configuration in `.scriptorium/config.json` and a toolchain image defined
  in `.scriptorium/Dockerfile`. At the `github` location it also installs a
  pull request workflow to build the image.
- `workbench`: only the workflow skills, with the files their scripts import
  and their license notices, for the owner's optional workbench. It installs no rules, CI workflows, labels,
  branch requirements or remote setup; see
  [Ask for work](#ask-for-work).

Every update offers the profiles again, so a repository switches profile by
answering differently when a factory starts or stops serving it.

## Choose a check location

The standard and factory profiles offer three check locations, the places
where the repository's required checks run. `adopt` asks for one through its
`checks` question, or takes `--checks github`, `--checks runner` or
`--checks self-reported`; the hosting platform is chosen separately. The
workbench profile offers `github` alone and installs no workflow anyway.

- `github`: GitHub's hosted Actions runners. Repo Canon installs its
  issue-contract, PR metadata and standards-update workflows, and in the
  factory profile the sandbox-image workflow. Every installed job runs on
  `ubuntu-latest`; on a private repository the jobs consume the account's
  hosted Actions minutes.
- `runner`: a machine the repository names, posting each required result as a
  commit status, independent of the Actions scheduler.
- `self-reported`: the authoring agent's own sandbox runs the checks, the pull
  request identifies them as self-reported, and the separate review run repeats
  them before merging.

Every location runs the same one required check command, which your
development guide names. Your repository owns that command; Repo Canon names
none for you and adds no second command setting.

At `runner` and `self-reported`, Repo Canon installs none of its workflow
files. At `runner`, the neutral issue-contract entry point can post contract
results under the runner's token; see
[off-Actions validation](../development/issue-contract-validation.md#shared-validator-and-platform-access).
Before using runner results, declare the dedicated runner's account in the
[repository selection](#declare-trusted-accounts). For a factory-served
repository at `runner`, set Scriptorium's `contractResult.author` to the same
REST login.

At `self-reported`, nobody posts contract results and the owner applies
readiness; the readiness command reports a missing validator notice. The
neutral entry point posts `PR metadata` and check-command statuses off
Actions, as its
[entry-point reference](../development/pr-metadata-validation.md#entry-points-outside-actions)
says. Each location's required declaration in `.github/required-checks.json`
names its results, and tells wait and merge the location:

- `runner`: `PR metadata` and `Runner checks`, both posted by the runner.
  Merge counts only commit statuses that the account
  `accounts.runner` names created.
- `self-reported`: `PR metadata`, posted by the worker and the review run, and
  `Review rerun`, posted only by the separate review run.

A declaration may not name both `Runner checks` and `Review rerun`. The
[first-adoption owner handoff](../../guidance/github-repository-configuration.md#adoption-delivery)
applies only at `github`. At `runner` and `self-reported`, merge needs no PR
metadata workflow. The [standards update command](#automated-updates) keeps the
repository current. The runner or maintainer schedules it. Event delivery
off Actions remains separate
[check-execution work](https://github.com/lutzseverino/repo-canon/issues/1225).
Nothing bypasses the required-check, freshness or review gates.

A fresh adoption asks for the location. An adoption recorded before Repo Canon
offered locations carries no choice and continues at `github`; its next
completed run records `github` explicitly. For a CLI 10 adoption, first update
with CLI 11 to a Repo Canon release it supports to carry the adoption record
into the current format. Later updates, including headless
automated updates, keep the recorded location. To change it, run `adopt` with
`--checks <location>` or answer `checks` differently: the update reports the
changed location and removes or adds Repo Canon's workflow files under ordinary
ownership, leaving repository-owned workflows and other files in place.

### Migrate from the runner variable

The check location replaces the `REPO_CANON_RUNS_ON` repository variable,
which is retired: installed jobs no longer read it, and adoption never reads,
creates, changes or deletes it. A repository whose variable selected
self-hosted runner labels runs its installed jobs on GitHub-hosted runners
after updating at `github`, which on a private repository consumes the
account's hosted Actions minutes. A repository that cannot use hosted Actions
selects `runner` or `self-reported` instead, subject to the separate execution
support above. Workflows of your own that read the variable keep their
behavior.

### Declare trusted accounts

Adopt or update with **Repository Standards CLI 13.0.0 or newer**. It supports
platform account declarations. Repeat `--account role=login` for the roles your
repository uses. For example, from a clean checkout of a factory-served
destination at `runner`:

```sh
repo-standards adopt --account 'factory=factory[bot]' --account 'runner=runner[bot]'
```

[Repository Standards 13.0.0](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/adoption-run.md#record-platform-accounts)
stores one login per role in `.repo-standards/selection.yaml`. Use the platform
REST login, including `[bot]` for an App. Review and merge the adoption before
using the accounts. Canon compares login spelling without regard to case.

- `accounts.factory` names the factory account that can grant readiness with
  [Canon writer provenance](../development/issue-contract-v5.md#canon-writer-run-line)
  or an authenticated Canon attestation. When this declaration is absent or
  invalid, factory self-acceptance is unavailable.
- `accounts.runner` supplies the result author at `runner`. Readiness, cutoff
  inspection, wait and merge require this declaration on the destination
  default branch. At `github`, the result account is `github-actions[bot]`.
  At `self-reported`, readiness stays with the owner.

When updating a repository that used `REPO_CANON_RUNNER_ACCOUNT`, confirm the
dedicated runner's REST login and declare it explicitly with `--account`.
Choose the factory login explicitly as well. Adoption provisions no accounts or
credentials and does not migrate or delete the variable. Use the
[grant drain](#drain-grants-after-evaluation) to record
readiness that needs a fresh grant and legacy factory-opened issues that require
person review at later revisions.

## Coordinate the factory host

The `factory` profile installs a configuration with a `carried` role and
consumes v5 issue-contract verdicts. Before merging a first adoption or an
update, coordinate with the serving host operator and move to
[Scriptorium 5 or a compatible later release](https://github.com/lutzseverino/scriptorium/releases).
That release reads Canon's grant verdict and emits Canon run lines for factory
writer provenance, which trusted account declarations require.
After merging, verify configuration acceptance, v5 verdict reads, resumed
pickups, and the effective `state:carried` role. The `standard` and `workbench`
profiles need no host migration. Follow the
[standalone skill installation steps](install-skills.md#what-a-skill-needs-on-its-own)
where they apply.

Follow the [migration from `.factory/` to `.scriptorium/`](../../guidance/factory-sandbox-image.md)
during the update. Check for legacy hold labels before merging because
delivery reads only the new configuration on the trusted base.

### Adopt the label-role bridge before switching

R1 is the published standards bridge carrying Canon label-role policy and
both existing delivery readers. Adopt and merge R1 through the ordinary
review route. On the destination's pinned default-branch revision, verify
that `.repo-standards/selection.yaml` pins that release. Check any
`.github/factory-label-roles.json` at the same revision and reconcile
effective names, disabled roles and live labels with the serving factory.
Standard mappings need no override file. A release tag, candidate update or
earlier adoption alone supplies no evidence that the policy is active.
[Canon label roles](../../guidance/factory-workflow.md#canon-label-roles)

R2 later ships the switched commands. If an updater retargets an unmerged
bridge PR to R2, recover with `adopt --standards-version <R1>`, deliver the
bridge adoption and then update to R2. A later published bridge with the
policy and both old readers also qualifies. Verify normal delivery and this
skipped-R1 recovery separately from acquiring the previous release.

### Consolidated factory comments

Keep the factory's separate result and action comments until
[Scriptorium's live acceptance](https://github.com/lutzseverino/scriptorium/issues/332)
of its consolidated run comment passes. Custom templates and comment readers
then need checking against the
[host's migration notes](https://github.com/lutzseverino/scriptorium/issues/331).

## Prepare caller compatibility

Read the target release's notes before updating. If your repository's own tests
or scripts execute, import, or fake an installed runtime, identify the affected
callers and the calling contracts the notes describe. Check those callers
against the newly installed files and run your repository's own applicable
tests before committing the update; the adoption checks do not establish that
your callers still work. Check meaningful outcomes, such as rejection of
invalid input, as well as exit status.

Start adoption from a clean committed tree through the public CLI. A disposable
checkout of the current base can help explore compatibility against the target
release without disturbing other work. For an active run, follow the
[pinned-runtime completion and recovery rules](../../CONTRIBUTING.md#adoption-pull-requests).
Do not hand edit installed source to make a caller pass.

When repository-owned compatibility fixes are needed, land them in separate
prerequisite pull requests before the adoption pull request. Link their issues
under the [partial-work `Part of` convention](../../CONTRIBUTING.md#pull-requests).
Keep the existing default branch runnable while those fixes land. Supporting and checking both
the old and target runtimes can help when a prerequisite must work before and
after the update; it is a technique to use where needed, not a requirement for
every adoption.

After the prerequisites land, repeat any exploratory adoption that needs it
from a clean committed tree on the updated base, using the public CLI. Follow
the [adoption pull request rules](../../CONTRIBUTING.md#adoption-pull-requests)
for the pre-commit ready-to-commit verdict and delivery of one completed run.
Keep repository-owned compatibility fixes in their prerequisite pull requests.
This preparation adds no CLI gate or universal test command.

## Check contract source changes

Before adopting content selection, inventory every open issue, including held,
skipped and unready work. Category labels no longer choose a contract or make
it invalid. Prepared mode prefers a structurally recognized direct
specification/ticket body, including a malformed one; otherwise it selects the
newest Agent Brief by any author, otherwise the body. Body-mode cutoff history
still protects unchanged legacy sources and migration/retirement holds.

Use the proposed Repo Canon source checkout's
[inventory command](../development/issue-contract-validation.md#source-change-inventory),
with your repository explicit and an immutable checkout of your old installed
validator. The command is a source maintenance tool, not an installed adopter
script. Capture complete issue/discussion/edit histories and compare both
production selectors on the same facts; an approximate sample cannot establish
that no sources switch. Repeat capture/comparison before publication and retain
the report with the adoption pull request. Failed or incomplete reads require
recovery before claiming a complete inventory.

Record every changed source, kind or revision. A changed selected source or
selected-source edit inherits no approval: wait for its new validator notice
and obtain fresh review through the normal readiness route. The inventory tool
writes no labels and grants no readiness. Genuinely unchanged sources keep
byte-identical hashes and existing approval; category-label discrepancies need
no repair for a valid notice. An ended approval never revives through source
restoration. This check does not activate body mode or change the v5 grant,
stop-model or account-storage migration order.

## Language statistics

The standard and factory profiles include the contextual `git-attributes`
declaration. On adoption
or update, it adds `linguist-vendored` entries to the root `.gitattributes` for
Repo Canon's installed code that GitHub would otherwise count as yours. It
preserves your existing lines and limits entries to installed files or
individual installed skill directories. Later updates remove obsolete Repo
Canon entries when the selected declarations stop installing those paths.
Repository Standards handles its own `.repo-standards/` state separately.

Repo Canon's own repository needs no entries for its own code. When nothing
needs an entry, adoption creates no `.gitattributes`. GitHub reads committed
attributes, so the language bar changes after the adoption reaches the default
branch.

## Stacks

Use [Recommended stacks](stacks.md) to review the proposed scope for
each Project. Check what the Project does before accepting a match.
For example, a Site built with Vite stays outside all three stacks until
migrated. Node discovery excludes web Projects, but a package with non-web
consumers can still qualify for Node.

## Remote setup

Remote setup is the part of adoption that acts on the GitHub repository.
Repo Canon has three remote setup fixes:

- The label fix sets up state, category and priority labels. The factory
  profile adds gate and factory labels. A former label with one successor,
  such as `ready-for-agent` becoming `state:ready`, is renamed in place so
  issues keep it. The account needs write, maintain or admin access.
- Pull request integration requires the `PR metadata` check and sets
  squash-only merging. Its account needs admin access.
- Open issue contract evaluation requests one evaluation for each open issue
  at `github`. Its account needs write, maintain, or admin access.

Fixes that use GitHub also need Git 2.18.0 or newer, GitHub CLI 2.57.0 or newer signed in to
`github.com` with `gh auth login`, and repository-local `github.com` remotes
that all name the same repository. Before writing anything, `adopt` probes
each fix read-only and reports it not ready, with the reason, when one of these
is missing.

Resolve the reason and run `adopt` again, or defer the fix so adoption
completes locally without it; `status` and the adoption record list what was
deferred. Every later `adopt`, whether it updates or applies the adopted
version and profile again, probes again and applies a deferred fix once its
probe is ready. Once the reason is resolved, run `adopt` in the adopted
repository without the URL:

```sh
npx @lutzseverino/repo-standards adopt
```

Before changing a setting that already has a value, the labels and PR fixes ask for
confirmation, naming the current and proposed values. Settings still at
GitHub's stock values for a new repository need no confirmation: a label named
`wontfix` that still has GitHub's default color and description, a label still
at the values Repo Canon or the factory created it with, and merge settings
that are all at GitHub's stock values. A single other value makes the
merge settings count as chosen. At `github`, the `PR metadata`
requirement waits for the adoption to merge, because GitHub runs its workflow
only from the default branch: the first adoption applies the merge settings
and leaves the check unrequired, and the next `adopt` after the merge requires
it. At `runner` and `self-reported`, no workflow reports the check, and the
first adoption requires it. On a private repository whose GitHub plan offers neither branch protection
nor rulesets, the check is unavailable, and adoption completes without it.

At `github`, issue evaluation waits until the default branch carries the
installed validator and its dispatch receiver. This includes upgrades where
default still carries a working older validator. Defer the fix in that
adoption, merge the installation, then run local `adopt`. Headless updates
also defer the fix to that local run. The report lists acknowledged and
outstanding requests by issue and gives recovery. For an unconfirmed dispatch,
check for a fresh notice before requesting it again. Each
resulting notice records the verdict.

At `runner`, the report lists the issues for the repository runner to
evaluate through the [neutral entry point](../development/issue-contract-validation.md#runner-evaluation).
At `self-reported`, evaluation is not applicable.

### Drain grants after evaluation

For each adoption, record the adopted versions and both applicable inventories
from the evaluation report: readiness that did not carry over and factory-opened
issues without a Canon writer line. Resolve incomplete
evaluation or inventory entries and confirm the resulting verdicts before
acting on them. Evaluation itself grants no readiness.

1. For each issue whose readiness did not carry over, have an authorized
   person review its exact published revision and apply a fresh readiness
   grant if approved. Follow the
   [grant procedure](../../.agents/skills/triage/ACCEPT.md#grant-readiness).
   Log the issue, revision, reviewer and outcome.
2. Record separately the factory-opened issues without a Canon writer line.
   Preserve their historical notices and bodies. A later revision of one of
   those issues requires a person's grant. Do not add a past writer's proof
   after the fact.

### Verify unattended delivery freshness

Where GitHub offers it, configure an active ruleset or classic branch
protection to require an up-to-date branch and at least one passing check.
The merging account may have permission to bypass the rule.

The only exception is a private repository whose plan lacks both features.
GitHub must return its upgrade-or-make-public 403 for both the branch rules
and the ruleset list. Classic protection must return the same 403 or a
403 saying `Resource not accessible by integration`. At `github` this
exception also requires the PR metadata workflow on the default branch.
If neither the rule nor the exception can be confirmed, stop for the owner.

In both cases, `babysit` verifies the declared checks on the PR head.
Immediately before merging, it confirms the head is unchanged, still targets
the default branch and includes its latest commit. If the account can bypass
the rule or the plan lacks it, the owner accepts that another push to the
default branch can slip in between this last check and the merge.
See [merge evidence](../development/pr-metadata-validation.md#merge-evidence)
for the remaining checks.

## Automated updates

At `github`, the standard and factory profiles install an inert
`.github/workflows/standards-update.yml`. To
opt in, set the repository Actions variable `REPO_CANON_UPDATES` to `true`.
The workflow runs daily and through **Run workflow**, always against the
default branch, on `ubuntu-latest` like the other installed jobs. Delete the opt-in variable or change it from `true` to
skip the job again.

For updates that trigger CI and can change workflow files, install a GitHub
App on the repository with Contents, Pull requests, Issues and Workflows
repository permissions set to read and write. Set the repository Actions
variable `REPO_CANON_UPDATE_APP_CLIENT_ID` to its Client ID. Find it on the
App's settings page: in the owning account's or organization's settings, select
**Developer settings > GitHub Apps > Edit**, then copy **Client ID**.
Set Actions secret `REPO_CANON_UPDATE_APP_PRIVATE_KEY` to its private key.
The workflow creates an installation token only when both are set and requests
exactly those four write permissions. Otherwise it uses
`GITHUB_TOKEN`: pull requests it opens trigger no CI, and it cannot push
workflow-file changes. For the fallback, enable **Allow GitHub Actions to
create and approve pull requests** in the repository's Actions settings.

The action updates both adoption pins together and keeps one rolling pull
request, or one rolling issue with the open questions when it needs local
work or cannot push. New releases refresh that item; the same target does
nothing. Majors and `0.x` minors produce `chore!:` pull requests with Impact
and Migration sections. Remote setup is deferred: run local `adopt` after
merging to apply it. The installed caller does not wire `agent-command`;
write your own caller workflow if you want an agent to finish contextual work.
The [workflow development document](../development/standards-update-workflow.md)
describes its pins and validation.

At `runner` and `self-reported`, use the
[standards update command](../development/standards-update-workflow.md#run-outside-actions)
from a clean, dedicated checkout of your default branch with
`REPO_STANDARDS_TOKEN` set. It runs the same rolling update as the workflow.
The `repository-standards` skill names the command when an update is
available. The runner or maintainer schedules any recurring runs.

## Ask for work

Ask for work in plain language. The `front-door` skill, installed in every
profile, chooses the method and `orchestrate` runs whatever changes more than
one file. Name a method if you want one. Say "research" to request research.
A question gets a direct answer. Assigned workers and factory runs follow
their instructions.

Without `scriptorium`, larger work is split between the conversation's own
background agents. It checks the result and tells you if no fresh reviewer was
available. Your repository's pull request and merge rules apply.

### Optional workers and workbench

For isolated workers, install [Scriptorium](https://github.com/lutzseverino/scriptorium)
with the `scriptorium` assignment command on your `PATH`. Give each
conversation a stable `SCRIPTORIUM_SESSION`. You can correct, pause or cancel
work while it runs. If your application resumes a conversation when a
background command exits, `scriptorium wait` wakes it. Return manually after
a host restart.

For shared direction across projects, create a private Git repository and
name its path in your global instructions. With `scriptorium`, the agent
reads **Direction** and **Delegation** in its `index.md` when present.
Write your own `AGENTS.md` there. To use the same routing outside a project,
include the opening of [the shared file](../../AGENTS.md).

From the clean workbench, install the skills without project rules or CI.

```sh
npx @lutzseverino/repo-standards adopt https://github.com/lutzseverino/repo-canon --profile workbench
```

Update with `adopt` without the URL. Once `status` reports readiness,
commit each adoption or update directly to the workbench's default branch.
Remove any old user-level link to a project checkout, which could expose
unreleased changes.

## Recommended personal skills

Adoption installs only workflow skills, whose output the shared workflow keeps.
Personal skills serve only the person using them, so Repo Canon leaves them to
each maintainer. It recommends these:

- `teach`: learn a new skill or concept within the workspace.
- `to-questionnaire`: turn a decision you can't fully answer into a
  questionnaire for someone else.
- `wait-what`: have the agent re-pitch a message that did not land.
- `handoff`: compact a conversation into a document another agent picks up.
- `retro`: run a retrospective on a coding session.
- `wizard`: generate a bash wizard for steps only a person can perform.
- `show-me`: explain the current topic with diagrams and focused HTML.

Install them at user scope with the upstream installer, so they follow you
across repositories:

```sh
npx skills@latest add mattpocock/skills --global --skill teach \
  --skill to-questionnaire --skill wait-what --skill handoff --skill retro \
  --skill wizard
npx skills@latest add humanlayer/skills --global --skill show-me
```
