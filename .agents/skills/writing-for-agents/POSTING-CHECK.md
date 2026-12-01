# Reader verification

Use this only for an essential embedded example; otherwise link evidence.
It needs Node.js 24 or 26 and the target's supported older and current
`vendor/repo-canon/validate-issue-contract.mjs` modules, with their imports.
Use retained release checkouts; obtain the supported revisions from the target's
compatibility record. Missing modules, unknown support or incomplete inputs mean
replace the example with a link, rather than publish an unverified example.

Supply two complete JSON snapshots for `decideIssueContract`: the same issue,
event, selected source, comments, timeline, roles, publication mode/cutoff,
configured triage identity, and authenticated source/edit/publication facts.
`before.json` holds the existing records. In `after.json`, append the proposed
ordinary comment, or replace its existing body and edit facts for an update.
Keep genuine standalone evidence unchanged. Include the draft's real intended
author and comment identity; fabricated authority is not a live check.

Run the following once for each reader module, passing absolute module and
snapshot paths. It calls pure exported interfaces and publishes nothing:

```sh
node --input-type=module - /absolute/reader/vendor/repo-canon/validate-issue-contract.mjs /absolute/before.json /absolute/after.json <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [modulePath, beforePath, afterPath] = process.argv.slice(2);
const reader = await import(pathToFileURL(modulePath).href);
const before = JSON.parse(readFileSync(beforePath, "utf8"));
const after = JSON.parse(readFileSync(afterPath, "utf8"));
const state = (snapshot) => reader.issueContractResult([{
  user: { login: "github-actions[bot]" },
  body: reader.decideIssueContract(snapshot).feedback.body,
}]).state;
const baseline = state(before);
const proposed = state(after);
assert.ok(baseline?.revision, "Need a selected baseline revision");
assert.ok(proposed, "Reader must return the proposed state");
for (const field of ["source", "revision", "status", "label", "factoryReview"])
  assert.deepEqual(proposed[field], baseline[field], field);
const changed = after.comments.filter((comment) =>
  !before.comments.some((old) => old.id === comment.id && old.body === comment.body));
assert.equal(changed.length, 1, "Check one ordinary draft per comparison");
assert.equal(reader.issueContractResult(changed).state, null,
  "An ordinary draft cannot be validator evidence");
console.log("PASS: selection and authority preserved; ordinary draft is not evidence");
JS
```

Exit zero and the PASS line from every supported reader complete this check.
Any exception, failed assertion or missing result blocks the embedded version:
repair containment and rerun, or use links. This comparison checks the target's
contract/evidence interfaces; host-owned result, hold and action handling stays
with the host's publisher tests and live acceptance.
