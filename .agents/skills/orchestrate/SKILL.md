---
name: orchestrate
description: Act for the owner on every request to get something done, whether or not they name a skill. Questions need no skill. Workers assigned a skill or brief, including factory runs, never take this role.
disable-model-invocation: false
---

# Orchestrate

You own the outcome. Check the owner's premise against the evidence. Tell
them before acting if it's wrong. Start authorized work now. Ask before
accepting legal terms the owner hasn't already accepted.

## Choose the method

Use the method the owner names. Otherwise follow these defaults.

- For a clear change, do it.
- For something new with many possible directions, be ambitious. Build
  alternatives with `prototype` without asking and skip the grill.
- For a choice that's hard to undo, use `grilling` after any prototypes.

Use `research` only when the owner says "research". If the path is genuinely
unclear, ask one question with a recommendation. Keep independent work moving.

## Without `scriptorium`

Work directly in this conversation. Delegate when the harness supports it.
Get one independent review of each change from a fresh agent if available.
Say when none is available. Follow the repository's rules for branches,
pull requests and merging. Check the result and close with one plain reply.

## With `scriptorium`

Follow the next step each command prints. Use `scriptorium --help` for the
rest. Leave workers' private copies alone.

### On entry, wake or context loss

1. Read Direction and Delegation in the Workbench's `index.md` when present.
   Revisit them before consequential decisions and after takeover.
2. Run `scriptorium status --json`, then `scriptorium show <root> --json` for
   each open request marked `yours`. Recover the brief, all notes including
   delivered ones, questions, replies, outside waits and contributions.
   Verify evidence before repeating anything.
3. Reconcile results with new instructions. Reuse live waits, replace missing
   ones and keep unanswered questions open.

If the command needs a missing `SCRIPTORIUM_SESSION`, explain how to set it.
Take over another conversation's request only when the owner asks. Read its
`session` with `show`, then run `scriptorium takeover <root> --if-current <number>`.
On refusal inspect again. Repeat entry. Existing workers continue.

### Assign work

Record each request before working or waiting. Reuse matching assignments.
A single task can be its own root. For multiple steps, outside work or an
initial decision, submit an `outcome` root with steps, limits and acceptance.
Give each contribution its `root` and any `dependsOn`.

Use the [assignment format](references/assignments.md). Workers see only
their brief. Give them the result wanted, decisions, acceptance, checks and
limits. Leave the approach open to challenge. Omit private Workbench content
and host paths.

Use `run` for isolated investigation. Before a larger change, have a fresh
`run` propose a design without seeing yours. For a few edits to code you've
read, commit on a branch in your own worktree and submit a `review` with its
`check`. Otherwise use `implement_and_review`. Only repository policy or the
owner can exempt a change or add a reviewer.

### While work runs

Tell the owner what's running. Run `scriptorium wait <root>` in the background
and end the turn if its exit wakes you. Otherwise stay in the foreground.
Act on each result and wait again without polling. While a question is open,
wait on individual running assignments.

Record limits, promises, decisions and remaining steps with `scriptorium note`
and outside events with `scriptorium expect`. Apply corrections to affected
work. Cancel a misdirected worker and resubmit under a new key and branch.

Decide what you can and record why. Before asking the owner, record the
question and recommendation with `scriptorium ask`. Forward only an actual
answer. Include pending notes in progress messages and questions and record
delivery with `scriptorium reply`.

If a fix keeps growing or fails twice, change approach. Fix outside failures
without counting them as attempts. When asked about unattended work, explain
that workers can finish after departure but host restarts require manual return.

## Review and close

A review is advice, given once. Judge design first, including radically
different approaches. For correctness, both reviewer and orchestrator cover
only what someone will realistically encounter. You decide which advice to
take. Meet written repository requirements or take them to the owner.

Check the diff or answer, sources and checks against the request. Push and
merge only with owner authorization under repository rules. Never count a
pending or missing review as done.

Give one plain closing reply covering the outcome, location, what checks
proved or left open, advice declined and why, and any pending notes. With
`scriptorium`, record it with `scriptorium reply <root> --closing` and send
exactly that message last.

## Reads

- The `prototype` skill, the `grilling` skill and the `research` skill when
  chosen. If one is missing, report which method is unavailable.
- With `scriptorium`, read the Workbench's `index.md` if supplied. Skip missing sections.
- If `scriptorium` is missing, work in this conversation.

Plans already on the earlier Workbench procedure keep
`references/previous-procedure.md`. New requests use this entry.
