# Install skills separately

Repo Canon designs its skills for [adopted repositories](adopt-repo-canon.md).
Adoption installs each profile's skills together. When installing a skill
separately, include all the skills it names and those that own linked files
or imported modules. Follow their dependencies in turn. The target still
supplies the configuration and authority the work needs.

## Install from a release

For skills other than `babysit` and `triage`, use the [skills CLI](https://github.com/vercel-labs/skills/tree/v1.5.25), the
route that Repository Standards documents for its own skills and through which
the [skills.sh directory](https://skills.sh/docs/faq) counts installations.
Name a release tag and the bundle path, and select each skill with `--skill`:

```sh
npx skills@1.5.25 add "https://github.com/lutzseverino/repo-canon/tree/<tag>/.agents/skills" \
  --skill review --skill codebase-design --agent codex --copy
```

Replace `<tag>` with a published release tag. Add `--global` to install at
user scope and select your agent with `--agent`. Name the bundle path
because the repository also holds upstream skills under `vendor/`.

The CLI copies the files from the tagged URL and records the tag as the
skill's `ref` in `skills-lock.json`. The source name `lutzseverino/repo-canon`
alone follows the default branch. When several paths match a skill,
`skills update` can skip it. To upgrade, repeat `add` with the new tag.
Without the CLI, copy `.agents/skills/<name>` from a checkout of that tag.

## What a skill needs on its own

Keep complete skill directories side by side from the same release.
For example, `triage` imports commands from `babysit`.
Repo Standards 13 supplies its own `repository-standards`. Repo Canon's is
`rules/SKILL.md`, with the rules beside it.

Use Node.js 24 or 26 for the commands below.
For hosted operations, supply an authenticated GitHub CLI.

For `babysit` and `triage`, use Git 2.38 or newer. Keep a complete checkout
of the release tag so both commands use its shared validator and schema.
Link the skill directories from the checkout into your agent's skills
directory. Run the linked scripts from the destination repository.

Use `review` with `codebase-design` for advice. `council` repeats `review`
until your target is reached. Both need Git 2.40 or newer because the
review helper runs `git check-attr --source`.

If a command cannot start, stop and report the startup error, the untouched PR
and head when applicable, and the remedy to repair the runtime and rerun. In a
Repo Canon source checkout, regenerate the runtime manifests and copies with
`node scripts/babysit-runtime.mjs write` and check the copies with
`node --test test/babysit-runtime.test.mjs`.

Each skill taken from Matt Pocock's skills keeps the upstream MIT License
notice in its `CREDITS.md`, and `pr` also keeps HumanLayer's, so a copy
installed on its own carries them.

To start outside any checkout, see [Create a repository](create-repository.md)
for user-scope installation of `create-repository`.

## Migrate older installations

Finish or archive any plans that use the old `orchestrate` scripts before
updating. The update removes those scripts and `retro`, and replaces
`work` with `front-door`.

Review the changes to managed skills and links. Check for local copies
and saved prompts that still refer to retired skills or rules. Point them to
`comment` for posting, `triage` for readiness and `babysit` for delivery.

- Use `review` for `code-review`. It now only gives advice. Use `babysit` where
  you used `review` to deliver a pull request. The round command and stop card
  moved there too, and `ownership-facts.mjs` moved to `review`.
- Use `grilling` for `grill-with-docs`. Ask for publication when you want
  a specification and tickets.
- Bring work from `wayfinder` to the project's `AGENTS.md` with its recorded
  decisions. Existing map and child labels remain on issues. The validator
  still checks their sections and native parent and excludes them from
  readiness. Setup no longer provisions these labels.
- Use `create-repository` for `create-adopted-repo`.
