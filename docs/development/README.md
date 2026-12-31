# Development

Use this guide to change, test and release Repo Canon.

## Setup and validation

Use Git 2.40.0 or newer, Node.js 24 or 26 and the pnpm version pinned in
[package.json](../../package.json).
Run `pnpm install --frozen-lockfile` from the repository root. There is no
build. To keep the checkout clean, set `pnpm_config_store_dir` to a writable
directory outside it for every install. pnpm 11 uses that prefix even when
npm settings differ.

Before review run these checks, every test file you touched and focused tests
for the change. Use `pnpm run format` to apply Prettier.

```sh
pnpm run format:check
pnpm run lint
pnpm run check
pnpm run typecheck
node operations/repo-canon.mjs check
git diff --check
```

Run individual files with `node --test test/<name>.test.mjs`. Check the
committed diff against the base too, e.g. `git diff --check origin/main...HEAD`.
Review affected links, issue fields and wording. Test behavior and structure.
A test that repeats the prose can pass even when both give the wrong advice.
Check exact text only when it is part of the contract, as with a license or
wire format.

The full local check command is `pnpm validate`. CI's required `Test` runs
the suite and [source validation](source-profile.md#validate-the-source)
with public CLI 13.0.0 on both Node versions. The suite needs npm and
GitHub access. Each file runs its tests serially. Split files taking over
about two minutes on hosted runners and list slow ones in
[the partitioner](../../scripts/test-part.mjs).
Keep the plain Git adoption suite as a control for the cached Git reads.

## Documents

- [Standards source](source-profile.md): change the two manifests, validate profiles and check Canon itself.
- [Skill maintenance](upstream-compatibility.md): check dependencies and size, update credits and reconcile upstream.
- [Skill exercises](skill-exercises.md): observe behavior in isolated sessions and clean up.
- [GitHub integration](github-pr-integration-setup.md): recover setup and verify enforcement and image builds.
- [Pull request checks](pr-metadata-validation.md): post results off Actions and preserve merge evidence.
- [Issue contract validation](issue-contract-validation.md): compare selectors, evaluate issues and activate body publication.
- [Issue contract verdict v5](issue-contract-v5.md): implement a reader and check live eligibility.
- [Standards updates](standards-update-workflow.md): keep the launcher pins aligned and run outside Actions.
- [Release procedure](release.md): what a tag publishes, what to update with it and how to check it.
