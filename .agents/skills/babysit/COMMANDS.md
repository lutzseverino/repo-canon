# Command outcomes

Run from the repository root. For startup failures see [SKILL.md](SKILL.md).

## Land

```sh
node <this skill's directory>/land.mjs <number> <reviewed SHA> <holding-review URL> \
  --validate '<required local command>' --max-duration <seconds> \
  --owner-approval none
```

For authorized hand delivery, point `origin` at the destination and supply
trusted validation with its temporary-worktree setup. The duration bounds
the entire attempt. Apply the review request rules before invoking Land.
An active wait returns `review-needed`. Land records permitted reviewer
absence and its reason on the PR after squash.

`--owner-approval none|<review link>` is required. Read the selected contract,
Delivery handoff, and discussion. Resolve owner questions and verify or post
applicable designation and approval records before invocation. Use `none`
when no designation or owner question applies. Otherwise link the owning
user's native `APPROVED` review of the full current head from a different
account than the merger. Land rechecks dismissal, later change requests,
linked issue decision states, gates, and holds. Gates and holds take precedence.

For org-owned, comment-style, or self-account approvals, use the existing
babysit procedure. Land cannot detect another session using the owner's token.
A replacement push with a review link returns `owner` and the full new SHA
for renewed approval before editing Delivery or merging.

Land supports same-repository GitHub Actions PRs with Delivery. Keep the
repository command in Required checks. Land records local validation of each
verified unchanged update. The trusted workflow must attest to the body edit.
GitHub permits concurrent edits before the Delivery write or squash. Land
names identifiable overwritten revisions and returns `owner` for intervening
or unverifiable history. Squash uses the verified body verbatim.

Stdout is one `<outcome> <owner/repo>#<pr> <head12> <detail> <evidence-url>`
line. Unusable PR and SHA inputs appear as `unknown/unknown#0` and `000000000000`.

| Exit | Outcome         | Next action                                               |
| ---- | --------------- | --------------------------------------------------------- |
| `0`  | `merged`        | Use the confirmed squash commit as delivery evidence.     |
| `1`  | `error`         | Correct the invocation, check location, or platform error. |
| `2`  | `review-needed` | Establish current review or settle findings and threads.   |
| `3`  | `owner`         | Hand off the named decision, conflict, or refusal.         |
| `4`  | `held`          | Resume after the live gate or hold clears.                |
| `5`  | `failed`        | Fix the failing local validation or checks.               |
| `6`  | `timeout`       | Check the last completed step and any uncertain write.    |

Unchanged patch proof carries completed review only, for up to three updates
per attempt. Resume with a holding review for the live head. The caller
handles conflicts, ambiguous history, and concurrent destination advances
during publication.

## Request

`node <this skill's directory>/request.mjs <number>`; for a verified unchanged
update, add `--updated-from` from [branch-update recovery](BRANCH-UPDATE.md).

| Exit | Action |
| --- | --- |
| `0` | Continue to wait; this does not mean a review occurred. |
| `8` | Replace the listed own-head body links with commit-SHA links; rerun request before waiting. |
| `7` | Use wait's owner-handoff action below. |
| `1` | Use wait's error action below. |

## Wait

`node <this skill's directory>/wait.mjs <number>`; for a verified unchanged
update, use `--updated-from` from recovery.

| Exit | Outcome and action |
| --- | --- |
| `0` | Checks passed; reviewer reviewed or none configured. Continue with findings. |
| `2` | Listed checks failed. Continue with findings. |
| `3`, `4` | Checks passed; reviewer did not review this head (`3`: unavailable; `4`: reason in output). Continue with findings; apply the rules for merging without review and record its absence under `.repo-standards/rules/comments.md#delivery-records`. |
| `5` | Still waiting; rerun wait. |
| `6` | Checks passed and app-author policy skipped external review. Continue with findings. Complete both internal reviews and post the filled full-head template under `.repo-standards/rules/comments.md#reviews`. |
| `7` | Invalid trusted configuration. Leave the PR open and stop. Under `.repo-standards/rules/comments.md#owner-questions`, name the repository, revision, declaration, diagnostic and correction. Resume under the installed Trusted review configuration and continuation rules once corrected. |
| `1` | For permission refusal, follow `CONTRIBUTING.md`'s Credentials section; otherwise fix the invocation or platform error and rerun. |

## Merge

`node <this skill's directory>/merge.mjs <number> <SHA>` in a factory run.
Append `--hand` for every other merge, including without a factory.

| Exit | Outcome and action |
| --- | --- |
| `0` | Merged. Record any installed-rule-required outcome under `.repo-standards/rules/comments.md#delivery-records`: delivered head, validation/review results and printed merge commit SHA. |
| `2` | Head changed or current-head validation has not succeeded. Run request and wait again. |
| `3` | Leave the PR open. For confirmed gates, retain ready and independent question stops; publish an action record naming each gate and location under the GitHub rules' Delivery gates, without a gate-induced workflow stop label. For any other exit-3 diagnostic, use the planning rules' owner-question handoff in `state:owner`, naming the issue (or PR without an issue) as the answer path, and end the attempt. |
| `4` | Stale base. Enter [branch-update recovery](BRANCH-UPDATE.md). |
| `5` | Required internal review evidence is missing or fails the review gate. Outside a factory run, rerun with `--hand`. For a factory hand-back, follow the review handoff. Otherwise complete both internal reviews, post the required record for the full head, and verify the other merge conditions. |
| `6` | Configured-reviewer threads remain unresolved. Resolve them on the platform, verify the other gates and rerun merge. Replies alone do not resolve threads. |
| `9` | Another open issue/PR has the repository-hold label, or another open PR has the release-hold label. Leave this PR open; retry only after the hold ends. Factory runs end for factory relaunch after the hold; other runs rerun merge after it ends. No owner handoff. |
| `10` | The factory found the configured skip label on the PR. Leave it open for the authorized hand-delivery agent. |
| `1` | For permission refusal, follow `CONTRIBUTING.md`'s Credentials section; otherwise fix the invocation or platform error and rerun. |
