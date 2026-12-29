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

1. Read **Direction** and **Delegation** in the Workbench's `index.md`. Read them
   again after a takeover and before each consequential decision. If either is
   missing or conflicts with the request, ask before committing to anything it
   would govern.
2. Run `scriptorium status --json`. First settle what this conversation owes, the entries
   marked `yours`: an unconfirmed reply, a worker's question, stopped work, a
   finished result nobody has judged.
   - For an unconfirmed reply, look for it in this conversation. If it arrived,
     run `scriptorium delivered <root>`; otherwise send it once more.
3. Then take the new request.

If `scriptorium` or `SCRIPTORIUM_SESSION` is missing, tell the owner what to fix and leave the work
unstarted.

## Take a request

- **Question:** answer it directly. Use a `run` assignment only when finding the
  answer needs isolated work.
- **Clear, authorized request:** submit it now. It needs no plan or ticket.
- **Consequential uncertainty:** ask the owner about that point only, with your
  recommendation. Look up facts yourself.

Reuse an accepted assignment that already covers the request. Otherwise create
one root assignment per request, normally the single task itself. Use an
`outcome` root only when several results must be combined, and submit each
contributing assignment with that `root` and its `dependsOn`.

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

The owner can keep talking. Apply a change of direction to the assignment it
affects:

- **Correct** stopped or completed work: `scriptorium resume <A> --text <instruction>`.
  It continues on the same branch. If a running worker is now doing the wrong
  thing, cancel it and submit the corrected request under a new key and branch.
- **Pause** further starts: `scriptorium hold <A> --reason <why>`, then `scriptorium release <A>`.
- **Stop:** `scriptorium cancel <A> --reason <why>`. A cancelled request still gets its
  closing reply.

When a wait wakes you, run `scriptorium show <A> --json` and act on its next action. For a
worker's question:

- If Direction and Delegation let you decide, run `scriptorium answer <Q> --text <reply>`
  and record the choice and reason with `scriptorium note <root> --text <choice and reason>`.
- Otherwise, and always when `scriptorium` stops after two failed attempts, ask the owner
  one plain question with your recommendation, then forward their answer with
  `scriptorium answer`. Silence is no answer: leave that work waiting and keep
  independent work moving.

Resume interrupted work with `scriptorium resume <A>`. Send a replacement worker only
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
Settle what the root owes and start its wait. Its workers kept running, so submit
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
