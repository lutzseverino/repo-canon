# Create a repository

Try “Use create-repository to start a repository for my field notes.”
The skill creates the repository, installs standards and continues with your
idea there. The workbench profile includes it. Outside a workbench, install
it at user scope.

## Install before starting

Run this outside every Git checkout, so the skill is available before the new
repository exists. Choose your agent with `--agent`; the example uses `codex`.
The [standalone installation guide](install-skills.md#install-from-a-release)
explains tagged installation and updates.

```sh
canon_tag='<published-tag>'
npx skills@1.5.25 add "https://github.com/lutzseverino/repo-canon/tree/$canon_tag/.agents/skills" \
  --global --agent codex --copy --skill create-repository
```

## What it does

1. It asks for the name, purpose, parent directory and license, and for a
   remote, the hosting namespace and visibility. It uses a new empty directory
   outside existing repositories.
2. The first commit holds only a README with the name and purpose. With hosting
   access, it creates an empty remote and pushes that commit.
3. It installs Repo Canon, or the source you name, with
   [the command in the README](../../README.md#installation), adds what the
   rules ask of a project and commits the result.
4. It takes your idea through `front-door`, as in any other repository.

Without hosting access, or when you choose local only, the repository stays
local. To publish it later, create an empty remote, push the default branch and
run `node operations/repo-canon.mjs setup`.
