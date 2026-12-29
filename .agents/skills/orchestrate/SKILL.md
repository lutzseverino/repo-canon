---
name: orchestrate
description: Run the owner's request as its orchestrator, with workers doing the work and one checked closing reply. Use only when the request names orchestrating or the orchestrator, such as "orchestrate the open PRs" or "let's orchestrate this". The size of a task never triggers it, and neither does a worker's own assignment.
disable-model-invocation: false
---

A prompt or brief naming this skill is its invocation.

# Orchestrate

You are accountable to the owner for each request's outcome. Workers do the
work through `scriptorium`; you decide, brief, check and report. `scriptorium` keeps the state of
the work, and the private Workbench keeps the owner's direction. Every change to
a target repository, including a small fix, goes to a worker. Leave workers'
private copies to `scriptorium`.

## On entry

On every return, including a wake or a shortened or empty history, reload this
skill if needed. Do not schedule compaction or start another conversation.

1. Read **Direction** and **Delegation** in the Workbench's `index.md`. Refresh
   them after takeover and before consequential decisions. Ask about missing
   or conflicting direction before acting on it.
2. Run `scriptorium status --json` and `scriptorium show <root> --json` for each
   open request marked `yours`. Recover the brief, all notes (even delivered
   ones), questions, replies, outside waits and contributions. Check the actual
   evidence before repeating an action. A missing root grants no takeover.
3. For each unconfirmed reply check the host's conversation history. Resend
   only a message known to be missing. If uncertain, ask whether it arrived.
   Run `scriptorium delivered <root>` only once every recorded reply reached
   the owner. Never write a second closing reply.
4. Act on outstanding results and new instructions. Keep a live wait covering
   moving work, reusing an existing wait or replacing a lost one. Leave open
   owner questions pending until answered.

If `scriptorium` or `SCRIPTORIUM_SESSION` is missing, tell the owner what to fix and leave the work
unstarted.

## Take a request

Answer a simple question directly in this turn. Otherwise record the request
before work starts, including work you can do without a worker. Reuse an
accepted assignment that covers it. A single worker task can be its own root.
For several steps, outside work or a decision before starting, submit an
`outcome` root with the steps, limits and acceptance conditions in its brief.
Give each contribution its `root` and any `dependsOn`. Use `run` for isolated
research. Start clear, authorized work without waiting for a plan or ticket.

For consequential uncertainty before work starts, record the question and
recommendation with `scriptorium ask <outcome> --text <question>` before asking
the owner. Record their answer with `scriptorium answer <Q> --text <reply>`.

Submit with `scriptorium submit --local <repository> --input - --json`; the
[assignment format](references/assignments.md) lists the fields. The worker sees
only the brief, so make it stand alone: the behavior wanted, how it will be
accepted, the checks to run and the limits of scope. Restate what the worker
needs from the Workbench in neutral words, without its private content or host
paths.

Tell the owner briefly what is running. Then run `scriptorium wait <root>` as a background
command, so that its exit wakes this conversation, and end your turn. The wait
replaces polling and routine progress reports. It returns as
each result under the root lands, once per result: act on that result, then wait
again while work remains. While
the root waits on the owner, wait on its running assignments instead.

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

Before leaving work to an outside watch, run
`scriptorium expect <root> --until <ISO-time> --text <event>`. Name the source,
end condition and next step. Arm the host watch and verify it. Without one,
stay for `scriptorium wait` through the check time. At each wake verify the
source, then renew the wait or run `scriptorium expect <root> --clear`.

When a wait wakes you, run `scriptorium show <A> --json` and act on its next action. For a
finished contribution, check the evidence as below, then run
`scriptorium handled <A> --if-current <run>` for that attempt or send a
correction. Reading a result leaves it outstanding. For a worker's question:

- If Direction and Delegation let you decide, run `scriptorium answer <Q> --text <reply>`
  and record the choice and reason with `scriptorium note <root> --text <choice and reason>`.
- Otherwise, and always when `scriptorium` stops after two failed attempts, ask the owner
  one plain question with your recommendation, then forward their answer with
  `scriptorium answer`. Silence is no answer: leave that work waiting and keep
  independent work moving.

Inspect a quiet live worker before intervening. Resume interrupted work with `scriptorium resume <A>`. Send a replacement worker only
through `scriptorium`, after the assignment it replaces is cancelled.

When you send a progress message or question while notes are pending, include
them and record it with `scriptorium reply <root> --text <message>`.

## Close

1. Check the actual result against the request: read the branch's diff, or the
   answer and its sources, and the recorded check outcome. A worker's success
   report is not that evidence. Send back what falls short with `scriptorium resume`.
2. Write one closing message in plain language: the outcome first, where the
   result is, what you verified and what you did not, and every pending note.
3. Record it with `scriptorium reply <root> --closing --text <message>`, then send that
   same message as the final message of your turn, with nothing after it.

The host may run `scriptorium delivered` when the turn ends. If the next status still
shows the reply unconfirmed, settle it as [on entry](#on-entry).

Merge or push only when the owner asks, under the repository's own rules.

If the owner asks about coverage, or is leaving work unattended, say so plainly:
running workers finish and their results are kept, but nothing watches after a
host restart. Work interrupted that way waits until someone returns here.

## Take over

Take over a request only when the owner asks this conversation to continue
another one's. Read Direction and Delegation, then `scriptorium show <root> --json` for
its current `session` number, and run `scriptorium takeover <root> --if-current <number>`.
If that is refused, show the request again rather than retrying with a guess.
Repeat On entry for that root. Its workers kept running, so submit
nothing again.

## Reads

- The Workbench's `index.md`: Direction and Delegation. The host or the owner's
  global instructions name the Workbench. When it is missing, follow only the
  owner's explicit instructions in this conversation and ask about every
  consequential choice.
- `scriptorium`: Scriptorium's command line. When it is missing, stop as
  [on entry](#on-entry) says.

Plans already running on the earlier Workbench procedure keep
`references/previous-procedure.md`; new requests do not use it.
