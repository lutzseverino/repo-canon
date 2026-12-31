# GitHub repository configuration adoption guidance

Three fixes set up GitHub: `canonical-labels`, `pull-request-integration` and
`issue-contract-evaluation`. They leave project files alone, apply only what is
missing and read the result back. Assess against the check location in the
selection; see [Choose a check location](../docs/usage/adopt-repo-canon.md#choose-a-check-location).
Review a blocked or partial result before retrying.

## Remote setup

Each fix has a read-only readiness probe that says what to do when it isn't
ready, such as installing `gh` or signing in. Resolve it and inspect again, or
answer `defer` to `adopt`'s remote setup question and finish locally. Every
later `adopt` probes again. A ready fix can still return
`confirmation-required` or `blocked`. Headless updates defer all three.

- `canonical-labels` renames a former label with one successor in place, so
  issues keep it. A split label such as `needs-info` stays until someone
  resolves each issue that has it. The fix never chooses an issue's state.
- `pull-request-integration` sets squash-only merging, and requires the
  `PR metadata` check with an up-to-date branch. At `github` the requirement
  waits until the workflow is on the default branch. Where the private plan
  offers neither branch protection nor rulesets, merge's own checks enforce
  both. For a public repository at `github`, the fix also allows
  `pull_request_target` for the metadata workflow; see
  [the event policy](../docs/development/github-pr-integration-setup.md#public-repository-actions-event-policy).
- `issue-contract-evaluation` asks for one evaluation per open issue once the
  default branch carries this release's validator. Merge the installation, then
  run local `adopt`. At `runner` it names the issues for the repository's
  runner. Afterward follow
  [Drain grants after evaluation](../docs/usage/adopt-repo-canon.md#drain-grants-after-evaluation).

## Adoption delivery

Before committing a completed run, preserve its pinned runtime's
`status --summary` output and `status` ready-to-commit verdict.

- Remote project: one completed run per pull request, with a separate review
  and a squash merge.
- First adoption that installs the PR metadata workflow: after the review,
  leave the pull request open for the owner. Give its reviewed head, the saved
  summary and verdict, validation results, what is missing and what the owner
  should do. Report hosted checks that didn't run as absent, not passed.
- Local-only project: commit on the adoption branch and open its pull request
  once a remote exists.
- Workbench: commit directly on the default branch. It has no remote setup.

After delivery, return to the clean, updated default branch and run `adopt`
again without a source. Deliver any files it changes the same way.

## Required checks

A remote project needs `.github/required-checks.json` on its default branch
before adoption starts. Have the owner add it in its own change, after the
founding commit in a new repository. If it's missing or invalid, stop and
report that. Adoption never creates or edits it. Local-only and workbench
adoption don't need it.

```json
{ "version": 1, "checks": ["PR metadata", "Test"] }
```

List the exact names the repository chose. At `runner`, use `PR metadata` and
`Runner checks`. At `self-reported`, use `PR metadata` and `Review rerun`. Don't
infer names from results or GitHub settings.

## Pull request reviewer

An outside reviewer is optional. Add `.github/pull-request-reviewer.json` in a
separate commit after the run, never in the adoption itself:

```json
{
  "version": 1,
  "account": "example-reviewer[bot]",
  "request": { "comment": "@example-reviewer review", "onOpen": true },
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

`onOpen` says the reviewer starts by itself when a pull request opens. Leave out
`finished` when it posts GitHub reviews. `unavailable` lists replies that mean
it can't review. `reviewRequests` limits requests for each pull request: 4 if
left out, `"unbounded"` for no limit. `babysit` applies all of this, and the
`pull-request-reviewer` check validates the file.

## Factory app-author review policy

`.github/factory-review-policy.json` is optional and lets one app's pull
requests skip the outside reviewer. Required checks and the internal review
still apply. `author` is an app, as `<slug>[bot]` or `app/<slug>`, never a
person:

```json
{ "version": 1, "author": "example-factory[bot]" }
```

Only the [factory opt-in question](factory-workflow.md#app-author-policy-opt-in)
offers it. Add it in a separate commit after the run.

## Automated updates

At `github`, the installed workflow keeps the repository current. At `runner`
and `self-reported`, the runner or maintainer schedules the
[update command](../docs/development/standards-update-workflow.md).
