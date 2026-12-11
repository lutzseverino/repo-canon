# Execution admission

Approval retains a goal; admission permits its execution. Before each execution
handoff, reconcile `index.md`'s execution decision against its dated source and
current plan state. Keep superseded decisions in the plan log or decision record.
Use recorded lane order and limits; changing those operational choices needs its
decision source, never an inferred universal limit. Host launch capacity is separate.

## Records

In `index.md`, keep one `## Execution` section with one JSON block:

```json
{
  "version": 1,
  "date": "2026-12-02T08:05:00Z",
  "source": "decisions.md#execution-order",
  "lanes": [{ "name": "delivery", "limit": 1, "order": ["current", "next"] }],
  "plans": { "current": "executing", "next": "queued" },
  "exceptions": []
}
```

These are example values, not defaults. Names are workbench-relative plan directories
without trailing slashes. Every Active plan needs exactly one lane/order entry and
state: `proposed`, `queued`, `executing` or `finished`. Retain finished predecessors
in the order; mark finished only when the recorded decision releases their slot.
Queued and proposed plans consume no slot. `plan.md`'s `**Approval:**` starts with
its approval date and retains the source and scope; pending proposals have none.
Status displays execution states alongside Done means, preserving the queue on takeover.

Keep a scoped owner exception in `exceptions`, with `plan`, `row`, `stage`,
`target`, `date` and `source`. Date is UTC `YYYY-MM-DDTHH:MM:SSZ`; source links the
owner's dated words and scope. Stage, target and row must match the handoff exactly
(issue URLs and repository-number references are equivalent). An exception permits
only that execution; it neither admits the rest of the plan nor grants delivery
permissions. It approves that change without requiring whole-plan approval. For work outside any plan, retain the existing [expedited route](launches.md#expedited-change).

## Handoffs

Run `workbench admission <stage> <target> --plan <directory> --row <row> --stages
<rules>` immediately before releasing a ticket's readiness to the factory; use
stage `Implement`. Hand-launch `brief` runs the same check and records its result.
Consume the Grill's report and retain its dated owner readiness decision and
independent exact-revision review separately from execution authority. When execution
is withheld, keep that evidence and the source ticket unreleased, including on takeover.
After a separately sourced execution decision permits this exact handoff, record the
current command/result immediately before the readiness action; a prior preparation
or Grill admission is not that check. Exit `0` and JSON `allowed: true`
permit that handoff; exit `1` refuses it. Fix invalid/missing records from their
sources, or retain the queued work and report what holds it. Never bypass a refusal.
An allowed result checks record structure and scope, not the meaning of cited
words. Before dispatch, read that source and establish its grant for this
execution; Done-means confirmation alone supplies no execution authority.

For ordinary execution, record `executing` only after approval and when the lane
has space and no earlier proposed or queued plan. Recheck before handoff. A queued
result with `eligible: true` means its turn is available, not permission to launch:
update the current record to executing under the existing decision, then rerun.
When a lane frees, its next approved plan needs no new goal approval.

Implement, Review, Merge, Release, Live acceptance and Close require admission.
Research, filing, grills and contract preparation reserve no slot. Admission is
read-only, supplies no scheduler or host reservation, and replaces none of the
repository's acceptance, readiness, blockers, review or delivery gates.
