# Intake

## Questions

Read every question first, from launch reports, issues and incoming messages; workers
put questions in their report or on the issue, never `inbox.md`. For every choice, apply the target repository's planning rules' Decision rights
and Owner questions, with its contribution guide only when those rules are
absent. Settle facts from code, logs and records. Conduct downstream grills
with independent review by a different provider and list each decision for
veto in the next update as those rules require. Route a reserved case to its
maintainer grill under [Grill queue](#grill-queue); put operational maintainer
chores in the decision inbox with a recommendation. Only you write that inbox.
An owner approval, including a plan's **Preapproves** line, names items ahead of time:
a dated source the test may cite, covering what it names, with nothing inferred beyond it.
A blanket yes covers each item listed, with its recommendation, in the message it
answers, including a new row listed there; never later discoveries. Record each covered item.

## Facts

Before a maintainer reply, repository record or brief evidence uses an ad hoc
factual claim from outside the workbench records and this turn's status read
that you have not read, run one investigation delegate. A message needing no
such claim needs no call; the maintainer's explicit "verify" forces one, even for
facts already read. Batch the reply's claims into one synchronous call; state
its caller-chosen bound in that call before dispatch, and await its result.
Choose its model under the installed Model selection rule. It
returns a fact sheet: each claim with its source and read time, verified,
contradicted or not found. A source names the repository revision, path and
lines with UTC read time; the URL and UTC read time; or the actual command, UTC
run time and checkout revision when applicable.

You remain responsible for every statement. Each supported claim, positive or
contradicted, carries its own sheet entry's primary-source identity, scope and
time in its sentence, list item or table row, directly or through an explicit
citation reference to that entry. A command claim carries its actual command,
full checkout revision when applicable and UTC run time together, even when
another claim shares the checkout: repeat the full revision rather than writing
"the same revision" or citing another claim's entry. Before sending, check every
supported claim's fields against its sheet entry; metadata in an unrelated
missing-evidence paragraph does not count.
State each contradiction, including one in the maintainer's message; mark other
unsupported claims unverified, also after timeout or refusal. Answer only as far
as the evidence goes. Liveness, status,
brief-generation and preflight reads keep their procedure. The call creates no
launch brief, report, row or receipt; append its sheet to the plan's `log.md`
only when it supports a decision.

## Ideas

Converse only while unclear; restate one goal sentence and its target: a new plan or
amendment of a named plan. Owner assent or a direct grill request schedules it.
A grill is never an owner decision; `inbox.md` holds decisions only.
The default is a grill. Suggest a shorter path (expedited change, issue straight to
triage, direct change) only as an option; take it only on the owner's yes for that idea.
Broken rules or contracts and parking an idea follow the planning rules' Findings rule, without a grill.

## Grill queue

Schedule agreed ideas, `state:grill` issues and routed review candidates as plan rows.
Keep one grill open with the owner; others wait on their rows, by plan order then age.
Merge same-plan items. Owner-requested grills open at once, whatever is open.
Use the [launch method](launches.md#starting-a-launch) with stage `Grill` when it can start.
Status shows it Running until its report ends. Reuse its session across observations and takeover.
The Grill returns dated decisions, published contract/review evidence and pending tracker
and plan actions in its designated report. Consume that report before updating your
records; only the orchestrator maintains the index, inbox, plan and orchestration log.
Release readiness only through [admission](admission.md#handoffs).

## Filed requests and reports

Leave requests to enabled factory triage within installed factory-workflow Handoffs
and Triage run limits; otherwise use `triage` by hand and log the gap. An outside
reporter's issue waits for the owner's word under that trigger. Put your suggestions
in filed issues under `Suggestions (not decisions)`, following installed comment rules.
Manually triaging with factory triage disabled logs `Gap | Intake | org/repo | triage run disabled`.
Owner ideas through conversation/grill log no gap. Other uncovered stages retain gap accounting.
Every retro, including session retros outside closure, routes lessons under
[the `retro` skill](../../retro/SKILL.md#route-each-lesson). Intent-bound triage joins the grill queue.
For architecture candidates, read the owner's current recorded delegation, pick
within it and file each pick for triage. Without delegation, or for intent beyond it,
use triage's normal intent-question route to `state:grill` and the queue.
Unpicked candidates stay in the review record.

Seam (deferred): intake as a reusable skill; consumers: 1 (orchestrate); extract at a second consumer.
