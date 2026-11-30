# Install a skill without adoption

Every workflow skill Repo Canon installs is an owned skill, and each one also
works on its own: you can install it without adopting Repo Canon and use it in
a repository that has none of Repo Canon's files or rules. Each Repo Canon
release publishes the skills as one bundle at the same path at its tag,
`.agents/skills/`, one directory per skill, `.agents/skills/<name>`. The
bundle directory also holds the `repository-standards` skill, which Repository
Standards installs for Repo Canon's own adoption; it is not a Repo Canon skill.

## Install from a release

Use the [skills CLI](https://github.com/vercel-labs/skills/tree/v1.5.25), the
route that Repository Standards documents for its own skills and through which
the [skills.sh directory](https://skills.sh/docs/faq) counts installations.
Name a release tag and the bundle path, and select each skill with `--skill`:

```sh
npx skills@1.5.25 add https://github.com/lutzseverino/repo-canon/tree/<tag>/.agents/skills \
  --skill grilling --agent codex --copy
```

Replace `<tag>` with a published release tag. Releases after `v0.21.0` carry
the skills' Reads sections and license notices; an earlier tag installs the
skills without them. Add `--global` to install at user scope, and select
your agent with `--agent`. Name the bundle path, not the repository: the
repository also keeps the inputs of its own adoption under `.repo-standards/`,
which hold a second copy of every skill.

The listing pins a release only through such a URL. The CLI copies the tag's
skill files and records the tag as the skill's `ref` in `skills-lock.json`.
A listing's `lutzseverino/repo-canon` source name alone names no release and
follows the default branch. `skills update` skips a skill installed this way,
because more than one path in the repository matches it; to move to a later
release, run `add` again with the later tag. Without the
skills CLI, copy `.agents/skills/<name>` from a checkout of the tag instead.

## What a skill needs on its own

A skill's `SKILL.md` ends with a Reads section when the skill reads a
repository file outside itself, such as `CONTRIBUTING.md`, `GLOSSARY.md` or
`docs/agents/issue-tracker.md`. The section names each file and what the skill
does when the file is missing, so the skill works in a repository that lacks
it. A skill that invokes another names it, as `grill-with-docs` does
`grilling` and `domain-modeling`; install the skills it names with it.

`babysit`, `triage`, `review` and `orchestrate` ship their command runtimes
and license notices in their own directories. Copy the complete skill directory,
including `runtime/` and its notices. The commands use Node.js 24 or 26 and
Git 2.38 or newer. Supply an authenticated GitHub CLI for hosted operations.
The bundled runtime requires neither adoption nor an npm install. Follow each
skill's Reads section for the policy and authority its commands require.

If a command cannot start, stop and report the startup error, the untouched PR
and head when applicable, and the remedy to repair the runtime and rerun. In a
Repo Canon source checkout, regenerate all four runtimes with
`node scripts/babysit-runtime.mjs write` and check the copies with
`node --test test/babysit-runtime.test.mjs`.

Each skill taken from Matt Pocock's skills keeps the upstream MIT License
notice in its `CREDITS.md`, and `pr` also keeps HumanLayer's, so a copy
installed on its own carries them.

To start outside any checkout, see [Create a repository](create-repository.md)
for tagged user-scope installation of `create-repository`, its adoption wrapper,
the chosen vision route's dependencies and the separately sourced adoption skill.
