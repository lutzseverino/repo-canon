# Repo Canon

Language for the documentation and contribution conventions selected by this
standards source.

## Language

**Repository README**:
The repository's top-level introduction and starting point for its readers.
_Avoid_: Project README when referring to the repository-wide document

**Project**:
A maintained application of any kind, service, library, or tool with its own
responsibility and development commands, including an internal workspace
package or a maintained workspace root package alongside its members. A Site
or an App is a web Project.
_Avoid_: Any directory, fixture, generated output, shared-only workspace configuration

**Stack**:
The named set of development tools, each at an exact major version, that a
Project uses, such as its package manager, runtime, compiler, linter, formatter
and test runner; a Project uses at most one. [Stacks](docs/usage/stacks.md)
describes their scope and membership.
_Avoid_: Stack profile, stack choice, framework

**Site**:
A web Project whose pages are built ahead of time from content or build-time
data, with interactive islands at most.

**App**:
A web Project whose interface is rendered in the browser by client-side code
that owns its routing and state, together with the web packages in its
workspace that only Apps use.

**Project README**:
The developer-facing introduction to one project within a monorepo.
_Avoid_: Repository README when referring to a component document

**Documentation root**:
A directory designated to hold categorized documentation: the repository's
`docs`, or another directory, such as a project's own, that the confirmed
documentation scope identifies as a root. A documentation root never lies
inside another.
_Avoid_: Docs folder, documentation directory when referring to the root

**Documentation category**:
One of the fixed top-level groupings under a documentation root: `usage`,
`development`, `adr`, or `agents`.
_Avoid_: Section, documentation type

**Documentation index**:
The README of a documentation root or of a directory under it, which states the
directory's purpose and lists its entries.
_Avoid_: Table of contents, listing page

**Skill setup file**:
A file the installed skills read as their per-repository configuration, owned
by Repo Canon and reconciled with an upstream setup seed as its upstream base.
_Avoid_: Agent docs, tracker guidance

**Implementation contract**:
The scope and acceptance criteria selected for an issue. A direct
specification or ticket lives in the body. A triaged request uses the
selected Agent Brief in the body or a comment, as the
[validator](docs/development/issue-contract-validation.md) reports.
_Avoid_: Intake report, any comment, inferred scope

**Live acceptance**:
The recorded evidence that a deployed change behaves on the live system as its
implementation contract says. A merge never establishes it.
_Avoid_: Deployed, merged, done

**Intake**:
A filed request awaiting [triage](.agents/skills/triage/SKILL.md).
_Avoid_: Idea capture, backlog grooming

**Front door**:
The [`front-door`](.agents/skills/front-door/SKILL.md) skill, which decides how
to react to what the owner asks for. Questions and assigned work don't pass through it.
_Avoid_: Start section, entry skill

**Code-bound request**:
An intake request whose expected result is clear and whose remaining questions
the code, logs, or a reproduction can answer.
_Avoid_: Bug, when meaning the triage path

**Intent-bound request**:
A request that requires a choice about policy, intent or a trade-off,
whatever its category label. See [the triage decision](docs/adr/0021-route-triage-by-where-its-uncertainty-lies.md).
_Avoid_: Feature request, when meaning the triage path

**Orchestrator**:
The owner's conversation while it acts as their delegated agent. It decides
what the owner hasn't reserved, checks the result and gives one closing reply.
See [`front-door`](.agents/skills/front-door/SKILL.md).
_Avoid_: Factory, factory session, triager

**Reserved decision**:
A choice the [`front-door`](.agents/skills/front-door/SKILL.md) skill keeps
with the owner, even when the orchestrator runs the work.
_Avoid_: Every grill question; every persistent implementation choice

