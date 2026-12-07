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

Read [templates](references/templates.md) before you write a workbench file,
[launches](references/launches.md) before you launch, take over, hand over,
run status or arm a wait, and [close](references/close.md) before you close a plan.

## Workbench

The workbench is a private Markdown git repository outside projects. Use the path in your global instructions,
or create one before proposing a plan. Commit straight to its default branch; push if it has a private remote.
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

Use current wait and harness observations to verify continuous coverage and
compare owner moves, decisions, deadlines and veto items with prior facts.
Read the source for each unconfirmed fact. Name unavailable facts and their
reasons immediately. If coverage is missing or anything
changed, including a deadline now due, surface each change and required action
immediately and follow [plan updates](references/updates.md). With healthy
coverage and all facts confirmed unchanged, end the turn with one line or
host-supported silence.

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
the target planning rules' Publication and amendments route; use
`workbench brief` for publication launches.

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

- `.repo-standards/rules/planning.md`: target policy, else `CONTRIBUTING.md`.
  Without either, report the missing policy and stop the dependent step.

- `CONTRIBUTING.md` and `.repo-standards/rules/comments.md`: delivery and comments.
  If missing, follow this skill and route questions through [intake](references/intake.md#questions).
- `.agents/skills/implement/DELEGATION.md`: if missing, obtain before delegation.
- `.agents/skills/babysit/merge.mjs`: Review delivery command. If missing in the
  receiving session, refuse the Review launch.
- `docs/development/release.md`: Release preparation. If missing, hand off.
- `vendor/marked/marked.esm.js`, `operations/lib/rendered-markdown.mjs`: use bundled readers if missing.
- `AGENTS.md`: routing. If missing, use the installed Canonical stages.
- The workbench, whose format this skill owns: its `index.md`, `inbox.md`,
  `wishes.md`, `inbox-archive.md`, `incoming/`, `<plan>/plan.md`, `<plan>/log.md`,
  launch briefs and reports (`<plan>/*.md`), and the script's `workbench-observation.json` in its
  Git directory. Create missing files as [templates](references/templates.md) says.
- A tracked repository's Repository Standards adoption record: the Repo Canon
  source its Selection names, for the `workbench` profile offer.
  When it is missing, use the example source.
- `.repo-standards/rules/factory-workflow.md` and `.scriptorium/config.json`: stages,
  coverage and Model selection. When configuration is missing, do uncovered work by hand;
  when rules are missing, consult source `rules/factory-workflow.md` for the stages.
- Scriptorium status JSON: budget/model observations. When absent or unavailable,
  report missing facts and establish them before launching.
- The `retro` skill: method and lesson routes. When missing, obtain it before closing the plan.
- The `babysit` skill: merge continuation. If missing, hand off. On
  `workbench.mjs` startup failure, stop, report the error and untouched PR/head,
  repair runtime, rerun.
