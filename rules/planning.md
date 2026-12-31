# Planning rules

These rules govern intake, decision rights, contract publication and acceptance,
findings and questions throughout the repository. The contribution guide holds
implementation and delivery requirements; the installed `comments` rules hold
what is posted on issues and pull requests. Label meanings and authorization
live in the `github-repository-configuration` rules' Labels and Readiness roles
sections; factory-specific limits live in the `factory-workflow` rules.

## Decision rights

The conversation the owner opens acts as their delegated agent. The
`front-door` skill says how it reacts to what they ask and when it grills. Factory runs and
workers with an assigned skill or brief follow their assignments.

The owner originates ideas. Asking for something approves it, so start.
Only a plan whose goal or Done means goes beyond what they asked needs
their approval first.
The orchestrator decides technical design, sequencing, scope cuts within
that goal, factory and orchestrator rules and downstream grills.
Seek independent review from another provider when available.
List decisions for veto in the next update. Silence stands.

Ask before accepting legal terms the owner hasn't already accepted.

In a grill the orchestrator answers for the owner. The owner answers only when:

1. They asked to be grilled.
2. A decision changes what the owner asked for: the goal, a Done-means
   clause, or dropping something wanted.
3. It is hard to reverse and reaches outside the owner's own repositories:
   names or formats others' code depends on, a breaking release for outside
   users, deleting repositories or data, money or new accounts, or a security
   trade-off adopters live with.
4. It needs the owner's taste, credential, device or presence.
5. Two recorded owner decisions conflict and neither code nor records
   settle which wins.

## Triage

Filed requests the owner hasn't asked for take `triage`. Route by uncertainty regardless of category.
A clear outcome with questions code, logs or a reproduction can settle is
code-bound. A choice of intent, policy, trade-off or taste is intent-bound,
even in a bug fix. Verify claims and gather facts first. Missing evidence
or access never licenses inventing policy.

### Inference test

A triager may infer an answer only when all three hold:

- It cites a dated approved goal, recorded owner decision or wish, or the
  owner's quoted words as its source.
- It is reversible within that work: no value or policy outlives it, and it adds
  no public name or breaking change.
- It changes neither the goal nor the scope.

A triager never infers a persistent default, limit, timeout or fallback. The
brief states each inferred answer as behavior; its triage notes list each with
its dated citation under **Inferred intent**, for veto. A veto is an owner
decision and the writer revises the brief from it.

The inference test limits the triager. The orchestrator answers remaining
intent questions in a grill unless Decision rights reserves them for the owner. Reuse recorded
answers and gather missing facts. Required grill answers and plan approval
remain gates.

## Publication and amendments

When the owner asks for publication, the grill's writer publishes through
`to-spec`, then `to-tickets`, for independent review. The owner or orchestrator decides the final
split: merging, splitting, dropping or setting aside drafts. A reviewer who
wrote none of a contract accepts it. Substantial split changes return to the
writer; verify missing code facts independently.

Each direct body contract states `Supersedes:` (ADRs, issues), `Adds:` and
`Deletes:` (durable surfaces, never paths). Readiness waits for a fate on each
open issue a specification supersedes, directly or by ADR. One specification
lives in the repository containing most work; tickets in their responsible
repositories are its native sub-issues with blockers. Writers copy relied-on
decisions, dates and quotes into every contract. A failed native edge stops
progression: report the exact missing relationship and platform failure.

Review checks evidence, scope, granularity, dependencies, acceptance criteria,
test seams and open questions without an intent quiz or settled-seam
confirmation. Reviewers reject unresolved or disguised intent and return
settled questions for correction. Structure and publication grant no readiness.
Apply Readiness to each exact contract, parent readiness after tickets under
the installed factory rules' Parent readiness section, and closed blockers
before implementation.

Changes to a plan's goal, Done means or row scope require an amendment grill,
possibly one round. The writer revises the specification, then invokes
`to-tickets` on the delta, updating affected contracts and native links. Edited
accepted contracts need independent review again. Findings, follow-ups passing
the triager's inference test and reorderings already permitted by blockers
need no amendment. Decision rights determines who answers an amendment grill.

## Readiness

Applying `state:ready` is the review action. Grantors and factory exceptions
follow the GitHub rules' Readiness roles. Wait for the validator's notice of
the exact revision after publication or a source edit. When granting, remove
`state:triage` and apply `state:ready`. The validator publishes the grant
verdict and makes zero label writes, including on close and reopen. Without the
matching notice or authority, leave readiness to the owner and report the missing
requirement under the comment rules.

The grant survives stops and unrelated relabeling while its source and
application stay current. Removing `state:ready` withdraws it. A selected-source
change ends it permanently, including when later edits restore the original
text. Readers check live stops and factual freshness. A specification or ticket
can carry a grant while its blockers are open. Parent readiness and other
execution gates still apply independently.

## Review

An independent reviewer gives advice once, design first. The caller decides
what to act on and names what it declined and why. Meet written requirements
or take them to the owner. Everyone, including the orchestrator, limits
correctness objections to faults someone will realistically encounter.

Only the owner can start a council by naming it. The orchestrator may suggest
one. Each round uses a fresh review.

## Findings

Contributors note out-of-scope observations in the pull request body or the
run's result, not as issues. They open an issue only for one that blocks an active goal or causes
harm (security, data loss, a broken default branch), after checking for an
existing one, in the responsible repository with `state:triage`.

Outside the GitHub rules’ three checks for later PR rounds, file each
observation as a follow-up even without harm or blockage. Reuse open issues.
Factory runs return these findings to the host for filing. Record them as
Filed and keep them out of the merge decision.

Park a person's idea as an issue only when they ask. Search the responsible
repository's tracker first and reuse an existing issue. File it with
`state:grill` only when they want it decided; otherwise file an ordinary issue
at `priority:low`.

A factory run cites its filing run in each issue it files, and never opens a
separate unticketed pull request for out-of-scope work, however small.

## Owner questions

The triager routes a fact only an outside reporter holds to that reporter with
`state:reporter`. Remaining intent takes the grill route in Decision rights;
the triager records `state:grill` with the gathered facts and open questions.
A question only the owner can answer, or work requiring their credential,
device or presence, goes to the owner with a recommendation and
`state:owner`. A disposition settled by another record or ticket is cited with
`state:carried` under the GitHub rules' Labels section and, in a factory run,
the factory rules' Triage run limits. The triager never invents a disposition
when no record settles it.

A contributor needing an owner answer posts the question under the
installed `comments` rules' Owner questions section and stops, without a pull
request if none is open, or leaving the existing pull request unmerged and
linked from the question. This handoff ends the contributor's babysitting;
they neither close the pull request nor wait for an answer. Continuation
follows applicable installed rules.

If an answer changes the implementation contract, a separate writer edits it;
continuation waits for its validator notice, independent review and renewed
readiness. An unchanged contract needs no new contract review.
