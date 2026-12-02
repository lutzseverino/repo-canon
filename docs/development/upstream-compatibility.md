# Upstream skill compatibility

Repo Canon installs workflow skills from its owned tree, `.agents/skills/`,
under [ADR 0018](../adr/0018-install-only-workflow-skills.md) and
[ADR 0028](../adr/0028-own-every-workflow-skill-reconciled-with-its-upstream-base.md).
The unedited snapshot under `vendor/mattpocock-skills` holds their upstream
bases and the setup seeds. Adoption installs its MIT notice beside the skills
as `.agents/skills/LICENSE.mattpocock-skills`. `implement-spec` is excluded
because every factory run is a direct run under
[ADR 0012](../adr/0012-run-each-ticket-as-its-own-factory-run.md).

## Owned skills and their upstream bases

`upstream-bases.json` records the shared upstream repository, tag and commit,
shared skill edits, and an entry for each owned skill and setup file. Each entry
has its upstream `path` and own `edits` summary, or `null` when it has no own
edits. A skill written for Repo Canon has a `null` entry and no upstream base.
Shared edits apply to upstream-derived skills outside each edit's `except` list.
`standards.yaml` declares what adoption installs.

`node scripts/upstream-bases.mjs write` renders each upstream-derived skill's
`CREDITS.md` provenance paragraph: its source, tag, commit, tree link, and
shared and own edits. Every file except `CREDITS.md` is compared with the base
to check whether the recorded edits agree with the owned bytes.
License notices stay in each `CREDITS.md`, and upstream's own credits, such as
`pr`'s HumanLayer credits, stay word for word. A skill installed without
adoption therefore carries the notices that adoption installs beside it.

The skill setup files under `docs/agents/` install from themselves. Their
record entries identify each setup seed and summarize its edits; `null` means
identical to the seed. The vendored snapshot's `UPSTREAM.json` records its
identity independently for verification.

`node scripts/upstream-bases.mjs check` fails when rendered provenance differs
from the record, a base differs from the snapshot or is missing, recorded edits
disagree with the owned bytes, notices or credits are dropped, a declared skill
has no record or credits, or installation sources violate the owned-tree and
setup-file rules. `test/upstream-bases.test.mjs` exercises checking, rendering,
notice preservation and reconciliation on disposable copies.

## Checking owned skills

