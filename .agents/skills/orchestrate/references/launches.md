# Launches

[Lifecycle](previous-procedure.md#lifecycle) selects coverage; [admission](admission.md) gates execution.

## Starting a launch

Name the installed skill that covers the work and pass only task context. For
an existing PR, run `babysit`'s continuation gate first. Keep application
mappings outside this skill. Name hand launches and threads, where supported,
`<stage>: <item>` with the lowercase canonical stage; keep names outside task
context. Verify self-contained contracts under [Workbench](previous-procedure.md#workbench).
For heavy reads, use a covering skill or bounded tail; otherwise pass context only.

Immediately before **every** launch, read validated Scriptorium status **once**
from its host installation:

```sh
node <scriptorium>/src/main.ts status <host-configuration> --json > <budget.json>
```

Check version 1; consume capacity, holds/provenance, unavailable observations and
model catalog/defaults/effort/guidance. Apply installed factory-workflow **Model
selection**, including for hand reviews. Honor capacity and holds; establish
unavailable facts before launching. Counts cover factory work only: include your
running launches. This observation reserves no capacity and grants no authority.

Generate [`workbench brief`](#the-workbench-script) with the actual model,
effective effort and reason from that read, exact canonical stage, plan row,
and issue/PR target (else row, or [Close review](close.md#run-the-close-reviews)).
It derives skill, workspace, report and duties. Supply Context on stdin: issue
links, evidence including status JSON, dated quoted decisions, scope,
deliverables and external destinations. For gaps without skills, work by hand
under the gap line; note the missing skill once under Findings.

Append a dated, free-form announcement to the plan's `log.md`, naming brief and
pending report, then dispatch with [`workbench launch`](#the-workbench-script).
The brief/report provide the wait; generate a fresh brief on resumption. The
announcement is unparsed and consumes nothing. Only the report's final line
marks completion; append its [receipt](templates.md#planmd-and-logmd) with the row's new state.

## Owner steps

A chore stays the owner's only when it needs their credential, device, presence, or taste or intent. An independent agent of
another provider checks an agent's work, and the owner gets a one-screen summary and a veto. Without another provider, the
check, still by an independent agent, uses the host default, with no catalog scan or wait and unavailable diversity in the
summary. Relay reported chores in one message before the preceding
time-sensitive operation ends: deadline first (actual latest start when supplied), then a card each: what it unblocks, in
plain words; why it needs the owner; about how long; what to look for and each field's meaning in your summary table, never
a file without a guide or the worker's thread; the commands verbatim from the owner's workstation, naming the host by the
repository's workstation convention (if none, use the owner-question route and record a finding); and what happens if skipped.
Log report availability, relay time, deadline and evidence; untimed chores get no invented deadline or timeout. Return owner
output to the same worker with a fresh report. Seam (deferred): workstation commands; consumers: 1; revisit at 2.

## Worker

Supply the authoritative issue contract. Workers deliver under the contribution guide. When installed
rules assign merge ownership to you, read the contract/PR handoff and use `babysit`, including on
takeover; after a resolved question use the installed continuation rules for that worker or the same
open PR. Live steps need a time-bounded inbox grant: list its workers and bound in the plan's Current
state, supply grant and bound in Recorded decisions, and launch only while it lasts. Workers never end it;
remove each reporting worker, and at the last report or bound end it, log it and tell the owner. Ask
again after expiry. In factory repositories use `factory` for skips.

### Replacing a worker

Return holds, prerequisite requests and announcements through [plan updates](updates.md) before replying.

Before transferring same-PR write responsibility, identify the predecessor and whether it can write.
Stop/cancel active or write-capable predecessors through harness; verify retirement first.
Verified finished runs need no cancellation. Provider errors, including rate limits, prove no retirement.
Unknown identity, stop capability or retirement holds responsibility: use owner-question routing,
naming missing evidence. Stop only this work's predecessor. Preserve PR, all branch work, review and
handoff context; record predecessor and retirement evidence or uncertainty. Delivery and owner-review
gates remain. After verified retirement and authorized continuation, follow
[Starting a launch](#starting-a-launch): fresh host status, generated/checked brief, session name and dated
announcement precede transfer. Missing prerequisites hold replacement with reasons.

Through [admission](admission.md), record one-handoff continuation as its exact plan/row/stage/target
exception with dated source. Preserve prior execution state and independently sourced lane names,
limits and order through brief, checked dispatch, transfer and matching receipt; these events grant
neither plan-wide admission nor lane policy.
The host owns run mapping and stop semantics. Seam (deferred): harness run control;
consumers: 1 (worker replacement); reuse host capabilities, no new adapter.

## Expedited change

An owner's request for work now approves it and skips only the plan, preserving
repository delivery/review/merge rules. Complete the [decision sequence](templates.md#inboxmd)
first, its Answered entry stating the pause; inside a plan's goal add an expedited
row and list it in the next update. Pause only launches and merges you own,
except this change's; running sessions continue unless the owner stops them.
Pause a serving factory with the `factory` skill’s Pause and resume one repository.
Deliver through [Worker](#worker) or yourself. At merge, resume the factory via
that section and held launches/merges, add the PR outcome to its Answered or
archived entry, ending the pause and the row.

## Handover

Follow [handover](handover.md) to transfer all plans and open launches, take over,
or redirect a late notice after ownership passes.

## The workbench script

Use Node.js 24 or 26 and GitHub CLI credentials.

```sh
node <skill>/workbench.mjs --help
```

Set `launch_args` from `--help`, matching the brief's stage, target, plan, row,
invocation and skill. For tool dispatch:

```sh
node "$skill_dir/workbench.mjs" launch "${launch_args[@]}" --check-only \
  < "$brief_file" > "$validated_prompt_file"
```

On exit 0 pass the file unchanged to the agent tool. With `--launcher`,
the executable receives the prompt unchanged on stdin with zero arguments,
and `launch` waits. Both check invocation, brief identity, admission and
target. Exit 1 means refusal or error. Unsupported formats require operator
handoff.

Durations are caller-chosen, with no defaults. Status prints the orchestrator, each
active plan's Done means (●/○) and every watched item by who moves next, with its link
and plan/row; Stale lists quiet items unchanged on the tracker past `--stale-after`.
Status requires `--stages` and a Grill hand skill in its Canonical stages table.
Each open watched `state:grill` issue gets a My move action to start or resume its
Grill session with that skill; an unfinished Grill launch for the issue stays
under Running and suppresses that action. An Open inbox entry linking the issue
or naming its exact plan/row refuses status, naming the issue, row and entry;
other operational decisions and chores stay under Owner's move.
Brief reads tracker targets live before writing: Specification, Tickets and
Implement refuse closed issues and closed or merged pull requests. Close and
Grill still allow closed targets; non-tracker targets need no tracker read.
An unreadable tracker target refuses any brief with its target and reason and
writes nothing. Launch uses the same target checks.
A failed status read prints `unavailable: <item> (<reason>)`, never "nothing changed". The
[records](templates.md) are the watches, from the moment a row names an issue: link a
row's blockers on it. Each status or wait invocation shares one queue across repository
connections, capped at 8 HTTP requests in flight, including pagination and response
bodies. Each request's 45-second timeout starts when it leaves the queue.

Plan-log edits and [owning writes](writing-while-waiting.md) reload the watches.
Other writers, finished unconsumed reports and `incoming/` changes wake wait.
Wait polls GitHub and the workbench upstream on the interval. Both commands save
observations in the workbench's Git directory. Re-arming before the saved full
tracker poll time plus `--interval` reads only new items until polling is due.
Status reads tracker items fresh without moving or erasing wait's poll time.

A platform rate limit stops further tracker requests for that pass and prints
`rate limited until <retryAt>`, or `rate limited` when no retry time was supplied,
with the item link and plan/row. Both commands preserve the cooldown separately from
successful facts, keeping saved facts for unread items without a change line. Neither
command sends tracker requests before `retryAt`, even for new items. Without `retryAt`,
wait resumes one caller-chosen interval after the refusal, including across re-arms;
status reads fresh on demand. Wait prints the rate-limit lines and keeps watching local
records during cooldown; a rate limit does not end it. Other read failures still end
wait with exit `1`.

Wait wakes for changes since the last observation: actionable local changes
at once, tracker changes at the next allowed poll.
Exit `0` (change, finished report or maximum duration):
minimally reconcile and re-arm. Exit `1`: fix the usage, record or platform error and
re-arm; refusals follow Credentials. Surface answered questions lacking continuation with
current issue/run/PR evidence, including absent evidence. Installed recovery rules govern
intervention; observation authorizes no execution or stall timeout.
