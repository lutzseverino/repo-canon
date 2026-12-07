---
name: review
description: Review an implemented draft pull request as an agent that did not write it, fix small findings or hand it back, then mark it ready and babysit it to merge. Use when a draft PR waits on review, or when asked to review and land one.
---

Run as an independent reviewer who wrote none of the change; otherwise stop
and request a fresh agent. The installed `github-repository-configuration`
rules' Review of an implemented pull request section owns review policy;
`factory-workflow` owns gate stops. This skill supplies the method.

From the repository root, run
`node <this skill's directory>/round.mjs <number>` with Node.js 24 or 26 and
the supplied credential. Add `--issue <n>` for a linked issue. It prints
`head`, `base`, `round`, `reviewed`, `held`, `draft`, closing `issues` and owner
`gates`, plus `implement-rounds`, `first-reviewed-head`,
`first-added-lines`, `added-lines`, `growth` and `simplify`. Fetch the PR base,
current head and earlier reviewed commits into the target checkout first;
missing objects stop the reader. Review authority stays account-scoped;
growth and implementation history span complete standing reviews by all accounts.

| Exit | Recovery                                                                                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1`  | Invocation/platform error, including oversized reads: follow `CONTRIBUTING.md`'s Credentials for permission refusals; otherwise fix and rerun.        |
| `2`  | `--post`/`--reassess`: the file is not a complete review of the current head; correct it and retry. `--ready`: return to step 1; review has not held. |
| `3`  | `--post`: this head already has a review. `--reassess`: no eligible review. Reread the round; retain an already holding review.                       |

1. **Read the round.** Run `round.mjs`. For `held yes` or `reviewed yes`, read
   [Resumption](references/resumption.md) before continuing. Otherwise read the
   authoritative contract under `CONTRIBUTING.md`'s Implementation contracts,
   the whole issue/discussion, the PR's Delivery handoff, every earlier review
   and grill decision, including required acceptance of revised contracts.
   Retain unsettled contract stops. Without an issue, use the PR body.
   Done with head, round, contract and issue.
2. **Review.** Check out the head in your own checkout. In round 2 or later,
   first read [Later rounds](references/later-rounds.md). Run `code-review` with
   the PR base branch's merge-base as fixed point and the contract as spec. Apply
   `codebase-design`'s [Ownership check](../codebase-design/OWNERSHIP.md)
   through Standards against that contract.
   Give Spec the additional task of checking the contract against its issue
   and recorded decisions for contradictions, omissions, inventions or ambiguity;
   without an issue, omit that check. Verify every finding against source,
   dropping invalid ones with reasons, and name its acceptance criterion or
   `Criterion: none`. Route defects outside the change's
   responsibility through planning's Findings; an issue it opens is a Filed
   row. Sort remaining findings as **contract**, **larger** or **small** under
   review policy. Done when every finding is dropped, filed or sorted.
3. **Fix small findings** only without contract/larger findings; otherwise
   carry all findings unchanged. When `simplify yes` and no contract/larger
   finding remains, run [Simplify](references/simplify.md) before the holding
   review. Otherwise retain the head without fixes. Commit changes on the PR
   branch, run required checks and push. Rerun `round.mjs` for the final head.
   At `self-reported`, without contract/larger findings, run [Self-reported reruns](references/self-reported-reruns.md);
   failure becomes a larger finding. Done when the diff from the reviewed head
   to that head holds only fixes/simplification and checks pass.
4. **Post the review.** Read `.repo-standards/rules/comments.md#reviews`.
   Record actual Standards/Spec outcomes, a row per open/fixed/filed finding and the
   printed round/head; include simplify's before/after additions and test
   outcomes when run. A holding round's lead line records the merge. For a new
   head, post with `round.mjs <number> --post <file>`; for same-head reassessment,
   use [Resumption](references/resumption.md)'s recording method. Handle exits above.
   - **Holds:** step 5.
   - **Larger, round 1:** leave draft; end with hand-back and review link for
     `implement` on this PR.
   - **Larger, later round:** leave draft; end failed, explaining nonconvergence.
   - **Contract:** read `.repo-standards/rules/comments.md#owner-questions`,
     post the grill question, move the issue to `state:grill`, leave draft
     and stop under planning's owner-question handoff.
5. **Deliver.** Run `round.mjs <number> --ready`, then `babysit`. Post its
   internal rounds through `round.mjs --post` as in step 4. At `self-reported`,
   run [Self-reported reruns](references/self-reported-reruns.md) on each head
   without this run's reruns, including fixes/branch updates, before babysit
   waits on it; rerun its PR metadata step after each title/body edit. A
   failure is a failed check that babysit's wait reports and babysit's step
   3 handles. Before each merge attempt rerun `round.mjs`. A gate stops at
   ready-to-merge: leave the PR open and ready, end under factory rules' Gates
   without a workflow stop label; report each gate and its location and preserve
   independent question stops.

## Reads

- `.repo-standards/rules/planning.md`: planning policy. If absent, use
  `CONTRIBUTING.md`; without both, report the gap and stop the dependent step.
- `CONTRIBUTING.md`: contracts, Credentials, delivery and development checks.
  If absent, use the issue body, run documented checks and hand off to the owner
  in one PR comment for requirements left to the guide.
- `.repo-standards/rules/comments.md`: posting shapes. If absent, use
  `round.mjs`'s review shape and one comment per question.
- The installed `github-repository-configuration` and `factory-workflow` rules,
  and those `babysit` names: looked up by `repository-standards`. When the review section is missing,
  hold only with no open finding, hand back others once and fail the second
  round; without factory rules, gates stop delivery as step 5 says.
- The `code-review` skill: both axes. If absent, review the merge-base diff against
  documented standards and the contract yourself, keeping the axes apart.
- The `babysit` skill: delivery. If absent, hand off delivery. Copy this entire
  skill with its runtime and notices for `round.mjs`. It uses Node.js, Git and
  authenticated GitHub CLI. If startup fails, stop and report the error, the PR
  and full head SHA left untouched, and the remedy to repair the runtime and rerun.
- The `implement` skill: hand-backs. If absent, report the review link and stop.
- `.github/required-checks.json` at the pinned trusted default-branch commit:
  check location. If missing or unreadable, run no reruns; babysit refuses
  delivery until corrected.
- `vendor/repo-canon/validate.mjs` and `vendor/repo-canon/sandbox-image.mjs`:
  rerun entry points. If the validator is missing at `self-reported`, stop and report that reruns need it;
  if the image entry point is missing, skip that step.
- The `codebase-design` skill: Ownership check. If absent, report through planning's
  Findings, or in the handoff without planning or the guide; retain the contract.
