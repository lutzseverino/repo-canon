# Development

This directory explains how to set up, validate, release, and maintain the
Repo Canon standards source.

## Setup and validation

Use Git 2.38.0 or newer, Node.js 24 or 26, and pnpm 11 at the
version pinned by `packageManager` in `package.json`. From the repository
root, run `pnpm install --frozen-lockfile`. The source has no build step.
For source validation, use npm to install public Repository Standards CLI
13.0.0 outside the checkout following the [source profile instructions](source-profile.md#executable-prerequisites).
Node.js 24 is the default toolchain and installed automation runtime. Authored
code stays JavaScript, typed with JSDoc where the checker needs it, so installed
scripts run with plain `node` and adopters install no development dependencies.
For a clean checkout with an external pnpm store, see the [store setup](sandbox-image-workflow.md#pnpm-store).

**Before review**, run the following checks, every test file the change
touches and focused tests for the changed behavior. Run an individual test
with `node --test test/<name>.test.mjs`. The document map below points to
focused commands and their prerequisites.

```sh
pnpm run format:check
pnpm run lint
pnpm run check
pnpm run typecheck
git diff --check
```

Review affected links, issue-form fields and consistency with confirmed
preferences. Check whitespace across the whole change against the PR base
(`git diff --check origin/main...HEAD` for a committed branch off `main`).

Use `pnpm run format` to apply Prettier. Both `.prettierignore` and
`.oxlintrc.json` exclude `vendor/`, `.repo-standards/` and `.agents/skills/`.
Prettier also skips `pnpm-lock.yaml`. Canon's authored validators in
`vendor/repo-canon/` stay in the format, lint, syntax and type checks.
Warnings and errors fail lint. Typecheck filters only diagnostics inside the
three vendored bundles imported by authored code. Run
`node --test test/typecheck.test.mjs` when changing that filter.

**Full suite.** After the local pre-review checks, rely on the hosted required
`Test` check. CI runs all tests on Node.js 24 and 26 and requires every test
job to pass. Repo Canon's required check command, `pnpm validate`, is its local
equivalent and runs format, lint, syntax and type checks in the order above, then `pnpm test`.

For each Node.js version, CI deals the test files out to five jobs with
`scripts/test-part.mjs`, and each job runs four files at once. Ten jobs let two
pull requests run side by side within GitHub's limit of 20. One file runs its tests in turn, so keep each
file under about two minutes on a hosted runner and split one that outgrows it. List a new slow file in that script.
Adoption suites answer the CLI's repeated Git reads from memory
(`test/fixtures/git-reads.mjs`). The `plain-git` suite adopts and updates with
Git alone as the control.

**All-profile source validation** is a separate check. From the repository
root, run the external CLI installed above, with no profile filter:

```sh
"$cli_prefix/node_modules/.bin/repo-standards" source validate "$PWD" --json
```

Expect `valid: true` for `standard`, `factory` and `workbench`. CI runs this
check on both supported Node.js versions.

Adopters run the command in their own development guide at their selected
[check location](adoption-compatibility.md#check-location-support). The adoption
guide covers [migration from the retired runner variable](../usage/adopt-repo-canon.md#migrate-from-the-runner-variable).
When a local required-command run reaches its own bound before opening a PR, opening
may proceed at `github` or `runner` if no check failed before the cut-off.
At `self-reported`, the worker and separate reviewer each complete the full
run. See [Opening a pull request](../../CONTRIBUTING.md#opening-a-pull-request)
and [Worker handoff](../../CONTRIBUTING.md#worker-handoff).

## Documents

- [Authoring and publication](authoring-and-publication.md): how source authoring, publication and adoption fit together.
- [Release procedure](release.md): preparing, publishing and verifying a release.
- [Adoption compatibility](adoption-compatibility.md): supported interfaces, check locations, project instructions and migrations.
- [GitHub label setup](github-label-setup.md): label provisioning, permissions and readiness probes.
- [GitHub PR integration setup](github-pr-integration-setup.md): required checks, squash defaults and recovery.
- [Pull request metadata validation](pr-metadata-validation.md): hosted checks, off-Actions entry points and local fixtures.
- [Standards update workflow](standards-update-workflow.md): opt-in updates, token selection and deferred remote setup.
- [Babysit merge script](babysit-merge.md): squash delivery, freshness gates and focused delivery checks.
- [Issue contract validation](issue-contract-validation.md): accepted shapes, readiness, workflow state and fixtures.
- [Body contract protocol](issue-contract-v2.md): activation, legacy selection and the public v2 wire interface.
- [Issue contract verdict v5 and Canon run identity](issue-contract-v5.md): grant and freshness protocol, writer identity, schema and examples.
- [Upstream skill compatibility](upstream-compatibility.md): upstream bases, runtime repair, read-set checks and reconciliation.
- [Repository README check](repository-readme-check.md): GitHub About comparison and focused checks.
- [Sandbox image build workflow](sandbox-image-workflow.md): toolchain builds, the pnpm store and workflow fixtures.
- [Documentation and Project README checks](documentation-check.md): navigation, links and repository conformance.
- [Documentation scope drafter](documentation-scope-drafter.md): scope discovery and fixture commands.
- [typescript-node stack check](typescript-node-stack-check.md): manifest checks, workspace readers and retained-resource fixtures.
- [typescript-node stack scope drafter](typescript-node-stack-scope-drafter.md): identifying Projects from workspace manifests.
- [Standards source profile](source-profile.md): executable prerequisites, all-profile validation and adoption fixtures.
- [Skill exercises](skill-exercises.md): fixture builders, harness setup and workflow scenarios.
- [TypeScript web stack checks](typescript-web-stack-check.md): manifest and shadcn holder checks.
- [TypeScript web stack scope drafters](typescript-web-stack-scope-drafter.md): membership, shared consumers and discovery fixtures.
