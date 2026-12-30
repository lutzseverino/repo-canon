# GitHub repository configuration rules

These rules cover the repository's GitHub settings, the workflows Repo Canon
installs, the optional pull request reviewer file, and the GitHub side of
issue and pull request work. They apply to all work in the repository,
including tracker work that changes no file. The contribution guide holds the
general issue, implementation contract, check, review thread, delivery and
credential requirements. The planning rules own planning policy; the `comments`
rules hold what agents post on issues and pull requests.

## Labels

Apart from `wontfix`, each label belongs to a family named by its prefix. The
repository carries these canonical issue labels, with these colors and
descriptions:

| Label              | Color    | Description                                                |
| ------------------ | -------- | ---------------------------------------------------------- |
| `state:triage`     | `fbca04` | Waits on triage to review it, or review it again           |
| `state:reporter`   | `d4c5f9` | Waits on its outside reporter for a fact only they hold    |
| `state:grill`      | `d876e3` | Waits on a grilling session for the owner's intent         |
| `state:owner`      | `1d76db` | Waits on the owner's answer or work only the owner can do  |
| `state:carried`    | `ededed` | Carried by another record or ticket; the factory leaves it |
| `state:ready`      | `0e8a16` | Reviewed; waits on an agent to implement it                |
| `type:bug`         | `d73a4a` | Something isn't working                                    |
| `type:enhancement` | `a2eeef` | New feature or request                                     |
| `priority:high`    | `d93f0b` | Picked up before normal and low priority work              |
| `priority:normal`  | `bfdadc` | Picked up in the usual order; no priority label means this |
| `priority:low`     | `c2e0c6` | Picked up after high and normal priority work              |
| `wontfix`          | `ffffff` | Will not be actioned                                       |

A readiness application can coexist with a workflow stop. The live stops
`state:triage`, `state:owner`, `state:grill`, `state:reporter`, `state:carried`
and `wontfix` each hold execution. People, the factory and an orchestrating
agent on the owner's account apply and clear stops as their workflows direct.
Grantors apply readiness. The factory writes its own machine state and its
triage result's category, model and priority labels. The issue-contract
validator writes feedback and makes zero label writes, including on close
and reopen. `state:reporter` is for facts the reporter holds. `state:carried`
points to the record that carries the request's fate, and the factory leaves
it. Facts the owner or filing agent lacks wait in `state:owner`, or
`state:grill` for the owner's intent. `wontfix` marks an issue that will not be
actioned. The repository owns `state:ready` readiness. Follow the planning
rules' Owner questions section for question routing and their Triage section
for inference.

`type:` labels report classification. Missing, multiple or mismatched category
labels are reported discrepancies only: they never select a contract, change
its kind or revision, make it invalid, or invalidate readiness. Content still
has to satisfy its contract's required sections.

Triage sets `priority:high` for harm (security, data loss, a broken default
branch) and `priority:low` for everything else, unless a person or the agent
planning for the maintainer asked for the work. Only they set
`priority:normal`, or `priority:high` for the next items on a goal's path,
never for every row of a plan. No priority label means normal. Triage never
replaces a person's priority; the owner may change it at any time.

`docs/agents/triage-labels.md` maps the triage skills' roles to these labels.

These rules name no `gate:` or `factory:` label. Where factory workflow rules
are installed, follow them for those families and for `model:` labels.

## Merge settings

Squash merging is the repository's only merge method: merge commits and rebase
merging are disabled. The squash commit's default subject is the pull request
title and its default message is the pull request body.

Requiring the stable `PR metadata` check is a plan-gated requirement: the
default branch requires it wherever GitHub offers branch protection or rulesets
for the repository. On a private repository whose plan offers neither, the
requirement is unavailable, not optional, and applies once GitHub offers
either. At `github`, GitHub runs the PR metadata validation workflow only
from the default branch, so the check is required once the workflow is on the
default branch. At `runner` and `self-reported`, setup requires it without one.

At `github`, on a public repository requiring that check, the PR integration
setup also manages one repository Actions event policy, `Repo Canon PR metadata events`,
to allow `pull_request_target` after GitHub's default block. It is active,
targets `.github/workflows/pr-metadata.yml` through
`conditions.workflow_path.include`, and has a `restrict_action_events` rule
whose `allowed_events` includes `pull_request_target`. Keep the workflow's
base checkout, lack of persisted credentials and `contents: read` permission.

Match the policy name case-insensitively; duplicate matches block without
mutation. Create a missing policy freely. Changes to existing enforcement,
workflow conditions or event rules require confirmation with current and
proposed values before any mutation. Confirmed reconciliation preserves other
conditions, rules and allowed events, and leaves other policies untouched.
Read back active workflow targeting and the event allowance before reporting
`changed`; matching policy, check and merge settings are `unchanged`.

Unsupported or refused policy operations return `blocked`, name the capability
or permission and credential-redacted platform status and message, retain
confirmed partial effects and remaining work, and stop further mutation.
Never fall back to another trigger. Private and internal repositories, and
every repository at `runner` and `self-reported`, receive no Actions policy
requests; at `github`, an absent workflow on default defers policy setup with
the check until the next adoption or update. An enterprise or organization
Actions policy can still block the event; repository-level readback cannot
detect this.

