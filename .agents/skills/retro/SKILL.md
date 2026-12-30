---
name: retro
description: Perform a plan-close or session retrospective from its generated launch brief, record the evidence and lessons in its report, and route each lesson to its value owner.
---

Ask for the generated brief if missing. Read its Context for
inputs, evidence links and scope, and write into the report its
`Launch report:` line names. Use the primary plan files, cited issues, PRs,
comments and run records, and the latest Closed plan's retro record as evidence;
never use the orchestrator's summary or context. Session retros outside
plan closure use this same method, lesson routes and gap routes.

The `orchestrate` skill owns workbench formats and the launch-report protocol.
Read its [templates](../orchestrate/references/templates.md) for the records you
use; the brief's fixed duties finish the report. Read each responsible
repository's planning and comment rules before filing or
reopening issues.

## Read the evidence

Follow the Context's evidence links to primary records. Read the goal and
Done means in `plan.md`, the history in `log.md`, and the decision records in `inbox.md`
and `inbox-archive.md`. Use `index.md` to find the latest Closed plan; the
report its Close reviews line links for its retro is the previous retro.
Compare that retro and open issues before routing lessons. Record unavailable
evidence as missing. Report unfiled lessons with their destinations.

## Write the retro record

Write the record into the launch report, with evidence links for:

- Outcome against Done means.
- Where the time went, attributing waits separately to owner, review, check,
  blocker and launch.
- Lessons ranked by cost, each with its route and link.
- Comparison with the previous retro and open issues; explicitly record when
  no previous retro or matching issue exists.
- Filed or reopened issues, each with its repository, number and creation
  evidence (and the reopening record for a reopened issue).
- Owner chores a lesson needs, each with its evidence.
- Counts of owner answers matching recommendations, by decision type; propose
  preapproval of a type the owner always accepted. A proposal grants no approval.
- The friction log's gap-line count, excluding intake of ideas. File the top
  recurring gap with the factory's project (Scriptorium), reusing or reopening
  an existing issue when it already reports that gap. With no recurring gap,
  record that fact.

## Route each lesson

- **Rule or skill lesson:** file an issue in its value owner's repository with
  `state:triage`, under its issue forms and comment rules. For a Repo Canon rule
  or skill, use the source repository named by the Repository Standards
  adoption record's Selection. If missing, ask for the source. Never edit an adopter's copy. Link an existing
  issue for a recurring lesson, or reopen it when closed.
- **Owner setup outside repositories:** list an owner chore in the report,
  linking its evidence.
- **One-off:** retain its evidence in the retro record.

Complete the report under the brief's duties, writing nothing else in the
workbench. The orchestrator consumes it, logs the listed issues with
their creation evidence in the plan's `log.md`, adds the listed chores as Open
`inbox.md` entries and adds the report to the plan's Close reviews line.

Seam (deferred): workbench record reads use orchestrate's format; consumers: 2
(orchestrate and retro); propose extraction at 3 under the Ownership check.
