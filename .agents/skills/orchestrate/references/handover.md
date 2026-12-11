# Handover

One session owns all plans and open launches. At plan close or compaction since
takeover, transfer that responsibility to a successor outside the stage pipeline.

## Predecessor

Update current records; move Answered entries intact to `inbox-archive.md`, retain
unanswered entries, and log the former owner reference. Inventory every launch
without a [receipt](templates.md#planmd-and-logmd) across all active plans, including
incomplete reports and completed reports awaiting consumption. Keep each brief,
designated report path and launch/session reference; takeover continues these
launches rather than replacing them.

The handover note links standing setup in `index.md`, the skill and any host
instructions. List only active exceptions: pending reports with their completion
state, grants with their workers and expiry, pauses with their scope and resumption
condition, and open owner exchanges with their source and answer path. Point to
their records rather than copying setup or history. Commit and push when the
workbench has a remote.

Start a fresh session with `/orchestrate` and the workbench path where supported;
otherwise tell the owner it is ready. Stop management while awaiting takeover.

## Successor

Read, in order, `index.md`, `inbox.md`, each active `plan.md`, then the
exceptions linked by the handover. These current records establish ownership;
defer plan-log history until takeover is committed and coverage restored. Set
`Orchestrator:` to yourself and record the transfer from the former owner in the
plan logs. This transfers every open launch, including completed unconsumed reports,
without changing its designated report or adding a replacement launch. Keep active
grants, their remaining workers and expiry, pauses and unanswered owner exchanges.
Commit the takeover and push when applicable; arm
[continuous coverage](../SKILL.md#the-wait-step) before acting, and
[reconcile the inbox](templates.md#inboxmd).

Your wait observes inherited reports independently of harness notices; only a
report's [exact final line](templates.md#planmd-and-logmd) marks completion. You
alone consume reports and append their receipts.

## Late notices

After handover, a predecessor receiving a late completion notice replies once in
one line naming the current successor from `Orchestrator:`, or before takeover the
workbench awaiting one, then settles through the host's available capability. For
example: “Ownership passed to successor-session; send this notice there.” It
consumes no report, launches no work and writes no record. A notice never returns
ownership to the predecessor.

Seam (deferred): notice delivery and session settlement; consumers: 1 (handover);
reuse host capabilities, no new adapter.