## Pull request asset branches

Keep `pr-assets/*` branches permanently so pull request screenshots remain
available. Preserve them during branch cleanup, including after the associated
pull request merges. Ordinary implementation branches remain eligible for
cleanup.

## Required-check freshness

Every adopter requires GitHub's “Require branches to be up to date before
merging” setting on its default branch wherever required-check enforcement is
available: `strict: true` in classic protection, or
`strict_required_status_checks_policy: true` in an active applicable ruleset
with at least one required check. Checks must pass against the current default
branch. Extra validation after concurrent merges is expected.

Before unattended merging, confirm this platform enforcement through current
GitHub policy reads. A local ancestry check alone cannot protect against a
base advance between inspection and the merge request. Bypassable enforcement
alone cannot provide that final guard: babysit confirms either a strict
ruleset whose matching detail explicitly reports `current_user_can_bypass: "never"`
for the same credential that performs the merge, or strict classic
checks enforced for admins. The ruleset evidence concerns the merging credential:
a hidden bypass list or a list containing other actors does not disqualify it,
and an empty list alone does not qualify it. Other or missing caller-bypass
values cannot confirm that ruleset's enforcement.
Setup preserves existing bypass configuration; resolve insufficient enforcement
with the owner rather than changing bypass policy during delivery.

On a confirmed private repository, merging-agent freshness verification requires
recognized plan-limit 403 responses on the branch-rules and rulesets-list reads.
The classic-protection read must return either the recognized plan-limit 403 or
HTTP 403 with the platform message `Resource not accessible by integration`.
This integration refusal qualifies only on that protection probe after the
plan-limited branch-rules read; every other permission refusal grants no exception.
After slow gates, immediately before the expected-head merge, verify the live
default destination, unchanged validated/reviewed head, successful applicable
validation on that exact head, and current default-tip ancestry. Missing or
unreadable evidence, all other permission refusals, deferred setup and, at
`github`, a missing PR metadata workflow grant no exception; at `runner` and
`self-reported` the path reads no workflow. Another writer can advance the
base after this final check and the merge can succeed: the owner accepts this residual concurrent-base
race only on this proven plan-limited path. Immediate checks narrow the window;
they do not provide GitHub's atomic protection. Strict non-bypassable GitHub
enforcement remains required wherever available.
Otherwise unconfirmed freshness requires the planning rules' owner handoff;
no alternate credential is permitted.

A stale PR returns to branch update and validation. Preserve its work, rebase
or replay only its changes onto the refreshed default branch, and repeat
required checks and applicable internal and external review on the replacement
head, subject to the unchanged-patch exception below. Checks from the old head never qualify the replacement. GitHub remains
the final guard wherever enforcement is available; the plan-limited path repeats
its final verification with the accepted race.

Each delivery attempt, such as one `babysit` invocation, gets an unconditional
first branch update, then at most 2 further updates for a non-overlapping advance; the next stale base goes to the owner
with the reason "base did not settle". A non-overlapping advance means both:
the base commits added since the previous update change none of the paths the PR
changes, and `git merge-tree` of its head and the new base is clean. The bundled
`babysit/branch-update.mjs` script decides this from Git evidence. Touching a PR
path is an overlap even when it merges cleanly; after the first update, an overlap
requires the existing owner handoff.

When the script verifies a non-overlapping update and `git patch-id --stable`
of the PR's full diff is unchanged, the replacement repeats only required checks.
Carry completed internal and external reviews, recording the previous review,
base/head SHAs and verified patch identity in a current-head internal review
record. Findings and unresolved threads retain their normal disposition. Any
other replacement repeats applicable internal and external review. Designated
owner approval always remains a current-head requirement. The script reads Git
evidence only; host-owned configuration and state supply no decision.

Never merge the default branch into the PR branch, and never use
GitHub's update-branch.

Within each allowed update, a run resolves a reconstruction conflict itself when,
and only when, it is in the keep-both class. All four conditions must hold:

- Ownership is certain: only this PR's own work is replayed onto the refreshed
  base.
- Every conflicting source hunk keeps both sides' lines unchanged. Nothing
  either side added or changed is dropped, rewritten or combined into new
  wording. A hunk where one side deletes or rewrites what the other side
  changed is outside the class.
- Where the file defines an order, such as a numbered index or sorted list,
  the kept entries follow that order.
- Any derived value both sides changed, such as a hash, generated index or
  snapshot, is recomputed from the merged sources by the repository command
  or check that produces it. Never copy either side's value or pick one by
  hand. Without such a command or check, the conflict is outside the class.

Two ADR entries appended at the same place in an ordered index qualify when
both are kept in index order. Two baseline explanations added to the same test
with a changed generated hash qualify when both explanations are kept and the
hash is regenerated once. Rewrites of the same glossary definitions do not
qualify.

An in-class resolution is part of the current branch update, not a failed
update, and consumes no extra update. It keeps every recovery step:
work and PR-context preservation, required local validation before pushing,
history and diff inspection against the refreshed base before the delivery push,
and applicable replacement-head reviews, owner approval and review requests.
Before the replacement head's review, post the conflict-resolution delivery
record under the `comments` rules.

