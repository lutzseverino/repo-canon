---
name: orchestrate
description: Turn the owner's feature or problem into an approved plan across tickets, keep its state in the workbench, and run it to an announced close.
disable-model-invocation: true
---

A prompt or brief naming this skill is its invocation.

# Orchestrate

Follow the target's installed planning rules (contribution-guide fallback),
`CONTRIBUTING.md` for delivery and installed comment rules for posts.
`triage` handles one request;
`factory` delivers factory tickets and held, stopped or skipped work.

Read [Successor](references/handover.md#successor) before fresh-start plan work
or history; [templates](references/templates.md) before workbench writes;
[launches](references/launches.md) before launches, transfers, status or waits;
and [close](references/close.md) before plan closure.
Return ordinary plan proposals, updates and operational handoffs through
[plan updates](references/updates.md) before replying.

## Workbench

Use the private Markdown git workbench outside projects named in global instructions,
or create one before proposing. Commit to its default branch; push to its private remote when present.
Repository issues, briefs, comments and decision records must be self-contained: copy a relied-on decision
that exists only in private planning once, with its date and quoted words; cite a decision already recorded in
a repository by link. Never reference or require the private workbench from a repository: no URL, host path or
instruction to consult it as input or provenance. Repository records may cite each other; private planning
retains its own sources. Its files:

- `index.md`: repositories, active plans, the `Orchestrator:` field.
- `inbox.md`: decisions and owner chores; [reconcile and process answers](references/templates.md#inboxmd) before other plan work.
- `wishes.md`: ideas about this procedure, not repository ideas (planning rules' Findings rule).
- `incoming/`: [other sessions' messages](references/templates.md#incoming).
- `<plan>/`: current `plan.md`, append-only `log.md`, decision records, launch briefs and reports.

## Scheduled liveness

Compare current wait/harness observations with confirmed coverage, owner moves,
decisions, deadlines and veto facts. Read only the source or changed portion of
unconfirmed facts; quiet waits confirm only watched facts. Surface unavailable
facts with reasons.

When continuously covered and confirmed unchanged, end with one line or supported
silence, before status, plan reconciliation or an owner recap. Changed facts,
due deadlines or missing coverage enter [plan updates](references/updates.md)
immediately, with its canonical status view and required actions.

Use [workbench status](references/launches.md#the-workbench-script) for owner-requested status.

## Lifecycle

Use the **Canonical stages** in the repository's installed `factory-workflow`
rules (source: `rules/factory-workflow.md`). Read coverage with `.scriptorium/config.json`. <!-- Seam (deferred): Scriptorium configuration reads; consumers: 6; extraction proposed in https://github.com/lutzseverino/repo-canon/issues/967. -->
For each covered stage hand off through `factory` and wait; otherwise perform it
by hand to the same contract with the factory's own scripts. When launching it,
log `Gap | <stage> | <repository> | <why>` in `log.md`.
Intake of ideas is permanent orchestrating work, exempt from gap logging.

Follow [plan updates](references/updates.md) for proposals and ordinary updates.

Present goal and Done means for maintainer approval; route specification, ticket and
Close-review decisions under the planning rules' Decision rights. [Record approval](references/templates.md#planmd-and-logmd),
then apply [execution admission](references/admission.md) before hand or factory execution.
Research, filing and contract preparation may precede admission. Approval retains queued
goals; admission replaces no independent acceptance, readiness, blockers or host-capacity gate.
An owner's request for work now follows [Expedited change](references/launches.md#expedited-change).

Read [intake](references/intake.md) for ideas, `state:grill` issues, retro/architecture
reports, questions from launch reports, issues or incoming messages, and
[unread facts](references/intake.md#facts) for replies, records or brief evidence. Follow
the planning rules' Publication and amendments route and the
[launch method](references/launches.md#starting-a-launch) for publication launches.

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

When every Done-means clause has evidence, [close](references/close.md): reconcile issues, run Close reviews and announce the close.

## The wait step

Keep one background [`workbench wait`](references/launches.md#the-workbench-script)
armed through [foreground record edits](references/writing-while-waiting.md) and between turns.
Use harness events for what the script cannot observe. On wake/timeout, minimally
reconcile, then immediately re-arm before other work or updates. Without background
waits or events, report the limit and run status each turn.

## Report-back

Launches hand back only through their current-turn report, final line `status: done`:
“this turn ended; read the report”, including owner waits, never success. Follow
[launches](references/launches.md) for prerequisites/relay and [consume reports](references/templates.md#planmd-and-logmd).

## Reads

- The `writing-for-agents` skill's `POSTING.md`: ordinary and evidence
  publication; absent: comment rules.

Paths are relative to each repository or the workbench.

- `.repo-standards/rules/planning.md` in the target repository: planning policy
  named by this skill. If absent, use that repository's `CONTRIBUTING.md`;
  if both are absent, report the missing policy and stop the dependent step.

- `CONTRIBUTING.md` and `.repo-standards/rules/comments.md`: the sections and
  comment rules named above. When either is missing, carry out this method as
  written, and route unresolved questions through [intake](references/intake.md#questions).
- `.agents/skills/implement/DELEGATION.md`: shared delegation and naming method.
  If missing, obtain it before launching.
- `AGENTS.md`: front-door routing. If missing, use the installed Canonical stages.
- The workbench, whose format this skill owns: its `index.md`, `inbox.md`,
  `wishes.md`, `inbox-archive.md`, `incoming/`, `<plan>/plan.md`, `<plan>/log.md`,
  launch briefs and reports (`<plan>/*.md`), and the script's `workbench-observation.json` in its
  Git directory. Create missing files as [templates](references/templates.md) says.
- For the `workbench` offer, use the adoption record's Repo Canon source.
  If missing, use the example.
- `.repo-standards/rules/factory-workflow.md` and `.scriptorium/config.json`: stages,
  coverage and Model selection. When configuration is missing, do uncovered work by hand;
  when rules are missing, consult source `rules/factory-workflow.md` for the stages.
- Scriptorium status JSON: budget/model observations. When absent or unavailable,
  report missing facts and establish them before launching.
- The `retro` skill: method and lesson routes. When missing, obtain it before closing the plan.
- The `babysit` skill resumes merging. If missing, hand off.
- `vendor/repo-canon/validate-issue-contract.mjs` supplies status verdicts. If
  missing, use the bundled runtime. On `workbench.mjs` startup failure, stop,
  report the error and untouched PR/head, repair runtime, rerun.
