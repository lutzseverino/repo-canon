# Standards update workflow

For Repo Standards 13 adopters, keep the full action pin and release comment
in [the caller template](../../workflows/standards-update.yml) aligned with
`update-command` in `standards.yaml`. The launcher can lag the CLI floor.
Check both entry points with
`node --test test/standards-update-command.test.mjs test/shared-workflows.test.mjs`.
See [automated updates](../usage/adopt-repo-canon.md#automated-updates)
for permissions, opt-in and deferred setup.

## Run outside Actions

Follow the same checkout and token instructions there. Use Node.js 24 or 26,
Git, Bash and access to npm and GitHub. Serialize runs because they push to
the same `repo-standards/update` branch.

```sh
npm exec --yes --package @lutzseverino/repo-standards@12.0.0 -- repo-standards-update
```

Append `--repository owner/name` if the GitHub repository cannot be inferred
from `origin`. The token covers API calls and HTTPS pushes. An SSH remote
needs its own push credential.