Conflicts outside the class and uncertain ownership require the
planning rules' owner handoff. Name the conflicting files and why each conflict is
outside the class, including any ownership uncertainty. A failed branch update
leaves the PR unmerged and requires the planning rules' owner handoff with
its reason. A later stale base follows the overlap decision and bound above.

## Designated owner review

Read both the authoritative implementation contract, resolved under the
contribution guide's Implementation contracts section, and the worker's
handoff in the pull request body's Delivery subsection. Either can require
owner review; an omission in one cancels no designation in the other. A gate
label or its action record is only a temporary delivery hold, never a
designation. Establish a designation independently from the contract or handoff,
including after the gate clears. Carry
the designation and its source into that handoff and a designation delivery
record under the `comments` rules, even when no worker handoff is required.

Before merging a designated PR, the merging agent verifies the owner's explicit
approval of the current head. Record the approval's source and head SHA as a
delivery record under the `comments` rules. Any head change requires renewed
owner approval; approval of an earlier head does not authorize the new one.
Passing checks, a configured external review, its absence or timeout, and an
app-author review-policy skip never substitute for owner approval. Missing
approval leaves the PR unmerged: follow Delivery gates only while a live
`gate:` label holds delivery. Without a live gate,
follow the planning rules' owner-question handoff, including a handoff-only
designation or renewed approval after the owner cleared the gate. Never add a
gate to substitute for that question.

Verify designation and current-head approval from these records, including
after handoff or resumption. Both profiles enforce this gate without changing
merge ownership. In standard, the otherwise authorized merging agent,
ordinarily the implementer, enforces it without factory labels, pickup or
recovery. Follow installed factory workflow rules for merge ownership and
approval-pause continuation. Without a designation, ordinary merge conditions hold.

## Delivery gates

In both Standard and Factory profiles, a live `gate:` label on the PR or any
closing issue holds delivery at ready-to-merge. Keep the PR ready and open,
with its holding current-head review and passing checks. Apply no workflow
stop label for a gate-only wait. Publish a durable action record under the
`comments` rules, naming every applicable gate and its PR or issue location.

Resume on the same PR, without reapplying readiness, only after every relevant
gate clears; partial clearance still holds delivery. Reuse an unchanged head's holding review without posting
another. A gate or action record creates no owner-review designation. Without
an independently recorded designation, ordinary merge conditions apply after
clearance. Genuine designations, independent owner questions, current-head
approval and merge ownership retain their own force; clearance answers no
question and clears no question stop. Factory-specific gate setup and
continuation follow installed `factory-workflow` rules.

## Required-check authority and merge gate

The repository owns `.github/required-checks.json`. It is a JSON object with
required `version: 1` and a required nonempty `checks` array of nonempty
strings. Each name matches a GitHub check run or commit status exactly,
including case, spaces and punctuation. Repo Canon supplies its schema,
read-only `required-checks` check and shared interpretation, never repository
names. The declaration is neither an exact standard file nor adoption output.

Wait and merge read it from the same pinned destination default-branch commit
as trusted reviewer configuration. Each merge invocation selects current trusted
configuration independently; prior waits, local edits, proposed PR configuration,
GitHub rulesets and observed checks cannot replace this authority. A missing,
invalid or unreadable declaration fails closed, naming its path, problem and
trusted revision when available. Correct it on the trusted default branch
through the applicable owner correction and merge procedure, then invoke again
to select the current revision. A proposed file alone cannot repair an invocation;
there is no bootstrap bypass and no automatic selection of required names.

The declaration also tells the check location: naming `Runner checks` means
`runner`, naming `Review rerun` means `self-reported`, and any other
declaration means `github`. Naming both is invalid.

At every check location (`github`, `runner` and `self-reported`), the required
checks run the one required check command that the repository's development
guide names, and merge itself requires positive success for every declared name
on the exact current head.
A completed successful check run or successful commit status qualifies, except
at `runner`: there each declared name counts only commit statuses created by
the login declared as `accounts.runner` in the destination's
`.repo-standards/selection.yaml`. Wait and merge read it at the same pinned
default-branch commit as the required-check declaration. They refuse for the
owner when the account declaration is missing, invalid or unreadable. Check
runs and statuses from other creators satisfy nothing at `runner`. Missing,
pending, failed, cancelled, timed-out, skipped and neutral results never count.
Older-head success and earlier attempts cannot satisfy later pending or failed
attempts. Incomplete, unreadable or ambiguous evidence refuses merging. Wait
uses this same authority and interpretation: absence of checks never turns
into success after a timeout. Worker handoff and location/factory integrations
consume this declaration rather than maintaining separate required-name lists.
Existing waits on observed checks and workflow attempts still apply.

Before merging, independently read all review threads, including outdated
threads and later pages. Any unresolved thread opened by the configured
reviewer's account blocks merging, even after a reply, acknowledgement or
completed review. Only platform resolution clears it. Unreadable or incomplete
thread evidence refuses merging. Without a configured reviewer, this thread
gate adds no reviewer requirement. App-author policy does not waive it.

After slow gates, immediately before the expected-head merge, verify the
unchanged head, live default destination and ancestry containing its current
tip. A new head needs new evidence; a stale base requires branch update and
validation. Existing authorization, review, holds and refusal handling remain.
Strict GitHub enforcement stays an additional guard wherever available; the
Required-check freshness section retains the proven private-plan exception
and its accepted concurrent-base race.

