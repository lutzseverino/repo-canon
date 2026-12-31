# GitHub integration

Use [remote setup](../../guidance/github-repository-configuration.md#remote-setup)
for the Repo Standards 13 probes, fixes and first delivery. The small
installer's [setup command](../../operations/repo-canon.mjs) runs only the
label and PR fixes. Review the effects of **both** before using
`setup --overwrite`. Each fix can write even when the other needs confirmation.

## Recover setup

Check [prerequisites and confirmation rules](../usage/adopt-repo-canon.md#remote-setup).
A successful probe establishes access only. After an interruption inspect
the reported effects and rerun against live state. Git cannot roll back
remote settings. An in-place label rename leaves the original application
event unchanged. Check readiness separately.

Check the default branch's workflow **file**. GitHub's workflow list can
retain deleted workflows. Requiring a check before its trigger exists
would block the very PR installing it. Distinguish GitHub's explicit
`Branch not protected` from an ambiguous 404. Preserve existing classic
check-to-app bindings, other rules and bypass actors.

Setup can skip protection only for a private repository when **both** classic
protection and ruleset listing report GitHub's upgrade-or-make-public 403.
The integration refusal accepted when
[checking classic protection before merge](../usage/adopt-repo-canon.md#verify-unattended-delivery-freshness)
does not qualify during setup.

## Public repository Actions event policy

A public repository can have a required check and a workflow yet get no
`pull_request_target` run. At the GitHub location, once the workflow is on
default, check the repository Actions policy `Repo Canon PR metadata events`.
It needs active enforcement, `.github/workflows/pr-metadata.yml` included
without a matching exclusion, and `pull_request_target` allowed by
`restrict_action_events`.

Resolve duplicate policy names, confirm changes to existing policy and
preserve unrelated conditions and allowances. The API needs Administration
write. Verify an actual run after setup. Organization or enterprise policy
can still block it beyond repository readback. Keep the
[trusted event boundary](pr-metadata-validation.md).

Test changes with `pnpm run test:github-pr-integration` and
`node --test test/github-label-setup.test.mjs`.

## Factory image

Keep Dockerfile execution on an unprivileged pull request event.
To reproduce the hosted comparison, check out the requested head with
both histories and a Docker daemon available.

```sh
node vendor/repo-canon/sandbox-image.mjs "$BASE_SHA" "$HEAD_SHA"
```

Use full SHAs. At `runner`, configure the named runner to invoke this
command on every pushed PR head. Append `owner/repo` and supply
`POSTERN_TOKEN` with commit-status write permission to post the
`Sandbox image` status. Merge does not require it.

A successful skip says nothing about base image drift or a change to the
command alone. Force a toolchain build with
`docker build - < .scriptorium/Dockerfile`. No checkout files are available
to COPY. The host adds the agent layer later.