**Inferred intent**:
An answer a triager can justify under the
[inference test](.agents/skills/triage/SKILL.md#inference-test), stated as
behavior in the Agent Brief and cited with a date in triage notes.
_Avoid_: Assumption, every delegated agent decision

**Specification**:
The issue recording decisions, in the repository most of its work
touches, parent of the tickets that deliver it.
A specification spanning repositories holds only what crosses them: the
interfaces between its tickets, their order and the shared decisions; each
repository's internals live in its own ticket.
_Avoid_: Spec file, draft brief

**Factory gap**:
Work a repository's factory cannot run, such as a disabled stage.
The [factory skill](.agents/skills/factory/SKILL.md) explains hand delivery.
_Avoid_: Manual override, workaround

**Fate**:
The recorded outcome, posted on an open issue, of a newer decision that
supersedes what the issue was written against: closed as superseded,
rescoped, or kept with a one-line reason.
_Avoid_: Outcome note, reconciliation

**Footprint**:
What a contract declares it supersedes, by ADR and issue, and what it adds and
deletes, as durable surfaces (skills and their references, labels,
configuration keys, record kinds) rather than file paths.
_Avoid_: Touches, file list

**Read set**:
The Markdown counted for one owned skill, including references and
excluding credits and licenses. The [size check](scripts/read-set.mjs)
measures rules, AGENTS.md and CONTRIBUTING.md separately.
_Avoid_: Context, line count

**Workbench**:
An optional private Git repository outside project checkouts. With
`scriptorium`, the [orchestrator](.agents/skills/orchestrate/SKILL.md) reads
Direction and Delegation in its `index.md` when present. Its own `AGENTS.md`
governs entry.
_Avoid_: Notes, memory

**Readiness**:
The reviewed state of an implementation contract considered sufficiently
specified for work. See
[Grant readiness](.agents/skills/triage/ACCEPT.md#grant-readiness).
_Avoid_: Passing structural validation

**Factory**:
The unattended service, installed once on a host, that takes issues from its
configured repositories through run kinds to merged pull requests. It is a
product of its own, separate from Repo Canon and Repository Standards. See
the [`factory`](.agents/skills/factory/SKILL.md) skill for its operation.
_Avoid_: Pipeline, orchestrator

**Run kind**:
One of the factory's three kinds of run, triage, implement and review, each
turned on per repository and running the skill its factory configuration maps
to it.
_Avoid_: Stage, phase, mode

**Workflow state**:
A `state:` label indicating readiness or what holds an issue.
A live stop can coexist with `state:ready` and prevent work while a
[grant](docs/development/issue-contract-v5.md#eligibility) remains current.
_Avoid_: Status label, needs-input

**Carried request**:
An open request whose fate another record or ticket already settles, such as
the change that implemented it, the issue it duplicates, the rejection it
repeats, or the ticket whose pull request closes it, and which waits on that
carrier rather than on the owner.
_Avoid_: Covered request, held request

**Overlapping advance**:
A move of the default branch, after a pull request's branch update, that
changes a path the pull request changes or does not merge cleanly with its
head.
_Avoid_: Conflict, when the merge is clean

**Owner gate**:
A `gate:` label the owner, or a grill at the owner's request, sets before the
work, which stops the factory at ready-to-merge until the owner clears it; it
never asks for a manual merge.
_Avoid_: Owner review, ready-for-human, approval pause

**Outside reporter**:
The author of an issue who is neither the owner nor an agent working in the
owner's environment, and so may hold a fact no agent can reach.
_Avoid_: Reporter, when meaning the owner or the factory

**Frontier**:
In [grilling](.agents/skills/grilling/SKILL.md), the questions whose
prerequisites are settled. In the factory, the issues eligible for pickup,
including work whose merge an owner gate holds.
_Avoid_: Backlog, queue

**Host configuration**:
The factory operator's settings for a host, including repositories,
providers, models, model guidance and capacity.
_Avoid_: Factory settings, environment

**Model guidance**:
The host owner's short statement of which work a model in the host's catalog
suits. [Triage](.agents/skills/triage/ACCEPT.md#factory-labels) uses this
guidance to select a model for a ticket.
_Avoid_: Model profile, model card

**Narrower model**:
A model the host configuration declares suits a subset of the work another
model in its catalog suits. Each pair is declared independently, without a model
ranking or permission to replace a selected issue model.
_Avoid_: Weaker model, cheaper model, lower-ranked model

**Factory configuration**:
The repository's mapping of run kinds to skills and arguments, with the
labels, model label prefix and result accounts the factory uses.
_Avoid_: Factory settings, host configuration, model policy

**Value owner**:
The one party that chooses a value, whether the standard, the repository, the
host or the issue, and whose own file is the only place the value lives.
_Avoid_: Owner, when meaning the party rather than the person; authority

**Ownership check**:
The question asked of a change that adds or moves a value, configuration kind,
variant, or file, or that edits vendored code or crosses a repository or host:
who the value owner is, how many consumers there are, whether it can be
reversed, and what it costs now and to carry.
_Avoid_: Owner-and-seam check, owner check

**Deferred seam**:
A seam judged possible but not yet built, recorded where the code would hold
it together with its count of consumers.
_Avoid_: Door, TODO

**Hosting platform**:
The service that hosts a repository and its collaboration features, including
issues, pull requests and releases; platform is the short form.
_Avoid_: Forge

**Platform adapter**:
The implementation of the hosting platform package's ports for one platform,
reporting that platform's facts and available capabilities.
_Avoid_: Platform policy, general API client

**Pull request**:
A proposed branch change submitted for review and merge into a repository;
GitLab calls it a merge request.
_Avoid_: Change request

**Review**:
One independent assessment of a proposal or change. The reviewer advises
on design and correctness. The caller decides what to do. The factory's
review run also owns delivery through `babysit`.
_Avoid_: Approval, merge permission

**Studio**:
A piece of work the owner requests by name and steers. Fresh reviewers score
it in rounds until every category reaches the target.
_Avoid_: Factory review, panel vote

**Pull request reviewer**:
An optional external account whose response the delivery agent checks
under the repository's [review policy](guidance/github-repository-configuration.md#pull-request-reviewer).
[Wait](.agents/skills/babysit/COMMANDS.md#wait) can allow delivery without a response.
_Avoid_: Codex, when meaning the role; review bot

**One-way change**:
A pull request's change that cannot be walked back once it merges, such as a
destructive action or a hard-to-reverse decision. Its Merge Danger names the
door one-way.
_Avoid_: Breaking change, when meaning this; risky change

**Lead line**:
The first visible line of a message an agent or the factory posts: its state or
verdict behind a status marker, and who must act when a person must. A message
whose lead line names nobody needs nobody.
_Avoid_: Headline, TL;DR, disclaimer line

**Direct change**:
A change made without a ticket, at the maintainer's request in a thread or as
a minor correction.
_Avoid_: Untracked work, issue exemption

**Source acceptance**:
The reviewed conclusion that a specific version of the standards source meets
its agreed requirements and has the required supporting evidence.
_Avoid_: Publication, successful adoption in every repository

**Source publication**:
Making an accepted standards source available as a permanent version that
adopting maintainers can select.
_Avoid_: Source acceptance, adoption

**Rules**:
The installed, human-readable statement of what a standard requires of a file
or a repository area, which its checks and assessments cite. How to do a job
is in the skill for that job. Rules outlast the
adoption run that installs them.
_Avoid_: Guidance, when meaning lasting requirements; skill instructions

**Contribution guide**:
`CONTRIBUTING.md`, the shared requirements for people and agents contributing
to the repository, from filing issues through delivery.
_Avoid_: Process manual, agent instructions

**Agent guidance**:
The short map in `AGENTS.md`. Each entry points to the file to read at that
point in the work.
_Avoid_: Agent rules, standing rules

**Adoption guidance**:
A standard's one-time instructions for an adoption or update run, such as a
migration, a question for the maintainer, or how to assess a declaration. It
is kept with the run's inputs and never installed as rules.
_Avoid_: Guidance, when meaning rules

**Workflow skill**:
A skill that teaches a job and its working rules. Repo Canon installs it
because the shared workflow relies on its output or another skill, rule or
check depends on it.
_Avoid_: Installed skill, rule, policy

**Owned skill**:
A workflow skill Repo Canon publishes as its own, either written for it or
taken from an upstream skill and reconciled with that skill's upstream base.
Every workflow skill is an owned skill.
_Avoid_: Fork, patched skill, pinned skill

**Upstream base**:
The upstream snapshot an owned skill was last reconciled with, kept unedited
as the reference for the next upstream update.
_Avoid_: Pin, vendored copy

**Personal skill**:
A skill whose output serves only the person using it, such as a lesson or a
questionnaire, even when that file is written inside a repository. A person
installs it for themselves; the standard does not.
_Avoid_: Optional skill

**Remote setup**:
The part of adoption that changes the hosting platform's settings for the
repository, such as its labels and merge rules. It can be deferred, so that
adoption completes locally without it.
_Avoid_: GitHub setup, fixes, when meaning only the remote part

**Entry document**:
A first document a newcomer reads: the Repository README and the root usage
index.
_Avoid_: Landing page, front page

**Standard profile**:
The project conventions, skills and automation available without a factory.
[The two installers](docs/adr/0063-install-with-the-small-repo-standards.md)
differ in how they apply them.
_Avoid_: Complete profile, base profile

**Factory profile**:
The Repo Standards 13 profile that extends the standard profile with
the files and setup a factory needs to serve the repository.
_Avoid_: Factory add-on, factory overlay

**Workbench profile**:
The profile of Repo Canon for a workbench: workflow skills and their runtime
and license files, without repository rules or CI. See the
[profile guide](docs/usage/adopt-repo-canon.md#choose-a-profile) for its contents and the
[adoption guide](docs/usage/adopt-repo-canon.md#ask-for-work) for updates.
_Avoid_: Orchestrator profile

**Adoption**:
Applying Repo Canon to a repository. Repo Standards 13 records a run
against confirmed scope. The small installer leaves the changes for Git review.
_Avoid_: Publication, copying shared files

**Check location**:
Where a repository's required checks run, chosen at adoption: GitHub's hosted
runners, a runner the repository names, or self-reported.
_Avoid_: Runner variable, CI mode

**Independent check**:
A required check run on the pushed head by a process the authoring agent does
not control.
_Avoid_: Local run, worker's check

**Self-reported check**:
A required check the authoring agent ran on its own and reported in the pull
request, which the review run repeats before merging.
_Avoid_: Unchecked, skipped checks

**Review rerun**:
The review run's repetition of the one check command on a self-reported pull
request's exact head, posted as the commit status merge requires there.
_Avoid_: Second run, re-check, reviewer's tests

**Plan-gated requirement**:
A source requirement that a hosting platform offers only for some repository
plans or visibilities. Adoption satisfies it wherever the platform offers it;
where it does not, the requirement is unavailable rather than optional.
_Avoid_: Optional requirement, exception, waiver

**Adopting repository**:
A repository that applies a selected Repo Canon release through adoption.
_Avoid_: Adopting project

**Point-in-time record**:
An account of one release, adoption, validation run, or exercise as it stood
when that event happened, which is not kept current afterward.
_Avoid_: Evidence directory, documentation evidence, acceptance results

**Breaking standards change**:
A change that makes a previously conforming repository require new mandatory
migration work or an incompatible workflow change to remain conforming.
_Avoid_: Only changes that break the adopting application's runtime

**Self-adoption**:
The [former practice](docs/adr/0004-adopt-published-releases-of-this-source.md)
of installing a published Repo Canon release in its own repository.
_Avoid_: Re-adoption, adopting the working tree, dogfooding, source validation
