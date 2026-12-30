---
name: implement
description: "Implement a spec or ticket, or address review findings on its existing pull request."
---

Read `CONTRIBUTING.md`. Find the issue's existing pull request from the
handoff, branch and issue links, even on a resume. When there is one, run
`babysit`'s continuation gate before changing or delegating anything, then
continue on its branch with its recorded findings. Otherwise implement the approved contract.

Apply the [Ownership check](../codebase-design/OWNERSHIP.md) to the change,
including its route for a contract you disagree with. Use `tdd` where
possible, at pre-agreed seams. Typecheck and run single test files as you
go, and the required validation on the final commit.

For questions and stops use `babysit`'s stop card and the installed
`comments` rules. A factory run returns its result to the host.

## Open the pull request

If you have no network or your brief ends at a commit, commit and return the
branch, checks and evidence. Whoever launched you publishes.

Otherwise commit, push and write the body with `pr`. The installed `factory-workflow`
rules' Run kinds section decides the route:

- **A separate review run, or no such rules.** Open one draft as
  `CONTRIBUTING.md` directs. For review findings push the fixes to the same
  draft and answer under the `comments` rules' Review-thread replies. Stop
  after the handoff. A separate `babysit` agent reviews and merges.
- **No review run configured.** Open a ready pull request, or keep the
  existing one, and use `babysit` to deliver it, with its reviews, merge
  gates and any prescribed worker handoff.

For skipped work follow those rules' Skipped work section. Create the pull
request with the `labels.skip` label from `.scriptorium/config.json` and read
its labels back. If the label can't be read, ask the owner before publishing.

## Hand off

Meet `CONTRIBUTING.md`'s Worker handoff before reporting success, with the
factory rules' [environment-performed step rule](../../../.repo-standards/rules/factory-workflow.md#run-kinds)
on a separate review. Record it in the body's `### Delivery` subsection as the
`comments` rules' Delivery records describe. An adoption pull request keeps
its generated body and takes that record as one comment. Update it after
every push. A body edit reruns the checks that read it, so confirm the
results after the last edit.

At `self-reported` your own run of the check command on the pushed head is
the result. After every body edit run `node vendor/repo-canon/validate.mjs <file>`
with `{"kind": "pr-metadata", "repository": "https://github.com/<owner>/<repo>", "pullRequest": <number>}`
and the supplied GitHub credential as `POSTERN_TOKEN`, and confirm `PR metadata`
succeeded. Record a missing validator in the handoff. Only `babysit` posts
`Review rerun`. Never wait on it.

Report one lead line with the pull request and its check state, such as
`✅ **Draft PR #N** · checks green on <short SHA>` or
`❌ **Draft PR #N** · Test failed on <short SHA>`, and at most a few lines
after it. That report is a factory run's result body.
