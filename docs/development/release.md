# Release procedure

Use the [release skill](../../.agents/skills/release/SKILL.md) for the planning
issue, pin, holds and merge recheck. Repo Canon releases through one PR to
`main` closing the plan. Obtain publication authorization before pushing a tag.

For every confirmed defect in a shipped script, including an adopter's copy,
link or file a `state:triage` issue in the responsible repository. Record the
reproduction, affected releases and uncertainty, adopter impact, tested fix,
compatibility and migration. Get the owner's patch-now or next-release
decision through [Ask or stop](../../.agents/skills/comment/SKILL.md#ask-or-stop)
and record its source there.

## Prepare the PR

Choose `version` as a stable `vX.Y.Z` under [versioning](../usage/versioning.md).
Title the PR `<type>: release vX.Y.Z`. Use the first applicable type in
order, `feat!` for breaking, `feat` for features, `fix` for fixes, `chore` for
a CLI floor increase alone. Keep the configured release hold on the PR
through merge or closure and verify it again immediately before merge.
The host can hold relaunches, but an already running delivery needs the
separate merge-time check. An older host that rejects `labels.releaseHold`
must be upgraded before adoption.

Install the [external CLI](source-profile.md#validate-the-source), fetch tags
and run `pnpm run release:prepare "$version"`. Preserve the original Seams
tag. Its annotated commit and first publication time determine which exact
historical approvals predate the Seams requirement. If that identity cannot
resolve, brief evaluation cannot safely proceed.

Commit the candidate before listing inputs. Use the newest published stable
release, ignoring tags pushed without publication.

```sh
previous_tag=$(gh release list --exclude-drafts --exclude-pre-releases \
  --limit 1 --json tagName --jq '.[0].tagName')
pnpm run release:inputs "$previous_tag"
```

The release scripts resolve YAML declarations. Separately compare
`standards.json` and the files and links it selects at both revisions.
Include dropped inputs in the reviewed diff. A schema under `test/` or a
setup file under `docs/` can be a shipped input.

Record the full candidate SHA, previous tag, changed paths or empty diff,
[required checks](README.md#setup-and-validation), CLI version, validation
results for [all profiles](source-profile.md#validate-the-source) and
declaration counts in the PR before requesting review. When any selected
bytes change, include all three reviews below.

1. Review the **whole source**, including unchanged inputs and removals.
   Record the outcome in the PR.
2. Obtain external **full-file** review of every added or changed installed
   runtime script, including renamed files, imported helpers and vendored
   code. Map source paths to installed paths and profiles or record none.
   Link evidence by reviewer and file, including runtime contracts, findings
   and resolutions. Repeat for changed bytes after a push. Record the byte
   comparison before carrying any review forward.
3. Check fixture and exercise proof at the release pin as follows.

### Exercise coverage

Inventory applicable cases in the release PR. For each, link the changing
PR and independently reviewed proof, original revision, evidence type and
observed outcome. Compare behavior and checkpoints, shared helpers, copied
guidance, fixture and harness inputs, versions, trust, credentials and
interactions with other changes against the full release pin. Record how
you checked inputs outside the fixture hashes.

Mark **reuse** only for successful proof with matching relevant inputs.
Changed or unknown inputs require a **rerun** with revision and result.
Mark outstanding cases **unrun** with a reason. Run a small integration
smoke subset at the pin chosen by risk. Explain why each essential live case
needs fresh observation. Neither the subset nor the owner's run budget
waives required reruns, independent review, factory acceptance or rollout gates.

At the first ship blocker, including a failed prerequisite, failed required
rerun or unavailable critical proof, stop exercises and shipping. Record
**no-ship**, step, revision and outcome on the PR or planning issue. Mark
later cases unrun with that reason. Retain earlier redacted results and
[clean up](skill-exercises.md#finish-or-stop). Settle only your own holds.
Record the actor and next action for outstanding work. Recovery requires
separate authorization and revalidation of affected proof.

### Draft the notes in the PR

Lead with the expected adopter action by profile. Put actions outside
adoption in one plain-text `adopter-action` line in `standards.yaml` and
include it after the derived actions. Describe what small-installer users
must do in their own files. Name the CLI minimum and why it moved. Use
absolute document links pinned to the new tag.

Mark each **Breaking standards change.** Give `Impact:` and `Migration:`
paragraphs covering who loses conformance, the ordered steps and checks,
which steps apply only downstream and which release to stay on if blocked.
For replaced runtimes include changed arguments, exports, exits, transport,
fakes and trusted checkout requirements as applicable. Point to
[caller preparation](../usage/adopt-repo-canon.md#prepare-caller-compatibility).
An import-only module can exit successfully when run directly without
doing any validation.

Merge Canon’s own bridge adoption before switching the delivery readers.
Before pushing any tag exposing the switch through skills or standards,
verify [bridge adoption](../usage/adopt-repo-canon.md#adopt-the-label-role-bridge-before-switching)
on all six repositories in the [acceptance ticket](https://github.com/lutzseverino/repo-canon/issues/1343). Check merged PRs, pinned defaults,
installed policy, overrides, serving host agreement and live labels, plus
ordinary delivery and skipped-bridge recovery. Record the owner's decision
before tagging if the bridge breaks an outside adopter's update path.

## Publish and verify

Make no further release commits after merge. From updated `main`, keep
`REPO_STANDARDS_PREFIX` exported. Supply the authorized `GH_TOKEN` to the CLI
subprocesses without logging it. A signed-in `gh` alone leaves those API calls
subject to anonymous limits. Set `pull_request` to the PR number and `notes`
to the reviewed draft file. Stop on any failure.

```sh
reviewed_head=$(gh pr view "$pull_request" --json headRefOid --template '{{.headRefOid}}')
release_commit=$(gh pr view "$pull_request" --json mergeCommit --template '{{.mergeCommit.oid}}')
git fetch origin main "$reviewed_head"
pnpm run release:check-merge "$reviewed_head" "$release_commit"
git diff --exit-code "$reviewed_head" "$release_commit" -- standards.json
```

Before tagging, also compare the JSON-only inputs with the reviewed head.
Any changed input requires fresh review.

```sh
git tag --annotate "$version" "$release_commit" --message "Repo Canon $version"
git push origin "$version"
pnpm run release:check-update "$version" "$release_commit"
gh release create "$version" --verify-tag --title "$version" --notes-file "$notes"
pnpm run release:verify "$version" "$release_commit"
```

Only the disposable fixture may select the unpublished tag. Check that
the update from the previous release completes without confirmation and
that every skipped profile was absent from that release.

Only after verification, replace the draft opening with the actual derived
action lines, labelled by profile where different. List scope and remote
setup questions beside each. Append the PR link, release commit, tag and
release state, Seams identity, CLI versions and per-profile update,
inspection and adoption results. Save as `verified_notes` and run
`gh release edit "$version" --notes-file "$verified_notes"`.

Keep the tracked adopter list outside Canon. Account for each in release PR
comments with its adoption PR or reason for waiting. Update those comments
as adoptions land. Keep adoption records intact.

## Recover a failed check

Leave a failed update unpublished. A failed verification leaves provisional
notes. Never move or delete a pushed tag, republish it or amend finalized
notes. Correct released inputs under a new version.

For a tooling defect, review and merge a separate fix. From updated `main`
rerun the failed command with authentication and the **original** release
commit. The tooling checkout supplies the fixture. The tag still supplies
the released files. Resume at creation only after a full successful update
check, or finalize published notes only after a full successful verification.
