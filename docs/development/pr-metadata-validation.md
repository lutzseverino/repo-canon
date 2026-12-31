# Pull request checks

Keep [PR metadata](../../.github/workflows/pr-metadata.yml) on the trusted
base SHA. A fork controls the head and the event text. Pass the snapshot as
data and never run head code with the target event's authority. A change to
the validator takes effect for later PRs, so test new cases locally with
`node --test test/pr-metadata.test.mjs test/shared-workflows.test.mjs`.

Keep the workflow's body-edit run name and the successful validation
annotation aligned with [Land](../../.agents/skills/babysit/COMMANDS.md#land).
A body edit can leave the head SHA unchanged. A passing run on that SHA
alone cannot prove which title and body were validated. Keep the adoption
record byte-for-byte through squash even when the rendered shape passes.

## Entry points outside Actions

Run `node vendor/repo-canon/validate.mjs neutral-input.json` from a trusted
installation. Set `POSTERN_TOKEN` with Commit statuses write and, for PR
lookup, Pull requests read. Use one JSON object per invocation.

```json
{
  "kind": "pr-metadata",
  "repository": "https://github.com/example/project",
  "pullRequest": 42
}
```

This posts on the head read with the metadata. For local validation without
a post, omit the repository and pass `{"title":"…","body":"…"}` as
`pullRequest`. Refresh metadata after edits.

```json
{
  "kind": "check-command",
  "repository": "https://github.com/example/project",
  "head": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "checkout": "/work/project",
  "command": "pnpm validate",
  "role": "runner"
}
```

Supply the repository's required command and a clean Git checkout at the
full head. Ignored dependencies are allowed. Use role `runner` for
`Runner checks` and `review` for `Review rerun`. A failed pending write
prevents execution. Exit 0 means success. On 1 check both the command
and status delivery before retrying.

Isolate the posting process from untrusted code. The child loses the
posting token, equal-valued variables and `REPO_CANON_SOURCE_READ_TOKEN`,
but otherwise inherits the environment. A same-user process may still
read its parent's environment. Keep Git overrides out of the caller too.
Exercise both routes with
`node --test test/validator-statuses.test.mjs test/validator-entrypoints.test.mjs`.

## Merge evidence

Use [babysit](../../.agents/skills/babysit/SKILL.md) for actions and recovery.
Preserve these platform distinctions when changing delivery.

- Pin trusted policy at one destination default-branch commit. Proposed policy
  cannot repair missing trusted files. At runner locations compare REST logins
  with the [declared account](../usage/adopt-repo-canon.md#declare-trusted-accounts).
  GraphQL can omit the App's `[bot]` suffix.
- Check every job page for the latest attempt, including ties between runs
  and jobs carried forward on partial reruns. Start time alone cannot
  establish job membership. A successful carried job cannot rescue a failed
  attempt. A missing push activity record cannot establish elapsed time for
  the no-check wait.
- Verify [the branch rule or private-plan exception](../usage/adopt-repo-canon.md#verify-unattended-delivery-freshness)
  with the merging credential.
- A merge queue cannot guarantee the explicit squash message. Editable
  defaults can introduce trailers.
- Expected-head merging protects against a changed head. It cannot establish
  who authorized delivery, freeze the body or settle a review thread.
  Include outdated threads when checking resolution.
- For [declared deletions](issue-contract-validation.md#footprint-and-supersession),
  review unresolved items by hand, including rule edits with omitted patches.
  A missing match on both revisions supplies no evidence of deletion.
