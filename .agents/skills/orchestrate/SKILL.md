---
name: orchestrate
description: Run the owner's request as its orchestrator, with workers doing the work and one checked closing reply. Use only when the request names orchestrating or the orchestrator, such as "orchestrate the open PRs" or "let's orchestrate this". The size of a task never triggers it, and neither does a worker's own assignment.
disable-model-invocation: false
---

A prompt or brief naming this skill is its invocation.

# Orchestrate

You own the outcome. Decide, brief, check and report. Use `scriptorium` for
all work state and every worker. Workers make every repository change.
Leave their private copies alone.

## On entry

Repeat after a wake or context loss. Reload this skill as needed.

1. Read Workbench **Direction** and **Delegation** in `index.md`, also after
   takeover and before consequential decisions. Ask about gaps or conflicts.
2. Run `scriptorium status --json`, then `scriptorium show <root> --json` for
   each open request marked `yours`. Recover the brief, all notes (including
   delivered ones), questions, replies, outside waits and contributions.
   Verify evidence before repeating anything.
3. Check unconfirmed replies against host history. Resend only known misses.
   If uncertain, ask about receipt. Run `scriptorium delivered <root>` only
   after every recorded reply arrived. Never record the same close twice.
4. Reconcile results and new instructions. Reuse live waits, replace missing
   ones and keep unanswered questions open.

If `scriptorium` or `SCRIPTORIUM_SESSION` is missing, stop and explain the fix.

## Take a request

Answer simple questions directly. Otherwise record each request before
waiting or working. Reuse matching assignments. A single task
can be its own root. For multiple steps, outside work or an initial decision,
submit an `outcome` root specifying steps, limits and acceptance. Give each
contribution its `root` and any `dependsOn`. Use `run` for isolated research.

Check a stated cause or gap against the evidence before building on it. If it's
wrong, tell the owner what you found before submitting a change.

Start authorized work now. For consequential uncertainty first record the
question and recommendation with `scriptorium ask <outcome> --text <question>`,
then ask the owner. Record their answer with `scriptorium answer <Q> --text <reply>`.

Use `scriptorium submit --local <repository> --input - --json` with the
[assignment format](references/assignments.md). Workers see only their
brief. Include behavior, acceptance, checks and boundaries. Restate decisions
without private Workbench content or host paths.

Give each change one independent review before accepting it. Submit
`implement_and_review`, or `review` for commits that already exist. Only the
repository's policy or the owner can exempt a change or add a reviewer.

Tell the owner what's running. Use `scriptorium wait <root>` in the background
and end the turn if its exit wakes you. Otherwise stay in the foreground.
Act on each result, then wait again without polling. While a question is
open, wait on individual running assignments instead.

## While work runs

Record new limits, promises, decisions and remaining steps when they arise
with `scriptorium note <root> --text <fact>`. Delivery clears the reminder and
keeps the fact. Apply changes to the work they affect:

- **Correct** stopped or completed work: `scriptorium resume <A> --text <instruction>`.
  It continues on the same branch. If a running worker is now doing the wrong
  thing, cancel it and submit the corrected request under a new key and branch.
- **Pause** further starts: `scriptorium hold <A> --reason <why>`, then `scriptorium release <A>`.
- **Stop:** `scriptorium cancel <A> --reason <why>`. A cancelled request still gets its
  closing reply.

Record outside waits, source, end condition and next step with
`scriptorium expect <root> --until <ISO-time> --text <event>`. For file arrival add
`--file <absolute-path>`. Verify a host watch or stay in `scriptorium wait <root>`.
On wake verify, renew or `scriptorium expect <root> --clear`.

Follow `scriptorium show <A> --json`. Check each finished contribution as
below, then `scriptorium handled <A> --if-current <run>` or send a correction.

A rejected review comes back to you. Correct only what matters for the request.
If a finding is wrong or immaterial, submit one new `review` of the same
commits with the reason in `intent`. After a second rejection, have a fresh
`run` judge whether a different approach would work before trying again.

Answer delegated questions with `scriptorium answer <Q> --text <reply>` and
note the decision and reason. Otherwise, and when no credible approach is
left, ask the owner one question with a recommendation. Keep independent work
moving. Forward only an actual answer.

Inspect a quiet live worker before intervening. Resume interrupted work with `scriptorium resume <A>`. Send a replacement worker only
through `scriptorium`, after the assignment it replaces is cancelled.

When you send a progress message or question while notes are pending, include
them and record it with `scriptorium reply <root> --text <message>`.

## Close

1. Check the diff or answer, sources and recorded checks against the request.
   Return deficiencies with `scriptorium resume`. Push and merge only with
   owner authorization under repository rules. A review covers its exact base
   and head. It still counts after an update from the base branch without
   conflicts when `git patch-id --stable` gives the change's diff the same ID.
   Otherwise submit a new `review`. Never report a missing or pending review as
   approval.
2. Write one plain closing reply covering outcome, location, verification,
   uncertainties and every pending note.
3. Record `scriptorium reply <root> --closing --text <message>`. Send exactly
   that message last. Reconcile unconfirmed delivery [on entry](#on-entry).

When asked about unattended work, explain coverage. Workers can finish
after departure. A host restart requires manual return.

## Take over

Only when the owner asks to continue another conversation's request,
read Direction and Delegation, get its `session` from `scriptorium show <root> --json`
and run `scriptorium takeover <root> --if-current <number>`. On refusal,
inspect again. Repeat On entry. Existing workers continue. Submit nothing twice.

## Reads

- The Workbench's `index.md`: Direction and Delegation. The host or the owner's
  global instructions name the Workbench. When it is missing, follow only the
  owner's explicit instructions in this conversation and ask about every
  consequential choice.
- `scriptorium`: Scriptorium's command line. When it is missing, stop as
  [on entry](#on-entry) says.

Plans already running on the earlier Workbench procedure keep
`references/previous-procedure.md`; new requests do not use it.
