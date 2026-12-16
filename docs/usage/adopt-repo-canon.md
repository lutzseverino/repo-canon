# Adopt Repo Canon

The [Repository README](../../README.md#installation) gives the one-line `adopt`
command that adopts Repo Canon and every later update. `adopt` asks each
question adoption needs; this guide covers profiles, check locations, caller compatibility,
stacks, remote setup, opting into automated updates, orchestrating plans, and
the personal skills adoption leaves to you. The
CLI's
[adoption guide](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/guides/adopt.md)
describes `adopt` itself, at a terminal and through an agent.

## Choose a profile

Repo Canon supplies three profiles:

- `standard`: everything Repo Canon installs except the factory's repository
  files and workflow rules. Select it for every repository that no factory serves.
- `factory`: the standard profile plus the files a repository that a factory
  serves carries: its factory configuration, `.scriptorium/config.json`; its
  toolchain image, `.scriptorium/Dockerfile`; and the pull request workflow that
  builds that image. It also installs repository-wide factory workflow rules
  for its run kinds and their handoffs, gates, readiness, model selection and
  state labels, with an intentionally empty content scope. Select it only for a repository that a host-installed
  factory serves, as
  [the factory's usage documentation](https://github.com/lutzseverino/scriptorium/blob/5e7ecf2593cd534cfb9050a7385dbda71b5102f9/docs/usage/README.md)
  describes.
- `workbench`: only the workflow skills, with the files their scripts import
  and their license notices, for the orchestrating agent's workbench rather
  than a project repository. It installs no rules, CI workflows, labels,
  branch requirements or remote setup; see
  [Orchestrate plans](#orchestrate-plans).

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

A declaration may not name both `Runner checks` and `Review rerun`. Off Actions,
merge needs no PR metadata workflow, and the first-adoption owner handoff in
[Remote setup](#remote-setup) applies only at `github`. At `runner` and
`self-reported`, the [standards update command](#automated-updates) keeps the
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
[grant drain](#drain-grants-before-the-observation-window) to record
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
profiles need no host migration. Follow the Factory guidance
for [hand-launch model selection](../../rules/factory-workflow.md#model-selection)
and the [standalone skill installation steps](install-skills.md#what-a-skill-needs-on-its-own)
where those workflows apply.

The factory input paths are now `.scriptorium/config.json` and
`.scriptorium/Dockerfile`. Follow the [canonical input migration](../development/adoption-compatibility.md#scriptorium-canonical-input-migration)
within the supported update run: preserve the repository-owned Dockerfile bytes,
prefer existing canonical content, and remove both legacy files and their empty
directory. Unknown legacy files block completion and stay untouched.
Before merging, record that no open issue or pull request carries either hold
label from the legacy config; the migration guidance explains the trusted-base
window and the exact-file confirmation.

### Adopt the label-role bridge before switching

R1 is the published standards bridge carrying Canon label-role policy and
both existing delivery readers. Adopt and merge R1 through the ordinary
review route. On the destination's pinned default-branch revision, verify
that the installed factory rules carry the bridge policy. Check any
`.github/factory-label-roles.json` at the same revision and reconcile
effective names, disabled roles and live labels with the serving factory.
Standard mappings need no override file. A release tag, candidate update or
earlier installed rules alone supplies no evidence that the policy is active.
[Canon label-role rules](../../rules/factory-workflow.md#canon-label-roles)

R2 later ships the switched commands. If an updater retargets an unmerged
bridge PR to R2, recover with `adopt --standards-version <R1>`, deliver the
bridge adoption and then update to R2. A later published bridge with the
policy and both old readers also qualifies. Verify normal delivery and this
skipped-R1 recovery separately from acquiring the previous release.

### Comment-model compatibility window

The [comment rules](../../rules/comments.md#factory-comments) define a
conditional consolidated path, not a host upgrade or deployment grant. Canon
owns policy and evidence authority; Scriptorium owns publication, recovery and
question delivery. Older hosts with either old or new rules continue the legacy
path. A new host with old rules can also remain legacy. Hand summaries require
an identified operator; installing guidance does not staff that role.

Before switching an affected deployment, its operator records:

- Installed rules supporting the consolidated path, and old/current reader and
  publisher evidence across a complete pass, stops/resumes, restart and partial
  writes. Selected prepared Briefs, trusted notices, unedited review attestations
  and applicable exact-body proof must remain separate and authentic. Ordinary
  embedded content must not become evidence; collapse alone proves nothing.
- Compatibility of custom templates and consumers: `{result}` still supplies
  the latest result body with its documented read-back containment; phase
  `{link}` still reaches that phase's result; action `{link}` reaches the run;
  `comments.action` stays valid and usable on the legacy path. The documented
  `results --author` v1 output keeps trusted-author matching, complete current
  observations, opaque identities, outcomes, deduplication/order, retained and
  withdrawn results, conflict/error behavior and exit statuses. Its output
  grants no answer, readiness or continuation authority.
- An established staffed handoff carrying the run permalink for owner/maintainer
  questions, including question edits without label changes, and recorded live
  receipt of that handoff and of the deduplicated fresh reporter pointer,
  fresh-reply pickup and pilot recovery. Edited mentions alone prove no delivery.

[Scriptorium #331](https://github.com/lutzseverino/scriptorium/issues/331) owns
host implementation and compatibility fixtures;
[live acceptance #332](https://github.com/lutzseverino/scriptorium/issues/332)
owns receipt, reply and pilot evidence before rollout. Record that deployment's
route and evidence with its adoption/delivery record. A source merge or fixture
pass establishes neither live acceptance nor activation. Keep an affected
deployment legacy while any installed rule, template, reader, staffed route or
live gate is incompatible or unverified. There is no calendar expiry, release
deadline or synchronized release requirement; an outside-consumer breaking
change needs its own owner decision before release. Body-mode activation stays
on its separate recorded path; this window changes no contract authority.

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

## Rebuild an open adoption pull request

When a newer Repo Canon release ships while an adoption pull request is still
open and unmerged, rebuild that same pull request with one new run:

1. Fetch the pull request branch and its base. Inspect and preserve the
   fetched pull request head, along with any local commits, uncommitted work,
   contextual files and conclusions, and the pull request's review and handoff
   context. Reconcile any differences between the local and remote branch
   before resetting. Use the SHA of the remote head you inspected and preserved
   as the expected old head for the push. Reset the pull request branch to the
   refreshed base.
2. From the clean committed tree, run one adoption at the new release through
   the public CLI, selecting it with `--standards-version <new release>`.
   This is an initial adoption when the base holds no adoption, and an update
   when it does. Continue the started run with its pinned runtime.
3. Earlier contextual files and conclusions may enter the new run as inputs,
   reviewed against the new base and target rules. Give this run all its own
   scope confirmations, assessments and checks. Do not claim CLI answer reuse
   for that earlier work after the reset, or treat byte-identical rules as
   assessment evidence; see the CLI's
   [reused-answers reference](https://github.com/lutzseverino/repo-standards/blob/v12.0.0/docs/usage/reference/adoption-run.md#reused-answers).
4. Before committing, record the new run's ready-to-commit verdict, following
   the installed contribution guide's
   [Adoption pull requests rules](../../CONTRIBUTING.md#adoption-pull-requests),
   and save this run's complete `status --summary` output, as the CLI's
   [status reference](https://github.com/lutzseverino/repo-standards/blob/v12.0.0/docs/usage/reference/adoption-run.md#summarize-status)
   describes.
5. Commit and validate the rebuilt change, then force-push to the same pull
   request branch with a lease naming the expected old head explicitly
   (`--force-with-lease=<branch>:<expected old head>`). A changed remote head
   requires reconciliation before publication.
6. After the push succeeds, replace the pull request body's adoption record
   with the saved summary, byte for byte. Bring the title and the
   check-outcomes comment up to this run under the same Adoption pull requests
   rules. The rebuilt pull request holds exactly this one run and its summary.

Rebuilding never works around a merge or credential refusal. Follow the
installed contribution guide's [credential rules](../../CONTRIBUTING.md#credentials)
and its owner handoff when delivery is refused.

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

The standard and factory profiles include the optional
`typescript-node-stack` declaration, for
CLIs and libraries built with pnpm 11, Node.js 24 or 26, TypeScript 7, oxlint 1,
Prettier 3 and `node --test`. Adoption drafts its scope from your manifests and
workspaces, one `package.json` per Project. A new Project joins the stack. An
existing Project that differs stays out, and the adoption handoff lists its
differences for a separate migration. For each Project in the scope, adoption
installs the stack's rules, assesses the Project against them, and runs a
read-only check of its manifests. A repository without such a Project confirms
no scope: no stack rules are installed and no stack check runs.
The optional `typescript-astro-stack` and `typescript-vite-stack` declarations
also ship in both of them for Sites and Apps. They install the same shared
web rules, with separate discovered scopes and checks. Node discovery excludes
web Projects, including shared web packages; a package with non-web consumers
remains independently eligible for Node. Framework tools alone do not decide
membership, and a Vite-built Site stays outside all stacks until migrated.
Each maintained workspace root is assessed independently of its members;
shared-only roots supply facts without becoming scoped Projects. Checks cover
manifest/configuration facts; framework and runner majors and actual validation
behavior remain assessed. [Recommended stacks](stacks.md) describes all three
stacks and their checked/assessed boundary.

## Remote setup

Remote setup is the part of adoption that acts on the GitHub repository.
Repo Canon has three remote setup fixes:

- Canonical labels creates and reconciles the workflow state, category,
  priority and planning labels, and in the factory profile the gate and
  factory labels. It renames each label they replace in place, such as
  `ready-for-agent` to `state:ready`, so issues keep it. Its account needs
  write, maintain, or admin access to the repository.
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
acting on them. Evaluation itself grants no readiness. Follow the
[evaluation rules](../../rules/github-repository-configuration.md#evaluate-open-issue-contracts-after-installation).

1. For each issue whose readiness did not carry over, have an authorized
   person review its exact published revision and apply a fresh readiness
   grant if approved. Follow the [grant procedure](../development/issue-contract-validation.md#feedback-and-readiness).
   Log the issue, revision, granting person, and resulting grant or disposition.
2. Record separately the factory-opened issues without a Canon writer line.
   Preserve their historical notices and bodies. A later revision of one of
   those issues requires a person's grant. Do not add a past writer's proof
   after the fact.

### Coordinated rollout observation

This observation is the maintainer-specific exception for the coordinated
Canon/Scriptorium rollout tracked on [#1421](https://github.com/lutzseverino/repo-canon/issues/1421).
The [rollout record](https://github.com/lutzseverino/repo-canon/issues/1421#issuecomment-7674714683)
preserves the December 7, 2026 amendment and December 13, 2026 decision C that
supersede the earlier completion rule. Ordinary adoptions follow the general
evaluation and re-grant steps above without an observation window. Odonta
follows its separate zero-Actions-minutes acceptance in its rollout plan.

The orchestrator records the observation's start and completion on #1421.
Start only after every participating repository completes installation,
applicable evaluation, both applicable drain inventories, logged re-grants
and App pickup. Observe at least 24 hours and require two genuine, clean
post-start Factory merges per served adopter, excluding adoption PRs and
filler. Require overdue holds to surface and zero manual readiness repairs,
rollout-caused refusals or Factory owner stops. Restart observation after the
cause of a rollout failure is corrected.

Under decision C, when a served adopter genuinely lacks eligible demand,
provisional evidence is permitted only after the common 24-hour minimum.
Blocked, failed or under-resourced work cannot qualify as lack of demand.
Record the installed revision, evaluation, both inventories, grant dispositions,
positive and refused readiness replays without merging, and every available
real merge on #1421. Track and observe missing deliveries as they arrive;
provisional evidence does not establish full completion.

Keep dual readers through observation. Complete
[Scriptorium #309](https://github.com/lutzseverino/scriptorium/issues/309)
and close the rollout only after full migration evidence, absence of legacy
dependencies and the other applicable acceptance criteria hold. The
[repository-configuration rules](../../rules/github-repository-configuration.md#evaluate-open-issue-contracts-after-installation)
state the same rollout scope and requirements.

### Verify unattended delivery freshness

For unattended delivery, `babysit` confirms strict required-check enforcement
for the merging credential wherever GitHub offers it. A matching active
ruleset's explicit `current_user_can_bypass: "never"` supplies that evidence
even when GitHub hides the global bypass list or other actors can bypass.
Without qualifying ruleset evidence, the existing strict classic protection
enforced for admins can still qualify.

On a confirmed private repository, merging-agent freshness verification
instead requires recognized plan-limit 403 responses on the branch-rules and
rulesets-list reads. The classic-protection read must return either the
recognized plan-limit 403 or HTTP 403 with the platform message
`Resource not accessible by integration`. This integration refusal qualifies
only on that protection probe after the plan-limited branch-rules read. Private
visibility or a generic 403/404 alone is insufficient. After
slow gates and immediately before the expected-head merge, the merging agent
verifies the live default destination, unchanged validated/reviewed head,
successful applicable validation on that exact head, and ancestry containing
the current default-branch tip. Another writer can advance the base after this
verification and the merge can succeed: the owner accepts this residual
concurrent-base race only on the proven plan-limited path. These checks narrow
the window without providing GitHub's atomic protection; strict non-bypassable
GitHub enforcement remains required wherever available.

All other permission or authentication refusals, missing or unreadable evidence
and deferred remote setup grant no exception, nor, at `github`, does a missing
PR metadata workflow on the default branch; otherwise unconfirmed enforcement still stops delivery for
the owner. See the [merge script's policy checks](../development/babysit-merge.md)
for the detailed evidence and verification requirements.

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

## Orchestrate plans

Only the `workbench` profile installs the `orchestrate` skill, which only you can invoke.
With it, the orchestrating agent turns a feature or problem into a plan you
approve, keeps the plan's state in a workbench, and runs the plan to an
announced close. The workbench is a private git repository of plain Markdown,
outside every project repository. Name its path in your global agent
instructions and clone it on each host that runs an orchestrating session.
When they name none, the skill creates one and tells you the line to add.

The shared method works with the capabilities available in your session.
Applications can enhance it without becoming dependencies; follow the
application's own guidance for its tools. Keep application-specific details
outside Repo Canon.

An orchestrating session often runs outside every project checkout, where no
repository's skills are found. Adopt the `workbench` profile into the
workbench and start orchestrating sessions there: it installs the workflow
skills pinned to a Repo Canon release, like any adopting repository, without
the rules, workflows and branch requirements a project repository carries.
When the skill creates a workbench, it offers this adoption. To adopt it
yourself, run this in the workbench, from a clean committed tree:

```sh
npx @lutzseverino/repo-standards adopt https://github.com/lutzseverino/repo-canon --profile workbench
```

Update it like any adoption, by running `adopt` there without the URL. A
workbench takes every change as a direct commit to its default branch, so
commit the completed adoption or update there once `status` reports it ready
to commit, rather than opening a pull request. Grilling sessions keep running
in their target repository's checkout.

Earlier versions of this guide had you link the skill directory from an
adopted project checkout into your user-level skills directory. That link
follows the checkout's working tree, including unreleased changes, so remove it
once the workbench has adopted the profile.

The skill's wait script wakes the orchestrating agent when a watched issue,
pull request or workbench file changes, or when another session leaves it a
message in the workbench's `incoming/` directory. When the workbench's branch
tracks a remote, the wait fetches it on each poll, so a message pushed from
another host wakes it too. It runs from the workbench with
Node.js 24 or 26, importing the installed `babysit` skill and vendored Postern
bundle, and reads GitHub with the GitHub CLI's current credential. Each
invocation names its own poll interval and maximum duration; the script has no
default for either.

Each plan you approve names its Close reviews, which run before the plan's
closing announcement. The workbench profile installs `retro` for plan and session
retros. The retro is always one: a separate session reviews the
plan and sends each lesson to whoever owns the rule it concerns, such as your
own repository, your setup or a wish. A lesson about a Repo Canon skill or rule
becomes an issue filed against Repo Canon, even when you don't develop it,
because your installed copy changes only through an update. The orchestrating
agent also proposes an `improve-codebase-architecture` review for each
repository whose code the plan changes; you keep or remove each one.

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
