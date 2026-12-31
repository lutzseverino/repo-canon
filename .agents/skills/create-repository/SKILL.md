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

From the clean default branch, run the command below. The source is
`https://github.com/lutzseverino/repo-canon` unless the owner named another.

```sh
curl -fsSL https://repo-standards.com/repo-standards.mjs | node - update <source>
```

A repository that a factory will serve, or whose checks run outside GitHub
Actions, needs the
[older installation](https://github.com/lutzseverino/repo-canon/blob/v0.36.0/docs/usage/adopt-repo-canon.md)
instead.

For Repo Canon, use the default profile, or `--profile workbench` for a
workbench. In a project, then add the README, the license the owner chose and
the documentation its `repository-standards` skill describes, list its checks
in `.github/required-checks.json`, and run
`node operations/repo-canon.mjs check`.

Commit it. With a remote on GitHub, push and run
`node operations/repo-canon.mjs setup` in a project. Report the path, the remote
and anything left to do.

## Continue

In the new project, read `AGENTS.md` and take the owner's original idea
through `front-door` as any other request. A skills-only workbench already
has `front-door` and skips the project instructions. Keep subsequent
changes separate from the installation.
