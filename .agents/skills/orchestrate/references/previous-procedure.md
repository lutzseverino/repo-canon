# Previous Workbench procedure

Only for plans already running on it. New requests use the skill's entry.

Follow the target's installed planning rules (contribution-guide fallback),
`CONTRIBUTING.md` for delivery and installed comment rules for posts.
The `triage` skill handles one request.
The `factory` skill delivers factory tickets and held, stopped or skipped work.

Read [Successor](handover.md#successor) before fresh-start plan work
or history; [templates](templates.md) before workbench writes;
[launches](launches.md) before launches, transfers, status or waits;
and [close](close.md) before plan closure.
Return ordinary plan proposals, updates and operational handoffs through
[plan updates](updates.md) before replying.

## Workbench

Use the private Markdown git workbench outside projects named in global instructions,
or create one before proposing. Commit to its default branch; push to its private remote when present.
Make repository issues, briefs, comments and decisions self-contained; repository records may cite each other by link.
Copy each relied-on private decision once with its date and quoted words. Never reference or require the workbench
from a repository: no URL, host path or instruction to consult it as input or provenance. It keeps its own sources and holds:

- `index.md`: repositories, active plans, the `Orchestrator:` field.
- `inbox.md`: decisions and owner chores; [reconcile and process answers](templates.md#inboxmd) before other plan work.
- `wishes.md`: ideas about this procedure, not repository ideas (planning rules' Findings rule).
- `incoming/`: [other sessions' messages](templates.md#incoming).
- `<plan>/`: current `plan.md`, append-only `log.md`, decision records, launch briefs and reports.

## Scheduled liveness

Compare current wait/harness observations with confirmed coverage, owner moves,
decisions, deadlines and veto facts. Read only the source or changed portion of
unconfirmed facts; quiet waits confirm only watched facts. Surface unavailable
facts with reasons.

When continuously covered and confirmed unchanged, end with one line or supported
silence, before status, plan reconciliation or an owner recap. Changed facts,
due deadlines or missing coverage enter [plan updates](updates.md)
immediately, with its canonical status view and required actions.

Use [workbench status](launches.md#the-workbench-script) for owner-requested status.

## Lifecycle

Use the **Canonical stages** in the repository's installed `factory-workflow`
rules (source: `rules/factory-workflow.md`). Read coverage with `.scriptorium/config.json`. Without it, work by hand. <!-- Seam (deferred): Scriptorium configuration reads; consumers: 6; extraction proposed in https://github.com/lutzseverino/repo-canon/issues/967. -->
For each covered stage hand off through the `factory` skill and wait; otherwise perform it
by hand to the same contract with the factory's own scripts. When launching it,
log `Gap | <stage> | <repository> | <why>` in `log.md`.
Intake of ideas is permanent orchestrating work, exempt from gap logging.

Follow [plan updates](updates.md) for proposals and ordinary updates.

Present goal and Done means for owner approval; route specification, ticket and
Close-review decisions under the planning rules' Decision rights. [Record approval](templates.md#planmd-and-logmd),
then apply [execution admission](admission.md) before hand or factory execution.
Research, filing and contract preparation may precede admission. Approval retains queued
goals; admission replaces no independent acceptance, readiness, blockers or host-capacity gate.
An owner's request for work now follows [Expedited change](launches.md#expedited-change).

Read [intake](intake.md) for ideas, `state:grill` issues, retro/architecture
reports, questions from launch reports, issues or incoming messages, and
[unread facts](intake.md#facts) for replies, records or brief evidence. Follow
the planning rules' Publication and amendments route and the
[launch method](launches.md#starting-a-launch) for publication launches.

Log friction with evidence and route (row, finding or wish). Fix the instance; add a standing rule only when the same failure
recurs after the fix, and name the rule it replaces or deletes. A **new requirement** mid-plan, unless wanted now, takes:

- **Row:** serves the goal, is decided under the planning rules' Decision rights, and edits or
  deletes existing text or code; a row that adds a mechanism (script, port,
  record kind, label or ticket family) needs a grill. Add and log it, and list
  it in the next update.
- **Amendment:** changes goal or scope; route it to its grill session, even
  for a short one-round grill. Follow the planning rules' Decision rights and
  Publication and amendments sections; record the new approval superseding the old.
- **Idea:** outside the goal and not a Finding; follow the planning rules' Findings rule for parking ideas.

When every Done-means clause has evidence, [close](close.md): reconcile issues, run Close reviews and announce the close.

## The wait step

Keep one background [`workbench wait`](launches.md#the-workbench-script)
armed through [foreground record edits](writing-while-waiting.md) and between turns.
If `workbench.mjs` fails to start, report the error and untouched PR/head, repair the runtime and rerun.
Use harness events for what the script cannot observe. On wake/timeout, minimally
reconcile, then immediately re-arm before other work or updates. Without background
waits or events, report the limit and run status each turn.

## Report-back

Launches hand back only through their current-turn report, final line `status: done`:
“this turn ended; read the report”, including owner waits, never success. Follow
[launches](launches.md) for prerequisites/relay and [consume reports](templates.md#planmd-and-logmd).