## Preserved settings

The GitHub configuration changes only the labels, merge settings, required check,
Actions event policy and freshness these rules name. Unrelated labels, rules, checks, and repository
settings stay as the repository has them.

## Installed workflow runners

The repository's selection records its check location. Repo Canon's workflows
install only at `github`, and every installed job runs on `ubuntu-latest`,
GitHub's hosted runners; on a private repository they consume the account's
hosted Actions minutes. At `runner` and `self-reported`, Repo Canon installs
none of its workflow files. A repository that cannot use hosted Actions selects
one of those locations instead. Results come from these posters:

- `github`: the installed workflows, as `github-actions[bot]`.
- `runner`: the runner, through Repo Canon's neutral entry point, as the
  account declared as `accounts.runner`: issue-contract results,
  `PR metadata` and `Runner checks`.
- `self-reported`: the worker posts `PR metadata` after its last body edit;
  the separate review run posts `Review rerun` and `PR metadata`. Nobody
  posts issue-contract results, so the owner applies readiness.

At both off-Actions locations, the command in
[Automated standards updates](#automated-standards-updates) keeps the
repository current. The runner or maintainer schedules and serializes its
runs. The merge gate requires the declared results.

The `REPO_CANON_RUNS_ON` repository variable is retired. Installed jobs never
read it, so an existing value has no effect on them: a repository whose value
selected self-hosted runner labels runs its installed jobs on GitHub-hosted
runners after updating at `github`. Repository-owned workflows that read the
variable keep their own behavior. Adoption never creates, changes or deletes
the variable or edits repository-owned workflows.

## Automated standards updates

At `github`, standard and factory install `.github/workflows/standards-update.yml`. Its daily
schedule and manual `workflow_dispatch` run only when
`REPO_CANON_UPDATES` is `true`; installing the file opts nobody in. The job
runs on `ubuntu-latest`, checks out the default branch, and serializes
runs through one concurrency group. Workflow-level permissions are empty; its
job's workflow token has only
`contents: write`, `pull-requests: write`, and `issues: write` permissions.

A GitHub App installation token is recommended. Install the App on the
repository with repository permissions Contents, Pull requests, Issues and
Workflows set to read and write. Workflows permission lets it push changes to
workflow files. Set the repository variable `REPO_CANON_UPDATE_APP_CLIENT_ID` to
the Client ID shown on the App's settings page, reached through the owning
account's or organization's **Settings > Developer settings > GitHub Apps > Edit**.
Set the secret `REPO_CANON_UPDATE_APP_PRIVATE_KEY` to its private key.
When both are present, the workflow creates an installation token for this
repository, explicitly limited to those four write permissions, and passes it
to checkout and the Repository Standards action.
Otherwise it passes `github.token` (`GITHUB_TOKEN`). Pull requests opened with
that fallback trigger no CI, and it cannot push workflow-file changes. The
repository must allow GitHub Actions to create pull requests for that fallback
to open one.

The action moves both pins together to the newest CLI and standards release,
maintaining one rolling PR on `repo-standards/update` on headless completion,
or one rolling issue with open questions on a stop or refused push. A newer
target refreshes the item; the same target leaves it untouched. Remote setup
waits for the next local `adopt`. The installed caller never sets
`agent-command`; that input needs a repository-owned caller workflow.

At `runner` and `self-reported`, run the same rolling update with Node.js 24
or 26 from a clean, dedicated checkout of the default branch, with
`REPO_STANDARDS_TOKEN` in the environment holding the four write permissions
above:

```sh
npm exec --yes --package @lutzseverino/repo-standards@12.0.0 -- repo-standards-update
```

### Evaluate open issue contracts after installation

Local adoption and upgrade request one evaluation per open issue at
`github` after default carries the installed validator and its dispatch
receiver. Defer the evaluation fix until the installation merges, including
upgrades over an older validator, and recover with the next local `adopt`.
Headless updates defer the fix under the ordinary remote-setup rule. At
`runner`, the repository runner owns evaluation through the neutral entry
point. At `self-reported` the evaluation fix is inapplicable.

The evaluation report names acknowledged and outstanding requests and their
recovery. It also lists readiness grants that do not carry over and
factory-opened issues without the Canon writer line. When account evidence
is unavailable, the report marks the affected inventory incomplete. A request
grants no readiness. Record adopted versions, evaluation results, both
applicable drain inventories and approved exact-revision re-grants. Resolve
incomplete entries and confirm verdicts before acting on them. Later revisions
of legacy factory-opened issues without Canon writer provenance require a
person's grant. Preserve historical notice and writer evidence as published.
Follow “Drain grants after evaluation” in Repo Canon's adoption guide.

The observation is a maintainer-specific exception for the coordinated
Canon/Scriptorium rollout tracked on [#1421](https://github.com/lutzseverino/repo-canon/issues/1421),
whose orchestrator records its start and completion there. The
[rollout record](https://github.com/lutzseverino/repo-canon/issues/1421#issuecomment-7674714683)
preserves the December 7, 2026 amendment and December 13, 2026 decision C.
Ordinary adoptions follow only the general evaluation and re-grant steps;
Odonta follows its separate zero-Actions-minutes acceptance in its rollout plan.

Start only after every participating repository completes installation,
applicable evaluation, both applicable drain inventories, logged re-grants
and App pickup. Observe at least 24 hours and require two genuine, clean
post-start Factory merges per served adopter, excluding adoption PRs and
filler. Require overdue holds to surface and zero manual readiness repairs,
rollout-caused refusals or Factory owner stops. Restart observation after the
cause of a rollout failure is corrected.

Decision C permits provisional evidence only after the common 24-hour minimum
when a served adopter genuinely lacks eligible demand. Blocked, failed or
under-resourced work cannot qualify. Record installed revision, evaluation,
both inventories, grant dispositions, positive and refused readiness replays
without merging, and every available real merge on #1421. Track and observe
missing deliveries as they arrive. Keep dual readers through observation;
complete [Scriptorium #309](https://github.com/lutzseverino/scriptorium/issues/309)
and close the rollout only after full transition evidence, absence of legacy
dependencies and the other applicable acceptance criteria hold. See
“Coordinated rollout observation” in Repo Canon's adoption guide for the
procedure.

## Trusted review configuration

For each `babysit` request, wait or merge invocation, resolve the destination
repository's default branch to one immutable full commit SHA. Read both
optional repository-owned files, `.github/factory-review-policy.json` and
`.github/pull-request-reviewer.json`, from that same commit before applying
policy or requesting review. Request and wait report the destination repository,
default branch and selected SHA with their outcome; merge includes them in its
missing-outcome diagnostic. A wait keeps the snapshot across
all polls and head changes; each new invocation resolves the current default
tip again, including after fixes, rebases, retries and resumed runs.

Only configuration landed on the destination default branch takes effect,
including deletions. PR heads, source forks, chosen bases or retargeting, local
branches and dirty or untracked files never select or override it.

Only verified absence at the selected commit invokes optional-file behavior.
Repository, default-branch, commit or file-read failures and invalid trusted
configuration error before any review-request mutation, authorizing neither
skip nor fallback to local files, the head or another revision.

Invalid JSON or a schema-invalid declaration requires an owner handoff naming
the destination repository, selected default-branch revision, file, validation
problem and needed correction. Record the owner question under the `comments`
and installed continuation rules; leave the PR open and stop babysitting,
without retrying unchanged invalid configuration or proceeding to merge.

Land the correction on the destination default branch through the applicable
owner-handoff and merge procedure; proposed configuration cannot govern its
correcting PR's delivery or grant a merge exception. Once landed and
continuation authorized, a fresh invocation resolves the current default
branch and uses the correction. Invocation errors, permission refusals,
platform failures and verified optional-file absence retain their handling.

## Pull request reviewer file

The optional repository-owned `.github/pull-request-reviewer.json` names the
pull request reviewer and its wait bounds as data only. Repo Canon installs no
reviewer file or preset, and the factory does not read it. Without the file,
no reviewer is configured. When the file exists, it is valid JSON holding one
object with the fields below.

Every field is required except `finished` and `bounds.reviewRequests`. Unknown
fields are invalid, at every level.

- `version`: `1`.
- `account`: the reviewer's nonempty GitHub login, including `[bot]` when part
  of the login.
- `request.comment`: a nonempty, trimmed string. A request comment's whole
  trimmed body must equal it; a mention within other text never counts.
- `request.onOpen`: boolean; whether opening the pull request counts as a
  request. When true, ready-for-review transitions also supply request timing
  and push freshness as defined under [review requests](#review-requests).
  A push never counts.
- `finished`: optional object with a nonempty `commentMarker` and a nonempty
  `line`, a valid regular expression interpreted with the Unicode flag that
  has named `sha` and `at` groups.
- `unavailable`: array of nonempty reply texts; an empty array is valid.
- `bounds.responseMinutes` and `bounds.reviewMinutes`: positive finite numbers
  measured from the effective request time defined under review requests.
- `bounds.reviewRequests`: optional positive integer or the exact string
  `"unbounded"`; omission defaults to **4**. The total request bound is defined
  under [review requests](#review-requests).

A review of the pull request's head is complete when either holds:

- a GitHub review by `account` on the exact head approves, requests changes,
  has a nonempty body, or has an inline comment that starts a new thread. A
  pending review never completes one, and neither does a `COMMENTED` review
  with an empty body and only replies to existing threads;
- with `finished`, a comment by `account` containing `commentMarker` has a line
  matching `line` whose `sha` prefixes the head and whose `at` parses as a time
  at or after the latest opening request or exact request comment. A later
  ready transition does not replace this completion-evidence cutoff.

A comment by `account` at or after the latest opening request or exact request
comment that contains one of the `unavailable` texts marks the reviewer
unavailable. Ready transitions never discard a current-head completion or
unavailability reply these rules already recognize, including evidence recorded
during draft. Native review evidence remains head-specific as above.

Any comment by `account` created or last edited at or after the effective
request time counts as a response, except a request comment, which is never a
response. An edit before that time does not count. An edit time counts only
toward a response; it never completes a review, marks the reviewer unavailable
or extends `bounds.reviewMinutes`. The reviewer did not respond when no response
arrives within `bounds.responseMinutes` of that time, and did not review when no
completed review arrives within `bounds.reviewMinutes` of it. With
`request.onOpen: false`, all these cutoffs retain the existing explicit-request
time unchanged across ready transitions.

For example, with placeholder values:

```json
{
  "version": 1,
  "account": "example-reviewer[bot]",
  "request": {
    "comment": "@example-reviewer review",
    "onOpen": true
  },
  "finished": {
    "commentMarker": "<!-- example-review-summary -->",
    "line": "Reviewed `(?<sha>[0-9a-f]{7,40})` at (?<at>\\S+)"
  },
  "unavailable": ["example-reviewer is not enabled for this repository"],
  "bounds": {
    "responseMinutes": 5,
    "reviewMinutes": 30,
    "reviewRequests": 4
  }
}
```

## Internal Standards and Spec reviews

Apply planning's Review rule. One independent `review` gives both conclusions
on the current head. Standards covers documented rules and ownership. Spec
covers the implementation contract, including its agreement with the issue
and decisions. Without an issue use the PR body. An external policy skip
requires this internal check and supplies no approval. Other PRs retain
their applicable review requirements.

## Review of an implemented pull request

An agent who wrote none of the implementation runs `babysit` on the draft,
decides what to accept and posts the [internal review](#internal-standards-and-spec-reviews)
under the comment rules' Reviews section. Keep one complete assessment per
head, updating it for reassessment. Keep open findings on the draft.

From round two, or with a counted non-holding head even after changing
accounts, check only these three things, including on reassessment.

1. Earlier open findings are fixed.
2. The diff since the last reviewed head introduced no regression.
3. Acceptance criteria hold on inputs the host or adopter actually produces.

Route other observations under planning's Findings. Compare each criterion
with Open rows in the preceding reviewed head's latest complete assessment
across accounts. A match is a contract finding regardless of size. Ask what
gives way under that criterion. A missing criterion never matches. Fixed,
Filed and nonconsecutive repeats do not count.

- Wrong or ambiguous contracts go to `state:grill` under planning's Owner
  questions. If a recorded resolution needs no code change, recheck both
  conclusions against the settled contract and earlier findings after any
  required acceptance. Keep the same head and round. Resolution alone
  grants no pass.
- A wrong approach, missing acceptance criterion or large rework goes back
  once on the same draft. End the run with the review link. The orchestrator
  or factory starts fresh implementation, then fresh independent delivery.
  A later large finding stops for nonconvergence.
- Only without either kind of finding, fix small findings and revalidate.

The opening implementation and hand-back share two attempts across all
accounts and runs. Before any continuation or launch on an existing PR,
reread submitted reviews in order, including accepted former records.
Stop if unreadable. Count distinct heads whose latest complete assessment
did not hold on its own commit. Retries, rebases and reassessments add no
attempt by themselves.

At two such heads end implementation on that PR permanently, keeping the
draft and reviews. A repeated criterion on the second goes to `state:grill`
with the card in the question. Otherwise stop for nonconvergence. Publish
the stop card in the issue handoff or question, on the PR without an issue.
Every implementation or delivery stop card gives the reason, allowance,
counted heads and change in authored additions by path from first reviewed
to stopped head, each against its merge-base with the PR base. Exclude
fixtures, vendor and generated files. Mark unavailable facts and recommend
a simplify pass for the owner to decide.

Before holding, simplify once at three implementation rounds or growth
strictly over 30 percent. Count the initial implementation plus distinct
earlier heads whose latest complete standing assessment did not hold across
accounts. Compare Git text additions with rename detection from each head's
merge-base with the same current base. Start at the first reviewed head or
the current one if none. Growth from zero to positive is unbounded. Zero to zero is unchanged.

Preserve behavior and acceptance coverage. Push real changes, repeat required
checks and previously passing tests, justify any removed test and verify
the final head. Record additions and tests before and after or explain a
no-change pass. No extra attempt or gate exemption follows.

Only the acting account's latest complete standing assessment on the live
head permits reassessment if open, or readiness and resumed delivery if
holding. When it holds, `babysit` marks ready and delivers under Delivery
gates and the contribution guide's Merging section.

## Factory app-author review policy

The optional repository-owned `.github/factory-review-policy.json` exempts its
declared app author from agent-issued external review requests and external
reviewer response/review waits. Repo Canon ships no policy declaration or
default exemption. Deliberate repository configuration is a separate post-run
commit outside the adoption commit and adoption PR, using the app identity
named by that repository; adoption never writes or changes the policy file.
The factory host remains independent of repository reviewer
configuration; the installed `babysit` request and wait commands apply it
from the [trusted review configuration](#trusted-review-configuration).

The file is valid JSON holding exactly this object shape:

```json
{ "version": 1, "author": "example-factory[bot]" }
```

Both fields are required; unknown fields, unsupported versions, and malformed
JSON are errors. `author` is a nonempty, trimmed app identity in REST
`<slug>[bot]` or CLI `app/<slug>` form, with a nonempty slug. A plain human
login is an invalid declaration, regardless of the PR author or whether a
reviewer is configured; fail with a configuration error before any review
request or policy skip. No remote account-type lookup is required. Compare
authors case-insensitively, treating those REST and CLI forms as the same app.
A plain human login `<slug>` remains distinct from that app; different or
missing PR authors are not exempt. Invalid declarations never authorize a skip.

Apply this policy before the review request rules and reviewer wait
classification, on every head, including fixes, rebases, retries and resumed
runs. For a matching author, issue no external review request and impose no
external response/review wait, regardless of opening-request settings or
request bounds. Classify this outcome as a policy skip, separately from
external approval, reviewer unavailability or a timeout. Require the [internal review](#internal-standards-and-spec-reviews)
on the current head before merge. Exit `6` from wait prints that review's
template for the full current head; an unfilled template is not completed
evidence.

At every invocation, merge independently checks the platform PR author and the
trusted destination policy, including without a prior wait. A caller's wait
result or PR-branch policy never authorizes a skip. For a matching author, it
requires a complete pull request review of the current head in the shape the
`comments` rules' Reviews section gives, including the former record it
accepts for one release; an issue comment or another shape does not count.
Missing, incomplete or stale evidence returns merge exit `5` without a merge
write: post the completed current-head review, then rerun.
That retry is distinct from owner handoff (`3`), head changed (`2`) and stale
base (`4`); every other merge condition still applies.

Required checks and their waits, internal review, merge
authorization, and handling of findings that actually arrive remain enforced.
Use only supplied credentials under the contribution guide's credential rules.
Absent policy is supported: apply configured reviewer behavior without asking
the owner for a missing policy. A nonmatching author also keeps that behavior.
Without a reviewer configuration, checks-only behavior remains supported.

## Review requests

Before requesting review or accepting a reviewer-policy skip, check PR-body
file links into the PR's own repository at its head branch, including encoded
and slash-containing refs. Report offending links for the author to replace
with commit-SHA links, then rerun the check before proceeding. Preserve the
body; external links and other branches, including asset branches, are outside
this check. This applies with or without a configured reviewer.

Adoption PRs exempt only the complete, byte-preserved tool-generated summary
prefix verified by rebuilding the head's pre-commit state; appended sections
remain subject to the check even when they repeat generated headings. Missing,
failed or mismatching evidence grants no exemption: explain why and check the
whole body. The `babysit` request command supplies this verification method.

Apply the [app-author policy](#factory-app-author-review-policy) first; the
request rules below govern authors it does not exempt.

With a reviewer file, a review request is the pull request's opening when
`request.onOpen` is true, or a later comment whose whole trimmed body equals
`request.comment`; a push is never one. The `comments` rules say how to write
the review request comment.

When `request.onOpen` is true, the effective request time for response/review
bounds and push freshness is the latest of opening, exact request comments and
ready-for-review transitions. The latest transition restarts both bounds; a
later exact request comment takes precedence. Use the actual transition history
on every poll and resumed invocation, regardless of the PR's current draft
state. With no transition, opening and explicit-request behavior is unchanged.
A head pushed during draft before ready is covered by the ready-triggered
request: neither normal request nor a request for review fixes posts an extra
request for that covered head, subject to the existing request-bound reporting.
A push after the effective request time follows the fresh-request rule below.

When `request.onOpen` is false, ready transitions create no request, move no
explicit request time and add no request trigger. Existing draft-period requests
retain their request, freshness, completion and wait behavior.

When `request.onOpen` is false and no request exists, an agent must post the
review request comment for the head before first waiting. The request bound
cannot stop this first request.

After that first request, an agent must post the review request comment for a
new head when its push fixes, fully or partly, a review finding the
contribution guide does not let it decline, and the request bound has not been
reached. No other push gets a request: a push that only follows declines,
changes only tests, documentation or wording, or only fixes a failing check
gets none.

`bounds.reviewRequests` limits total requests, defaulting to **4** when omitted
from a reviewer file. A positive integer overrides the default; exact JSON
`"unbounded"` removes the count bound. Count opening when `request.onOpen` is
true and every comment whose whole trimmed body equals `request.comment`,
whoever posted it. At the bound, no agent requests another review. Without a
reviewer file there is no reviewer, request or reviewer wait; the default
creates none.

Ready transitions do not count toward, reset or replenish this budget.

The bound creates no reason to decline a real finding and no grouped follow-up
issue. After the bound is reached, fix every finding the contribution guide
does not let the agent decline and push without another request, and answer
any review that arrives anyway.

## Merging with a configured reviewer

Apply the [app-author policy](#factory-app-author-review-policy) first; the
reviewer waits below govern authors it does not exempt.

With a reviewer file, a pull request also waits for the configured reviewer's
review of its latest head before it merges. When the configured reviewer does
not review the latest head, because it is unavailable, no review was requested
after the head's push, it did not respond within `bounds.responseMinutes` of
the effective request time above, or no review arrived within `bounds.reviewMinutes`
of it, the pull request merges once the contribution guide's other merge
conditions hold. The merging agent then records the absent review as a delivery
record under the `comments` rules. Without the file, no reviewer wait or record
of an absent review is required.

## Readiness roles

A person with repository `admin`, `maintain` or `triage` can grant
readiness for the exact revision in the validator's notice. Apply
`state:ready` and remove `state:triage` when granting. An orchestrating agent
uses the owner account and records each grant. A `write` role, an author
association, a bot identity or a passing structure check supplies no
authority.

The declared factory account can also grant readiness for its own unedited,
authenticated Agent Brief when the triage run did not write the issue. For a
direct specification or implementation ticket it needs an independent review
attestation of the exact selected revision and a validator notice naming that
attestation. Body-mode triage needs its exact-body publication proof and
matching notice. An edited or deleted attestation backs no grant, and a review
attestation backs none on an Agent Brief. A research run that wrote a brief
never grants its readiness. The validator verifies writer separation and each
proof at grant time.

The bundled `triage` readiness command waits for the reviewed revision's
notice before requesting a new grant. It then reports the grantor and revision
from the validator's verdict and removes `state:triage` when the validator
confirms the new grant. A repeat request reports the current grant and can
attach requested missing companions while keeping that grant. The
[Parent readiness](factory-workflow.md#parent-readiness) gate still applies.

The posted verdict is the validator's grant judgment. Readers compare its
application, selected source and observation with live facts and check the
live stops. A stop keeps the grant intact. Removing ready withdraws it, and
any subsequent application is a new grant. Changing the selected source or
its authenticated edit identity permanently ends the old grant. See the
[issue contract verdict protocol](https://github.com/lutzseverino/repo-canon/blob/e605eb4c71edd001cce58c33719d98650174e728/docs/development/issue-contract-v5.md).

## Native blockers

The installed repository-root forms `.github/ISSUE_TEMPLATE/specification.yml` and
`.github/ISSUE_TEMPLATE/implementation-ticket.yml` define specification and ticket
sections. Required answers need substantive, non-placeholder
content. Optional answers may be empty; a native blocker may supply the value
of Blocked by, whose heading is still required.

Use GitHub's native parent/sub-issue and blocker/dependency relationships;
task lists and `Part of`, `Parent` or `Blocked by` body references never
establish them, even when native linking is unavailable. Named sections keep
their content requirements. Add a blocker using its numeric database ID as
`issue_id`, never its issue number or `node_id`.

## Agent Brief

The issue-contract workflow enforces this shape for a triaged request's Agent
Brief; the `triage` skill is a method for writing one. Prepared mode retains
comment publication and the v1 base decision; Seams exemptions use v3. Explicit body-mode activation requires a
trusted complete cutoff, a compatible result reader and dual-route poster, and
frozen publication during capture. Body mode, v2 results and refusal of new
comment contracts start together; downloading a release never activates them.
Only an exact unchanged inventoried legacy comment remains eligible, without
expiry, until its next revision moves to the body. In prepared mode, recognize
a direct specification or ticket body structurally before validating its required
sections and select it before every Agent Brief comment, including when that
body is malformed. Otherwise select the newest Agent Brief comment by any
author, otherwise the body. Never choose by relative body/comment timestamps or
fall back from an invalid selected contract to another source. In body mode,
the authenticated cutoff and ledger govern selection, including migrated
bodies and retired legacy entries;
prepared precedence cannot bypass protected legacy states. Follow the
validator's selected source rather than selecting a competing comment.

A selected Agent Brief source starts with one of these preambles, then a blank line,
then the `## Agent Brief` heading:

- the `comments` rules' lead line alone;
- their former leading triage disclaimer, accepted for one release;
- that disclaimer, a blank line, then the lead line.

The workflow checks disclosure only in the disclaimer's shapes and never reads
a host's frame or footer. Nothing else comes before the heading; triage notes
and a hand post's disclosure footer follow the brief. Under the heading, each
of these fields starts a line with its name and a colon in bold, such as
`**Category:**`, and holds content that is not a placeholder:

- Category
- Summary
- Current behavior
- Desired behavior
- Key interfaces
- Acceptance criteria
- Out of scope
- Seams

The writer fills Seams from `codebase-design`'s Ownership check: `No trigger`
or its triggered read and selected default or accepted override. Independent
brief review assesses honesty, Value owner, consumers, reversibility and cost;
the validator checks non-placeholder content only. The fixed first-shipping
release boundary preserves an exact revision with trusted pre-release approval
evidence, until its next revision; it never grants or restores readiness.
The validator reports that exemption in its versioned result.

Category content is `bug` or `enhancement`. The validator reports differences
between it and the issue's `type:` labels as classification discrepancies,
without making label repair a validity or readiness gate. Empty content,
template comments, empty task list items, GitHub's `_No response_`, `TBD`, `TODO` and bracketed prompts such as
`[describe the bug]` are placeholders. Heading level, heading style and the
casing of the heading and field names do not matter, and the workflow also
accepts the disclaimer emphasized with `_` or without the blank line before
the heading. Contract syntax inside code or HTML comments is example content,
not part of the brief.

In body mode, place `## Original request` at the end, after any disclosure
footer, preserving the reporter's original text verbatim exactly once through
every revision. Reuse a correctly preserved original; missing or ambiguous
original input holds body conversion. Capture
intake author/writer proof before overwriting the body. A factory's configured
author posts a separate exact-revision attestation; app authorship or a copied
marker alone never authorizes readiness. The validator verifies durable
publication proof, the matching notice and the current ready event; authorized
person review remains available. Retain cutoff, selection and retirement facts
outside replaceable issue text/feedback across deletion, reopen and upgrades.
