# Architecture decisions

This directory records, in numbered brief entries, the decisions whose reversal
has meaningful cost, whose rationale would otherwise be surprising, and which
involve real alternatives.

- [Manage shared skills through standards releases](0001-manage-shared-skills-through-standards-releases.md):
  the source owns pinned snapshots of the upstream skills and distributes their
  updates through its releases; ADR 0018 narrows them to workflow skills.
- [Squash reviewed changes into the default branch](0002-squash-reviewed-changes.md):
  Conventional Commit titles and squash merges that keep the reviewed title and
  description as the final message.
- [Follow the product's release versioning convention](0003-follow-product-release-versioning.md):
  Semantic Versioning, with compatibility judged by the adopting repository's
  conformance and workflow.
- [Adopt published releases of this source](0004-adopt-published-releases-of-this-source.md):
  Repo Canon adopts its own standards from a published release through the
  public CLI, never from its working tree; ADR 0017 replaces its `complete`
  profile.
- [Require an open-ended minimum CLI version](0005-require-an-open-ended-minimum-cli-version.md):
  the required CLI names the oldest validated version with no upper bound.
- [Keep point-in-time records with the event they record](0006-keep-point-in-time-records-with-their-event.md):
  documentation holds maintained material only, and records stay with their
  pull request, release, or CI run.
- [Keep superseded ADRs](0007-keep-superseded-adrs.md): amend recurring decisions
  in place, keep the reason for a reversal with the current decision, and
  preserve cited ADR addresses as pointers after full replacement.
- [Install skill setup files verbatim from upstream seeds](0008-install-skill-setup-files-verbatim-from-upstream-seeds.md):
  the issue tracker, triage label, and domain configurations are the vendored
  upstream setup seeds, installed byte for byte; ADR 0016 moves Repo Canon's
  file rules out of the contribution guide, and ADR 0028 makes them owned files.
- [Enforce documentation rules as checks](0009-enforce-documentation-rules-as-checks.md):
  the documentation check enforces the index entry form, one index per
  document, the development guide's order, and scope coverage; ADR 0016 moves
  the rules' one statement to installed rules, and ADR 0022 proves scope
  coverage only in runs.
- [Carry delivery rules in the environment and keep skills short](0010-carry-delivery-rules-in-the-environment.md):
  the contribution guide and one `AGENTS.md` line carry delivery, the delivery
  skill is deleted, and the short `babysit` skill takes a pull request to its
  merge; ADR 0042 amends its `AGENTS.md` line and ADR 0043 moves the delivery
  procedure to the delivery rules.
- [Ship the factory with the standard](0011-ship-the-factory-with-the-standard.md):
  every adopting repository carries `.sandcastle/`, which replaces orchestrator
  prompts, and labels choose each run's mode and model; its run-mode selection
  is superseded by ADR 0012, its every-adopter install by ADR 0017, and the
  rest by ADRs 0013 and 0014.
- [Run each ticket of a specification as its own factory run](0012-run-each-ticket-as-its-own-factory-run.md):
  every factory run is a direct run, a parent never runs, and its readiness
  releases its tickets, each on its own model label; its fixed prompt and
  `model:` prefix are superseded by ADR 0014.
- [Install the factory on the host from its own releases](0013-install-the-factory-on-the-host-from-its-own-releases.md):
  the factory is released from `factory/` under its own versions, one process
  on a host runs an auto-updating major for all its repositories, and a
  repository carries only `.factory/`; ADR 0020 moves it to its own
  repository.
- [Name every factory convention in configuration](0014-name-every-factory-convention-in-configuration.md):
  the repository's factory configuration names its labels and prompt with no
  defaults, and the factory checks readiness against roles the host names;
  ADR 0033 supersedes repository ownership of the exact configuration's values;
  ADR 0057 amends its readiness check to the validator's grant verdict.
- [Configure the pull request reviewer as repository data](0015-configure-the-pull-request-reviewer-as-repository-data.md):
  an optional data file names the reviewer `babysit` waits for, and its absence
  means no reviewer.
- [Keep requirements in installed rules, and use skills as methods](0016-keep-requirements-in-installed-rules.md):
  requirements live in installed rules that checks and assessments cite, and
  installed skills, pinned upstream ones included, never define them; ADR 0028
  supersedes its override and fork consequences, ADR 0043 amends it, and ADR
  0062 limits it to requirements on files.
- [Make the factory an optional profile](0017-make-the-factory-an-optional-profile.md):
  a standard profile for every adopting repository and a factory profile that
  adds the factory's repository files; ADR 0027 adds a workbench profile.
- [Install only workflow skills](0018-install-only-workflow-skills.md): the
  standard installs skills that the workflow relies on, and people install
  personal skills for themselves.
- [Fork a pinned skill when its overrides outgrow it](0019-fork-a-pinned-skill-when-its-overrides-outgrow-it.md):
  pointer to ADR 0028 and the last full revision of the former override
  threshold.
- [Release the factory from its own repository](0020-release-the-factory-from-its-own-repository.md):
  Scriptorium moved with its history to `lutzseverino/scriptorium`, while Repo
  Canon keeps the factory profile, the boundary terms, and the published
  `scriptorium-v1.0.0` to `scriptorium-v1.0.5` releases.
- [Route triage by where its uncertainty lies](0021-route-triage-by-where-its-uncertainty-lies.md):
  research and independent acceptance for code-bound requests, a grilling
  session with the owner before the brief for intent-bound ones, and a Repo
  Canon fork of `triage` to carry the method; ADR 0025 amends its
  intent-bound path.
- [Prove documentation scope coverage only in runs](0022-prove-documentation-scope-coverage-only-in-runs.md):
  between runs the confirmed scope is frozen, so the documentation check
  reports no scope-membership correction when invoked as `check`, and the next
  update brings new documents into scope.
- [Reach the hosting platform through Postern](0023-reach-the-hosting-platform-through-postern.md):
  an independent package supplies four ports and platform facts, while consumer
  policy, platform choice, distribution and timing guarantees stay explicit.
- [Scope each stack to the Projects that use it](0024-scope-each-stack-to-the-projects-that-use-it.md):
  opt-in stacks are discovered declarations scoped per Project, starting with
  the recommended `typescript-node` tools while installation waits for optional discovery;
  ADR 0026 amends its decisions 4 and 11, which waited for the web stack.
- [Infer cited intent and route owner questions through one inbox](0025-infer-cited-intent-and-route-owner-questions-through-one-inbox.md):
  the orchestrating agent answers intent it can cite and that does not outlive
  the work, a grill with the owner drafts the other briefs it accepts, and
  owner-only questions reach the owner only through its decision inbox. Its
  writer rule is superseded for the factory's triage run by ADR 0030, and
  `factory:needs-input` by ADR 0031. ADR 0041 supersedes its decision boundary
  and veto reporting; ADR 0043 supersedes its grill-publication assignment.
- [Add the typescript-astro and typescript-vite stacks](0026-add-the-typescript-astro-and-typescript-vite-stacks.md):
  Sites use Astro and Apps use Vite with React, as two stacks over shared web
  rules with oxlint, Prettier, pnpm and shadcn, amending ADR 0024.
- [Give the workbench its own profile](0027-give-the-workbench-its-own-profile.md):
  the owner's workbench adopts only the workflow skills and the
  files they need to run, with no rules, CI or branch requirements, and
  commits its updates directly.
- [Own every workflow skill, reconciled with its upstream base](0028-own-every-workflow-skill-reconciled-with-its-upstream-base.md):
  every workflow skill and skill setup file is Repo Canon's own, and each one
  taken from upstream records its upstream base and takes upstream updates by a
  three-way merge, superseding ADR 0019 and ADR 0008's verbatim rule.
  ADR 0056 amends its standalone promise to include command runtime.
- [Make the validator's posted result the only contract decision](0029-make-the-validators-posted-result-the-only-contract-decision.md):
  the issue-contract validator alone decides contracts and readiness and posts
  a versioned result, which the factory checks against platform facts without
  interpreting the contract itself; ADR 0035's prepared-mode selection
  amendment supersedes its category-dependent selection, validity and
  readiness rule, and ADR 0057 amends it with the v5 grant verdict.
- [Let the factory's triage run accept its own brief](0030-let-factory-triage-accept-its-own-brief.md):
  the factory's triage run writes and accepts the brief for an issue it did
  not write, and the review run's Spec review is the independent check; ADR
  0053 extends it to a direct contract the run reviewed.
- [Name labels by family](0031-name-labels-by-family.md): `state:`, `gate:`,
  `factory:`, `type:`, `priority:` and `model:` families, with one workflow
  state naming whom an issue waits on; ADR 0057 lets readiness sit beside a
  stop.
- [Test behaviour and structure, not wording](0032-test-behaviour-and-structure-not-wording.md):
  tests check code behaviour and file structure, never the wording of rules,
  skills or documents; license notices are compared byte for byte.
- [Give every value one value owner](0033-give-every-value-one-value-owner.md):
  each value lives only in its value owner's file: exact files hold the
  standard's values, repository-owned files the repository's, host
  configuration the host's, and labels the issue's; amended by ADR 0047.
- [Choose where checks run at adoption](0034-choose-where-checks-run-at-adoption.md):
  `github`, `runner` or `self-reported`, chosen in the selection, one check
  command, and the merge gate enforced by Repo Canon's tooling; amended by ADR 0054.
- [Keep the implementation contract in the issue body](0035-keep-the-implementation-contract-in-the-issue-body.md):
  triage writes the Agent Brief over the body and keeps the original request.
- [Launch hand stages with identifiers only](0036-launch-hand-stages-with-identifiers-only.md):
  the identifier-only launch shape stands. ADR 0040 superseded the original
  assignment of launches and intake model labels, and ADR 0055 records the
  retirement of the watch-only model.
- [Act in repositories only through launches](0037-act-in-repositories-only-through-launches.md):
  the original launch-only arrangement was superseded by ADR 0040. ADR 0055
  records the retirement of that watch-only model.
- [Exempt genuine Dependabot pull requests from the body sections](0038-exempt-genuine-dependabot-pull-requests-from-body-sections.md):
  the metadata validator skips the four body sections only for a trusted
  `dependabot[bot]` author; title, breaking-change and attribution checks stay.
- [Own pull-request text checks and retire others before adoption](0039-own-pull-request-text-checks-and-retire-others-before-adoption.md):
  Canon's metadata contract is the only pull-request text policy; adoption stops
  until a prerequisite pull request removes every other such check.
- [Watch instead of launching; a factory session performs the factory gaps](0040-watch-instead-of-launching.md):
  pointer to the watch-only model's retirement in ADR 0055 and to the last
  full revision.
- [Answer in the owner's place except reserved decisions, by one bundled operating model](0041-answer-in-the-owners-place-except-reserved-decisions.md):
  the skill holds decision rights, principles and format; the workbench holds
  only owner values and decision records; its decision boundary, end of veto
  lists and bundled operating model are superseded by ADR 0055. Plan approval
  and approval reuse, and `state:owner` for what only the maintainer can decide,
  still hold.
- [Keep agent guidance a stable map](0042-keep-agent-guidance-a-stable-map.md):
  `AGENTS.md` stays a short map to the files that govern work, including
  installed rules. Under ADR 0058 one entry points to the `front-door` skill.
- [Keep the contribution guide for contributors, and process in planning and delivery rules](0043-keep-the-contribution-guide-for-contributors.md):
  the guide is role-worded contribution help; planning and delivery rules hold
  the process; amends ADR 0016. ADR 0062 moves that process into skills.
- [Lead every message with its outcome](0044-lead-every-message-with-its-outcome.md):
  a lead line first, the AI disclosure in a footer, notes collapsed behind a
  summary line, links instead of copies, and reviews as a verdict line and one
  findings table.
- [Check supersession and footprint at readiness, not by hand](0045-check-supersession-and-footprint-at-readiness.md):
  contracts name what they supersede, add and delete; readiness waits for
  every superseded issue's fate, and the pull request checks declared
  deletions.
- [Start owner-facing work; the factory session is a bridge with removal conditions](0046-start-owner-facing-work-and-bridge-factory-gaps.md):
  pointer to the factory-session bridge's retirement in ADR 0055 and to the
  last full revision.
- [Read nothing Scriptorium owns](0047-read-nothing-scriptorium-owns.md):
  Repo Canon's scripts use its own labels and contract sections, and
  Scriptorium owns the formats of its configuration, model policy and footer;
  amends ADR 0033.
- [Budget the computed read set, not files' lines](0048-budget-the-computed-read-set.md):
  bytes over what each entry-point skill makes an agent read, against the
  base branch; its wait-script and records-module decisions are superseded by
  #1215's `workbench` script. ADR 0056 adds per-file word ceilings and
  extends the byte ratchet to every owned skill.
- [Show one-way changes as animatics in the pull request body](0049-show-one-way-changes-as-animatics.md):
  a one-way change's pull request body carries a narrated video made with the
  owned `animatic` skill, enforced by the pull request metadata check; the
  voice stays at upstream's defaults and the upload credential comes from
  whoever runs the work.
- [Answer a stop by applying the issue's next state](0050-answer-a-stop-by-applying-the-issues-next-state.md):
  one act returns every factory stop, and a comment alone starts nothing;
  superseded by ADR 0057.
- [Carry a request whose fate a record settles](0051-carry-a-request-whose-fate-a-record-settles.md):
  `state:carried` cites the carrier, mentions nobody, and the orchestrating
  agent closes what is done.
- [Update a non-overlapping stale base within the attempt](0052-update-a-non-overlapping-stale-base-within-the-attempt.md):
  bounded further branch updates when the advance is not overlapping, with
  checks only for an unchanged patch.
- [Let factory triage accept a direct contract it reviewed](0053-let-factory-triage-accept-a-direct-contract-it-reviewed.md):
  a Canon-owned factory review attestation names the run and the exact body
  revision, and the validator approves the factory's readiness after a notice
  names it.
- [Trust the runner account a repository variable names](0054-trust-the-runner-account-a-repository-variable-names.md):
  `accounts.runner` now names the account whose results count at `runner`.
  Readiness at `self-reported` stays with the owner. Amends ADR 0034.
- [Delegate downstream decisions with five maintainer escalation cases](0055-delegate-downstream-decisions-with-five-maintainer-escalations.md):
  the owner approves goals and Done means. Under ADR 0058 the orchestrator
  handles downstream decisions. Retains the recorded fates of ADRs 0040 and 0046.
- [Cap each skill file and ship its command runtime](0056-cap-each-skill-file-and-ship-its-command-runtime.md):
  a per-file word guard supplements the all-skills byte ratchet; standalone
  installations ship command runtime and startup failures stop; amends
  ADRs 0048 and 0028.
- [Bind readiness to a durable grant](0057-bind-readiness-to-a-durable-grant.md):
  the validator publishes a revision-bound grant with zero label writes.
  Live stops hold work while the grant stays current. Supersedes ADR 0050
  and amends ADRs 0014, 0029 and 0031.
- [Give requests one front door](0058-give-requests-one-front-door.md):
  the `front-door` skill decides how to react to what the owner asks in every
  profile. Questions and assigned work don't pass through it.
- [Separate review from delivery](0059-separate-review-from-delivery.md):
  one reviewer advises, babysit delivers and the owner can request a council.
- [Share skills across profiles](0060-share-skills-across-profiles.md):
  adoption supplies each skill's dependencies and text growth is checked
  where the text lives. Amends ADRs 0028, 0048 and 0056.
- [Unify grilling and repository creation](0061-unify-grilling-and-repository-creation.md):
  one interview records decisions and publishes on request. Creation always
  adopts standards and continues through the new project's instructions.
- [Keep working rules in skills](0062-keep-working-rules-in-skills.md):
  each job's rules live in the skill for that job, setup lives in adoption
  guidance, and installed rules cover files only.
- [Install with the small Repo Standards](0063-install-with-the-small-repo-standards.md):
  one list of files per profile, rules beside a skill, and plain scripts for
  the documentation check and GitHub setup.
