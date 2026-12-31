# Issue contract verdict v5

Pin the [schema](../../test/fixtures/issue-contract-v5.schema.json) and
[literal examples](../../test/fixtures/issue-contract-v5.json) by source commit
and path. Update and verify readers before emitting a new case. Version
incompatible changes explicitly.
Run `node --test test/issue-contract-v5-protocol.test.mjs` independently of
the producer.

Find the last comment by the [trusted account](../usage/adopt-repo-canon.md#declare-trusted-accounts)
containing `<!-- repo-canon:issue-contract-feedback -->`. Read the state
from that comment alone, even if an earlier verdict was valid. The state
occupies one physical line with angle brackets escaped in JSON.

```text
<!-- repo-canon:issue-contract-state {"format":"repo-canon/issue-contract-state/v5",...} -->
```

Reject malformed, unknown or schema-invalid verdicts. The marker alone
proves nothing. The [validator](../../vendor/repo-canon/validate-issue-contract.mjs)
decides structure, selection and authority. Readers check live facts.

## Eligibility

Require all of the following before applying separate parent and execution gates.

- `contract.status` is `valid`.
- `grant.status` is `current` for the same revision, source and exact edit,
  and matches the latest live `state:ready` application. Its actor must be
  the grantor. The issue still carries that label.
- The [observation](#observation) is fresh. No live `state:triage`, `state:owner`,
  `state:grill`, `state:reporter`, `state:carried` or `wontfix` is present.
  Label order and the saved `observedStops` cannot override a live stop.

The schema allows an `invalid` contract with a `current` grant. Readers
must recognize the verdict and block work. For example, removing a native
blocker can invalidate an empty Blocked by section without changing the
observation digest. Restore the relationship and re-evaluate.

The validator currently ends the grant on invalidity, so check the new
verdict before resuming. Before changing it to preserve the grant,
[verify that installed readers block work](https://github.com/lutzseverino/scriptorium/issues/400)
on an invalid contract. Stops and unrelated label changes preserve the grant.

Keep `absent` distinct from a `refused` application, whose actor is known
but has no grant. Removing ready withdraws the grant. A selected-source
edit, switch or deletion makes it stale, even during invalidity. Retain the
first terminating event in `endedBy` and preserve `evaluation.sourceInvalidation`
across restoration. Repeated evaluation cannot revive the grant. A new
application needs its own decision.

## Source identity

Hash the UTF-8 `JSON.stringify` of these keys in order with SHA-256,
prefixed by `sha256:`.

```text
{format:"repo-canon/issue-contract-revision/v1",kind,source,body}
```

Use the selected contract text. Hash `source` as `{type,id,editedAt}` with the
platform node ID, body last edit time (null if unedited) or comment update
time. Append `editId` only for a body-mode Agent Brief. The public v5 source
instead uses `{type,id,edit:{id,editedAt}}` with a decimal REST ID for a
comment and the issue node ID for a body. An unedited source has edit ID
`created:<node ID>` and null edit time. Require the exact edit ID even when
the hash matches. Two edits in one second can restore both text and hash.

Keep first publication time across rewrites. The first notice can have
`publishedAt:null` until its write time is known. Preserve selection and
historical evidence in their own formats, including body publication
`editId` and the original Seams approval. Never replace their source fields
with v5 projections or reconstruct proof from current text.

## Upgrade earlier notices

Carry a legacy approval only with its matching revision, application,
actor and unchanged edit. Without exact edit evidence an edited source
must predate the recorded evaluation or, failing that, publication.
Equal timestamps prove nothing. Test the [body selector](../../test/fixtures/issue-contract-v2.json),
[Seams evidence](../../test/fixtures/issue-contract-v3.schema.json) and
[review extension](../../test/fixtures/issue-contract-v4.schema.json).

Only a trusted approval of the exact source and revision can exempt a
brief from Seams. Preserve the v1 or v2 evidence or its later
`seamsExemption`. The source edit, first notice, authorized review event
and evaluation must all predate the publication of `seamsReleaseTag` in the
[validator](../../vendor/repo-canon/validate-issue-contract.mjs), the first release with Seams.
The notice must precede review and review must be no later than evaluation.
A former ready label counts for this historical event only.

## Observation

`observation` contains `digest`, `bodyEdit` and `commentEdits` (the `{id,edit}`
pairs in comment order). Use the same hash and serialization as for
[source identity](#source-identity), with these keys in order.

```text
{issue,body,bodyEdit,labels,comments,observedEventId}
```

Use the issue node ID, complete body, exact edit identity and label names
sorted as JavaScript strings. Sort comments by numeric REST ID. Serialize
each as `{id,body,author,editedAt,edit}` in that order. Use the decimal ID
string, full text, login, REST update time and exact edit identity.
Exclude only feedback marked by the trusted validator. Include reports
and attestations. Use the last ready application or removal in timeline
order for `observedEventId`, ignoring removals by the trusted validator.
Use null if there was no transition.

Use `readIssueContractVerdictObservation(connection, issue, comments, events, validatorLogin)`
for a live comparison. The shorter `readIssueContractObservation` returns
only the digest. Compare both the digest and edit identities. Missing
facts or any mismatch require fresh evaluation, even for an unrelated comment.

## Canon writer run line

```text
<!-- repo-canon:run {"format":"repo-canon/run/v1","run":"RUN_ID"} -->
```

Require one complete line for a factory-opened issue and for a factory
comment brief. Bind its opaque run ID to the authenticated publisher and
source edit. Duplicate, malformed or copied lines cannot prove authorship.
The accepting run must differ from the factory issue writer. For direct
review it must also be independent of the contract writers. Body publication
and review attestations carry their own run. A mutable host report cannot
supply this proof. See [factory publication](issue-contract-validation.md#factory-publication).
