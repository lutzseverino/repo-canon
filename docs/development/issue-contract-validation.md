# Issue contract validation

The `Issue contracts` workflow validates issue structure from the repository's
trusted default-branch code. It runs when issues open, reopen, or close, for
issue body and label changes, and for created, edited, or deleted issue comments.
Pull request comments are ignored. A `repo-canon-issue-contract` repository
dispatch requests a fresh evaluation after host proof persistence or activation;
it carries an issue number, shares that issue's serialization and grants no
acceptance to its sender.
Its `validate` job runs on `ubuntu-latest`. The workflow installs only at the
`github` check location; the [runner rules](../../rules/github-repository-configuration.md#installed-workflow-runners)
describe the location and the retired runner variable.
The workflow checks out the default branch explicitly and treats issue and
comment Markdown only as data.

The [body contract protocol](issue-contract-v2.md) describes the prepared
and body selectors, durable cutoff and host publication interface. Both
selectors publish the [v5 verdict](issue-contract-v5.md). The revision
serialization and cutoff keep their existing meaning.

The adapter fetches the issue before reading its discussion, timeline,
relationships, edit revision or roles. It skips a fetched closed issue and
leaves its labels and feedback intact. On open issues the adapter fetches
the snapshot, calls the pure `decideIssueContract` decision and applies its
feedback write. Body mode also maintains its existing durable source record.
The validator makes zero label writes.

The trigger identifies the event the evaluation observed. For an issue
opening or a deleted Brief it also supplies facts missing from the current
snapshot. For a human readiness trigger the adapter waits within its existing
bound for the corresponding timeline event before deciding. Missing facts
leave the previously recorded grant intact and return an error.

## Contract structure

The validator recognizes these contracts, and the
`github-repository-configuration` rules state the Agent Brief and Wayfinder
shapes for adopters:

- bug and feature request forms, including optional unanswered fields;
- specification forms and native specifications;
- implementation forms and native tickets, with an optional parent;
- triaged requests whose selected Agent Brief starts with a lead line, the
  upstream AI preamble, or that preamble then a lead line, with the
  `Agent Brief` heading directly after it and any triage notes below the
  brief. A lead line is one line holding a status marker from the comment
  rules' table, then bold text; the bare lead line carries no disclosure, and
  no host frame or footer is read. The two disclaimer shapes stay accepted for
  one release, as ADR 0044 decides;
- Wayfinder maps, whose initial `Decisions so far` section alone may be empty;
  and
- Wayfinder children with exactly one planning label and a parent map.

Heading levels and casing do not affect recognition. Required fields reject
empty content, template comments, and GitHub's `_No response_` placeholder.
The validator uses the repository's pinned Marked and parse5 resources so
contract syntax in fenced or indented code, inline code, and HTML comments
remains example content, and required fields are evaluated by their rendered
visible content. In prepared mode, structural recognition of a direct
specification or implementation ticket body happens before required-section
validation. That body takes precedence over every brief comment, including
when it is malformed. Otherwise the newest Agent Brief comment by any author
is selected, otherwise the body. There is no timestamp contest or fallback
from an invalid selected source. An edit keeps the selected comment at its
new authenticated source version; deletion selects the latest remaining eligible brief, otherwise
the body, without carrying approval.

Active body mode selects a body Agent Brief, a native body contract where
cutoff history permits it, or the exact unchanged legacy source inventoried at
cutoff; it never selects a new comment. Prepared precedence cannot override
protected legacy, migration or retirement states. The shared content
recognizer supplies native kind to source selection and the readiness command's
specification decisions. Wayfinder labels still select the Wayfinder contract
before either form and keep their existing routing. Category labels never
select a source or kind. The validator alone identifies the contract; the
factory reads no issue body. A content-recognized intake/triaged `wontfix`
outcome without an Agent Brief needs no brief; category labels cannot turn a
direct contract into that outcome.
Native parent and blocking relationships are read through Postern. On GitHub,
body-only links in `Parent` and `Blocked by` sections do not supply
relationships. An open blocker does not make a complete contract invalid.

Rendered visibility, text, links, heading provenance, and outermost section
regions come from the shared pure interpreted-document runtime installed at
`operations/lib/rendered-markdown.mjs`, as do the token-span and inline-text
helpers the validator imports. Issue policy remains in the validator:
contract-source selection and exact revision bytes still use the original
Markdown, Agent Brief syntax still uses source tokens, and relationship
evidence remains prose-only. HTML `title` content stays non-rendered for issue
contracts. Parse5's fragment handling continues to expose text from a bare
`head` wrapper as body text. Keyboard-input text remains visible relationship
evidence, while image alt text does not establish a relationship. These retain
the issue-specific edge behavior.

The brief's Category content must still be `bug` or `enhancement`. Missing,
multiple or mismatched `type:` labels are reported classification discrepancies,
not structural errors or readiness gates. Bug/feature forms, unrecognized
triaged requests, body briefs and comment briefs all follow that distinction.
A category change cannot change source, content-derived kind, revision,
validity or readiness. Direct specifications and implementation tickets do not
need intake categories or an Agent Brief. Wayfinder planning labels and routing
remain separate.

## Source-change inventory

Before publishing a source-selection update, compare the previous and proposed
production validators against every open issue in the destination repository,
including held, skipped and unready issues. Run the maintenance command from
the proposed Repo Canon source checkout with the existing supplied credential;
use an immutable full checkout of the previous installed validator so its
relative imports resolve:

```sh
node scripts/issue-contract-source-inventory.mjs capture \
  --repo OWNER/REPO --output /tmp/contracts.json
node scripts/issue-contract-source-inventory.mjs compare \
  --input /tmp/contracts.json \
  --before /path/to/old-checkout/vendor/repo-canon/validate-issue-contract.mjs \
  --output /tmp/source-switches.json
```

The inventory tool is maintained in the source checkout; adoption does not
install it. Capture retains complete paginated issue/discussion histories,
authenticated body/comment edit identities and available recorded source
transitions. Deleted discussion text cannot be recovered from a current list;
non-resurrection also relies on durable or previously authenticated transition
records. Missing, redacted, unreadable or incomplete required history cannot
produce a complete-inventory verdict. Preserve the capture and full comparison
with the pull request or run artifact, with a lasting summary there; maintained
documentation holds the procedure rather than a dated evidence dump.

Capture records the resolved result account and its diagnostic alongside the
trusted check location. At `github`, the fallback must name the Actions account.
At `runner`, the configured publisher must be readable. A configured factory
result author must agree with the resolved account.

In prepared mode, unreadable current-edit proof or malformed or changing
history responses stop evaluation before it publishes a result. A redacted historical body or newer-comment edit made at or
after the previous evaluation publishes a source-change invalidation when it
can affect selection. Earlier redactions leave later readable edits subject to
the usual continuity checks, so a fresh review can restore readiness.

Compare exact selected source, content-derived kind and revision, not a
heading sample or only the final diff. Record every switch and every corrected
old error kind that changes the hash. A changed selected source/edit needs a
fresh notice and authorized review, with no inherited approval. Genuinely
unchanged selected sources must retain exact revision bytes. The tool mutates
no issue, label or readiness and its comparison grants none. Repeat capture
and comparison before publication so a changing discussion cannot silently
escape the inventory. Adopters follow the same
[pre-update check](../usage/adopt-repo-canon.md#check-contract-source-changes).

## Seams release boundary

New Agent Brief revisions require non-placeholder **Seams** after Out of scope.
The writer and independent reviewer use `codebase-design`'s
[Ownership check](../../.agents/skills/codebase-design/OWNERSHIP.md).
`No trigger` passes structure; the validator makes no semantic ownership judgment.
Native specifications and implementation tickets keep their existing shapes.

`release:prepare <version>` pins `seamsReleaseTag` once in the distributed
validator for the first stable shipping release. Later releases retain that tag.
At evaluation, `resolveSeamsBoundary(connection)` uses the authenticated GitHub
transport against Repo Canon, reading the pinned tag's annotated object/commit
and its ordinary release's `published_at`. The resulting
`{tag,commit,publishedAt}` is the standard-owned immutable identity. No new
receipt, adopter configuration, clock, issue-age or install-date inference is used.
A missing/unprepared/mismatched/lightweight tag, missing/draft/prerelease release,
or failed read reports an unresolved Seams boundary and writes no labels or
feedback. The [release procedure](release.md) gates publication and verifies and
records the resolved identity. Publication and tags remain immutable.

The synchronous `decideIssueContract` consumes that resolved identity as
`snapshot.seamsBoundary`; offline callers supply the authenticated fixed facts,
as the fixtures do. A Brief without a resolved identity holds without mutation.
The adapter resolves it before any source-ledger or readiness mutation. Its
optional final resolver argument is a dependency-injection seam, not a repository
policy or environment setting; the neutral CLI and trusted trigger use the same
resolver and accept an injected resolver in their programmatic options.

Before enforcing Seams, classification uses the body migration's selected
source and unchanged revision serialization. Only a trusted versioned validator
approval of that exact revision/source can establish an exemption. Its evaluation,
first revision publication and actual authorized label-review event must all
strictly predate the cutover; equality is new work. The publication precedes the
review, the review precedes or equals its evaluation, and any source edit time
also predates cutover. Missing/unreadable/unrelated or awaiting-review evidence
never qualifies. Pre-release age alone never qualifies an unapproved Brief.

A stored approval naming a former name of `state:ready`, currently
`ready-for-agent`, counts as `state:ready`. The same standard-owned former-name
declaration drives canonical-labels setup's in-place renames. The exemption's
review-event lookup accepts either name while still requiring the recorded event
ID and actor. Written results use `state:ready` in both `label` and
`seamsExemption.label`, including when retaining v3 evidence under a former name;
readiness transitions still require the current
name: `ready-for-agent` events cannot establish or retain readiness after a rename,
so a fresh review is required as the adoption guidance states.

### Exemption result v3

Historical wire format. V5 carries the same exemption evidence.

An exempt revision publishes `format: "repo-canon/issue-contract-state/v3"`,
with every field and meaning of its `baseFormat` (`v1` prepared or `v2` body),
plus `baseFormat` and `seamsExemption`. The
[machine schema](../../test/fixtures/issue-contract-v3.schema.json) describes the
shape; [offline migration fixtures](../../test/issue-contract-seams.test.mjs)
exercise both bases. Nonexempt results retain their existing v1/v2 format.
Body-mode selection, proof and observation remain authoritative in v3; this
extension introduces no source selector or activation mode.

`seamsExemption` records `{boundary,revision,source,evaluatedAt,publishedAt,
reviewedAt,reviewer,reviewEventId,label}`. `boundary` is the resolved release
identity. The remaining values identify the original exact pre-cutover approval,
its publication and its authorized review. A held source selection can retain
this historical proof while its top-level revision/source are null; it grants
no eligibility until the selector again proves that exact unchanged revision.
Except for canonicalizing former readiness names, they persist unchanged on repeated
evaluations, readiness removal, superseding states and fresh review of that same
revision. The top-level current approval fields keep their existing meanings:
exemption is never authorization. A changed revision/source loses the exemption
and requires Seams. Recovered body-mode ledger notices preserve it through
replaceable feedback deletion by the existing storage mechanism.

Readers explicitly accept v3, validate its base and exemption, and continue
checking the current ready event and v2 observation when its base is v2. Unknown
formats, malformed evidence and revision/source mismatches refuse eligibility.
Update downstream result readers before adopting the shipping release; this is
separate from #919's body-mode activation. No bulk brief edits or readiness
renewal are needed for unchanged eligible approvals. Readiness removal does not
restore a label: fresh authorized review follows the existing notice/event rules.
Add Seams when a Brief is actually revised, then obtain its new notice and review.

### Review attestation result v4

Historical wire format. V5 carries the same review observation.

A result that names a factory review attestation publishes
`format: "repo-canon/issue-contract-state/v4"`, with every field and meaning
of its `baseFormat` (`v1` prepared or `v2` body), plus `baseFormat` and
`factoryReview`. The [machine schema](../../test/fixtures/issue-contract-v4.schema.json)
describes the shape; the
[review attestation fixtures](../../test/fixtures/issue-contract-review-attestation.json)
hold literal v1, v2 and v4 lines over both bases. Results without an observed
attestation retain their existing format, so nothing changes until a host
posts one. A Seams exemption belongs to an Agent Brief and a review
attestation to a direct contract, so no result carries both.

`factoryReview` records `{run,revision,attestation:{id,revision,edit},refusal,
publishedAt}` on an `approved` or `awaiting-review` direct contract. `run` and
`revision` are the attested values, or `null` when malformed. `attestation`
names the comment ID, the SHA-256 of its complete body and its edit identity,
`{id,editedAt}`, whose `editedAt` is `null` for an unedited comment, or `null`
when unread. `refusal` is `null` when the attestation backs readiness, and
then `run` is named, `revision` equals the result's revision and the comment is
unedited. `publishedAt` is when a notice first named this same observation,
carried by later results, and `null` in the result that first names it, like a
revision's `publishedAt`. A host tells from the state line alone that a notice
followed its attestation and names its revision: `factoryReview.attestation.id`
is its comment, `refusal` is `null` and `revision` is the attested one. Readers
explicitly accept v4 and validate its base and review; unknown formats and
malformed reviews read as no result.

## Published result

The [v5 protocol](issue-contract-v5.md) defines the marker, exact envelope,
and the facts readers compare with live state. The validator reads retained
v1–v4 feedback for exact revision notices and authenticated historical proof.
It carries a legacy approval into v5 when the selected revision, exact edit
and ready application are still provable. The validator authenticates its
own feedback author and publishes one current verdict comment per issue.
See the [body protocol](issue-contract-v2.md) for the earlier selection wire
format.

## Feedback and readiness

The feedback comment leads with its outcome and short revision. Visible
corrections identify structural errors. The full revision and decision details
stay in the collapsed explanation.

A new grant uses the ready application from the authoritative timeline.
Reviewers apply it after the notice of the exact selected revision and remove
`state:triage` when granting. A direct unedited contract opened with ready
can use the authenticated creation application. The validator checks grantor
authority and factory proof when establishing the grant. It records that
judgment for later evaluations.

Stops and unrelated labels leave the grant in place. Removing ready withdraws
it. A selected-source or edit change permanently ends it. The feedback
reports stale, refused and withdrawn grants with their cause. The validator
does not clean up the application or other labels, and readers use live labels
and factual freshness independently of the grant.

### Factory triage readiness

The factory's triage run accepts the brief it wrote
([ADR 0030](../adr/0030-let-factory-triage-accept-its-own-brief.md)). The
adapter reads the factory's triage result from `.scriptorium/config.json` in the
trusted checkout, through the exported `factoryTriageResult`:

```json
{ "triageResult": { "marker": "scriptorium:run", "author": "factory[bot]" } }
```

`author` is the account that posts the result and applies its readiness, and
`marker` marks the line naming its run. A repository without the file or the
key has none, and only roles authorize readiness; a malformed `triageResult`
fails the run. In prepared mode and for an eligible unchanged legacy source, the triage result
is the Agent Brief comment that `author`
posts for the run. It names the run on exactly one line of its own:

```markdown
<!-- scriptorium:run {"run":"<run>"} -->
```

The brief's shape still applies, so the line comes after the brief's
preamble, such as below the brief. The result names its brief revision by
being that revision's source: an edit establishes a new authenticated source
version and keeps the comment selected, but removes its inherited factory
self-acceptance. Fresh notice and review are required even if same-second
restoration repeats the v1 revision hash. Factory
authority needs authenticated proof that this selected comment is unedited;
missing edit proof grants none. Any author's brief may be selected; the factory
identity affects authority only. Until the separate account-storage migration,
that identity still comes from `triageResult`. A newer brief replaces a selected
comment only when prepared direct-body precedence and cutoff history allow it.

A readiness label event by `author` is approved, without a role, when the
current contract is that comment with one marked run line, and the event
follows the revision notice like any other review. An issue that `author`
opened must name the run that wrote it with one marked line in its body, and
that run must not be the triage run; an issue `author` opened without one is
refused, because its writer is unknown. Any other refusal is recorded as the
rejection reason, and the label is removed as for any unauthorized reviewer. The approval's
`reviewer` is `author` and its notice names the run. Readiness by every other
account, `author` included when no triage result is configured, needs a role
as before.

### Factory review attestation

The factory's triage run also accepts a directly authored specification or
implementation ticket that it reviewed and did not write
([ADR 0053](../adr/0053-let-factory-triage-accept-a-direct-contract-it-reviewed.md)).
Its proof is a factory review attestation: a comment by the configured
`author` with the run's marked line and one attestation line, which a host
builds with `reviewAttestationLine` from the installed
`scripts/issue-contract-sources.mjs`, never by restating the format:

```markdown
<!-- scriptorium:run {"run":"<run>"} -->
<!-- repo-canon:review-attestation {"format":"repo-canon/review-attestation/v1","repository":"OWNER/REPO","issue":"ISSUE_NODE_ID","run":"<run>","revision":"sha256:...","source":{"type":"issue-body","editedAt":null}} -->
```

The host passes the repository, the issue's node ID, the run and the exact
`revision` and `source` the validator's notice names. `reviewAttestationLine`
refuses facts that could never verify, and `verifyReviewAttestation(markdown,
facts)` returns `null` for the matching attestation or the reason it differs.
`attestationPayload(markdown, marker)` is the one reader of both this
attestation and the body-mode publication proof.

The validator observes the latest attestation the configured `author` posted
on a direct contract and reads its edit identity. The adapter also reads the
body and relevant discussion sources' authenticated edit identities and content
histories to bind approval to the selected source version in prepared and body
modes. It publishes what it observed as the result's `factoryReview`, in
the [v4 result](#review-attestation-result-v4), with `refusal: null` when the
attestation backs readiness of the current revision, or the reason it backs
none:

- it was edited after posting, or its edit history was not read;
- it carries no single marked run line;
- it names another run than its marked line, as a copied attestation does;
- it names another repository, issue, revision or body source, as an
  attestation of an earlier revision does after a body edit;
- the factory opened the issue without naming the run that wrote it, or that
  run is the attestation's run, under the triage result's writer rule.

A readiness label event by `author` on a direct contract is approved, without
a role, when the current attestation has no refusal and the event follows a
notice that named that same attestation and revision, first published in an
earlier second. A refusal names its cause: one of the reasons above, an
attestation another account posted, a deleted attestation, none at all, or a
notice that has not named the attestation yet. A current grant records the attestation verified at grant time. A later body edit ends the grant. On a triaged Agent Brief, a review attestation authorizes nothing,
and the refusal says so. Without a factory triage configuration no attestation
is observed and nothing changes. A person's readiness is unchanged beside an
attestation.

Wayfinder maps and children reject readiness labels because their native
eligibility uses open state, assignment, and blockers instead of the readiness
workflow, and the validator never adds a workflow state to them.

On open issues the validator publishes a [v5 verdict](issue-contract-v5.md).
It reports invalid structure and refused, stale or withdrawn grants in the
feedback comment. Labels remain available to live readers and their writers.
Reopening reevaluates any selected-source changes made while closed.

The workflow needs `contents: write` for the dedicated durable contract-ledger
branch in active body mode (preparation performs no ledger writes), to load trusted code and `issues: write` to
read issue context and maintain feedback comments. GitHub's metadata access
must expose collaborator roles, and the supplied workflow credential must read issue edit metadata through
Postern. Node.js
24 is the default runtime; the validator also supports stable Node.js 26. The adapter recognizes that the workflow executed the file
through `import.meta.main`; on 24 releases before 24.2, which lack it, it
compares the resolved script path with the validator's own path instead. The
validator has no package dependencies, so the job installs none and disables
the Node.js setup action's automatic package-manager cache. It pins the same
checkout and Node.js setup actions as the PR metadata workflow.
GitHub Actions does not expose issue-dependency changes as an `issues` workflow
activity type, so the validator observes the latest relationships on each
supported issue or comment event.

### Workflow state

The validator reads workflow labels and publishes observed stops for context.
Effective readiness requires a current grant for the latest ready application,
matching authenticated source facts and no live stop. Readers apply stops
from live labels. Grantors remove `state:triage` when applying `state:ready`.
Closing and reopening preserve labels. The validator skips closed issues.

## Footprint and supersession

A direct specification or implementation ticket states its footprint
([ADR 0045](../adr/0045-check-supersession-and-footprint-at-readiness.md)) in
three lines of its body:

- `Supersedes:` names the ADRs and issues it replaces: `ADR 0045` or
  `ADRs 0040 and 0046` in the contract's repository, `owner/name ADR 0011` in
  another, and `#123`, `owner/name#123` or an issue URL. The ids are read from
  its prose; a value starting with `none` names none.
- `Adds:` and `Deletes:` name durable surfaces, separated by semicolons: a
  skill or one of its references, a label, a configuration key, a rule section
  or a record kind.

A field line starts with the field's plain or bold name; a repeated field adds
its items. Lines in code, HTML and blockquotes are examples, and a line starting
with inline code is prose. A contract without all three lines has an unknown
footprint: it is never treated as empty, and it does not hold readiness back.

A file path in any field, being a word with a `/` that ends in a file extension
or in `/` or a file name with a common source or document extension, and an
empty field are rejected: they never fail the structure, and they refuse a new
readiness grant naming each. A recorded approval keeps readiness, so open
contracts gain well-formed lines when next rescoped.

Each awaiting-review or approved result of a direct contract ends with a
`Footprint:` line outside the state line. It counts the adds against the
deletes, one per item, over the contract and, for a specification, its native
sub-issue tickets, names each contract whose footprint is unknown, and ends
with the contract's own rejected items. The tally is shown, never gated.

A new readiness grant to a specification is refused while an open issue it
supersedes has no fate. Those issues are the open issues its `Supersedes:`
names, and the open issues in its repositories, its own and its tickets', whose
body cites an ADR it supersedes as `ADR 0045`, as `name ADR 0045` or
`owner/name ADR 0045`, or by a link to the ADR's file. A bare `ADR 0045` cites
only the ADR of the issue's own repository, and not when another of those
repositories' names qualifies it. The specification and its tickets are never
candidates. A fate is a comment on the issue, as the
[comment rules](../../rules/comments.md#fates) shape it, that links the
specification and closes the issue as superseded, rescopes it or keeps it with
a reason; a closed issue needs none. The refusal names each issue still
missing a fate in the awaiting-review result's rejection reason. A recorded
approval is not checked again.

The validator and the `triage` readiness command share the live fate check.
It reads every page of the specification's native sub-issues and compares the
distinct children with GitHub's summary total before using their repositories
to find ADR candidates. An incomplete listing, an unverifiable total, or any
required source-read failure refuses a new grant. The refusal explains how to
restore access without quoting the API error. The validator reads ticket
footprints for the public tally through its acting credential. An unreadable
ticket's footprint is unknown.

The readiness command checks the footprint and live fates before any label
write, including when it records approval again. See
[Optional source-read credential](#optional-source-read-credential) for
specifications that span repositories the acting credential cannot read.

The `babysit` merge command checks declared deletions with that parser, as
the [merge script](babysit-merge.md#declared-deletions) describes. It resolves
three `Deletes:` forms to the files that hold them, with names in backticks or
double quotes:

- `skill <name>`: the files in `.agents/skills/<name>/`;
- `reference "<name>" (<skill>)`: the file named `<name>`, with any
  extension, in `.agents/skills/<skill>/references/`;
- `rule section "<heading>" (<name> rules)`: that heading's section in
  `rules/<name>.md`, the name's words joined by hyphens.

It reports any other item, and a surface held at neither the merge base nor
the head, as not checked.

## Running the fixtures

Run the issue-contract scenarios locally with:

```bash
pnpm run test:issue-contracts
```

Most fixtures are snapshot tables that call `decideIssueContract` directly with
the snapshot the adapter would fetch, and assert the exact exit status, label
changes, and feedback write. Adapter fixtures invoke the same trusted trigger interface as GitHub Actions
with Postern's injected fetch transport. They cover event parsing,
pagination, the role lookups, the bounded wait for a readiness trigger's
timeline event, complete ordered write payloads, exact stdout and stderr, and
exit outcomes. A missing reviewer role (404) follows normal authorization and
grants no readiness; unavailable roles reach the fail-closed decision and its
cleanup writes. Regression fixtures cover edited approved Agent Briefs and
direct contracts, body and revision-metadata edits, both readiness labels,
lookup recovery followed by fresh review, and cleanup mutation failures.
Other failed or unavailable prerequisite reads fail closed before any mutation.
Separate fixtures cover closed-issue edits and comments,
a stale open event whose current issue is closed, changed-contract reopening,
and reopening without a workflow state. Entrypoint fixtures cover the path
fallback for releases without `import.meta.main`. The wait fixtures
inject the adapter's pause function, whose production default is
`setTimeout` from `node:timers/promises`, so they use no real time. They also show that importing
the validator runs no adapter and, where `import.meta.main` exists, makes no
file-system or network call; without it, an import only resolves the compared script paths,
returning false when no script argument exists and throwing when a supplied
script or module path cannot be resolved. One executes the validator from an
installed layout containing only the command, trigger, policy modules,
shared runtime and declared parser and Postern resources.
Together they exercise the four public forms, native contracts,
Agent Brief discussion pagination, parent and blocker relationships, planning
labels, placeholder failures, readiness withdrawal and observed stops,
superseding states, and return to review for triaged and direct contracts,
the same decision from any trigger on the same state, every readiness and
workflow-state row deciding nothing more on the state its own writes produced,
repeat-safe feedback,
timeline lag behind a fresh readiness label, including lag that ends at another
reviewer's application of either readiness label,
corrections, direct and Agent Brief revision changes, authorized and unauthorized
actors, stale and repeated events, native creation by authorized and
unauthorized openers in either run order,
preservation of unauthorized-reviewer reasons across timeline catch-up, cleanup,
and repeated events, their
replacement by later review or contract edits,
readiness withdrawal and reapplication
ordering across paginated issue events, the one timeline ordering rule,
contract edits, pull request exclusion, first state assignment to bare open
issues, the validator's fallback applied after a creation review in either run
order, and closed-issue cleanup of workflow-state and factory labels without
further context reads (including an open event whose fetched issue is closed),
readiness invalidation when a changed contract is reopened, and hostile Markdown
that must remain inert. Run
`node --test test/issue-contract-triage-readiness.test.mjs` for the factory
triage path: approval with a matching result, refusal without one, for another
revision, or for an issue the same or an unnamed run wrote, person readiness
either way, and the configuration reader. Run
`node --test test/issue-contract-review-attestation.test.mjs` for the factory
review attestation: producing and verifying it, the shared attestation reader,
approval of a ticket and a specification after a notice names it, each
refusal, an approval ending with a deleted or edited attestation or a body
edit, person readiness, no configuration, the v4 reader, the literal fixtures,
and the platform route through the adapter and the readiness command. Run `node --test test/issue-contract-footprint.test.mjs` for the footprint
fields, an approved contract keeping readiness with rejected items, the tally, and the supersession refusal in both the validator and the
readiness command, with fated, unfated, closed and ADR-citing issues.
Run `node --test test/issue-contract-result.test.mjs` for the published
result: its complete v1 line, its write on every evaluated event, each rule
above, and unknown formats and other authors. Its shared examples run the
validator's adapter and the `triage` readiness command against one in-memory
issue through Postern: edited, deleted and newer Agent Briefs, Briefs and
results by bot and other authors, a bot reviewer without a role, and events in
the same second. Run `node --test test/issue-contract-feedback.test.mjs` for
the notice's layout under each outcome and a refusal's shortened lead reason.
The `CI` workflow runs the complete repository test suite
with `pnpm test`. These fixtures exercise the authorization mechanism but do not
claim that a reviewer made a sound semantic judgment.

The issue-contract group includes `test/planning-shape-rules.test.mjs` for
agreement between the planning shapes in the GitHub rules and the validator.

Run `node --test test/triage-ready.test.mjs` for the installed readiness command,
including actor authority and exact approval association. Its caller bounds
the foreground wait. The command uses the current GitHub CLI credential and the
validator's published result reader.

## Shared validator and platform access

The trusted `.github/scripts/validate.mjs issue-contract` trigger normalizes
the GitHub event with Postern's `issueTracker.issueEvent` and calls the common
`vendor/repo-canon/validate.mjs` interface. The decision consumes neutral event facts;
current issues, comments, label changes, edit times and relationships come from
Postern's ports. Repository roles come from Access. Every read completes before
label or feedback mutation. Failed prerequisite reads abort without writing;
role lookup errors are recorded in the snapshot so unavailable authority cannot
prevent readiness invalidation once the contract and timeline have been read.

GitHub advertises native parent and blocker capabilities. Only those links
count as relationships. `Parent` and `Blocked by` sections retain their content
requirements; links in those sections alone do not create relationships. The
connection supplies `relationshipSections: { parent: "Parent", blockedBy: "Blocked by" }`
for ports that use named sections.

For a standalone run, `node vendor/repo-canon/validate.mjs <neutral-input.json>` reads
a neutral object with `kind: "issue-contract"`, a Postern repository identity
or remote URL in `repository`, and a normalized `event`. The command uses
`POSTERN_TOKEN` as its supplied credential. At `runner`, run it with the
runner account's token; it posts the same versioned result as the workflow.
Set `REPO_CANON_RUNNER_ACCOUNT` to that account so readers accept it. Event
delivery and scheduling remain the caller's responsibility. The trusted GitHub trigger instead
passes its workflow credential and normalized event to the same dispatch
interface. Neither path substitutes a later event snapshot for current port
reads. The PR metadata path uses `kind: "pr-metadata"` and
`pullRequest: { title, body }`.

### Optional source-read credential

The optional `REPO_CANON_SOURCE_READ_TOKEN` serves the specification's native
sub-issues, directly superseded issues, ADR candidate scans, and source fate
comments. When the input is empty, source reads use the acting credential.
A supplied token that cannot complete a required read causes a refusal.

The workflow uses `github.token`, the standalone validator uses
`POSTERN_TOKEN`, and the readiness command uses the current GitHub CLI
credential for acting-account and approval checks, labels, contract evidence,
and mutations.

For the installed GitHub workflow, prefer a GitHub App with **Issues: read**
and GitHub's mandatory **Metadata: read**. Install it on the workflow
repository owner's account, selecting only the specification's repository and
the other repositories the gate must read. Reuse an existing App only if it
meets those same permission and installation limits. Configure all three
settings in the repository that runs the workflow:

| Actions setting                           | Type     | Value                                                             |
| ----------------------------------------- | -------- | ----------------------------------------------------------------- |
| `REPO_CANON_SOURCE_READ_APP_CLIENT_ID`    | Variable | The App's client ID                                               |
| `REPO_CANON_SOURCE_READ_APP_PRIVATE_KEY`  | Secret   | The App's private key in PEM format                               |
| `REPO_CANON_SOURCE_READ_APP_REPOSITORIES` | Secret   | Comma-separated repository names without spaces or owner prefixes |

Include the specification's repository in the list. All listed repositories
must be under the same owner as the workflow repository. The shipped workflow
checks the scope and mints a short-lived installation token for only those
repositories, requesting **Issues: read**. The private key goes only to the
minting action, and only the validation step receives the resulting token.

When any App setting is absent, the workflow uses the optional Actions secret
`REPO_CANON_SOURCE_READ_TOKEN`. Set it to a fine-grained personal access token
with the same read-only permissions and repository scope. Without either
configuration, source reads use `github.token`. A configured App that cannot
mint a token fails the workflow so its configuration can be corrected.

For the standalone validator and readiness command, pass a scoped installation
token or fine-grained token in `REPO_CANON_SOURCE_READ_TOKEN` in the command's
environment.

### Runner evaluation

Repo Canon's `repo-canon-issue-contract` repository dispatch has no receiver at
`runner`. The cutoff operator's `evaluate` and `activate` commands refuse it;
use the existing off-Actions validator for evaluation.

From a trusted checkout of the destination's default branch with Node.js
installed, save this as `neutral-input.json`. Replace `example/repository`,
issue `42` and `contract-runner[bot]` with the destination, issue number and
actual acting account. Set `actor.bot` to match that account's type. This is the
same neutral `edited` event synthesized by the repository-dispatch adapter;
it fabricates no readiness transition:

```json
{
  "kind": "issue-contract",
  "repository": "https://github.com/example/repository",
  "event": {
    "platform": "github",
    "repository": "example/repository",
    "issue": 42,
    "kind": "edited",
    "actor": { "login": "contract-runner[bot]", "bot": true },
    "label": null,
    "openingLabels": null,
    "bodyChanged": null,
    "comment": null
  }
}
```

Supply the runner account's token through `POSTERN_TOKEN`, then run:

```sh
node vendor/repo-canon/validate.mjs neutral-input.json
```

The token needs the issue, relationship, role and source reads used by validation,
Issues write for feedback, and Contents write for active body-mode
ledger records. Readers accept the result only when the repository variable
`REPO_CANON_RUNNER_ACCOUNT` names that account. The validator uses its acting
login and does not read the variable.

Inspect that account's feedback comment on the issue: its
`repo-canon:issue-contract-state` line must name the current contract revision
and source; in body mode, also check the current observation and any publication
proof association. The [published-result contract](#published-result) describes
the versioned fields. The cutoff operator's `inspect --repo OWNER/REPO --issue 42`
also reports the trusted account, notice and body-mode observation freshness.
Evaluation itself neither approves a contract nor activates body mode: existing
review, notice and readiness-event requirements still apply. At `self-reported`,
this procedure adds no result producer; readiness remains with the owner.

The exact [published Postern bundle](../../vendor/postern/README.md), license
and provenance are installed resources, shared by both validator paths and
`babysit`. Updating the version is a reviewed source change, and adopters
install no runtime package. Contract revision serialization is unchanged.
