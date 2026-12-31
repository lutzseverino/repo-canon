# Issue contract validation

Change the [selector and validator](../../vendor/repo-canon/validate-issue-contract.mjs)
with the [v5 reader contract](issue-contract-v5.md). Run
`pnpm run test:issue-contracts` and the runner, adoption and validator-entrypoint
tests. Exercise historical inputs too. A new validator can encounter a v1–v4
notice before it has written any v5 feedback.

## Source-change inventory

Use the [adoption comparison criteria](../usage/adopt-repo-canon.md#check-contract-source-changes)
before publishing a selector change. From the proposed source with the supplied
GitHub CLI credential, use a full checkout of the old validator for its imports.
Set `report` to a private scratch directory and `old` to that checkout.

```sh
node scripts/issue-contract-source-inventory.mjs capture \
  --repo OWNER/REPO --output "$report/contracts.json"
node scripts/issue-contract-source-inventory.mjs compare \
  --input "$report/contracts.json" \
  --before "$old/vendor/repo-canon/validate-issue-contract.mjs" \
  --output "$report/source-switches.json"
```

A current discussion cannot prove that a deleted brief never existed.
Keep authenticated transitions and ledger history. Investigate redacted history
before claiming continuity, including edits that could briefly have selected
another source. Keep raw histories private and report the switches on the PR.

## Shared validator and platform access

Keep the GitHub trigger on trusted default-branch code. Treat the event as a
request to read current platform facts. A label event can reach the workflow
before its timeline entry, and GitHub can replace a pending run in the same
concurrency group. Retry evaluation after missing facts appear. Never infer
the application or its actor from the dispatch sender.

GitHub relationships must be native. Links in the body alone cannot establish
a parent or blocker. For a specification, checking fates can require reading
every native child, explicitly superseded issues and open issues citing a
superseded ADR across the specification and child repositories. An incomplete
child list or an inaccessible repository can block a new grant even when the
acting account can write on the specification.

## Footprint and supersession

Follow [the specification form and fate procedure](../../.agents/skills/to-spec/SKILL.md).
Qualify references outside the issue repository as `owner/repo#42` or
`owner/repo ADR 1234`. Start each field on its own prose line. A missing
field leaves the footprint unknown. An empty field or a file path refuses
a new grant without revoking an existing one. Write `none` for an empty set.

Separate surfaces with semicolons. For automatic deletion checks the
[merge command](../../.agents/skills/babysit/declared-deletions.mjs) recognizes
`skill <name>`, `reference "<title>" (<skill>)` and
`rule section "<heading>" (<name> rules)`. It looks for the reference
directly under the skill's `references/` or the rule under `rules/`,
lowercasing the title or rule name and joining words with hyphens.
Use [manual review](pr-metadata-validation.md#merge-evidence) for other forms.

## Platform credentials and evaluation

### Optional source-read credential

For those cross-repository reads give a GitHub App Issues read and Metadata
read on just the required repositories. Set Actions variable
`REPO_CANON_SOURCE_READ_APP_CLIENT_ID` and secrets
`REPO_CANON_SOURCE_READ_APP_PRIVATE_KEY` (PEM) and
`REPO_CANON_SOURCE_READ_APP_REPOSITORIES` (comma-separated names without
spaces or owner prefixes, same owner, including the specification repository).
A mint failure stops validation. With incomplete settings the workflow uses
secret `REPO_CANON_SOURCE_READ_TOKEN`, then the workflow token if absent.

For standalone validation or `triage/ready.mjs`, supply a scoped installation
or fine-grained token in `REPO_CANON_SOURCE_READ_TOKEN` if needed. Keep the
acting credential separate. It still needs access to issue edit history,
roles and relationships. A failing source token never justifies skipping a fate.

### Runner evaluation

Supply event delivery at `runner`. For a recheck, save this as
`neutral-input.json`. Substitute the repository in both places, the issue
number and the runner login and bot flag. This event requests evaluation
without asserting a grant.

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

Supply the runner account's token through `POSTERN_TOKEN`.

```sh
node vendor/repo-canon/validate.mjs neutral-input.json
```

Use a trusted default-branch checkout and the
[declared runner](../usage/adopt-repo-canon.md#declare-trusted-accounts).
It needs Issues write for feedback and Contents write for the body ledger.
Check the account, selected revision and observation with
`node scripts/issue-contract-cutoff.mjs inspect --repo OWNER/REPO --issue 42`.
A fresh digest alone cannot establish readiness.

## Activate body publication

Keep the [prepared selector](../usage/adopt-repo-canon.md#check-contract-source-changes)
until the host can read v5 and publish both ways. A confirmed absent
`.github/issue-contracts.json` or `{"mode":"prepared"}` selects preparation.
An unreadable or unknown mode blocks publication.

1. Freeze all new and revised triage publication, including hand writers,
   retries and saved results. Drain legacy work or hold it for fresh triage.
   The flag attests the freeze. It cannot stop a publisher.
2. Inspect the destination with the installed command. On GitHub Actions,
   with permission to write the default branch directly, run:

```sh
node scripts/issue-contract-cutoff.mjs inspect --repo OWNER/REPO
node scripts/issue-contract-cutoff.mjs activate --repo OWNER/REPO \
  --release INSTALLED_TAG --sha INSTALLED_FULL_SHA --epoch UTC_TIMESTAMP \
  --publication-frozen
```

3. If branch rules require review or the location is `runner`, use an
   authorized operator to deliver the same receipt and configuration under
   the freeze. Follow [capture and installation](../../scripts/issue-contract-store.mjs).
   Compare two complete inventories of all open issues, including held and
   skipped issues. Recheck before writing the receipt and immediately before
   switching. Restart on drift or incomplete reads. Commit `cutoff.json` on
   `repo-canon/issue-contracts`, initialize every `issues/<number>.json`, then
   set `.github/issue-contracts.json` on default to
   `{"mode":"body","cutoff":"<full receipt commit SHA>"}`.
4. Inspect the notice and freshness for every inventoried issue before
   lifting the freeze. Retry a missed dispatch with
   `node scripts/issue-contract-cutoff.mjs evaluate --repo OWNER/REPO --issue 42`.
   At `runner`, `activate` and `evaluate` both refuse dispatch.
   Use [runner evaluation](#runner-evaluation) for each issue after the switch.

Restrict ledger writes to the validator and authorized publisher or operator.
Before activation a partial ledger can be recaptured under the freeze.
After activation preserve the receipt and branch across upgrades. Recover
lost records from Git history and repair forward. Never recreate an inventoried
issue's missing record as empty or roll back to comments.

Only an exact inventoried comment with unchanged edit identity can remain
eligible without expiry. An unchanged intake heading alone cannot migrate it.
New issues and reopened issues outside that inventory have no legacy right.
A replacement, deletion or edit of the selected comment retires it. Body
migration is permanent even after lost feedback or a restored body.

## Factory publication

Use the installed [store](../../scripts/issue-contract-store.mjs) and
[source helpers](../../scripts/issue-contract-sources.mjs) from the trusted
publisher. Check [writer independence](issue-contract-v5.md#canon-writer-run-line)
first.

- **Prepared brief** — publish the brief once as an unedited comment with
  the writer line after the preamble. An edit loses factory self-acceptance.
- **Body brief** — call `readContractSourceConfiguration` and `loadContractSources`,
  then `captureContractIntake` before replacing anything. Preserve original
  bytes, author and source edit. A host may fill an unknown writer once from
  its independent publication record `{repository,issue,run,sourceEdit:{id,editedAt}}`.
  Never infer that proof from a preserved Original request. Use
  `bodyWithOriginal(brief, original)` to append the original once at the end.
  Refetch the published revision and post separate evidence as the factory:

```markdown
<!-- repo-canon:triage-attestation {"format":"repo-canon/triage-attestation/v1","repository":"OWNER/REPO","issue":"ISSUE_NODE_ID","run":"TRIAGE_RUN","outcome":"success","revision":"sha256:...","source":{"type":"issue-body","editedAt":"UTC_TIMESTAMP","editId":"EDIT_NODE_ID"},"intake":{"author":"ORIGINAL_AUTHOR","writerRun":null}} -->
```

Reload the saved intake in `facts`. Call `recordContractPublication(connection, number, facts, triageResult, {attestationId})`.
The comment event can precede proof persistence. If dispatch fails after
saving, retry the same verified evidence or evaluate at the runner. Never
edit the attestation in place. A changed body needs fresh proof.

For a **direct ticket or specification** in either mode, post the result of
`reviewAttestationLine({repository,issue,run,revision,source})` as the reviewing
factory. Use the issue node ID and the selected body revision. Project the
v5 body source to `{type:"issue-body",editedAt:source.edit.editedAt}` for this
helper. It rejects extra fields. No intake or publication record is needed.

Wait until the validator names that exact proof in `factoryTriage` for a body
brief or `factoryReview` with null refusal for a direct review. Apply readiness
in a later second than both the revision notice and any required proof notice.
Wait for a [usable grant](issue-contract-v5.md#eligibility). Missing writer
proof leaves the [person review route](../../.agents/skills/triage/ACCEPT.md).
