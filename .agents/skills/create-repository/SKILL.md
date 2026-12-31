---
name: create-repository
description: Create a repository, install standards and continue with the owner's idea in the new repository.
disable-model-invocation: false
---

## Settle the basics

Reuse supplied answers. Ask one question at a time about what remains.

1. Confirm the name and one-line purpose. Stop if the work belongs elsewhere.
2. Settle the parent directory and, for a remote, the hosting namespace and
   visibility. If hosting access is unavailable, explain the local option.
3. Confirm the license, including “none for now”, for the installation. Ask before
   accepting legal terms.

## Create

Resolve the destination. Check it and its ancestors with Git for existing
repositories, including linked worktrees and bare repositories. Use a new
empty directory outside them. Preserve existing content.

Initialize the configured default branch, asking if unknown. Commit only
`README.md` with the confirmed name and purpose. For remote hosting, use the
supplied authenticated tool to create an empty remote with the agreed
visibility. Connect it and push the founding commit.

## Install standards

Work from the clean default branch. The source is
`https://github.com/lutzseverino/repo-canon` unless the owner named another.

If a factory will serve the repository, or its checks run outside GitHub
Actions, follow the
[Repo Standards 13 guide](https://github.com/lutzseverino/repo-canon/blob/39dd52a61f8da162f7537850520833cc5778bf43/docs/usage/adopt-repo-canon.md)
for the profile, the checks and the remote setup. The steps below are for
every other repository.

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update <source>
```

For a skills-only workbench on Repo Canon, add `--profile workbench`. For a
project on Repo Canon, before committing:

1. Add the README, the license the owner chose and the documentation the
   `repository-standards` skill describes.
2. List the checks in `.github/required-checks.json`.
3. Run `node operations/repo-canon.mjs check`.

Commit the installation, and push if there's a remote. For a project on Repo
Canon with a GitHub remote, then run `node operations/repo-canon.mjs setup`.
Report the path, the remote and anything left to do.

## Continue

In the new project, read `AGENTS.md` and take the owner's original idea
through `front-door` as any other request. A skills-only workbench already
has `front-door` and skips the project instructions. Keep subsequent
changes separate from the installation.