Run `node --test test/upstream-bases.test.mjs` for the upstream record and
reconciliation. Run `node scripts/owned-skill-reads.mjs check` for the skills'
declared external reads and `node --test test/owned-skill-reads.test.mjs` to
exercise the checker. For a changed command dependency, follow the
[standalone installation and runtime repair procedure](../usage/install-skills.md#what-a-skill-needs-on-its-own)
to regenerate and test the four shipped runtimes. Hosted commands and workbench
tracker reads require an authenticated GitHub CLI.

The checker counts paths in Markdown outside fenced code blocks and
double-quoted text. In scripts it reads the whole text, including imports.
Paths inside the skill are allowed. Declare external paths under `## Reads`
in `SKILL.md`, using literal paths, `<placeholder>` segments, `*` globs or
directories ending in `/`. Each entry says what to do if the file is missing.
A relative import from a sibling skill requires a Reads entry naming that
skill. The checker rejects agent host application names.

The read-set budget ([ADR 0048](../adr/0048-budget-the-computed-read-set.md),
amended by ADR 0056) measures bytes for every owned skill as an entry point. It
follows the skills named in each reached skill's Reads section and
counts their Markdown (except credits and licenses), named rules at their
`rules/` source, and named `CONTRIBUTING.md` and `AGENTS.md`. It excludes
scripts, configuration, domain and tracker records, workbench records and
Scriptorium status. Shared members count once, and a missing skill or rule
fails, naming the entry point and the naming skill. The comparison table prints
even when growth fails.

The PR's `Read set` check compares every owned skill's transitive read set
against the base using the head's computation. To inspect the byte totals, supply
a Git ref. To test a PR's reason for growth, also supply its description:

```sh
node scripts/read-set.mjs compare origin/main
node scripts/read-set.mjs compare origin/main --description /path/to/pr-body.md
node scripts/read-set.mjs compare <plan-base-revision>
```

For a plan, record the resolved base commit and the `orchestrate` row. Byte
growth requires a `Read set: <reason>` line in Merge Danger that passes the
[PR metadata](pr-metadata-validation.md) word and placeholder test. Editing
the description reruns the check. The per-file word ceiling has no override.
[Word exceptions](../../scripts/skill-word-exceptions.json) may only shrink
against the PR base. Remove each exception when its file is compliant or
deleted. For a plan base predating the word guard, compare bytes to that base
and apply the current ceilings and frozen allowances.
[ADR 0056](../adr/0056-cap-each-skill-file-and-ship-its-command-runtime.md)

`pnpm validate` checks read-set membership, word ceilings and frozen
allowances through the conformance suite. `AGENTS.md` keeps its map line cap
and `improve-codebase-architecture` keeps its 200-line limit. The PR's `Read set`
check enforces exception history against the PR's base commit.

## Vendored skills

The record inventories the upstream bases used by owned files. The snapshot
also retains the GitLab and local tracker setup seeds.

The undeclared promoted skills are left out: `ask-matt`, `grill-me`, and
`setup-matt-pocock-skills` only set up or route the others, `implement-spec`
builds a whole specification in one run, and `teach`, `to-questionnaire`,
`wait-what`, `handoff`, `retro`, and `wizard` are personal skills that the
[adoption guide](../usage/adopt-repo-canon.md#recommended-personal-skills)
recommends installing at user scope. The workbench profile separately ships
Canon's own `retro` skill, with no upstream base.

Experimental skills are excluded; the pinned tree has no top-level
`experimental` skill category. The `in-progress`, `misc`, and `deprecated`
categories are also outside this promoted set. The selected skill files contain
no concrete dependency on any of those exclusions. Harness capabilities such as
subagents, context controls, browser access, and authenticated tracker tools
remain runtime requirements.

Sources: [promoted manifest](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/.claude-plugin/plugin.json),
[upstream taxonomy](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/CLAUDE.md).

## Snapshot review and verification

The pinned plugin manifest was reviewed against the declared selection. The
vendored snapshot contains the selected skill directories and setup seeds, the
retained `LICENSE`, and the plugin manifest at
`vendor/mattpocock-skills/.claude-plugin/plugin.json` as provenance. Every vendored upstream byte, including referenced templates,
scripts, agent metadata, and supporting Markdown, matches the base commit.

Concrete local links from `SKILL.md` files resolve within their complete skill
directories. The owned skills invoke only other declared skills. References to
subagents, context controls, browsers, issue-tracker clients, and similar
harness facilities describe runtime prerequisites; they are not missing source
dependencies. This inventory and content review does not exercise any skill; the
[skill exercise procedure](skill-exercises.md) does.

Standards maintainers can reproduce the byte comparison from the repository
root. These commands intentionally verify content and do not run the skills:

```bash
set -eu
upstream_checkout="$(mktemp -d)"
git clone https://github.com/mattpocock/skills.git "$upstream_checkout"
git -C "$upstream_checkout" checkout --detach \
  24fe0ef7737efae15c87225755e9f6f5965e4888

skills='engineering/code-review engineering/codebase-design
engineering/diagnosing-bugs engineering/domain-modeling engineering/grill-with-docs
engineering/implement engineering/improve-codebase-architecture engineering/pr
engineering/prototype engineering/research engineering/tdd engineering/to-spec
engineering/to-tickets engineering/triage engineering/wayfinder
productivity/grilling
productivity/writing-for-agents'
seeds='domain.md issue-tracker-github.md issue-tracker-gitlab.md
issue-tracker-local.md triage-labels.md'
setup=skills/engineering/setup-matt-pocock-skills

expected_snapshot="$(mktemp -d)"
mkdir -p "$expected_snapshot/skills/engineering" \
  "$expected_snapshot/skills/productivity" "$expected_snapshot/$setup"
cp "$upstream_checkout/LICENSE" "$expected_snapshot/LICENSE"
mkdir -p "$expected_snapshot/.claude-plugin"
cp "$upstream_checkout/.claude-plugin/plugin.json" "$expected_snapshot/.claude-plugin/plugin.json"
for skill in $skills; do
  category="${skill%%/*}"
  name="${skill#*/}"
  cp -R "$upstream_checkout/skills/$skill" \
    "$expected_snapshot/skills/$category/$name"
done
for seed in $seeds; do
  cp "$upstream_checkout/$setup/$seed" "$expected_snapshot/$setup/$seed"
done
diff -ru -x UPSTREAM.json "$expected_snapshot" vendor/mattpocock-skills
```

## Upstream reconciliation

Owned skills and setup files change only through a reviewed Repo Canon
standards release. An adopting repository's contributors do not update them
independently. Repo Canon edits an owned skill whenever its workflow needs it,
and records the change in `upstream-bases.json`, then runs `write`.

Each upstream release Repo Canon takes is one reconciliation ticket. A
standards maintainer checks out the release's exact commit, reviews the plugin
manifest and the complete diff from the current base, and decides whether a
new or changed promoted skill is a workflow skill under
[ADR 0018](../adr/0018-install-only-workflow-skills.md). They then stage the
next snapshot outside the checkout, reusing the `skills`, `seeds`, and `setup`
lists from the byte comparison above, amended for the reviewed selection:

```bash
set -eu
proposed_tag=replace-with-reviewed-tag
proposed_commit=replace-with-reviewed-full-commit-sha
next_upstream_checkout="$(mktemp -d)"
git clone https://github.com/mattpocock/skills.git "$next_upstream_checkout"
git -C "$next_upstream_checkout" checkout --detach "$proposed_commit"
git -C "$next_upstream_checkout" diff \
  "24fe0ef7737efae15c87225755e9f6f5965e4888..$proposed_commit" -- \
  .claude-plugin/plugin.json LICENSE skills

next_snapshot="$(mktemp -d)/mattpocock-skills"
mkdir -p "$next_snapshot/skills/engineering" \
  "$next_snapshot/skills/productivity" "$next_snapshot/$setup" \
  "$next_snapshot/.claude-plugin"
cp "$next_upstream_checkout/LICENSE" "$next_snapshot/LICENSE"
cp "$next_upstream_checkout/.claude-plugin/plugin.json" \
  "$next_snapshot/.claude-plugin/plugin.json"
for skill in $skills; do
  category="${skill%%/*}"
  name="${skill#*/}"
  cp -R "$next_upstream_checkout/skills/$skill" \
    "$next_snapshot/skills/$category/$name"
done
for seed in $seeds; do
  cp "$next_upstream_checkout/$setup/$seed" "$next_snapshot/$setup/$seed"
done
printf '{\n  "repository": "https://github.com/mattpocock/skills",\n  "tag": "%s",\n  "commit": "%s"\n}\n' \
  "$proposed_tag" "$proposed_commit" > "$next_snapshot/UPSTREAM.json"
```

Reconcile every owned skill and setup file with the staged snapshot. The
command three-way merges each owned file from its base in
`vendor/mattpocock-skills` to the same path in the staged snapshot with
`git merge-file`. With `--dry-run` it only lists what would change:

```bash
node scripts/upstream-bases.mjs reconcile "$next_snapshot" --dry-run
node scripts/upstream-bases.mjs reconcile "$next_snapshot"
```

Each changed file prints one line: `merged`, `added`, `removed`, or
`conflict` with its reason. `No owned file changes.` means nothing changes. The
command exits `0` when every change merged cleanly, `2` when a conflict
remains, and `1` for invalid arguments or a path that is not a staged snapshot.
A conflicting file holds `<<<<<<< owned` and `>>>>>>> upstream` markers;
resolve each by judgment, keeping what Repo Canon's edit needs and what the
upstream change adds. A change to upstream's own `CREDITS.md`, a file changed
upstream but removed from the owned copy, a base missing from the staged
snapshot, and a missing record or a base that is not the vendored snapshot
are reported as conflicts to resolve by hand. A dry run against the
current base, `node scripts/upstream-bases.mjs reconcile vendor/mattpocock-skills --dry-run`,
prints `No owned file changes.`; `test/upstream-bases.test.mjs` runs it.

Then replace the base snapshot and record the new base:

```bash
git rm -r --quiet vendor/mattpocock-skills
cp -R "$next_snapshot" vendor/mattpocock-skills
git add vendor/mattpocock-skills
```

Update the shared upstream identity and affected edit summaries in
`upstream-bases.json`, then render and verify the provenance:

```bash
node scripts/upstream-bases.mjs write
node scripts/upstream-bases.mjs check
```

Update the tag, commit, and per-file SHA-256 values in
`test/fixtures/mattpocock-v1.3.1.json` from the independent upstream checkout,
renaming the fixture and its test reference for a new tag. The fixture records
every promoted file, vendored or not. The repository conformance suite compares
the declared skills to the workflow skill list, checks that the vendored tree
holds only owned skills' bases and setup seeds, that every vendored upstream
byte matches those digests and that `UPSTREAM.json` names the same tag and
commit, and checks that no installed skill routes to an undeclared skill. The
manifest is provenance, not an installed adopter file.

Run `node scripts/read-set.mjs compare origin/main` after updating the
snapshot and its record. Include every reported word-ceiling change in the
reconciliation pull request. Frozen word exceptions keep their original
allowances until the corresponding files reach compliance.

Rerun the byte comparison with the proposed commit, review all resource
references and runtime prerequisites, and exercise the changed skills through
the [skill exercise procedure](skill-exercises.md). Release review then decides
whether to distribute the reconciled skills. Vendored bytes are never edited to
adapt Repo Canon conventions; the owned copies carry them.

## Native issue shapes

The four public templates do not prohibit the installed skills' native issue
formats. Validation must recognize the applicable contract and workflow.

| Shape                        | Required structure and readiness meaning                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native specification         | Problem Statement, Solution, User Stories, Implementation Decisions, Testing Decisions, Out of Scope, Further Notes. A reviewed specification can be `state:ready` without intake triage or a brief.              |
| Native implementation ticket | Optional Parent, What to build, Acceptance criteria, Blocked by. A reviewed ticket can be `state:ready` even when blockers remain open.                                                                           |
| Triaged request              | Agent Brief with the seven required fields; prepared mode keeps comments, active body mode selects the body or exact unchanged inventoried legacy source. Body migration preserves one verbatim Original request. |
| Wayfinder map                | Destination, Notes, Decisions so far, Not yet specified, Out of scope. An initially empty decisions section is valid; label wayfinder:map.                                                                        |
| Wayfinder child              | Question; one wayfinder research/prototype/grilling/task label. Eligibility uses open state, assignment, and blockers rather than requiring intake labels or a brief.                                             |

The `github-repository-configuration` rules state the Agent Brief and
Wayfinder shapes the validator enforces, citing `triage` and `wayfinder` as
methods. Recognize GitHub form heading levels and harmless casing differences. Optional
unanswered fields are not missing required content. Native parent/dependency
relationships can carry information outside the body.

The shared brief-approval and revision-invalidation convention is this author's
addition. Upstream has no approved-revision selector or immutable approval
marker. Do not treat matching a heading, an AI preamble, or passing structural
validation as proof of human approval or authorization.

Sources: [to-spec](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/skills/engineering/to-spec/SKILL.md),
[to-tickets](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/skills/engineering/to-tickets/SKILL.md),
[triage](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/skills/engineering/triage/SKILL.md),
[wayfinder](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/skills/engineering/wayfinder/SKILL.md).

## Shared instructions and configuration

Upstream setup provides a reusable Agent skills section, not the complete
shared AGENTS.md chosen here. It ordinarily preserves surrounding repository
instructions. The author's whole-file ownership choice therefore relies on the
`project-agent-guidance` contextual declaration described in
[adoption compatibility](adoption-compatibility.md#preserving-project-instructions).

The GitHub seed infers repository identity from remotes. Domain conventions
support lazy glossaries and ADRs, including multiple contexts. Triage supplies
five canonical states, which Repo Canon maps to its `state:` labels, while the
complete workflow also uses `type:`, `priority:` and five Wayfinder planning
labels. Writing these configuration files does not
provision those labels on GitHub.

Source: [setup](https://github.com/mattpocock/skills/blob/24fe0ef7737efae15c87225755e9f6f5965e4888/skills/engineering/setup-matt-pocock-skills/SKILL.md).
