---
name: factory
description: Use when handing ready tickets to the factory, diagnosing holds, resuming stopped work, delivering skipped work or pausing and resuming one repository.
---

Use the label roles in `.scriptorium/config.json`. If unavailable, diagnose
read-only and ask the owner before changing labels.

Read the contract, discussion, blockers and PR handoff against the contribution
guide. The factory runs `triage`, then `implement` to a draft, then `babysit`
to the merge. It never runs a council. Do any stage its configuration turns off
by hand with the same skill.

## Hand off a ticket

1. Check required inputs, acceptance at the validator's current revision,
   parent readiness and blockers.
2. Grant readiness with its labels through `triage`. Take a disallowed or
   unavailable model to the host operator instead of substituting one.
3. Report pickup only when the factory records it.

## Diagnose a hold

Match the run comment and labels. Never clear a state to probe.

- For a **readiness refusal**, check revision, grantor and parent link history.
  Renew a parent through `triage` after its last link appears in the timeline.
- For a **model error**, reconcile the single label with the chosen model.
- For **configuration errors or unexplained holds**, ask the host operator
  to check the serving release and configuration. A host without valid
  cached configuration cannot comment.
- Resolve **blockers** or wait for capacity or a drain to clear. The factory
  owns running and paused runs and resumes them automatically.
- Fix a **failure** before removing the failed label to request a retry.
- A **`gate:` label** holds the merge until the owner clears it. That answers
  no question, so preserve question stops.

## Resume stopped work

Apply the stop's exact action after answering it. Removing the label resumes
the same work, `state:triage` starts triage again and `state:carried` leaves it
to the linked record. A changed contract needs renewed acceptance. Keep the same PR and leave merging to automation.
For skipped work continue below.

## Deliver skipped work

Request readiness, model and skip together through `triage`. For a ticket
that's already ready, add skip first, then check whether a factory run holds it.
If one does, or you later drop the ticket, remove the label you added from the
ticket and its PR, leave both to the factory and stop. Otherwise launch
`implement` directly with the issue, contract, evidence, decisions and delivery
role.

Before accepting or resuming a handoff, verify configured `labels.skip`
with `gh pr view <PR> --json labels`. Restore it if missing and read back.
The orchestrator continues `babysit` from Delivery.

Keep skip and the stop until answered. Resume the open PR from its handoff
or resume the worker. For split live acceptance, have the worker record
evidence on its ticket and report back without a PR.

## Pause and resume one repository

An open issue or PR with the `labels.hold` label pauses pickups and every
merge but its own. Runs already started finish without merging.

1. Locate all open items with either hold. If `labels.hold` is unconfigured,
   arrange compatible configuration with the owner before pausing.
2. Put the hold on the expedited PR or its issue. Record the reason and
   carrier. Work directly outside pickup. An existing factory PR uses its
   exempt merge relaunch.
3. Transfer an issue hold by adding it to the PR before removing it from
   the issue. Verify both and check for other holds before merge.
4. Use `babysit` for checks, review and merge authorization. To resume without
   merging, remove only this pause's hold. Verify and report remaining holds.

<!-- Seam (deferred): Scriptorium configuration reads; consumers: 6; extraction proposed in https://github.com/lutzseverino/repo-canon/issues/967. -->
