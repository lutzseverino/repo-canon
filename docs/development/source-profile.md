# Standards source profile

`standards.yaml` defines three `repo-standards/v2` profiles, as
[ADR 0017](../adr/0017-make-the-factory-an-optional-profile.md) and
[ADR 0027](../adr/0027-give-the-workbench-its-own-profile.md) decide. The
`standard` profile selects every default declaration unchanged, for every
adopting repository. The `factory` profile adds the factory's repository files
and repository-wide workflow rules to it, for a repository a factory serves.
The `workbench` profile excludes every default declaration except the workflow
skills, the files their executables import and the license notices, for the
owner's workbench. It preserves the workbench's own `AGENTS.md`.
The source identity is `repo-canon`,
and its compatibility contract is the open-ended minimum
`requires.repo-standards: ">=13.0.0"`. Public CLI 13.0.0 is the oldest version
this source was validated against and the first that records
[platform accounts](../usage/adopt-repo-canon.md#declare-trusted-accounts). The profile and declaration `check-locations` keys
let the standard and factory profiles offer `github`, `runner` and
`self-reported` and install Repo Canon's workflows only at `github`.
The CLI also accepts an optional discovery
declaration with no scope, which all three TypeScript stacks need to stay out of repositories
without a matching Project. Its check request
`invocation` field, which earlier CLIs also supply, lets
`documentation-navigation` prove scope coverage only during adoption runs,
while standalone checks continue checking content. The range gates which CLI versions may
select it and is never re-validated afterwards. No profile implies a
release or successful adoption.

## Policy and ownership map

| Policy or material                                                                                               | Declaration IDs                                                                                                                                             | Source material and operations                                                                                                                                                                                                                                                                                                                                                | Ownership                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Shared contribution and agent workflow                                                                           | `agent-guidance`, `contribution-guidance`, `agent-configuration-index`, `domain-configuration`, `issue-tracker-configuration`, `triage-label-configuration` | Root guidance, the `docs/agents` index, and the owned skill setup files under `docs/agents`, each installed from itself, with their upstream bases, the vendored setup seeds for GitHub, recorded in `upstream-bases.json`                                                                                                                                                    | Exact files                                                                                                              |
| Issue and pull request intake                                                                                    | `bug-report-template`, `feature-request-template`, `implementation-ticket-template`, `specification-template`, `pull-request-template`                      | `.github` templates                                                                                                                                                                                                                                                                                                                                                           | Exact files                                                                                                              |
| Trusted issue contract validation                                                                                | `issue-contract-workflow`, `issue-contract-validator`                                                                                                       | Default-branch workflow and validator                                                                                                                                                                                                                                                                                                                                         | Exact files                                                                                                              |
| Trusted pull request metadata validation                                                                         | `pr-metadata-workflow`, `pr-metadata-validator`                                                                                                             | Base-revision workflow and validator                                                                                                                                                                                                                                                                                                                                          | Exact files                                                                                                              |
| Automated standards updates                                                                                      | `standards-update-workflow`                                                                                                                                 | `.github/workflows/standards-update.yml`; opt-in daily and manual Repository Standards update caller                                                                                                                                                                                                                                                                          | Exact file in the standard and factory profiles; disabled until the repository opts in                                   |
| Shared rendered Markdown interpretation                                                                          | `rendered-markdown-runtime`                                                                                                                                 | Pure interpreted-document runtime used by both trusted validators and all three documentation checks                                                                                                                                                                                                                                                                          | Exact file; also retained operation resource                                                                             |
| Rendered Markdown dependencies                                                                                   | `marked-*`, `parse5-*`                                                                                                                                      | Marked 18.0.13 and parse5 8.0.1 bundles, provenance, and license notices                                                                                                                                                                                                                                                                                                      | Exact files; also retained operation resources                                                                           |
| Installed code language statistics                                                                               | `git-attributes`                                                                                                                                            | `rules/git-attributes.md` and `guidance/git-attributes.md`; contextual assessment only, with no fixes or checks                                                                                                                                                                                                                                                               | Project-owned contextual `.gitattributes`; preserves repository-owned lines                                              |
| Shared platform validation and access                                                                            | `validator-command`, `github-validator-trigger`, `postern-bundle`, `postern-license`, `postern-provenance`                                                  | Common neutral validator command and trusted GitHub trigger; exact published Postern 1.2.0 bundle, MIT license and provenance, used by issue validation, babysit and the orchestrate wait                                                                                                                                                                                     | Five exact files; all consumers resolve the same installed relative layout without npm                                   |
| Repository license                                                                                               | `repository-license`                                                                                                                                        | `rules/repository-license.md` and `guidance/repository-license.md`; contextual assessment only, with no fixes or checks                                                                                                                                                                                                                                                       | Project-owned contextual `LICENSE`                                                                                       |
| Repository README                                                                                                | `repository-readme`                                                                                                                                         | `rules/repository-readme.md` and `guidance/repository-readme.md`; `repository-readme-structure` check                                                                                                                                                                                                                                                                         | Project-owned contextual `README.md`                                                                                     |
| Maintained Project READMEs                                                                                       | `project-readmes`                                                                                                                                           | `rules/project-readmes.md`, separate adoption and discovery guidance; `project-readme-structure` check                                                                                                                                                                                                                                                                        | Project-owned paths confirmed through v2 discovery                                                                       |
| Project-specific agent guidance                                                                                  | `project-agent-guidance`                                                                                                                                    | `rules/project-agent-guidance.md` and `guidance/project-agent-guidance.md`; contextual assessment preserves replaced `AGENTS.md` instructions from `HEAD`, with no fixes or checks                                                                                                                                                                                            | Project-owned contextual `docs/agents/project.md`                                                                        |
| Documentation and glossaries                                                                                     | `documentation`                                                                                                                                             | `rules/documentation.md`, separate adoption and discovery guidance; the documentation scope drafter as its discovery script; `documentation-navigation` check                                                                                                                                                                                                                 | Project-owned individual source, destination, index, glossary, and link-repair paths confirmed through v2 discovery      |
| GitHub labels, required check, squash settings, issue and pull request process, and optional reviewer validation | `github-repository-configuration`                                                                                                                           | Repository-wide rules, separate adoption guidance, and intentionally empty project-content discovery. The `canonical-labels`, `pull-request-integration` and `issue-contract-evaluation` remote setup fixes have read-only readiness probes. The `pull-request-reviewer` check is read-only.                                                                                  | Remote setup and validation of repository-owned optional reviewer data; no project-content paths                         |
| Optional app-author review policy validation                                                                     | `github-repository-configuration`                                                                                                                           | The read-only `factory-review-policy` check, retaining the shared `.agents/skills/babysit/review-policy.mjs` reader                                                                                                                                                                                                                                                           | Validation of repository-owned optional policy data; no project-content paths                                            |
| Comments, reviews and issue bodies agents post                                                                   | `comments`                                                                                                                                                  | Repository-wide `rules/comments.md`, separate adoption guidance, and discovery confirming no content paths or directories                                                                                                                                                                                                                                                     | Whole repository, with intentionally empty confirmed scope                                                               |
| Owned workflow skills taken from upstream                                                                        | Skills with an upstream base in `upstream-bases.json`, except `skill-triage`                                                                                | The owned tree, `.agents/skills/<name>`, whose source is its installed path; each skill's upstream base is under `vendor/mattpocock-skills`, tag `v1.3.1` (`24fe0ef7737efae15c87225755e9f6f5965e4888`), which its `CREDITS.md` names with how the skill differs from it; upstream notice retained by the configuration operation and installed by `mattpocock-skills-license` | Exact whole skill directories                                                                                            |
| Repository creation and adoption                                                                                 | `skill-create-repository`                                                                                                                                   | Original Canon skill that invokes the separately installed adoption skill and continues through the new project's agent instructions                                                                                                                                                                                                                                          | Exact whole skill directory in the workbench profile only                                                                |
| Triage routing and brief acceptance                                                                              | `skill-triage`                                                                                                                                              | Repo Canon's own `.agents/skills/triage`, whose source is its installed path; its `CREDITS.md` names its upstream base, the vendored `v1.3.1` skill, and how it differs, and it follows the installed contribution guidance and rules                                                                                                                                         | Exact whole skill directory                                                                                              |
| Delivery through review to merge                                                                                 | `skill-babysit`                                                                                                                                             | Repo Canon's own `.agents/skills/babysit`, whose source is its installed path; its `CREDITS.md` says it was written for Repo Canon, and it follows the installed contribution guidance                                                                                                                                                                                        | Exact whole skill directory                                                                                              |
| Owner-requested scored reviews                                                                                   | `skill-council`                                                                                                                                             | Repo Canon’s own `.agents/skills/council`, which calls `review`                                                                                                                                                                                                                                                                                                               | Exact whole skill directory                                                                                              |
| Releases from a planning issue                                                                                   | `skill-release`                                                                                                                                             | Repo Canon's own `.agents/skills/release`, with no upstream base; pins the default branch, holds on open native blockers and leaves the version, gates and publication to the repository's own release procedure                                                                                                                                                              | Exact whole skill directory                                                                                              |
| Owner requests in every profile                                                                                  | `skill-work`, `skill-orchestrate`                                                                                                                           | `.agents/skills/work` chooses how to react; `.agents/skills/orchestrate` works directly or through `scriptorium` and retains the earlier procedure for running plans                                                                                                                                                                                                          | Exact whole skill directory                                                                                              |
| Plan and session retrospectives                                                                                  | `skill-retro`                                                                                                                                               | Repo Canon's own `.agents/skills/retro`, with no upstream base; owns the retro record and lesson routes, reading orchestrate's workbench formats                                                                                                                                                                                                                              | Exact whole skill directory in the workbench profile only                                                                |
| `typescript-node` stack for the Projects that use it                                                             | `typescript-node-stack`                                                                                                                                     | `rules/typescript-node-stack.md`, separate adoption and discovery guidance; the typescript-node stack scope drafter as its discovery script; `typescript-node-stack-manifests` check                                                                                                                                                                                          | Optional: one project-owned `package.json` per confirmed Project, or no scope, which installs no rules and runs no check |
| Factory operations, in the `factory` and `workbench` profiles                                                    | `skill-factory`                                                                                                                                             | Repo Canon's own `.agents/skills/factory`, with no upstream base; the method for ticket handoff, holds, skip routes, recovery, pause and resume                                                                                                                                                                                                                               | Exact whole skill directory                                                                                              |
| Factory workflow, in the `factory` profile only                                                                  | `factory-workflow`                                                                                                                                          | `rules/factory-workflow.md`, separate adoption guidance, and discovery confirming no content paths or directories                                                                                                                                                                                                                                                             | Whole repository, with intentionally empty confirmed scope                                                               |
| Factory configuration, in the `factory` profile only                                                             | `factory-configuration`                                                                                                                                     | Repo Canon's own `.scriptorium/config.json`, whose source is its installed path: factory configuration version 3 with Repo Canon's three run kinds and their skills, triage's `resultLabels`, labels, `model:` label prefix, contract result and factory triage result                                                                                                        | Exact file                                                                                                               |
| Factory toolchain image, in the `factory` profile only                                                           | `factory-sandbox-image`                                                                                                                                     | `rules/factory-sandbox-image.md` and `guidance/factory-sandbox-image.md`; contextual assessment only, with no fixes or checks                                                                                                                                                                                                                                                 | Project-owned contextual `.scriptorium/Dockerfile`; explicit legacy Dockerfile/config cleanup during updates             |
| Toolchain image build, in the `factory` profile only                                                             | `factory-sandbox-image-workflow`                                                                                                                            | `.github/workflows/sandbox-image.yml`; builds `.scriptorium/Dockerfile` on pull requests changing it or the workflow                                                                                                                                                                                                                                                          | Exact file                                                                                                               |
| Upstream skill license notice                                                                                    | `mattpocock-skills-license`                                                                                                                                 | `vendor/mattpocock-skills/LICENSE`, installed at `.agents/skills/LICENSE.mattpocock-skills` beside the copied skills                                                                                                                                                                                                                                                          | Exact file outside every skill directory                                                                                 |
| HumanLayer license notice                                                                                        | `humanlayer-skills-license`                                                                                                                                 | `vendor/humanlayer-skills/LICENSE`, installed at `.agents/skills/LICENSE.humanlayer-skills` for material reproduced in the `pr` Summary                                                                                                                                                                                                                                       | Exact file outside every skill directory; also retained operation resource                                               |

The optional `typescript-astro-stack` and `typescript-vite-stack` repository
declarations own confirmed manifests, with guidance and discovery per stack,
shared web rules, one check each and retained discovery/check resources. Their
installed runtime closure includes `stack-files.mjs`, `stack-scope.mjs`,
`stack-check.mjs`, `typescript-node-stack.mjs`, `typescript-web-stack.mjs` and
`local-markdown-links.mjs` under `operations/lib/`. The Node discovery entry also selects
that shared scope implementation, so release review covers these helpers along
with all four discovery entry points and both web check entry points.

The exact validators install under `vendor/repo-canon/`: `validate.mjs` and
`validate-issue-contract.mjs`. Canon authors them at those same paths and
includes them in its source checks. The v5 schema also installs at its source path. The
[validator migration](adoption-compatibility.md#validator-executable-migration)
describes direct callers and retirement of the former `scripts/` targets.

The resolved `standard` profile combines exact files, contextual files,
repository declarations and whole skill directories. The `factory` profile
adds factory configuration, workflow and rules, and the `factory` skill.
Both profiles have three fixes and four discovery scripts. The `standard`
profile has nine checks. The `factory` profile adds the read-only
`factory-label-roles` check for the optional repository declaration.

The `workbench` profile excludes the other default declarations with
`exclude: true` and adds the `create-repository` and `retro` skill
declarations, which standard and factory exclude. It also installs `factory` for the previous orchestrator procedure. It retains skill directories and their runtime
files without rules, guidance, checks, fixes or discovery. The files are the two skill license notices, the three Postern
files that `babysit`, the `orchestrate` wait and the issue-contract validator
import, and that validator, which the `triage` readiness command imports, with its
body-source/ledger modules, v5 schema, canonical label metadata, and rendered-Markdown runtime with its Marked and parse5 bundles. The
excluded declarations include all three default workflows,
`issue-contract-workflow`, `pr-metadata-workflow` and
`standards-update-workflow`, so the profile installs nothing under `.github/`.
A new default declaration joins the workbench profile unless the profile
excludes it, so `test/workbench-profile.test.mjs` fails until it is excluded
or admitted to the list there. Exact targets are individual and disjoint from all
contextual scope. Discovery proposes individual files rather than directory
trees, globs, or adopter-specific paths embedded in this source.

Every skill declaration installs from the owned tree, `.agents/skills/` in
this repository, as
[ADR 0028](../adr/0028-own-every-workflow-skill-reconciled-with-its-upstream-base.md)
decides: each skill's source is its own installed path, so this repository
runs the skills it publishes and their relative imports resolve the same way
in source and after installation. The vendored snapshot is the upstream base
for reconciliation, never a source; the
[upstream compatibility record](upstream-compatibility.md#owned-skills-and-their-upstream-bases)
describes the base records and their check. Each skill declaration owns its
whole `.agents/skills/<name>` directory by its complete inventory, so the upstream license notice cannot be installed inside a
skill directory. The exact `mattpocock-skills-license` declaration installs the
vendored upstream `LICENSE` byte for byte as the sibling file
`.agents/skills/LICENSE.mattpocock-skills`, whose name identifies the upstream
project. Skill names are lower-case kebab-case, so that name never collides
with a skill directory.

The `humanlayer-skills-license` exact file declaration likewise installs
`vendor/humanlayer-skills/LICENSE` at
`.agents/skills/LICENSE.humanlayer-skills`. It covers the material reproduced
from HumanLayer's `show-me` in the `pr` skill's Summary section. The vendored
`UPSTREAM.json` records the upstream repository, root `LICENSE` path, and
pinned commit; no HumanLayer skill is vendored or installed.

The documentation operation resources retain the shared rendered-Markdown
module, the separate local-link module, the documentation model, the
entry-document sentence and glossary module, and complete Marked and parse5
directories with their notices. The documentation declaration's discovery
script, the documentation scope drafter, retains the same modules and
`standards.yaml`; inspection runs it read-only to draft the documentation
scope. The `typescript-node-stack` check and its discovery script, the
typescript-node stack scope drafter, both retain the shared stack module,
`operations/lib/typescript-node-stack.mjs`, and the local-link module it reads
paths through, so the draft and the check read a Project's manifests the same
way. The web stacks additionally retain `stack-files.mjs`,
`typescript-web-stack.mjs` and the shared `stack-check.mjs` or `stack-scope.mjs`
entry implementation. Node discovery retains the same scope and web helpers
to preserve web exclusions. Both optional web declarations reference
`rules/typescript-web-stacks.md`; confirmed no scope installs no rules or
checks. The [web check](typescript-web-stack-check.md) and
[web discovery](typescript-web-stack-scope-drafter.md) pages define their
execution and checked/assessed boundary. Other operation resources retain the shared GitHub operation
module, Repo Canon's MIT license and third-party notice, and every license
linked by that notice. The rendered-Markdown runtime, canonical label metadata, parser files and Postern resources are also
exact declarations because the validators and babysit import them from the
adopting repository. Each executable therefore resolves the same relative
import layout after installation or resource retention.

## Executable prerequisites

All authored operations execute with stable Node.js 24 or 26. Their manifest prerequisite is
`node --version` constrained to `>=24.0.0 <25.0.0 || >=26.0.0 <27.0.0`, with a 30-second timeout.
Node.js 22, odd majors, prereleases, and untested future majors are excluded.
The GitHub configuration operations additionally verify Git 2.18.0 or newer,
GitHub CLI 2.57.0 or newer, one unambiguous github.com remote, authenticated
access, and the required repository permissions before mutation. The GitHub
fixes declare `remote-setup`. Their readiness probes run read-only with the
same Node.js prerequisite before inspection writes anything. The Repository README check reads the GitHub About
description through the same verification and repository read, without a
permission requirement, and skips that comparison instead of failing when the
read is unavailable. Marked and
parse5 are retained resources, so adopters do not install parser packages.

Source maintainers need Node.js 24 or 26, npm, Git, and a pinned public Repository
Standards CLI that satisfies the requirement. Install the CLI outside this
repository and validate every profile without filtering:

```sh
cli_prefix="$(mktemp -d)"
npm install --prefix "$cli_prefix" --ignore-scripts \
  --registry=https://registry.npmjs.org \
  @lutzseverino/repo-standards@13.0.0
"$cli_prefix/node_modules/.bin/repo-standards" --version
"$cli_prefix/node_modules/.bin/repo-standards" source validate "$PWD" --json
```

Follow the [development guide](README.md#setup-and-validation) for focused local
checks and PR validation. CI installs the same public CLI outside the checkout
and validates every profile.

## Validation boundary

Public CLI 13.0.0 on stable Node.js 24 or 26 returns `valid: true`, no errors,
and the `standard`, `factory` and `workbench` profiles for the declared source selection, the first two offering
all three check locations and the workbench `github` alone. Local validation and CI install
`@lutzseverino/repo-standards@13.0.0`, the oldest version the requirement admits;
[ADR 0005](../adr/0005-require-an-open-ended-minimum-cli-version.md) records why
the requirement is a minimum. The release pull request records local validation outcomes and separate CI
evidence for both runtimes in its Evidence section.

Source validation checks schema, all profiles, references, operation metadata,
reserved identities, and determinable target conflicts. It executes no
operation or prerequisite and cannot establish semantic coverage or safe scope
in an adopting repository. Operation fixtures, the skill inventory review, and
the confirmed inspections, operation results, and contextual assessments of an
adoption establish those separately. Source publication follows the
[release procedure](release.md), and each
[published release](https://github.com/lutzseverino/repo-canon/releases) carries
its notes.

## Adoption fixtures

From the repository root, run the fixtures for the profile or selection you changed:

```sh
export REPO_STANDARDS_PREFIX="$cli_prefix"
node --test test/repository-wide-*.test.mjs
node --test test/validator-layout-*.test.mjs
node --test test/check-location*.test.mjs
node --test test/workbench-profile.test.mjs
```

Set the prefix to the external installation from [Executable prerequisites](#executable-prerequisites)
to reuse it, as CI does. Without the prefix, the fixtures install the public CLI
in a disposable directory. The CLI adopts from declared source inputs using local
GitHub HTTP and Git transport fixtures. Preparing the runtime still needs the npm
registry. The repository-wide suites also use real Git to fetch the published
`v0.18.0`, `v0.19.0` and `v0.27.0` tags from Repo Canon on GitHub.

Use the repository-wide suites for installed rules, skill contents and updates,
the check-location suites for fresh, migrated and switched selections, and the
workbench suite for installation and update from a repository with an empty commit.
When an installed `.mjs`, `.js` or `.sh` file is added or moved outside `vendor/`,
`.github/` and `.repo-standards/`, update both the
[Git attributes guidance](../../guidance/git-attributes.md)'s worked block and the
`.gitattributes` in `scripts/release/adoption-fixture.mjs`. The repository-wide
suite requires both to mark every such file and no repository-owned path.
