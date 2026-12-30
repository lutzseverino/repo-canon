# Install skills separately

Repo Canon designs its skills for [adopted repositories](adopt-repo-canon.md).
Adoption installs each profile's skills together. When installing a skill
separately, include all the skills it names and those that own linked files
or imported modules. Follow their dependencies in turn. The target still
supplies the rules, configuration and authority the work needs.

## Install from a release

For skills other than `babysit` and `triage`, use the [skills CLI](https://github.com/vercel-labs/skills/tree/v1.5.25), the
route that Repository Standards documents for its own skills and through which
the [skills.sh directory](https://skills.sh/docs/faq) counts installations.
Name a release tag and the bundle path, and select each skill with `--skill`:

```sh
npx skills@1.5.25 add https://github.com/lutzseverino/repo-canon/tree/<tag>/.agents/skills \
  --skill review --skill codebase-design --agent codex --copy
```

Replace `<tag>` with a published release tag. Add `--global` to install at user scope, and select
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

Keep complete skill directories side by side from the same release.
For example, `triage` imports commands from `babysit`.
Repository Standards supplies `repository-standards` and
`adopt-repository-standards` separately.

For `babysit` and `triage`, keep a complete checkout of the release tag so both
commands use its shared validator and schema. Link the skill directories from
the checkout into your agent's skills directory. Run the linked scripts from
the destination repository. `orchestrate` carries its runtime and notices.
Use `review` with `codebase-design` for advice. `council` repeats `review`
until your target is reached. These commands use Node.js 24 or 26 and
Git 2.38 or newer. For hosted operations, supply an authenticated GitHub CLI.

If a command cannot start, stop and report the startup error, the untouched PR
and head when applicable, and the remedy to repair the runtime and rerun. In a
Repo Canon source checkout, regenerate the runtime manifests and copies with
`node scripts/babysit-runtime.mjs write` and check the copies with
`node --test test/babysit-runtime.test.mjs`.

Each skill taken from Matt Pocock's skills keeps the upstream MIT License
notice in its `CREDITS.md`, and `pr` also keeps HumanLayer's, so a copy
installed on its own carries them.

To start outside any checkout, see [Create a repository](create-repository.md)
for user-scope installation of `create-repository` and the separate
`adopt-repository-standards` skill.

## Migrate older installations

Run the normal `repo-standards adopt` update. Review the removal of the
managed skills and their links. Remove any separate user-level copies
yourself and update saved prompts.

- Use `review` for `code-review`. It now only gives advice. Use `babysit` where
  you used `review` to deliver a pull request. The round command and stop card
  moved there too, and `ownership-facts.mjs` moved to `review`.
- Use `grilling` for `grill-with-docs`. Ask for publication when you want
  a specification and tickets.
- Bring work from `wayfinder` to the project's `AGENTS.md` with its recorded
  decisions. Existing map and child labels remain on issues. The validator
  still checks their sections and native parent and excludes them from
  readiness. Setup no longer provisions these labels.
- Use `create-repository` for `create-adopted-repo`. Install the separate
  [adoption skill](create-repository.md#install-before-starting) first.
