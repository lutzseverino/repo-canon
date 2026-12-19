# Release procedure

This procedure prepares, publishes, and verifies a Repo Canon release in one
pull request. [Release versioning](../usage/versioning.md) decides the version
number, and the notes it describes are written here.

## Released bytes and reviewed diff

The source inputs are `standards.yaml` and every path its declarations select:
exact files, guidance, rules, discovery, operation scripts and resources, and the
complete directories of skill declarations. The Repository README is a
contextual target, not an input. Documentation, tests, fixtures, and CI are
not inputs either.

The commit of the annotated release tag identifies the released bytes. No
separate closure file records them. The same tag publishes the owned skills for
installation without adoption, as one bundle at `.agents/skills/`: each skill
declaration installs from `.agents/skills/<name>`, which
`node scripts/upstream-bases.mjs check` enforces, so the path is the same at
every release tag. The [usage guide](../usage/install-skills.md) gives the
install command. The reviewed diff is the diff from the
previous release tag over the source inputs. The previous release is the newest
published stable release, so a tag that was pushed but never published is never
the previous release. Install the public CLI at the
required minimum version outside the checkout, as the
[source profile](source-profile.md#executable-prerequisites) describes, and
point `REPO_STANDARDS_PREFIX` at its prefix. With the release tags fetched,
list the inputs and show the diff from the previous release tag:

```sh
export REPO_STANDARDS_PREFIX="$cli_prefix"
previous_tag=$(gh release list --exclude-drafts --exclude-pre-releases \
  --limit 1 --json tagName --jq '.[0].tagName')
pnpm run release:inputs "$previous_tag"
```

`release:inputs` validates the checked-out commit and the previous tag with
`source validate --json`, then lists the paths that the resolved declarations
of every profile select. The list comes from the release candidate, so commit
the candidate first. The script also lists the inputs that the previous tag
selected and the candidate no longer does, and includes them in the diff stat;
review those removed paths too.

## When selected bytes change

Any change to a source input creates a new source identity. When the reviewed
diff is not empty, the release requires all of the following:

- Whole-source review. Review covers the whole source, every source input, not
  only the diff.
- External full-file review of every installed runtime script changed since
  the previous release. Follow the coverage and evidence requirements below
  alongside whole-source review.
- Validation of every profile. The public CLI at the required minimum version
  runs `source validate` without filtering and returns `valid: true` with no
  errors.
- Applicable fixture and skill proof at the release pin, following
  [exercise coverage and reuse](#exercise-coverage-at-the-release-pin).
  Changed operations, resources and owned skills, including upstream
  reconciliations, establish changed-behavior coverage in their changing PR.
  Keep operation fixtures and the skill builders' copied shared guidance
  current and passing; reuse matching proof and rerun affected cases when
  their relevant inputs change or cannot be verified.

Changes outside the source inputs do not require this, because they do not
change what adopters receive.

### Exercise coverage at the release pin

Changed-behavior coverage belongs to the changing PR and receives independent
review before merge. Follow the [skill exercise procedure](skill-exercises.md)
for case selection, cheap deterministic regressions and prerequisites before
costly sessions. At release, inventory each applicable case in the existing
release PR, linking its changing PR and proof. Include integration risks from
combining changes, even when individual skill bytes match earlier proof.

For each case, record the original revision, evidence type, observed outcome
and evidence link, then a comparison with the full release pin. Compare:

- relevant behavior and acceptance checkpoints;
- skill and runtime bytes, including imported and shared helpers;
- copied guidance and scenario, fixture and harness inputs;
- environment and tool versions, trust and credential conditions; and
- integration context, including callers and interactions with other changes.

Use the existing fixture manifests, file hashes and skill-directory digests
where available. A matching skill digest alone does not establish applicability:
record relevant inputs outside the manifest and how they were verified too.
Distinguish fixture preparation, deterministic check results and observed agent
sessions; none can be reported as another kind of proof.

Give every case a **reuse**, **rerun** or **unrun** disposition with a reason.
Reuse names the matching inputs and original successful result. An unrelated
revision change may preserve proof when that comparison establishes that all
relevant inputs still match. Changed, unknown or mismatched relevant inputs
invalidate affected results and require affected reruns before coverage can be
claimed. Record rerun revisions and outcomes; until performed, a required rerun
is unrun and the release does not ship. Neither smoke selection nor a case's
criticality waives a required rerun. Missing critical proof is a ship blocker.

Run a small integration smoke subset chosen by risk at the release pin. For
each essential live case, explain the integration risk and why cheap checks or
carried evidence cannot establish its outcome. The scenario catalog supplies
checkpoints, not an instruction to rerun every changed skill. The owner sets
the run budget; this procedure establishes no general case or session cap.
The case, session and retry limits in
[#1538's recorded approval](https://github.com/lutzseverino/repo-canon/issues/1538#issuecomment-7843242863)
belong only to that release and are no default for later releases.

### First ship blocker

At the first ship blocker, including a failed prerequisite, failed required
rerun or unavailable critical proof, stop further exercises and shipping.
Record the failing step, revision, outcome and terminal **no-ship** disposition
in the existing release PR (or planning issue before a PR exists). Mark every
later case unrun with the stop reason, preserving earlier outcomes and redacted
evidence. A timeout, interrupted or unavailable session is never a pass.

Wait for active processes and descendants to exit, reconcile the latest login
cache under its shared lock, and settle owned holds under their existing rules;
never release another worker's hold or end a grant the orchestrator owns.
Account for each disposable repository, case home and other owned resource.
Perform authorized cleanup and verify archival where required. Record any
outstanding archival, deletion, hold or cache action with its responsible actor
and next action; incomplete cleanup stays outstanding, never successful.
Preserve the redacted record and apply the explicit cache-retention parameter.

No implicit retry or continuation is authorized. Any separately authorized
recovery follows the applicable failure and recovery rules, retaining this
no-ship record and revalidating affected proof. Exercise reuse and smoke
selection replace no required check, all-profile validation, Factory acceptance,
independent review, or publication, adoption and staged rollout gate.

### External review of changed installed scripts

From the source input inventories and diff above, identify every added or
modified runtime script installed into an adopting repository by any profile,
including imported helpers and vendored runtime code. Map source paths to
installed paths through the declarations. Include renamed scripts at their
candidate paths; review removals in the whole-source review.

Give the external reviewer the full candidate files and an explicit full-file
assignment. The review must cover each script's complete contents and its
runtime contracts, rather than only changed lines. Ordinary pull request diff
review alone does not establish this coverage. Record with the release
candidate, in its pull request:

- the full candidate commit SHA and previous release tag;
- the source and installed paths of every changed script, with its profile or
  profiles, or an explicit statement that none changed;
- the reviewer and links to the full-file review evidence, identifying which
  scripts each review covered, its findings and their resolution.

Keep this evidence associated with the candidate selected for publication.
After a script changes, obtain renewed full-file review of that script at the
new candidate revision and update the coverage record. Carry forward evidence
for unchanged scripts only after verifying their bytes match the reviewed
revision, recording that comparison. The reviewed-byte check before publication
still applies. This additional review preserves whole-source review; it makes
no claim to cover unchanged installed scripts or to find every defect.

## Confirmed defects in shipped installed scripts

Evaluate every confirmed defect in a shipped installed script as a release
candidate, including findings on adopters' installed copies. Link an existing
issue for the defect, or file one in the responsible repository with
`state:triage`: a release candidate is not an observation the
[findings rules](../../rules/planning.md#findings) leave to notes. On that issue,
record:

- the finding and confirmation evidence;
- affected published versions, with evidence for the range and any uncertainty;
- the confirmed correction, linked to its commit or pull request and validation;
- compatibility under [release versioning](../usage/versioning.md), including
  any required migration; and
- adopter impact, including which installed behavior fails and what adoption
  of the correction changes.

Bring this evidence to the owner for a patch-now versus next-ordinary-release
decision through the [owner-question route](../../rules/planning.md#owner-questions).
The orchestrating agent routes the question to its decision inbox. Record the
owner's decision and its source on the issue; follow the applicable handoff
and continuation rules. Neither confirmation nor merging a correction
automatically publishes a release. This policy sets no deadline or severity
threshold.

A selected release follows this entire procedure, including whole-source and
external changed-script review, all-profile validation, applicable fixture and
skill proof under the release-pin comparison and integration smoke above,
reviewed-byte checks, the update check before
publication, immutable publication and published-release verification. A
compatible fix can use a patch version; incompatible work retains its ordinary
required bump. Source merge, publication and installed adoption are separate
stages: adopters receive the correction only through their normal [adoption update](../usage/adopt-repo-canon.md).

### Worked adopter-finding example

Suppose an adopter confirms that an installed helper chooses the wrong GitHub
repository. File or link the defect, reproduce it against the shipped copies,
and record the affected published versions and adopter impact. Confirm the
correction with the focused destination-selection fixtures and link the fix.
If it restores the documented repository selection without requiring migration,
classify it as a compatible fix. Send that evidence through the owner-question
route and record the owner's choice: publish a patch now or include it in the
next ordinary release.

If the owner chooses a patch, prepare the next patch version under the ordinary
versioning rules, unless other included work requires a larger bump. Record
whole-source review and external full-file review of the changed helper at the
candidate revision, pass all-profile validation and the required checks and
applicable fixture/exercise proof and integration smoke, stopping at the first
ship blocker, then publish and verify as below, including the
reviewed-byte comparison and update from the previous release. Keep existing
tags immutable. The adopter then updates through `adopt`, validates the newly
installed helper and its repository-owned callers, and delivers that adoption.
Merging the source fix or publishing its release alone has not updated that
adopter's installed copy. This example prescribes future handling, not a
release decision or publication claim for an existing defect.

## Prepare the release pull request

Choose the stable release tag and prepare it in the release PR:

```sh
pnpm run release:prepare "$version"
```

This pins the first shipping Seams tag in the standard-owned distributed
validator; later preparations retain that original tag. Include this source edit
in the reviewed release inputs. `release:check-merge` refuses an unprepared
boundary, so it cannot pass the publication sequence below with a null pin.
There is no separate release receipt or adopter-selected cutover configuration.
The validator resolves the pinned annotated tag's source commit and the ordinary
GitHub release's first `published_at` at evaluation. Before publication or on a
failed/mismatched resolution it leaves labels and feedback untouched with an
unresolved-boundary diagnostic. Never move or republish that boundary.

`release:verify` resolves the same public identity, checks the first tag against
the release commit (or its ancestry for later releases), and prints its exact
tag, full commit and first-publication UTC timestamp. Retain that output in the
verified release notes with the normal verification evidence. Before adoption,
prepare downstream readers for the [v3 exemption result](issue-contract-validation.md#exemption-result-v3).
The first shipping release's migration notes explain that exact pre-cutover
approved revisions stay eligible without bulk renewal, while their next actual
revision requires Seams; current readiness and authorization rules still apply.

Each release is one pull request into `main`, and nothing is committed for the
release after it merges. It carries the changes the release itself needs, such
as documents that name a moved required CLI version, and it closes the issue
that plans the release. The Repository README and the
[adoption guide](../usage/adopt-repo-canon.md) name no Repo Canon version,
because `adopt` offers the published releases, so a release needs no change to
them. The version-agreement test in `pnpm test` fails when either names a Repo
Canon version or the Repository README names a CLI version, and until the CLI
version named in the adoption guide, CI, the [development guide](README.md), the
[source profile](source-profile.md), and the
[authoring notes](../../authoring-notes.md), plus the toolchain image's
`.scriptorium/Dockerfile`, equals the floor of the `requires` minimum in
`standards.yaml`.

Open the release PR with the configured `labels.releaseHold` label from
`.scriptorium/config.json` (Repo Canon uses `factory:release-hold`), for example
by passing `--label factory:release-hold` to `gh pr create`. Keep that label
on the PR until it merges or closes, and confirm it is present immediately
before merging. Factory-profile label setup provisions it.

Two layers hold other merges: a serving Scriptorium release containing
[lutzseverino/scriptorium#77](https://github.com/lutzseverino/scriptorium/issues/77)
holds the factory's merge relaunches; babysit independently checks other open
labelled PRs immediately before every merge write, including when a release
PR opens mid-run. Its exit `9` leaves the held PR open until the hold ends;
the release PR never holds itself. Upgrade older hosts before adopting the
configuration: they pause a repository that declares the unknown key.

Title it `<type>: release vX.Y.Z`. The type follows the release's
classification under [release versioning](../usage/versioning.md). Use the
first that applies:

- `feat!` when the release carries a breaking standards change. As with every
  breaking change, the body explains its impact and migration, which the draft
  release notes do.
- `feat` when it carries a compatible feature.
- `fix` when it carries a compatible fix.
- `chore` when it only raises the required CLI version.

Before requesting review, run the checks the
[development guide](README.md#setup-and-validation) requires and the all-profile
`source validate`.

The pull request body carries the review and validation summary:

- the release version and the previous release tag;
- the reviewed diff, as the changed source input paths from the previous tag
  that `release:inputs` reports;
- the outcomes of the whole-source review, or that the diff is empty;
- the candidate revision, changed installed-script inventory and external
  full-file review evidence described above;
- the CLI version and result of `source validate`, with the profile and
  declaration counts;
- the test results and each applicable exercise's evidence, release-pin
  comparison, reuse/rerun/unrun disposition and smoke-selection reason; and
- the draft release notes.

## Write the release notes

The GitHub release carries the notes; the repository keeps no copy. Draft them
in the release pull request so that they are reviewed with it. Open the draft
with the expected adopter-action line: the CLI's one-line statement of the
update class, contextual work needed, and pending remote setup. Open the
verified notes with the derived adopter-action line that `release:check-update`
printed before publication. If the profiles produce different lines, put both
first, labelled with their profiles. Next to each line, name the scope and remote
setup questions that the update check reported, so adopters know which
answers they will need to validate and submit.

Set the optional top-level `adopter-action` field in `standards.yaml` only when
a release needs an action outside adoption. Write one nonempty line of plain
text; keep contextual work and remote setup in the CLI's derived line. Include
that author-written action after the derived line in the notes. The first
release that sets the field raises `requires.repo-standards` to the first CLI
that accepts it. Raising the CLI minimum is a compatible change, as the
[versioning guide](../usage/versioning.md#the-required-cli-version) explains.

- Summarize what changed for adopting repositories.
- State the required CLI version, and when it moved, the new minimum and why.
- Link repository documents with absolute URLs pinned to the new tag, such as
  `https://github.com/lutzseverino/repo-canon/blob/vX.Y.Z/docs/usage/adopt-repo-canon.md`,
  so that the links keep describing the released bytes.

Mark each breaking standards change with **Breaking standards change.** and
explain its migration in two parts, each starting with its `Impact:` or
`Migration:` label, which the pull request metadata check looks for:

- Impact: which previously conforming repositories stop conforming, or which
  workflow changes, and what stays conforming on the earlier release.
- Migration: the ordered steps an adopting repository takes, what each step
  changes, and how the adopter confirms the result. When both the CLI and the
  standards version move, one confirmed run can move both pins: the candidate
  CLI selects the new standards version that requires it. Say which release an
  adopter that cannot migrate stays on.

For each replaced installed runtime, assess the effects on repository-owned
tests and scripts that execute it, import it, or fake its dependencies. Explain
the relevant caller-visible changes in the notes, including in Impact and
Migration when breaking: executable versus module invocation, exported entry
points, arguments and exit codes, platform transport and fakes, Git repository
context, and trusted configuration reads. Identify the compatibility work and
how an adopter confirms it against the newly installed files. Describe the
changed contract without claiming to know every adopter's private suite.

For example, when a validator becomes import-only, warn that directly executing
the module can exit successfully without validating anything. Explain which
export the caller invokes and how a caller checks that invalid input still
fails. When babysit's contracts change, explain the affected platform transport
or fakes, required Git remote and repository context, trusted default-branch
configuration reads, and policy-skip exit codes. Callers and fixtures need to
exercise the intended outcome, including a changed skip exit, rather than
treating every nonzero exit as a failure. Report only the contracts that change
in that release.

Point adopters with repository-owned callers to the adoption guide's
[compatibility preparation](../usage/adopt-repo-canon.md#prepare-caller-compatibility)
for checking them before committing and separating prerequisite fixes from the
completed adoption run.

State each migration step's applicability. Mark a downstream-only step
explicitly and give the self-adoption result when relevant. For example, a step
to mark installed code vendored applies only to downstream adopters:
`git check-attr linguist-vendored -- .agents/skills/triage/ready.mjs` should
report `set` there. Repo Canon's self-adoption leaves its own code unvendored,
so the same check should report `unspecified`; it must not add a vendoring
entry for that code.

## Publish and verify

After the pull request merges, publish from its merge commit on `main`. In an
up-to-date checkout of `main`, with `REPO_STANDARDS_PREFIX` set as for
[the reviewed diff](#released-bytes-and-reviewed-diff), set `version` to the
release tag, such as `v1.2.3`, and `pull_request` to the release pull request's
number. Read the reviewed head and the merge commit from the pull request, and
fetch them:

```sh
reviewed_head=$(gh pr view "$pull_request" --json headRefOid --template '{{.headRefOid}}')
release_commit=$(gh pr view "$pull_request" --json mergeCommit --template '{{.mergeCommit.oid}}')
git fetch origin main "$reviewed_head"
```

Before checking the update, export `GH_TOKEN` from credentials already
authorized for this run. When the current `gh` login is that authorized
identity, use:

```sh
export GH_TOKEN="$(gh auth token)"
```

The public Repository Standards CLI reads `GH_TOKEN` (or `GITHUB_TOKEN` as a
fallback) for its GitHub API requests; an authenticated `gh` login alone does
not supply that environment variable. The public CLI subprocesses of
`release:check-update` and `release:verify` inherit the exported token,
including the previous-release updates, inspections and fixture adoptions for
every profile. These requests can exhaust the anonymous API quota. Keep the
token value out of logs and release notes.

Then confirm the merge commit, tag it, check the update from the previous
release against the pushed tag, and publish. Each command runs only when the one
before it succeeds:

```sh
pnpm run release:check-merge "$reviewed_head" "$release_commit" &&
  git tag --annotate "$version" "$release_commit" --message "Repo Canon $version" &&
  git push origin "$version" &&
  pnpm run release:check-update "$version" "$release_commit" &&
  gh release create "$version" --verify-tag --title "$version" \
    --notes-file /path/to/release-notes.md
```

`release:check-merge` confirms that the merge commit carries exactly the
reviewed inputs, over the inputs either commit selects. If it fails, another
change reached them, and the release needs review again. Publish an ordinary
release; a draft or prerelease cannot be selected for adoption.

`release:check-update` runs before publication. With each profile, it adopts
the previous release, the newest published stable tag before the candidate,
into a disposable fixture using that release's required minimum CLI, then
commits the completed adoption. Only published releases count, so a tag that
was pushed but never published is never the previous release. The newest published CLI then updates the fixture with
`adopt --standards-version "$version" --json` on every call, initially with no
answers file and no edits. The CLI acquires an explicitly selected version from
its tag alone, while an adopter's newest-release selection reads only published
releases, so the check reaches the pushed candidate without offering it to
adopters. The check installs these two public CLIs outside the checkout; npm
registry access and the previous release tag fetched locally are needed.

It answers the update's scope questions with their prefilled answers unchanged,
including a new declaration's discovery draft. A declaration without a draft
gets the same fixture scope answer as `release:verify`'s fixture adoption. It
answers `remote-setup` with `defer` and submits the fixture's contextual
assessments for any declaration the run asks about, reusing that adoption's
answers and assessments. The run must reach `complete` with exit 0, and
`status` must report it ready to commit and identify the release commit and
profile. Each stage checks its selected source version and profile for the
required remote setup. An update that adds remote setup must produce a
deferral question. Any deferral question must offer the actions applicable to
its stage, and the completed status must list them as deferred. The
`workbench` profile must report no deferred remote setup. A blocker,
confirmation-required change, failed check, question of any other kind, rejected scope answer, or further stop after
submitting an answer fails. The check prints both CLI versions, every question
asked (kind and declaration), the outcome, and the derived adopter-action
line. With no previous published stable release, it fails rather than claiming
an update was verified. A profile that the previous release does not declare
has no adoption to update, so the check reports it skipped, as for the first
release with the `workbench` profile.

When `release:check-update` fails, the release stays unpublished; follow
[the recovery below](#recover-verification-of-an-existing-tag).

Then verify the publication, and only when it verifies, replace the notes with
the version that opens with the adopter-action line that
`release:check-update` printed and carries the verification paragraph:

```sh
pnpm run release:verify "$version" "$release_commit" &&
  gh release edit "$version" --notes-file /path/to/verified-release-notes.md
```

`release:verify` reports each of its checks and fails if any fails:

1. The annotated tag on `origin` peels to the release commit.
2. The GitHub release is neither a draft nor a prerelease.
3. In a disposable Git repository, the public CLI at the required minimum
   version inspects the release with each profile, `standard`, `factory` and
   `workbench`, through `inspect`. Each report resolves the release commit and its profile.
4. With each profile, the same CLI adopts the release into a fixture
   repository through `adopt` with an answers file, as an agent does without a
   terminal. The fixture is a disposable Git repository with one commit, built
   from `scripts/release/adoption-fixture.mjs`, whose files already satisfy the
   rules of the contextual declarations. It has no Git remote, so the GitHub
   remote setup probes report not ready. The check fills `version` and
   `profile`, accepts all four discovery-script drafts as given: the documentation
   scope and no scope for Node, Astro and Vite stacks, answers the other scopes for the fixture, answers `remote-setup` with `defer`, names the
   printed `inspection`, and submits each contextual declaration's assessment,
   until the outcome is `complete`. `status` must then report the run ready to
   commit and list every remote setup action declared for the selected release
   and profile as deferred. The check names the actions it observed for each
   profile. A blocker, a remote setup action missing from the deferral
   question, a failed check, or a run that does not complete fails the check. The check never confirms a confirmation-required
   change, so one appearing fails it too. The `workbench` profile is adopted
   instead into a disposable workbench with one commit, holding the files the
   `orchestrate` skill seeds. Its run asks for no scope, remote setup or
   assessment; `status` must list nothing deferred, and the adoption must
   install no `.repo-standards/rules/` directory and no `.github/` file.
   `pnpm test` checks the fixture against
   both drafters and the contextual checks before a release, because this
   check runs only after publication.
5. The Repository README and the adoption guide at the release commit name no
   Repo Canon version, the Repository README names no CLI version, and every
   CLI version that the adoption guide, the development guide, the source
   profile, and the authoring notes there name is the required minimum.

The verification paragraph appended to the release notes names the release
commit and the release pull request, confirms the tag and release state, and
reports the CLI versions with the update-from-previous-release results that
`release:check-update` printed before publication and the inspection and
fixture adoption results that `release:verify` prints. The release scripts
change no repository or GitHub state: the fixture adoptions and updates run in
temporary directories and have no remote to change. The tag, the release, and
its notes are published only by the commands written out above.

### Stage the Canon label-role switch

The policy source change can merge and close independently after the fix
release and its self-adoption. R1 is the later standards bridge release.
The Release operator verifies that its published artifact carries the
policy, optional declaration check and both old readers. Repo Canon then
merges its R1 self-adoption and records the effective installed policy before
switching delivery. R2 is the subsequent standards release carrying the switch.
[Policy ticket](https://github.com/lutzseverino/repo-canon/issues/1338)
[Switch ticket](https://github.com/lutzseverino/repo-canon/issues/1333)

Complete the six-adopter bridge gate before pushing any tag that exposes
switched commands through the standards-source or independent general-skill
channel.
For Repo Canon, Scriptorium, Repo Standards, Postern, Hemiciclo and Homelab,
record the merged bridge PR, pinned default revision, installed rules carrying
the policy, any valid repository override, serving-factory agreement and
reconciled live labels. Verify normal delivery and skipped-R1 recovery
separately from previous-release acquisition.
[Bridge acceptance ticket](https://github.com/lutzseverino/repo-canon/issues/1343)
[Skipped-R1 recovery](../usage/adopt-repo-canon.md#adopt-the-label-role-bridge-before-switching)

Assess R2's compatibility for outside adopters before publication. If the
required bridge breaks a previously working update workflow, obtain the
owner's recorded case-3 decision before the tag push. R1 can qualify for
existing compatible-release approval when both readers preserve delivery.
The source merge supplies no publication, adoption or live evidence.

### Account for tracked adopters

After publication and verification, post a comment on the release PR under
[the comment rules](../../rules/comments.md)
accounting for every adopter the maintainer tracks. Keep that tracked list
outside Repo Canon. For each adopter, record either that it is updated to the
release with a link to its adoption PR, or that it is waiting with a reason.
Update the coverage in release-PR comments as waiting adopters progress.
Preserve adoption-record bodies unchanged. Adoption uses published releases.
The only install of the unpublished candidate is `release:check-update`'s
disposable fixture update, after the tag is pushed; there is no pre-tag adopter
dry run. Use the [offline Wordtally guidance preparation](skill-exercises.md#pre-tag-wordtally-guidance)
for pre-tag hosted skill exercises. Its verified bundle is exercise evidence
under [the release-pin comparison](#exercise-coverage-at-the-release-pin).

### Recover verification of an existing tag

An existing tag is either published, after `gh release create`, or pushed but
never published, when `release:check-update` failed. A failed update check
leaves the release unpublished: do not run `gh release create` for it.

A verifier tooling correction can be reviewed and merged in an ordinary pull
request, separately from the release pull request, then used from an up-to-date
`main` checkout to rerun the failed check against the existing tag:
`release:check-update` against a pushed tag that was never published, then the
rest of the publication sequence from `gh release create`, or `release:verify`
against a published tag. Pass the original release commit, never the tooling
correction's commit. The verifier logic and adoption fixture come from the
tooling checkout; released requirements and documents remain pinned to the
release-commit argument. Only a successful full authenticated run permits
publishing an unpublished tag, or finalizing provisional release notes with the
derived adopter-action lines and verification paragraph.

When the failure needs a correction to released source inputs, such as an
update that cannot complete from the previous release, the pushed tag stays
unpublished and the correction is released under a new version.

This recovery does not change released source inputs or amend their reviewed
bytes. The rule against committing changes for the release after its pull
request merges still applies to those inputs.

A pushed tag, published or not, is never moved, deleted, or retargeted. A
correction to released source inputs receives a new version. Earlier finalized
releases keep their notes.
