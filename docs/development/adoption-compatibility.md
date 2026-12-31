# Adoption compatibility

This document maps Repo Canon's accepted requirements to the Repository
Standards interface that supports them, and records the routes chosen where the
product leaves a gap.

## Supported source and discovery route

Use `repo-standards/v2` and the installed public CLI 13.0.0 with Node.js 24 or 26 as
the current validation and adoption baseline. Declare a minimum that was
actually validated against the released source bytes: `requires.repo-standards`
is the open-ended minimum `>=13.0.0`, the first public CLI that records the
[platform accounts](../usage/adopt-repo-canon.md#declare-trusted-accounts).
[ADR 0005](../adr/0005-require-an-open-ended-minimum-cli-version.md) states the
requirement as a minimum rather than an exact version, because the requirement
gates selection only and an exact one strands adopters. Format version and CLI
version are distinct, and the format version carries compatibility with CLI
releases above the floor.

Repository Standards CLI 13 reads the adoption records written by CLI 11 and 12.
To carry a CLI 10 adoption forward, first update with CLI 11 to a Repo Canon
release it supports, then update to this release with CLI 13. For other
retired record formats, see the CLI's
[fresh-adoption procedure](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/adoption-run.md#adopt-fresh-from-a-retired-format).

| Accepted requirement                                            | Supported mapping                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact shared files and complete skill directories               | Exact file and skill declarations; retain disjoint ownership.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Project-owned documents with known targets                      | Contextual file declarations where the target is fixed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Project READMEs at arbitrary locations, including missing files | Repository declarations with separate `guidance` and `discovery` references; an agent resolves membership from repository evidence.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Documentation reorganization around exact shared files          | Individual contextual source, destination, directory-index introduction, and link-repair paths; exact files remain outside contextual scope.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Scope review before adoption                                    | First `inspect` returns discovery evidence; `inspect --scope` validates a `repo-standards/scope/v2` proposal, whose `documentation` and three TypeScript stack entries the first `inspect` drafts by running each declaration's discovery script, the [documentation scope drafter](documentation-scope-drafter.md) and the [typescript-node stack scope drafter](typescript-node-stack-scope-drafter.md) and [web stack scope drafters](typescript-web-stack-scope-drafter.md). Review the complete inspection and pass the same proposal to `start --scope --identity`; add `--confirmed` only when `confirmation.required` is true. |
| Projects that use a stack                                       | The optional `typescript-node-stack`, `typescript-astro-stack` and `typescript-vite-stack` repository declarations, whose discovery script drafts one `package.json` per Project and proposes no scope when no Project matches; see [optional discovery](#optional-discovery-support).                                                                                                                                                                                                                                                                                                                                                 |
| Files discovered during an active adoption                      | A confirmed scope never changes during a run; the CLI's [adoption guide](https://github.com/lutzseverino/repo-standards/blob/v10.0.0/docs/usage/adoption.md#correct-a-confirmed-scope) describes correcting it.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Scope changes after complete adoption                           | Every later update, including one with unchanged pins, inspects with a fresh proposal and a fresh inspection identity. Removed paths leave governance without deleting content.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

The inspection contract below defines scope proposals. Directory trees, globs,
root write scope, and subtraction of exact descendants are not discovered
targets, and an empty scope retains its declaration and operations. Only an
optional declaration confirmed with no scope drops its rules and operations.

Use the versioned [author format](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/author-format.md),
[inspection](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/inspection.md),
and [operation protocol](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/script-protocol.md)
contracts when implementing. Discovery supplies scope resolution; contextual
project agent guidance and authored GitHub setup use the routes below.
The [release procedure](release.md) states what each release requires.

## Optional discovery support

All three TypeScript stack declarations are marked `optional: true`, so its
confirmed scope may be no scope, which a scope entry marks with
`"noScope": true`. No scope installs none of the declaration's rules and runs
none of its checks, and the adoption still assesses that no project file
belongs in its scope; an empty scope would instead make the stack's rules
repository-wide. Its drafter proposes no scope whenever it includes no
Project. CLI 10.0.0 is the first public release that accepts `optional` and
`noScope`, and earlier CLIs reject the field, so the minimum was 10.0.0 until
check locations raised it.

## Check location support

The standard and factory profiles offer `check-locations: [github, runner,
self-reported]`; the workbench profile omits the key, which means `github`
alone. Repo Canon's four workflow declarations, the issue-contract,
PR-metadata and standards-update callers and the factory's sandbox-image
workflow, apply only at `github`. Every other declaration, including the
portable validators, rules, skills, factory configuration and Dockerfile,
applies at every offered location. Repository Standards owns the selection:
its `checks` answer or `--checks` flag, the recorded `github` meaning of a
supported selection without the field, retained and headless preservation, and
the additions and removals reported when a deliberate update changes the
location. PR integration and issue evaluation setup read the selected
location from the operation request's optional `checks` field, as documented
in the script protocol. An absent field means `github`. Wait and merge tell the
location from the trusted `.github/required-checks.json`: `Runner checks`
means `runner`, `Review rerun` means `self-reported`, and any other
declaration means `github`. Declaration `checks` still names executable
operations.

Selecting `runner` or `self-reported` changes which files install, and which
account or process posts each result:

- `github`: the installed workflows post the issue-contract results,
  `PR metadata` and the hosted checks as `github-actions[bot]`.
- `runner`: the repository's runner posts the issue-contract results,
  `PR metadata` and `Runner checks` through the neutral entry point, as the
  account declared as `accounts.runner`. Readiness, wait and merge count
  only that account's results.
- `self-reported`: the worker posts `PR metadata` through the neutral entry
  point, and the separate review run posts `Review rerun` and `PR metadata`.
  Nothing posts issue-contract results.

At both off-Actions locations, PR integration setup requires `PR metadata`
without the workflow or an Actions event policy, and merge reads no PR
metadata workflow. At `runner` and `self-reported`, the
[standards update command](standards-update-workflow.md#run-outside-actions)
keeps the repository current. The runner or maintainer schedules it.
Repository Standards retains the source's `update-command` at adoption and
reports it through `outdated` at both locations. The `repository-standards`
skill names the command when an update is available. At `github`, updates
use the opt-in workflow and `outdated` omits the command.
Sources:
[author format](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/author-format.md#check-locations),
[adoption run](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/adoption-run.md#choose-the-check-location),
[script protocol](https://github.com/lutzseverino/repo-standards/blob/v13.0.0/docs/usage/reference/script-protocol.md#json-input-on-stdin).

## Required check invocation support

The minimum CLI supplies `invocation: "run"` for adoption/update checks and
`invocation: "check"` for standalone checks, which earlier CLIs also supply. The
documentation check proves scope membership only during runs; content rules
remain active between runs. An absent field conservatively preserves run-time
coverage, but cannot provide the required standalone behavior.

The contextual root `.gitattributes` declaration owns installed Repo Canon
files only. Repository Standards owns attributes for `.repo-standards/`: from
CLI 10.0.0, every installation records `.repo-standards/.gitattributes` itself
(repo-standards#323). This source requires nothing of that file. Do not create
or edit product state to imitate it.

## Preserving project instructions

The standard and factory profiles declare `docs/agents/project.md` as the contextual
`project-agent-guidance` file, with its own
[rules](../../rules/project-agent-guidance.md) and
[adoption guidance](../../guidance/project-agent-guidance.md). Adoption installs
the exact `AGENTS.md`, then the contextual work reads its replaced content from
`HEAD` and reconciles useful repository-specific instructions with any existing
project guidance. No separate preparation change is needed. A contradiction
with the standard requires the maintainer's answer and leaves the declaration
blocked until then. Projects with no useful instructions receive no empty file.

The `documentation` declaration leaves this target outside its scope. An
update whose previous confirmed documentation scope includes it keeps it out
while carrying that scope's other answers, as the
[documentation discovery guidance](../../discovery/documentation.md) describes;
the file remains under `project-agent-guidance`.

Sources: [inspection](https://github.com/lutzseverino/repo-standards/blob/v10.0.0/docs/usage/inspection.md),
[adoption sequence](https://github.com/lutzseverino/repo-standards/blob/v10.0.0/src/adoption.ts).

## Installing front-door and orchestrate

All three profiles select `skill-front-door` and `skill-orchestrate`. A normal
update adds them to projects that lacked them. It replaces the earlier
`skill-work` with `skill-front-door`, and removes `skill-retro` and
`orchestrate`'s previous procedure, scripts and runtime. Finish or archive any
plan still running on that procedure first, and point your own instructions at
`front-door`. Drop the `.agents/skills/orchestrate/**` line from Repo Canon's
block in `.gitattributes`, since the skill no longer installs code. Review local edits during inspection as for any installed skill.
Only `standard` and `factory` install the shared `AGENTS.md`. See
[Ask for work](../usage/adopt-repo-canon.md#ask-for-work).

## Scriptorium canonical input migration

The factory profile installs `.scriptorium/config.json` and
`.scriptorium/Dockerfile`. Its exact version-3 configuration links the published
`scriptorium-v4.6.1` schema through `$schema`; that schema links matching
configuration and sandbox-image documentation. All current consumers read only
this canonical configuration. Labels, skill/rule names and separate policy files
retain their meanings and locations. Standard/workbench profiles install neither
factory input.

The exact configuration's `labels.carried` mapping to `state:carried` needs a
Scriptorium host at v4.4.0 or later, the first release that accepts the carried
label role.

Use the supported `repo-standards adopt` update and complete its contextual
`factory-sandbox-image` assessment. It permits only `.scriptorium/Dockerfile`,
`.factory/Dockerfile` and `.factory/config.json`, with no directory targets:
preserve an existing canonical Dockerfile, otherwise move the legacy Dockerfile
byte for byte, then delete both legacy files (including edited config) and remove
the empty legacy directory. Unknown legacy files stay untouched and block the
assessment until separately resolved; they are outside the allowed targets.
Explicit file targets avoid the directory-removal readiness defect in public
CLI 10.0.0 ([repo-standards #497](https://github.com/lutzseverino/repo-standards/issues/497)).
Canonical content takes precedence without a migration conflict stop or content merge. The separate exact-file declaration
installs canonical config with normal exact-file confirmation. A canonical-only
repeat update keeps Dockerfile bytes. Leave CLI-owned state to the CLI; perform
all migration work within the update run.

Before either the source PR or an adopter migration PR merges, read the legacy
config from its pre-update snapshot and verify that no open issue or pull request
carries either configured `labels.hold` or `labels.releaseHold`. Record the
labels, query, time and absence in that PR. The new delivery helper reads only
canonical config from the trusted base; a legacy-only base supplies no holds
during migration. This breaking path change has no fallback. Move direct callers
to canonical inputs and use a Scriptorium release supporting them. Canon's own
source files move in its source PR, leaving `.repo-standards/` records untouched
until supported self-adoption. Repo-canon pickup remains paused from merge until
the separately owned live v4 switch; this source work does not deploy a host,
update adopters or publish a release.

## Pull request delivery migration

Adopt the factory configuration and skills together. The `review` run kind
keeps its PR argument and provider separation but invokes `babysit`. Change
hand launches for draft delivery to `babysit` too. Point round and stop-card
callers at that directory. Use `review` for advice and its directory for
ownership facts. Check for locally edited retired files that adoption kept.
The posted record and host reader stay compatible.

## Working rules migration

Updating removes `comments.md`, `planning.md`,
`github-repository-configuration.md` and `factory-workflow.md` from
`.repo-standards/rules/`. Their working rules are in the skill for each job
([ADR 0062](../adr/0062-keep-working-rules-in-skills.md)). Search your own
instructions and saved prompts for those names. Name `comment` for anything
posted, `triage` for readiness and labels, and `babysit` for reviews and
merging. The factory configuration, issue contracts, labels and check names stay
the same.

## Factory direct-contract acceptance support

Factory triage's acceptance of a reviewed direct specification or implementation
ticket uses Canon grant verdicts and Canon writer provenance. Install
[Scriptorium v5.0.0](https://github.com/lutzseverino/scriptorium/releases/tag/scriptorium-v5.0.0)
or newer on the host before adopting this version. That release ships the
[grant verdict reader](https://github.com/lutzseverino/scriptorium/issues/308)
and [Canon writer run-line emitter](https://github.com/lutzseverino/scriptorium/issues/318).
Name the host minimum in the release notes.

## Validator executable migration

Fresh adoption installs only the new exact targets, without compatibility copies:

| Former installed path                 | New installed path                              |
| ------------------------------------- | ----------------------------------------------- |
| `scripts/validate.mjs`                | `vendor/repo-canon/validate.mjs`                |
| `scripts/validate-issue-contract.mjs` | `vendor/repo-canon/validate-issue-contract.mjs` |

Direct callers and imports must migrate. For example, use
`node vendor/repo-canon/validate.mjs <neutral-input.json>`. This public path
incompatibility is a breaking change under the existing
[versioning policy](../usage/versioning.md#compatibility-for-adopters); release
notes must identify it and its caller migration. This guidance assigns no
release number and records no publication or adopter rollout.

Standard and factory select both validators; workbench selects only the
issue-contract module for triage readiness and still installs no GitHub files.
The trusted workflow commands `node .github/scripts/validate.mjs issue-contract`
and `node .github/scripts/validate.mjs pr-metadata` keep their entrypoints and
trusted checkout boundaries.

Use the ordinary `repo-standards adopt` update, review its inspection and
confirmation, complete contextual work, and check integrity. The CLI removes
former recorded targets matching their installed baseline and installs the
new selection. An edited retired target follows existing `kept` behavior:
it stays as project-owned content and leaves the installed inventory.
Reconcile its callers and configuration explicitly; retirement does not
guarantee deletion. Existing collision and confirmation rules protect content
at the new targets. Preserve unrelated scripts and configuration; leave CLI
state to the CLI.

The five adopters evidenced in [#927](https://github.com/lutzseverino/repo-canon/issues/927)
already exclude `vendor/` in both lint and format configuration. This category
covers the new namespace and later executables without inventory edits. Vendor
exclusions are repository-owned conventions, not universal tool defaults. A
repository without vendor treatment can exclude the category once. Canon
installs no tool-configuration block or replacement per-validator entries.

Before cleaning up ignore entries, establish ownership from the previous
installed inventory and the update's removed/kept results. Remove exact
exclusions for `scripts/validate.mjs` and `scripts/validate-issue-contract.mjs`
only after those installed copies retire and no retained or project-owned code
needs them. Remove `scripts/validate*.mjs` only when it existed solely for those
validators and covers no remaining code needing exclusion; otherwise preserve
it. Keep every unrelated setting and add no shared `scripts/**` exemption.
Exact document, template and workflow formatting exclusions remain outside
this change's executable-layout completion claim.

For Linguist, follow the [Git attributes guidance](../../guidance/git-attributes.md):
derive counted files from the new resolved selection, remove obsolete
Canon-owned old-path entries only after establishing their ownership, and
preserve repository-owned lines. Vendor targets already receive Linguist's
vendor treatment and need no added entries. Canon's self-adoption exception
still leaves its source without explicit vendored attributes.

## GitHub repository settings

Labels, required checks, and squash defaults need remote configuration and
readback. Local templates and workflow files cannot establish those settings.
Trusted author operations can call GitHub, but the current product does not
bind remote before-state to inspection or provide remote ownership baselines.

The selected route uses repeat-safe author operations. Their implementation
and prerequisites must be reviewed and exercised. They verify repository
identity, preserve unrelated settings,
report partial effects, block on missing permission, and verify the result.
They create missing configuration freely and return `confirmation-required`
without mutation before changing an existing chosen value; the maintainer's
`resume --confirmed` authorizes that fix's overwrite.
They must not imply remote freshness or rollback guarantees from local
inspection. They run during adoption; authoring exercises use disposable
fixtures and do not mutate live GitHub settings.

Both fixes declare `remote-setup` with a readiness probe, so adoption can
complete locally without GitHub access. Inspection runs each probe before any
write. A probe reuses its fix's preparation and role check read-only: it is
`ready` when `gh` meets the fix's minimum version, the remotes name one
github.com repository that GitHub confirms, `gh` is authenticated, and the
account has the fix's role, and `not-ready` otherwise with the reason the fix
would block with. The adopter can defer a remote setup that is not ready; the
record and `status` list it, and every later run probes again and applies it
once ready. A probe reads no setting its fix reconciles, so overwrite
confirmation and the plan-gated `PR metadata` requirement stay with the fixes.
The [label setup](github-label-setup.md#readiness-probe) and
[PR integration setup](github-pr-integration-setup.md#readiness-probe)
documents describe each probe.

Sources: [script protocol](https://github.com/lutzseverino/repo-standards/blob/v10.0.0/docs/usage/script-protocol.md),
[remote setup](https://github.com/lutzseverino/repo-standards/blob/v10.0.0/docs/usage/adoption.md#remote-setup),
[architecture](https://github.com/lutzseverino/repo-standards/blob/v10.0.0/docs/development/architecture.md).
